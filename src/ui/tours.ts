import { fullName, type Part } from '../data'
import { TOURS } from '../tours'
import { el, icon } from './dom'

export function toursPanel(on: { start: (i: number) => void }) {
  return el('div', { class: 'pane' }, el('ul', { class: 'tour-list' }, ...TOURS.map((t, i) => el('li', {},
    el('button', { type: 'button', onclick: () => on.start(i) }, el('strong', { text: t.title }), el('span', { text: t.about }), el('small', { text: `${t.stops.length} stops` }))))))
}

export function tourCard(on: { go: (step: number) => void; end: () => void; choose: (id: string) => void }) {
  const root = el('section', { class: 'tour', hidden: true, 'aria-label': 'Guided tour' })
  return {
    root,
    show(t: number, s: number, parts: Part[], refocus: boolean) {
      const tour = TOURS[t]!, stop = tour.stops[s]!, last = s === tour.stops.length - 1
      const seen = new Set<string>()
      // One link per name: a tour stop talks about the structure, not about each side of it.
      const links = parts.filter(p => !seen.has(p.slug) && seen.add(p.slug)).slice(0, 8)
      root.hidden = false
      root.replaceChildren(
        el('button', { type: 'button', class: 'icon-button close', 'aria-label': 'End tour', onclick: on.end }, icon('close')),
        el('p', { class: 'eyebrow', text: `${tour.title}, ${s + 1} of ${tour.stops.length}` }),
        el('h2', { tabindex: -1, text: stop.title }), el('p', { class: 'lead', text: stop.text }),
        el('ul', { class: 'chips', 'aria-label': 'Structures at this stop' }, ...links.map(p => el('li', {},
          el('button', { type: 'button', 'aria-label': `Details: ${fullName(p)}`, text: p.name, onclick: () => on.choose(p.id) })))),
        el('div', { class: 'tour-nav' },
          el('button', { type: 'button', disabled: s === 0, text: 'Previous', onclick: () => on.go(-1) }),
          el('button', { type: 'button', class: 'primary', text: last ? 'Finish' : 'Next', onclick: () => (last ? on.end() : on.go(1)) })))
      root.scrollTop = 0
      if (refocus) root.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
    },
    hide() { root.hidden = true },
  }
}
