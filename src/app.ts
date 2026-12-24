import { Matrix4, Vector3 } from 'three'
import { Body, type Growth } from './body'
import { ALL_STOPS, ContentStore, DEPTH_STOPS, MAX_DEPTH, depthOf, depthOpacity, download, fullName, loadManifest, stopsOf, toDepth, toLocal, type LayerId, type LayerInfo, type ViewLayer, type Manifest, type Part, type Sex, type Condition, type Conditions } from './data'
import { PLACES, amid, between, folderOf, isAdult, loadLife, type LifeStage, type Place, type Step } from './life'
import { Stage, type Cut, type LayerMode } from './stage'
import { FLOWS, Flow, markOf, type FlowKind } from './flow'
import { Pain, SLOW } from './pain'
import { MOVES, Mover, WITHDRAW } from './move'
import { TOURS } from './tours'
import { aboutDialog } from './ui/about'
import { browsePanel } from './ui/browse'
import { caption } from './ui/caption'
import { depthControl } from './ui/depth'
import { detailsPanel, type Elsewhere } from './ui/details'
import { el, icon } from './ui/dom'
import { fatControl, loadFat, shapeWeight, type FatInfo } from './ui/fat'
import { layersPanel } from './ui/layers'
import { searchBox } from './ui/search'
import { stagePanel } from './ui/stage-panel'
import { timeline } from './ui/timeline'
import { tourCard, toursPanel } from './ui/tours'
import { scaleBar, viewControls } from './ui/views'

interface Peel { hidden: Set<string>; isolated?: Set<string> }
/** Where the visitor is. `stage` is missing in Body, and in the other places until it is known. */
interface Target { place: Place; stage?: string; sex: Sex; /** How far on the way to the next stage, 0 to 1. */ on?: number }
type Tab = 'browse' | 'tours' | 'layers'
type Sheet = 'explore' | 'details' | 'tour' | 'stage'
type How = 'push' | 'replace' | 'none'
const ADULTS = new Set(['male', 'female']), DWELL = 2800, /** Milliseconds from one stage to the next while playing. */ GROW = 3600
const phone = matchMedia('(max-width: 760px)'), dark = matchMedia('(prefers-color-scheme: dark)'), still = matchMedia('(prefers-reduced-motion: reduce)')

export class App {
  // state
  private target: Target = { place: 'body', sex: 'male' }
  /** What is on screen. Differs from `target` while something else is loading. */
  private shown?: Target
  private depths: { [P in Place]: number } = { body: 0, 'growing-up': 0, 'before-birth': 0 }
  private stops: readonly number[] = ALL_STOPS
  private overrides = new Map<ViewLayer, LayerMode>()
  private peel: Peel = { hidden: new Set() }
  private history: Peel[] = []
  private selected?: Part
  private fade = false
  /** Fade was switched on for the visitor, to uncover something deep, so it goes again with the selection. */
  private autoFade = false
  private tour?: { t: number; s: number }
  private drawer?: Tab
  /** The selection was made in the drawer, so details offer the way back to it. */
  private from?: Tab
  private stageOpen = false
  private step = 0
  private sameScale = false
  private playing = false
  /** Share of body fat, percent; undefined means as modelled. */
  private fat: { [S in Sex]?: number } = {}
  private fatInfo: { [S in Sex]?: FatInfo } = {}

  private life?: LifeStage[]
  private stageInfo?: LifeStage
  private manifest?: Manifest
  private folder?: string
  /** Every layer of the body on screen has arrived. */
  private complete = false
  private body?: Body
  private stage?: Stage
  private content = new ContentStore()
  private loading?: AbortController
  private failed = new Set<LayerId>()
  /** Bodies before adulthood are small, so they stay at hand once built. */
  private young = new Map<string, Promise<Body>>()
  /** Camera move waiting for a layer that is still downloading. */
  private pending?: () => void
  private depthAnim = 0
  private stepAnim = 0
  private commitTimer = 0
  private playTimer = 0
  private ageAnim = 0
  private settleTimer = 0

