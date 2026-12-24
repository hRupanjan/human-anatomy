import type { Sex } from '../data'
import { el } from './dom'
import { rail } from './rail'

/** Written by pipeline/fat.py. `table` pairs a share of body fat (%) with the weight of the shape: -1 leanest, 0 as modelled, 1 most fat. */
export interface FatInfo { base: number; lean: number; table: [number, number][] }
export const loadFat = (sex: Sex) => fetch(`data/${sex}/fat.json`).then(r => (r.ok ? r.json() as Promise<FatInfo> : undefined))
/** Healthy shares for ages 20 to 39, from Gallagher and others, Am J Clin Nutr 2000. */
const HEALTHY: Record<Sex, [number, number]> = { male: [8, 20], female: [21, 33] }

export function shapeWeight(f: FatInfo, pct: number) {
  const t = f.table; let i = 0; while (i < t.length - 2 && t[i + 1]![0] <= pct) i++
  const [a, x] = t[i]!, [b, y] = t[i + 1]!
  return x + (y - x) * Math.min(1, Math.max(0, (pct - a) / (b - a)))
}

/** Lower left of the adult body: one line that makes it leaner or fatter. */
export function fatControl(on: { fat: (pct: number) => void; peek: () => void }) {
  let info: FatInfo | undefined, lo = 0, mid = 0, hi = 1
  const pct = (v: number) => (v < 1 ? lo + (mid - lo) * v : mid + (hi - mid) * (v - 1)), pos = (p: number) => (p < mid ? (p - lo) / (mid - lo) : 1 + (p - mid) / (hi - mid))
  const r = rail({ class: 'time level', label: 'Body fat', step: .01, move: v => on.fat(pct(v)), settle: i => on.fat(pct(i)) })
  const value = el('strong'), note = el('span'), peek = el('button', { type: 'button', class: 'text-button', onclick: on.peek })
  const root = el('div', { class: 'fat', role: 'group', 'aria-label': 'Body fat', hidden: true }, el('p', {}, 'Body fat ', value), r.root, note, peek)
  return {
    root,
    build(next: FatInfo | undefined) {
      if (next === info) return
      info = next; if (!info) return
      lo = Math.round(info.table[0]![0]); hi = Math.round(info.table.at(-1)![0]); mid = info.base
      r.build([lo, mid, hi].map(p => ({ label: `${Math.round(p)}%`, at: (p - lo) / (hi - lo) })))
    },
    sync(p: number | undefined, sex: Sex, peeking: boolean) {
      if (!info) return
      const at = Math.min(hi, Math.max(lo, p ?? info.base)), [a, b] = HEALTHY[sex], kg = Math.round(info.lean / (1 - at / 100))
      value.textContent = `${Math.round(at)}%`
      note.textContent = `About ${kg} kg. Healthy range: ${a} to ${b}%`
      note.title = `For ${sex === 'male' ? 'men' : 'women'} aged 20 to 39`
      peek.textContent = peeking ? 'Put the skin back' : 'See the fat'
      r.sync(pos(at), `${Math.round(at)} percent, about ${kg} kilograms`)
    },
  }
}
