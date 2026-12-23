import type { LayerInfo, ViewLayer } from '../data'
import type { LayerMode } from '../stage'
import { el } from './dom'

const MODES: [LayerMode, string][] = [['show', 'Show'], ['faint', 'Faint'], ['hide', 'Hide']]

export function layersPanel(on: { mode: (l: ViewLayer, m: LayerMode) => void; follow: () => void }) {
  const list = el('div', { class: 'layer-list' })
  const follow = el('button', { type: 'button', class: 'text-button', text: 'Follow the depth slider again', onclick: on.follow })
  const note = el('p', { class: 'note', text: 'Set a layer here to keep it as it is while you move the depth slider.' })
  const root = el('div', { class: 'pane' }, list, note, follow)
  const inputs = new Map<string, HTMLInputElement>(), rows = new Map<ViewLayer, HTMLElement>()
  return {
    root,
    build(files: LayerInfo[]) {
      const layers = files.flatMap((l): { id: ViewLayer; label: string }[] => (l.id === 'muscles' ? [{ id: 'fascia', label: 'Fascia' }, l] : [l]))
      inputs.clear(); rows.clear()
      list.replaceChildren(...layers.map(l => {
        const row = el('fieldset', { class: 'layer' }, el('legend', {}, el('i', { class: `swatch sw-${l.id}` }), l.label),
          el('div', { class: 'seg' }, ...MODES.map(([m, label]) => {
            const input = el('input', { type: 'radio', name: `layer-${l.id}`, value: m, onchange: () => on.mode(l.id, m) })
            inputs.set(`${l.id}/${m}`, input)
            return el('label', {}, input, el('span', { text: label }))
          })))
        rows.set(l.id, row)
        return row
      }))
    },
    sync(opacity: (l: ViewLayer) => number, overrides: ReadonlyMap<ViewLayer, LayerMode>) {
      for (const [id, row] of rows) {
        const o = opacity(id), m = overrides.get(id) ?? (o > .6 ? 'show' : o > .02 ? 'faint' : 'hide')
        inputs.get(`${id}/${m}`)!.checked = true
        row.classList.toggle('pinned', overrides.has(id))
      }
      follow.hidden = !overrides.size; note.hidden = !!overrides.size
    },
  }
}
