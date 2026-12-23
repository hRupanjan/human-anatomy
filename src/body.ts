import {
  BatchedMesh, Box3, BufferAttribute, BufferGeometry, Color, DoubleSide, FrontSide, InterleavedBufferAttribute, Matrix4, Mesh,
  MeshStandardMaterial, Ray, Vector3, type Object3D,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { MeshBVH } from 'three-mesh-bvh'
import { viewLayer, type Manifest, type Part, type ViewLayer } from './data'

const ROUGH: Record<ViewLayer, number> = { outline: .5, fascia: .6, skin: .72, muscles: .58, organs: .46, vessels: .5, nerves: .6, lymph: .55, joints: .5, bones: .68 }

export interface LoadedPart { part: Part; layer: Layer; instance: number; box: Box3; bvh?: MeshBVH; matrix: Matrix4; inverse: Matrix4 }

export class Layer {
  readonly parts: LoadedPart[] = []
  constructor(readonly id: ViewLayer, readonly mesh: BatchedMesh, readonly material: MeshStandardMaterial) {}
  /** Geometry sharing this layer's buffers but drawing one part only. */
  slice(instance: number): BufferGeometry {
    const g = new BufferGeometry(), src = this.mesh.geometry, r = this.mesh.getGeometryRangeAt(instance)!
    g.setAttribute('position', src.getAttribute('position')); g.setAttribute('normal', src.getAttribute('normal'))
    g.setIndex(src.index); g.setDrawRange(r.start, r.count)
    return g
  }
}

export interface Hit { part: LoadedPart; distance: number; point: Vector3 }

/** Tissue material. Surfaces turning away from the viewer darken a little, which separates neighbouring muscles and vessels.
 * Skin hardly does, or the edges of its regions would show as seams. */
export function tissue(id: ViewLayer): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: ROUGH[id], metalness: 0, side: DoubleSide })
  m.forceSinglePass = true
  m.onBeforeCompile = s => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', id === 'outline'
      // Like blown glass: clear where it faces the viewer, visible at its edge.
      ? 'diffuseColor.a *= mix(1., .12, smoothstep(0., .75, abs(dot(normal, normalize(vViewPosition)))));\n#include <opaque_fragment>'
      : `outgoingLight *= mix(${id === 'skin' ? '.86' : '.5'}, 1., smoothstep(0., .8, abs(dot(normal, normalize(vViewPosition)))));\n#include <opaque_fragment>`)
  }
  return m
}

interface Source { part: Part; mesh: Mesh }

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

/** Copy to a tight 4-component attribute, so quantised data stays small and 4-byte aligned. */
function pad4(a: BufferAttribute | InterleavedBufferAttribute): BufferAttribute {
  const il = a instanceof InterleavedBufferAttribute, src = il ? a.data.array : a.array, stride = il ? a.data.stride : a.itemSize, off = il ? a.offset : 0
  const Ctor = src.constructor as new (n: number) => Int16Array, out = new Ctor(a.count * 4)
  for (let i = 0, j = off, k = 0; i < a.count; i++, j += stride, k += 4) { out[k] = src[j]!; out[k + 1] = src[j + 1]!; out[k + 2] = src[j + 2]! }
  return new BufferAttribute(out, 4, a.normalized)
}

export class Body {
  readonly layers = new Map<ViewLayer, Layer>()
  readonly loaded = new Map<string, LoadedPart>()
  readonly byId = new Map<string, Part>()
  readonly bounds = new Box3()
  /** Size of this body against a grown one. Every camera distance scales with it, so a 3 mm embryo handles like an adult. */
  readonly unit: number
  private rest = new Map<LoadedPart, { matrix: Matrix4; box: Box3 }>()
  private idle: LoadedPart[] = []
  private idleTimer = 0
  private disposed = false

  constructor(readonly manifest: Manifest) {
    for (const p of manifest.parts) {
      this.byId.set(p.id, p)
      this.bounds.expandByPoint(V.set(p.box[0], p.box[1], p.box[2])).expandByPoint(V.set(p.box[3], p.box[4], p.box[5]))
    }
    this.unit = Math.max(1e-4, this.bounds.getSize(V).length() / 1.9)
  }

  /** One file normally makes one layer; the muscle file makes two. */
  async addLayer(data: ArrayBuffer): Promise<Layer[]> {
    const gltf = await loader.parseAsync(data, '')
    const sets = new Map<ViewLayer, Source[]>()
    gltf.scene.updateMatrixWorld(true)
    gltf.scene.traverse((o: Object3D) => {
      if (!(o instanceof Mesh)) return
      const name = (o.userData['name'] ?? o.name) as string, part = this.byId.get(name)
      if (!part) { console.warn(`No manifest entry for ${name}`); return }
      const id = viewLayer(part), set = sets.get(id)
      if (set) set.push({ part, mesh: o }); else sets.set(id, [{ part, mesh: o }])
    })
    const made = [...sets].map(([id, nodes]) => this.build(id, nodes))
    this.pumpIdle()
    return made
  }

