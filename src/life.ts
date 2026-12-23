import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Sex } from './data'

export type LifePlace = 'before-birth' | 'growing-up'
export type Place = 'body' | LifePlace
export const PLACES: [Place, string][] = [['body', 'Body'], ['growing-up', 'Growing up'], ['before-birth', 'Before birth']]

export interface Step { title: string; text: string; pose: Record<string, number[]> }
export interface LifeStage {
  id: string; place: LifePlace; label: string; age: string
  data: string | { male: string; female: string }
  size?: { label: string; mm: number }
  weight?: string
  summary: string
  changes?: [label: string, value: string][]
  basis: string
  steps?: Step[]
}

/** Written by the pipeline. Undefined when the file is not there, which means these places are not ready; other failures throw. */
let stages: Promise<LifeStage[] | undefined> | undefined
export function loadLife(): Promise<LifeStage[] | undefined> {
  if (!stages) {
    stages = fetch('data/life.json').then(async r => {
      if (r.status === 404) return undefined
      if (!r.ok) throw new Error(`life.json: HTTP ${r.status}`)
      return ((await r.json()) as { stages: LifeStage[] }).stages
    })
    stages.catch(() => { stages = undefined })
  }
  return stages
}

export const folderOf = (s: LifeStage, sex: Sex) => (typeof s.data === 'string' ? s.data : s.data[sex])
export const isAdult = (s: LifeStage) => /adult/i.test(s.label)

export function length(mm: number) {
  if (mm < 1) return `${+mm.toFixed(2)} mm`
  if (mm < 10) return `${+mm.toFixed(1)} mm`
  if (mm < 1000) return `${+(mm / 10).toFixed(1)} cm`
  return `${(mm / 1000).toFixed(2)} m`
}

const DAYS: Record<string, number> = { day: 1, week: 7, month: 30.4, year: 365 }
function days(s: LifeStage): number | undefined {
  if (isAdult(s)) return 20 * 365
  if (/^newborn/i.test(s.label)) return 0
  if (/birth/i.test(s.label)) return 38 * 7
  const m = /(\d+(?:\.\d+)?)[\s-]*(day|week|month|year)/i.exec(s.age) ?? /(\d+(?:\.\d+)?)[\s-]*(day|week|month|year)/i.exec(s.label)
  return m ? +m[1]! * DAYS[m[2]!.toLowerCase()]! : undefined
}
/** Places along the timeline, 0 to 1: half by order, so none crowd together, and half by the time that really passed. */
export function spread(list: LifeStage[]): number[] {
  const last = Math.max(1, list.length - 1), even = list.map((_, i) => i / last), t = list.map(days)
  const from = t[0], to = t.at(-1)
  if (from === undefined || to === undefined || to <= from || t.some((d, i) => d === undefined || (i > 0 && d < t[i - 1]!))) return even
  return even.map((e, i) => (e + (t[i]! - from) / (to - from)) / 2)
}

const unpack = (m: number[]) => { const p = new Vector3(), q = new Quaternion(), s = new Vector3(); new Matrix4().fromArray(m).decompose(p, q, s); return { p, q, s } }
const REST = new Matrix4().toArray()
/** The pose of every tag part of the way from one step to the next. */
export function between(a: Step, b: Step, k: number): Map<string, Matrix4> {
  const out = new Map<string, Matrix4>()
  for (const tag of new Set([...Object.keys(a.pose), ...Object.keys(b.pose)])) {
    const x = unpack(a.pose[tag] ?? REST), y = unpack(b.pose[tag] ?? REST)
    out.set(tag, new Matrix4().compose(x.p.lerp(y.p, k), x.q.slerp(y.q, k), x.s.lerp(y.s, k)))
  }
  return out
}
