import { sideWord, systemLabel, type Condition, type Content, type Part } from '../data'
import { el, icon } from './dom'

export interface DetailActions { isolate: () => void; hide: () => void; fade: () => void; reset: () => void; other: (id: string) => void }
export interface Related { group: string; near: Part[]; other?: Part }
/** The same structure at another age. */
export interface Elsewhere { label: string; go: () => void }
const SOURCE: Record<string, string> = {
  'Z-Anatomy': 'Model: Z-Anatomy, from BodyParts3D',
  'Visible Human Female, University of Denver': 'Model: Visible Human Female, University of Denver',
  'Drawn from published anatomy': 'Model: drawn for this site from published descriptions',
}

export const section = (title: string, body?: string) => (body ? [el('h3', { text: title }), el('p', { text: body })] : [])
export const facts = (rows?: [string, string][]) => (rows?.length ? el('dl', {}, ...rows.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])) : null)

export function detailsPanel(on: DetailActions) {
  const tool = (name: Parameters<typeof icon>[0], label: string, title: string, run: () => void) => el('button', { type: 'button', title, onclick: run }, icon(name), el('span', { text: label }))
  const isolate = tool('only', 'Isolate', 'Show only this structure (I)', on.isolate), hide = tool('hidden', 'Hide', 'Hide this structure (H)', on.hide)
  const fade = tool('fade', 'Fade others', 'Make everything else faint (F)', on.fade), reset = tool('reset', 'Reset', 'Show everything and return to the full view', on.reset)
  const actions = el('div', { class: 'actions', role: 'group', 'aria-label': 'Actions' }, isolate, hide, fade, reset)
  const head = el('div'), text = el('div', { class: 'd-text' }), related = el('div', { class: 'related' }), ages = el('div', { class: 'ages' }), ills = el('div', { class: 'ills' }), source = el('p', { class: 'source' })
  const root = el('article', { class: 'details page', hidden: true, 'aria-label': 'Selected structure' }, head, text, ills, ages, related, source)
  let current: string | undefined

  const links = (items: { label: string; run: () => void }[]) => el('ul', { class: 'links' }, ...items.map(i => el('li', {}, el('button', { type: 'button', text: i.label, onclick: i.run }))))
  return {
    root, actions,
    show(p: Part, r: Related) {
      current = p.id
      const path = p.group?.length ? p.group : [systemLabel(p.system)]
      head.replaceChildren(
        el('h2', { tabindex: -1 }, p.side ? `${sideWord(p)} ` : null, p.side && /^[A-Z][a-z]/.test(p.name) ? p.name[0]!.toLowerCase() + p.name.slice(1) : p.name),
        p.latin ? el('p', { class: 'latin', lang: 'la', text: p.latin }) : '')
      text.replaceChildren(el('p', { class: 'note', text: 'Loading description…' }))
      ages.replaceChildren(); ills.replaceChildren()
      related.replaceChildren(
        el('h3', { text: 'Related' }),
        el('ol', { class: 'crumbs', 'aria-label': 'Where this belongs' }, ...path.map(g => el('li', { text: g }))),
        links([...(r.other ? [{ label: `The same on the ${sideWord(r.other).toLowerCase()} side`, run: () => on.other(r.other!.id) }] : []), ...r.near.map(n => ({ label: n.name, run: () => on.other(n.id) }))]))
      source.replaceChildren(el('span', { text: SOURCE[p.src] ?? `Model: ${p.src}` }))
    },
    /** `basis` says what a stage's model is made from. */
    text(p: Part, c: Content | undefined, basis?: string) {
      if (p.id !== current) return
      const link = c?.url && /^https?:/.test(c.url) ? el('a', { href: c.url, target: '_blank', rel: 'noopener', text: 'Read more on Wikipedia' }) : null
      const known = facts(c?.details)
      text.replaceChildren(...(c ? [
        el('p', { class: 'lead', text: c.summary }),
        ...section('Location', c.location), ...section('Structure', c.structure), ...section('Function', c.function),
        ...(known ? [el('h3', { text: 'Key facts' }), known] : []),
        ...section('In medicine', c.clinical),
      ] : [el('p', { class: 'note', text: 'There is no description for this structure yet.' })]))
      source.replaceChildren(...[link, el('span', { text: basis ?? SOURCE[p.src] ?? `Model: ${p.src}` })].filter(x => !!x))
    },
    /** Common problems: each opens to what changes, the signs, when to get help and how common it is. */
    ills(p: Part, list: Condition[], show: (c: Condition) => void) {
      if (p.id !== current || !list.length) return
      const list_ = (title: string, items: string[]) => (items.length ? [el('h4', { text: title }), el('ul', {}, ...items.map(i => el('li', { text: i })))] : [])
      const one = (c: Condition) => el('details', { class: 'ill' }, el('summary', { text: c.name }),
        el('p', { class: 'lead', text: c.summary }), el('h4', { text: 'What changes' }), el('p', { text: c.change }),
        ...list_('Signs', c.signs), el('h4', { text: 'When to get help' }), el('p', { class: 'help', text: c.doctor }), el('h4', { text: 'How common' }), el('p', { text: c.common }),
        ...list_('More likely with', c.risk),
        el('button', { type: 'button', class: 'show-ill', text: c.mark ? 'Show where on the model' : 'Show the parts affected', onclick: () => show(c) }),
        el('p', { class: 'ill-src' }, 'Sources: ', ...c.sources.flatMap((u, i) => [i ? ', ' : '', el('a', { href: u, target: '_blank', rel: 'noopener', text: new URL(u).hostname.replace(/^www\./, '') })])))
      ills.replaceChildren(el('h3', { text: 'What can go wrong' }), el('p', { class: 'note', text: 'For learning only. It cannot tell what is wrong with you; if you are worried, see a doctor.' }), ...list.map(one))
    },
    ages(p: Part, list: Elsewhere[]) {
      if (p.id !== current || !list.length) return
      ages.replaceChildren(el('h3', { text: 'At other ages' }), links(list.map(l => ({ label: l.label, run: l.go }))))
    },
    sync(s: { fade: boolean; isolated: boolean }) {
      fade.setAttribute('aria-pressed', String(s.fade)); isolate.setAttribute('aria-pressed', String(s.isolated))
    },
  }
}
