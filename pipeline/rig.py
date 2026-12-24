"""A jointed copy of the adult skeleton whose segments can be resized and posed: children, fetus, birth.
Everything is Y up, metres, origin midway between the hip joints. Bones keep their adult shape; only sizes change."""
from functools import lru_cache
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter, zoom
from skimage.measure import marching_cubes, label
from assemble import *

@lru_cache(None)
def adult(sex, growth=False):
    """bones + brain as {id: (meta, vertices, faces)}"""
    d = f'{ROOT}/raw/build/{sex}/'; man = {p['id']: p for p in json.load(open(f'{ROOT}/public/data/{sex}/manifest.json', encoding='utf8'))['parts']}; P = {}
    for layer in ('bones', 'nerves'):
        # Keep the child template independent of adult head adjustments.
        template = d+layer+'-growth.v'
        path = template if growth and sex == 'female' and os.path.exists(template) else d+layer+'.v'
        V, Fc = np.fromfile(path, '<f4').reshape(-1, 3), np.fromfile(d+layer+'.f', '<u4').reshape(-1, 3)
        for q in json.load(open(d+layer+'.json')):
            m = man[q['id']]
            if layer == 'nerves' and not brain(m): continue
            P[q['id']] = (m, V[q['v'][0]:sum(q['v'])].astype('f8'), Fc[q['f'][0]:sum(q['f'])])
    c = np.mean([v.mean(0) for m, v, _ in P.values() if m['layer'] == 'nerves'], 0); P = {i: (m, c+(v-c)*.965 if m['layer'] == 'nerves' else v, f) for i, (m, v, f) in P.items()}     # clear of the inner skull once resized
    J = joints(P); o = (J['hip.l']+J['hip.r'])/2
    return {i: (m, v-o, f) for i, (m, v, f) in P.items()}, {k: v-o for k, v in J.items()}

BRAIN = re.compile(r'gyrus|lobule|cuneus|cerebell|^pons|medulla-oblongata|midbrain|tectum|mesenceph|eyeball|occipital-pole|temporal-pole|frontal-pole|insula|operculum|orbital-part|triangular-part|opercular-part')
def brain(m): return bool(BRAIN.search(m['slug'])) and 'Brain' in m['group']

def seg(m):
    s, side = m['slug'], m.get('side')
    if m['layer'] == 'nerves': return 'head'
    r = m.get('region')
    if re.search('hyoid|cartilage$', s) and (r == 'Neck' or s == 'hyoid-bone') or r == 'Neck': return 'neck'
    if r in ('Head', None): return 'head'
    if r == 'Trunk': return 'trunk'
    if r == 'Upper limb': return ('arm.' if s == 'humerus' else 'fore.' if s in ('radius', 'ulna') else 'hand.')+side
    return ('thigh.' if s in ('femur', 'patella') else 'shank.' if s in ('tibia', 'fibula') else 'foot.')+side

def joints(P):
    J = {}; end = lambda v, top, q: v[(v[:, 1] > np.quantile(v[:, 1], 1-q)) if top else (v[:, 1] < np.quantile(v[:, 1], q))]
    for s, k in (('l', 1), ('r', -1)):
        for bone, name in (('femur', 'hip'), ('humerus', 'shoulder')):
            v = P[f'{bone}.{s}'][1]; t = v[v[:, 1] > v[:, 1].max()-.12*np.ptp(v[:, 1])]; m = t[np.argmin(t[:, 0]*k)]; r = .055*np.ptp(v[:, 1]); near = t[np.linalg.norm(t-(m+[k*r, 0, 0]), axis=1) < 1.35*r]
            J[f'{name}.{s}'] = near.mean(0)
        J['elbow.'+s] = end(P['humerus.'+s][1], 0, .04).mean(0); J['wrist.'+s] = end(P['radius.'+s][1], 0, .04).mean(0)
        J['knee.'+s] = end(P['femur.'+s][1], 0, .04).mean(0); J['ankle.'+s] = end(P['tibia.'+s][1], 0, .06).mean(0)
    J['neck'] = np.r_[P['vertebra-c7'][1].mean(0)]; J['neck'][1] = P['vertebra-c7'][1][:, 1].min()
    a = P['atlas-c1'][1]; J['skull'] = np.array([a[:, 0].mean(), a[:, 1].max(), a[:, 2].mean()]); return J

