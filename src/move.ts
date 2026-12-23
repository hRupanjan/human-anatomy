import { BufferAttribute, BufferGeometry, Color, Group, Line, LineBasicMaterial, Matrix4, Quaternion, Vector3 } from 'three'
import { moving, SEGMENTS, type Body, type LoadedPart } from './body'
import type { Sex } from './data'
import { dots, place, SLOW, SPEEDS, v, type Nerves } from './pain'

/** Moving the body: joints from pipeline/joints.py, segments between them, and movements that show the signal from the brain,
 * the muscles that contract and those that relax, and the limb moving. */
export type Side = 'l' | 'r'
type Joint = 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle'
/** A joint turned by degrees. Bending (flex) moves the part beyond it forwards, or for the knee, backwards when negative;
 * at the ankle, positive lifts the toes. Abduct lifts the arm out to the side. */
type Turn = [Joint, number, ('flex' | 'abduct')?]
export interface MoveDef { id: string; label: string; limb: 'arm' | 'leg'; pose: Turn[]; agonists: string[]; nerve: string; antagonists: string[]; backNerve: string; note: string; who: [string, string] }

const HAMSTRINGS = ['long-head-of-biceps-femoris', 'short-head-of-biceps-femoris', 'semitendinosus-muscle', 'semimembranosus-muscle']
const BICEPS = ['long-head-of-biceps-brachii', 'short-head-of-biceps-brachii', 'brachialis-muscle'], TRICEPS = ['long-head-of-triceps-brachii', 'lateral-head-of-triceps-brachii', 'medial-head-of-triceps-brachii']
export const MOVES: MoveDef[] = [
  { id: 'elbow', who: ['biceps and brachialis', 'triceps'], label: 'Bend the elbow', limb: 'arm', pose: [['elbow', 100]], agonists: BICEPS, nerve: 'musculocutaneous-nerve', antagonists: TRICEPS, backNerve: 'radial-nerve',
    note: 'Muscles only pull, so they work in pairs: one bends the elbow, the other straightens it.' },
  { id: 'arm', who: ['deltoid and supraspinatus', 'latissimus dorsi'], label: 'Raise the arm', limb: 'arm', pose: [['shoulder', 75, 'abduct']], agonists: ['acromial-part-of-deltoid-muscle', 'supraspinatus-muscle'], nerve: 'axillary-nerve', antagonists: ['latissimus-dorsi-muscle'], backNerve: 'thoracodorsal-nerve',
    note: 'The supraspinatus helps start the lift and works with the deltoid as the arm rises. The signal is drawn to the deltoid; the supraspinatus has its own nerve, the suprascapular.' },
  { id: 'knee', who: ['hamstrings', 'quadriceps'], label: 'Bend the knee', limb: 'leg', pose: [['knee', -90]], agonists: HAMSTRINGS, nerve: 'sciatic-nerve', antagonists: ['rectus-femoris-muscle', 'vastus-lateralis-muscle', 'vastus-medialis-muscle', 'vastus-intermedius-muscle'], backNerve: 'femoral-nerve',
    note: 'The back of the thigh bends the knee; the front of the thigh straightens it.' },
  { id: 'hip', who: ['iliopsoas and rectus femoris', 'hamstrings'], label: 'Lift the leg', limb: 'leg', pose: [['hip', 65], ['knee', -60]], agonists: ['iliacus-muscle', 'psoas-major', 'rectus-femoris-muscle'], nerve: 'femoral-nerve', antagonists: HAMSTRINGS, backNerve: 'sciatic-nerve',
    note: 'Iliopsoas and rectus femoris lift the thigh. The signal is drawn along the femoral nerve; psoas major is supplied straight from lumbar nerves.' },
  { id: 'fist', who: ['finger flexors', 'finger extensors'], label: 'Make a fist', limb: 'arm', pose: [['wrist', 45]], agonists: ['humero-ulnar-head-of-flexor-digitorum-superficialis', 'radial-head-of-flexor-digitorum-superficialis', 'flexor-digitorum-profundus'], nerve: 'median-nerve', antagonists: ['extensor-digitorum'], backNerve: 'radial-nerve',
    note: 'The forearm finger flexors curl the fingers. The hand bends as a simplified stand-in for individual fingers.' },
  { id: 'walk', who: ['leg muscles', 'leg muscles'], label: 'Walk', limb: 'leg', pose: [], agonists: HAMSTRINGS, nerve: 'sciatic-nerve', antagonists: ['rectus-femoris-muscle'], backNerve: 'femoral-nerve',
    note: 'A simplified gait cycle: the legs alternate as the arms swing in opposition.' },
  { id: 'ankle', who: ['calf muscles', 'tibialis anterior'], label: 'Point the foot', limb: 'leg', pose: [['ankle', -35]], agonists: ['medial-head-of-gastrocnemius', 'lateral-head-of-gastrocnemius', 'soleus-muscle'], nerve: 'tibial-nerve', antagonists: ['tibialis-anterior-muscle'], backNerve: 'deep-fibular-nerve',
    note: 'As in standing on tiptoe; the front of the shin lifts the foot back.' },
]
/** Pulling away from a prick, started by the reflex in the spinal cord. */
export const WITHDRAW: Record<'arm' | 'leg', MoveDef> = {
  arm: { id: 'withdraw-arm', who: ['biceps and brachialis', 'triceps'], label: 'Pull away', limb: 'arm', pose: [['elbow', 95], ['shoulder', 25]], agonists: BICEPS, nerve: 'musculocutaneous-nerve', antagonists: TRICEPS, backNerve: 'radial-nerve', note: '' },
  leg: { id: 'withdraw-leg', who: ['hamstrings, iliopsoas and tibialis anterior', 'vasti'], label: 'Pull away', limb: 'leg', pose: [['hip', 40], ['knee', -70], ['ankle', 15]], agonists: [...HAMSTRINGS, 'iliacus-muscle', 'tibialis-anterior-muscle'], nerve: 'sciatic-nerve', antagonists: ['vastus-lateralis-muscle', 'vastus-medialis-muscle'], backNerve: 'femoral-nerve', note: '' },
}

