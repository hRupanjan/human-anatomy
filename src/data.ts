export type Sex = 'male' | 'female'
/** `outline` is the plain glass figure around a child's organs: always faint, never selectable. */
export type LayerId = 'outline' | 'skin' | 'fat' | 'muscles' | 'organs' | 'vessels' | 'nerves' | 'lymph' | 'joints' | 'bones'

/** Fascia comes in the muscle file but covers the muscles like a stocking, so the viewer peels it separately. */
export type ViewLayer = LayerId | 'fascia'
export const viewLayer = (p: Part): ViewLayer => (p.layer === 'muscles' && /fascia(?!e)/.test(p.slug) ? 'fascia' : p.layer)

export interface LayerInfo { id: LayerId; label: string; file: string; bytes: number; parts: number; tris: number }
export interface Part {
  id: string; slug: string; name: string; side?: 'l' | 'r'
  layer: LayerId; system: string; group?: string[]; region?: string
  color: string; src: string; latin?: string
  /** Moves with the pose of the same name in a stage's steps. */
  tag?: string
  box: [number, number, number, number, number, number]
}
export interface Manifest { sex?: Sex; layers: LayerInfo[]; parts: Part[] }
/** A common problem of a part, from content/conditions; `mark` draws where it is. */
export interface Condition {
  id: string; name: string; summary: string; change: string; signs: string[]; doctor: string; common: string; risk: string[]; sources: string[]
  mark?: { at: string; kind: 'stone' | 'clot' | 'plaque' | 'bulge' | 'inflamed'; r: number }
}
export interface Conditions { parts: Record<string, string>; topics: Record<string, Condition[]> }
export interface Content {
  summary: string; location: string; structure: string; function: string
  details: [string, string][]; clinical: string; url?: string
}

/** Layers in the order the depth slider removes them. Layers in one group leave together. */
export const DEPTH_GROUPS: ViewLayer[][] = [['skin', 'fat', 'fascia'], ['muscles'], ['organs'], ['vessels', 'nerves', 'lymph'], ['joints'], ['bones']]
export const DEPTH_STOPS = ['Skin', 'Muscles', 'Organs', 'Vessels & nerves', 'Joints', 'Bones']
export const MAX_DEPTH = DEPTH_STOPS.length - 1

export const ALL_STOPS = DEPTH_GROUPS.map((_, i) => i)

const groupOf = new Map(DEPTH_GROUPS.flatMap((g, i) => g.map(l => [l, i] as const)))
export const depthOf = (l: ViewLayer) => groupOf.get(l) ?? 0
/** The depths a body has something at: all six for an adult, fewer for a child or an embryo. */
export const stopsOf = (m: Manifest) => ALL_STOPS.filter(i => m.layers.some(l => l.id !== 'outline' && depthOf(l.id) === i))
/** Depth counted in the stops that exist. */
export function toLocal(depth: number, stops: readonly number[]) {
  let i = 0; while (i < stops.length - 1 && stops[i + 1]! <= depth) i++
  const a = stops[i] ?? 0, b = stops[i + 1]
  return i + (b === undefined ? 0 : Math.max(0, depth - a) / (b - a))
}
export function toDepth(local: number, stops: readonly number[]) {
  const i = Math.min(stops.length - 1, Math.floor(local)), a = stops[i] ?? 0, b = stops[i + 1]
  return b === undefined ? a : a + (b - a) * (local - i)
}
export function depthOpacity(l: ViewLayer, depth: number, stops: readonly number[] = ALL_STOPS) {
  const d = toLocal(depth, stops)
  // Within the first band the skin goes first, then the fat under it, then the fascia.
  const left = l === 'skin' ? 1 - d / .4 : l === 'fat' ? (.8 - d) / .2 : l === 'fascia' ? (1 - d) / .2 : stops.indexOf(depthOf(l)) + 1 - d
  return Math.min(1, Math.max(0, left))
}

export const sideWord = (p: Part) => (p.side === 'l' ? 'Left' : p.side === 'r' ? 'Right' : '')
export const fullName = (p: Part) => (p.side ? `${sideWord(p)} ${lowerFirst(p.name)}` : p.name)
/** "Left biceps", but keep acronyms and proper names such as "C1" */
function lowerFirst(s: string) { return /^[A-Z][a-z]/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s }

const SYSTEM_LABEL: Record<string, string> = {
  integumentary: 'Skin and surface regions', muscular: 'Muscular system', digestive: 'Digestive system', respiratory: 'Respiratory system',
  endocrine: 'Endocrine system', reproductive: 'Reproductive system', urinary: 'Urinary system', cardiovascular: 'Cardiovascular system',
  nervous: 'Nervous system', lymphatic: 'Lymphatic system', articular: 'Joints and ligaments', skeletal: 'Skeletal system',
}
export const systemLabel = (s: string) => SYSTEM_LABEL[s] ?? s.charAt(0).toUpperCase() + s.slice(1)

export async function download(url: string, onBytes?: (n: number) => void, signal?: AbortSignal): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal })
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
  if (!res.body || !onBytes) return res.arrayBuffer()
  const chunks: Uint8Array[] = []; let size = 0
  const reader = res.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value); size += value.length; onBytes(size)
  }
  const out = new Uint8Array(size); let at = 0
  for (const c of chunks) { out.set(c, at); at += c.length }
  return out.buffer
}

const manifests = new Map<string, Manifest>()
export async function loadManifest(folder: string, signal?: AbortSignal): Promise<Manifest> {
  const known = manifests.get(folder); if (known) return known
  const res = await fetch(`data/${folder}/manifest.json`, { signal })
  if (!res.ok) throw new Error(`manifest: HTTP ${res.status}`)
  const m = await res.json() as Manifest
  manifests.set(folder, m)
  return m
}

/** Descriptions, one file per layer. A missing file is normal while text is still being written; it is asked for again later. */
export class ContentStore {
  private files = new Map<string, Promise<Record<string, Content>>>()
  private ready = new Map<string, Record<string, Content>>()
  /** Read the text about growth first, then the adult entry. */
  young = false
  load(layer: LayerId | 'life') {
    let p = this.files.get(layer)
    if (!p) {
      p = fetch(`data/content/${layer}.json`).then(r => (r.ok ? r.json() as Promise<Record<string, Content>>
        : layer === 'life' && r.status === 404 ? {} : Promise.reject(new Error(String(r.status)))))
        .then(j => { this.ready.set(layer, j); return j })
      this.files.set(layer, p)
      p.catch(() => this.files.delete(layer))
    }
    return p
  }
  async get(part: Part): Promise<Content | undefined> {
    for (const f of this.young ? ['life', part.layer] as const : [part.layer]) {
      const c = await this.load(f).then(j => j[part.slug], () => undefined)
      if (c) return c
    }
    return undefined
  }
  peek(part: Part): Content | undefined { return (this.young ? this.ready.get('life')?.[part.slug] : undefined) ?? this.ready.get(part.layer)?.[part.slug] }
}
