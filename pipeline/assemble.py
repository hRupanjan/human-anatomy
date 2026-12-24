"""Build raw/build/<sex>/<layer>.{json,v,f} and public/data/<sex>/manifest parts. Usage: assemble.py male|female"""
import sys, json, os, collections as C
from common import *
PREFIX = {'muscles': 'Muscular', 'bones': 'Skeletal', 'joints': 'Arthrology', 'vessels': 'Cardiovascular', 'nerves': 'Nervous', 'lymph': 'Visceral systems/Lymphoid', 'organs': 'Visceral'}
MAIN = {'Head': 'Head', 'Neck': 'Neck', 'Trunk': 'Trunk', 'Left upper limb': 'Upper limb', 'Right upper limb': 'Upper limb', 'Left lower limb': 'Lower limb', 'Right lower limb': 'Lower limb'}

def color(layer, name, mat):
    n, m = name.lower(), (mat or '').lower()
    if layer == 'skin':
        if 'eyelash' in n: return '#604638'
        if 'hairs' in n or 'eyebrow' in n: return '#3a2a20'
        if re.search(r'\blip\b|angle of mouth', n): return '#c98c80'
        return '#f0c9b4' if 'nail' in n else '#d9a384'
    if layer == 'bones':
        if re.search('molar|canine|incisor', n): return '#f7f3e8'
        return '#b9d0d6' if 'cartilage' in n else '#e6d8b8'
    if layer == 'joints': return '#a9cdd8' if re.search('disc|menisc|labrum|cartil', n) else '#d8d2bd'
    if layer == 'muscles':
        if re.search('fascia|aponeuros|tract|retinac|septum|linea alba|membrane', n): return '#d9cfc0'
        if re.search('bursa', n): return '#8fc1c9'
        if re.search('sheath', n): return '#b7cfd6'
        return '#a8443c'
    if layer == 'vessels':
        if re.search('ventricle(?!.*(vein|arter))|atrium|papillary', n): return '#9c3530'
        if 'leaflet' in n: return '#e6c8b0'
        if n.startswith('pulmonary trunk') or 'pulmonary artery' in m or 'pulmonary artery' in n: return '#4a6fb5'
        if 'pulmonary vein' in m or 'pulmonary vein' in n: return '#c8363a'
        return '#3f63ad' if re.search(r'vein|sinus|venous|vena|venae', n) else '#c8302e'
    if layer == 'nerves':
        if re.search('cornea|lens|vitreous|chamber|zonular', n): return '#bcd9e6'
        if 'iris' in n: return '#5b7fa3'
        if re.search('sclera|dura|falx|tentorium', n): return '#e9e4da'
        if re.search('retina|choroid plexus', n): return '#c9705c'
        if re.search('lacrimal|auditory|tympanic|cochlea|canal|vestibule', n): return '#d9b38c'
        if re.search('ventricle|aqueduct', n): return '#7fb2cf'
        if re.search('nerve|plexus|trunk|gangli|cauda|branch|cord of brach', n): return '#e8c547'
        if re.search('white matter|tract|fascic|callosum|fornix|commissure|stria|peduncle', n): return '#efe3cf'
        if re.search('nucle|putamen|pallidus|thalam|amygd|hippocamp|horn|colliculus|genic|habenula', n): return '#a9796f'
        if re.search('lobule|vermis|tonsil|culmen|declive|floccul|lingula|pyramis', n): return '#c98f7d'
        if 'sulcus' in n or 'sulci' in n: return '#b88177'
        return '#d9a59a'
    if layer == 'lymph': return '#a34f63' if 'spleen' in n else '#d99a86' if 'thymus' in n else '#6fa860'
    T = [('lung', '#d99a94'), ('pleura', '#e8c9c2'), ('bronch|trachea|epiglottis', '#d6cfc2'), ('gallbladder|bile|cystic|hepatic duct', '#6f9a4a'), ('liver', '#8a3b2e'), ('stomach', '#d98f7c'),
         ('pancrea', '#e0b26a'), ('jejun|ileum|duoden', '#e0a08c'), ('colon|taenia|caecum|appendix|rectum|anal canal', '#c98472'), ('oment|meso', '#e8cf8a'), ('capsule|cortex|kidney', '#8f3f34'),
         ('pyramid|papilla', '#a8584a'), ('calyx|calyces|renal pelvis|ureter', '#e3c27a'), ('bladder|urethra', '#d9a878'), ('suprarenal', '#d9a441'), ('thyroid', '#b0564a'),
         ('gland|hypophysis', '#d9a07a'), ('mammary gland|lactif', '#e6a6a0'), ('fat|adipose', '#efd68c'), ('areol|nipple', '#b5705c'), ('uter|ovar|vagin|fimbria|cervi', '#d07f83'), ('testis|epidid', '#dcb9a4'), ('tongue|gingiva|palate', '#c96f6a')]
    return next((c for p, c in T if re.search(p, n)), '#d09a88')

