import { BufferAttribute, BufferGeometry, CanvasTexture, Color, IcosahedronGeometry, Mesh, MeshStandardMaterial, Points, PointsMaterial, type Vector3 } from 'three'
import type { Condition } from './data'
import type { Sex } from './data'

/** Moving dots for blood, lymph, the fluid around the brain, food, air and urine, along paths made by pipeline/flow.py and routes.py. */
export type FlowKind = 'blood' | 'lymph' | 'fluid' | 'food' | 'air' | 'urine'
export const FLOWS: [FlowKind, string, string][] = [
  ['blood', 'Blood', 'Red is blood rich in oxygen, blue is blood that has given it up. It leaves the heart in the arteries and comes back in the veins.'],
  ['lymph', 'Lymph', 'Fluid from the tissues drains through the lymph nodes into two ducts that empty into the large veins at the root of the neck.'],
  ['fluid', 'Brain fluid', 'Made in the ventricles of the brain, it flows out around the brain and spinal cord and is taken back into the blood at the top of the head.'],
  ['food', 'Food', 'Swallowed food reaches the stomach in seconds. The stomach empties over about 2 to 4 hours, the small intestine takes about 2 to 6 hours, and the large intestine often 12 to 48 hours or more. Rings of muscle hold it back at the bunched places.'],
  ['air', 'Air', 'Air comes in through the nose and throat, down the windpipe and into ever smaller airways in the lungs, then goes back out, about 12 to 20 times a minute at rest.'],
  ['urine', 'Urine', 'The kidneys filter the blood and make urine, which runs down the ureters and is stored in the bladder until it leaves through the urethra.'],
]
const OF: Record<FlowKind, string> = { blood: 'avc', lymph: 'l', fluid: 'f', food: 'g', air: 'r', urine: 'u' }
const RED = '#d8352c', BLUE = '#3d6fd6'
const SPEED: Record<FlowKind, number> = { blood: .09, lymph: .025, fluid: .015, food: .05, air: .09, urine: .03 } // metres a second, not as in life
const GAP: Record<FlowKind, number> = { blood: .016, lymph: .009, fluid: .005, food: .012, air: .008, urine: .01 }
const HUE: Record<string, string> = { l: '#5fae3a', f: '#1fb4dc', g: '#a0582a', r: '#4fb3d9', u: '#d6b000' }
/** One breath in and out, in milliseconds. */
const BREATH = 4500
const reduced = matchMedia('(prefers-reduced-motion: reduce)')

/** `s`: how fast along this path, against the rest; slow places are where things wait. */
interface Path { k: string; id?: string; r: number; p: number[]; s?: number }
interface Track { p: Float32Array; n: number; len: number; s: number }

export const disc = () => {
  const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.beginPath(); g.arc(16, 16, 14, 0, Math.PI * 2); g.fill()
  return new CanvasTexture(c)
}

export class Flow {
  readonly points = new Points(new BufferGeometry(), new PointsMaterial({ size: 5, sizeAttenuation: false, vertexColors: true, map: disc(), alphaTest: .5, depthTest: false, transparent: true }))
  private tracks: Track[] = []
  private dot: { t: number; u: number }[] = []
  private kind?: FlowKind
  private last = 0
  private constructor(private paths: Path[]) { this.points.renderOrder = 10; this.points.frustumCulled = false }
  static load(sex: Sex) { return fetch(`data/${sex}/flow.json`).then(r => r.json() as Promise<{ paths: Path[] }>).then(j => new Flow(j.paths)) }

  show(kind: FlowKind) {
    if (kind === this.kind) return
    this.kind = kind; this.tracks = []; this.dot = []; const col: number[] = [], c = new Color()
    for (const p of this.paths) {
      if (!OF[kind].includes(p.k)) continue
      const pts = Float32Array.from(p.p, v => v / 1000), n = pts.length / 3; let len = 0
      for (let i = 3; i < pts.length; i += 3) len += Math.hypot(pts[i]! - pts[i - 3]!, pts[i + 1]! - pts[i - 2]!, pts[i + 2]! - pts[i - 1]!)
      if (n < 2 || len < 1e-4) continue
      const s = p.s ?? 1, t = this.tracks.push({ p: pts, n, len, s }) - 1
      // The pulmonary arteries carry blood low in oxygen to the lungs, the pulmonary veins bring it back full.
      const hue = kind !== 'blood' ? HUE[p.k]! : /pulmonary-(trunk|artery)/.test(p.id ?? '') ? BLUE : /pulmonary-vein/.test(p.id ?? '') ? RED : { a: RED, v: BLUE, c: '#8e5bb8' }[p.k]!
      c.set(hue)
      // Dots crowd where they slow down, as food does at a sphincter.
      const gap = GAP[kind] * Math.min(1, s * 2)
      for (let u = Math.random() * gap; u < len; u += gap) { this.dot.push({ t, u }); col.push(c.r, c.g, c.b) }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.dot.length * 3), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
    this.points.geometry.dispose(); this.points.geometry = g; this.last = 0; this.step(0)
  }

  /** Move the dots on; returns whether anything moves. */
  tick(now: number): boolean {
    const dt = this.last ? Math.min(.1, (now - this.last) / 1000) : 0; this.last = now
    // Air goes in and out with the breath.
    const way = this.kind === 'air' ? Math.sin(now / BREATH * 2 * Math.PI) * 1.6 : 1
    this.step(reduced.matches || !this.kind ? 0 : dt * SPEED[this.kind] * way); return !reduced.matches
  }
  /** Moves a point, x y z at `at` in the array, where the body has moved to. */
  warp?: (a: Float32Array, at: number) => void
  private step(d: number) {
    const pos = this.points.geometry.getAttribute('position') as BufferAttribute, a = pos.array as Float32Array
    this.dot.forEach((o, i) => {
      const tr = this.tracks[o.t]!; o.u = ((o.u + d * tr.s) % tr.len + tr.len) % tr.len
      // Paths are spaced evenly, so a share of the length is a share of the points.
      const s = o.u / tr.len * (tr.n - 1), j = Math.min(tr.n - 2, Math.floor(s)), f = s - j, p = tr.p
      for (let k = 0; k < 3; k++) a[i * 3 + k] = p[j * 3 + k]! + (p[j * 3 + 3 + k]! - p[j * 3 + k]!) * f
      this.warp?.(a, i * 3)
    })
    pos.needsUpdate = true
  }
}

const MARK = { stone: ['#e3c25a', 1], clot: ['#5b0f14', 1], plaque: ['#f1e3a2', 1], bulge: ['#c0392b', .45], inflamed: ['#ff6a3d', .5] } as const
/** Where a problem is: a small shape drawn over the model, always in view. */
export function markOf(m: NonNullable<Condition['mark']>, at: Vector3): Mesh {
  const [color, alpha] = MARK[m.kind]
  const mesh = new Mesh(new IcosahedronGeometry(m.r / 1000, 2), new MeshStandardMaterial({ color, roughness: .5, transparent: alpha < 1, opacity: alpha, depthTest: false, emissive: color, emissiveIntensity: .35 }))
  mesh.position.copy(at); mesh.renderOrder = 11; return mesh
}
