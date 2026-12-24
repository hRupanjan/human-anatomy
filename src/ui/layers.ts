import type { LayerInfo, ViewLayer } from '../data'
import type { LayerMode } from '../stage'
import { el, icon } from './dom'

/** One line per layer: press the name to show or hide it, and once it is shown it can be made faint. */
export function layersPanel(on: { mode: (l: ViewLayer, m: LayerMode) => void; follow: () => void }) {
  const list = el('ul', { class: 'layers' })
  const follow = el('button', { type: 'button', class: 'text-button', text: 'Follow the depth control again', onclick: on.follow })
  const note = el('p', { class: 'note', text: 'Show or hide any layer. It then stays that way while you change the depth.' })
  const root = el('div', { class: 'pane' }, note, list, follow)
  const rows = new Map<ViewLayer, { row: HTMLElement; show: HTMLButtonElement; faint: HTMLButtonElement; eye: HTMLElement; mode: LayerMode }>()
  return {
    root,
    build(files: LayerInfo[]) {
      const layers = files.filter(l => l.id !== 'outline').flatMap((l): { id: ViewLayer; label: string }[] => (l.id === 'muscles' ? [{ id: 'fascia', label: 'Fascia' }, l] : [l]))
      rows.clear()
      list.replaceChildren(...layers.map(l => {
        const eye = el('span', { class: 'eye' })
        const show = el('button', { type: 'button', class: 'layer-name', onclick: () => on.mode(l.id, rows.get(l.id)!.mode === 'hide' ? 'show' : 'hide') }, el('i', { class: `swatch sw-${l.id}` }), el('span', { text: l.label }), eye)
        const faint = el('button', { type: 'button', class: 'layer-faint', text: 'Faint', 'aria-label': `${l.label} faint`, onclick: () => on.mode(l.id, rows.get(l.id)!.mode === 'faint' ? 'show' : 'faint') })
        const row = el('li', {}, show, faint)
        rows.set(l.id, { row, show, faint, eye, mode: 'show' })
        return row
      }))
    },
    sync(opacity: (l: ViewLayer) => number, overrides: ReadonlyMap<ViewLayer, LayerMode>) {
      for (const [id, r] of rows) {
        const o = opacity(id), m = overrides.get(id) ?? (o > .6 ? 'show' : o > .02 ? 'faint' : 'hide')
        r.mode = m
        if (r.row.dataset['mode'] === m) continue
        r.row.dataset['mode'] = m
        r.show.setAttribute('aria-pressed', String(m !== 'hide')); r.faint.setAttribute('aria-pressed', String(m === 'faint')); r.faint.disabled = m === 'hide'
        r.eye.replaceChildren(icon(m === 'hide' ? 'hidden' : 'shown'))
      }
      follow.hidden = !overrides.size
    },
  }
}