  // interface
  private canvas = el('canvas', { tabindex: 0, role: 'application', 'aria-label': 'The body in 3D. Arrow keys turn it, plus and minus zoom. Use Search or Explore to reach every structure without it.' })
  private live = el('div', { class: 'sr', 'aria-live': 'polite', role: 'status' })
  private tip = el('div', { class: 'tip', hidden: true, 'aria-hidden': 'true' }, el('strong'), el('span'))
  private status = el('div', { class: 'status', hidden: true })
  private notice = el('div', { class: 'notice', hidden: true })
  private strip = el('div', { class: 'strip', hidden: true })
  private about = aboutDialog()
  private depthUi = depthControl({ drag: d => { this.touched(); this.stopDepthAnim(); this.setDepth(d) }, stop: d => { this.touched(); this.glideTo(d) } })
  private layersUi = layersPanel({ mode: (l, m) => { this.overrides.set(l, m); this.update() }, follow: () => { this.overrides.clear(); this.update() } })
  private browse = browsePanel({ choose: id => { this.from = 'browse'; this.reveal(id) }, isolate: system => this.isolateSystem(system) })
  private search = searchBox({ choose: id => { this.search.clear(); this.search.input.blur(); this.from = undefined; this.reveal(id) } })
  private details = detailsPanel({
    isolate: () => this.isolate(), hide: () => this.hideSelected(), fade: () => this.toggleFade(), reset: () => this.reset(), other: id => this.reveal(id),
  })
  private card = tourCard({ go: n => this.goTour(this.tour!.t, this.tour!.s + n), end: () => this.endTour(), choose: id => this.reveal(id) })
  private stageUi = stagePanel({ step: n => this.goStep(n), choose: id => this.reveal(id) })
  private views = viewControls({ view: v => { this.touched(); this.stage?.home(v) }, zoom: f => { this.touched(); this.stage?.zoom(f) }, home: () => this.stage?.home(), cut: c => { this.cut = c; this.stage?.setCut(c); this.commit(); this.measure() }, flow: k => { this.flowKind = k; void this.applyFlow(); this.commit(); this.measure() }, pin: on => { this.setPin(on); this.measure() }, move: id => { this.moveId = id; void this.applyMove(true); this.commit(); this.measure() }, side: side => { this.moveSide = side; void this.applyMove() } })
  private pinOn = false
  private pains = new Map<Sex, Promise<Pain>>()
  private setPin(on: boolean) {
    this.pinOn = on; this.canvas.classList.toggle('pinning', on)
    if (!on) { this.stage?.setOverlay('pain', undefined); return }
    this.announce('Pin ready: click the body to prick it')
  }
  /** A pin prick where the visitor clicked: follow the signal to the brain and the reflex back. */
  private async prick(at: Vector3) {
    const sex = this.target.sex; let p = this.pains.get(sex); if (!p) { p = Pain.load(sex); this.pains.set(sex, p) }
    const pain = await p.catch(() => undefined); if (!pain || !this.pinOn || this.target.sex !== sex) return
    const r = pain.prick(at, performance.now()), name = this.body?.byId.get(r.nerve)?.name ?? 'nerve'
    pain.onStep = passed => this.views.pricked(r, name, passed)
    this.views.pricked(r, name, []); this.stage?.setOverlay('pain', pain.group, now => pain.tick(now))
    // The reflex pulls the limb away.
    const mover = await this.mover(); const limb = mover?.limbAt(at)
    if (mover && limb && this.pinOn) {
      this.moveId = undefined; this.views.showMove(undefined); this.views.showPin(true); pain.warp = p => mover.skel.warp(p)
      mover.onStep = () => {}; mover.start(WITHDRAW[limb.limb], limb.side, performance.now(), { delay: r.reflex * SLOW * 1000, reflex: true })
      this.stage?.setOverlay('move', mover.group, now => mover.tick(now) || (this.update(), false))
    }
    this.announce(`Pricked. Sharp pain reaches the brain in about ${Math.round(r.brain * 1000)} milliseconds.`)
  }
  // ---------- moving ----------
  private moveSide: 'l' | 'r' = 'r'
  private moveId?: string
  private movers?: { body: Body; p: Promise<Mover | undefined> }
  /** The mover for the body shown, made once per body. */
  private mover() {
    const body = this.body; if (!body || this.target.place !== 'body') return Promise.resolve(undefined)
    if (this.movers?.body !== body) {
      this.movers?.p.then(m => m?.stop()).catch(() => undefined)
      this.movers = { body, p: Mover.load(this.target.sex, body).catch(() => undefined) }
    }
    return this.movers.p
  }
  /** Play the chosen movement on the right side, or stop. Muscles come into view when a visitor picks one. */
  private async applyMove(picked = false) {
    const def = MOVES.find(m => m.id === this.moveId), mover = await this.mover()
    if (!mover) return
    if (!def || this.target.place !== 'body') { if (mover.active) { mover.stop(); this.stage?.setOverlay('move', undefined); this.update() } return }
    if (picked && this.depth < 1) this.glideTo(1)
    const run = mover.start(def, this.moveSide, performance.now()), nerve = def.nerve.replace(/-/g, ' ')
    mover.onStep = passed => this.views.moved(run, nerve, passed)
    this.stage?.setOverlay('move', mover.group, now => mover.tick(now))
    this.announce(`${def.label}. ${def.note}`)
  }
  private cut?: Cut
  private flowKind?: FlowKind
  private flows = new Map<Sex, Promise<Flow>>()
  /** Show the chosen flow on the adult body, or none. */
  private async applyFlow() {
    const t = this.target, k = this.flowKind, adult = t.place === 'body'; this.views.canFlow(adult)
    if (!k || !adult) { this.stage?.setOverlay('flow', undefined); return }
    let f = this.flows.get(t.sex); if (!f) { f = Flow.load(t.sex); this.flows.set(t.sex, f) }
    const flow = await f.catch(() => undefined); if (!flow || this.flowKind !== k || this.target.sex !== t.sex || this.target.place !== 'body') return
    flow.show(k); this.stage?.setOverlay('flow', flow.points, now => flow.tick(now))
    void this.mover().then(m => { if (m) flow.warp = m.skel.warpArray })
  }
  // ---------- what can go wrong ----------
  private ills?: Promise<Conditions | undefined>
  private illFocus: string[] = []
  private showIlls(p: Part) {
    if (this.target.place !== 'body') return
    this.ills ??= fetch('data/content/conditions.json').then(r => (r.ok ? r.json() as Promise<Conditions> : undefined)).catch(() => undefined)
    void this.ills.then(c => { const t = c?.parts[p.slug]; if (t && c) this.details.ills(p, c.topics[t] ?? [], cond => this.showCondition(c.topics[t] ? t : '', cond)) })
  }
  /** Pick out the parts a problem affects against faint surroundings, with its mark if it has one. */
  private async showCondition(topic: string, cond: Condition) {
    const c = await this.ills; if (!c || !this.body) return
    const slugs = new Set(Object.entries(c.parts).filter(([, t]) => t === topic).map(([s]) => s))
    if (cond.mark) slugs.add(cond.mark.at)
    this.illFocus = this.manifest!.parts.filter(p => slugs.has(p.slug) && this.body!.loaded.has(p.id)).map(p => p.id)
    this.fade = true; this.autoFade = true; this.update()
    this.stage?.show(this.illFocus, {})
    const m = cond.mark, at = m && (this.body.loaded.get(`${m.at}.l`) ?? this.body.loaded.get(m.at) ?? this.body.loaded.get(`${m.at}.r`))
    this.stage?.setOverlay('mark', m && at ? markOf(m, at.box.getCenter(new Vector3())) : undefined)
    this.announce(`${cond.name} shown on the model`)
  }
  private clearCondition() { if (!this.illFocus.length) return; this.illFocus = []; this.stage?.setOverlay('mark', undefined) }
  private scale = scaleBar({ same: yes => { this.sameScale = yes; void this.frameStage().then(() => this.stage?.home()) } })
  private fatUi = fatControl({ fat: p => { this.touched(); this.setFat(p) }, peek: () => { this.touched(); this.glideTo(this.peeking ? 0 : .5) } })
  private time = timeline({ age: v => { this.touched(); this.stopPlay(); this.setAge(v); this.commit() }, stage: i => { this.touched(); this.stopPlay(); this.growTo(i) }, play: () => (this.playing ? this.stopPlay() : this.play()) })
  private captionUi = caption({
    sex: s => this.go({ ...this.target, sex: s }), more: () => this.openStage(),
    ways: [['Heart', () => this.goTour(1, 0)], ['Brain', () => this.goTour(4, 0)], ['Lungs', () => this.goTour(2, 4)], ['Skeleton', () => { this.touched(); this.glideTo(MAX_DEPTH) }], ['Tours', () => this.openDrawer('tours')]],
  })
  private explore = el('button', { type: 'button', class: 'explore', 'aria-expanded': 'false', 'aria-controls': 'sheet', text: 'Explore', onclick: () => (this.drawer ? this.closeDrawer() : this.openDrawer(this.lastTab)) })
  private lastTab: Tab = 'browse'
  private tabs: { [T in Tab]: { button: HTMLButtonElement; pane: HTMLElement } }
  private tablist: HTMLElement
  private places: HTMLButtonElement[]
  private sheet: HTMLElement
  private back = el('button', { type: 'button', class: 'back', onclick: () => this.goBack() })
  private grip = el('button', { type: 'button', class: 'icon-button grip', 'aria-expanded': 'false', 'aria-label': 'Expand', onclick: () => this.expand(!this.sheet.classList.contains('tall')) }, icon('up'))
  private aboutLine = el('p', { class: 'about-line' }, el('button', { type: 'button', class: 'text-button', text: 'About and credits', onclick: () => this.about.showModal() }))

