import { fullName, systemLabel, type Part } from '../data'
import { el, icon } from './dom'

interface Node { label: string; children: Map<string, Node>; leaves: Map<string, Part[]>; count: number }
const node = (label: string): Node => ({ label, children: new Map(), leaves: new Map(), count: 0 })
const ORDER = ['integumentary', 'muscular', 'skeletal', 'articular', 'cardiovascular', 'lymphatic', 'nervous', 'respiratory', 'digestive', 'urinary', 'reproductive', 'endocrine']
/** Top-level headings in the source that only repeat the system's own name. */
const REPEATS = /^(Skeletal|Muscular|Nervous|Cardiovascular|Visceral) systems?$|^Arthrology$|^Regions of human body$/

/** Tree of system > group > part. Children are created when a branch is first opened. */
export function browsePanel(on: { choose: (id: string) => void; isolate: (system: string) => void }) {
  const root = el('div', { class: 'pane tree' })
  let selected: string | undefined
  const buttons = new Map<string, HTMLButtonElement>()

  const leaf = (slug: string, parts: Part[]) => {
    const make = (p: Part, text: string, cls: string) => {
      const b = el('button', { type: 'button', class: cls, 'aria-label': fullName(p), onclick: () => on.choose(p.id) }, text)
      if (p.id === selected) b.setAttribute('aria-current', 'true')
      buttons.set(p.id, b)
      return b
    }
    const first = parts[0]!
    if (parts.length === 1) return el('li', { class: 'leaf', 'data-slug': slug }, make(first, first.side ? fullName(first) : first.name, 'leaf-name'))
    return el('li', { class: 'leaf', 'data-slug': slug }, el('span', { class: 'leaf-name', text: first.name }),
      ...[...parts].sort((a, b) => (a.side ?? '').localeCompare(b.side ?? '')).map(p => make(p, p.side === 'l' ? 'Left' : p.side === 'r' ? 'Right' : 'Middle', 'leaf-side')))
  }
  const fill = (n: Node) => el('ul', {},
    ...[...n.children.values()].sort((a, b) => a.label.localeCompare(b.label)).map(n => branch(n)),
    ...[...n.leaves].sort((a, b) => a[1][0]!.name.localeCompare(b[1][0]!.name, 'en', { numeric: true })).map(([s, p]) => leaf(s, p)))
  function branch(n: Node, system?: string): HTMLLIElement {
    let list: HTMLUListElement | undefined
    const b = el('button', { type: 'button', class: 'branch', 'aria-expanded': 'false', onclick: () => {
      const open = b.getAttribute('aria-expanded') !== 'true'
      b.setAttribute('aria-expanded', String(open))
      if (!list) { list = fill(n); li.append(list) }
      list.hidden = !open
    } }, icon('chevron'), el('span', { text: n.label }), el('small', { text: String(n.count), 'aria-label': `${n.count} structures` }))
    const li = el('li', {}, b)
    if (system) li.append(el('button', { type: 'button', class: 'isolate-system', text: 'Show one system', 'aria-label': `Show only ${n.label}`, onclick: () => on.isolate(system) }))
    return li
  }
  return {
    root,
    build(parts: Part[], adult = true) {
      const top = new Map<string, Node>()
      for (const p of parts) {
        let n: Node = top.get(p.system) ?? node(systemLabel(p.system)); top.set(p.system, n)
        n.count++
        const path = (p.group ?? ['Other structures']).filter((g, i) => !(i === 0 && REPEATS.test(g)))
        for (const g of path) { const c: Node = n.children.get(g) ?? node(g); n.children.set(g, c); c.count++; n = c }
        const same = n.leaves.get(p.slug); if (same) same.push(p); else n.leaves.set(p.slug, [p])
      }
      buttons.clear()
      const rank = (s: string) => (ORDER.indexOf(s) + 99) % 99
      root.replaceChildren(el('ul', {}, ...[...top].sort((a, b) => rank(a[0]) - rank(b[0])).map(([system, n]) => branch(n, adult ? system : undefined))))
    },
    sync(id: string | undefined) {
      if (id === selected) return
      if (selected) buttons.get(selected)?.removeAttribute('aria-current')
      if (id) buttons.get(id)?.setAttribute('aria-current', 'true')
      selected = id
    },
  }
}
