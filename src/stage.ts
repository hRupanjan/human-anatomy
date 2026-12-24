import {
  Color, DirectionalLight, Group, MOUSE, type Object3D, HemisphereLight, MathUtils, Mesh, MeshStandardMaterial, PerspectiveCamera, Raycaster, Scene, Sphere, Spherical,
  Vector2, Vector3, WebGLRenderer, Box3, Ray, NoToneMapping, ACESFilmicToneMapping, SRGBColorSpace, Plane, PMREMGenerator, Texture, MeshPhysicalMaterial,
} from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { cutting, quality, showRoots, tissue, type Body, type Hit, type Layer, type LoadedPart } from './body'
import { ALL_STOPS, DEPTH_GROUPS, depthOpacity, type ViewLayer } from './data'

export type LayerMode = 'show' | 'faint' | 'hide'
export type ViewName = 'front' | 'back' | 'left' | 'right'
const AZIMUTH: Record<ViewName, number> = { front: 0, left: Math.PI / 2, back: Math.PI, right: -Math.PI / 2 }

/** Everything that decides what the canvas shows. */
export interface Look {
  depth: number
  stops: readonly number[]
  overrides: ReadonlyMap<ViewLayer, LayerMode>
  hidden: ReadonlySet<string>
  isolated?: ReadonlySet<string>
  /** Parts always drawn solid, whatever the layers say. */
  focus: ReadonlySet<string>
  selected?: string
  fade: boolean
}
/** A cut through the body: which way, and how far in from the front, the left side or the top (0 to 1). */
export type CutAxis = 'front' | 'side' | 'top'
export interface Cut { axis: CutAxis; at: number }
const CUT_DIR: Record<CutAxis, Vector3> = { front: new Vector3(0, 0, 1), side: new Vector3(1, 0, 0), top: new Vector3(0, 1, 0) }
export interface Inset { left: number; top: number; right: number; bottom: number }

