"""Blender: bake every Z-Anatomy structure to world-space triangles. Usage: blender -b FILE -P extract_z.py -- OUTDIR"""
import bpy, json, re, sys, numpy as np
out = sys.argv[-1]
SYS = {'1': 'skeletal', '3': 'joints', '4': 'muscular', '5': 'cardiovascular', '6': 'lymphatic', '7': 'nervous', '8': 'visceral', '9': 'regions'}
def walk(lc):
    lc.exclude = False; lc.hide_viewport = False
    lc.collection.hide_viewport = False
    for k in lc.children: walk(k)
vl = bpy.context.view_layer
walk(vl.layer_collection)
paths = {}
def cp(c, p):
    p = p + [c.name]
    for o in c.objects: paths.setdefault(o.name, []).append('/'.join(p[1:]))
    for k in c.children: cp(k, p)
cp(bpy.context.scene.collection, [])
sel = []
for o in bpy.data.objects:
    if o.type not in ('MESH', 'CURVE') or re.search(r'\.(g|j|i|s|t)$', o.name): continue
    top = [p.split('/')[0] for p in paths.get(o.name, [])]
    s = next((SYS[t[0]] for t in top if re.match(r'\d:', t) and t[0] in SYS), None)
    if not s: continue
    o.hide_viewport = False; o.hide_set(False)
    for m in o.modifiers:
        if m.type == 'SUBSURF': m.levels = min(m.levels, 1)
    sel.append((o, s))
vl.update()
dg = bpy.context.evaluated_depsgraph_get()
V, F, meta, nv, nf = [], [], [], 0, 0
for o, s in sel:
    e = o.evaluated_get(dg); m = e.to_mesh()
    if not m or not len(m.polygons): e.to_mesh_clear(); print('EMPTY', o.name); continue
    m.calc_loop_triangles()
    v = np.empty(len(m.vertices)*3, 'f4'); m.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
    f = np.empty(len(m.loop_triangles)*3, 'i4'); m.loop_triangles.foreach_get('vertices', f); f = f.reshape(-1, 3)
    w = np.array(o.matrix_world, 'f4'); v = v @ w[:3, :3].T + w[:3, 3]
    if np.linalg.det(w[:3, :3]) < 0: f = f[:, ::-1]
    par, p = [], o.parent
    while p: par.append(p.name); p = p.parent
    mat = [sl.material for sl in o.material_slots if sl.material]
    meta.append(dict(name=o.name, system=s, v=[nv, len(v)], f=[nf, len(f)], parents=par, paths=paths[o.name],
        mat=mat[0].name if mat else None, color=list(mat[0].diffuse_color)[:3] if mat else None))
    V.append(v); F.append(f); nv += len(v); nf += len(f); e.to_mesh_clear()
np.save(out + '/v.npy', np.concatenate(V)); np.save(out + '/f.npy', np.concatenate(F))
json.dump(meta, open(out + '/meta.json', 'w', encoding='utf8'), ensure_ascii=False)
print('DONE', len(meta), 'objects', nv, 'verts', nf, 'tris')
