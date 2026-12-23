"""Female body: Z-Anatomy warped to the HRA female, HRA female organs and skin."""
from assemble import *
from warp import *
MALE = r'penis|Testis|Epididymis|Ductus deferens|Ejaculatory|Prostate|Seminal|^Urethra$|Pubic hairs|^Urinary bladder$|^Ureter$'
MARGIN = {'bones': .003, 'joints': .0025, 'muscles': .0012, 'nerves': .001, 'vessels': .0008, 'lymph': .0015, 'organs': .004}

class Inside:
    """keeps deep structures beneath the female skin"""
    def __init__(s, v, f):
        n = np.cross(v[f[:, 1]]-v[f[:, 0]], v[f[:, 2]]-v[f[:, 0]]); N = np.zeros_like(v); [np.add.at(N, f[:, k], n) for k in range(3)]
        s.v, s.N, s.T = v, N/(np.linalg.norm(N, axis=1)[:, None]+1e-12), cKDTree(v)
    def depth(s, p):
        d, j = s.T.query(p, k=8, workers=-1); w = 1/(d+1e-3)**2; w /= w.sum(1, keepdims=True); n = (s.N[j]*w[..., None]).sum(1); n /= np.linalg.norm(n, axis=1)[:, None]+1e-9
        return ((p[:, None]-s.v[j])*s.N[j]).sum(2)@np.ones(8)/8, n
    def __call__(s, p, m):
        p = p.copy(); worst = 0
        for i in range(3):
            o, n = s.depth(p); push = np.clip(o+m, 0, .03); worst = max(worst, o.max()) if i == 0 else worst; p -= n*push[:, None]
        return p, worst

class Poke:
    """height above the nearest skin triangles; unlike Inside it does not average the two walls of a fold such as the armpit"""
    def __init__(s, v, f):
        n = np.cross(v[f[:, 1]]-v[f[:, 0]], v[f[:, 2]]-v[f[:, 0]]); s.n = n/(np.linalg.norm(n, axis=1)[:, None]+1e-15); s.c = v[f].mean(1); s.T = cKDTree(s.c)
    def __call__(s, p):
        _, j = s.T.query(p, k=4, workers=-1); h = ((p[:, None]-s.c[j])*s.n[j]).sum(2); return np.where((h > 0).all(1), h[:, 0], 0), s.n[j[:, 0]]

G = ['Visceral systems', 'Genital systems', 'Female genital system']
HRA = [  # name, layer, system, regex, group
    ('Fundus of uterus', r'^fundus_of_uterus', G+['Uterus']), ('Body of uterus', r'^body_of_uterus', G+['Uterus']), ('Isthmus of uterus', r'^lower_uterine_segment', G+['Uterus']), ('Cervix of uterus', r'^cervix$', G+['Uterus']),
    ('Internal os of uterus', r'^internal_cervical_os', G+['Uterus']), ('External os of uterus', r'^external_cervical_os', G+['Uterus']),
    ('Ampulla of uterine tube', r'^ampulla_of_uterine', G+['Uterine tube']), ('Isthmus of uterine tube', r'^isthmus_of_fall', G+['Uterine tube']), ('Infundibulum of uterine tube', r'infundibulum', G+['Uterine tube']), ('Fimbriae of uterine tube', r'^fibria', G+['Uterine tube']),
    ('Ovary', r'^(left|right)_ovary', G), ('Vagina', r'^vagina$', G), ('Cervicovaginal junction', r'^cervicovaginal', G),
    ('Vesico-uterine pouch', r'^uterovesical', G+['Ligaments and peritoneum']), ('Round ligament of uterus', r'round_ligament_of_uterus', G+['Ligaments and peritoneum']), ('Uterosacral ligament', r'uterosacral', G+['Ligaments and peritoneum']), ('Cardinal ligament', r'cardinal', G+['Ligaments and peritoneum']),
    ('Suspensory ligament of ovary', r'^suspensory_ligament_of_ovary', G+['Ligaments and peritoneum']), ('Ligament of ovary', r'^ovarian_ligament', G+['Ligaments and peritoneum']), ('Broad ligament of uterus', r'^broad_ligament', G+['Ligaments and peritoneum']), ('Mesosalpinx', r'^mesosalpinx', G+['Ligaments and peritoneum']), ('Mesovarium', r'^mesovarium', G+['Ligaments and peritoneum']),
    ('Lobes of mammary gland', r'^mammary_lobes', G+['Breast']), ('Lactiferous ducts', r'^main_lactiferous_ducts', G+['Breast']), ('Lactiferous sinuses', r'^main_lactiferous_sinuses', G+['Breast']), ('Suspensory ligaments of breast', r'^suspensory_ligaments_[LR]', G+['Breast']), ('Adipose tissue of breast', r'^fat_', G+['Breast'])]
