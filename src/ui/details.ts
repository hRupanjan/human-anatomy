import { sideWord, systemLabel, type Content, type Part } from '../data'
import { el, icon } from './dom'

export interface DetailActions { isolate: () => void; hide: () => void; fade: () => void; reset: () => void; other: (id: string) => void; close: () => void }
const SOURCE: Record<string, string> = { 'Z-Anatomy': 'Model: Z-Anatomy, from BodyParts3D' }

export function detailsPanel(on: DetailActions) {
  const isolate = el('button', { type: 'button', onclick: on.isolate, text: 'Isolate', title: 'Show only this structure (I)' })
  const hide = el('button', { type: 'button', onclick: on.hide, text: 'Hide', title: 'Hide this structure (H)' })
  const fade = el('button', { type: 'button', onclick: on.fade, text: 'Fade others', title: 'Make everything else faint (F)' })
  const reset = el('button', { type: 'button', onclick: on.reset, text: 'Reset', title: 'Show everything and return to the full view' })
  const actions = el('div', { class: 'actions', role: 'group', 'aria-label': 'Actions' }, isolate, hide, fade, reset)
  const head = el('div', { class: 'd-head' }), text = el('div', { class: 'd-text' })
  const root = el('article', { class: 'details', hidden: true, 'aria-label': 'Selected structure' }, head, actions, text)
  let current: string | undefined

  const section = (title: string, body?: string) => (body ? [el('h3', { text: title }), el('p', { text: body })] : [])
  return {
    root,
    show(p: Part, other: Part | undefined) {
      current = p.id; root.hidden = false
      const path = p.group?.length ? p.group : [systemLabel(p.system)]
      head.replaceChildren(
        el('button', { type: 'button', class: 'icon-button close', 'aria-label': 'Close details', onclick: on.close }, icon('close')),
        el('h2', { tabindex: -1 }, p.side ? el('span', { class: 'side-word', text: sideWord(p) }) : null, p.side ? ' ' : null, p.name),
        p.latin ? el('p', { class: 'latin', lang: 'la', text: p.latin }) : '',
        el('ol', { class: 'crumbs', 'aria-label': 'Where this belongs' }, ...path.map(g => el('li', { text: g }))),
        other ? el('button', { type: 'button', class: 'text-button', text: `Go to the ${sideWord(other).toLowerCase()} side`, onclick: () => on.other(other.id) }) : '')
      text.replaceChildren(el('p', { class: 'note', text: 'Loading description…' }))
      root.scrollTop = 0
    },
    text(p: Part, c: Content | undefined) {
      if (p.id !== current) return
      const link = c?.url && /^https?:/.test(c.url) ? el('a', { href: c.url, target: '_blank', rel: 'noopener', text: 'Read more on Wikipedia' }) : null
      text.replaceChildren(...(c ? [
        el('p', { class: 'lead', text: c.summary }),
        ...section('Location', c.location), ...section('Structure', c.structure), ...section('Function', c.function),
        ...(c.details?.length ? [el('h3', { text: 'Key facts' }), el('dl', {}, ...c.details.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]))] : []),
        ...section('In medicine', c.clinical),
      ] : [el('p', { class: 'note', text: 'There is no description for this structure yet.' })]),
      el('p', { class: 'source' }, link, el('span', { text: SOURCE[p.src] ?? `Model: ${p.src}` })))
    },
    hide() { current = undefined; root.hidden = true },
    sync(s: { fade: boolean; isolated: boolean }) {
      fade.setAttribute('aria-pressed', String(s.fade)); isolate.setAttribute('aria-pressed', String(s.isolated))
    },
    focus() { head.querySelector('h2')?.focus({ preventScroll: true }) },
  }
}
