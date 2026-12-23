"""Write content/in/all.json: one row per slug with classification and Wikipedia-derived reference text."""
import sys
from common import *
T = {}
for k, v in json.load(open(ROOT+'/raw/zanatomy/inv.json', encoding='utf8'))['texts'].items():
    v = re.sub(r'\n{2,}', '\n', v).strip(); u = re.search(r'https?://\S*wikipedia\S+', v)
    if len(v) > 150: T.setdefault(slugify(re.sub(r'^\((.*)\)$', r'\1', re.sub(r'\.\w$', '', k))), (v, u[0] if u else None))
rows = {}
for sex in ('male', 'female'):
    f = f'{ROOT}/raw/build/{sex}/manifest-parts.json'
    if not os.path.exists(f): continue
    for p in json.load(open(f, encoding='utf8')):
        r = rows.setdefault(p['slug'], dict(slug=p['slug'], name=p['name'], system=p['system'], layer=p['layer'], group=' > '.join(p.get('group', [])), region=p.get('region')))
        r.setdefault('sexes', []); sex in r['sexes'] or r['sexes'].append(sex)
for s, r in rows.items():
    t = T.get(s) or T.get(re.sub('-muscle$', '', s)) or T.get(s+'-muscle')
    if t: r['reference'] = t[0][:2200]; r['url'] = t[1]
os.makedirs(ROOT+'/content/in', exist_ok=True); json.dump(list(rows.values()), open(ROOT+'/content/in/all.json', 'w', encoding='utf8'), ensure_ascii=False, indent=0)
print(len(rows), 'slugs', sum('reference' in r for r in rows.values()), 'with reference', sum(bool(r.get('url')) for r in rows.values()), 'with url')
