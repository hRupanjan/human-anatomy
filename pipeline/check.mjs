// Checks the shipped data in public/data: ids match between manifest and GLB, sides are right, boxes agree, nothing sits outside the skin. node pipeline/check.mjs
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { NodeIO, getBounds } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression, KHRMeshQuantization]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
let fail = 0; const bad = (...a) => { fail++; if (fail < 40) console.log('FAIL', ...a); };
const stages = readdirSync('public/data').filter(d => !['male', 'female', 'content'].includes(d) && existsSync(`public/data/${d}/manifest.json`));
const text = process.argv[2] === 'all' ? Object.assign({}, ...readdirSync('public/data/content').map(f => JSON.parse(readFileSync(`public/data/content/${f}`)))) : null;
for (const s of stages) { // life stages: every mesh listed, boxes agree, all inside the outline, all described
  const m = JSON.parse(readFileSync(`public/data/${s}/manifest.json`)), by = new Map(m.parts.map(p => [p.id, p])), seen = new Set(), out = m.parts.find(p => p.layer === 'outline'); if (by.size !== m.parts.length) bad(s, 'duplicate ids');
  for (const l of m.layers) for (const n of (await io.read(`public/data/${s}/${l.file}`)).getRoot().listNodes()) {
    const p = by.get(n.getName()); if (!p) { bad(s, 'not in manifest', n.getName()); continue; } seen.add(p.id); const b = getBounds(n), a = [...b.min, ...b.max], d = Math.hypot(...[0, 1, 2].map(k => p.box[k + 3] - p.box[k]));
    if (a.some((x, i) => !(Math.abs(x - p.box[i]) < 1.5e-4 + .08 * d))) bad(s, p.id, 'box differs');
  }
  for (const p of m.parts) { if (!seen.has(p.id)) bad(s, 'no mesh', p.id); if (text && p.layer !== 'outline' && !text[p.slug]) bad(s, 'no description', p.slug); if (/y-[mf]$/.test(s) && p.layer === 'skin') bad(s, 'children have no skin layer');
    if (out && p.box.some((v, i) => i < 3 ? v < out.box[i] - .004 : v > out.box[i] + .004)) bad(s, p.id, 'outside the outline'); }
  console.log(s, seen.size, 'parts checked');
}
const life = existsSync('public/data/life.json') ? JSON.parse(readFileSync('public/data/life.json')).stages : [];
for (const s of life) for (const d of typeof s.data === 'string' ? [s.data] : Object.values(s.data)) if (!existsSync(`public/data/${d}/manifest.json`)) bad(s.id, 'folder missing', d);
for (const sex of ['male', 'female']) {
  const atlas = `public/data/${sex}/head.webp`;
  if (!existsSync(atlas) || readFileSync(atlas).toString('ascii', 8, 12) !== 'WEBP') bad(sex, 'missing or invalid head atlas');
  const m = JSON.parse(readFileSync(`public/data/${sex}/manifest.json`)), mid = sex === 'male' ? 0 : -0.006, seen = new Set(), skin = [9, 9, 9, -9, -9, -9];
  const by = new Map(m.parts.map(p => [p.id, p])); if (by.size !== m.parts.length) bad(sex, 'duplicate ids');
  for (const p of m.parts) if (p.layer === 'skin' && !/hair/.test(p.slug)) for (let i = 0; i < 3; i++) { skin[i] = Math.min(skin[i], p.box[i]); skin[i + 3] = Math.max(skin[i + 3], p.box[i + 3]); }
  for (const l of m.layers) for (const n of (await io.read(`public/data/${sex}/${l.file}`)).getRoot().listNodes()) {
    const p = by.get(n.getName()); if (!p) { bad(sex, l.id, 'not in manifest', n.getName()); continue; } if (p.layer !== l.id) bad(p.id, 'wrong layer'); seen.add(p.id);
    if (l.id === 'skin') {
      const prim = n.getMesh().listPrimitives()[0], uv = prim.getAttribute('TEXCOORD_0');
      if (!uv || uv.getCount() !== prim.getAttribute('POSITION').getCount()) bad(sex, p.id, 'missing skin UVs');
      else if (['hairs-of-head', 'eyebrow', 'eyelashes', 'frontal-region', 'oral-region'].includes(p.slug) &&
               !uv.getArray().some(x => x !== 0)) bad(sex, p.id, 'empty head UVs');
    }
    const b = getBounds(n), a = [...b.min, ...b.max]; const tol = Math.max(0.0065, 0.055 * Math.hypot(...[0, 1, 2].map(k => p.box[k + 3] - p.box[k]))); if (a.some((x, i) => !(Math.abs(x - p.box[i]) < tol))) bad(sex, p.id, 'box differs', a.map((x, i) => +(x - p.box[i]).toFixed(4)).join());
  }
  for (const p of m.parts) {
    if (!seen.has(p.id)) bad(sex, 'no mesh', p.id);
    const x = (p.box[0] + p.box[3]) / 2 - mid; if (p.side && p.slug !== 'vagus-nerve-x' /* its abdominal end really crosses */ && (p.side === 'l' ? x : -x) < -0.004) bad(sex, p.id, 'on the wrong side', x.toFixed(3));
    const named = /^(Left|Right) /.exec(p.name); if (named && !p.side && Math.abs(x) > 0.02 && (named[1] === 'Left') !== x > 0) console.log('note', sex, p.name, 'centre x', x.toFixed(3));
    if (!/hair|eyelash/.test(p.slug) && p.box.some((v, i) => i < 3 ? v < skin[i] - 0.004 : v > skin[i] + 0.004)) bad(sex, p.id, 'outside skin bounds');
    if (existsSync('public/data/content') && process.argv[2] === 'all') { by.c ??= {}; by.c[p.layer] ??= JSON.parse(readFileSync(`public/data/content/${p.layer}.json`)); if (!by.c[p.layer][p.slug]) bad(sex, 'no description', p.slug); }
  }
  console.log(sex, seen.size, 'parts checked');
}
// Flow paths and common problems point at parts that exist.
for (const sex of ['male', 'female']) {
  const f = `public/data/${sex}/flow.json`; if (!existsSync(f)) continue
  const ids = new Set(JSON.parse(readFileSync(`public/data/${sex}/manifest.json`)).parts.map(p => p.id)), paths = JSON.parse(readFileSync(f)).paths
  for (const k of ['a', 'v', 'l', 'f', 'g', 'r', 'u']) if (!paths.some(p => p.k === k)) bad(sex, 'no flow of kind', k)
  for (const p of paths) if ((p.id && !ids.has(p.id)) || p.p.length < 6 || p.p.length % 3 || ('gru'.includes(p.k) && !(p.s > 0))) bad(sex, 'flow path', p.id ?? p.k)
  // Every nerve point leads to the spinal cord: only cord points end the chain.
  const nf = `public/data/${sex}/nerves.json`; if (!existsSync(nf)) { bad(sex, 'no nerves.json'); continue }
  const N = JSON.parse(readFileSync(nf)), count = N.p.length / 3, onCord = i => i >= N.cord.s && i < N.cord.s + N.cord.n
  N.next.forEach((j, i) => { if (j < -1 || j >= count || (j === -1 && !onCord(i))) bad(sex, 'nerve point off the cord', i) })
  for (const k of ['thalamus', 'postcentral-gyrus', 'precentral-gyrus']) for (const s of 'lr') if (N[k]?.[s]?.length !== 3) bad(sex, 'nerves missing', k, s)
  if (N.medulla?.length !== 3) bad(sex, 'nerves missing medulla')
  // Joints for moving: each limb runs down from its root, and every part a movement names exists.
  const jf = `public/data/${sex}/joints.json`; if (!existsSync(jf)) { bad(sex, 'no joints.json'); continue }
  const J = JSON.parse(readFileSync(jf))
  for (const s of 'lr') for (const chain of [['shoulder', 'elbow', 'wrist', 'fingers'], ['hip', 'knee', 'ankle']]) chain.slice(1).forEach((k, i) => { if (!(J[`${k}.${s}`]?.[1] < J[`${chain[i]}.${s}`]?.[1])) bad(sex, 'joint order', k, s) })
  const moves = readFileSync('src/move.ts', 'utf8'), named = [...moves.matchAll(/'([a-z-]+-(?:muscle|nerve|brachii|femoris|gastrocnemius|major|superficialis|profundus|digitorum))'/g)].map(m => m[1])
  for (const id of new Set(named)) for (const s of 'lr') if (!ids.has(`${id}.${s}`)) bad(sex, 'move names a missing part', id, s)
}
if (existsSync('public/data/content/conditions.json')) {
  const c = JSON.parse(readFileSync('public/data/content/conditions.json')), slugs = new Set(['male', 'female'].flatMap(s => JSON.parse(readFileSync(`public/data/${s}/manifest.json`)).parts.map(p => p.slug)))
  for (const [s, t] of Object.entries(c.parts)) if (!slugs.has(s) || !c.topics[t]) bad('conditions', s, t)
  for (const v of Object.values(c.topics)) for (const x of v) if (x.mark && !slugs.has(x.mark.at)) bad('conditions mark', x.id)
}
console.log(fail ? `${fail} failures` : 'all checks passed'); process.exit(fail ? 1 : 0);