// ---------- the skeleton ----------
type Seg = { name: string; a: Vector3; b: Vector3; r: number; parent: number }
const OF_JOINT: Record<Joint, string> = { shoulder: 'arm', elbow: 'forearm', wrist: 'hand', hip: 'thigh', knee: 'shank', ankle: 'foot' }
const FORWARD = new Vector3(0, 0, 1)

export class Skeleton {
  readonly segs: Seg[] = []
  private local: Matrix4[]
  /** The segments that reach the moving zone; the rest cannot change what is in it. */
  private near: number[] = []
  constructor(j: Record<string, number[]>) {
    const at = (k: string) => new Vector3().fromArray(j[k]!), add = (name: string, a: string, b: string, r: number, parent = '') =>
      this.segs.push({ name, a: at(a), b: at(b), r, parent: this.segs.findIndex(s => s.name === parent) })
    add('torso', 'pelvis', 'neck', .13); add('head', 'neck', 'head', .09, 'torso')
    for (const s of 'lr') {
      add(`arm.${s}`, `shoulder.${s}`, `elbow.${s}`, .05, 'torso'); add(`forearm.${s}`, `elbow.${s}`, `wrist.${s}`, .04, `arm.${s}`); add(`hand.${s}`, `wrist.${s}`, `fingers.${s}`, .03, `forearm.${s}`)
      add(`thigh.${s}`, `hip.${s}`, `knee.${s}`, .075, 'torso'); add(`shank.${s}`, `knee.${s}`, `ankle.${s}`, .05, `thigh.${s}`); add(`foot.${s}`, `ankle.${s}`, `toes.${s}`, .035, `shank.${s}`)
    }
    if (this.segs.length !== SEGMENTS) throw new Error('segment count')
    this.local = this.segs.map(() => new Matrix4())
  }
  /** Use this skeleton in the shaders; call before moving. */
  use() { this.segs.forEach((s, i) => { moving.capA.value[i]!.set(s.a.x, s.a.y, s.a.z, s.r); moving.capB.value[i]!.copy(s.b) }) }
  index(name: string) { return this.segs.findIndex(s => s.name === name) }
  /** Bend the joints of one side, each turn scaled by `k`, 0 to 1. */
  set(turns: Turn[], side: Side, k: number, other: Turn[] = []) {
    for (const m of this.local) m.identity()
    for (const [joint, deg, kind, which] of [...turns.map(t => [t[0], t[1], t[2], side] as [Joint, number, Turn[2], Side]), ...other.map(t => [t[0], t[1], t[2], side === 'l' ? 'r' : 'l'] as [Joint, number, Turn[2], Side])]) {
      const i = this.index(`${OF_JOINT[joint]}.${which}`), s = this.segs[i]!
      // The ankle bends about the line across it, which the shin gives better than the foot.
      const along = joint === 'ankle' ? this.dir(this.index(`shank.${which}`)) : this.dir(i)
      const axis = kind === 'abduct' ? new Vector3(0, 0, which === 'l' ? 1 : -1) : along.cross(FORWARD).normalize()
      const q = new Quaternion().setFromAxisAngle(axis, deg * k * Math.PI / 180)
      this.local[i]!.makeTranslation(s.a.x, s.a.y, s.a.z).multiply(new Matrix4().makeRotationFromQuaternion(q)).multiply(new Matrix4().makeTranslation(-s.a.x, -s.a.y, -s.a.z))
    }
    // Only points near the moving segments can change: a sphere round them, with room for the blend into the parent.
    const moved = new Set<number>(); this.segs.forEach((s, i) => { if (this.local[i]!.elements.some((e, j) => e !== (j % 5 ? 0 : 1)) || moved.has(s.parent)) moved.add(i) })
    const pts = [...moved].flatMap(i => [this.segs[i]!.a, this.segs[i]!.b]), c = pts.reduce((a, p) => a.add(p), new Vector3()).divideScalar(Math.max(1, pts.length))
    const z = moving.zone.value.set(c.x, c.y, c.z, Math.max(0, ...pts.map(p => p.distanceTo(c))) + .12)
    this.near = this.segs.map((_, i) => i).filter(i => { const s = this.segs[i]!; AB.subVectors(s.b, s.a); const t = Math.min(1, Math.max(0, AP.subVectors(c, s.a).dot(AB) / AB.lengthSq())); return AP.sub(AB.multiplyScalar(t)).length() - s.r < z.w + .1 })
    this.near.forEach((i, k) => { moving.list.value[k] = i }); moving.count.value = this.near.length
    // Parents come first in the list, so each segment can build on its parent.
    this.segs.forEach((s, i) => { const w = moving.seg.value[i]!; w.copy(this.local[i]!); if (s.parent >= 0) w.premultiply(moving.seg.value[s.parent]!) })
    moving.on.value = k > 0 ? 1 : 0
  }
  rest() { for (const m of moving.seg.value) m.identity(); moving.on.value = 0 }
  dir(i: number) { const s = this.segs[i]!; return s.b.clone().sub(s.a).normalize() }
  /** How far a point is outside each segment, as the shader works it out. */
  private dist(p: Vector3, out: number[], only?: number[]) {
    let near = Infinity
    this.segs.forEach((s, i) => { if (only && !only.includes(i)) { out[i] = Infinity; return } AB.subVectors(s.b, s.a); const t = Math.min(1, Math.max(0, AP.subVectors(p, s.a).dot(AB) / AB.lengthSq())); out[i] = AP.sub(AB.multiplyScalar(t)).length() - s.r; near = Math.min(near, out[i]!) })
    return near
  }
  nearest(p: Vector3) { const d: number[] = []; const near = this.dist(p, d); return this.segs[d.indexOf(near)]!.name }
  /** Where a point of the resting body is now: the same blend as in the shader. */
  warp = (p: Vector3, out = new Vector3()): Vector3 => {
    const z = moving.zone.value
    if (!moving.on.value || (p.x - z.x) ** 2 + (p.y - z.y) ** 2 + (p.z - z.z) ** 2 > z.w * z.w) return out.copy(p)
    const d = D, near = this.dist(p, d, this.near); let sum = 0; ACC.set(0, 0, 0)
    for (let i = 0; i < SEGMENTS; i++) { const w = Math.exp((near - d[i]!) / .015); if (w < .01) continue; sum += w; ACC.addScaledVector(T.copy(p).applyMatrix4(moving.seg.value[i]!), w) }
    return out.copy(ACC).divideScalar(sum)
  }
  warpArray = (a: Float32Array, at: number) => { if (!moving.on.value) return; P.fromArray(a, at); this.warp(P, P).toArray(a, at) }
}
const AB = new Vector3(), AP = new Vector3(), ACC = new Vector3(), T = new Vector3(), P = new Vector3(), D: number[] = []

