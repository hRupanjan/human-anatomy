"""Flatten an HRA GLB to world-space triangles, converted to Z-up. Usage: extract_hra.py IN.glb OUTDIR"""
import json, struct, sys, os, numpy as np
src, out = sys.argv[1:]; os.makedirs(out, exist_ok=True)
b = np.memmap(src, 'u1', 'r'); n = struct.unpack('<I', b[12:16].tobytes())[0]
g = json.loads(b[20:20+n].tobytes()); B = b[20+n+8:]
CT = {5121: 'u1', 5123: 'u2', 5125: 'u4', 5126: 'f4'}
def acc(i):
    a = g['accessors'][i]; bv = g['bufferViews'][a['bufferView']]; k = {'SCALAR': 1, 'VEC3': 3}[a['type']]
    t = np.dtype(CT[a['componentType']]); o = bv.get('byteOffset', 0) + a.get('byteOffset', 0); st = bv.get('byteStride', t.itemsize*k)
    assert st == t.itemsize*k, 'interleaved'
    return np.frombuffer(B[o:o+a['count']*st].tobytes(), t).reshape(-1, k)
def mat(nd):
    if 'matrix' in nd: return np.array(nd['matrix']).reshape(4, 4).T
    M = np.eye(4); x, y, z, w = nd.get('rotation', [0, 0, 0, 1])
    M[:3, :3] = np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)], [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]]) * np.array(nd.get('scale', [1, 1, 1]))
    M[:3, 3] = nd.get('translation', [0, 0, 0]); return M
UP = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1.]])
V, F, meta, nv, nf = [], [], [], 0, 0
def go(i, M, par):
    global nv, nf
    nd = g['nodes'][i]; M = M @ mat(nd)
    if 'mesh' in nd:
        vs, fs, k = [], [], 0; mi = None
        for p in g['meshes'][nd['mesh']]['primitives']:
            v = acc(p['attributes']['POSITION']); f = acc(p['indices']).reshape(-1, 3).astype('i4')
            vs.append(v); fs.append(f+k); k += len(v); mi = p.get('material') if mi is None else mi
        v = np.concatenate(vs) @ M[:3, :3].T + M[:3, 3]; f = np.concatenate(fs)
        if np.linalg.det(M[:3, :3]) < 0: f = f[:, ::-1]
        v, inv = np.unique(np.round(v.astype('f4'), 6), axis=0, return_inverse=True); f = inv.reshape(-1)[f]   # weld split normals
        mt = g['materials'][mi] if mi is not None else {}
        meta.append(dict(name=nd['name'], v=[nv, len(v)], f=[nf, len(f)], parents=par[::-1], mat=mt.get('name'), color=mt.get('pbrMetallicRoughness', {}).get('baseColorFactor')))
        V.append(v.astype('f4')); F.append(f.astype('i4')); nv += len(v); nf += len(f)
    for c in nd.get('children', []): go(c, M, par+[nd.get('name')])
for r in g['scenes'][0]['nodes']: go(r, UP, [])
np.save(out+'/v.npy', np.concatenate(V)); np.save(out+'/f.npy', np.concatenate(F))
json.dump(meta, open(out+'/meta.json', 'w', encoding='utf8'), ensure_ascii=False); print(src, len(meta), nv, nf)
