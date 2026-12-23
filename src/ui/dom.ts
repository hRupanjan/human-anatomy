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
  fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  play: 'M8 5l11 7-11 7z',
  pause: 'M8.5 5v14M15.5 5v14',
  back: 'M15 5l-7 7 7 7',
  only: 'M12 8.5a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7zM4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4',
  hidden: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM4 4l16 16',
  shown: 'M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM12 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z',
  fade: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 4v16M15 7v10M18 9.5v5',
  reset: 'M4 5v5h5M4.6 10A8 8 0 1 1 4 13',
  cut: 'M5 4h9l5 5v11H5zM3 21L21 3',
  flow: 'M3 8c3-3 6 3 9 0s6-3 9 0M3 16c3-3 6 3 9 0s6-3 9 0',
  pin: 'M14 3l7 7M17.5 6.5l-6 6M9 9l6 6M12 12L3 21',
  move: 'M13 4a1.6 1.6 0 1 0 0 .1M9 21l3-6 3 2v4M8 12l3-4 4 2 3 3M11 8l1 7',
}
export function icon(name: keyof typeof PATHS): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path')
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'icon'); p.setAttribute('d', PATHS[name])
  s.append(p)
  return s
}
