import { el } from './dom'

export interface RailStop { label: string; short?: string; at: number; color?: string; value?: string }

/**
 * A line with stops and a bead. Upright it goes down through the body, level it goes along a life.
 * A native range input carries keyboard and screen-reader use; the pointer drives the whole line.
 */
export function rail(o: {
  class: string; label: string; step: number
  /** Position in stops, while dragging or stepping. */
  move: (v: number) => void
  /** Stops with nothing between them and the next. */
  whole?: (i: number) => boolean
  /** A stop was chosen by name. */
  settle: (i: number) => void
}) {
  const input = el('input', { type: 'range', min: 0, step: o.step, value: 0, 'aria-label': o.label })
  const line = el('div', { class: 'line' }), labels = el('div', { class: 'rail-labels' }), bead = el('span', { class: 'bead' })
  const track = el('div', { class: 'track' }, line, bead, input)
  const root = el('div', { class: `rail ${o.class}` }, labels, track)
  let stops: RailStop[] = [], buttons: HTMLButtonElement[] = [], value = 0

  const last = () => stops.length - 1
  const place = (v: number) => { const i = Math.min(last(), Math.floor(v)), a = stops[i]?.at ?? 0, b = stops[i + 1]?.at ?? a; return a + (b - a) * (v - i) }
  const at = (e: PointerEvent) => {
    const r = line.getBoundingClientRect(), k = r.height > r.width ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width
    let i = 0; while (i < last() - 1 && stops[i + 1]!.at <= k) i++
    const a = stops[i]!.at, b = stops[i + 1]?.at ?? a, v = i + (b > a ? Math.min(1, Math.max(0, (k - a) / (b - a))) : 0)
    return o.step === 1 || Math.abs(v - Math.round(v)) < .08 ? Math.round(v) : v
  }
  const go = (v: number) => { v = Math.min(last(), Math.max(0, v)); if (v !== value) o.move(v) }
  track.addEventListener('pointerdown', e => {
    if (e.button) return
    track.setPointerCapture(e.pointerId); root.classList.add('dragging'); e.preventDefault(); input.focus({ preventScroll: true }); go(at(e))
  })
  track.addEventListener('pointermove', e => { if (track.hasPointerCapture(e.pointerId)) go(at(e)) })
  track.addEventListener('lostpointercapture', () => root.classList.remove('dragging'))
  input.addEventListener('input', () => go(+input.value))
  input.addEventListener('keydown', e => {
    const s = o.step === 1 ? 1 : .25, on = o.whole?.(Math.floor(value)) ? 1 : s, back = o.whole?.(Math.ceil(value) - 1) ? 1 : s
    const to = { ArrowDown: value + on, ArrowRight: value + on, ArrowUp: value - back, ArrowLeft: value - back, PageDown: Math.floor(value + 1.001), PageUp: Math.ceil(value - 1.001), Home: 0, End: last() }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const v = Math.min(last(), Math.max(0, to))
    if (e.key.startsWith('Arrow')) go(v); else o.settle(v)
  })

  /** Show the labels that fit: first the current one, then the ends, then the rest in order. */
  const fit = () => {
    if (!root.classList.contains('level') || !root.offsetWidth) return
    const now = Math.round(value), order = [now, 0, last(), ...stops.keys()], kept: DOMRect[] = [], seen = new Set<number>()
    for (const b of buttons) b.classList.remove('crowded')
    for (const i of order) {
      const b = buttons[i]; if (!b || seen.has(i)) continue
      seen.add(i)
      const r = b.getBoundingClientRect()
      if (kept.some(k => r.left < k.right + 6 && k.left < r.right + 6)) b.classList.add('crowded'); else kept.push(r)
    }
  }
  new ResizeObserver(fit).observe(root)
  void document.fonts?.ready.then(fit)

  return {
    root, input, fit,
    build(next: RailStop[]) {
      stops = next; input.max = String(last())
      buttons = stops.map((s, i) => el('button', { type: 'button', tabindex: -1, style: `--at:${s.at}`, class: i === 0 ? 'first' : i === last() ? 'last' : '', 'aria-label': `Go to ${s.label}`, onclick: () => o.settle(i) },
        el('span', { class: s.short ? 'long' : '', text: s.label }), s.short ? el('span', { class: 'short', text: s.short }) : null))
      labels.replaceChildren(...buttons)
      line.replaceChildren(el('i', { class: 'passed' }),
        ...stops.slice(0, -1).map((s, i) => el('i', { class: 'reach', style: `--from:${s.at};--to:${stops[i + 1]!.at};${s.color ? `--c:${s.color}` : ''}` })),
        ...stops.map(s => el('i', { class: 'tick', style: `--at:${s.at};${s.color ? `--c:${s.color}` : ''}` })))
    },
    sync(v: number, text: string) {
      value = v; input.value = String(v); input.setAttribute('aria-valuetext', text)
      root.style.setProperty('--v', String(place(v)))
      const near = Math.round(v)
      root.style.setProperty('--now', stops[near]?.color ?? 'var(--ink)')
      line.querySelectorAll('.reach').forEach((r, i) => (r as HTMLElement).style.setProperty('--gone', String(Math.min(1, Math.max(0, v - i)))))
      buttons.forEach((b, i) => { if (i === near) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current') })
      fit()
    },
  }
}