// ---------- a movement ----------
/** Times in seconds of real life from the command leaving the brain. */
export interface Signal { cross: number; cord: number; muscle: number; nerve: string }
export interface MoveRun { def: MoveDef; side: Side; go: Signal; back: Signal }
export type Step = 'brain' | 'cross' | 'cord' | 'muscle' | 'back'
const CENTRAL = 60 // m/s, the corticospinal tract; the motor nerve uses SPEEDS.motor
const SYNAPSE = .001, CONTRACT = 900, HOLD = 900, RELEASE = 900, REST = 1000
const RED = new Color('#ff3b2f'), BLUE = new Color('#5aa0e6'), BLEND = new Color()

export class Mover {
  readonly group = new Group()
  onStep: (passed: Step[]) => void = () => {}
  private pulse = dots('#7ad7ff', 12)
  private trail = new Line(new BufferGeometry(), new LineBasicMaterial({ color: '#6cc8f0', transparent: true, opacity: .5, depthTest: false }))
  private run?: MoveRun & { t0: number; delay: number; loop: boolean; signal: boolean; said?: string; paths: { go: Path; back: Path }; muscles: Map<LoadedPart, { c: Vector3; u: Vector3; agonist: boolean; blend: number; at: number }> }
  private constructor(readonly skel: Skeleton, private n: Nerves, private body: Body) {
    for (const o of [this.trail, this.pulse]) { o.renderOrder = 12; this.group.add(o) }
    this.group.visible = false
  }
  static async load(sex: Sex, body: Body) {
    const [j, n] = await Promise.all([fetch(`data/${sex}/joints.json`).then(r => r.json() as Promise<Record<string, number[]>>), fetch(`data/${sex}/nerves.json`).then(r => r.json() as Promise<Nerves>)])
    return new Mover(new Skeleton(j), n, body)
  }
  /** Which limb a point is on, if any. */
  limbAt(p: Vector3): { limb: 'arm' | 'leg'; side: Side } | undefined {
    const s = this.skel.nearest(p), [seg, side] = s.split('.') as [string, Side | undefined]
    return side ? { limb: ['arm', 'forearm', 'hand'].includes(seg) ? 'arm' : 'leg', side } : undefined
  }

