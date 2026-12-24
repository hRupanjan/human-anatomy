import type { Cut, CutAxis, ViewName } from '../stage'
import { length } from '../life'
import { FLOWS, type FlowKind } from '../flow'
import type { Prick } from '../pain'
import { MOVES, type MoveRun, type Step } from '../move'
import { el, icon } from './dom'

const SVG = 'http://www.w3.org/2000/svg'
const TITLE: Record<ViewName, string> = { front: 'See the front', back: 'See the back', left: 'See the body’s left side', right: 'See the body’s right side' }

/** The body from above, in a ring. The dot is where the visitor stands; pressing a side of the ring walks there. */
export function viewControls(on: { view: (v: ViewName) => void; zoom: (f: number) => void; home: () => void; cut: (c: Cut | undefined) => void; flow: (k: FlowKind | undefined) => void; pin: (on: boolean) => void; move: (id: string | undefined) => void; side: (side: 'l' | 'r') => void }) {
  const plan = document.createElementNS(SVG, 'svg')
  plan.setAttribute('viewBox', '-40 -40 80 80'); plan.setAttribute('aria-hidden', 'true')
  plan.innerHTML = '<circle class="ring" r="30"/><path class="person" d="M-17 1c0-5 5-7 10-7h14c5 0 10 2 10 7 0 3-2 5-5 4l-4-1H-8l-4 1c-3 1-5-1-5-4z"/><ellipse class="person head" cx="0" cy="1" rx="6" ry="7"/><circle class="eye" r="5.5"/>'
  const eye = plan.querySelector('.eye')!
  const dial = el('div', { class: 'dial' }, ...(['front', 'back', 'left', 'right'] as ViewName[]).map(v =>
    el('button', { type: 'button', class: `at-${v}`, 'aria-label': TITLE[v], title: TITLE[v], onclick: () => on.view(v) })))
  dial.prepend(plan)
  const tool = (name: Parameters<typeof icon>[0], label: string, run: () => void) => el('button', { type: 'button', class: 'icon-button', 'aria-label': label, title: label, onclick: run }, icon(name))
  // Cut open: a plane from the front, the side or the top, moved in with a slider.
  let cut: Cut | undefined
  const AXES: [CutAxis, string][] = [['front', 'From the front'], ['side', 'From the side'], ['top', 'From the top']]
  const depth = el('input', { type: 'range', min: '0', max: '1', step: '.01', value: '.5', 'aria-label': 'How deep to cut' }) as HTMLInputElement
  const ways = AXES.map(([a, t]) => el('button', { type: 'button', 'aria-pressed': 'false', text: t, onclick: () => set({ axis: a, at: +depth.value }) }))
  const panel = el('div', { class: 'cut', role: 'group', 'aria-label': 'Cut open', hidden: true }, ...ways, depth)
  const knife = tool('cut', 'Cut open', () => set(cut ? undefined : { axis: 'front', at: +depth.value }))
  depth.addEventListener('input', () => { if (cut) set({ ...cut, at: +depth.value }) })
  const show = (c: Cut | undefined) => {
    cut = c; panel.hidden = !c; knife.setAttribute('aria-pressed', String(!!c))
    if (c) depth.value = String(c.at)
    ways.forEach((b, i) => b.setAttribute('aria-pressed', String(c?.axis === AXES[i]![0])))
  }
  const set = (c: Cut | undefined) => { show(c); if (c) flowPanel.hidden = pinPanel.hidden = movePanel.hidden = true; on.cut(c) }
  knife.setAttribute('aria-pressed', 'false')
  // Flow: blood, lymph or brain fluid moving through the body.
  let flow: FlowKind | undefined
  const note = el('p')
  const kinds = FLOWS.map(([k, t]) => el('button', { type: 'button', 'aria-pressed': 'false', text: t, onclick: () => pick(k) }))
  const flowPanel = el('div', { class: 'cut flow', role: 'group', 'aria-label': 'Flow', hidden: true }, ...kinds, note)
  const stream = tool('flow', 'Show flow', () => pick(flow ? undefined : 'blood'))
  stream.setAttribute('aria-pressed', 'false')
  const showFlow = (k: FlowKind | undefined) => {
    flow = k; flowPanel.hidden = !k; stream.setAttribute('aria-pressed', String(!!k))
    kinds.forEach((b, i) => b.setAttribute('aria-pressed', String(FLOWS[i]![0] === k))); note.textContent = FLOWS.find(f => f[0] === k)?.[2] ?? ''
    if (k) { panel.hidden = true; pinPanel.hidden = movePanel.hidden = true }
  }
  const pick = (k: FlowKind | undefined) => { showFlow(k); on.flow(k) }
  // Pin: prick the skin and follow the signal.
  const steps = el('ol', { class: 'pin-steps' }), pinNote = el('p', { text: 'Click anywhere on the body to prick it with a pin.' })
  const pinPanel = el('div', { class: 'cut flow pin', role: 'group', 'aria-label': 'Pin prick', 'aria-live': 'polite', hidden: true }, pinNote, steps)
  let pinOn = false
  const needle = tool('pin', 'Prick with a pin', () => setPin(!pinOn))
  needle.setAttribute('aria-pressed', 'false')
  const showPin = (yes: boolean) => { pinOn = yes; pinPanel.hidden = !yes; needle.setAttribute('aria-pressed', String(yes)); if (yes) { panel.hidden = flowPanel.hidden = movePanel.hidden = true } }
  const setPin = (yes: boolean) => { showPin(yes); on.pin(yes) }
  // Move: a limb moves, with the command from the brain and the muscles that work.
  let move: string | undefined
  const moveNote = el('p'), moveSteps = el('ol', { class: 'pin-steps' })
  const key = el('p', { class: 'move-key' }, el('i', { class: 'on' }), ' contracting ', el('i', { class: 'off' }), ' lengthening. Times are estimates; shapes simplified.')
  const moves = MOVES.map(m => el('button', { type: 'button', 'aria-pressed': 'false', text: m.label, onclick: () => pickMove(m.id) }))
  const sides = (['l', 'r'] as const).map(side => el('button', { type: 'button', text: side === 'l' ? 'Left' : 'Right', 'aria-pressed': String(side === 'r'), onclick: () => { sides.forEach((b, i) => b.setAttribute('aria-pressed', String((['l', 'r'] as const)[i] === side))); on.side(side) } }))
  const movePanel = el('div', { class: 'cut flow pin move', role: 'group', 'aria-label': 'Move', 'aria-live': 'polite', hidden: true }, ...moves, ...sides, moveNote, key, moveSteps)
  const walk = tool('move', 'Move the body', () => pickMove(move ? undefined : MOVES[0]!.id))
  walk.setAttribute('aria-pressed', 'false')
  const showMove = (id: string | undefined) => {
    move = id; movePanel.hidden = !id; walk.setAttribute('aria-pressed', String(!!id))
    moves.forEach((b, i) => b.setAttribute('aria-pressed', String(MOVES[i]!.id === id))); moveNote.textContent = MOVES.find(m => m.id === id)?.note ?? ''
    if (!id) moveSteps.replaceChildren()
    if (id) { panel.hidden = flowPanel.hidden = pinPanel.hidden = true }
  }
  const pickMove = (id: string | undefined) => { showMove(id); on.move(id) }
  const time = (s: number) => (s < 1 ? `${Math.round(s * 1000)} ms` : `${s.toFixed(1)} s`)
  return {
    root: el('div', { class: 'views', role: 'group', 'aria-label': 'View' },
      dial, el('p', { class: 'controls-hint', text: 'Drag to turn · Space+drag or right-drag to move · Scroll to zoom' }), el('div', { class: 'zoom' }, tool('plus', 'Zoom in', () => on.zoom(.7)), tool('minus', 'Zoom out', () => on.zoom(1.43)), tool('fit', 'Whole body', on.home), knife, stream, needle, walk), panel, flowPanel, pinPanel, movePanel),
    show: (c: Cut | undefined) => { show(c); if (c) flowPanel.hidden = true },
    showFlow,
    /** Flow paths exist for the adult bodies only. */
    canFlow(yes: boolean) { stream.hidden = needle.hidden = walk.hidden = !yes; if (!yes) { flowPanel.hidden = true; showPin(false); showMove(undefined) } },
    showMove,
    /** What a movement involves, and how far it has got. */
    moved(r: MoveRun, nerve: string, passed: Step[]) {
      if (r.def.id === 'walk') { moveSteps.replaceChildren(); return }
      const brain = r.side === 'r' ? 'left' : 'right', rows: [Step, number | undefined, string][] = [
        ['brain', 0, `The motor cortex in the ${brain} half of the brain sends the command`],
        ['cross', r.go.cross, 'It crosses over, mostly low in the brainstem, and runs down the spinal cord'],
        ['cord', r.go.cord, `Motor neurons in the cord pass it on, out along the ${nerve}`],
        ['muscle', r.go.muscle, `The ${r.def.who[0]} start to fire, then shorten and pull on the bone`],
        ['back', undefined, `The ${r.def.who[1]} lengthen; to return they pull, or gravity lowers the limb under control`]]
      moveSteps.replaceChildren(...rows.map(([k, t, text]) => el('li', { class: passed.includes(k) ? 'done' : '' }, el('b', { text: t === undefined ? 'then' : time(t) }), ' ', text)))
    },
    showPin,
    /** What a prick set off, and which of it has happened yet. */
    pricked(p: Prick, nerve: string, passed: string[]) {
      pinNote.textContent = `Through the ${nerve.toLowerCase()}, ${Math.round(p.length * 100)} cm of nerve to the spinal cord. Drawn 25 times slower than life.`
      const rows: [string, number, string][] = [['feel', 0, 'Pain sensors (nociceptors) in the skin respond to the pin'], ['cord', p.cord, 'The signal reaches the spinal cord'], ['reflex', p.reflex, 'Reflex: circuits in the spinal cord make the muscles pull away, before the brain has made sense of the pain'],
        ['brain', p.brain, 'Sharp pain reaches the brain, on the opposite side'], ['dull', p.dull, 'A slower, dull ache follows on thinner fibres']]
      steps.replaceChildren(...rows.sort((a, b) => a[1] - b[1]).map(([k, t, text]) => el('li', { class: k === 'feel' || passed.includes(k) ? 'done' : '' }, el('b', { text: time(t) }), ' ', text)))
    },
    turn(theta: number) { eye.setAttribute('cx', (30 * Math.sin(theta)).toFixed(1)); eye.setAttribute('cy', (30 * Math.cos(theta)).toFixed(1)) },
  }
}

/** A bar of known length at the body's own distance, and the choice between filling the view and one scale for all stages. */
export function scaleBar(on: { same: (yes: boolean) => void }) {
  const bar = el('i'), text = el('span')
  const same = el('button', { type: 'button', 'aria-pressed': 'false', text: 'True size', title: 'Keep one scale for every stage, so growth can be seen', onclick: () => on.same(same.getAttribute('aria-pressed') !== 'true') })
  let last = ''
  return {
    root: el('div', { class: 'scale', hidden: true }, el('div', { class: 'bar' }, bar, text), same),
    measure(perMetre: number) {
      // The longest round length that still fits.
      const max = 110 / perMetre * 1000, ten = 10 ** Math.floor(Math.log10(max)), mm = [5, 2, 1].map(n => n * ten).find(n => n <= max) ?? ten
      bar.style.width = `${(mm * perMetre / 1000).toFixed(1)}px`
      const t = mm < 1 ? `${+mm.toPrecision(1)} mm` : length(mm).replace('.00', '')
      if (t !== last) text.textContent = last = t
    },
    sync(yes: boolean) { same.setAttribute('aria-pressed', String(yes)) },
  }
}
