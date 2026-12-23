"""Merge part metadata, Latin names (TA2) and pack stats into public/data/<sex>/manifest.json"""
import sys, csv, io
from common import *
LAT = {}
for r in open(ROOT+'/raw/zanatomy/TA2.csv', encoding='utf-8-sig').read().splitlines()[1:]:
    c = r.strip('"').split(';')
    if len(c) > 2 and c[2]: LAT.setdefault(slugify(re.sub(r'^[(\[](.*)[)\]]$', r'\1', c[1])), re.sub(r'^[(\[](.*)[)\]]$', r'\1', c[2]))
LABEL = [('outline', 'Body outline'), ('skin', 'Skin'), ('fat', 'Fat'), ('muscles', 'Muscles'), ('organs', 'Organs'), ('vessels', 'Heart & vessels'), ('nerves', 'Brain & nerves'), ('lymph', 'Lymphatics'), ('joints', 'Joints & ligaments'), ('bones', 'Bones')]
def latin(slug):
    for s in (slug, re.sub('-muscle$', '', slug), slug+'-muscle', slug+'-bone', re.sub('-(m\\d-segment|abdominal-part|thoracic-part)$', '', slug)):
        if s in LAT: return LAT[s]
for sex in sys.argv[1:]:
    d = f'{ROOT}/raw/build/{sex}/'; parts = json.load(open(d+'manifest-parts.json', encoding='utf8')); layers = []
    for i, l in LABEL:
        if not os.path.exists(d+i+'.stats.json'): continue
        st = json.load(open(d+i+'.stats.json')); layers.append(dict(id=i, label=l, file=i+'.glb', bytes=st['bytes'], parts=len(st['tris']), tris=sum(st['tris'].values())))
    for p in parts:
        if p['slug'] == 'base-of-peduncle': p['group'] = [NS, CNS, 'Brain', 'Brainstem', 'Midbrain']      # the source files it under the cerebellum, but the mesh is the crus cerebri
        p['group'] = p.get('group') or fallback_group(p['layer'], p['slug'])
        t = latin(p['slug'])
        if t: p['latin'] = t
    json.dump(dict(sex=sex, layers=layers, parts=parts), open(f'{ROOT}/public/data/{sex}/manifest.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    print(sex, sum(l['bytes'] for l in layers)/1e6, 'MB', sum(l['tris'] for l in layers), 'tris', len(parts), 'parts; latin', sum('latin' in p for p in parts))