  private build(id: ViewLayer, nodes: Source[]): Layer {
    let verts = 0, idx = 0
    for (const { mesh } of nodes) { verts += mesh.geometry.getAttribute('position').count; idx += mesh.geometry.index!.count }
    const material = tissue(id)
    const mesh = new BatchedMesh(nodes.length, verts, idx, material)
    mesh.name = id; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false
    const layer = new Layer(id, mesh, material), color = new Color()
    for (const { part, mesh: m } of nodes) {
      const g = new BufferGeometry()
      g.setAttribute('position', pad4(m.geometry.getAttribute('position'))); g.setAttribute('normal', pad4(m.geometry.getAttribute('normal')))
      g.setIndex(m.geometry.index)
      const gid = mesh.addGeometry(g), instance = mesh.addInstance(gid)
      mesh.setMatrixAt(instance, m.matrixWorld); mesh.setColorAt(instance, color.set(id === 'outline' ? '#fff' : part.color))
      const [a, b, c, d, e, f] = part.box
      const lp: LoadedPart = {
        part, layer, instance, matrix: m.matrixWorld.clone(), inverse: m.matrixWorld.clone().invert(),
        box: new Box3(new Vector3(a, b, c), new Vector3(d, e, f)).expandByScalar(.0004 * this.unit),
      }
      layer.parts.push(lp); this.loaded.set(part.id, lp)
      m.geometry.dispose()
    }
    this.layers.set(id, layer)
    if (id !== 'outline') this.idle.push(...layer.parts)
    return layer
  }

  /** Move tagged parts, each by a world-space matrix from its resting place. */
  pose(poses: ReadonlyMap<string, Matrix4>) {
    for (const lp of this.loaded.values()) {
      if (!lp.part.tag) continue
      let r = this.rest.get(lp)
      if (!r) this.rest.set(lp, r = { matrix: lp.matrix.clone(), box: lp.box.clone() })
      const m = poses.get(lp.part.tag)
      lp.matrix.copy(r.matrix); lp.box.copy(r.box)
      if (m) { lp.matrix.premultiply(m); lp.box.applyMatrix4(m) }
      lp.inverse.copy(lp.matrix).invert(); lp.layer.mesh.setMatrixAt(lp.instance, lp.matrix)
    }
  }
  /** Make room in the frame for every position the tagged parts will take. */
  reserve(poses: ReadonlyMap<string, Matrix4>) {
    for (const p of this.manifest.parts) {
      const m = p.tag && poses.get(p.tag); if (!m) continue
      const [a, b, c, d, e, f] = p.box
      this.bounds.union(new Box3(new Vector3(a, b, c), new Vector3(d, e, f)).applyMatrix4(m))
    }
  }

  setColor(lp: LoadedPart, tint?: Color, amount = 0) {
    C.set(lp.part.color); if (tint) C.lerp(tint, amount)
    lp.layer.mesh.setColorAt(lp.instance, C)
  }

  private bvh(lp: LoadedPart): MeshBVH {
    if (!lp.bvh) {
      const r = lp.layer.mesh.getGeometryRangeAt(lp.instance)!
      lp.bvh = new MeshBVH(lp.layer.mesh.geometry, { range: { start: r.start, count: r.count }, indirect: true, maxLeafSize: 12 } as ConstructorParameters<typeof MeshBVH>[1])
    }
    return lp.bvh
  }

  /** Build picking trees in the background so the first hover is instant. */
  private pumpIdle() {
    if (this.idleTimer || this.disposed) return
    const later = (cb: (left: () => number) => void) => 'requestIdleCallback' in window
      ? requestIdleCallback(d => cb(() => d.timeRemaining()), { timeout: 400 })
      : (setTimeout(() => { const t = performance.now() + 6; cb(() => t - performance.now()) }, 30) as unknown as number)
    this.idleTimer = later(left => {
      this.idleTimer = 0
      do { const lp = this.idle.pop(); if (!lp || this.disposed) return; this.bvh(lp) } while (left() > 3)
      this.pumpIdle()
    })
  }

  /** Nearest part along a world-space ray, among parts accepted by `test`. */
  pick(ray: Ray, test: (p: LoadedPart) => boolean): Hit | undefined {
    const near: { lp: LoadedPart; t: number }[] = []
    for (const lp of this.loaded.values()) {
      if (!test(lp)) continue
      if (lp.box.containsPoint(ray.origin)) near.push({ lp, t: 0 })
      else if (ray.intersectBox(lp.box, V)) near.push({ lp, t: V.distanceTo(ray.origin) })
    }
    near.sort((a, b) => a.t - b.t)
    let best: Hit | undefined
    for (const { lp, t } of near) {
      if (best && t > best.distance) break
      R.copy(ray).applyMatrix4(lp.inverse)
      const h = this.bvh(lp).raycastFirst(R, lp.layer.id === 'skin' ? FrontSide : DoubleSide)
      if (!h) continue
      const point = h.point.clone().applyMatrix4(lp.matrix), distance = point.distanceTo(ray.origin)
      if (!best || distance < best.distance) best = { part: lp, distance, point }
    }
    return best
  }

  /** A few points spread over a part's surface, in world space. */
  samples(lp: LoadedPart, n = 10): Vector3[] {
    const r = lp.layer.mesh.getGeometryRangeAt(lp.instance)!, pos = lp.layer.mesh.geometry.getAttribute('position')
    return Array.from({ length: n }, (_, i) =>
      new Vector3().fromBufferAttribute(pos as BufferAttribute, r.vertexStart + Math.floor((i + .5) / n * r.vertexCount)).applyMatrix4(lp.matrix))
  }

  dispose() {
    this.disposed = true; this.idle = []
    for (const l of this.layers.values()) { l.mesh.removeFromParent(); l.mesh.dispose(); l.mesh.geometry.dispose(); l.material.dispose() }
  }
}
const V = new Vector3(), R = new Ray(), C = new Color()