  /** Start a movement of one side. A reflex starts in the cord after `delay` ms and runs once. */
  start(def: MoveDef, side: Side, now: number, o: { delay?: number; reflex?: boolean } = {}): MoveRun {
    this.stop(); this.skel.use()
    const muscles = new Map<LoadedPart, { c: Vector3; u: Vector3; agonist: boolean; blend: number; at: number }>()
    const go = this.path(def.agonists, def.nerve, side), back = this.path(def.antagonists, def.backNerve, side)
    this.run = { def, side, go: go.signal, back: back.signal, t0: now, delay: o.delay ?? 0, loop: !o.reflex, signal: !o.reflex && def.id !== 'walk', paths: { go, back }, muscles }
    this.group.visible = true
    return this.run
  }
  /** The muscles that work, once their layer has loaded. */
  private collect(r: NonNullable<Mover['run']>) {
    for (const [ids, agonist] of [[r.def.agonists, true], [r.def.antagonists, false]] as const) for (const id of ids) {
      const lp = this.body.loaded.get(`${id}.${r.side}`); if (!lp || r.muscles.has(lp)) continue
      const c = lp.box.getCenter(new Vector3()); r.muscles.set(lp, { c, u: this.skel.dir(this.skel.index(this.skel.nearest(c))), agonist, blend: 0, at: performance.now() })
    }
  }
  stop() {
    const r = this.run; this.run = undefined; this.group.visible = false; this.skel.rest()
    if (!r || this.body.disposed) return
    for (const lp of r.muscles.keys()) this.body.setColor(lp)
    this.body.pose(new Map(), lp => (r.muscles.has(lp) ? lp.part.id : undefined))
  }
  get active() { return !!this.run }