CHAIN = {'neck': ('trunk', 'neck'), 'head': ('neck', 'skull'), **{f'{c}.{s}': (p if p == 'trunk' else f'{p}.{s}', f'{j}.{s}') for s in 'lr' for c, p, j in
    (('arm', 'trunk', 'shoulder'), ('fore', 'arm', 'elbow'), ('hand', 'fore', 'wrist'), ('thigh', 'trunk', 'hip'), ('shank', 'thigh', 'knee'), ('foot', 'shank', 'ankle'))}}

def rot(x=0, y=0, z=0):
    """degrees; about x (nod), then y, then z"""
    from scipy.spatial.transform import Rotation as R; return R.from_euler('xyz', [x, y, z], degrees=True).as_matrix()

def face(v, J, c):
    """children have a big braincase and a small face: squeeze below the eyes by c, keep the join smooth"""
    if c >= 1: return v
    v = v.copy(); y0 = J['skull'][1]+.035; t = np.clip((y0+.025-v[:, 1])/.05, 0, 1); t = t*t*(3-2*t); front = np.clip((v[:, 2]-J['skull'][2])/.04+.5, 0, 1); w = t*front
    v[:, 1] = np.where(v[:, 1] < y0, y0+(v[:, 1]-y0)*(1-(1-c)*w), v[:, 1]); v[:, 0] *= 1-(1-c)*.5*w; v[:, 2] = J['skull'][2]+(v[:, 2]-J['skull'][2])*(1-(1-c)*.6*w); return v

def pose(sex, S, R={}, c=1., drop=lambda m: False, bend=None, tw=lambda v: v, growth=False):
    """S: segment kind -> (sx, sy, sz); R: segment -> rotation relative to its parent; bend: curls the trunk forward (degrees over its length); tw: reshapes the trunk first."""
    P, J = adult(sex, growth=growth); sc = lambda s: np.array(S[s.split('.')[0]]); T = {'trunk': (np.eye(3), np.zeros(3), np.zeros(3))}; L = J['neck'][1]*S['trunk'][1]
    def curl(p):
        """trunk points onto an arc, spine length preserved"""
        if not bend: return p, np.eye(3)[None].repeat(len(p), 0)
        k = np.radians(bend)/L; s = np.clip(p[:, 1], 0, L); a = k*s; ex = p[:, 1]-s; z0 = -.03*S['trunk'][2]/.4*.4; z = p[:, 2]-z0
        cy, cz = np.sin(a)/k, (1-np.cos(a))/k; o = np.stack([p[:, 0], cy+ex*np.cos(a)-z*np.sin(a), z0+cz+ex*np.sin(a)+z*np.cos(a)], 1); M = np.zeros((len(p), 3, 3)); M[:, 0, 0] = 1; M[:, 1, 1] = M[:, 2, 2] = np.cos(a); M[:, 1, 2] = -np.sin(a); M[:, 2, 1] = np.sin(a); return o, M
    def place(s, v):
        if s == 'trunk': v = tw(v)
        A, new, old = T[s]; q = (v-old)*sc(s)
        if s == 'trunk': return curl(q)[0]
        return new+q@A.T
    for s, (p, j) in CHAIN.items():
        if p == 'trunk': q = tw(J[j][None])*sc('trunk'); n, M = curl(q); n, base = n[0], M[0] if s == 'neck' or 'arm' in s else np.eye(3)
        else: n, base = place(p, J[j][None])[0], T[p][0]
        T[s] = (base@np.asarray(R.get(s, np.eye(3))), n, J[j])
    out = {i: (m, place(seg(m), face(v, J, c) if seg(m) == 'head' else v), f) for i, (m, v, f) in P.items() if not drop(m)}
    return out, {'place': place, 'T': T, 'curl': curl}