class Body:
    def __init__(s): s.parts = []; s.ids = C.Counter()
    def add(s, name, side, layer, v, f, group=(), region=None, mat=None, src='Z-Anatomy', system=None, col=None, extra=None):
        if not len(f): return
        slug = slugify(name); pid = slug + (f'.{side}' if side else ''); s.ids[pid] += 1
        assert s.ids[pid] == 1, f'duplicate {pid}'
        v = np.asarray(v); used = np.unique(f); lo, hi = v[used].min(0), v[used].max(0)
        s.parts.append(dict(id=pid, slug=slug, name=name, side=side, layer=layer, system=system or system_of(layer, name, group), group=list(group), region=region,
            color=col or color(layer, name, mat), src=src, _v=v, _f=np.asarray(f), _lo=lo, _hi=hi, **(extra or {})))
    def write(s, sex):
        d = f'{ROOT}/raw/build/{sex}/'; os.makedirs(d, exist_ok=True); os.makedirs(f'{ROOT}/public/data/{sex}', exist_ok=True)
        yup = lambda a: np.stack([a[..., 0], a[..., 2], -a[..., 1]], -1); by = C.defaultdict(list); man = []
        for p in s.parts: by[p['layer']].append(p)
        for layer, ps in by.items():
            nv = nf = 0; J, V, F = [], [], []
            for p in ps:
                J.append(dict(id=p['id'], v=[nv, len(p['_v'])], f=[nf, len(p['_f'])], size=float(np.linalg.norm(p['_hi']-p['_lo'])))); nv += len(p['_v']); nf += len(p['_f'])
                V.append(yup(p['_v']).astype('<f4')); F.append(p['_f'].astype('<u4'))
                lo, hi = yup(np.stack([p['_lo'], p['_hi']])); man.append({k: v for k, v in p.items() if k[0] != '_' and v not in (None, [])} | dict(box=[round(float(x), 4) for x in (*np.minimum(lo, hi), *np.maximum(lo, hi))]))
            json.dump(J, open(d+layer+'.json', 'w')); np.concatenate(V).tofile(d+layer+'.v'); np.concatenate(F).tofile(d+layer+'.f')
        if sex in ('male', 'female'):
            # Preserve the unmodified region surfaces for repeatable head fitting.
            from shutil import copyfile
            for ext in ('.v', '.f', '.json'):
                copyfile(d+'skin'+ext, d+'skin-base'+ext)
        json.dump(man, open(d+'manifest-parts.json', 'w', encoding='utf8'), ensure_ascii=False)
        print(sex, len(man), 'parts', len({m['slug'] for m in man}), 'slugs', C.Counter(m['layer'] for m in man))

def small_bowel(v, f):
    """first two fifths jejunum, rest ileum, measured along the tube from the duodenojejunal flexure"""
    from joints_f import graph; from scipy.sparse.csgraph import dijkstra
    d = dijkstra(graph(v, f), False, int(np.argmax(v[:, 2]+v[:, 0]*.5))); c = d[f].mean(1); k = c < .4*d[np.isfinite(d)].max(); return [('Jejunum', k), ('Ileum', ~k)]
def by_z(cut, lo, hi):
    def g(v, f): k = v[f].mean(1)[:, 2] < cut; return [(lo, k), (hi, ~k)]
    return g
# Z-Anatomy merges or mislabels these: its 'Sigmoid colon' mesh is the rectum, and the true sigmoid is part of 'Descending colon'
GUT = {'Sigmoid colon': by_z(.836, 'Anal canal', 'Rectum'), 'Descending colon': by_z(.972, 'Sigmoid colon', 'Descending colon'), 'Ascending colon': by_z(.960, 'Caecum', 'Ascending colon'), 'Jejunum': small_bowel}