  /** The way a command takes from the motor cortex to a group of muscles: it crosses in the medulla, runs down the cord,
   * leaves it at the level the nerve joins, and goes out along the nerve. */
  private path(ids: string[], nerve: string, side: Side): Path {
    const N = this.n, c = new Vector3(); let n = 0
    for (const id of ids) { const p = this.body.byId.get(`${id}.${side}`); if (p) { c.add(new Vector3((p.box[0] + p.box[3]) / 2, (p.box[1] + p.box[4]) / 2, (p.box[2] + p.box[5]) / 2)); n++ } }
    c.divideScalar(Math.max(1, n))
    const line = N.lines.find(l => l.id === `${nerve}.${side}`)
    let k = -1, best = Infinity
    if (line) for (let j = line.s; j < line.s + line.n; j++) { const d = v(N.p, j).distanceToSquared(c); if (d < best) { best = d; k = j } }
    const out: Vector3[] = []; let guard = 0
    while (k >= 0 && N.next[k]! >= 0 && guard++ < 5000) { out.push(v(N.p, k)); k = N.next[k]! }
    const entry = Math.max(k, N.cord.s), other = side === 'l' ? 'r' : 'l'
    const pts = [v(N['precentral-gyrus'][other], 0), v(N.thalamus[other], 0), v(N.medulla, 0)]
    for (let j = N.cord.s + N.cord.n - 1; j >= entry; j--) pts.push(v(N.p, j))
    const atCord = pts.length; pts.push(...out.reverse(), c)
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1]! + pts[i]!.distanceTo(pts[i - 1]!))
    const central = cum[atCord - 1]!, periph = cum.at(-1)! - central, cross = cum[2]! / CENTRAL
    return { pts, cum, central, signal: { cross, cord: central / CENTRAL + SYNAPSE, muscle: central / CENTRAL + SYNAPSE + periph / SPEEDS.motor + SYNAPSE, nerve } }
  }

  /** Move on; returns whether still moving. */
  tick(now: number): boolean {
    const r = this.run; if (!r) return false
    this.collect(r)
    const go = r.signal ? r.go.muscle * SLOW * 1000 : 0, back = r.signal ? r.back.muscle * SLOW * 1000 : 0
    const fast = r.loop ? 1 : .45, contract = CONTRACT * fast, end = go + contract + HOLD + back + RELEASE + REST
    let t = now - r.t0 - r.delay
    if (t < 0) return true
    if (t >= end) { if (!r.loop) { this.stop(); return false } r.t0 += end * Math.floor(t / end); t = now - r.t0 - r.delay }
    const ease = (x: number) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x) }
    const k = t < go ? 0 : t < go + contract ? ease((t - go) / contract) : t < go + contract + HOLD + back ? 1 : ease(1 - (t - go - contract - HOLD - back) / RELEASE)
    if (r.def.id === 'walk') {
      const phase = t / end * Math.PI * 2, stride = Math.sin(phase)
      const gait = (x: number): Turn[] => [['hip', 25 * x], ['knee', -35 * Math.max(0, -x)], ['ankle', 10 * x], ['shoulder', -20 * x]]
      this.skel.set(gait(stride), r.side, 1, gait(-stride))
    } else this.skel.set(r.def.pose, r.side, k)
    // Contracting muscles redden, shorten and thicken; the ones on the other side relax, go blue and are stretched.
    const returning = t >= go + contract + HOLD + back && t < end - REST
    const poses = new Map<string, Matrix4>()
    for (const [lp, m] of r.muscles) {
      const on = m.agonist ? (returning ? 0 : k) : returning ? k : 0, eased = m.agonist ? k : 0
      const target = on > .01 ? 1 : 0, change = Math.max(0, now - m.at) / 250
      m.blend = target ? Math.min(1, m.blend + change) : Math.max(0, m.blend - change); m.at = now
      this.body.setColor(lp, BLEND.copy(BLUE).lerp(RED, m.blend), .45 * k + .35 * Math.max(on, eased))
      poses.set(lp.part.id, squeeze(m.c, m.u, on))
    }
    this.body.pose(poses, lp => (r.muscles.has(lp) ? lp.part.id : undefined))
    // The command's pulse, drawn slowed down; the way back is drawn on the bent limb.
    const sig = !r.signal ? undefined : t < go ? { p: r.paths.go, x: t } : t >= go + contract + HOLD && t < go + contract + HOLD + back ? { p: r.paths.back, x: t - go - contract - HOLD } : undefined
    this.pulse.visible = this.trail.visible = !!sig
    if (sig) {
      const pts = sig.p.pts.map(p => this.skel.warp(p)), s = sig.x / 1000 / SLOW, c = sig.p.central, sg = sig.p.signal
      const d = s < c / CENTRAL ? s * CENTRAL : s < sg.cord ? c : Math.min(sig.p.cum.at(-1)!, c + (s - sg.cord) * SPEEDS.motor)
      // One buffer per path, filled in place: making a new one every frame stalls some graphics drivers.
      let pos = this.trail.geometry.getAttribute('position') as BufferAttribute | undefined
      if (!pos || pos.count !== pts.length) { this.trail.geometry.dispose(); this.trail.geometry = new BufferGeometry(); pos = new BufferAttribute(new Float32Array(pts.length * 3), 3); this.trail.geometry.setAttribute('position', pos) }
      pts.forEach((q, i) => pos!.setXYZ(i, q.x, q.y, q.z)); pos.needsUpdate = true; this.trail.geometry.computeBoundingSphere()
      place(this.pulse, pts, sig.p.cum, d)
    }
    const s = t / 1000 / SLOW, steps: Step[] = r.signal ? ['brain'] : []
    if (r.signal) for (const key of ['cross', 'cord', 'muscle'] as const) if (s >= r.go[key]) steps.push(key)
    if (returning || (r.signal && t >= go + contract + HOLD)) steps.push('back')
    // Tell the page only when a step is passed: rebuilding the list every frame costs a layout each time.
    const key = steps.join(); if (key !== r.said) { r.said = key; this.onStep(steps) }
    return true
  }
}
interface Path { pts: Vector3[]; cum: number[]; central: number; signal: Signal }

/** Shorter along the muscle and thicker across it, about its middle, keeping its volume: a simplified picture of contracting. */
function squeeze(c: Vector3, u: Vector3, on: number): Matrix4 {
  const along = 1 - .14 * on, across = 1 / Math.sqrt(along), m = new Matrix4(), e = m.elements
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) e[j * 4 + i] = (i === j ? across : 0) + (along - across) * u.getComponent(i) * u.getComponent(j)
  return new Matrix4().makeTranslation(c.x, c.y, c.z).multiply(m).multiply(new Matrix4().makeTranslation(-c.x, -c.y, -c.z))
}
