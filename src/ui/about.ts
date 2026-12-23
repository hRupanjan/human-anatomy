import { CREDITS, DISCLAIMER } from '../credits'
import { el, icon } from './dom'

export function aboutDialog() {
  const d = el('dialog', { class: 'about', 'aria-labelledby': 'about-title' })
  d.append(
    el('button', { type: 'button', class: 'icon-button close', 'aria-label': 'Close', onclick: () => d.close() }, icon('close')),
    el('h2', { id: 'about-title', text: 'About and credits' }),
    el('p', { class: 'lead', text: DISCLAIMER }),
    ...CREDITS.flatMap(c => [el('h3', { text: c.title }), el('p', {}, c.text, ' ', c.url ? el('a', { href: c.url, target: '_blank', rel: 'noopener', text: c.licence ?? 'Source' }) : c.licence ?? '')]),
    el('h3', { text: 'Keyboard' }),
    el('dl', {}, ...[['/', 'Search'], ['H, I, F', 'Hide, isolate, or fade around the selected structure'], ['Ctrl+Z', 'Undo hiding or isolating'], ['Esc', 'Close the selection'], ['Arrows, + and −', 'Turn and zoom, when the body has focus']]
      .flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })])))
  d.addEventListener('click', e => { if (e.target === d) d.close() })
  return d
}