SKIN = [('Nipple', r'^nipple'), ('Areola of breast', r'^areola_'), ('Areolar tubercles', r'^areolar_tub')]
PAIRED = r'uterine tube|^Ovary|Round|Uterosacral|Cardinal|Suspensory|^Ligament of ovary|Meso|mammary|Lactif|breast|Nipple|Areol|Uterine'

def simplified():
    """male parts at their shipped resolution (pack.mjs with DUMP=1): same shapes, five times fewer points to warp"""
    d = ROOT+'/raw/build/male/'; man = {p['id']: p for p in json.load(open(d+'manifest-parts.json', encoding='utf8'))}
    for l in MARGIN | {'skin': 0}:
        V, F = np.fromfile(d+l+'.sv', '<f4').reshape(-1, 3).astype('f8'), np.fromfile(d+l+'.sf', '<u4').reshape(-1, 3).astype('i4'); V = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1)
        for j in json.load(open(d+l+'.simp.json')):
            p = man[j['id']]
            if p['src'] == 'Z-Anatomy': yield dict(name=p['name'], side=p.get('side'), layer=l, v=V[j['v'][0]:sum(j['v'])], f=F[j['f'][0]:sum(j['f'])], group=p.get('group', []), region=p.get('region'), system=p['system'], col=p['color'])