def outline(parts, r, extra=None, k=.22, n=240, smooth=2.6, apart=False):
    """plain, featureless body shape: a smooth skin at distance r(segment) around the bones (and organs). Nothing else is drawn on it."""
    by = C.defaultdict(list)
    size = max(np.ptp(np.concatenate([v for _, v, _ in parts.values()]), 0)); rng = np.random.default_rng(1)
    for m, v, f in parts.values():     # surface points, not mesh corners: sparse corners would leave dimples
        t = v[f]; c = np.cross(t[:, 1]-t[:, 0], t[:, 2]-t[:, 0]); ar = np.linalg.norm(c, axis=1); q = min(200000, int(ar.sum()/2/(size/n)**2*4)+50); i = rng.choice(len(t), q, p=ar/ar.sum()); u = rng.random((q, 2)); u = np.where(u.sum(1, keepdims=True) > 1, 1-u, u)
        by['trunk' if seg(m) == 'neck' else seg(m)].append(np.concatenate([v[np.unique(f)], t[i, 0]+(t[i, 1]-t[i, 0])*u[:, :1]+(t[i, 2]-t[i, 0])*u[:, 1:]]))
    if extra is not None: by['trunk'].append(extra)
    A = np.concatenate([q for l in by.values() for q in l]); R = max(r.values()); lo, hi = A.min(0)-2*R, A.max(0)+2*R; d = (hi-lo).max()/n; sh = np.ceil((hi-lo)/d).astype(int); acc = np.zeros(sh, 'f4'); K = k*np.mean(list(r.values()))
    # apart: each limb blends into the trunk but never into another limb, so legs and arms do not web together
    limb = lambda s: ('arm.' if s.split('.')[0] in ('arm', 'fore', 'hand') else 'leg.')+s.split('.')[1] if apart and '.' in s else 'core'
    accs = C.defaultdict(lambda: np.zeros(sh, 'f4'))
    for s, l in by.items():
        g = np.ones(sh, bool); g[tuple(np.floor((np.concatenate(l)-lo)/d).astype(int).T)] = False; accs[limb(s)] += np.exp(-np.clip((edt(g).astype('f4')*d-r[s.split('.')[0]])/K, -12, 30))
    core = accs.pop('core', acc); F_ = np.min([-np.log(core+a+1e-12)*K for a in accs.values()] or [-np.log(core+1e-12)*K], 0); solid = F_ < 0; L = label(~solid); solid = L != L[0, 0, 0]; F_ = np.maximum(np.where(solid, np.minimum(F_, -d*.6), F_), -2.5*np.mean(list(r.values()))); F_ = gaussian_filter(F_, smooth)
    v, f, _, _ = marching_cubes(F_, 0); return lo+(v+.5)*d, f

def add(b, i, m, v, f, layer=None, **k):
    """into a Body, which stores Z up"""
    keep = {q: m[q] for q in ('latin',) if q in m}; b.add(m['name'], m.get('side'), layer or m['layer'], np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1), f, m['group'], m.get('region'), src=m['src'], system=m['system'], col=m['color'], extra=keep | k)

if __name__ == '__main__':
    for sex in ('male', 'female'):
        P, J = adult(sex); one = dict.fromkeys(('trunk', 'neck', 'head', 'arm', 'fore', 'hand', 'thigh', 'shank', 'foot'), (1, 1, 1)); Q, _ = pose(sex, one)
        assert all(np.allclose(Q[i][1], P[i][1]) for i in P), 'unit pose must change nothing'
        y = lambda pat, f: f(v[:, 1].min() if f is min else v[:, 1].max() for i, (m, v, _) in P.items() if re.search(pat, i)); top, bot = y('parietal', max), y('calcaneus', min)
        print(sex, len(P), C.Counter(seg(m).split('.')[0] for m, _, _ in P.values()), 'height %.3f sitting %.3f head %.3f' % (top-bot, top-y('hip-bone', min), top-y('mandible', min))); print({k: v.round(3).tolist() for k, v in J.items() if not k.endswith('.r')}); print(sorted({m['slug'] for m, _, _ in P.values() if m['layer'] == 'nerves'}))
