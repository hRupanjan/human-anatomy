import {
  BatchedMesh, Box3, BufferAttribute, BufferGeometry, Color, DoubleSide, FrontSide, InterleavedBufferAttribute, Matrix4, Mesh,
  MeshStandardMaterial, MeshPhysicalMaterial, TextureLoader, SRGBColorSpace, type Texture, Ray, Vector3, Vector4, type Object3D,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { MeshBVH } from 'three-mesh-bvh'
import { viewLayer, type Manifest, type Part, type ViewLayer } from './data'

const ROUGH: Record<ViewLayer, number> = { outline: .5, fascia: .6, skin: .62, fat: .5, muscles: .58, organs: .46, vessels: .5, nerves: .6, lymph: .55, joints: .5, bones: .68 }

export interface LoadedPart { part: Part; layer: Layer; instance: number; box: Box3; bvh?: MeshBVH; matrix: Matrix4; inverse: Matrix4 }

/** Points of a surface that changes shape: where they rest, and how far each goal is from there. */
interface Soft { at: Float32Array; facing: Int8Array; goals: { by: Float32Array; facing: Int8Array }[] }
/** How a stage becomes the next one: `parts` holds a 3 by 4 matrix, row by row, for each part. */
export interface Growth { to: string; parts: Record<string, number[]> }

export class Layer {
  readonly parts: LoadedPart[] = []
  soft?: Soft
  constructor(readonly id: ViewLayer, readonly mesh: BatchedMesh, readonly material: MeshStandardMaterial) {}
  /** Geometry sharing this layer's buffers but drawing one part only. */
  slice(instance: number): BufferGeometry {
    const g = new BufferGeometry(), src = this.mesh.geometry, r = this.mesh.getGeometryRangeAt(instance)!
    g.setAttribute('position', src.getAttribute('position')); g.setAttribute('normal', src.getAttribute('normal'))
    for (const key of ['uv', 'iris', 'rootCoverage']) if (src.hasAttribute(key)) g.setAttribute(key, src.getAttribute(key))
    g.setIndex(src.index); g.setDrawRange(r.start, r.count)
    return g
  }
}

export interface Hit { part: LoadedPart; distance: number; point: Vector3 }

/** Tissue material. Surfaces turning away from the viewer darken a little, which separates neighbouring muscles and vessels.
 * Skin hardly does, or the edges of its regions would show as seams. */
/** 1 while the body is cut open: the inner faces then show as flat cut surfaces. Shared by every tissue material. */
export const cutting = { value: 0 }
/** Shared so quality changes also affect already-created and selected parts. */
export const quality = { value: 1 }
export const showRoots = { value: 1 }
/** Limb segments for moving the body (see move.ts): each a capsule from joint to joint, and where it has moved to.
 * Every point of every layer follows the segments it lies nearest, blended, so skin, muscle, vessel and nerve bend together. */
export const SEGMENTS = 14
export const moving = {
  on: { value: 0 }, zone: { value: new Vector4() }, count: { value: 0 }, list: { value: new Int32Array(SEGMENTS) }, seg: { value: Array.from({ length: SEGMENTS }, () => new Matrix4()) },
  capA: { value: Array.from({ length: SEGMENTS }, () => new Vector4()) }, capB: { value: Array.from({ length: SEGMENTS }, () => new Vector3()) },
}
const BEND = `vec4 mvPosition = vec4(transformed, 1.);
#ifdef USE_BATCHING
mvPosition = batchingMatrix * mvPosition;
#endif
if (uMove > .5 && distance(mvPosition.xyz, uZone.xyz) < uZone.w) {
  // Only the segments that reach the zone take part.
  float d[${SEGMENTS}]; float near = 1e3;
  for (int k = 0; k < uCount; k++) {
    int i = uList[k]; vec3 a = uCapA[i].xyz, ab = uCapB[i] - a; float t = clamp(dot(mvPosition.xyz - a, ab) / dot(ab, ab), 0., 1.);
    d[k] = length(mvPosition.xyz - a - ab * t) - uCapA[i].w; near = min(near, d[k]);
  }
  vec3 p = vec3(0.); mat3 r = mat3(0.); float sum = 0.;
  for (int k = 0; k < uCount; k++) { float w = exp((near - d[k]) / .015); if (w < .01) continue; int i = uList[k]; sum += w; p += w * (uSeg[i] * mvPosition).xyz; r += w * mat3(uSeg[i]); }
  mvPosition.xyz = p / sum;
#ifndef FLAT_SHADED
  vNormal = normalize(mat3(viewMatrix) * (r / sum * (transpose(mat3(viewMatrix)) * vNormal)));
#endif
}
vTissuePosition = mvPosition.xyz;
mvPosition = modelViewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;`
// The opaque skin batch also handles Simple quality and depth transitions.
// In High quality the stage draws the five card regions separately over it.
const HEAD = `#ifdef USE_MAP
if (vMapUv.x > .001) {
  vec4 albedo = texture2D(map, vMapUv);
  if (vMapUv.x > .5) {
    bool hair = vMapUv.y < .5;
    bool brow = !hair && vMapUv.x < .75;
    #ifndef BLEND_CARDS
      if (albedo.a < (hair ? .42 : .35)) discard;
    #else
      if (uQuality < .5) {
        if (albedo.a < (hair ? .42 : .35)) discard;
      } else {
        float coverage = hair ? mix(.12, 1., smoothstep(.02, .86, vRoots)) : (brow ? .86 : .52);
        diffuseColor.a *= albedo.a * coverage;
        if (diffuseColor.a < .01) discard;
      }
    #endif
    if (uQuality > .5) {
      // The atlas is in linear RGB. Preserve the tint applied by selection.
      if (hair || brow) diffuseColor.rgb *= uHair / uCardBase;
      if (hair) {
        // Compress the highlights without flattening the light strands.
        vec3 strand = albedo.rgb / uHairMap;
        diffuseColor.rgb *= .32 + 2.31 * strand / (strand + 2.4);
      }
      else if (!brow) diffuseColor.rgb *= .48;
    }
  } else if (vMapUv.y > .992) {
    diffuseColor.rgb *= vec3(.16, .05, .05);
  } else if (uQuality > .5) {
    float blend = smoothstep(.009, .048, vTissuePosition.y - uJoin);
    vec3 ratio = albedo.rgb / uCheek;
    diffuseColor.rgb *= mix(vec3(1.), clamp(ratio, vec3(.05), vec3(1.45)), blend * albedo.a * .86);
    diffuseColor.rgb *= mix(vec3(1.), uHair / uSkinBase, vRoots * uShowRoots);
  }
}
#endif`
export function tissue(id: ViewLayer, atlas?: Texture | null): MeshStandardMaterial {
  const m = new MeshPhysicalMaterial({ roughness: ROUGH[id], metalness: 0, side: DoubleSide, sheen: id === 'skin' && quality.value ? .2 : 0, sheenColor: '#d9876a', sheenRoughness: .8, clearcoat: id === 'organs' && quality.value ? .28 : 0, clearcoatRoughness: .25 })
  if (atlas) m.map = atlas
  m.userData['tissue'] = id
  m.customProgramCacheKey = () => `tissue-${id}`
  m.forceSinglePass = true
  m.onBeforeCompile = s => {
    s.uniforms['uQuality'] = quality;
s.uniforms['uMove'] = moving.on; s.uniforms['uZone'] = moving.zone; s.uniforms['uCount'] = moving.count; s.uniforms['uList'] = moving.list; s.uniforms['uSeg'] = moving.seg; s.uniforms['uCapA'] = moving.capA; s.uniforms['uCapB'] = moving.capB
    s.vertexShader = `varying vec3 vTissuePosition; uniform float uMove; uniform vec4 uZone; uniform int uCount; uniform int uList[${SEGMENTS}]; uniform mat4 uSeg[${SEGMENTS}]; uniform vec4 uCapA[${SEGMENTS}]; uniform vec3 uCapB[${SEGMENTS}];\n` + s.vertexShader.replace('#include <project_vertex>', BEND)
    s.uniforms['uCut'] = cutting; s.fragmentShader = 'uniform float uCut; uniform float uQuality; varying vec3 vTissuePosition;\n' + s.fragmentShader
if (atlas) {
      const male = atlas.name === 'male'
      s.uniforms['uJoin'] = { value: male ? 1.47735 : .63035 }
      // Reference albedos sampled over both cheeks and forehead, away from features.
      s.uniforms['uCheek'] = { value: new Color(male ? '#edb795' : '#e5bfa5') }
      s.uniforms['uHairMap'] = { value: new Color(male ? '#222323' : '#553827') }
      s.uniforms['uHair'] = { value: new Color(male ? '#382b25' : '#604131') }
      s.uniforms['uCardBase'] = { value: new Color('#3a2a20') }
      s.uniforms['uSkinBase'] = { value: new Color('#d9a384') }
      s.uniforms['uShowRoots'] = showRoots
      s.vertexShader = 'attribute float rootCoverage; varying float vRoots;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoots = rootCoverage;')
      s.fragmentShader = 'uniform float uJoin, uShowRoots; uniform vec3 uCheek, uHairMap, uHair, uCardBase, uSkinBase; varying float vRoots;\n' + s.fragmentShader.replace('#include <map_fragment>', HEAD)
    }
    if (id === 'nerves') {
      s.vertexShader = 'attribute vec2 iris; varying vec2 vIris;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvIris = iris;')
      s.fragmentShader = 'varying vec2 vIris;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
if (uQuality > .5 && dot(vIris, vIris) > .001) {
  float r = length(vIris);
  float a = atan(vIris.y, vIris.x);
  float fibres = .12*sin(95.*a + 3.*sin(11.*a+r)) + .08*sin(167.*a+13.*r);
  diffuseColor.rgb *= (.44 + fibres) * (1. - .45*smoothstep(.0, .9, vIris.y)) * (1. - .75*smoothstep(.79, .98, r));
  diffuseColor.rgb += vec3(.075, .032, .005)*(1.-smoothstep(.28, .66, r));
}`)
    }
    if (['skin', 'muscles', 'bones'].includes(id)) {
  // Stable model-space detail, no UVs or extra texture fetches. Derivatives give a subtle bump.
  const pattern = id === 'muscles' ? 'sin(p.y * 630. + sin(p.x * 45.) * 2.) * sin(p.z * 55.)' : id === 'bones' ? 'sin(p.x * 420.) * sin(p.y * 390.) * sin(p.z * 410.)' : 'sin(p.x * 320.) * sin(p.y * 340.) * sin(p.z * 310.)'
  s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
if (uQuality > .5) { vec3 p = vTissuePosition; float grain = ${pattern};
  normal = normalize(normal + vec3(dFdx(grain), dFdy(grain), 0.) * ${id === 'muscles' ? '.055' : '.025'});
}`)
  if (id === 'skin') s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
if (uQuality > .5) { vec3 p = vTissuePosition; float m = sin(p.x * 24.) * sin(p.y * 29.) * sin(p.z * 21.); diffuseColor.rgb *= 1. + .035 * m; }`)
}

    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', id === 'outline'
      // Like blown glass: clear where it faces the viewer, visible at its edge.
      ? 'diffuseColor.a *= mix(1., .12, smoothstep(0., .75, abs(dot(normal, normalize(vViewPosition)))));\n#include <opaque_fragment>'
      : `if (uQuality > .5) { float cavity = mix(.84, 1., smoothstep(-.8, .65, normal.y)); outgoingLight *= cavity; ${id === 'skin' ? 'outgoingLight += diffuseColor.rgb * .035 * (1. - abs(dot(normal, normalize(vViewPosition))));' : ''} }
outgoingLight *= mix(${id === 'skin' ? '.86' : '.5'}, 1., smoothstep(0., .8, abs(dot(normal, normalize(vViewPosition)))));\nif (uCut > .5 && !gl_FrontFacing) outgoingLight = diffuseColor.rgb * .6;\n#include <opaque_fragment>`)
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

/** The same, but as metres in the world, ready to be moved about. */
function plain3(a: BufferAttribute | InterleavedBufferAttribute, matrix?: Matrix4): Float32Array {
  const out = new Float32Array(a.count * 3)
  for (let i = 0; i < a.count; i++) { V.fromBufferAttribute(a, i); if (matrix) V.applyMatrix4(matrix); V.toArray(out, i * 3) }
  return out
}
function bytes4(a: BufferAttribute | InterleavedBufferAttribute): Int8Array {
  const out = new Int8Array(a.count * 4)
  for (let i = 0; i < a.count; i++) { V.fromBufferAttribute(a, i).normalize().multiplyScalar(127); out[i * 4] = V.x; out[i * 4 + 1] = V.y; out[i * 4 + 2] = V.z }
  return out
}

export class Body {
  readonly layers = new Map<ViewLayer, Layer>()
  readonly loaded = new Map<string, LoadedPart>()
  readonly byId = new Map<string, Part>()
  readonly bounds = new Box3()
  /** Size of this body against a grown one. Every camera distance scales with it, so a 3 mm embryo handles like an adult. */
  readonly unit: number
  growth?: { to: string; maps: Map<string, Matrix4>; from: Box3; until: Box3 }
  private rest = new Map<LoadedPart, { matrix: Matrix4; box: Box3 }>()
  private idle: LoadedPart[] = []
  private idleTimer = 0
  disposed = false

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
    const sex = this.manifest.sex
    let atlas: Texture | undefined
    if ((sex === 'male' || sex === 'female') && sets.get('skin')?.[0]?.mesh.geometry.hasAttribute('uv')) {
      atlas = await new TextureLoader().loadAsync(`data/${sex}/head.webp`)
      atlas.flipY = false
      atlas.name = sex
      atlas.colorSpace = SRGBColorSpace
      atlas.anisotropy = 4
      if (this.disposed) { atlas.dispose(); return [] }
    }
    const made = [...sets].map(([id, nodes]) => this.build(id, nodes, id === 'skin' ? atlas : undefined))
    this.pumpIdle()
    return made
  }

  private build(id: ViewLayer, nodes: Source[], atlas?: Texture): Layer {
    let verts = 0, idx = 0
    for (const { mesh } of nodes) { verts += mesh.geometry.getAttribute('position').count; idx += mesh.geometry.index!.count }
    const material = tissue(id, atlas)
    const mesh = new BatchedMesh(nodes.length, verts, idx, material)
    mesh.name = id; mesh.frustumCulled = false; mesh.matrixAutoUpdate = false
    const layer = new Layer(id, mesh, material), color = new Color()
    const goals = ['1', '2'].filter(k => nodes[0]!.mesh.geometry.hasAttribute(`_p${k}`))
    if (goals.length) layer.soft = { at: new Float32Array(verts * 3), facing: new Int8Array(verts * 4), goals: goals.map(() => ({ by: new Float32Array(verts * 3), facing: new Int8Array(verts * 4) })) }
    let start = 0
    for (const { part, mesh: m } of nodes) {
      const g = new BufferGeometry(), src = m.geometry
      if (layer.soft) {
        const at = plain3(src.getAttribute('position'), m.matrixWorld), facing = bytes4(src.getAttribute('normal'))
        layer.soft.at.set(at, start * 3); layer.soft.facing.set(facing, start * 4)
        goals.forEach((k, i) => { const to = layer.soft!.goals[i]!; to.by.set(plain3(src.getAttribute(`_p${k}`)), start * 3); to.facing.set(bytes4(src.getAttribute(`_n${k}`)), start * 4) })
        start += at.length / 3; m.matrixWorld.identity()
        g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('normal', new BufferAttribute(facing, 4, true))
      } else {
      g.setAttribute('position', pad4(m.geometry.getAttribute('position'))); g.setAttribute('normal', pad4(m.geometry.getAttribute('normal')))
      }
      if (atlas) {
        const uv = src.getAttribute('uv'), coords = new Float32Array(uv.count * 2)
        for (let i = 0; i < uv.count; i++) { coords[2*i] = uv.getX(i); coords[2*i+1] = uv.getY(i) }
        g.setAttribute('uv', new BufferAttribute(coords, 2))
        const roots = src.getAttribute('_root'), coverage = new Uint8Array(uv.count)
        for (let i = 0; i < uv.count; i++) coverage[i] = Math.round(255 * roots.getX(i))
        g.setAttribute('rootCoverage', new BufferAttribute(coverage, 1, true))
      }
      if (id === 'nerves') {
        const pos = src.getAttribute('position'), iris = new Float32Array(pos.count * 2)
        if (part.slug === 'iris') {
          const [x, y, , X, Y] = part.box
          for (let i = 0; i < pos.count; i++) {
            V.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld)
            iris[i * 2] = (2 * V.x - X - x) / (X - x)
            iris[i * 2 + 1] = (2 * V.y - Y - y) / (Y - y)
          }
        }
        g.setAttribute('iris', new BufferAttribute(iris, 2))
      }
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
    if (layer.soft) { weld(layer.soft); (mesh.geometry.getAttribute('normal').array as Int8Array).set(layer.soft.facing) }
    this.layers.set(id, layer)
    if (id !== 'outline') this.idle.push(...layer.parts)
    return layer
  }

  /** Bend the changing surfaces towards their goals, 0 to 1 each. Call `settle` once the shape stays. */
  shape(ids: ViewLayer[], weights: number[]) {
    for (const id of ids) {
      const layer = this.layers.get(id), s = layer?.soft; if (!layer || !s) continue
      const pos = layer.mesh.geometry.getAttribute('position') as BufferAttribute, nor = layer.mesh.geometry.getAttribute('normal') as BufferAttribute
      const p = pos.array as Float32Array, n = nor.array as Int8Array
      p.set(s.at); n.set(s.facing)
      s.goals.forEach((g, i) => {
        const w = weights[i] ?? 0; if (!w) return
        for (let j = 0; j < p.length; j++) p[j]! += w * g.by[j]!
        for (let j = 0; j < n.length; j++) n[j] = n[j]! + w * (g.facing[j]! - s.facing[j]!)
      })
      pos.needsUpdate = nor.needsUpdate = true
    }
  }
  /** Renew what picking needs after a change of shape. */
  settle() {
    for (const layer of this.layers.values()) {
      if (!layer.soft || layer.id === 'outline') continue
      const pos = layer.mesh.geometry.getAttribute('position') as BufferAttribute
      for (const lp of layer.parts) {
        const r = layer.mesh.getGeometryRangeAt(lp.instance)!
        lp.box.makeEmpty(); for (let i = r.vertexStart; i < r.vertexStart + r.vertexCount; i++) lp.box.expandByPoint(V.fromBufferAttribute(pos, i))
        lp.box.expandByScalar(.0004 * this.unit); lp.bvh = undefined
      }
      this.idle.push(...layer.parts)
    }
    this.pumpIdle()
  }
  setGrowth(g: Growth, until: Box3) {
    this.growth = { to: g.to, from: this.bounds.clone(), until, maps: new Map(Object.entries(g.parts).map(([id, m]) => [id, new Matrix4().fromArray([...m, 0, 0, 0, 1]).transpose()])) }
  }
  /** Part of the way, 0 to 1, to the next stage of life. */
  grow(k: number) {
    const g = this.growth; if (!g) return
    const at = new Map<string, Matrix4>(), rest = new Matrix4().elements
    for (const [id, m] of g.maps) { const x = new Matrix4(); for (let i = 0; i < 16; i++) x.elements[i] = rest[i]! + (m.elements[i]! - rest[i]!) * k; at.set(id, x) }
    this.pose(at, lp => lp.part.id)
    this.shape(['outline', 'skin'], [k])
    this.bounds.min.lerpVectors(g.from.min, g.until.min, k); this.bounds.max.lerpVectors(g.from.max, g.until.max, k)
  }

  /** Move named parts, each by a world-space matrix from its resting place. */
  pose(poses: ReadonlyMap<string, Matrix4>, name: (lp: LoadedPart) => string | undefined = lp => lp.part.tag) {
    for (const lp of this.loaded.values()) {
      const key = name(lp); if (!key) continue
      let r = this.rest.get(lp)
      if (!r) this.rest.set(lp, r = { matrix: lp.matrix.clone(), box: lp.box.clone() })
      const m = poses.get(key)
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
    for (const l of this.layers.values()) { l.mesh.removeFromParent(); l.mesh.dispose(); l.mesh.geometry.dispose(); l.material.map?.dispose(); l.material.dispose() }
  }
}
const V = new Vector3(), R = new Ray(), C = new Color()

/** The skin comes in named regions that meet along shared edges; give each shared point one normal so the borders do not show as seams. */
function weld(s: Soft) {
  const groups = new Map<string, number[]>(), at = s.at
  for (let i = 0; i < at.length / 3; i++) {
    const k = `${Math.round(at[i * 3]! * 1e5)},${Math.round(at[i * 3 + 1]! * 1e5)},${Math.round(at[i * 3 + 2]! * 1e5)}`
    const g = groups.get(k); if (g) g.push(i); else groups.set(k, [i])
  }
  for (const f of [s.facing, ...s.goals.map(g => g.facing)]) for (const g of groups.values()) {
    if (g.length < 2) continue
    let x = 0, y = 0, z = 0
    for (const i of g) { x += f[i * 4]!; y += f[i * 4 + 1]!; z += f[i * 4 + 2]! }
    const l = Math.hypot(x, y, z) || 1
    for (const i of g) { f[i * 4] = Math.round(x / l * 127); f[i * 4 + 1] = Math.round(y / l * 127); f[i * 4 + 2] = Math.round(z / l * 127) }
  }
}
