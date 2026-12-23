import { DEPTH_STOPS, MAX_DEPTH } from '../data'
import { el } from './dom'

const SHORT = ['Skin', 'Muscles', 'Organs', 'Vessels', 'Joints', 'Bones']
const N = DEPTH_STOPS.length

/**
 * The signature control: a core sample through the body, one band per depth.
 * The blade cuts through it; bands behind the blade are hollow because they have been stripped away.
 * A native range input carries keyboard and screen-reader use, the pointer drives the whole strip.
 */
export function depthControl(on: { drag: (d: number) => void; stop: (d: number) => void }) {
  const input = el('input', { type: 'range', min: 0, max: MAX_DEPTH, step: .05, value: 0, 'aria-label': 'Dissection depth, from skin to bones', class: 'core-input' })
  const bands = DEPTH_STOPS.map((_, i) => el('i', { class: `band band-${i}` }, el('b')))
  const blade = el('span', { class: 'blade' })
  const core = el('div', { class: 'core' }, ...bands, blade, input)
  const stops = DEPTH_STOPS.map((s, i) => el('button', { type: 'button', class: 'stop', 'data-stop': i, 'aria-label': `Go to ${s}`, onclick: () => on.stop(i) },
    el('span', { class: 'long', text: s }), el('span', { class: 'short', text: SHORT[i] })))
  const root = el('section', { class: 'depth', 'aria-label': 'Dissection depth' }, core, el('div', { class: 'stops' }, ...stops))
  let value = 0

  const at = (e: PointerEvent) => {
    const r = core.getBoundingClientRect(), tall = r.height > r.width
    const k = tall ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width
    let d = Math.min(MAX_DEPTH, Math.max(0, k * N))
    if (Math.abs(d - Math.round(d)) < .07) d = Math.round(d)
    return d
  }
  core.addEventListener('pointerdown', e => {
    if (e.button) return
    core.setPointerCapture(e.pointerId); core.classList.add('dragging'); e.preventDefault(); input.focus({ preventScroll: true }); on.drag(at(e))
  })
  core.addEventListener('pointermove', e => { if (core.hasPointerCapture(e.pointerId)) on.drag(at(e)) })
  core.addEventListener('lostpointercapture', () => core.classList.remove('dragging'))
  input.addEventListener('input', () => on.drag(+input.value))
  input.addEventListener('keydown', e => {
    const to = { ArrowDown: value + .25, ArrowRight: value + .25, ArrowUp: value - .25, ArrowLeft: value - .25, PageDown: Math.floor(value + 1.001), PageUp: Math.ceil(value - 1.001), Home: 0, End: MAX_DEPTH }[e.key]
    if (to === undefined) return
    e.preventDefault()
    const d = Math.min(MAX_DEPTH, Math.max(0, to))
    if (e.key.startsWith('Arrow')) on.drag(d); else on.stop(d)
  })

  return {
    root,
    sync(d: number) {
      value = d; input.value = String(d); root.style.setProperty('--d', String(d))
      const i = Math.floor(d + .001), f = d - i
      input.setAttribute('aria-valuetext', f < .03 ? DEPTH_STOPS[i]! : `${DEPTH_STOPS[i]}, ${Math.round(f * 100)}% stripped towards ${DEPTH_STOPS[i + 1]}`)
      bands.forEach((b, k) => b.style.setProperty('--gone', String(Math.min(1, Math.max(0, d - k)))))
      stops.forEach((s, k) => { if (k === Math.round(d)) s.setAttribute('aria-current', 'true'); else s.removeAttribute('aria-current') })
    },
  }
}
