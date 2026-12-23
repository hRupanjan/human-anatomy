"""Validate content/out/*.json (+ content/fixes/*.json overrides) and write public/data/content/<layer>.json. Exits 1 if anything is missing or malformed."""
import sys, glob, collections as C
from common import *
sys.stdout.reconfigure(encoding='utf8')
rows = {r['slug']: r for r in json.load(open(ROOT+'/content/in/all.json', encoding='utf8'))}; got, bad = {}, []
KEYS = ['summary', 'location', 'structure', 'function', 'details', 'clinical']
for d in ('out', 'fixes'):
    for f in sorted(glob.glob(f'{ROOT}/content/{d}/*.json')):
        try: J = json.load(open(f, encoding='utf8'))
        except ValueError as e: bad.append((f, 'does not parse: '+str(e))); continue
        for s, e in J.items():
            if s not in rows: bad.append((s, 'unknown slug in '+os.path.basename(f))); continue
            got[s] = {**got.get(s, {}), **e} if d == 'fixes' else e
for s, e in got.items():
    for k in KEYS:
        if k not in e: bad.append((s, 'no '+k))
    if any(not isinstance(e.get(k, ''), str) for k in KEYS if k != 'details'): bad.append((s, 'non-text field')); continue
    if any(len(e.get(k, '')) < 20 for k in ('summary', 'location', 'structure', 'function')): bad.append((s, 'field too short'))
    if len(e.get('summary', '')) > 300: bad.append((s, 'summary too long'))
    if not all(isinstance(p, list) and len(p) == 2 and all(isinstance(x, str) and x.strip() for x in p) for p in e.get('details', [])): bad.append((s, 'bad details'))
    t = json.dumps(e, ensure_ascii=False)
    if re.search(r'—|\*\*|</?\w+>|crucial role|as an ai|reference text|\bN/A\b', t, re.I): bad.append((s, 'style: '+re.search(r'—|\*\*|</?\w+>|crucial role|as an ai|reference text|\bN/A\b', t, re.I)[0]))
dup = [k for k, n in C.Counter(e['summary'] for e in got.values() if 'summary' in e).items() if n > 1]
miss = [s for s in rows if s not in got]; out = C.defaultdict(dict)
for s, e in got.items():
    r = rows[s]; out[r['layer']][s] = {k: e[k] for k in KEYS if k in e} | ({'url': r['url']} if r.get('url') else {})
os.makedirs(ROOT+'/public/data/content', exist_ok=True)
for l, d in out.items(): json.dump(d, open(f'{ROOT}/public/data/content/{l}.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(len(got), 'of', len(rows), 'entries; missing', len(miss), miss[:15]); print('problems', len(bad), bad[:40]); print('identical summaries', len(dup), dup[:8]); sys.exit(bool(miss or bad))
