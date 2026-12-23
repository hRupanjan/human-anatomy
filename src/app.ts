import { Body } from './body'
import { ContentStore, DEPTH_STOPS, MAX_DEPTH, depthOf, depthOpacity, download, fullName, loadManifest, type LayerId, type LayerInfo, type ViewLayer, type Manifest, type Part, type Sex } from './data'
import { Stage, type LayerMode, type ViewName } from './stage'
import { TOURS } from './tours'
import { aboutDialog } from './ui/about'
import { browsePanel } from './ui/browse'
import { depthControl } from './ui/depth'
import { detailsPanel } from './ui/details'
import { el, icon } from './ui/dom'
import { layersPanel } from './ui/layers'
import { searchBox } from './ui/search'
import { tourCard, toursPanel } from './ui/tours'

interface Peel { hidden: Set<string>; isolated?: Set<string> }
type Tab = 'layers' | 'browse' | 'tours'
const phone = matchMedia('(max-width: 760px)'), dark = matchMedia('(prefers-color-scheme: dark)'), still = matchMedia('(prefers-reduced-motion: reduce)')

export class App {
  // state
  private sex: Sex = 'male'
  private depth = 0
  private overrides = new Map<ViewLayer, LayerMode>()
  private peel: Peel = { hidden: new Set() }
  private history: Peel[] = []
  private selected?: Part
  private fade = false
  /** Fade was switched on for the visitor, to uncover something deep, so it goes again with the selection. */
  private autoFade = false
  private tour?: { t: number; s: number }

  private manifest?: Manifest
  private body?: Body
  private stage?: Stage
  private content = new ContentStore()
  private loading?: AbortController
  private failed = new Set<LayerId>()
  /** Camera move waiting for a layer that is still downloading. */
  private pending?: () => void
  private depthAnim = 0
  private commitTimer = 0

  // interface
  private canvas = el('canvas', { tabindex: 0, role: 'application', 'aria-label': 'The body in 3D. Arrow keys turn it, plus and minus zoom. Use Search or Browse to reach every structure without it.' })
  private live = el('div', { class: 'sr', 'aria-live': 'polite', role: 'status' })
  private tip = el('div', { class: 'tip', hidden: true, 'aria-hidden': 'true' }, el('strong'), el('span'))
  private status = el('div', { class: 'status', hidden: true })
  private notice = el('div', { class: 'notice', hidden: true })
  private strip = el('div', { class: 'strip', hidden: true })
  private sexButtons = (['male', 'female'] as const).map(s => el('button', { type: 'button', text: s === 'male' ? 'Male' : 'Female', onclick: () => this.setSex(s) }))
  private about = aboutDialog()
  private depthUi = depthControl({ drag: d => { this.stopDepthAnim(); this.setDepth(d) }, stop: d => this.glideTo(d) })
  private layersUi = layersPanel({ mode: (l, m) => { this.overrides.set(l, m); this.update() }, follow: () => { this.overrides.clear(); this.update() } })
  private browse = browsePanel({ choose: id => this.reveal(id) })
  private search = searchBox({ choose: id => { this.search.clear(); this.search.input.blur(); this.reveal(id) }, active: yes => { this.side.classList.toggle('searching', yes) } })
  private details = detailsPanel({
    isolate: () => this.isolate(), hide: () => this.hideSelected(), fade: () => { this.fade = !this.fade; this.autoFade = false; this.update() },
    reset: () => this.reset(), other: id => this.reveal(id), close: () => this.deselect(),
  })
  private card = tourCard({ go: n => this.goTour(this.tour!.t, this.tour!.s + n), end: () => this.endTour(), choose: id => this.reveal(id) })
  private tabs: Record<Tab, { button: HTMLButtonElement; pane: HTMLElement }>
  private side: HTMLElement
  private info: HTMLElement
  private grip: HTMLButtonElement
  private dockButtons: HTMLButtonElement[]
  private root: HTMLElement

