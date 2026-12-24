import { BufferAttribute, BufferGeometry, Color, Group, IcosahedronGeometry, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, Points, PointsMaterial, Vector3 } from 'three'
import type { Sex } from './data'
import { disc } from './flow'

/** A pin prick: the signal runs from the skin along the nerves to the spinal cord, up to the brain, and back out as a reflex.
 * Nerve paths come from pipeline/routes.py; each line runs towards the cord and says which line it joins, and where. */
/** All nerve points in mm; `next` is the step towards the cord along the shortest way, -1 on the cord, which runs upwards. */
export interface Nerves { p: number[]; next: number[]; lines: { id: string; s: number; n: number }[]; cord: { s: number; n: number }; thalamus: Record<'l' | 'r', number[]>; 'postcentral-gyrus': Record<'l' | 'r', number[]>; 'precentral-gyrus': Record<'l' | 'r', number[]>; medulla: number[] }

/** Typical conduction speeds, metres a second. Sharp pain: thin myelinated A-delta fibres. Dull pain: unmyelinated C fibres. Reflex: large motor fibres (70 to 120). Real times vary from person to person; these show the order and rough size. */
export const SPEEDS = { sharp: 20, dull: 1, motor: 80 }
const SYNAPSE = .001 // seconds at each relay
/** How much slower than life the pulse is drawn. */
export const SLOW = 25

export interface Prick { feel: number; cord: number; reflex: number; brain: number; dull: number; nerve: string; length: number }
export const v = (a: number[], i: number) => new Vector3(a[i * 3]! / 1000, a[i * 3 + 1]! / 1000, a[i * 3 + 2]! / 1000)

export class Pain {
  readonly group = new Group()
  private said = -1
  private run?: { up: Vector3[]; out: Vector3[]; cum: number[]; outCum: number[]; t0: number; prick: Prick; at: Vector3; brain: Vector3 }
  private head = dots('#ffd34d', 12); private back = dots('#3ccf7a', 10)
  private ring = new Mesh(new IcosahedronGeometry(1, 2), new MeshBasicMaterial({ color: '#ff4b3a', transparent: true, depthTest: false }))
  private glow = new Mesh(new IcosahedronGeometry(.012, 2), new MeshBasicMaterial({ color: '#ffd34d', transparent: true, depthTest: false }))
  private trail = new Line(new BufferGeometry(), new LineBasicMaterial({ color: '#ffb020', transparent: true, opacity: .55, depthTest: false }))
  /** Where each point has moved to while the body moves. */
  warp?: (p: Vector3) => Vector3
  onStep: (passed: (keyof Omit<Prick, 'nerve' | 'length'>)[]) => void = () => {}
  private constructor(private n: Nerves) {
    for (const o of [this.trail, this.ring, this.glow, this.head, this.back]) { o.renderOrder = 12; this.group.add(o) }
    this.group.visible = false
  }
  static load(sex: Sex) { return fetch(`data/${sex}/nerves.json`).then(r => r.json() as Promise<Nerves>).then(n => new Pain(n)) }