def z_parts(warp=lambda v, m=None: v, skip=r'^$'):
    z = Src('z')
    for m in z.meta:
        name, side = clean(m['name']); layer = LAYER[m['system']]
        raw = re.sub(r'\.[lr]$', '', m['name']).strip()
        if re.match(NC, raw) or re.match(JUNK, raw) or re.search(skip, name): continue
        g, _ = group_of(m); paths = [p.split('/')[1:] for p in m['paths'] if p.startswith('Bonus')]
        if layer in PREFIX:
            own = [p for p in paths if '/'.join(p).startswith(PREFIX[layer])]; g = [re.sub(r"[*'.]+$", '', x).strip() for x in max(own, key=len)] if own else []
        region = next((MAIN[p[2]] for p in paths if len(p) > 2 and p[1] == 'Main divisions' and p[2] in MAIN), None)
        v, f = z.geo(m)
        if raw in GUT:
            for nm, sel in GUT[raw](v, f): yield dict(name=nm, side=side, layer=layer, v=warp(v, m), f=f[sel], group=g, region=region, mat=m['mat'])
            continue
        yield dict(name=name, side=side, layer=layer, v=warp(v, m), f=f, group=g, region=region, mat=m['mat'])

def tube(path, rad, k=14):
    """Swept tube with parallel-transport frames. path (n,3), rad (n,)"""
    t = np.gradient(path, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]; u = np.cross(t[0], [0.3, 0.5, 0.8]); u /= np.linalg.norm(u); V = []
    for i in range(len(path)):
        u = u-t[i]*(u@t[i]); u /= np.linalg.norm(u); w = np.cross(t[i], u); a = np.arange(k)*2*np.pi/k
        V.append(path[i]+rad[i]*(np.cos(a)[:, None]*u+np.sin(a)[:, None]*w))
    n = len(path); q = [(i*k+j, i*k+(j+1) % k, (i+1)*k+(j+1) % k, (i+1)*k+j) for i in range(n-1) for j in range(k)]
    V = np.concatenate(V+[path[:1], path[-1:]]); F = [t for a, b, c, d in q for t in ((a, b, c), (a, c, d))]
    F += [(n*k, (j+1) % k, j) for j in range(k)]+[(n*k+1, (n-1)*k+j, (n-1)*k+(j+1) % k) for j in range(k)]
    return V, np.array(F)

def inner_ear(center, side):
    """Original schematic bony labyrinth at true scale (cochlea 2.5 turns, 3 orthogonal canals)."""
    s = 1 if side == 'l' else -1; mm = 1e-3; out = []
    th = np.linspace(0, 2.6*2*np.pi, 150); q = th/th[-1]; r = (4.2*(1-q)**.8+.5)*mm; h = 4.2*q*mm
    ax = np.array([.62*s, -.75, -.2]); ax /= np.linalg.norm(ax); e1 = np.cross(ax, [0, 0, 1]); e1 /= np.linalg.norm(e1); e2 = np.cross(ax, e1)
    base = np.array([-4.5*s, -4.0, 0])*mm
    out.append(('Cochlea', *tube(base+r[:, None]*(np.cos(th)[:, None]*e1+s*np.sin(th)[:, None]*e2)+h[:, None]*ax, (1.25-.75*q)*mm)))
    a = np.linspace(0, np.pi, 40); b = np.linspace(0, 2*np.pi, 80)
    out.append(('Vestibule of inner ear', np.stack([np.outer(np.sin(a), np.cos(b)).ravel()*2.0, np.outer(np.sin(a), np.sin(b)).ravel()*2.6, np.outer(np.cos(a), np.ones(80)).ravel()*2.4], 1)*mm,
        np.array([t for i in range(39) for j in range(79) for t in ((i*80+j, (i+1)*80+j, (i+1)*80+j+1), (i*80+j, (i+1)*80+j+1, i*80+j+1))])))
    y45 = np.array([s*.707, -.707, 0]); p45 = np.array([s*.707, .707, 0]); up = np.array([0, 0, 1.])
    for nm, d1, d2, R in (('Anterior semicircular canal', y45, up, 3.2), ('Posterior semicircular canal', p45, up*.6+p45*.4, 3.1), ('Lateral semicircular canal', np.array([s*1., 0, 0]), np.array([0, 1., 0]), 2.4)):
        d1 = d1/np.linalg.norm(d1); d2 = d2-d1*(d2@d1); d2 /= np.linalg.norm(d2); t = np.linspace(-.15, 1.15, 60)*np.pi
        c = d2*(R*.75)*mm if 'Lateral' not in nm else d1*R*.75*mm
        P = c+R*mm*(np.cos(t)[:, None]*d1+np.sin(t)[:, None]*d2) if 'Lateral' not in nm else c+R*mm*(np.sin(t)[:, None]*d1+np.cos(t)[:, None]*d2)
        out.append((nm, *tube(P, .55*mm+.5*mm*np.exp(-((t-t[0])/.35)**2))))
    return [(n, v+center, f) for n, v, f in out]