def build(b, z):
    h = Src('f'); w = Warp(z, h); v, f = w.skin; ins = Inside(v, f); short = lambda m: re.sub('^VH_F_', '', m['name']); poke = []
    regions = []
    kid = {}
    parts = [p for p in simplified() if not re.search(MALE, p['name'])]
    def batch(key, fn, sel=lambda p: True):                                          # one large query per group instead of thousands of small ones
        gr = C.defaultdict(list)
        for p in parts:
            if sel(p): gr[key(p)].append(p)
        for k, ps in gr.items():
            cut = np.cumsum([len(p['v']) for p in ps])[:-1]
            for p, q in zip(ps, np.split(fn(np.concatenate([p['v'] for p in ps]), k), cut)): p['v'] = q
    batch(lambda p: (p['region'], p['side']), lambda q, k: w(q, *k)); print('warped')
    def tuck(q, layer): r, _ = ins(q, MARGIN[layer]); return r
    above = Poke(v, f)
    def pull(q, _):
        q = q.copy()
        for _ in range(4): o, n = above(q); q -= n*np.where(o > 0, o+.0008, 0)[:, None]
        return q
    before = {id(p): p['v'] for p in parts if p['layer'] != 'skin'}
    batch(lambda p: p['layer'], tuck, lambda p: p['layer'] != 'skin'); batch(lambda p: p['layer'], pull, lambda p: p['layer'] != 'skin'); print('tucked')
    for p in parts:                                                                  # sheets that still bridge a fold through the open air lose those few triangles
        if p['layer'] == 'muscles':
            t = p['v'][p['f']]; k = np.all([above(q)[0] < .0002 for q in (t.mean(1), (t[:, 0]+t[:, 1])/2, (t[:, 1]+t[:, 2])/2, (t[:, 2]+t[:, 0])/2)], 0)
            if not k.all(): print('cut', p['name'], p['side'], (~k).sum()); p['f'] = p['f'][k]
    for p in parts:
        if p['layer'] != 'skin' and len(p['v']): o = np.linalg.norm(p['v']-before[id(p)], axis=1).max(); o > .006 and poke.append((round(o*1e3, 1), p['name'], p['side']))
    for p in parts:
        n = p['name']
        if p['layer'] == 'skin':
            if re.search('Hair|Eyelash|Eyebrow$|Nail|Perionyx', n): 
                o, nn = ins.depth(p['v']); s = re.search('Nail|Perionyx', n); p['v'] = p['v']-nn*(o-.0004)[:, None] if s else p['v']+nn*np.clip(.0015-o, 0, .02)[:, None]; b.add(**p)
            else: regions.append(p)
            continue
        if 'testicular' in n:                                                        # same origin and course to the pelvic brim, where the ovarian vessels turn to the ovary
            k = p['v'][p['f']].mean(1)[:, 2] > .100; p['f'] = p['f'][k]; p['name'] = n.replace('testicular', 'ovarian')
        b.add(**p)
    # skin: give each female skin triangle the name of the nearest warped region
    P = np.concatenate([p['v'][p['f']].mean(1) for p in regions]); L = np.concatenate([np.full(len(p['f']), i) for i, p in enumerate(regions)])
    lab = L[cKDTree(P).query(v[f].mean(1), workers=-1)[1]]
    raw = lab; mid = v[f].mean(1)
    from scipy.sparse import coo_matrix
    VT = coo_matrix((np.ones(f.size), (np.repeat(np.arange(len(f)), 3), f.ravel())), (len(f), len(v))).tocsr()
    for _ in range(12):                                                              # smooth ragged borders by neighbourhood vote
        H = coo_matrix((np.ones(len(f)), (np.arange(len(f)), lab)), (len(f), len(regions))).tocsr(); lab = np.asarray((VT@(VT.T@H)).argmax(1)).ravel()
    for i, p in enumerate(regions):                                                  # small regions the vote wiped out get their own triangles back
        if (lab == i).sum() < 4: lab[raw == i] = i
        if (lab == i).sum() < 4: lab[cKDTree(mid).query(p['v'].mean(0), k=12)[1]] = i; print('region reseeded', p['name'], p['side'])
    for i, p in enumerate(regions):
        k = lab == i
        u, inv = np.unique(f[k], return_inverse=True); b.add(**{**p, 'v': v[u], 'f': inv.reshape(-1, 3), 'src': 'HRA skin, Z-Anatomy regions'})
    def hra(name, pat, layer, group, system, region='Trunk', shift=lambda q: q):
        ms = [m for m in h.meta if re.search(pat, short(m))]; assert ms, name; sides = {}
        for m in ms:
            q, t = h.geo(m); s = None
            if re.search(PAIRED, name): s = 'l' if (q[:, 0].min()+q[:, 0].max())/2 > -.0125 else 'r'     # side from position; some HRA names are swapped
            sides.setdefault(s, []).append((shift(q), t))
        for s, it in sides.items(): q, t = merge(it); b.add(name, s, layer, q, t, group, region, src='HRA', system=system)
    for n, pat, g in HRA: hra(n, pat, 'organs', g, 'reproductive')
    for n, pat in SKIN: hra(n, pat, 'skin', ['Regions of human body', 'Regions of thorax', 'Breast'], 'integumentary')
    U = ['Visceral systems', 'Urinary system']
    hra('Urinary bladder', r'^(fundus_of_urinary|urinary_bladder_neck)', 'organs', U, 'urinary'); hra('Trigone of urinary bladder', r'^trigone', 'organs', U, 'urinary')
    hra('Uterine artery', r'uterine_artery', 'vessels', ['Cardiovascular system', 'Systemic arteries'], 'cardiovascular'); hra('Uterine vein', r'uterine_vein', 'vessels', ['Cardiovascular system', 'Systemic veins'], 'cardiovascular')
    t = np.linspace(0, 1, 24)[:, None]; path = np.array([-.0125, .0515, -.016])*(1-t)+np.array([-.0125, .047, -.052])*t+np.array([0, .004, 0])*np.sin(np.pi*t)
    q, tr = tube(path, np.full(24, .0032)); b.add('Urethra', None, 'organs', q, tr, U, 'Trunk', src='Original (schematic)', system='urinary')
    # kidneys sit where the warped vessels expect them; ureters follow at the top and stay on the bladder below
    sh = {}
    def fit(s, k):
        t = w(z.geo('Kidney.'+s)[0], 'Trunk', s); a, A, c, D = k.min(0), k.max(0), t.min(0), t.max(0); sc = np.cbrt(np.prod((D-c)/(A-a))); T = lambda v: (v-(a+A)/2)*sc+(c+D)/2
        sh[s] = (T, (a+A)/2); print('kidney', s, 'shift mm', (((c+D)/2-(a+A)/2)*1e3).round(1), 'scale', round(sc, 3)); return T
    kidneys(b, h, fit)
    for s, nm in (('l', 'left_ureter'), ('r', 'right_ureter')):
        q, tr = h.geo('VH_F_'+nm); top = q[:, 2].max(); k = np.clip((q[:, 2]-.03)/(top-.03), 0, 1)[:, None]; b.add('Ureter', s, 'organs', q+(sh[s][0](q)-q)*k, tr, U, 'Trunk', src='HRA', system='urinary')
    add_ears(b, z, lambda q: w(q, 'Head'))
    # overlap report for the pelvis
    get = lambda i: next(p for p in b.parts if p['id'] == i)
    ut = np.concatenate([get(i)['_v'] for i in ('body-of-uterus', 'fundus-of-uterus', 'cervix-of-uterus', 'urinary-bladder', 'vagina')]); lo, hi = ut.min(0), ut.max(0); print('pelvic organs box', lo.round(3), hi.round(3))
    for i in ('ileum', 'jejunum', 'sigmoid-colon', 'rectum', 'anal-canal', 'caecum'): q = get(i)['_v']; d = cKDTree(ut).query(q)[0]; print(i, 'z', q[:, 2].min().round(3), 'min gap mm', (d.min()*1e3).round(1), 'share inside box', np.mean(((q > lo) & (q < hi)).all(1)).round(3))
    print('pushed inside skin by over 6 mm:', len(poke), sorted(poke, key=lambda x: -x[0])[:20])
