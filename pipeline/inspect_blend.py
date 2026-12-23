import bpy, json, sys, collections
out=sys.argv[-1]
def paths():
    r={}
    def w(c,p):
        p=p+[c.name]
        for o in c.objects: r.setdefault(o.name,[]).append('/'.join(p))
        for k in c.children: w(k,p)
    for s in bpy.data.scenes: w(s.collection,[s.name])
    return r
P=paths(); rows=[]
for o in bpy.data.objects:
    d=o.data
    rows.append(dict(n=o.name,t=o.type,par=o.parent.name if o.parent else None,p=P.get(o.name,[]),
      v=len(d.vertices) if o.type=='MESH' else 0,f=len(d.polygons) if o.type=='MESH' else 0,
      mod=[m.type for m in o.modifiers],mat=[s.material.name for s in o.material_slots if s.material],
      loc=[round(x,3) for x in o.matrix_world.translation],dim=[round(x,3) for x in o.dimensions],data=d.name if d else None))
json.dump(dict(objs=rows,texts={t.name:t.as_string() for t in bpy.data.texts},scenes=[s.name for s in bpy.data.scenes]),open(out,'w',encoding='utf8'),ensure_ascii=False)
