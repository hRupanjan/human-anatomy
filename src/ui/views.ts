import type { ViewName } from '../stage'
import { length } from '../life'
import { el, icon } from './dom'

const SVG = 'http://www.w3.org/2000/svg'
const TITLE: Record<ViewName, string> = { front: 'See the front', back: 'See the back', left: 'See the body’s left side', right: 'See the body’s right side' }

/** The body from above, in a ring. The dot is where the visitor stands; pressing a side of the ring walks there. */
export function viewControls(on: { view: (v: ViewName) => void; zoom: (f: number) => void; home: () => void }) {
  const plan = document.createElementNS(SVG, 'svg')
  plan.setAttribute('viewBox', '-40 -40 80 80'); plan.setAttribute('aria-hidden', 'true')
  plan.innerHTML = '<circle class="ring" r="30"/><path class="person" d="M-17 1c0-5 5-7 10-7h14c5 0 10 2 10 7 0 3-2 5-5 4l-4-1H-8l-4 1c-3 1-5-1-5-4z"/><ellipse class="person head" cx="0" cy="1" rx="6" ry="7"/><circle class="eye" r="5.5"/>'
  const eye = plan.querySelector('.eye')!
  const dial = el('div', { class: 'dial' }, ...(['front', 'back', 'left', 'right'] as ViewName[]).map(v =>
    el('button', { type: 'button', class: `at-${v}`, 'aria-label': TITLE[v], title: TITLE[v], onclick: () => on.view(v) })))
  dial.prepend(plan)
  const tool = (name: Parameters<typeof icon>[0], label: string, run: () => void) => el('button', { type: 'button', class: 'icon-button', 'aria-label': label, title: label, onclick: run }, icon(name))
  return {
    root: el('div', { class: 'views', role: 'group', 'aria-label': 'View' },
      dial, el('div', { class: 'zoom' }, tool('plus', 'Zoom in', () => on.zoom(.7)), tool('minus', 'Zoom out', () => on.zoom(1.43)), tool('fit', 'Whole body', on.home))),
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
