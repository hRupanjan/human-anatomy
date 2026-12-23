// Simplify + compress one body's layers into GLBs. Usage: node pipeline/pack.mjs male [layer]
// Input: raw/build/<sex>/<layer>.{json,v,f}  Output: public/data/<sex>/<layer>.glb + raw/build/<sex>/<layer>.stats.json
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const [sex, only] = process.argv.slice(2), dir = `raw/build/${sex}/`;
// absolute error in metres, triangle cap per part
const Q = { outline: [0.0006, 14000], skin: [0.00015, 60000], muscles: [0.0003, 10000], bones: [0.0002, 14000], joints: [0.0003, 3000], vessels: [0.0002, 6000], nerves: [0.0002, 10000], lymph: [0.0002, 4000], organs: [0.0002, 16000] };
// 2 * volume / area: radius of a tube, thickness of a sheet. Without it, hair-thin nerves and tracts collapse and lose their ends.
function thickness(P, I) {
  let A = 0, V = 0; const o = [P[I[0] * 3], P[I[0] * 3 + 1], P[I[0] * 3 + 2]];
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map(k => [0, 1, 2].map(j => P[I[i + k] * 3 + j] - o[j])), u = b.map((x, j) => x - a[j]), w = c.map((x, j) => x - a[j]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; A += Math.hypot(...n) / 2; V += (a[0] * n[0] + a[1] * n[1] + a[2] * n[2]) / 6;
  }
  return 2 * Math.abs(V) / (A || 1);
}
mkdirSync(`public/data/${sex}`, { recursive: true });
for (const layer of only ? [only] : readdirSync(dir).filter(f => /^[a-z]+\.v$/.test(f)).map(f => f.slice(0, -2))) {
  const parts = JSON.parse(readFileSync(dir + layer + '.json')), buf = n => { const b = readFileSync(dir + layer + n); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
  const fine = /^(d\d|w\d|cs|birth)/.test(sex) && /skin|organs/.test(layer), V = new Float32Array(buf('.v')), F = new Uint32Array(buf('.f'));
  const doc = new Document(), b = doc.createBuffer(), scene = doc.createScene(layer), stats = {}; let before = 0, after = 0; const dump = [];
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  for (const p of parts) {
    let pos = V.slice(p.v[0] * 3, (p.v[0] + p.v[1]) * 3), idx = F.slice(p.f[0] * 3, (p.f[0] + p.f[1]) * 3); before += idx.length / 3;
    const [err, cap] = Q[layer], flags = ['ErrorAbsolute', ...(idx.length > 3e5 ? ['Prune'] : [])];
    // finer tolerance for tiny structures, so ossicles and nuclei keep their shape
    const e = Math.max(Math.min(1e-5, p.size / 3000), Math.min(err, p.size / (fine ? 1500 : 150), thickness(pos, idx) / (sex === 'female' ? 12 : 6)));
    let [s] = MeshoptSimplifier.simplify(idx, pos, 3, 0, e, flags);
    if (s.length / 3 > cap) [s] = MeshoptSimplifier.simplify(idx, pos, 3, cap * 3, e * 4, flags);
    if (s.length < 12) s = idx;
    const [remap, n] = MeshoptSimplifier.compactMesh(s), P = new Float32Array(n * 3), N = new Float32Array(n * 3);
    for (let i = 0; i < remap.length; i++) if (remap[i] !== 0xffffffff) P.set(pos.subarray(i * 3, i * 3 + 3), remap[i] * 3);
    for (let i = 0; i < s.length; i += 3) {
      const [a, c, d] = [s[i] * 3, s[i + 1] * 3, s[i + 2] * 3], u = [0, 1, 2].map(k => P[c + k] - P[a + k]), w = [0, 1, 2].map(k => P[d + k] - P[a + k]);
      const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      for (const q of [a, c, d]) for (let k = 0; k < 3; k++) N[q + k] += x[k];
    }
    for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; for (let k = 0; k < 3; k++) N[i + k] /= l; if (l === 1 && !N[i] && !N[i + 1] && !N[i + 2]) N[i + 1] = 1; }
    dump.push([p.id, P, s]); after += s.length / 3; stats[p.id] = s.length / 3;
    const acc = (a, t) => doc.createAccessor().setArray(a).setType(t).setBuffer(b);
    const prim = doc.createPrimitive().setAttribute('POSITION', acc(P, 'VEC3')).setAttribute('NORMAL', acc(N, 'VEC3')).setIndices(acc(n < 65535 ? new Uint16Array(s) : new Uint32Array(s), 'SCALAR'));
    scene.addChild(doc.createNode(p.id).setMesh(doc.createMesh(p.id).addPrimitive(prim)));
  }
  if (process.env.DUMP) { // simplified geometry, reused as input for the female warp
    let nv = 0, nf = 0; const J = dump.map(([id, P, s]) => { const r = { id, v: [nv, P.length / 3], f: [nf, s.length / 3] }; nv += r.v[1]; nf += r.f[1]; return r; });
    writeFileSync(dir + layer + '.simp.json', JSON.stringify(J)); writeFileSync(dir + layer + '.sv', Buffer.concat(dump.map(d => Buffer.from(d[1].buffer)))); writeFileSync(dir + layer + '.sf', Buffer.concat(dump.map(d => Buffer.from(new Uint32Array(d[2]).buffer))));
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeNormal: 8 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
  const out = await io.writeBinary(doc); writeFileSync(`public/data/${sex}/${layer}.glb`, out);
  writeFileSync(dir + layer + '.stats.json', JSON.stringify({ bytes: out.length, tris: stats }));
  console.log(sex, layer, parts.length, 'parts', before, '->', after, 'tris', (out.length / 1e6).toFixed(2), 'MB');
}