def merge(items):
    V, F, k = [], [], 0
    for v, f in items: V.append(v); F.append(f+k); k += len(v)
    return np.concatenate(V), np.concatenate(F)

KID = [('Capsule of kidney', r'^kidney_capsule'), ('Renal cortex', r'^outer_cortex'), ('Renal columns', r'^renal_column'), ('Renal pyramids', r'^renal_pyramid'), ('Renal papillae', r'^renal_papilla'),
       ('Minor calyces', r'^minor_calyx'), ('Major calyces', r'^major_calyx'), ('Renal pelvis', r'^renal_pelvis')]
def hra_side(m):
    n = re.sub('^VH_[FM]_', '', m['name'])
    if re.search(r'(^|_)(L|left)(_|$)', n): return 'l'
    if re.search(r'(^|_)(R|right)(_|$)', n) or n.startswith('renal_pyramid'): return 'r'   # HRA male right pyramids are unsuffixed
def kidneys(body, h, fit):
    """fit(side, kidney_vertices) -> transform for that side"""
    ms = [m for m in h.meta if any('urinary_tract' in p for p in m['parents'])]
    for s in 'lr':
        side = [(re.sub('^VH_[FM]_', '', m['name']), m) for m in ms if hra_side(m) == s]
        T = fit(s, np.concatenate([h.geo(m)[0] for n, m in side if 'capsule' in n]))
        for nm, pat in KID:
            it = [h.geo(m) for n, m in side if re.search(pat, n)]
            if it: v, f = merge(it); body.add(nm, s, 'organs', T(v), f, ['Visceral systems', 'Urinary system', 'Kidney'], 'Trunk', src='HRA', system='urinary')
def add_ears(body, z, warp=lambda v: v):
    for s in 'lr':
        c = z.geo('Vestibule.'+s)[0]; c = (c.min(0)+c.max(0))/2
        for n, v, f in inner_ear(c, s): body.add(n, s, 'nerves', warp(v), f, ['Nervous system', 'Sense organs', 'Ear', 'Internal ear'], 'Head', src='Original (schematic)')

def join(b, move, to, reach):
    """bend the near end of a vessel or duct onto what it should meet; the far end stays put"""
    from scipy.spatial import cKDTree
    P = {p['id']: p for p in b.parts}; p = P[move]; v = p['_v'] = np.array(p['_v'], 'f8'); u = np.unique(p['_f']); t = P[to]; q = t['_v'][np.unique(t['_f'])]; d, j = cKDTree(q).query(v[u]); k = d.argmin(); a = v[u][k].copy()
    r = np.linalg.norm(v-a, axis=1); w = np.clip(1-r/min(reach, .8*r[u].max()), 0, 1); v += (q[j[k]]-a)*(w*w*(3-2*w))[:, None]; p['_lo'], p['_hi'] = v[u].min(0), v[u].max(0); print('joined', move, 'to', to, round(d[k]*1e3, 1), 'mm')

if __name__ == '__main__':
    sex = sys.argv[1]; b = Body(); z = Src('z')
    if sex == 'female': import female; female.build(b, z)
    else:
        seen = C.Counter()
        for p in z_parts():
            k = (slugify(p['name']), p['side']); seen[k] += 1
            if seen[k] > 1: print('DUP', p['name'], p['side'], p['layer']); p['name'] += f' ({seen[k]})'
            b.add(**p)
        def fit(s, k):
            t = z.geo('Kidney.'+s)[0]; a, A, c, D = k.min(0), k.max(0), t.min(0), t.max(0); sc = np.cbrt(np.prod((D-c)/(A-a)))
            return lambda v: (v-(a+A)/2)*sc+(c+D)/2
        kidneys(b, Src('m'), fit); add_ears(b, z)
    for x, n in (('l', 'left'), ('r', 'right')): join(b, n+'-renal-vein', 'renal-pelvis.'+x, .055); join(b, 'ureter.'+x, 'renal-pelvis.'+x, .09)
    b.write(sex)
    if sex == 'female':
        from pathlib import Path
        from headshape import fit

        directory = Path(ROOT) / 'raw/build/female'
        fit(directory, directory)