  constructor(private root: HTMLElement) {
    const tab = (id: Tab, label: string, pane: HTMLElement) => {
      pane.id = `pane-${id}`; pane.setAttribute('role', 'tabpanel'); pane.setAttribute('aria-labelledby', `tab-${id}`)
      return { pane, button: el('button', { type: 'button', role: 'tab', id: `tab-${id}`, 'aria-controls': pane.id, text: label, onclick: () => this.openDrawer(id) }) }
    }
    this.tabs = { browse: tab('browse', 'Browse', this.browse.root), tours: tab('tours', 'Tours', toursPanel({ start: i => this.goTour(i, 0) })), layers: tab('layers', 'Layers', this.layersUi.root) }
    this.tablist = el('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Ways to explore' }, ...Object.values(this.tabs).map(t => t.button))
    this.tablist.addEventListener('keydown', e => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!step) return
      const all = Object.values(this.tabs).map(t => t.button).filter(b => !b.hidden), i = all.indexOf(document.activeElement as HTMLButtonElement), next = all[(i + step + all.length) % all.length]!
      next.focus(); next.click()
    })
    this.sheet = el('aside', { class: 'sheet', id: 'sheet', 'aria-label': 'Details', hidden: true },
      el('div', { class: 'sheet-bar' }, this.back, this.tablist, this.grip, el('button', { type: 'button', class: 'icon-button', 'aria-label': 'Close', title: 'Close (Esc)', onclick: () => this.closeSheet() }, icon('close'))),
      ...Object.values(this.tabs).map(t => t.pane), this.details.root, this.card.root, this.stageUi.root, this.details.actions, this.aboutLine)
    this.places = PLACES.map(([p, label]) => el('button', { type: 'button', text: label, onclick: () => this.go({ place: p, sex: this.target.sex }) }))
    const tools = el('div', { class: 'tools' }, this.explore, this.search.root, el('button', { type: 'button', class: 'icon-button cancel', 'aria-label': 'Close search', onclick: () => { this.search.clear(); this.search.input.blur() } }, icon('close')))
    tools.addEventListener('focusin', e => { if (e.target === this.search.input) root.classList.add('searching') })
    tools.addEventListener('focusout', e => { if (!tools.contains(e.relatedTarget as Node | null)) root.classList.remove('searching') })
    root.append(
      el('header', { class: 'top' }, el('h1', { text: 'Human anatomy' }), el('nav', { class: 'places', 'aria-label': 'Places' }, ...this.places), tools),
      el('main', { class: 'stage' }, this.canvas, this.tip, this.status, this.notice, this.strip),
      this.captionUi.who, this.captionUi.root, this.depthUi.root, this.views.root, this.scale.root, this.fatUi.root, this.time.root, this.sheet, this.live, this.about)
    this.search.input.placeholder = 'Search'
    root.classList.add('fresh')
    if (import.meta.env.DEV) Object.assign(window, { viewer: this })

    try {
      this.stage = new Stage(this.canvas)
      const qualityButton = el('button', { type: 'button', class: 'quality-button', 'aria-label': 'Rendering quality' })
      const syncQuality = (high: boolean) => { qualityButton.textContent = `Quality: ${high ? 'High' : 'Simple'}`; qualityButton.setAttribute('aria-pressed', String(high)); qualityButton.title = 'Switch rendering quality' }
      qualityButton.addEventListener('click', () => this.stage?.setQuality(!this.stage.highQuality))
      this.stage.onQuality = syncQuality; syncQuality(this.stage.highQuality); this.views.root.append(qualityButton)
      this.stage.onPick = hit => { this.touched(); if (this.pinOn && this.target.place === 'body') { if (hit) void this.prick(hit.point); return } if (hit) { this.from = undefined; this.closeDrawer(false); this.select(hit.part.part, 'nudge') } else if (!this.tour) this.deselect() }
      this.stage.onHover = (hit, x, y) => this.hover(hit?.part.part, x, y)
      this.stage.onTouch = () => this.touched()
      this.stage.onCamera = (theta, scale) => { this.views.turn(theta); if (!this.scale.root.hidden) this.scale.measure(scale) }
    } catch (e) {
      console.warn('WebGL unavailable', e)
      root.classList.add('no-webgl'); this.canvas.hidden = true
      this.tell('The 3D view cannot start', 'This browser or device has WebGL 2 switched off. You can still search, browse and read about every structure. To see the body, turn on hardware acceleration or try another browser.', [])
    }
    const theme = () => { const s = getComputedStyle(document.documentElement), v = (n: string) => s.getPropertyValue(n).trim(); this.stage?.setTheme(v('--stage'), v('--mark'), v('--glass')) }
    dark.addEventListener('change', theme); theme()
    const measure = () => this.measure()
    phone.addEventListener('change', measure); addEventListener('resize', measure); new ResizeObserver(measure).observe(this.sheet)
    addEventListener('keydown', e => this.key(e))
    addEventListener('popstate', () => this.fromUrl())
    const h = this.readHash()
    this.depths[h.target.place] = h.depth
    if (h.part) this.touched()
    void this.load(h.target, h.part, 'replace')
  }

  private get depth() { return this.depths[this.shown?.place ?? this.target.place] }
  private set depth(d: number) { this.depths[this.shown?.place ?? this.target.place] = d }
  private get stagesHere() { return this.life?.filter(s => s.place === this.target.place) ?? [] }

  // ---------- going somewhere ----------
  private go(t: Target, wanted?: string) {
    const now = this.target
    if (t.place === now.place && t.sex === now.sex && (!t.stage || t.stage === now.stage)) { if (t.place === this.shown?.place) { if (wanted) this.reveal(wanted) } else void this.load(t, wanted); return }
    this.touched(); this.stopPlay()
    void this.load(t, wanted)
  }
  private goStage(i: number) {
    const s = this.stagesHere[i]
    if (s && s.id !== this.target.stage) { this.touched(); void this.load({ ...this.target, stage: s.id, on: 0 }, undefined, this.playing ? 'replace' : 'push') }
  }
  private get age() { return Math.max(0, this.stagesHere.findIndex(s => s.id === this.target.stage)) + (this.target.on ?? 0) }
  /** Any point along the timeline. Within a stage the body on screen changes shape; past its end the next one takes over. */
  private setAge(v: number) {
    const here = this.stagesHere, i = Math.floor(v), s = here[i]; if (!s) return
    const on = s.grows ? v - i : 0
    if (s.id !== this.target.stage) return void this.load({ ...this.target, stage: s.id, on }, undefined, this.playing || this.ageAnim ? 'none' : 'replace')
    this.target.on = on
    if (this.shown?.place === this.target.place && this.shown.stage === s.id) { this.shown.on = on; this.applyAge(); this.update() }
  }
  private applyAge() {
    const here = this.stagesHere, i = here.findIndex(s => s.id === this.shown?.stage), a = here[i], b = here[i + 1], on = this.shown?.on ?? 0
    if (!a?.grows || !b || !this.body?.growth) return
    this.body.grow(on && amid(a, b, on, this.shown!.sex).shape); this.stage?.posed(); if (!this.sameScale) this.stage?.refit()
    this.settle()
  }
  /** Let the years pass until a stage is reached; stages that do not grow into each other simply follow. */
  private growTo(to: number, ms?: number) {
    cancelAnimationFrame(this.ageAnim)
    const from = this.age, here = this.stagesHere, way = here.slice(Math.floor(Math.min(from, to)), Math.max(from, to))
    if (still.matches || !way.length || !way.every(s => s.grows)) { if (this.target.on) { this.target.on = 0; if (this.stagesHere[to]?.id === this.target.stage) this.setAge(to) } this.goStage(to); return }
    const total = ms ?? Math.min(3200, 700 + 700 * Math.abs(to - from)); let last = performance.now(), v = from
    const step = (now: number) => {
      // Time stands still while a stage is being fetched.
      const ready = this.shown?.stage === this.target.stage && !!this.body?.growth || v === from
      if (ready) v += (to - from) * Math.min(50, now - last) / total
      last = now
      if ((to - from) * (to - v) <= 0) { this.ageAnim = 0; this.setAge(to); if (!this.playing) this.commit('push', true); else if (this.shown?.stage === this.target.stage) this.playOn(); return }
      if (ready) this.setAge(v)
      this.ageAnim = requestAnimationFrame(step)
    }
    this.ageAnim = requestAnimationFrame(step)
  }
  private play() {
    this.playing = true; this.update()
    if (this.age >= this.stagesHere.length - 1) this.goStage(0); else this.playNext()
  }
  private playNext() { const i = Math.floor(this.age); if (this.stagesHere[i]?.grows && !still.matches) this.growTo(i + 1, GROW * (1 - (this.target.on ?? 0))); else this.goStage(i + 1) }

  // ---------- body fat ----------
  private get peeking() { return this.depth > .2 && this.depth < .8 }
  private setFat(p: number) { this.fat[this.target.sex] = p; this.applyFat(); this.update(); this.commit() }
  private applyFat(ids: ViewLayer[] = ['skin', 'fat']) {
    const sex = this.shown?.sex, info = sex && this.fatInfo[sex], p = sex && this.fat[sex]
    if (!info || !this.body || !ADULTS.has(this.folder ?? '')) return
    const w = p === undefined || this.shown!.place !== 'body' ? 0 : shapeWeight(info, p)
    this.body.shape(ids, [Math.max(0, w), Math.max(0, -w)]); this.stage?.posed()
    this.settle()
  }
  private settle() { clearTimeout(this.settleTimer); this.settleTimer = window.setTimeout(() => this.body?.settle(), 160) }
  private playOn() {
    clearTimeout(this.playTimer); if (!this.playing) return
    const i = Math.floor(this.age), s = this.stagesHere[i]
    if (i >= this.stagesHere.length - 1) return this.stopPlay()
    this.playTimer = window.setTimeout(() => this.playNext(), s?.grows ? 500 : DWELL)
  }
  private stopPlay() { clearTimeout(this.playTimer); cancelAnimationFrame(this.ageAnim); this.ageAnim = 0; if (this.playing) { this.playing = false; this.update() } }

  // ---------- loading ----------
  private async load(t: Target, wanted?: string, record: How = 'push') {
    this.loading?.abort(); clearTimeout(this.playTimer)
    const ctl = this.loading = new AbortController(), { signal } = ctl, first = !this.manifest
    this.target = t; this.notice.hidden = !!this.stage; clearTimeout(this.settleTimer)
    let name = `the ${t.sex} body`, info: LifeStage | undefined
    this.captionUi.busy(this.shown && this.shown.sex !== t.sex ? t.sex : undefined)
    this.markPlace()
    this.say(first ? 'Loading the body…' : 'Loading…', 0)
    let manifest: Manifest, order: LayerInfo[], ready: ArrayBuffer[] = [], built: Body | undefined, folder: string = t.sex, same = false
    try {
      if (t.place !== 'body') {
        const place = PLACES.find(p => p[0] === t.place)![1]
        name = `“${place}”`
        this.life = await loadLife()
        if (signal.aborted) return
        const here = this.stagesHere
        info = here.find(s => s.id === t.stage) ?? here[0]
        if (!info) return this.unavailable(place, record)
        t.stage = info.id; if (!info.grows) t.on = 0; name = info.label; folder = folderOf(info, t.sex)
        this.time.build(here); this.time.root.hidden = false; this.update()
      }
      same = folder === this.folder && this.complete
      const grown = ADULTS.has(folder), depth = this.depths[t.place]
      const guess: LayerId = depth < 1 && t.place === 'body' ? 'skin' : t.place === 'body' ? 'bones' : 'organs'
      const early = grown && !same ? download(`data/${folder}/${guess}.glb`, undefined, signal) : undefined; early?.catch(() => {})
      if (grown && !this.fatInfo[t.sex]) this.fatInfo[t.sex] = await loadFat(t.sex).catch(() => undefined)
      manifest = await loadManifest(folder, signal)
      order = [...manifest.layers].sort((a, b) => +(b.id === guess) - +(a.id === guess) || +(depthOf(a.id) < Math.floor(depth)) - +(depthOf(b.id) < Math.floor(depth)))
      // An adult is large, so it appears layer by layer. Earlier stages are small and arrive whole.
      if (same) order = []
      else if (early) { ready = [await early]; order.shift() }
      else { built = await this.fetchYoung(folder, info?.grows); order = [] }
      if (signal.aborted) return
    } catch (e) {
      if (signal.aborted) return
      console.warn(e); this.captionUi.busy(undefined); this.status.hidden = true; this.stopPlay()
      const old = this.shown, again = () => void this.load(t, wanted, record)
      this.fail(`${name[0]!.toUpperCase()}${name.slice(1)} did not load.`, !navigator.onLine ? 'You seem to be offline.' : old ? 'What you were looking at is still here.' : 'Check your connection, then try again.', again, !!old)
      if (old) { this.target = { ...old }; this.markPlace(); this.update(); this.commit('replace') }
      return
    }

    // Swap only once the new body can be shown, and fade from the old picture to the new one.
    const old = this.shown, moved = !old || old.place !== t.place, keep = wanted ?? this.selected?.id, like = wanted ? undefined : this.selected
    const drawer = this.drawer, thaw = !first && !same ? this.stage?.freeze() : undefined
    this.failed.clear(); this.pending = undefined; this.captionUi.busy(undefined)
    if (moved) { this.tour = undefined; this.overrides.clear(); this.stageOpen = false; this.from = undefined }
    if (t.place !== 'body' && drawer === 'tours') this.drawer = undefined
    this.shown = { ...t }; this.stageInfo = info; this.manifest = manifest; this.folder = folder
    this.content.young = t.place !== 'body'
    cancelAnimationFrame(this.stepAnim); this.step = 0
    if (moved) this.sameScale = t.place === 'growing-up'
    if (!same) { this.complete = false; this.stage?.setBody(undefined); this.letGo(); this.body = built ?? new Body(manifest) }
    const body = this.body!, parts = manifest.parts.filter(p => p.layer !== 'outline')
    for (const s of info?.steps ?? []) body.reserve(new Map(Object.entries(s.pose).map(([k, m]) => [k, new Matrix4().fromArray(m)])))
    if (!first) { this.peel = { hidden: new Set([...this.peel.hidden].filter(id => body.byId.has(id))) }; this.history = [] }
    this.setStops(stopsOf(manifest))
    if (!same) { this.layersUi.build(manifest.layers); this.search.build(parts, manifest.layers); this.browse.build(parts, t.place === 'body') }
    if (info) { this.stageUi.show(info, parts); this.stageUi.step(info, 0); if (info.steps?.length) this.stageOpen = true; else if (this.stageOpen && old?.stage !== t.stage && this.sheetView() !== 'stage') this.stageOpen = false }
    const match = this.resolve(keep, like), before = this.selected
    this.selected = undefined
    if (this.stage) {
      for (const data of ready) await body.addLayer(data)
      if (signal.aborted) { thaw?.(); return }
      if (!same) { this.stage.setBody(body); this.stage.setOverlay('pain', undefined); this.stage.setOverlay('move', undefined); void this.movers?.p.then(m => m?.stop()); this.movers = undefined }
      this.applyFat(); this.applyAge(); void this.applyFlow(); void this.applyMove()
      if (info?.steps?.length) { body.pose(between(info.steps[0]!, info.steps[0]!, 0)); this.stage.posed() }
      await this.frameStage()
      if (signal.aborted) { thaw?.(); return }
    }
    this.update(); this.measure()
    if (match) this.select(match, 'show', 'none', false)
    else {
      if (!this.tour) this.stage?.home(moved && !this.cut ? 'front' : undefined, same)
      if (before) this.announce(`${fullName(before)} is not in this model.`)
    }
    if (this.tour) this.goTour(this.tour.t, this.tour.s, false)
    thaw?.(); this.root.classList.add('ready')
    this.update(); this.commit(record, true)
    if (moved || info && !this.shown.on) this.announce(info ? `${info.label}. ${info.summary}` : 'The adult body')
    if (this.stage && order.length) await this.loadLayers(body, order, signal); else { this.status.hidden = true; if (!order.length) this.complete = true }
    if (signal.aborted) return
    if (info) void this.content.load('life').then(() => this.refreshText(), () => {})
    if (ADULTS.has(folder)) for (const l of manifest.layers) void this.content.load(l.id).then(() => this.refreshText(), () => {})
    if (info) { this.fetchNear(); if (!this.ageAnim) this.playOn() } else void loadLife().then(l => { this.life = l; this.refreshAges() }, () => {})
    performance.mark('body-ready')
  }
  private fetchYoung(folder: string, grows = false) {
    let p = this.young.get(folder)
    if (!p) {
      this.young.set(folder, p = (async () => {
        const m = await loadManifest(folder), files = Promise.all(m.layers.map(l => download(`data/${folder}/${l.file}`)))
        const growth = grows ? fetch(`data/${folder}/morph.json`).then(r => r.json() as Promise<Growth>) : undefined; growth?.catch(() => {})
        const body = new Body(m)
        if (this.stage) for (const data of await files) await body.addLayer(data)
        if (growth) { const g = await growth; body.setGrowth(g, new Body(await loadManifest(g.to)).bounds) }
        return body
      })())
      p.catch(() => this.young.delete(folder))
    }
    return p
  }
  /** Have the stages on either side at hand, so that moving along is immediate. */
  private fetchNear() {
    const here = this.stagesHere, i = here.findIndex(s => s.id === this.target.stage)
    for (const s of [here[i + 1], here[i - 1]]) if (s && !ADULTS.has(folderOf(s, this.target.sex))) void this.fetchYoung(folderOf(s, this.target.sex), s.grows).catch(() => {})
  }
  /** An adult body is large and goes when it is left; the young ones are kept. */
  private letGo() { const b = this.body; if (b && ADULTS.has(b.manifest.sex ?? '')) b.dispose() }
  private setStops(stops: number[]) {
    this.stops = stops; this.depthUi.build(stops)
    // Land on a whole stop when the one the visitor was at does not exist here.
    const local = toLocal(Math.max(this.depth, stops[0] ?? 0), stops)
    this.depth = toDepth(this.shown?.place === 'body' ? local : Math.round(local), stops)
  }
  /** The camera's idea of "everything": this body, or the largest one in the place when sizes are being compared. */
  private async frameStage() {
    const info = this.stageInfo, on = this.sameScale && !!info && !info.steps
    if (!on) return this.stage?.setFrame(undefined)
    const size = new Vector3()
    for (const s of this.stagesHere) {
      if (s.steps) continue
      const m = await loadManifest(folderOf(s, this.target.sex)).catch(() => undefined)
      if (m) size.max(new Body(m).bounds.getSize(new Vector3()))
    }
    if (info === this.stageInfo) this.stage?.setFrame({ size, floor: info.place === 'growing-up' })
  }
  private unavailable(place: string, record: How) {
    this.stage?.setBody(undefined); this.letGo()
    this.body = undefined; this.manifest = undefined; this.folder = undefined; this.complete = false; this.shown = undefined; this.stageInfo = undefined
    this.selected = undefined; this.tour = undefined; this.stageOpen = false; this.drawer = undefined
    this.status.hidden = true; this.setStops([]); this.search.build([], []); this.update(); this.commit(record, true)
    this.tell(`${place} is not available yet`, 'The models for this part of the site are still being made.', [['Go to the adult body', () => this.go({ place: 'body', sex: this.target.sex })]])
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
          const buf = await download(`data/${this.folder}/${l.file}`, n => { got.set(l!.id, n); if (!signal.aborted) show() }, signal)
          if (signal.aborted) return
          const made = await body.addLayer(buf)
          if (signal.aborted) return
          this.failed.delete(l.id); this.stage?.layersAdded(made); if (made.some(x => x.soft)) this.applyFat(made.map(x => x.id)); done++; this.update(); show()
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
      this.fail(`${lost.map(l => l.label).join(', ')} did not load.`, 'The rest of the body still works.', () => { this.failed.clear(); void this.loadLayers(body, lost, signal) }, true)
    } else { this.complete = true; if (done) this.announce('Body loaded') }
  }
  private flush(id: LayerId) { if (this.pending && (!this.selected || this.selected.layer === id || this.tour)) this.pending() }

  private say(text: string, progress: number) {
    this.status.hidden = false
    this.status.replaceChildren(el('span', { text }), el('progress', { max: 1, value: Math.min(1, progress), 'aria-label': text }))
  }
  private tell(title: string, text: string, actions: [string, () => void][], small = false) {
    this.notice.hidden = false; this.notice.classList.toggle('small', small)
    this.notice.replaceChildren(el('h2', { text: title }), el('p', { text }),
      ...(actions.length ? [el('div', { class: 'row' }, ...actions.map(([label, run], i) => el('button', { type: 'button', class: i ? 'button' : 'button primary', text: label, onclick: () => { this.notice.hidden = true; run() } })))] : []))
    this.announce(`${title} ${text}`)
  }
  private fail(title: string, text: string, retry: () => void, small: boolean) { this.tell(title, text, [['Try again', retry], ...(small ? [['Dismiss', () => {}] as [string, () => void]] : [])], small) }
  private resolve(id: string | undefined, like?: Part): Part | undefined {
    const m = this.manifest; if (!m || !id) return
    const slug = like?.slug ?? id.replace(/\.[lr]$/, ''), side = like?.side ?? /\.([lr])$/.exec(id)?.[1], parts = m.parts.filter(p => p.layer !== 'outline')
    return parts.find(p => p.id === id) ?? parts.find(p => p.slug === slug && p.side === side) ?? parts.find(p => p.slug === slug)
  }

  // ---------- state changes ----------
  /** The visitor has begun, so the ways in step back. */
  private touched() { this.root.classList.remove('fresh') }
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

  /** `nudge` for something clicked in view, `show` for something chosen by name. */
  private select(p: Part, camera: 'nudge' | 'show', record: How = 'push', animate = true) {
    const changed = p.id !== this.selected?.id
    if (changed) this.clearCondition()
    this.selected = p; this.hover(undefined, 0, 0)
    if (this.peel.hidden.has(p.id) || (this.peel.isolated && !this.peel.isolated.has(p.id))) {
      this.remember(); this.peel.hidden.delete(p.id); this.peel.isolated = undefined
    }
    if (this.autoFade) { this.fade = false; this.autoFade = false }
    const group = p.group?.at(-1), seen = new Set([p.slug])
    const near = group ? this.manifest!.parts.filter(o => o.layer !== 'outline' && o.system === p.system && o.group?.at(-1) === group && (!o.side || !p.side || o.side === p.side) && !seen.has(o.slug) && seen.add(o.slug)).slice(0, 8) : []
    this.details.show(p, { group: group ?? '', near, other: p.side ? this.body?.byId.get(`${p.slug}.${p.side === 'l' ? 'r' : 'l'}`) : undefined })
    void this.content.get(p).then(c => { this.details.text(p, c, this.stageInfo?.basis); this.showIlls(p) })
    this.refreshAges()
    if (changed && phone.matches) this.expand(false)
    this.update(); this.measure()
    const go = () => {
      this.pending = undefined
      if (camera === 'nudge') return this.stage?.nudge(p.id)
      const seen = this.stage?.show([p.id], { animate }) ?? 1
      if (seen < .35 && !this.fade) { this.fade = this.autoFade = true; this.update() }
    }
    if (this.body?.loaded.has(p.id)) go(); else this.pending = go
    if (changed) { this.announce(`${fullName(p)} selected`); if (record !== 'none') this.commit(record, true) }
  }
  private reveal(id: string) {
    const p = this.resolve(id); if (!p) return
    this.touched(); this.stopPlay(); this.drawer = undefined; this.select(p, 'show')
  }
  private deselect(record = true) {
    if (!this.selected) return
    this.selected = undefined; this.pending = undefined; this.from = undefined; this.clearCondition()
    if (this.autoFade) { this.fade = false; this.autoFade = false; if (!this.tour) this.stage?.stepOut() }
    this.update(); this.measure(); if (record) this.commit('push', true)
  }
  private remember() { this.history.push({ hidden: new Set(this.peel.hidden), isolated: this.peel.isolated && new Set(this.peel.isolated) }) }
  private hideSelected() {
    const p = this.selected; if (!p) return
    this.remember(); this.peel.hidden.add(p.id); this.peel.isolated?.delete(p.id)
    if (this.peel.isolated && !this.peel.isolated.size) this.peel.isolated = undefined
    this.deselect(); this.announce(`${fullName(p)} hidden. Undo is available.`)
  }
  private isolateSystem(system: string) {
    const body = this.body; if (!body || this.target.place !== 'body') return
    const ids = new Set(body.manifest.parts.filter(p => p.system === system).map(p => p.id))
    if (!ids.size) return
    this.remember(); this.deselect(); this.peel.hidden = new Set([...this.peel.hidden].filter(id => !ids.has(id)))
    const same = this.peel.isolated?.size === ids.size && [...ids].every(id => this.peel.isolated?.has(id))
    this.peel.isolated = same ? undefined : ids; this.update(); if (!same) this.stage?.frameParts(ids)
    this.announce(same ? 'Everything is shown again' : `Showing only the ${system} system`)
  }
  private isolate() {
    const p = this.selected; if (!p) return
    this.remember(); this.peel.isolated = this.peel.isolated ? undefined : new Set([p.id])
    this.update(); if (this.peel.isolated) this.stage?.frameParts(this.peel.isolated); this.announce(this.peel.isolated ? `Only ${fullName(p)} is shown` : 'Everything is shown again')
  }
  private toggleFade() { if (this.selected) { this.fade = !this.fade; this.autoFade = false; this.update() } }
  private undo() {
    const last = this.history.pop(); if (!last) return
    this.peel = last; this.update(); this.announce('Undone')
  }
  private showAll() { this.remember(); this.peel = { hidden: new Set() }; this.update(); this.announce('Everything is shown again') }
  private reset() {
    if (this.peel.hidden.size || this.peel.isolated) this.remember()
    this.peel = { hidden: new Set() }; this.overrides.clear(); this.fade = this.autoFade = false; this.tour = undefined; this.stageOpen = false
    this.deselect(); this.update(); this.measure(); this.stage?.home('front'); this.announce('View reset')
  }

  // ---------- tours ----------
  private goTour(t: number, s: number, focus = true) {
    const stop = TOURS[t]?.stops[s]; if (!stop) return
    this.touched()
    this.tour = { t, s }; this.drawer = undefined; this.from = undefined
    if (this.selected) this.deselect()
    this.peel = { hidden: new Set() }; this.history = []; this.overrides.clear(); this.fade = !!stop.fade; this.autoFade = false
    const parts = stop.ids.map(i => this.body?.byId.get(i)).filter(p => !!p)
    this.card.show(t, s, parts, false)
    if (phone.matches) this.expand(true)
    this.glideTo(stop.depth); this.update(); this.measure()
    if (focus) this.card.root.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
    const go = () => {
      const ready = parts.every(p => this.body?.loaded.has(p.id))
      this.pending = ready ? undefined : go
      if (stop.whole || !parts.length) this.stage?.home(stop.view)
      else this.stage?.show(parts.map(p => p.id), { view: stop.view })
    }
    go(); this.announce(`Stop ${s + 1}: ${stop.title}`)
  }
  private endTour() {
    this.tour = undefined; this.fade = false; this.pending = undefined
    this.update(); this.measure(); this.stage?.home(); this.announce('Tour ended'); this.explore.focus({ preventScroll: true })
  }

  // ---------- a stage of life ----------
  private openStage() {
    this.touched(); this.drawer = undefined; this.stageOpen = true; if (phone.matches) this.expand(true)
    this.deselect(); this.update(); this.measure()
  }
  private goStep(n: number) {
    const steps = this.stageInfo?.steps, to = steps?.[n], body = this.body; if (!steps || !to || !body) return
    const from = steps[this.step]!, back = Math.abs(n - this.step) > 1
    this.step = n; this.stageUi.step(this.stageInfo!, n); cancelAnimationFrame(this.stepAnim)
    const put = (a: Step, k: number) => { body.pose(between(a, to, k)); this.stage?.posed() }
    if (still.matches || back) return put(to, 1)
    const t0 = performance.now(), run = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - t0) / 1400))
      put(from, k * k * (3 - 2 * k)); if (k < 1) this.stepAnim = requestAnimationFrame(run)
    }
    this.stepAnim = requestAnimationFrame(run)
  }
  /** Links from a structure to itself at the neighbouring ages and in the adult. */
  private refreshAges() {
    const p = this.selected, here = this.shown, life = this.life; if (!p || !here || !life) return
    const i = life.findIndex(s => s.id === here.stage && s.place === here.place)
    const near = here.place === 'body' ? life.filter(s => s.place === 'growing-up' && !isAdult(s)) : [life[i - 1], life[i + 1]].filter(s => !!s && !isAdult(s)) as LifeStage[]
    const options = [...near.map(s => ({ label: s.label, folder: folderOf(s, here.sex), target: { place: s.place, stage: s.id, sex: here.sex } as Target })),
      ...(this.folder !== here.sex ? [{ label: 'Adult', folder: here.sex as string, target: { place: 'body', sex: here.sex } as Target }] : [])]
    void Promise.all(options.map(async (o): Promise<Elsewhere | undefined> => {
      const m = await loadManifest(o.folder).catch(() => undefined)
      const twin = m?.parts.find(q => q.id === p.id) ?? m?.parts.find(q => q.slug === p.slug)
      return twin && { label: o.label, go: () => this.go(o.target, twin.id) }
    })).then(l => { if (this.selected === p) this.details.ages(p, l.filter(x => !!x)) })
  }

  // ---------- the sheet: one place for everything there is to read ----------
  private sheetView(): Sheet | undefined { return this.drawer ? 'explore' : this.selected ? 'details' : this.tour ? 'tour' : this.stageOpen && this.stageInfo ? 'stage' : undefined }
  private openDrawer(tab: Tab) {
    const was = this.drawer
    this.touched(); this.drawer = this.lastTab = tab; this.update(); this.measure()
    if (!was) this.tabs[tab].button.focus({ preventScroll: true })
  }
  private closeDrawer(focus = true) { if (!this.drawer) return; this.drawer = undefined; this.update(); this.measure(); if (focus) this.explore.focus({ preventScroll: true }) }
  private closeSheet() {
    switch (this.sheetView()) {
      case 'explore': return this.closeDrawer()
      case 'details': if (!this.tour) this.stageOpen = false; this.deselect(); return this.canvas.focus({ preventScroll: true })
      case 'tour': return this.endTour()
      case 'stage': this.stageOpen = false; this.update(); this.measure(); return this.captionUi.more.focus({ preventScroll: true })
    }
  }
  private goBack() { if (this.from) this.openDrawer(this.from); else { this.deselect(); if (phone.matches) this.expand(true) } }
  private expand(tall: boolean) {
    this.sheet.classList.toggle('tall', tall)
    this.grip.setAttribute('aria-expanded', String(tall)); this.grip.setAttribute('aria-label', tall ? 'Show less' : 'Show more')
  }
  private syncSheet() {
    const view = this.sheetView(), was = this.sheet.dataset['view']
    this.root.classList.toggle('has-sheet', !!view); this.sheet.hidden = !view
    this.explore.setAttribute('aria-expanded', String(view === 'explore'))
    if (view) this.sheet.dataset['view'] = view; else { delete this.sheet.dataset['view']; return }
    this.sheet.setAttribute('aria-label', { explore: 'Explore', details: 'Details', tour: 'Guided tour', stage: 'This stage' }[view])
    this.details.root.hidden = this.details.actions.hidden = view !== 'details'
    this.card.root.hidden = view !== 'tour'; this.stageUi.root.hidden = view !== 'stage'
    this.tablist.hidden = this.aboutLine.hidden = view !== 'explore'
    this.tabs.tours.button.hidden = this.target.place !== 'body'
    for (const [k, t] of Object.entries(this.tabs)) { const on = view === 'explore' && k === this.drawer; t.pane.hidden = !on; t.button.setAttribute('aria-selected', String(on)); t.button.tabIndex = on ? 0 : -1 }
    const back = view !== 'details' ? '' : this.from ? this.tabs[this.from].button.textContent! : this.tour ? TOURS[this.tour.t]!.title : this.stageOpen && this.stageInfo ? this.stageInfo.label : ''
    this.back.hidden = !back
    if (back && this.back.textContent !== back) { this.back.replaceChildren(icon('back'), back); this.back.setAttribute('aria-label', `Back to ${back}`) }
    if (view === 'details' && this.details.root.dataset['id'] !== this.selected!.id) { this.details.root.dataset['id'] = this.selected!.id; this.details.root.scrollTop = 0 }
    if (was !== view && view !== 'explore') this[view === 'details' ? 'details' : view === 'tour' ? 'card' : 'stageUi'].root.scrollTop = 0
  }

  // ---------- drawing the state ----------
  private markPlace() {
    this.places.forEach((b, i) => { if (PLACES[i]![0] === this.target.place) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current') })
    this.root.dataset['place'] = this.target.place
    if (this.target.place === 'body') this.time.root.hidden = true
  }
  private update() {
    const focus = new Set<string>(), t = this.target, info = this.shown?.place === t.place ? this.stageInfo : undefined
    const next = this.stagesHere[Math.floor(this.age) + 1], mid = info && next && t.on && this.shown?.stage === t.stage ? { ...amid(info, next, t.on, t.sex), ends: `Worked out from the models before and after it, ${info.label.toLowerCase()} and ${next.label.toLowerCase()}.` } : undefined
    if (this.selected) focus.add(this.selected.id)
    if (this.tour) for (const id of TOURS[this.tour.t]!.stops[this.tour.s]!.ids) focus.add(id)
    for (const id of this.illFocus) focus.add(id)
    this.stage?.setLook({ depth: this.depth, stops: this.stops, overrides: this.overrides, hidden: this.peel.hidden, isolated: this.peel.isolated, focus, selected: this.selected?.id, fade: this.fade && focus.size > 0 })
    this.depthUi.sync(this.depth)
    this.layersUi.sync(l => { const m = this.overrides.get(l); return m === 'show' ? 1 : m === 'hide' ? 0 : m ? .3 : depthOpacity(l, this.depth, this.stops) }, this.overrides)
    this.browse.sync(this.selected?.id)
    this.details.sync({ fade: this.fade, isolated: !!this.peel.isolated })
    this.captionUi.sync(t.place, t.sex, info, t.place === 'body' || this.stagesHere.some(s => typeof s.data !== 'string'), mid)
    this.time.root.hidden = t.place === 'body' || !this.stagesHere.length
    this.time.sync(this.age, this.playing, mid && `${mid.label}, ${mid.measures}`)
    const fat = t.place === 'body' && this.shown?.place === 'body' && this.shown.sex === t.sex ? this.fatInfo[t.sex] : undefined
    if (this.fatUi.root.hidden !== !fat) queueMicrotask(() => this.measure())
    this.fatUi.root.hidden = !fat; this.fatUi.build(fat); this.fatUi.sync(this.fat[t.sex], t.sex, this.peeking)
    this.scale.root.hidden = !info; this.scale.sync(this.sameScale); this.scale.root.classList.toggle('alone', !!info?.steps)
    const n = this.peel.hidden.size, iso = this.peel.isolated?.size ?? 0
    const key = `${n}/${iso}/${this.history.length > 0}`
    if (this.strip.dataset['key'] !== key) {
      this.strip.dataset['key'] = key; this.strip.hidden = !n && !iso
      this.strip.replaceChildren(el('span', { text: iso > 1 ? `${iso} structures isolated` : iso ? 'One structure isolated' : `${n} hidden` }),
        el('button', { type: 'button', text: 'Undo', disabled: !this.history.length, onclick: () => this.undo() }), el('button', { type: 'button', text: 'Show all', onclick: () => this.showAll() }))
    }
    this.syncSheet()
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
  private refreshText() { const p = this.selected; if (p) void this.content.get(p).then(c => this.details.text(p, c, this.stageInfo?.basis)) }
  private announce(t: string) { this.live.textContent = ''; setTimeout(() => { this.live.textContent = t }, 40) }

  /** Tell the stage which part of the canvas is free, so the body sits in the middle of it. */
  private measure() {
    if (!this.stage) return
    const view = this.sheetView(), life = this.target.place !== 'body'
    if (phone.matches) {
      // The drawer covers the body on a phone; the rest shares the screen with it.
      const over = view && view !== 'explore' ? Math.max(0, this.canvas.parentElement!.getBoundingClientRect().bottom - this.sheet.getBoundingClientRect().top) : 0
      const fat = !view && !this.fatUi.root.hidden ? this.fatUi.root.offsetHeight + 12 : 0
      this.stage.setInset({ left: 0, right: 0, top: life && !view ? 56 : 8, bottom: over + (life && !view ? 40 : 8) + fat })
    } else {
      // An open tool panel (cut, flow, pin, move) keeps its strip free too, so it does not cover the body.
      const tool = [...this.views.root.querySelectorAll<HTMLElement>('.cut')].find(p => !p.hidden), panel = tool ? Math.min(440, innerWidth - tool.getBoundingClientRect().left + 16) : 0
      this.stage.setInset({ left: life && !view && innerWidth < 1300 ? 250 : 0, right: Math.max(view ? this.sheet.offsetWidth : 0, panel), top: 6, bottom: life ? 12 : 26 })
    }
  }

  // ---------- keyboard ----------
  private key(e: KeyboardEvent) {
    if (this.about.open) return
    const typing = (e.target as HTMLElement).matches?.('input:not([type=range]):not([type=radio]), textarea')
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); return this.undo() }
    if (e.ctrlKey || e.metaKey || e.altKey || typing) return
    switch (e.key) {
      case '/': e.preventDefault(); this.search.input.focus(); break
      case 'Escape': this.closeSheet(); break
      case 'h': this.hideSelected(); break
      case 'i': this.isolate(); break
      case 'f': this.toggleFade(); break
    }
  }

  // ---------- address bar ----------
  private readHash(): { target: Target; depth: number; part?: string } {
    const q = new URLSearchParams(location.hash.slice(1)), fat = Number.parseFloat(q.get('fat') ?? '')
    if (!q.has('stage')) this.fat[q.get('sex') === 'female' ? 'female' : 'male'] = Number.isFinite(fat) ? Math.min(60, Math.max(3, fat)) : undefined
    const [axis, at] = (q.get('cut') ?? '').split(':'), cut = (['front', 'side', 'top'] as const).find(a => a === axis)
    this.flowKind = FLOWS.find(f => f[0] === q.get('flow'))?.[0]; this.views.showFlow(this.flowKind)
    this.moveId = MOVES.find(m => m.id === q.get('move'))?.id; this.views.showMove(this.moveId)
    this.cut = cut ? { axis: cut, at: Math.min(1, Math.max(0, +(at ?? '') || .5)) } : undefined; this.views.show(this.cut); this.stage?.setCut(this.cut)
    const named = DEPTH_STOPS.findIndex(s => s.toLowerCase() === q.get('depth')?.toLowerCase())
    const n = named >= 0 ? named : Number.parseFloat(q.get('depth') ?? '0'), place = PLACES.find(p => p[0] === q.get('place'))?.[0] ?? 'body'
    return {
      target: { place, sex: q.get('sex') === 'female' ? 'female' : 'male', stage: place === 'body' ? undefined : q.get('stage') ?? undefined, on: Math.min(.99, Math.max(0, +(q.get('on') ?? 0) || 0)) },
      depth: Number.isFinite(n) ? Math.min(MAX_DEPTH, Math.max(0, n)) : 0, part: q.get('part') ?? undefined,
    }
  }
  private hash() {
    const { place, stage, sex } = this.target, q = new URLSearchParams()
    if (place !== 'body') { q.set('place', place); if (stage) q.set('stage', stage); if (this.target.on) q.set('on', this.target.on.toFixed(2)) }
    else if (this.fat[sex] !== undefined) q.set('fat', String(Math.round(this.fat[sex])))
    q.set('sex', sex); q.set('depth', String(+this.depths[place].toFixed(2)))
    if (this.selected) q.set('part', this.selected.id)
    if (this.flowKind && place === 'body') q.set('flow', this.flowKind)
    if (this.moveId && place === 'body') q.set('move', this.moveId)
    if (this.cut) q.set('cut', `${this.cut.axis}:${this.cut.at.toFixed(2)}`)
    return `#${q}`
  }
  /** Choices go into history at once; a depth drag is recorded once it comes to rest. */
  private commit(how: How = 'push', now = how === 'replace') {
    clearTimeout(this.commitTimer)
    const write = () => {
      const h = this.hash(); if (h === location.hash || how === 'none') return
      if (how === 'replace') history.replaceState(null, '', h); else history.pushState(null, '', h)
    }
    if (now) write(); else this.commitTimer = window.setTimeout(write, 450)
  }
  private fromUrl() {
    clearTimeout(this.commitTimer); this.stopPlay()
    const h = this.readHash(), t = this.target
    if (h.target.place !== t.place || h.target.sex !== t.sex || (h.target.stage && (h.target.stage !== t.stage || h.target.on !== (t.on ?? 0)))) {
      this.stopDepthAnim(); this.depths[h.target.place] = h.depth; this.selected = undefined
      void this.load(h.target, h.part, 'none'); return
    }
    this.applyFat(); void this.applyFlow(); void this.applyMove(); this.update()
    // Set at once, not eased: choosing the camera angle below depends on what is already stripped.
    if (h.depth !== this.depth) { this.stopDepthAnim(); this.depth = h.depth; this.update() }
    const p = this.resolve(h.part)
    if (p && p.id !== this.selected?.id) { this.drawer = undefined; this.select(p, 'show', 'none') }
    else if (!p) this.deselect(false)
  }
}
