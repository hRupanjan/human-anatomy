type Child = Node | string | null | undefined | false
type Props = Record<string, unknown>

/** Small element builder. `on*` keys add listeners, known properties are assigned, the rest become attributes. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v as EventListener)
    else if (k === 'class') e.className = String(v)
    else if (k === 'text') e.textContent = String(v)
    else if (k === 'style') e.style.cssText = String(v)
    else e.setAttribute(k, v === true ? '' : String(v))
  }
  e.append(...children.filter((c): c is Node | string => !!c))
  return e
}

const PATHS = {
  close: 'M5 5l14 14M19 5L5 19',
  search: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L20 20',
  chevron: 'M9 5l7 7-7 7',
  up: 'M5 15l7-7 7 7',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
}
export function icon(name: keyof typeof PATHS): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path')
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'icon'); p.setAttribute('d', PATHS[name])
  s.append(p)
  return s
}
