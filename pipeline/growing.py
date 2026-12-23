"""Growing up: a child's own scanned organs inside a named skeleton brought to that child's trunk and to the median body size for the age.
growing.py 5y-m ...  ->  raw/build/<stage>/"""
from rig import *
from children import mesh, PART, STAGE, ORG
import pydicom
from scipy.optimize import least_squares, brentq
from scipy.spatial.transform import Rotation
# stature, sitting height / stature, head circumference (m): WHO growth standards 0-5 y and reference 5-19 y, medians; last value: how small the face still is
NORM = {'0y-m': (.499, .67, .345, .75), '0y-f': (.491, .67, .339, .75), '1y-m': (.757, .63, .461, .83), '1y-f': (.740, .63, .449, .83), '5y-m': (1.100, .56, .507, .87), '5y-f': (1.094, .56, .499, .87),
        '10y-m': (1.378, .53, .525, .93), '10y-f': (1.386, .53, .520, .93), '15y-m': (1.690, .515, .555, .98), '15y-f': (1.617, .525, .540, .98)}
# legs and arms turned a little away from the body, so the outlines around them, thick on a small child, keep apart
SPREAD = {f'{l}.{s}': Rotation.from_euler('z', a*k, degrees=True).as_matrix() for l, a in (('thigh', 7), ('arm', 7)) for s, k in (('l', 1), ('r', -1))}
HC = {'m': .57, 'f': .55}; ARM = {'0y': .93, '1y': .94, '5y': .96, '10y': .98, '15y': 1.}
FAT = {'0y': (.013, .0085), '1y': (.019, .012), '5y': (.026, .018), '10y': (.030, .022), '15y': (.034, .026)}     # outline distance: trunk and head, limbs
# teeth not yet through and bones still wholly cartilage at each age (usual X-ray ages of appearance)
LATE = {'0y': r'tooth|premolar|canine|incisor|patella|sesamoid|sinus-of-(frontal|sphenoid)|cells-of-ethmoid|capitate|hamate|lunate|triquetrum|scaphoid|trapez|pisiform|navicular|cuneiform',
        '1y': r'molar|canine|patella|sesamoid|sinus-of-(frontal|sphenoid)|lunate|triquetrum|scaphoid|trapez|pisiform|navicular|(medial|intermediate)-cuneiform',
        '5y': r'molar-tooth|sesamoid|sinus-of-frontal|trapezoid|pisiform', '10y': r'second-molar|sesamoid', '15y': r'$^'}
def milk(m, a):
    """up to the sixth year the teeth are milk teeth; the two premolar places hold milk molars"""
    s = m['slug']
    if a not in ('1y', '5y') or not re.search('premolar|canine|incisor', s): return m
    n = m['name'].replace('first premolar', 'first milk molar').replace('second premolar', 'second milk molar').replace('canine', 'milk canine').replace('medial incisor', 'central milk incisor').replace('lateral incisor', 'lateral milk incisor')
    return {k: v for k, v in m.items() if k != 'latin'} | dict(name=n)

