import {
  Color, DirectionalLight, Group, HemisphereLight, MathUtils, Mesh, MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, Sphere, Spherical,
  Vector2, Vector3, WebGLRenderer, Box3, Ray, NoToneMapping, SRGBColorSpace,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { tissue, type Body, type Hit, type Layer, type LoadedPart } from './body'
import { DEPTH_GROUPS, depthOpacity, type ViewLayer } from './data'

export type LayerMode = 'show' | 'faint' | 'hide'
export type ViewName = 'front' | 'back' | 'left' | 'right'
const AZIMUTH: Record<ViewName, number> = { front: 0, left: Math.PI / 2, back: Math.PI, right: -Math.PI / 2 }

/** Everything that decides what the canvas shows. */
export interface Look {
  depth: number
  overrides: ReadonlyMap<ViewLayer, LayerMode>
  hidden: ReadonlySet<string>
  isolated?: ReadonlySet<string>
  /** Parts always drawn solid, whatever the layers say. */
  focus: ReadonlySet<string>
  selected?: string
  fade: boolean
}
export interface Inset { left: number; top: number; right: number; bottom: number }

const ORDER = DEPTH_GROUPS.flat()
/** Clear in life: drawn as glass, so the iris behind them can be seen. */
const CLEAR = new Set(['cornea', 'anterior-chamber-of-eyeball', 'anterior-segment-of-eyeball', 'lens'])
const FAINT = .2, GHOST = .17
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const ease = (t: number) => (t < .5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

export class Stage {
  readonly renderer: WebGLRenderer
  readonly camera = new PerspectiveCamera(26, 1, .02, 20)
  readonly controls: OrbitControls
  private scene = new Scene()
  private solids = new Group()
  private solid = new Map<string, Mesh>()
  private glass = new Map<string, Mesh>()
  private glasses = new Group()
  private body?: Body
  private look: Look = { depth: 0, overrides: new Map(), hidden: new Set(), focus: new Set(), fade: false }
  private opacity = new Map<ViewLayer, number>()
  private hover?: string
  private accent = new Color('#0d9488')
  private inset: Inset = { left: 0, top: 0, right: 0, bottom: 0 }
  private frame = 0
  private tween?: (now: number) => boolean
  private moving = false
  /** Resolution while moving, lowered on slow graphics; a still image is always drawn in full. */
  private motionScale = 1
  private lowered = false
  private lastDraw = 0
  private slow = 0
  /** Called with the part under the pointer, or undefined. */
  onHover: (hit: Hit | undefined, x: number, y: number) => void = () => {}
  onPick: (hit: Hit | undefined) => void = () => {}

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.autoClear = false
    this.renderer.toneMapping = NoToneMapping
    this.renderer.outputColorSpace = SRGBColorSpace
    // Studio lighting that travels with the viewer, so no side of the body is ever in the dark.
    const key = new DirectionalLight('#fffaf2', 2.5), fill = new DirectionalLight('#e8f0ff', .55), rim = new DirectionalLight('#ffffff', .7)
    key.position.set(-1.1, 1.5, 1.6); fill.position.set(1.8, .1, 1); rim.position.set(.6, 1.2, -1.6)
    for (const l of [key, fill, rim]) { this.camera.add(l, l.target); l.target.position.set(0, 0, 0) }
    this.scene.add(this.camera, new HemisphereLight('#ffffff', '#a99c92', 1.2), this.solids, this.glasses)
    this.controls = new OrbitControls(this.camera, canvas)
    Object.assign(this.controls, { enableDamping: !reduced.matches, dampingFactor: .12, zoomToCursor: true, rotateSpeed: .75, zoomSpeed: 1.1, minDistance: .03, screenSpacePanning: true, minPolarAngle: .05, maxPolarAngle: Math.PI - .05 })
    reduced.addEventListener('change', () => { this.controls.enableDamping = !reduced.matches })
    this.controls.addEventListener('change', () => this.invalidate())
    this.controls.addEventListener('start', () => { this.tween = undefined; this.moving = true; this.setHover(undefined) })
    this.controls.addEventListener('end', () => { this.moving = false })
    canvas.addEventListener('webglcontextrestored', () => this.invalidate())
    this.bindPointer(); this.bindKeys()
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!)
    this.resize()
  }

  // ---------- content ----------
  setBody(body: Body | undefined) {
    for (const m of this.solid.values()) this.dropSolid(m)
    for (const m of this.glass.values()) this.dropSolid(m)
    this.solid.clear(); this.glass.clear(); this.hover = undefined
    this.body = body
    for (const l of body?.layers.values() ?? []) this.scene.add(l.mesh)
    this.setLook(this.look)
  }
  layersAdded(layers: Layer[]) { for (const l of layers) this.scene.add(l.mesh); this.setLook(this.look) }

  setLook(look: Look) {
    this.look = look
    const body = this.body
    if (!body) return this.invalidate()
    for (const group of DEPTH_GROUPS) for (const id of group) {
      const mode = look.overrides.get(id)
      this.opacity.set(id, mode === 'show' ? 1 : mode === 'faint' ? FAINT : mode === 'hide' ? 0 : depthOpacity(id, look.depth))
    }
    const want = new Set([...look.focus, ...(look.isolated ?? [])].filter(id => body.loaded.has(id) && !look.hidden.has(id)))
    if (look.isolated) for (const id of want) if (!look.isolated.has(id) && !look.focus.has(id)) want.delete(id)
    for (const [id, m] of this.solid) if (!want.has(id)) { this.dropSolid(m); this.solid.delete(id) }
    for (const id of want) if (!this.solid.has(id)) this.solid.set(id, this.makeSolid(body.loaded.get(id)!))
    for (const lp of body.loaded.values()) {
      const id = lp.part.id
      const plain = !look.isolated && !look.hidden.has(id) && !want.has(id), clear = CLEAR.has(lp.part.slug)
      lp.layer.mesh.setVisibleAt(lp.instance, plain && !clear)
      if (clear) this.pane(lp).visible = plain
    }
    this.tint(); this.invalidate()
  }

  private makeSolid(lp: LoadedPart): Mesh {
    const m = new Mesh(lp.layer.slice(lp.instance), tissue(lp.layer.id))
    m.matrixAutoUpdate = false; m.matrix.copy(lp.matrix); m.frustumCulled = false; m.name = lp.part.id
    this.solids.add(m)
    return m
  }
  private pane(lp: LoadedPart): Mesh {
    let m = this.glass.get(lp.part.id)
    if (!m) {
      m = this.makeSolid(lp); this.glasses.add(m); this.glass.set(lp.part.id, m)
      const mat = m.material as MeshStandardMaterial
      // No light comes back out of an eye, so the lens fills the pupil with black.
      if (lp.part.slug === 'lens') { mat.color.set('#0d0b0b'); mat.roughness = .3 }
      else Object.assign(mat, { transparent: true, opacity: .1, depthWrite: false, roughness: .08 })
    }
    return m
  }
  private dropSolid(m: Mesh) {
    // The buffers belong to the layer, so only the wrapper and material go.
    m.removeFromParent(); (m.material as MeshStandardMaterial).dispose()
  }
  private tint() {
    // A part shown alone or against faint surroundings already stands out, so it keeps its natural colour.
    const alone = this.solid.size === 1 && (this.look.fade || !!this.look.isolated)
    for (const [id, m] of this.solid) {
      const lp = this.body!.loaded.get(id)!, mat = m.material as MeshStandardMaterial
      const k = alone ? 0 : id === this.look.selected ? .82 : id === this.hover ? .4 : 0
      mat.color.set(lp.part.color).lerp(this.accent, k)
      mat.emissive.copy(this.accent).multiplyScalar(k * .1)
    }
  }

  setTheme(background: string, accent: string) {
    this.renderer.setClearColor(new Color(background)); this.accent.set(accent); this.tint(); this.invalidate()
  }

  setHover(id: string | undefined) {
    if (id === this.hover) return
    const old = this.hover && this.body?.loaded.get(this.hover), now = id && this.body?.loaded.get(id)
    if (old) this.body!.setColor(old)
    if (now) this.body!.setColor(now, this.accent, .42)
    this.hover = id; this.tint(); this.invalidate()
  }

  layerOpacity(id: ViewLayer) { return this.opacity.get(id) ?? 0 }

  // ---------- picking ----------
  private solidAt = (lp: LoadedPart) => {
    const id = lp.part.id
    if (this.look.hidden.has(id)) return false
    if (this.solid.has(id)) return true
    return !this.look.isolated && this.layerOpacity(lp.layer.id) >= .5
  }
  pickAt(x: number, y: number): Hit | undefined {
    if (!this.body) return
    const r = this.canvas.getBoundingClientRect()
    caster.setFromCamera(ndc.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), this.camera)
    const ray = caster.ray
    if (this.look.fade) { const h = this.body.pick(ray, lp => this.solid.has(lp.part.id)); if (h) return h }
    return this.body.pick(ray, this.solidAt)
  }
  /** Share of a part that can be seen from a direction with nothing in front of it. */
  private exposure(lps: LoadedPart[], dir: Vector3): number {
    const ids = new Set(lps.map(l => l.part.id)); let seen = 0, n = 0
    for (const lp of lps.slice(0, 6)) for (const p of this.body!.samples(lp, Math.max(4, Math.floor(16 / lps.length)))) {
      const hit = this.body!.pick(new Ray(p.clone().addScaledVector(dir, 3), dir.clone().negate()), l => ids.has(l.part.id) || this.solidAt(l))
      n++; if (hit && ids.has(hit.part.part.id)) seen++
    }
    return n ? seen / n : 1
  }

  // ---------- camera ----------
  setInset(i: Inset) { this.inset = i; this.resize() }
  private free() {
    const { clientWidth: w, clientHeight: h } = this.canvas, i = this.inset
    return { w, h, fw: Math.max(80, w - i.left - i.right), fh: Math.max(80, h - i.top - i.bottom) }
  }
  private fit(halfW: number, halfH: number) {
    const { h, fw, fh } = this.free(), t = Math.tan(MathUtils.degToRad(this.camera.fov / 2))
    return Math.max(halfH / (t * fh / h), halfW / (t * fw / h))
  }
  private resize() {
    const p = this.canvas.parentElement!, w = p.clientWidth, h = p.clientHeight
    if (!w || !h) return
    this.renderer.setPixelRatio(this.fullRatio); this.lowered = false; this.renderer.setSize(w, h, false)
    this.canvas.style.width = `${w}px`; this.canvas.style.height = `${h}px`
    this.camera.aspect = w / h
    const i = this.inset
    this.camera.setViewOffset(w, h, (i.right - i.left) / 2, (i.bottom - i.top) / 2, w, h)
    this.camera.updateProjectionMatrix()
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0; this.draw(performance.now())
  }
  private homeDistance() {
    const s = this.body!.bounds.getSize(v1)
    return this.fit(Math.max(s.x, s.z) / 2 * 1.06, s.y / 2 * 1.05) + s.z / 2
  }
  home(view: ViewName = 'front', animate = true) {
    if (!this.body) return
    const d = this.homeDistance()
    this.controls.maxDistance = d * 2
    this.moveTo(this.body.bounds.getCenter(new Vector3()), new Spherical(d, Math.PI / 2 - .03, AZIMUTH[view]), animate)
  }
  /** Turn to a side without losing the current subject. */
  view(name: ViewName) {
    if (!this.body) return
    const s = this.spherical()
    this.moveTo(this.controls.target.clone(), new Spherical(s.radius, Math.PI / 2 - .03, AZIMUTH[name]), true)
  }
  zoom(factor: number) {
    const s = this.spherical()
    s.radius = MathUtils.clamp(s.radius * factor, this.controls.minDistance, this.controls.maxDistance)
    this.moveTo(this.controls.target.clone(), s, true, 220)
  }
  /** Gentle move for a part the user clicked: keep the angle, only correct an awkward distance. */
  nudge(id: string) {
    const lp = this.body?.loaded.get(id); if (!lp) return
    const sp = lp.box.getBoundingSphere(new Sphere()), want = this.fitSphere(sp.radius), s = this.spherical()
    s.radius = MathUtils.clamp(s.radius, want, Math.max(want * 3.2, .5))
    this.moveTo(sp.center, s, true)
  }
  /** Bring parts into view from the side where they are least covered. Returns how much of them is exposed. */
  show(ids: string[], opts: { animate?: boolean; view?: ViewName } = {}): number {
    const lps = ids.map(i => this.body?.loaded.get(i)).filter(x => !!x)
    if (!lps.length) return 1
    const box = new Box3(); for (const l of lps) box.union(l.box)
    const sp = box.getBoundingSphere(new Sphere()), now = this.spherical()
    const options = opts.view ? [AZIMUTH[opts.view]] : [now.theta, 0, .7, -.7, Math.PI / 2, -Math.PI / 2, Math.PI, Math.PI - .7, Math.PI + .7]
    let best = { theta: options[0]!, phi: Math.PI / 2 - .12, seen: -1 }
    for (const [i, theta] of options.entries()) {
      const phi = i === 0 && !opts.view ? MathUtils.clamp(now.phi, .6, 2.3) : Math.PI / 2 - .12
      const seen = this.exposure(lps, v1.setFromSphericalCoords(1, phi, theta).clone())
      if (seen > best.seen + .12) best = { theta, phi, seen }
      if (seen > .85) break
    }
    // Covered from every side: it will be shown through faint surroundings, so use the familiar front view.
    if (best.seen < .35 && !opts.view) { best.theta = 0; best.phi = Math.PI / 2 - .12 }
    this.moveTo(sp.center, new Spherical(this.fitSphere(sp.radius), best.phi, best.theta), opts.animate ?? true)
    return best.seen
  }
  /** After looking at something deep inside, step back out of the body. */
  stepOut() {
    const s = this.spherical(); if (s.radius >= .7) return
    s.radius = .9; this.moveTo(this.controls.target.clone(), s, true)
  }
  private fitSphere(r: number) { return Math.max(.09, this.fit(r * 1.35, r * 1.35)) }
  private spherical() { return new Spherical().setFromVector3(v1.copy(this.camera.position).sub(this.controls.target)) }

  private moveTo(target: Vector3, to: Spherical, animate: boolean, ms = 750) {
    const t0 = this.controls.target.clone(), from = this.spherical(), end = target.clone()
    let dTheta = (to.theta - from.theta) % (2 * Math.PI)
    if (dTheta > Math.PI) dTheta -= 2 * Math.PI; if (dTheta < -Math.PI) dTheta += 2 * Math.PI
    const put = (k: number) => {
      this.controls.target.lerpVectors(t0, end, k)
      const s = new Spherical(from.radius * (to.radius / from.radius) ** k, MathUtils.lerp(from.phi, to.phi, k), from.theta + dTheta * k)
      this.camera.position.setFromSpherical(s).add(this.controls.target); this.camera.lookAt(this.controls.target)
    }
    if (!animate || reduced.matches || !from.radius || !isFinite(from.radius)) {
      this.tween = undefined; if (!from.radius) { from.radius = to.radius }
      put(1); this.controls.update(); return this.invalidate()
    }
    const start = performance.now()
    this.tween = now => { const k = Math.min(1, Math.max(0, (now - start) / ms)); put(ease(k)); return k < 1 }
    this.invalidate()
  }
  get settled() { return !this.tween && !this.frame }

  // ---------- drawing ----------
  invalidate() { this.frame ||= requestAnimationFrame(t => { this.frame = 0; this.draw(t) }) }

  private get fullRatio() { return Math.min(2, devicePixelRatio) }
  /** Keep movement smooth: if frames run late, draw fewer pixels until the picture comes to rest. */
  private pace(now: number) {
    const busy = this.frame !== 0, gap = now - this.lastDraw
    this.lastDraw = now
    if (busy && gap < 200) {
      this.slow = this.slow * .8 + gap * .2
      if (this.slow > 24 && this.motionScale > .5) { this.motionScale = Math.max(.5, this.motionScale - .25); this.slow = 16 }
    }
    // One slow moment, such as a shader compiling, should not blur every later movement.
    if (!busy && this.slow < 15) this.motionScale = Math.min(1, this.motionScale + .25)
    const lower = busy && this.motionScale < 1
    if (lower !== this.lowered || (lower && this.renderer.getPixelRatio() !== this.fullRatio * this.motionScale)) {
      this.lowered = lower
      this.renderer.setPixelRatio(this.fullRatio * (lower ? this.motionScale : 1))
    }
  }

  private draw(now: number) {
    if (this.tween) { if (!this.tween(now)) this.tween = undefined; this.invalidate() }
    const more = this.controls.update(); if ((more && this.controls.enableDamping) || this.moving) this.invalidate()
    this.pace(now)
    const d = this.camera.position.distanceTo(this.controls.target)
    this.camera.near = MathUtils.clamp(d * .04, .002, .08); this.camera.far = d + 4; this.camera.updateProjectionMatrix()
    this.renderer.clear()
    const layers = [...(this.body?.layers.values() ?? [])], { fade } = this.look
    const only = (set: Layer[], solids: boolean) => { for (const l of layers) l.mesh.visible = set.includes(l); this.solids.visible = solids; this.renderer.render(this.scene, this.camera) }
    const mode = (l: Layer, colour: boolean, alpha: number) => {
      l.material.colorWrite = colour; l.material.opacity = alpha
      const tr = alpha < 1; if (l.material.transparent !== tr) { l.material.transparent = tr; l.material.needsUpdate = true }
    }
    const op = (l: Layer) => (this.look.isolated ? 0 : this.layerOpacity(l.id))
    const full = fade ? [] : layers.filter(l => op(l) >= .999)
    for (const l of full) mode(l, true, 1)
    this.glasses.visible = full.some(l => l.id === 'nerves')
    only(full, true)
    this.glasses.visible = false
    const part = layers.filter(l => op(l) > .004 && !full.includes(l)).sort((a, b) => ORDER.indexOf(b.id) - ORDER.indexOf(a.id))
    // Each see-through shell writes depth first, then colour, so only its nearest surface shows.
    for (const shell of fade ? [part] : part.map(l => [l])) {
      if (!shell.length) continue
      const alpha = (l: Layer) => Math.min(.998, op(l)) * (fade ? GHOST : 1)
      for (const l of shell) mode(l, false, alpha(l))
      only(shell, false)
      for (const l of shell) mode(l, true, alpha(l))
      only(shell, false)
    }
  }

  // ---------- input ----------
  private bindPointer() {
    const c = this.canvas; let down: { x: number; y: number; id: number } | undefined, last: PointerEvent | undefined, queued = false
    c.addEventListener('pointerdown', e => { down = down ? undefined : { x: e.clientX, y: e.clientY, id: e.pointerId } })
    c.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return
      last = e; if (queued || this.moving || this.tween) return
      queued = true
      requestAnimationFrame(() => {
        queued = false; if (!last || this.moving || this.tween) return
        const hit = this.pickAt(last.clientX, last.clientY)
        this.setHover(hit?.part.part.id); this.onHover(hit, last.clientX, last.clientY)
      })
    })
    const leave = () => { last = undefined; this.setHover(undefined); this.onHover(undefined, 0, 0) }
    c.addEventListener('pointerleave', leave)
    this.controls.addEventListener('start', () => this.onHover(undefined, 0, 0))
    c.addEventListener('pointercancel', () => { down = undefined })
    c.addEventListener('pointerup', e => {
      const d = down; down = undefined
      if (!d || d.id !== e.pointerId || e.button !== 0) return
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > (e.pointerType === 'touch' ? 10 : 4)) return
      this.onPick(this.pickAt(e.clientX, e.clientY))
    })
  }
  private bindKeys() {
    this.canvas.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const s = this.spherical(), step = .22
      switch (e.key) {
        case 'ArrowLeft': s.theta -= step; break
        case 'ArrowRight': s.theta += step; break
        case 'ArrowUp': s.phi = Math.max(.05, s.phi - step); break
        case 'ArrowDown': s.phi = Math.min(Math.PI - .05, s.phi + step); break
        case '+': case '=': return this.zoom(.8)
        case '-': return this.zoom(1.25)
        default: return
      }
      e.preventDefault(); this.moveTo(this.controls.target.clone(), s, true, 200)
    })
  }
}
const v1 = new Vector3(), ndc = new Vector2(), caster = new Raycaster()
