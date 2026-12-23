export type Sex = 'male' | 'female'
export type LayerId = 'skin' | 'muscles' | 'organs' | 'vessels' | 'nerves' | 'lymph' | 'joints' | 'bones'

/** Fascia comes in the muscle file but covers the muscles like a stocking, so the viewer peels it separately. */
export type ViewLayer = LayerId | 'fascia'
export const viewLayer = (p: Part): ViewLayer => (p.layer === 'muscles' && /fascia(?!e)/.test(p.slug) ? 'fascia' : p.layer)

export interface LayerInfo { id: LayerId; label: string; file: string; bytes: number; parts: number; tris: number }
export interface Part {
  id: string; slug: string; name: string; side?: 'l' | 'r'
  layer: LayerId; system: string; group?: string[]; region?: string
  color: string; src: string; latin?: string
  box: [number, number, number, number, number, number]
}
export interface Manifest { sex: Sex; layers: LayerInfo[]; parts: Part[] }
export interface Content {
  summary: string; location: string; structure: string; function: string
  details: [string, string][]; clinical: string; url?: string
}

/** Layers in the order the depth slider removes them. Layers in one group leave together. */
export const DEPTH_GROUPS: ViewLayer[][] = [['skin', 'fascia'], ['muscles'], ['organs'], ['vessels', 'nerves', 'lymph'], ['joints'], ['bones']]
export const DEPTH_STOPS = ['Skin', 'Muscles', 'Organs', 'Vessels & nerves', 'Joints', 'Bones']
export const MAX_DEPTH = DEPTH_STOPS.length - 1

const groupOf = new Map(DEPTH_GROUPS.flatMap((g, i) => g.map(l => [l, i] as const)))
export const depthOf = (l: ViewLayer) => groupOf.get(l) ?? 0
export function depthOpacity(l: ViewLayer, depth: number) {
  // Skin goes in the first half of its band, the fascia under it in the second.
  const left = l === 'skin' ? 1 - depth / .55 : l === 'fascia' ? (1 - depth) / .5 : depthOf(l) + 1 - depth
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

export async function loadManifest(sex: Sex, signal?: AbortSignal): Promise<Manifest> {
  const res = await fetch(`data/${sex}/manifest.json`, { signal })
  if (!res.ok) throw new Error(`manifest: HTTP ${res.status}`)
  return res.json() as Promise<Manifest>
}

/** Descriptions, one file per layer. A missing file is normal while text is still being written; it is asked for again later. */
export class ContentStore {
  private files = new Map<LayerId, Promise<Record<string, Content>>>()
  private ready = new Map<LayerId, Record<string, Content>>()
  load(layer: LayerId) {
    let p = this.files.get(layer)
    if (!p) {
      p = fetch(`data/content/${layer}.json`).then(r => (r.ok ? r.json() as Promise<Record<string, Content>> : Promise.reject(new Error(String(r.status)))))
        .then(j => { this.ready.set(layer, j); return j })
      this.files.set(layer, p)
      p.catch(() => this.files.delete(layer))
    }
    return p
  }
  async get(part: Part): Promise<Content | undefined> {
    try { return (await this.load(part.layer))[part.slug] } catch { return undefined }
  }
  peek(part: Part): Content | undefined { return this.ready.get(part.layer)?.[part.slug] }
}
