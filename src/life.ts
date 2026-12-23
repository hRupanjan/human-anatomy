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
  /** Its models can turn gradually into those of the next stage. */
  grows?: boolean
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

/** Median length or height (m) and weight (kg) by age in years. WHO standards and reference to 19 years; weight after 10 from the CDC charts. */
const BOY = [[0, .499, 3.3], [.25, .614, 6.4], [.5, .676, 7.9], [.75, .72, 8.9], [1, .757, 9.6], [2, .871, 12.2], [3, .961, 14.3], [4, 1.033, 16.3], [5, 1.1, 18.3], [6, 1.16, 20.5], [7, 1.217, 22.9], [8, 1.273, 25.4], [9, 1.326, 28.1], [10, 1.378, 31.2],
  [11, 1.431, 36], [12, 1.491, 40.5], [13, 1.56, 45.5], [14, 1.632, 51], [15, 1.69, 56], [16, 1.729, 61], [17, 1.752, 64.5], [18, 1.761, 67], [20, 1.765, 70.5]]
const GIRL = [[0, .491, 3.2], [.25, .598, 5.8], [.5, .657, 7.3], [.75, .701, 8.2], [1, .74, 8.9], [2, .857, 11.5], [3, .951, 13.9], [4, 1.027, 16.1], [5, 1.094, 18.2], [6, 1.151, 20.2], [7, 1.208, 22.4], [8, 1.266, 25], [9, 1.325, 28.2], [10, 1.386, 31.9],
  [11, 1.45, 36.9], [12, 1.512, 41.5], [13, 1.564, 46], [14, 1.598, 49.5], [15, 1.617, 52], [16, 1.625, 54], [17, 1.629, 55], [18, 1.631, 56], [20, 1.632, 58]]
function typical(sex: Sex, years: number) {
  const t = sex === 'male' ? BOY : GIRL, i = Math.max(0, Math.min(t.length - 2, t.findIndex(r => r[0]! > years) - 1 + (years >= 20 ? t.length : 0))), a = t[i]!, b = t[i + 1]!, k = Math.min(1, (years - a[0]!) / (b[0]! - a[0]!))
  return { height: a[1]! + (b[1]! - a[1]!) * k, weight: a[2]! + (b[2]! - a[2]!) * k }
}
/** Between two stages: what to call this age, its measures, and how far the body has come, which is not how far time has: growth is quickest at first. */
export function amid(a: LifeStage, b: LifeStage, k: number, sex: Sex): { label: string; measures: string; shape: number } {
  const from = days(a) ?? 0, d = from + ((days(b) ?? 0) - from) * k
  if (a.place === 'before-birth') {
    const grams = (s: LifeStage) => { const m = /([\d.]+) (k?)g/.exec(s.weight ?? ''); return m ? +m[1]! * (m[2] ? 1000 : 1) : 0 }, g = Math.exp(Math.log(grams(a)) * (1 - k) + Math.log(grams(b)) * k)
    return { label: `${Math.round(week(a) + (week(b) - week(a)) * k)} weeks`, measures: g ? `about ${g < 1000 ? `${+g.toPrecision(2)} g` : `${(g / 1000).toFixed(1)} kg`}` : '', shape: k }
  }
  const y = d / 365, months = Math.round(y * 12), whole = Math.round(y), now = typical(sex, y), h0 = typical(sex, from / 365).height, h1 = typical(sex, (days(b) ?? 0) / 365).height
  return {
    label: months < 1 ? 'Newborn' : months < 24 && months !== 12 ? `${months} month${months > 1 ? 's' : ''}` : `${whole} year${whole > 1 ? 's' : ''}`,
    measures: `about ${now.height < 1 ? `${Math.round(now.height * 100)} cm` : `${now.height.toFixed(2)} m`} ${y < 2 ? 'long' : 'tall'}, ${now.weight < 10 ? now.weight.toFixed(1) : Math.round(now.weight)} kg`,
    shape: (now.height - h0) / (h1 - h0),
  }
}
const week = (s: LifeStage) => +(/(\d+) weeks/.exec(s.label)?.[1] ?? 0)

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