const ORDER: ViewLayer[] = ['outline', ...DEPTH_GROUPS.flat()]
/** Clear in life: drawn as glass, so the iris behind them can be seen. */
const CLEAR = new Set(['cornea', 'anterior-chamber-of-eyeball', 'anterior-segment-of-eyeball', 'lens'])
const CARDS = new Set(['hairs-of-head', 'eyebrow', 'eyelashes'])
const FAINT = .2, GHOST = .17, GLASS = .5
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
  private look: Look = { depth: 0, stops: ALL_STOPS, overrides: new Map(), hidden: new Set(), focus: new Set(), fade: false }
  private opacity = new Map<ViewLayer, number>()
  private hover?: string
  private accent = new Color('#0d9488')
  private glassColor = new Color('#fff')
  private inset: Inset = { left: 0, top: 0, right: 0, bottom: 0 }
  /** Where the middle of the free space is drawn now; glides to where `inset` puts it. */
  private shift = new Vector2()
  private shiftFrom?: { at: Vector2; t: number }
  /** The whole body is in frame and should stay so when the free space changes. */
  private framed = true
  /** One frame for every stage of a place, so that sizes can be compared. */
  private common?: { size: Vector3; floor: boolean }
  private frame = 0
  private tween?: (now: number) => boolean
  private moving = false
  /** Resolution while moving, lowered on slow graphics; a still image is always drawn in full. */
  private motionScale = 1
  private lowered = false
  private lastDraw = 0
  private slow = 0
  private slowFrames = 0
  private qualityChoice = false
  private environment?: Texture
  private key!: DirectionalLight
  private fill!: DirectionalLight
  private rim!: DirectionalLight
  private hemi!: HemisphereLight
  onQuality: (high: boolean) => void = () => {}
  /** Called with the part under the pointer, or undefined. */
  onHover: (hit: Hit | undefined, x: number, y: number) => void = () => {}
  onPick: (hit: Hit | undefined) => void = () => {}
  /** The visitor turned, moved or zoomed the body by hand. */
  onTouch: () => void = () => {}
  /** Called when the camera moved: its angle around the body, and screen pixels per metre at the subject. */
  onCamera: (theta: number, scale: number) => void = () => {}

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.autoClear = false
    this.renderer.toneMapping = NoToneMapping
    this.renderer.outputColorSpace = SRGBColorSpace
    // Studio lighting that travels with the viewer, so no side of the body is ever in the dark.
    const key = new DirectionalLight('#fffaf2', 2.5), fill = new DirectionalLight('#e8f0ff', .55), rim = new DirectionalLight('#ffffff', .7)
    key.position.set(-1.1, 1.5, 1.6); fill.position.set(1.8, .1, 1); rim.position.set(.6, 1.2, -1.6)
    for (const l of [key, fill, rim]) { this.camera.add(l, l.target); l.target.position.set(0, 0, 0) }
    this.key = key; this.fill = fill; this.rim = rim
    this.hemi = new HemisphereLight('#ffffff', '#a99c92', 1.2)
    this.scene.add(this.camera, this.hemi, this.solids, this.glasses)
    let saved: string | null = null
    try { saved = localStorage.getItem('anatomy-quality') } catch { /* storage may be unavailable */ }
    this.qualityChoice = saved === 'high' || saved === 'simple'
    this.setQuality(saved !== 'simple', false)
    new HDRLoader().load('env/photo_studio_01_1k.hdr', hdr => {
      const pmrem = new PMREMGenerator(this.renderer)
      this.environment = pmrem.fromEquirectangular(hdr).texture
      hdr.dispose(); pmrem.dispose()
      if (quality.value) this.scene.environment = this.environment
      this.invalidate()
    }, undefined, () => console.warn('Studio environment could not be loaded'))
    this.controls = new OrbitControls(this.camera, canvas)
    Object.assign(this.controls, { enableDamping: !reduced.matches, dampingFactor: .12, zoomToCursor: true, rotateSpeed: .75, zoomSpeed: 1.1, minDistance: .03, screenSpacePanning: true, minPolarAngle: .05, maxPolarAngle: Math.PI - .05 })
    reduced.addEventListener('change', () => { this.controls.enableDamping = !reduced.matches })
    this.controls.addEventListener('change', () => this.invalidate())
    const before = new Vector3(); let distance = 1, wasFramed = true
    this.controls.addEventListener('start', () => { this.tween = undefined; this.moving = true; before.copy(this.controls.target); distance = this.spherical().radius; wasFramed = this.framed; this.framed = false; this.setHover(undefined); this.onTouch() })
    // Only turning the body leaves all of it in frame.
    this.controls.addEventListener('end', () => { this.moving = false; this.framed = wasFramed && before.equals(this.controls.target) && Math.abs(this.spherical().radius / distance - 1) < .001 })
    canvas.addEventListener('webglcontextrestored', () => this.invalidate())
    this.bindPointer(); this.bindKeys()
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement!)
    this.resize()
  }

  get highQuality() { return quality.value === 1 }
  setQuality(high: boolean, remember = true) {
    quality.value = high ? 1 : 0
    if (remember) { this.qualityChoice = true; try { localStorage.setItem('anatomy-quality', high ? 'high' : 'simple') } catch { /* storage may be unavailable */ } }
    this.renderer.toneMapping = high ? ACESFilmicToneMapping : NoToneMapping
    this.renderer.toneMappingExposure = high ? 1 : 1
    this.key.intensity = high ? 1.5 : 2.5; this.fill.intensity = high ? .4 : .55; this.rim.intensity = high ? .5 : .7; this.hemi.intensity = high ? .55 : 1.2
    this.scene.environment = high ? this.environment ?? null : null
    this.scene.environmentIntensity = .45
    this.scene.traverse(o => {
      if (!(o instanceof Mesh)) return
      const mats = Array.isArray(o.material) ? o.material : [o.material]
      for (const m of mats) if (m instanceof MeshPhysicalMaterial) {
        const id = m.userData['tissue']
        m.sheen = high && id === 'skin' ? .2 : 0; m.clearcoat = high ? m.userData['cornea'] ? 1 : id === 'organs' ? .28 : 0 : 0
      }
    })
    this.onQuality(high); this.setLook(this.look)
  }

  // ---------- content ----------
  setBody(body: Body | undefined) {
    this.setHover(undefined)
    for (const l of this.body?.layers.values() ?? []) l.mesh.removeFromParent()
    for (const m of this.solid.values()) this.dropSolid(m)
    for (const m of this.glass.values()) this.dropSolid(m)
    this.solid.clear(); this.glass.clear(); this.hover = undefined
    this.body = body
    this.controls.minDistance = .03 * this.unit
    for (const l of body?.layers.values() ?? []) this.scene.add(l.mesh)
    this.setLook(this.look); this.setCut(this.cut)
  }
  /** Take away everything in front of a plane, to see inside. */
  setCut(c: Cut | undefined) {
    const was = !!this.cut, turn = c && this.body && c.axis !== this.faced; this.cut = c; if (this.body) this.faced = c?.axis; cutting.value = c && this.body ? 1 : 0
    // Face the cut surface.
    if (turn && this.body) { if (c.axis === 'top') { const s = this.spherical(); this.moveTo(this.controls.target.clone(), new Spherical(s.radius, .35, 0), true) } else this.view(c.axis === 'side' ? 'left' : 'front') }
    if (was !== !!c && this.body) this.setLook(this.look)
    if (c && this.body) {
      const n = CUT_DIR[c.axis], b = this.body.bounds, hi = n.dot(b.max), lo = n.dot(b.min)
      this.cutPlane.set(n.clone().negate(), hi - (hi - lo) * c.at)
    }
    this.renderer.clippingPlanes = cutting.value ? [this.cutPlane] : []
    this.invalidate()
  }
  private cut?: Cut
  private overlay = new Scene()
  private ticks = new Map<string, (now: number) => boolean>()
  /** Drawn over everything, such as the flow dots, under a name; `tick` returns true to keep animating. */
  setOverlay(name: string, o: Object3D | undefined, tick?: (now: number) => boolean) {
    for (const c of this.overlay.children.filter(c => c.name === name)) c.removeFromParent()
    if (o) { o.name = name; this.overlay.add(o) }
    if (o && tick) this.ticks.set(name, tick); else this.ticks.delete(name)
    this.invalidate()
  }
  private faced?: CutAxis
  private readonly cutPlane = new Plane()
  private get unit() { return this.body?.unit ?? 1 }
  setFrame(common: { size: Vector3; floor: boolean } | undefined) { this.common = common }
  /** Parts were moved by `body.pose`: bring the ones drawn on their own along. */
  posed() {
    for (const set of [this.solid, this.glass]) for (const [id, m] of set) m.matrix.copy(this.body!.loaded.get(id)!.matrix)
    this.invalidate()
  }
  /** The body changed size: keep all of it in frame, unless the visitor is looking at something closer. */
  refit() { if (this.framed && !this.moving && this.body) this.home(undefined, false) }
  /** Hold the present picture over the canvas, and fade it out once the returned function is called. */
  freeze(): () => void {
    if (reduced.matches || !this.body) return () => {}
    this.draw(performance.now())
    const c = this.canvas, copy = document.createElement('canvas')
    copy.width = c.width; copy.height = c.height; copy.className = 'frozen'; copy.style.cssText = c.style.cssText; copy.setAttribute('aria-hidden', 'true')
    copy.getContext('2d')!.drawImage(c, 0, 0)
    c.after(copy)
    return () => {
      requestAnimationFrame(() => copy.classList.add('gone'))
      setTimeout(() => copy.remove(), 650)
    }
  }
  layersAdded(layers: Layer[]) { for (const l of layers) this.scene.add(l.mesh); this.setLook(this.look) }

  setLook(look: Look) {
    this.look = look
    const body = this.body
    if (!body) return this.invalidate()
    for (const group of DEPTH_GROUPS) for (const id of group) {
      const mode = look.overrides.get(id)
      this.opacity.set(id, mode === 'show' ? 1 : mode === 'faint' ? FAINT : mode === 'hide' ? 0 : depthOpacity(id, look.depth, look.stops))
    }
    // Whole skin covers these, so they need no drawing. Eyes and genitals belong to other layers and stay.
    if (this.opacity.get('skin') === 1 && body.layers.has('skin') && body.layers.has('fat') && !look.isolated && !look.hidden.size && !this.cut) for (const id of ['fat', 'fascia', 'muscles', 'vessels', 'lymph', 'joints', 'bones'] as const) this.opacity.set(id, 0)
    this.opacity.set('outline', GLASS)
    const want = new Set([...look.focus, ...(look.isolated ?? [])].filter(id => body.loaded.has(id) && !look.hidden.has(id) && (!look.isolated || look.isolated.has(id))))
    // Let partial coverage reveal opaque skin. During a layer transition
    // the cards stay in the batch for its matching depth and colour passes.
    const skin = body.layers.get('skin')
    showRoots.value = look.hidden.has('hairs-of-head') || (look.isolated && !look.isolated.has('hairs-of-head')) ? 0 : 1
    if (this.highQuality && skin?.material.map && !look.fade && !look.isolated && this.layerOpacity('skin') >= .999) {
      for (const { part } of skin.parts) if (CARDS.has(part.slug) && !look.hidden.has(part.id)) want.add(part.id)
    }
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
    const m = new Mesh(lp.layer.slice(lp.instance), tissue(lp.layer.id, lp.layer.material.map))
    m.matrixAutoUpdate = false; m.matrix.copy(lp.matrix); m.frustumCulled = false; m.name = lp.part.id
    if (lp.layer.material.map && CARDS.has(lp.part.slug)) {
      const mat = m.material as MeshStandardMaterial
      mat.defines = { ...mat.defines, BLEND_CARDS: 1 }
      // Occlude the far side of the ponytail through overlapping cards.
      mat.transparent = true; mat.depthWrite = lp.part.slug === 'hairs-of-head'
    }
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
      else {
        const cornea = lp.part.slug === 'cornea'
        Object.assign(mat, { transparent: true, opacity: cornea ? .035 : .012, depthWrite: false, roughness: cornea ? .055 : .15 })
        if (cornea && mat instanceof MeshPhysicalMaterial) {
          mat.color.set('#ecf7ff')
          mat.specularIntensity = 1
          mat.ior = 1.376
          mat.clearcoat = quality.value
          mat.clearcoatRoughness = .035
          mat.userData['cornea'] = true
          // Keep specular reflections visible through the clear tissue.
          // Ordinary alpha blending would dim them along with the diffuse light.
          const compile = mat.onBeforeCompile
          mat.customProgramCacheKey = () => 'tissue-cornea'
          mat.onBeforeCompile = (shader, renderer) => {
            compile.call(mat, shader, renderer)
            shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
if (uQuality > .5) {
  vec3 reflection = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
  float weight = clamp(max(max(reflection.r, reflection.g), reflection.b), 0., .85);
  diffuseColor.a += weight;
  outgoingLight = (outgoingLight * opacity + reflection) / diffuseColor.a;
}
#include <opaque_fragment>`)
          }
        }
      }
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

  setTheme(background: string, accent: string, glass: string) {
    this.glassColor.set(glass); this.renderer.setClearColor(new Color(background)); this.accent.set(accent); this.tint(); this.invalidate()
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
    if (this.look.hidden.has(id) || lp.layer.id === 'outline') return false
    if (this.solid.has(id)) return true
    return !this.look.isolated && this.layerOpacity(lp.layer.id) >= .5
  }
  pickAt(x: number, y: number): Hit | undefined {
    if (!this.body) return
    const r = this.canvas.getBoundingClientRect()
    caster.setFromCamera(ndc.set((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2), this.camera)
    const ray = caster.ray
    // Start past the cut, so what was cut away cannot be picked.
    if (this.renderer.clippingPlanes.length && this.cutPlane.distanceToPoint(ray.origin) < 0) { const at = ray.intersectPlane(this.cutPlane, new Vector3()); if (!at) return; ray.origin.copy(at) }
    if (this.look.fade) { const h = this.body.pick(ray, lp => this.solid.has(lp.part.id)); if (h) return h }
    return this.body.pick(ray, this.solidAt)
  }
  /** Share of a part that can be seen from a direction with nothing in front of it. */
  private exposure(lps: LoadedPart[], dir: Vector3): number {
    const ids = new Set(lps.map(l => l.part.id)); let seen = 0, n = 0
    for (const lp of lps.slice(0, 6)) for (const p of this.body!.samples(lp, Math.max(4, Math.floor(16 / lps.length)))) {
      const hit = this.body!.pick(new Ray(p.clone().addScaledVector(dir, 3 * this.unit), dir.clone().negate()), l => ids.has(l.part.id) || this.solidAt(l))
      n++; if (hit && ids.has(hit.part.part.id)) seen++
    }
    return n ? seen / n : 1
  }

  // ---------- camera ----------
  setInset(i: Inset) {
    const o = this.inset
    if (o.left === i.left && o.right === i.right && o.top === i.top && o.bottom === i.bottom) return
    this.inset = i
    this.shiftFrom = { at: this.shift.clone(), t: performance.now() }
    if (this.framed && this.body) this.home(undefined, true, 420)
    this.invalidate()
  }
  /** Returns true while the picture is still gliding. */
  private glide(now: number) {
    const { w, h } = this.free(), i = this.inset, to = v2.set((i.right - i.left) / 2, (i.bottom - i.top) / 2), f = this.shiftFrom
    const k = !f || reduced.matches ? 1 : Math.min(1, Math.max(0, (now - f.t) / 420))
    if (f && k < 1) this.shift.lerpVectors(f.at, to, ease(k)); else { this.shift.copy(to); this.shiftFrom = undefined }
    this.camera.setViewOffset(w, h, this.shift.x, this.shift.y, w, h)
    return k < 1
  }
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
    if (this.framed && this.body) this.home(undefined, false)
    if (this.frame) cancelAnimationFrame(this.frame)
    this.frame = 0; this.draw(performance.now())
  }
  private homeDistance() {
    const s = this.common?.size ?? this.body!.bounds.getSize(v1)
    return this.fit(Math.max(s.x, s.z) / 2 * 1.06, s.y / 2 * 1.05) + s.z / 2
  }
  /** The whole body, from a named side or from where the visitor is standing. */
  home(view?: ViewName, animate = true, ms?: number) {
    if (!this.body) return
    const d = this.homeDistance(), middle = this.body.bounds.getCenter(new Vector3()), now = this.spherical()
    if (this.common?.floor) middle.y = this.body.bounds.min.y + this.common.size.y / 2
    this.controls.maxDistance = d * 2
    this.framed = true
    // While cut open, face the cut.
    const top = !view && this.cut?.axis === 'top', fresh = !view && (!now.radius || !!this.cut)
    this.moveTo(middle, new Spherical(d, top ? .35 : view || fresh ? Math.PI / 2 - .03 : now.phi, view ? AZIMUTH[view] : fresh && this.cut ? AZIMUTH[this.cut.axis === 'side' ? 'left' : 'front'] : now.theta), animate, ms)
  }
  /** Turn to a side without losing the current subject. */
  view(name: ViewName) {
    if (!this.body) return
    const s = this.spherical()
    this.moveTo(this.controls.target.clone(), new Spherical(s.radius, Math.PI / 2 - .03, AZIMUTH[name]), true)
  }
  zoom(factor: number) {
    this.framed = false
    const s = this.spherical()
    s.radius = MathUtils.clamp(s.radius * factor, this.controls.minDistance, this.controls.maxDistance)
    this.moveTo(this.controls.target.clone(), s, true, 220)
  }
  /** Gentle move for a part the user clicked: keep the angle, only correct an awkward distance. */
  nudge(id: string) {
    const lp = this.body?.loaded.get(id); if (!lp) return
    this.framed = false
    const sp = lp.box.getBoundingSphere(new Sphere()), want = this.fitSphere(sp.radius), s = this.spherical()
    s.radius = MathUtils.clamp(s.radius, want, Math.max(want * 3.2, .5 * this.unit))
    this.moveTo(sp.center, s, true)
  }
  /** Frame the combined bounds of the named parts. */
  frameParts(ids: Iterable<string>) {
    const box = new Box3()
    for (const id of ids) { const lp = this.body?.loaded.get(id), part = this.body?.byId.get(id); if (lp) box.union(lp.box); else if (part) { const b = part.box; box.expandByPoint(new Vector3(b[0], b[1], b[2])); box.expandByPoint(new Vector3(b[3], b[4], b[5])) } }
    if (box.isEmpty()) return
    this.framed = false
    const sp = box.getBoundingSphere(new Sphere()), s = this.spherical()
    s.radius = this.fitSphere(sp.radius); this.moveTo(sp.center, s, true)
  }
  /** Bring parts into view from the side where they are least covered. Returns how much of them is exposed. */
  show(ids: string[], opts: { animate?: boolean; view?: ViewName } = {}): number {
    const lps = ids.map(i => this.body?.loaded.get(i)).filter(x => !!x)
    if (!lps.length) return 1
    this.framed = false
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
    const s = this.spherical(); if (s.radius >= .7 * this.unit) return
    s.radius = .9 * this.unit; this.moveTo(this.controls.target.clone(), s, true)
  }
  private fitSphere(r: number) { return Math.max(.09 * this.unit, this.fit(r * 1.35, r * 1.35)) }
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
      // Ignore initial shader compilation and require sustained slow motion before opting down.
      if (!this.qualityChoice && this.highQuality) {
        this.slowFrames = this.motionScale <= .5 && this.slow > 24 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1)
        if (this.slowFrames > 90) this.setQuality(false)
      }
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
    if (this.glide(now)) this.invalidate()
    // Animations step first, so their frames count as movement and the picture is posed before it is drawn.
    if (this.overlay.children.length) { let more = false; for (const t of this.ticks.values()) more = t(now) || more; if (more) this.invalidate() }
    // While animating, wait for the last picture to finish: some graphics drivers otherwise queue frames up and then stall for a quarter second.
    if (this.frame) this.renderer.getContext().finish()
    this.pace(now)
    const d = this.camera.position.distanceTo(this.controls.target), u = this.unit
    this.camera.near = MathUtils.clamp(d * .04, .002 * u, Math.max(.08 * u, d * .01)); this.camera.far = d + 4 * u; this.camera.updateProjectionMatrix()
    this.onCamera(this.controls.getAzimuthalAngle(), this.canvas.clientHeight / (2 * Math.tan(MathUtils.degToRad(this.camera.fov / 2)) * d))
    this.renderer.clear()
    const layers = [...(this.body?.layers.values() ?? [])], { fade } = this.look
    const only = (set: Layer[], solids: boolean) => { for (const l of layers) l.mesh.visible = set.includes(l); this.solids.visible = solids; this.renderer.render(this.scene, this.camera) }
    const mode = (l: Layer, colour: boolean, alpha: number) => {
      if (l.id === 'outline') l.material.color.copy(this.glassColor)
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
      const alpha = (l: Layer) => Math.min(.998, op(l)) * (fade && l.id !== 'outline' ? GHOST : 1)
      for (const l of shell) mode(l, false, alpha(l))
      only(shell, false)
      for (const l of shell) mode(l, true, alpha(l))
      only(shell, false)
    }
    if (this.overlay.children.length) this.renderer.render(this.overlay, this.camera)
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
      if (!d || d.id !== e.pointerId || e.button !== 0 || this.controls.mouseButtons.LEFT === MOUSE.PAN) return
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > (e.pointerType === 'touch' ? 10 : 4)) return
      this.onPick(this.pickAt(e.clientX, e.clientY))
    })
  }
  private bindKeys() {
    let space = false
    const setSpace = (on: boolean) => {
      space = on; this.controls.mouseButtons.LEFT = on ? MOUSE.PAN : MOUSE.ROTATE
      this.canvas.style.cursor = on ? 'grab' : ''
    }
    // Only when nothing else wants the key: Space still presses a focused button.
    window.addEventListener('keydown', e => {
      if (e.code !== 'Space' || (e.target !== this.canvas && e.target !== document.body) || e.ctrlKey || e.metaKey || e.altKey) return
      e.preventDefault(); if (!space) setSpace(true)
    })
    window.addEventListener('keyup', e => { if (e.code === 'Space' && space) { e.preventDefault(); setSpace(false) } })
    window.addEventListener('blur', () => setSpace(false))
    this.canvas.addEventListener('pointerdown', e => { if (space && e.button === 0) this.canvas.style.cursor = 'grabbing' })
    window.addEventListener('pointerup', () => { if (space) this.canvas.style.cursor = 'grab' })
    this.canvas.addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const s = this.spherical(), step = .22
      if (e.shiftKey && e.key.startsWith('Arrow')) {
        const right = new Vector3().setFromMatrixColumn(this.camera.matrix, 0), up = new Vector3().setFromMatrixColumn(this.camera.matrix, 1)
        const target = this.controls.target.clone(), amount = s.radius * .1
        if (e.key === 'ArrowLeft') target.addScaledVector(right, -amount)
        else if (e.key === 'ArrowRight') target.addScaledVector(right, amount)
        else if (e.key === 'ArrowUp') target.addScaledVector(up, amount)
        else if (e.key === 'ArrowDown') target.addScaledVector(up, -amount)
        else return
        e.preventDefault(); this.framed = false; this.onTouch(); this.moveTo(target, s, true, 200); return
      }
      switch (e.key) {
        case 'ArrowLeft': s.theta -= step; break
        case 'ArrowRight': s.theta += step; break
        case 'ArrowUp': s.phi = Math.max(.05, s.phi - step); break
        case 'ArrowDown': s.phi = Math.min(Math.PI - .05, s.phi + step); break
        case '+': case '=': return this.zoom(.8)
        case '-': return this.zoom(1.25)
        default: return
      }
      e.preventDefault(); this.onTouch(); this.moveTo(this.controls.target.clone(), s, true, 200)
    })
  }
}
const v1 = new Vector3(), v2 = new Vector2(), ndc = new Vector2(), caster = new Raycaster()