  constructor(root: HTMLElement) {
    this.root = root
    const tab = (id: Tab, label: string, pane: HTMLElement) => {
      pane.id = `pane-${id}`; pane.setAttribute('role', 'tabpanel'); pane.setAttribute('aria-labelledby', `tab-${id}`)
      return { pane, button: el('button', { type: 'button', role: 'tab', id: `tab-${id}`, 'aria-controls': pane.id, text: label, onclick: () => this.openTab(id) }) }
    }
    this.tabs = { layers: tab('layers', 'Layers', this.layersUi.root), browse: tab('browse', 'Browse', this.browse.root), tours: tab('tours', 'Tours', toursPanel({ start: i => this.goTour(i, 0) })) }
    const tablist = el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Ways to explore' }, ...Object.values(this.tabs).map(t => t.button))
    tablist.addEventListener('keydown', e => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!step) return
      const all = Object.values(this.tabs).map(t => t.button), i = all.indexOf(document.activeElement as HTMLButtonElement), next = all[(i + step + all.length) % all.length]!
      next.focus(); next.click()
    })
    this.side = el('aside', { class: 'side', 'aria-label': 'Explore' },
      el('button', { type: 'button', class: 'icon-button close phone-only', 'aria-label': 'Close panel', onclick: () => this.closeSide() }, icon('close')),
      this.search.root, this.search.results, tablist, ...Object.values(this.tabs).map(t => t.pane))
    this.grip = el('button', { type: 'button', class: 'grip phone-only', 'aria-expanded': 'false', 'aria-label': 'Expand details', onclick: () => this.expandInfo() }, icon('up'))
    this.info = el('div', { class: 'info' }, this.grip, el('div', { class: 'info-scroll' }, this.card.root, this.details.root))
    const views = el('div', { class: 'views', role: 'group', 'aria-label': 'View' },
      ...(['front', 'back', 'left', 'right'] as ViewName[]).map(v => el('button', { type: 'button', text: v[0]!.toUpperCase() + v.slice(1), 'aria-label': `View from the ${v === 'left' || v === 'right' ? `body’s ${v}` : v}`, title: v === 'left' || v === 'right' ? `The body’s own ${v} side` : '', onclick: () => this.stage?.view(v) })),
      el('span', { class: 'gap' }),
      el('button', { type: 'button', class: 'sq', 'aria-label': 'Zoom in', onclick: () => this.stage?.zoom(.7) }, icon('plus')),
      el('button', { type: 'button', class: 'sq', 'aria-label': 'Zoom out', onclick: () => this.stage?.zoom(1.43) }, icon('minus')),
      el('button', { type: 'button', text: 'Whole body', onclick: () => this.stage?.home() }))
    const dock = (label: string, open: () => void) => el('button', { type: 'button', 'aria-expanded': 'false', text: label, onclick: open })
    this.dockButtons = [
      dock('Search', () => { this.openSide(); this.search.input.focus() }),
      ...(['layers', 'browse', 'tours'] as Tab[]).map(t => dock(t[0]!.toUpperCase() + t.slice(1), () => { this.search.clear(); this.openTab(t); this.openSide() }))]
    root.append(
      el('header', { class: 'top' }, el('h1', { text: 'Human anatomy' }),
        el('div', { class: 'sexes', role: 'group', 'aria-label': 'Body' }, ...this.sexButtons),
        el('button', { type: 'button', class: 'text-button about-link', onclick: () => this.about.showModal() }, el('span', { class: 'long', text: 'About and credits' }), el('span', { class: 'short', text: 'About' }))),
      this.side,
      el('main', { class: 'stage' }, this.canvas, this.tip, this.status, this.notice, this.strip),
      this.depthUi.root, views, this.info, el('nav', { class: 'dock phone-only', 'aria-label': 'Panels' }, ...this.dockButtons), this.live, this.about)
    this.openTab('layers')
    if (import.meta.env.DEV) Object.assign(window, { viewer: this })

    try {
      this.stage = new Stage(this.canvas)
      this.stage.onPick = hit => { if (hit) this.select(hit.part.part, 'nudge'); else if (!this.tour) this.deselect() }
      this.stage.onHover = (hit, x, y) => this.hover(hit?.part.part, x, y)
    } catch (e) {
      console.warn('WebGL unavailable', e)
      this.root.classList.add('no-webgl'); this.canvas.hidden = true
      this.notice.hidden = false
      this.notice.replaceChildren(el('h2', { text: 'The 3D view cannot start' }), el('p', { text: 'This browser or device has WebGL 2 switched off. You can still search, browse and read about every structure. To see the body, turn on hardware acceleration or try another browser.' }))
    }
    const theme = () => { const s = getComputedStyle(document.documentElement); this.stage?.setTheme(s.getPropertyValue('--stage').trim(), s.getPropertyValue('--mark').trim()) }
    dark.addEventListener('change', theme); theme()
    const measure = () => this.measure()
    phone.addEventListener('change', measure); addEventListener('resize', measure); new ResizeObserver(measure).observe(this.info); measure()
    addEventListener('keydown', e => this.key(e))
    addEventListener('popstate', () => this.fromUrl())
    const h = this.readHash()
    this.depth = h.depth; this.sex = h.sex
    void this.load(this.sex, h.part)
    this.update()
  }

  // ---------- loading ----------
  private async load(sex: Sex, wanted?: string) {
    this.loading?.abort()
    const ctl = this.loading = new AbortController(), { signal } = ctl
    const from = this.sex, first = !this.manifest
    this.say(first ? 'Loading the body…' : `Loading the ${sex} body…`, 0)
    this.sexButtons.forEach((b, i) => b.setAttribute('aria-busy', String((i === 0) === (sex === 'male') && !first)))
    let manifest: Manifest, order: LayerInfo[], data: ArrayBuffer
    try {
      const guess: LayerId = this.depth < 1 ? 'skin' : 'bones'
      const early = download(`data/${sex}/${guess}.glb`, undefined, signal); early.catch(() => {})
      manifest = await loadManifest(sex, signal)
      order = [...manifest.layers].sort((a, b) => +(b.id === guess) - +(a.id === guess) || +(depthOf(a.id) < Math.floor(this.depth)) - +(depthOf(b.id) < Math.floor(this.depth)))
      data = await early
      if (signal.aborted) return
    } catch (e) {
      if (signal.aborted) return
      console.warn(e); this.sexButtons.forEach(b => b.removeAttribute('aria-busy'))
      this.status.hidden = true
      const offline = !navigator.onLine
      this.fail(`The ${sex} body did not load.`, offline ? 'You seem to be offline.' : from !== sex && this.manifest ? `The ${this.manifest.sex} body is still here.` : 'Check your connection, then try again.', () => this.load(sex, wanted), !!this.manifest)
      if (this.manifest) { this.sex = this.manifest.sex; this.update(); this.commit(true) }
      return
    }
    // Swap bodies only once the new one can be shown.
    const keep = wanted ?? this.selected?.id, keepPart = this.selected
    this.failed.clear(); this.pending = undefined
    if (this.stage) this.notice.hidden = true; else this.status.hidden = true
    this.sexButtons.forEach(b => b.removeAttribute('aria-busy'))
    this.body?.dispose(); this.stage?.setBody(undefined)
    this.manifest = manifest; this.sex = sex; this.body = new Body(manifest)
    if (!first) { this.peel = { hidden: new Set([...this.peel.hidden].filter(id => this.body!.byId.has(id))) }; this.history = [] }
    this.layersUi.build(manifest.layers); this.search.build(manifest.parts, manifest.layers); this.browse.build(manifest.parts)
    const match = this.resolve(keep, keepPart)
    this.selected = undefined
    if (match) this.select(match, first || wanted ? 'show' : 'none'); else { this.details.hide(); if (keepPart) this.announce(`${fullName(keepPart)} is not in the ${sex} body.`) }
    const body = this.body
    if (this.stage) {
      await body.addLayer(data)
      if (signal.aborted) return
      this.stage.setBody(body); this.measure()
      if (first) this.stage.home('front', false)
    }
    if (this.tour) this.goTour(this.tour.t, this.tour.s, false)
    this.update(); this.commit(true)
    if (this.stage) await this.loadLayers(body, order.slice(1), signal)
    for (const l of manifest.layers) void this.content.load(l.id).then(() => this.refreshText(), () => {})
    performance.mark('body-ready')
  }

  private async loadLayers(body: Body, layers: LayerInfo[], signal: AbortSignal) {
    const total = layers.reduce((s, l) => s + l.bytes, 0), got = new Map<string, number>()
    let done = 0
    const show = () => this.say(`Loading ${layers.filter(l => !body.layers.has(l.id) && !this.failed.has(l.id))[0]?.label.toLowerCase() ?? 'layers'}…`, [...got.values()].reduce((a, b) => a + b, 0) / total)
    show()
    const queue = [...layers]
    const worker = async () => {
      for (let l = queue.shift(); l; l = queue.shift()) {
        try {
          const buf = await download(`data/${this.sex}/${l.file}`, n => { got.set(l!.id, n); if (!signal.aborted) show() }, signal)
          if (signal.aborted) return
          const made = await body.addLayer(buf)
          if (signal.aborted) return
          this.failed.delete(l.id); this.stage?.layersAdded(made); done++; this.update(); show()
          this.flush(l.id)
        } catch (e) {
          if (signal.aborted) return
          console.warn(e); this.failed.add(l.id)
        }
      }
    }
    await Promise.all([worker(), worker(), worker()])
    if (signal.aborted) return
    this.status.hidden = true
    if (this.failed.size) {
      const lost = this.manifest!.layers.filter(l => this.failed.has(l.id))
      this.fail(`${lost.map(l => l.label).join(', ')} did not load.`, 'The rest of the body still works.', () => { this.notice.hidden = true; this.failed.clear(); void this.loadLayers(body, lost, signal) }, true)
    } else if (done) this.announce('Body loaded')
  }
  private flush(id: LayerId) { if (this.pending && (!this.selected || this.selected.layer === id || this.tour)) this.pending() }

  private say(text: string, progress: number) {
    this.status.hidden = false
    this.status.replaceChildren(el('span', { text }), el('progress', { max: 1, value: Math.min(1, progress), 'aria-label': text }))
  }
  private fail(title: string, text: string, retry: () => void, small: boolean) {
    this.notice.hidden = false; this.notice.classList.toggle('small', small)
    this.notice.replaceChildren(el('h2', { text: title }), el('p', { text }),
      el('div', { class: 'row' }, el('button', { type: 'button', class: 'primary', text: 'Try again', onclick: () => { this.notice.hidden = true; retry() } }),
        small ? el('button', { type: 'button', text: 'Dismiss', onclick: () => { this.notice.hidden = true } }) : null))
    this.announce(`${title} ${text}`)
  }
  private resolve(id: string | undefined, like?: Part): Part | undefined {
    const m = this.manifest; if (!m || !id) return
    const slug = like?.slug ?? id.replace(/\.[lr]$/, ''), side = like?.side ?? /\.([lr])$/.exec(id)?.[1]
    return this.body!.byId.get(id) ?? m.parts.find(p => p.slug === slug && p.side === side) ?? m.parts.find(p => p.slug === slug)
  }

  // ---------- state changes ----------
  private setSex(sex: Sex) {
    if (sex === this.sex && this.manifest?.sex === sex && !this.loading?.signal.aborted && !this.sexButtons.some(b => b.getAttribute('aria-busy') === 'true')) return
    this.notice.hidden = true
    void this.load(sex)
  }
  private setDepth(d: number) { this.depth = Math.min(MAX_DEPTH, Math.max(0, d)); this.update(); this.commit() }
  private stopDepthAnim() { cancelAnimationFrame(this.depthAnim); this.depthAnim = 0 }
  private glideTo(to: number, record = true) {
    this.stopDepthAnim()
    const from = this.depth, t0 = performance.now(), ms = Math.min(900, 350 + Math.abs(to - from) * 160)
    if (still.matches || from === to) { this.depth = to; this.update(); if (record) this.commit(); return }
    const step = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / ms)), e = 1 - (1 - k) ** 3
      this.depth = k === 1 ? to : from + (to - from) * e; this.update()
      if (k < 1) this.depthAnim = requestAnimationFrame(step); else { this.depthAnim = 0; if (record) this.commit() }
    }
    this.depthAnim = requestAnimationFrame(step)
  }

  /** `nudge` for something clicked in view, `show` for something chosen by name, `none` to leave the camera alone. */
  private select(p: Part, camera: 'nudge' | 'show' | 'none', record = true) {
    const changed = p.id !== this.selected?.id
    this.selected = p; this.hover(undefined, 0, 0)
    if (this.peel.hidden.has(p.id) || (this.peel.isolated && !this.peel.isolated.has(p.id))) {
      this.remember(); this.peel.hidden.delete(p.id); this.peel.isolated = undefined
    }
    if (this.autoFade) { this.fade = false; this.autoFade = false }
    this.details.show(p, p.side ? this.body?.byId.get(`${p.slug}.${p.side === 'l' ? 'r' : 'l'}`) : undefined)
    void this.content.get(p).then(c => this.details.text(p, c))
    if (changed) { this.info.classList.remove('open'); this.grip.setAttribute('aria-expanded', 'false') }
    this.update()
    if (camera !== 'none') {
      const go = () => {
        this.pending = undefined
        if (camera === 'nudge') return this.stage?.nudge(p.id)
        const seen = this.stage?.show([p.id]) ?? 1
        if (seen < .35 && !this.fade) { this.fade = this.autoFade = true; this.update() }
      }
      this.measure()
      if (this.body?.loaded.has(p.id)) go(); else this.pending = go
    }
    if (changed) { this.announce(`${fullName(p)} selected`); if (record) this.commit(false, true) }
  }
  private reveal(id: string) {
    const p = this.body?.byId.get(id); if (!p) return
    this.closeSide(); this.select(p, 'show')
  }
  private deselect(record = true) {
    if (!this.selected) return
    this.selected = undefined; this.details.hide(); this.pending = undefined
    if (this.autoFade) { this.fade = false; this.autoFade = false; if (!this.tour) this.stage?.stepOut() }
    this.update(); if (record) this.commit(false, true)
  }
  private remember() { this.history.push({ hidden: new Set(this.peel.hidden), isolated: this.peel.isolated && new Set(this.peel.isolated) }) }
  private hideSelected() {
    const p = this.selected; if (!p) return
    this.remember(); this.peel.hidden.add(p.id); this.peel.isolated?.delete(p.id)
    if (this.peel.isolated && !this.peel.isolated.size) this.peel.isolated = undefined
    this.deselect(); this.announce(`${fullName(p)} hidden. Undo is available.`)
  }
  private isolate() {
    const p = this.selected; if (!p) return
    this.remember(); this.peel.isolated = this.peel.isolated ? undefined : new Set([p.id])
    this.update(); this.announce(this.peel.isolated ? `Only ${fullName(p)} is shown` : 'Everything is shown again')
  }
  private undo() {
    const last = this.history.pop(); if (!last) return
    this.peel = last; this.update(); this.announce('Undone')
  }
  private showAll() { this.remember(); this.peel = { hidden: new Set() }; this.update(); this.announce('Everything is shown again') }
  private reset() {
    if (this.peel.hidden.size || this.peel.isolated) this.remember()
    this.peel = { hidden: new Set() }; this.overrides.clear(); this.fade = this.autoFade = false; this.tour = undefined; this.card.hide()
    this.deselect(); this.update(); this.stage?.home(); this.announce('View reset')
  }

  // ---------- tours ----------
  private goTour(t: number, s: number, focus = true) {
    const stop = TOURS[t]?.stops[s]; if (!stop) return
    this.tour = { t, s }; this.closeSide()
    if (this.selected) this.deselect()
    this.peel = { hidden: new Set() }; this.history = []; this.overrides.clear(); this.fade = !!stop.fade; this.autoFade = false
    const parts = stop.ids.map(i => this.body?.byId.get(i)).filter(p => !!p)
    this.root.classList.add('has-info')
    this.card.show(t, s, parts, focus)
    if (phone.matches) { this.info.classList.add('open'); this.grip.setAttribute('aria-expanded', 'true') }
    this.glideTo(stop.depth); this.measure(); this.update()
    const go = () => {
      const ready = parts.every(p => this.body?.loaded.has(p.id))
      this.pending = ready ? undefined : go
      if (stop.whole || !parts.length) this.stage?.home(stop.view)
      else this.stage?.show(parts.map(p => p.id), { view: stop.view })
    }
    go(); this.announce(`Stop ${s + 1}: ${stop.title}`)
  }
  private endTour() {
    this.tour = undefined; this.card.hide(); this.fade = false; this.pending = undefined
    this.update(); this.stage?.home(); this.announce('Tour ended'); this.tabs.tours.button.focus({ preventScroll: true })
  }

  // ---------- drawing the state ----------
  private update() {
    const focus = new Set<string>()
    if (this.selected) focus.add(this.selected.id)
    if (this.tour) for (const id of TOURS[this.tour.t]!.stops[this.tour.s]!.ids) focus.add(id)
    this.stage?.setLook({ depth: this.depth, overrides: this.overrides, hidden: this.peel.hidden, isolated: this.peel.isolated, focus, selected: this.selected?.id, fade: this.fade && focus.size > 0 })
    this.depthUi.sync(this.depth)
    this.layersUi.sync(l => { const m = this.overrides.get(l); return m === 'show' ? 1 : m === 'hide' ? 0 : m ? .3 : depthOpacity(l, this.depth) }, this.overrides)
    this.browse.sync(this.selected?.id)
    this.details.sync({ fade: this.fade, isolated: !!this.peel.isolated })
    this.sexButtons.forEach((b, i) => b.setAttribute('aria-pressed', String((i === 0) === (this.sex === 'male'))))
    const n = this.peel.hidden.size, iso = !!this.peel.isolated
    const key = `${n}/${iso}/${this.history.length > 0}`
    if (this.strip.dataset['key'] !== key) {
      this.strip.dataset['key'] = key; this.strip.hidden = !n && !iso
      this.strip.replaceChildren(el('span', { text: iso ? 'One structure isolated' : `${n} hidden` }),
        el('button', { type: 'button', text: 'Undo', disabled: !this.history.length, onclick: () => this.undo() }), el('button', { type: 'button', text: 'Show all', onclick: () => this.showAll() }))
    }
    this.root.classList.toggle('has-info', !!this.selected || !!this.tour)
  }
  private hover(p: Part | undefined, x: number, y: number) {
    this.tip.hidden = !p; this.canvas.style.cursor = p ? 'pointer' : ''
    if (!p) return
    const [name, text] = this.tip.children as unknown as [HTMLElement, HTMLElement]
    if (this.tip.dataset['id'] !== p.id) {
      this.tip.dataset['id'] = p.id; name.textContent = fullName(p); text.textContent = this.content.peek(p)?.summary ?? ''
      void this.content.get(p).then(c => { if (this.tip.dataset['id'] === p.id) text.textContent = c?.summary ?? '' })
    }
    const w = this.tip.offsetWidth, h = this.tip.offsetHeight
    this.tip.style.transform = `translate(${Math.round(x + 18 + w > innerWidth ? x - w - 14 : x + 18)}px, ${Math.round(Math.min(innerHeight - h - 8, y + 18))}px)`
  }
  private refreshText() { const p = this.selected; if (p) void this.content.get(p).then(c => this.details.text(p, c)) }
  private announce(t: string) { this.live.textContent = ''; setTimeout(() => { this.live.textContent = t }, 40) }

  /** Tell the stage which part of the canvas is free of panels, so the body sits in the middle of it. */
  private measure() {
    if (!this.stage) return
    if (phone.matches) {
      const open = this.root.classList.contains('has-info') ? this.info.offsetHeight : 0
      this.stage.setInset({ left: 0, right: 0, top: 6, bottom: Math.min(open, innerHeight * .5) + (open ? 0 : 8) })
    } else {
      const depth = this.depthUi.root.getBoundingClientRect(), stage = this.canvas.parentElement!.getBoundingClientRect()
      this.stage.setInset({ left: depth.right - stage.left, right: innerWidth >= 1080 ? 372 : 0, top: 20, bottom: 58 })
    }
  }

  // ---------- panels ----------
  private openTab(id: Tab) {
    for (const [k, t] of Object.entries(this.tabs)) { const on = k === id; t.pane.hidden = !on; t.button.setAttribute('aria-selected', String(on)); t.button.tabIndex = on ? 0 : -1 }
  }
  private openSide() { this.side.classList.add('open') }
  private closeSide() { this.side.classList.remove('open') }
  private expandInfo() {
    const open = this.info.classList.toggle('open')
    this.grip.setAttribute('aria-expanded', String(open)); this.grip.setAttribute('aria-label', open ? 'Collapse details' : 'Expand details')
  }

  // ---------- keyboard ----------
  private key(e: KeyboardEvent) {
    if (this.about.open) return
    const typing = (e.target as HTMLElement).matches?.('input:not([type=range]):not([type=radio]), textarea')
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); return this.undo() }
    if (e.ctrlKey || e.metaKey || e.altKey || typing) return
    switch (e.key) {
      case '/': e.preventDefault(); if (phone.matches) this.openSide(); this.search.input.focus(); break
      case 'Escape': if (this.side.classList.contains('open')) this.closeSide(); else if (this.selected) this.deselect(); else if (this.tour) this.endTour(); break
      case 'h': this.hideSelected(); break
      case 'i': this.isolate(); break
      case 'f': if (this.selected) { this.fade = !this.fade; this.autoFade = false; this.update() } break
    }
  }

  // ---------- address bar ----------
  private readHash() {
    const q = new URLSearchParams(location.hash.slice(1)), named = DEPTH_STOPS.findIndex(s => s.toLowerCase() === q.get('depth')?.toLowerCase())
    const n = named >= 0 ? named : Number.parseFloat(q.get('depth') ?? '0')
    return { sex: (q.get('sex') === 'female' ? 'female' : 'male') as Sex, depth: Number.isFinite(n) ? Math.min(MAX_DEPTH, Math.max(0, n)) : 0, part: q.get('part') ?? undefined }
  }
  private hash() {
    const q = new URLSearchParams({ sex: this.sex, depth: String(+this.depth.toFixed(2)) })
    if (this.selected) q.set('part', this.selected.id)
    return `#${q}`
  }
  /** Selections go into history at once; a depth drag is recorded once it comes to rest. */
  private commit(replace = false, now = false) {
    clearTimeout(this.commitTimer)
    const write = () => {
      if (!this.manifest) return
      const h = this.hash(); if (h === location.hash) return
      if (replace) history.replaceState(null, '', h); else history.pushState(null, '', h)
    }
    if (replace || now) write(); else this.commitTimer = window.setTimeout(write, 450)
  }
  private fromUrl() {
    clearTimeout(this.commitTimer)
    const h = this.readHash()
    if (h.sex !== this.sex) { this.depth = h.depth; this.selected = undefined; void this.load(h.sex, h.part); return }
    // Set at once, not eased: choosing the camera angle below depends on what is already stripped.
    if (h.depth !== this.depth) { this.stopDepthAnim(); this.depth = h.depth; this.update() }
    const p = h.part ? this.body?.byId.get(h.part) : undefined
    if (p && p.id !== this.selected?.id) this.select(p, 'show', false)
    else if (!p) this.deselect(false)
  }
}