def fit(sex, bones, heads):
    """trunk skeleton -> scanned bones: scale per axis, nod, shift. Robust, both ways, so a rib cannot slide past its neighbour unnoticed."""
    P, J = adult(sex, growth=True); rng = np.random.default_rng(0)
    A = np.concatenate([v[rng.choice(len(v), min(len(v), 260), 0)] for i, (m, v, _) in P.items() if seg(m) == 'trunk' and not re.search('clavicle|scapula|cartilage', i)]); B = bones[rng.choice(len(bones), 6000, 0)]
    h = np.array(heads); o = h.mean(0); w = np.linalg.norm(h[0]-h[1])/np.linalg.norm(J['hip.l']-J['hip.r']); top, bot = B[:, 1].max()-.01, B[:, 1].min()+.01; tb = cKDTree(B)
    f = lambda p, a: (a*p[:3])@rot(p[3]).T+o+p[4:7]*.1
    def res(p):
        a = f(p, A); a = a[(a[:, 1] < top) & (a[:, 1] > bot)]; d1 = tb.query(a)[0]; d2 = cKDTree(f(p, A)).query(B[::3])[0]; q = np.linspace(0, 1, 1500)
        return np.r_[np.quantile(d1, q*.9), np.quantile(d2, q*.75), 3*(p[4:7]*.1)]*100
    best = min((least_squares(res, [w, w*g, w, 0, 0, 0, 0], loss='soft_l1', diff_step=3e-3, max_nfev=25) for g in (.85, .95, 1.05, 1.18)), key=lambda r: r.cost); p = best.x
    # then a gentle bend on a coarse lattice, so the ribcage follows this child's chest
    inv = lambda q: ((q-o-p[4:7]*.1)@rot(p[3]))/p[:3]; Bc = inv(B); lo, hi = A.min(0), A.max(0); G = np.stack(np.meshgrid(*[np.linspace(lo[i], hi[i], n) for i, n in enumerate((4, 6, 3))], indexing='ij'), -1).reshape(-1, 3); s2 = 2*.13**2
    K = lambda v: np.exp(-((v[:, None]-G)**2).sum(-1)/s2); W = np.zeros((len(G), 3)); KA = K(A); t0, b0 = Bc[:, 1].max()-.02, Bc[:, 1].min()+.02; tB = cKDTree(Bc)
    for it in range(25):
        a = A+KA@W; k = (a[:, 1] < t0) & (a[:, 1] > b0); d, j = tB.query(a); k &= d < np.quantile(d[k], .9); d2, j2 = cKDTree(a).query(Bc); k2 = d2 < np.quantile(d2, .8)
        M = np.concatenate([KA[k], KA[j2[k2]]]); y = np.concatenate([Bc[j[k]]-A[k], Bc[k2]-A[j2[k2]]]); lam = 60*.85**it+4; W = np.linalg.solve(M.T@M+lam*np.eye(len(G)), M.T@y)
    return p, o, float(np.median(d2))*1000, lambda v: v+np.concatenate([K(q)@W for q in np.array_split(v, len(v)//20000+1)])

def scan(st):
    a, x = st.split('-'); src = STAGE[st]; ds = pydicom.dcmread(f'{ORG}/{src}.dcm'); N = {q.ROINumber: q.ROIName for q in ds.StructureSetROISequence}; G, heads = {}, {}
    for q in ds.ROIContourSequence:
        n = N[q.ReferencedROINumber]
        if 'ContourSequence' not in q or not (n in PART or n.startswith('Femoral')) or n == 'UteroCervix' and (x == 'm') or n == 'Prostate' and x == 'f': continue
        sl = {}
        for c in q.ContourSequence: p = np.array(c.ContourData, 'f8').reshape(-1, 3); len(p) > 2 and sl.setdefault(round(p[0, 2], 2), []).append(p[:, :2])
        if n.startswith('Femoral'): z = np.array(list(sl)); xy = np.concatenate([p for l in sl.values() for p in l]).mean(0); heads[n] = np.array([xy[0], z.mean(), -xy[1]])/1e3; continue
        if len(sl) > 2: v, f = mesh(sl, 1.2 if n == 'Bones' or a in ('10y', '15y') else .9); G[n] = (np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)/1e3, f)
    return G, sorted(heads.values(), key=lambda h: -h[0])

def build(st):
    a, x = st.split('-'); sex = {'m': 'male', 'f': 'female'}[x]; G, heads = scan(st); P, J = adult(sex, growth=True); p, o, err, tw = fit(sex, G['Bones'][0], heads); D = np.array(p[:3]); H, shr, hc, small = NORM[st]; hs = hc/HC[x]; late = re.compile(LATE[a])
    lows = lambda Q, pat: min(v[:, 1].min() for i, (m, v, _) in Q.items() if re.search(pat, i)); tops = lambda Q: max(v[:, 1].max() for i, (m, v, _) in Q.items() if 'parietal' in i)
    def body(k, leg, arm):
        T = D*k; t = k*D.mean(); th = 1.08; n = (T+hs)/2
        return pose(sex, dict(trunk=T, neck=(n[0], n[1]*.9, n[2]), head=(hs,)*3, arm=(arm*th, arm, arm*th), fore=(arm*th, arm, arm*th), hand=(arm,)*3, thigh=(leg*th, leg, leg*th), shank=(leg*th, leg, leg*th), foot=(leg,)*3), R=SPREAD, c=small, drop=lambda m: bool(late.search(m['slug'])), tw=tw, growth=True)[0]
    sit = lambda k: (lambda Q: tops(Q)-lows(Q, 'hip-bone'))(body(k, 1, 1))-H*shr; k0, k1 = sit(.5), sit(1.5); k = .5-k0/(k1-k0); Q1 = body(k, 1., 1.); hip = tops(Q1)-H; leg = hip/lows(Q1, 'calcaneus'); arm = ARM[a]*H/(tops(P)-lows(P, 'calcaneus'))
    Q = body(k, leg, arm); b = Body(); R = rot(p[3]); O = {n: (((v-o-p[4:7]*.1)@R)*k, f) for n, (v, f) in G.items() if n != 'Bones'}
    top = tops(Q)-H
    for i, (m, v, f) in Q.items(): add(b, i, milk(m, a), v-[0, top, 0], f)
    for n, (v, f) in O.items(): nm, side, layer, system, g, col = PART[n]; v = v-[0, top, 0]; b.add(nm, side, layer, np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1), f, g, 'Trunk', src='Pediatric-CT-SEG', system=system, col=col)
    t, l = FAT[a]; v, f = outline(Q, dict(trunk=t, neck=t, head=t*.8, arm=l*1.1, fore=l*1.05, hand=l*.9, thigh=l*1.5, shank=l*1.2, foot=l*.85), np.concatenate([v for v, _ in O.values()]), apart=True); v = v-[0, top, 0]
    b.add('Body outline', None, 'outline', np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1), f, [], src='derived', system='outline', col='#c9b8a8'); b.write(st)
    return st, f'fit {err:.1f} mm, trunk scale {np.round(D, 2)}, normalised x{k:.2f}, leg {leg:.2f}, arm {arm:.2f}'

if __name__ == '__main__':
    import concurrent.futures as F
    with F.ProcessPoolExecutor(4) as ex:
        for r in ex.map(build, sys.argv[1:] or NORM): print(*r, flush=True)
