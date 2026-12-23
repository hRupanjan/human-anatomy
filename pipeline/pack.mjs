// Simplify + compress one body's layers into GLBs. Usage: node pipeline/pack.mjs male [layer]
// Input: raw/build/<sex>/<layer>.{json,v,f}  Output: public/data/<sex>/<layer>.glb + raw/build/<sex>/<layer>.stats.json
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const [sex, only] = process.argv.slice(2), dir = `raw/build/${sex}/`;
// absolute error in metres, triangle cap per part
const Q = { outline: [0.0006, 14000], skin: [0.00015, 60000], fat: [0.0005, 40000], muscles: [0.0003, 10000], bones: [0.0002, 14000], joints: [0.0003, 3000], vessels: [0.0002, 6000], nerves: [0.0002, 10000], lymph: [0.0002, 4000], organs: [0.0002, 16000] };
// 2 * volume / area: radius of a tube, thickness of a sheet. Without it, hair-thin nerves and tracts collapse and lose their ends.
function thickness(P, I) {
  let A = 0, V = 0; const o = [P[I[0] * 3], P[I[0] * 3 + 1], P[I[0] * 3 + 2]];
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => [0, 1, 2].map(j => P[I[i + k] * 3 + j] - o[j])), u = b.map((x, j) => x - a[j]), w = c.map((x, j) => x - a[j]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; A += Math.hypot(...n) / 2; V += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6;
  }
  return 2 * Math.abs(V) / (A || 1);
}
function normals(P, s) {
  const N = new Float32Array(P.length);
  for (let i = 0; i < s.length; i += 3) {
    const [a, c, d] = [s[i] * 3, s[i + 1] * 3, s[i + 2] * 3], u = [0, 1, 2].map(k => P[c + k] - P[a + k]), w = [0, 1, 2].map(k => P[d + k] - P[a + k]);
    const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    for (const q of [a, c, d]) for (let k = 0; k < 3; k++) N[q + k] += x[k];
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; for (let k = 0; k < 3; k++) N[i + k] /= l; if (l === 1 && !N[i] && !N[i + 1] && !N[i + 2]) N[i + 1] = 1; }
  return N;
}
mkdirSync(`public/data/${sex}`, { recursive: true });
for (const layer of only ? [only] : readdirSync(dir).filter(f => /^[a-z]+\.v$/.test(f)).map(f => f.slice(0, -2))) {
  const parts = JSON.parse(readFileSync(dir + layer + '.json')), buf = n => { const b = readFileSync(dir + layer + n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const fine = /^(d\d|w\d|cs|birth)/.test(sex) && /skin|organs/.test(layer), V = new Float32Array(buf('.v')), F = new Uint32Array(buf('.f'));
  // where every point goes as the body changes (age, body fat): same order as the points, in metres
  // During the first pass the female warp needs the original male regions.
  const baseSkin = layer === 'skin' && process.env.BASE_SKIN;
  const uv = !baseSkin && layer === 'skin' && existsSync(dir + 'skin.uv') ? new Float32Array(buf('.uv')) : null;
  if (uv && uv.length * 3 !== V.length * 2) throw new Error('Stale skin UVs');
  const roots = uv && new Uint8Array(buf('.roots'));
  if (roots && roots.length * 3 !== V.length) throw new Error('Stale scalp coverage');
  const goals = baseSkin ? [] : ['.t', '.t2'].filter(x => existsSync(dir + layer + x)).map(x => new Float32Array(buf(x)));
  if (goals.some(g => g.length !== V.length)) throw new Error(`${sex} ${layer}: targets are older than the mesh; run fat.py or morph.py again`);
  const doc = new Document(), b = doc.createBuffer(), scene = doc.createScene(layer), stats = {}; let before = 0, after = 0; const dump = [];
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  for (const p of parts) {
    let pos = V.slice(p.v[0] * 3, (p.v[0] + p.v[1]) * 3), idx = F.slice(p.f[0] * 3, (p.f[0] + p.f[1]) * 3); before += idx.length / 3;
    const [err, cap] = Q[layer], flags = ['ErrorAbsolute', ...(idx.length > 3e5 ? ['Prune'] : [])];
    // finer tolerance for tiny structures, so ossicles and nuclei keep their shape
    const e = Math.max(Math.min(1e-5, p.size / 3000), Math.min(err, p.size / (fine ? 1500 : 150), thickness(pos, idx) / (sex === 'female' ? 12 : 6)));
    // Keep the fitted lids, alpha cards and shared neck boundary intact.
    const head = uv && pos.some((x, i) => i % 3 === 1 && x >= (sex === 'male' ? 1.4663 : .6153));
    let [s] = head ? [idx] : MeshoptSimplifier.simplify(idx, pos, 3, 0, e, flags);
    if (s.length / 3 > cap) [s] = MeshoptSimplifier.simplify(idx, pos, 3, cap * 3, e * 4, flags);
    if (s.length < 12) s = idx;
    // A thin terminal branch can disappear even at low simplification
    // error. Keep the original triangles if a cranial nerve loses an end.
    if (sex === 'female' && layer === 'nerves' && s.length < idx.length &&
        pos.some((x, i) => i % 3 === 1 && x > .590)) {
      const bounds = indices => {
        const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
        for (const i of indices) for (let k = 0; k < 3; k++) {
          const x = pos[3 * i + k];
          box[k] = Math.min(box[k], x);
          box[k + 3] = Math.max(box[k + 3], x);
        }
        return box;
      };
      const simplified = bounds(s);
      if (bounds(idx).some((x, i) => Math.abs(x - simplified[i]) > .001)) s = idx;
    }
    const [remap, n] = MeshoptSimplifier.compactMesh(s), P = new Float32Array(n * 3);
    for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) P.set(pos.subarray(i * 3, i * 3 + 3), remap[i] * 3);
    const tex = uv && new Float32Array(n * 2);
    const coverage = roots && new Uint8Array(n);
    if (tex) for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) {
      const j = (p.v[0] + i) * 2;
      tex.set(uv.subarray(j, j + 2), remap[i] * 2);
      coverage[remap[i]] = roots[p.v[0] + i];
    }
    const G = goals.map(g => {
      const from = g.subarray(p.v[0] * 3), R = new Float32Array(n * 3);
      for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) R.set(from.subarray(i * 3, i * 3 + 3), remap[i] * 3);
      return [p.id, R, s, normals(R, s)];
    });
    dump.push([p.id, P, s, normals(P, s), G, tex, coverage]); after += s.length / 3; stats[p.id] = s.length / 3;
  }
  if (sex === 'male' && layer === 'skin') { // its regions are bevelled slabs: blend normals across the borders so that they do not show as grooves
    for (const set of [dump, ...goals.map((_, g) => dump.map(d => d[4][g]))]) {
    const cell = .008, grid = new Map(), key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`, all = set.filter(d => !/hair|eye|brow|lash|nail|nipple|areola/.test(d[0]));
    all.forEach(([, P, s, N], o) => { const A = new Float32Array(P.length / 3); for (let i = 0; i < s.length; i += 3) { const [a, b, c] = [s[i] * 3, s[i + 1] * 3, s[i + 2] * 3], u = [0, 1, 2].map(k => P[b + k] - P[a + k]), w = [0, 1, 2].map(k => P[c + k] - P[a + k]), t = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]); for (const q of [a, b, c]) A[q / 3] += t; }
      for (let i = 0; i < P.length; i += 3) { const k = key(P[i], P[i + 1], P[i + 2]); (grid.get(k) ?? grid.set(k, []).get(k)).push([o, P[i], P[i + 1], P[i + 2], N[i], N[i + 1], N[i + 2], A[i / 3]]); } });
    const next = all.map(([, P, , N], o) => { const M = N.slice(); for (let i = 0; i < P.length; i += 3) { if (uv && P[i + 1] > 1.48) continue; const r = P[i + 1] > 1.5 ? .005 : .008, n = [0, 0, 0]; let near = false;
      for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const q of grid.get(key(P[i] + x * cell, P[i + 1] + y * cell, P[i + 2] + z * cell)) ?? []) { const d = Math.hypot(q[1] - P[i], q[2] - P[i + 1], q[3] - P[i + 2]); if (d > r || q[4] * N[i] + q[5] * N[i + 1] + q[6] * N[i + 2] < -.3) continue; if (q[0] !== o && d < r * .75) near = true; const w = q[7] * (1 - d / r); for (let k = 0; k < 3; k++) n[k] += w * q[4 + k]; }
      const l = Math.hypot(...n); if (near && l > 0) for (let k = 0; k < 3; k++) M[i + k] = n[k] / l; } return M; });
    all.forEach((d, o) => d[3].set(next[o]));
    }
  }
  for (const [id, P, s, N, G, tex, coverage] of dump) {
    const acc = (a, t) => doc.createAccessor().setArray(a).setType(t).setBuffer(b), n = P.length / 3;
    const prim = doc.createPrimitive().setAttribute('POSITION', acc(P, 'VEC3')).setAttribute('NORMAL', acc(N, 'VEC3')).setIndices(acc(n < 65535 ? new Uint16Array(s) : new Uint32Array(s), 'SCALAR'));
    if (tex) prim.setAttribute('TEXCOORD_0', acc(tex, 'VEC2'));
    if (coverage) prim.setAttribute('_ROOT', acc(coverage, 'SCALAR').setNormalized(true));
    G.forEach(([, R, , M], g) => prim.setAttribute(`_P${g + 1}`, acc(R.map((x, i) => x - P[i]), 'VEC3')).setAttribute(`_N${g + 1}`, acc(M, 'VEC3')));
    scene.addChild(doc.createNode(id).setMesh(doc.createMesh(id).addPrimitive(prim)));
  }
  if (process.env.DUMP) { // simplified geometry, reused as input for the female warp
    let nv = 0, nf = 0; const J = dump.map(([id, P, s]) => { const r = { id, v: [nv, P.length / 3], f: [nf, s.length / 3] }; nv += r.v[1]; nf += r.f[1]; return r; });
    writeFileSync(dir + layer + '.simp.json', JSON.stringify(J)); writeFileSync(dir + layer + '.sv', Buffer.concat(dump.map(d => Buffer.from(d[1].buffer)))); writeFileSync(dir + layer + '.sf', Buffer.concat(dump.map(d => Buffer.from(new Uint32Array(d[2]).buffer))));
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: uv ? 16 : 14, quantizationVolume: uv ? 'scene' : 'mesh', quantizeTexcoord: 14, quantizeNormal: 8, quantizeGeneric: 14 }));
  if (uv && goals.length) {
    // The scene grid may collapse adjacent points at the neck cut. Give
    // coincident points the same deltas so the fat morph cannot open a seam.
    const shared = new Map();
    for (const node of doc.getRoot().listNodes()) {
      if (/^(hairs-of-head|eyebrow|eyelashes)/.test(node.getName())) continue;
      const prim = node.getMesh().listPrimitives()[0], pos = prim.getAttribute('POSITION');
      const offsets = goals.map((_, i) => prim.getAttribute(`_P${i + 1}`));
      const matrix = node.getWorldMatrix(), point = [];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, point);
        if (matrix[5] * point[1] + matrix[13] < (sex === 'male' ? 1.477 : .630)) continue;
        const key = point.join(','), prev = shared.get(key);
        if (prev) offsets.forEach((attr, k) => attr.setElement(i, prev[k]));
        else shared.set(key, offsets.map(attr => attr.getElement(i, [])));
      }
    }
  }
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const out = await io.writeBinary(doc); writeFileSync(`public/data/${sex}/${layer}.glb`, out);
  writeFileSync(dir + layer + '.stats.json', JSON.stringify({ bytes: out.length, tris: stats }));
  console.log(sex, layer, parts.length, 'parts', before, '->', after, 'tris', (out.length / 1e6).toFixed(2), 'MB');
}
