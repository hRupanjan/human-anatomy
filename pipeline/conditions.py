"""Common problems, organ by organ: content/conditions/out/*.json, corrected by content/conditions/fixes.json if present
-> public/data/content/conditions.json  {parts: {slug: topic}, topics: {topic: [condition]}}.
A few conditions carry a mark, drawn at a part to show where the change is: a stone, a clot, a plaque, a bulge or inflammation."""
import glob, json, os, re, sys
from common import ROOT
sys.stdout.reconfigure(encoding='utf8')
MARKS = {  # condition: (part slug, kind, radius mm)
    'kidney-stones': ('renal-pelvis', 'stone', 4), 'gallstones': ('gallbladder', 'stone', 5), 'salivary-stones': ('submandibular-gland', 'stone', 3),
    'coronary-heart-disease': ('anterior-interventricular-artery', 'plaque', 4), 'coronary-artery-blockage': ('anterior-interventricular-artery', 'clot', 4),
    'heart-attack': ('anterior-interventricular-artery', 'clot', 4), 'deep-vein-thrombosis': ('popliteal-vein', 'clot', 6), 'pulmonary-embolism': ('left-pulmonary-artery', 'clot', 6),
    'ischaemic-stroke': ('middle-cerebral-artery-m1-segment', 'clot', 3), 'carotid-stenosis': ('left-common-carotid-artery', 'plaque', 5),
    'abdominal-aortic-aneurysm': ('abdominal-aorta', 'bulge', 22), 'brain-aneurysm': ('anterior-communicating-artery', 'bulge', 4),
    'appendicitis': ('vermiform-appendix', 'inflamed', 10), 'peripheral-arterial-disease': ('femoral-artery', 'plaque', 5),
}
topics, parts, bad = {}, {}, []
for f in sorted(glob.glob(f'{ROOT}/content/conditions/out/*.json')):
    for t, v in json.load(open(f, encoding='utf8')).items():
        topics[t] = v['conditions']
        for s in v['parts']:
            if s in parts: bad.append(f'{s} in {parts[s]} and {t}')
            parts[s] = t
fx = f'{ROOT}/content/conditions/fixes.json'
if os.path.exists(fx):
    for t, cid, field, text in json.load(open(fx, encoding='utf8')):
        c = next((c for c in topics.get(t, []) if c['id'] == cid), None)
        if not c: bad.append(f'fix for unknown {t}/{cid}'); continue
        if text is None: c.pop(field, None)
        else: c[field] = text
known = {p['slug'] for s in ('male', 'female') for p in json.load(open(f'{ROOT}/raw/build/{s}/manifest-parts.json', encoding='utf8'))}
for cid, (slug, kind, r) in MARKS.items():
    c = next((c for v in topics.values() for c in v if c['id'] == cid), None)
    if not c or slug not in known: bad.append(f'mark {cid} at {slug}'); continue
    c['mark'] = dict(at=slug, kind=kind, r=r)
for t, v in topics.items():
    for c in v:
        miss = [k for k in ('id', 'name', 'summary', 'change', 'signs', 'doctor', 'common', 'risk', 'sources') if not c.get(k)]
        if miss: bad.append(f'{t}/{c.get("id")} lacks {miss}')
        if re.search(r'—|\*\*', json.dumps(c, ensure_ascii=False)): bad.append(f'{t}/{c["id"]} style')
json.dump(dict(parts=parts, topics=topics), open(f'{ROOT}/public/data/content/conditions.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(len(topics), 'topics', sum(map(len, topics.values())), 'conditions', len(parts), 'parts', sum('mark' in c for v in topics.values() for c in v), 'marks; problems', bad)
sys.exit(bool(bad))