  /** Start a prick at a point on the body; returns the times, in seconds of real life. */
  prick(at: Vector3, now: number): Prick {
    const N = this.n, count = N.p.length / 3; let best = Infinity, k = 0
    for (let j = 0; j < count; j++) { const d = v(N.p, j).distanceToSquared(at); if (d < best) { best = d; k = j } }
    const nerve = N.lines.find(l => k >= l.s && k < l.s + l.n)!.id
    // Along the nerves to the cord, then up the cord.
    const up: Vector3[] = [at.clone()]; let guard = 0
    while (N.next[k]! >= 0 && guard++ < 5000) { up.push(v(N.p, k)); k = N.next[k]! }
    const entry = up.length
    for (let j = Math.max(k, N.cord.s); j < N.cord.s + N.cord.n; j++) up.push(v(N.p, j))
    // Pain from one side is felt in the other half of the brain: the pathway crosses in the spinal cord.
    const s = at.x > 0 ? 'r' : 'l', brain = v(this.n['postcentral-gyrus'][s], 0)
    up.push(v(this.n.thalamus[s], 0), brain)
    const cum = [0]; for (let k = 1; k < up.length; k++) cum.push(cum[k - 1]! + up[k]!.distanceTo(up[k - 1]!))
    const periph = cum[entry - 1] ?? 0, central = cum.at(-1)! - periph
    const out = up.slice(0, entry).reverse(), outCum = [0]; for (let k = 1; k < out.length; k++) outCum.push(outCum[k - 1]! + out[k]!.distanceTo(out[k - 1]!))
    const toCord = periph / SPEEDS.sharp, prick: Prick = {
      feel: 0, cord: toCord, reflex: toCord + 2 * SYNAPSE + periph / SPEEDS.motor, brain: toCord + 2 * SYNAPSE + central / SPEEDS.sharp,
      dull: periph / SPEEDS.dull + 2 * SYNAPSE + central / SPEEDS.sharp, nerve, length: periph,
    }
    this.trail.geometry.dispose(); this.trail.geometry = new BufferGeometry().setFromPoints(up)
    this.run = { up, out, cum, outCum, t0: now, prick, at: at.clone(), brain }; this.said = -1
    this.group.visible = true; this.ring.position.copy(at); this.glow.position.copy(brain)
    return prick
  }
  stop() { this.run = undefined; this.group.visible = false }

  /** Move the pulses on; returns whether still moving. */
  tick(now: number): boolean {
    const r = this.run; if (!r) return false
    const t = (now - r.t0) / 1000 / SLOW, p = r.prick, last = r.cum.at(-1)!
    // Sharp signal: at A-delta speed to the cord, a relay, then on up to the brain.
    const dist = t < p.cord ? t * SPEEDS.sharp : Math.min(last, p.length + Math.max(0, t - p.cord - 2 * SYNAPSE) * SPEEDS.sharp)
    const w = this.warp, up = w ? r.up.map(w) : r.up, out = w ? r.out.map(w) : r.out
    if (w) { this.trail.geometry.setFromPoints(up); this.ring.position.copy(w(r.at)) }
    place(this.head, up, r.cum, dist)
    // The reflex goes back out to the muscles from the cord.
    const back = t > p.cord + 2 * SYNAPSE ? (t - p.cord - 2 * SYNAPSE) * SPEEDS.motor : -1
    this.back.visible = back >= 0 && back <= r.outCum.at(-1)!; if (this.back.visible) place(this.back, out, r.outCum, back)
    const ring = Math.min(1, t / .03); this.ring.scale.setScalar(.004 + .02 * ring); (this.ring.material as MeshBasicMaterial).opacity = 1 - ring * .8
    const lit = t >= p.brain; this.glow.visible = lit; (this.glow.material as MeshBasicMaterial).opacity = lit ? .45 + .35 * Math.sin(now / 150) : 0
    const passed = (['cord', 'reflex', 'brain', 'dull'] as const).filter(k => t >= p[k])
    if (passed.length !== this.said) { this.said = passed.length; this.onStep(passed) }
    return t < p.dull + .2
  }
}

export function dots(color: string, size: number) {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(3 * 6), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(3 * 6), 3))
  const c = new Color(color), col = g.getAttribute('color') as BufferAttribute
  for (let i = 0; i < 6; i++) col.setXYZ(i, c.r * (1 - i / 7), c.g * (1 - i / 7), c.b * (1 - i / 7))
  return new Points(g, new PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, map: disc(), alphaTest: .5, depthTest: false, transparent: true }))
}
/** A pulse and a short tail, `d` metres along a path. */
export function place(p: Points, path: Vector3[], cum: number[], d: number) {
  const pos = p.geometry.getAttribute('position') as BufferAttribute
  for (let i = 0; i < 6; i++) {
    const x = Math.max(0, d - i * .012); let k = cum.findIndex(c => c >= x); if (k <= 0) k = 1
    const a = path[k - 1]!, b = path[k]!, f = (x - cum[k - 1]!) / Math.max(1e-9, cum[k]! - cum[k - 1]!)
    pos.setXYZ(i, a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f)
  }
  pos.needsUpdate = true
}
