import { fullName, type Part } from '../data'
import { length, type LifeStage } from '../life'
import { facts } from './details'
import { el } from './dom'

export const measures = (s: LifeStage) => [
  ...(s.size ? [[s.size.label, length(s.size.mm)] as [string, string]] : []),
  ...(s.weight ? [['Weight', s.weight] as [string, string]] : []),
]

/** What a stage is about comes first: the pregnancy or the first cells, then organs, then the rest. */
const rank = (p: Part) => (/Pregnancy|Early development|Baby/.test(p.group?.[0] ?? '') ? 0 : ['organs', 'vessels'].includes(p.layer) ? 1 : 2)

/** Everything about one stage of life and, for birth, its steps. */
export function stagePanel(on: { step: (n: number) => void; choose: (id: string) => void }) {
  const steps = el('div', { class: 'steps', 'aria-live': 'polite' }), text = el('div')
  const root = el('article', { class: 'page', hidden: true, 'aria-label': 'This stage' }, steps, text)
  return {
    root,
    show(s: LifeStage, parts: Part[]) {
      const seen = new Set<string>(), list = [...parts].sort((a, b) => rank(a) - rank(b)).filter(p => !seen.has(p.slug) && seen.add(p.slug)).slice(0, 24)
      const known = facts([...measures(s), ...(s.changes ?? [])])
      steps.hidden = !s.steps?.length
      text.replaceChildren(
        s.steps?.length ? el('h3', { text: `About ${s.label.toLowerCase()}` }) : el('h2', { text: s.label }),
        s.age && s.age !== s.label ? el('p', { class: 'latin', text: s.age }) : '',
        el('p', { class: 'lead', text: s.summary }),
        ...(known ? [el('h3', { text: 'At this stage' }), known] : []),
        ...(list.length ? [el('h3', { text: 'In this model' }), el('ul', { class: 'links' }, ...list.map(p => el('li', {}, el('button', { type: 'button', 'aria-label': fullName(p), text: p.name, onclick: () => on.choose(p.id) }))))] : []),
        el('h3', { text: 'How this model was made' }), el('p', { text: s.basis }))
    },
    step(s: LifeStage, n: number) {
      const step = s.steps?.[n]; if (!step) return
      const go = (d: number, label: string, cls = '') => el('button', { type: 'button', class: cls, text: label, disabled: !s.steps![n + d], onclick: () => { on.step(n + d); const b = steps.querySelectorAll<HTMLButtonElement>('.tour-nav button'); (b[d > 0 ? 1 : 0]!.disabled ? b[d > 0 ? 0 : 1] : b[d > 0 ? 1 : 0])!.focus({ preventScroll: true }) } })
      steps.replaceChildren(el('p', { class: 'where', text: `${s.label}, step ${n + 1} of ${s.steps!.length}` }), el('h2', { text: step.title }),
        el('div', { class: 'tour-nav' }, go(-1, 'Previous'), go(1, 'Next', 'primary')), el('p', { class: 'lead', text: step.text }))
    },
  }
}
