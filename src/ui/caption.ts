import type { Sex } from '../data'
import { isAdult, length, type LifeStage, type Place } from '../life'
import { el } from './dom'

/** The plate's caption, set straight on the paper at the upper left: who this is, and on arrival a few plain ways in. */
export function caption(on: { sex: (s: Sex) => void; more: () => void; ways: [string, () => void][] }) {
  const sexes = (['male', 'female'] as const).map(s => el('button', { type: 'button', onclick: () => on.sex(s) }))
  const who = el('div', { class: 'sexes', role: 'group', 'aria-label': 'Body' }, ...sexes)
  const ways = el('nav', { class: 'ways', 'aria-label': 'Ways in' }, el('p', { text: 'Start with' }), el('ul', {}, ...on.ways.map(([t, run]) => el('li', {}, el('button', { type: 'button', text: t, onclick: run })))))
  const title = el('h2'), age = el('p', { class: 'age' }), text = el('p', { class: 'summary' })
  const more = el('button', { type: 'button', class: 'text-button', text: 'About this stage', onclick: on.more })
  const stage = el('div', { class: 'stage-caption', hidden: true }, title, age, text, more)
  return {
    who, more, root: el('div', { class: 'caption' }, stage, ways),
    sync(place: Place, sex: Sex, s: LifeStage | undefined, sexed: boolean, between?: { label: string; measures: string; ends: string }) {
      const grown = place === 'body' || (!!s && isAdult(s))
      who.hidden = !sexed
      sexes.forEach((b, i) => { b.textContent = grown ? ['Man', 'Woman'][i]! : ['Boy', 'Girl'][i]!; b.setAttribute('aria-pressed', String((i === 0) === (sex === 'male'))) })
      stage.hidden = !s
      if (!s) return
      more.hidden = !!between
      if (between) { title.textContent = between.label; age.textContent = between.measures; text.textContent = between.ends; return }
      title.textContent = s.label
      age.textContent = [s.size ? `${length(s.size.mm)} ${s.size.label.toLowerCase().replace(/^(height|length)$/, m => (m === 'height' ? 'tall' : 'long'))}` : '', s.weight ?? ''].filter(Boolean).join(', ')
      text.textContent = s.summary
    },
    busy(sex: Sex | undefined) { sexes.forEach((b, i) => b.setAttribute('aria-busy', String(sex === (i ? 'female' : 'male')))) },
  }
}
