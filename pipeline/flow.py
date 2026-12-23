"""Flow paths for the adult bodies: blood in every vessel, through the heart, lymph to the neck veins, and the fluid around the brain.
Also draws the main lymph ducts, which the source models lack, into the lymph layer.
flow.py [male|female]  ->  raw/build/<sex>/lymph.* (ducts added), public/data/<sex>/flow.json
Directions follow rules, not measurement: arteries run away from the heart, veins towards it; see RULES below."""
import json, re, sys, numpy as np, trimesh
from scipy.spatial import cKDTree
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import minimum_spanning_tree, dijkstra
from common import ROOT

DUCTS = {'thoracic-duct': 'Thoracic duct', 'cisterna-chyli': 'Cisterna chyli', 'right-lymphatic-duct': 'Right lymphatic duct'}

def layer(d, l):
    V, F = np.fromfile(d+l+'.v', '<f4').reshape(-1, 3).astype('f8'), np.fromfile(d+l+'.f', '<u4').reshape(-1, 3)
    return {q['id']: (V[q['v'][0]:sum(q['v'])], F[q['f'][0]:sum(q['f'])]) for q in json.load(open(d+l+'.json'))}

def radius(V, F):
    """Of a tube: area 2 pi r L and volume pi r^2 L give r = 2 V / A."""
    m = trimesh.Trimesh(V, F, process=False); ext = np.ptp(V, 0).max(); r = 2*abs(m.volume)/max(m.area, 1e-12)
    return r if 1e-4 < r < ext/2 else ext/8

def line(V, r, step=None):
    """Centre line of a tube: pull points to the middle, then take the longest path through them."""
    P = V[::max(1, len(V)//3000)].copy(); t = cKDTree(V)
    for _ in range(6): P = np.array([V[j].mean(0) for j in t.query_ball_point(P, 1.6*r)])
    g = np.unique(np.round(P/(.7*r)), axis=0, return_index=True)[1]; P = P[g]
    if len(P) < 3: return P
    k = min(8, len(P)-1); dd, jj = cKDTree(P).query(P, k+1); n = len(P)
    W = minimum_spanning_tree(coo_matrix((dd[:, 1:].ravel()+1e-9, (np.repeat(np.arange(n), k), jj[:, 1:].ravel())), (n, n)).tocsr())
    a = np.nanargmax(np.where(np.isinf(x := dijkstra(W, directed=False, indices=0)), -1, x)); da, pr = dijkstra(W, directed=False, indices=a, return_predecessors=True)
    b = np.nanargmax(np.where(np.isinf(da), -1, da)); path = [b]
    while path[-1] != a: path.append(pr[path[-1]])
    L = P[path]
    if len(L) > 4: L = np.concatenate([L[:1], (L[:-2]+L[1:-1]+L[2:])/3, L[-1:]])
    return resample(L, step or max(r, .002))

def resample(L, step):
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(L, axis=0), axis=1))]
    if s[-1] < 1e-9: return L[:1]
    u = np.linspace(0, s[-1], max(2, int(s[-1]/step)+1))
    return np.stack([np.interp(u, s, L[:, i]) for i in range(3)], 1)

def orient(L, outward, at):
    """Run away from `at` (outward) or towards it."""
    near0 = np.linalg.norm(L[0]-at) < np.linalg.norm(L[-1]-at)
    return L if near0 == outward else L[::-1]

def trace(lines, seeds, outward):
    """Tubes that touch are linked. From the seeds ({id: entry point of its line}), each tube reached runs away from (outward) or towards
    the tube it was reached from. Lines in `lines` ({id: (line, radius)}) are turned in place. Returns {id: (parent id, index in its line)}."""
    ids = list(lines); P = np.vstack([lines[i][0] for i in ids]); lab = np.repeat(np.arange(len(ids)), [len(lines[i][0]) for i in ids]); tree = cKDTree(P); R = np.array([lines[i][1] for i in ids])
    nb = [set() for _ in ids]
    for n, i in enumerate(ids):
        L, r = lines[i]
        for e in (L[0], L[-1]):
            q = np.array(tree.query_ball_point(e, r+.02), int); q = q[lab[q] != n]
            for j in set(lab[q[np.linalg.norm(P[q]-e, axis=1) < r+R[lab[q]]+.006]]): nb[n].add(j); nb[j].add(n)
    par, todo = {}, []
    for n, i in enumerate(ids):
        if i in seeds: L = lines[i][0]; lines[i] = (orient(L, outward, seeds[i](L)), lines[i][1]); par[n] = None; todo.append(n)
    while todo:
        nxt = []
        for n in todo:
            for j in nb[n]:
                if j in par: continue
                par[j] = n; Lp, L = lines[ids[n]][0], lines[ids[j]][0]; d0, d1 = (np.linalg.norm(Lp-q, axis=1).min() for q in (L[0], L[-1]))
                lines[ids[j]] = (orient(L, outward, L[0] if d0 < d1 else L[-1]), lines[ids[j]][1]); nxt.append(j)
        todo = nxt
    out = {}
    for j, n in par.items():
        if n is None: out[ids[j]] = (None, 0); continue
        L, Lp = lines[ids[j]][0], lines[ids[n]][0]; end = L[0] if outward else L[-1]
        out[ids[j]] = (ids[n], int(np.argmin(np.linalg.norm(Lp-end, axis=1))))
    return out

def kind(name):
    n = name.lower()
    if re.search(r'\bvein|vena|sinus\b|venous', n): return 'v'
    if re.search(r'arter|aorta|\btrunk\b|arch\b', n): return 'a'

def tube(L, r, sides=10):
    """A closed tube along a line, for the ducts."""
    t = np.gradient(L, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); a = np.cross(t, [1, 0, 0]); a[np.linalg.norm(a, axis=1) < .1] = np.cross(t, [0, 0, 1])[np.linalg.norm(a, axis=1) < .1]
    a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(t, a); w = np.linspace(0, 2*np.pi, sides, endpoint=False); R = np.broadcast_to(r, len(L))[:, None, None]
    V = (L[:, None]+R*(np.cos(w)[None, :, None]*a[:, None]+np.sin(w)[None, :, None]*b[:, None])).reshape(-1, 3); n = len(L); F = []
    for i in range(n-1):
        for j in range(sides):
            p, q = i*sides+j, i*sides+(j+1) % sides; F += [[p, q, p+sides], [q, q+sides, p+sides]]
    V = np.vstack([V, L[0], L[-1]]); c0, c1 = len(V)-2, len(V)-1
    F += [[c0, (j+1) % sides, j] for j in range(sides)]+[[c1, (n-1)*sides+j, (n-1)*sides+(j+1) % sides] for j in range(sides)]
    return V, np.array(F, 'u4')

def run(sex):
    d = f'{ROOT}/raw/build/{sex}/'; man = {p['id']: p for p in json.load(open(d+'manifest-parts.json', encoding='utf8'))}
    ves, nrv, bon, org, lym = (layer(d, l) for l in ('vessels', 'nerves', 'bones', 'organs', 'lymph'))
    allp = {**ves, **nrv, **bon, **org}; mid = lambda i: allp[i][0].mean(0)
    paths, lines = [], {}
    heart = (mid('left-ventricle')+mid('right-ventricle'))/2
    import os, pickle; cache = d+'flow-lines.pkl'
    if os.path.exists(cache) and os.path.getmtime(cache) > os.path.getmtime(d+'vessels.v'): lines = pickle.load(open(cache, 'rb'))
    else:
        for i, (V, F) in ves.items():
            k = kind(man[i]['name'])
            if not k or len(V) < 12: continue
            r = radius(V, F); L = line(V, r); lines[i] = (L, r, k)
        pickle.dump(lines, open(cache, 'wb'))
    # ---- RULES: which way blood runs in each vessel. Vessels that touch are linked; arteries are traced out from the aortic root and the
    # pulmonary trunk, veins back to the venae cavae, the coronary sinus, the pulmonary veins and the portal vein. Each vessel starts (arteries)
    # or ends (veins) at the end that touches the vessel it was reached from. Vessels joined to nothing run away from or towards the heart.
    asc = lines['ascending-aorta'][0]; root = asc[np.argmin(asc[:, 1])]; ra, la, liver = mid('right-atrium'), mid('left-atrium'), mid('liver')
    lowest, highest = (lambda L: L[np.argmin(L[:, 1])]), (lambda L: L[np.argmax(L[:, 1])])
    seeds = {'a': {'ascending-aorta': lowest, 'pulmonary-trunk': lowest},
             'v': {'superior-vena-cava': lowest, 'inferior-vena-cava-thoracic-part': highest, 'coronary-sinus': lambda L: L[np.argmin(np.linalg.norm(L-ra, axis=1))],
                   'hepatic-portal-vein': lambda L: L[np.argmin(np.linalg.norm(L-liver, axis=1))], 'hepatic-veins': highest,
                   **{j: (lambda L: L[np.argmin(np.linalg.norm(L-la, axis=1))]) for j in lines if j.endswith('pulmonary-vein')}}}
    for k in 'av':
        sub = {i: lines[i][:2] for i in lines if lines[i][2] == k}; par = trace(sub, seeds[k], k == 'a')
        for i, (L, r) in sub.items(): lines[i] = (L if i in par else orient(L, k == 'a', heart), r, k)
        print(sex, k, len(par), 'of', len(sub), 'traced from the heart')
    for i, (L, r, k) in lines.items(): paths.append(dict(k=k, id=i, r=r, p=L))
    # ---- Through the heart: veins to right atrium, to right ventricle, to the lungs; lungs to left atrium, to left ventricle, to the aorta.
    cen = lambda pat: np.mean([mid(j) for j in allp if re.fullmatch(pat, j)], 0)
    tric, pulv, mitral = cen(r'.*leaflet-of-right-atrioventricular-valve'), cen(r'.*leaflet-of-pulmonary-valve'), cen(r'.*leaflet-of-left-atrioventricular-valve')
    pt = lines['pulmonary-trunk'][0]; lv, rv, la = mid('left-ventricle'), mid('right-ventricle'), mid('left-atrium')
    smooth = lambda *Q: resample(np.array(Q), .003)
    for v in ('superior-vena-cava', 'inferior-vena-cava-thoracic-part'): paths.append(dict(k='v', r=.008, p=smooth(lines[v][0][-1], ra)))
    paths.append(dict(k='v', r=.01, p=smooth(ra, tric, rv, pulv, pt[0])))
    for v in [j for j in lines if j.endswith('pulmonary-vein')]: paths.append(dict(k='a', r=.006, p=smooth(lines[v][0][-1], la)))
    paths.append(dict(k='a', r=.01, p=smooth(la, mitral, lv, root)))
    # Lungs: from the ends of the pulmonary arteries across to the pulmonary veins, as through the capillaries.
    for s in ('left', 'right'):
        A = lines[f'{s}-pulmonary-artery'][0][-1]
        for v in [j for j in lines if j.startswith(s) and j.endswith('pulmonary-vein')]: paths.append(dict(k='c', r=.004, p=smooth(A, (A+lines[v][0][0])/2, lines[v][0][0])))
    # ---- Lymph: ducts drawn from published anatomy, then each node drains towards them.
    ijv = {s: lines[f'internal-jugular-vein.{s}'][0] for s in 'lr'}
    sub = {s: lines[f'{"left" if s == "l" else "right"}-subclavian-vein'][0] for s in 'lr'}
    angle = {}
    for s in 'lr':
        dd, jj = cKDTree(sub[s]).query(ijv[s]); angle[s] = (ijv[s][np.argmin(dd)]+sub[s][jj[np.argmin(dd)]])/2
    body = lambda v: (lambda V: V[(np.abs(V[:, 0]-V[:, 0].mean()) < .012)])(bon[f'vertebra-{v}'][0])
    front = lambda v: (lambda B: np.array([B[:, 0].mean(), B[:, 1].mean(), B[:, 2].max()]))(body(v))
    aorta = np.vstack([lines['thoracic-aorta'][0], lines['abdominal-aorta'][0]]); az = lines['azygos-vein'][0]
    at = lambda C, y: C[np.argmin(np.abs(C[:, 1]-y))]
    cc = [front('l2')+[-.008, 0, .002], front('l1')+[-.008, 0, .002]]
    duct = [cc[-1]]
    for v in ('t12', 't11', 't10', 't9', 't8', 't7', 't6', 't5'):
        f = front(v); m = (at(aorta, f[1])+at(az, f[1]))/2; duct.append(np.array([m[0], f[1], f[2]+.004]))
    for v, dx in (('t4', .004), ('t3', .008), ('t2', .011), ('t1', .014), ('c7', .02)): f = front(v); duct.append(f+[dx, 0, .006])
    top = angle['l']; duct += [np.array([top[0]-.012, top[1]+.025, top[2]-.01]), top]
    duct = resample(np.array(duct), .004); duct = np.array([duct[:, i] for i in range(3)]).T
    from scipy.ndimage import gaussian_filter1d
    duct = gaussian_filter1d(duct, 2, axis=0, mode='nearest'); duct[-1] = top
    cis = resample(np.array(cc[::-1][::-1]), .002); rld = resample(np.array([angle['r']+[.006, -.014, -.004], angle['r']]), .002)
    drawn = {'thoracic-duct': (duct, .0015), 'cisterna-chyli': (cis, .004), 'right-lymphatic-duct': (rld, .0015)}
    paths += [dict(k='l', id=i, r=r, p=L) for i, (L, r) in drawn.items()]
    # Nodes: a tree of short hops, each node draining to its neighbour nearest the duct ends.
    nodes = [i for i in lym if i not in DUCTS]; N = np.array([lym[i][0].mean(0) for i in nodes]); T = np.vstack([duct, cis, rld]); n = len(N)
    X = np.vstack([N, T]); dd, jj = cKDTree(X).query(X, 7); rows, cols, w = [], [], []
    for a_ in range(len(X)):
        for dist, b_ in zip(dd[a_, 1:], jj[a_, 1:]):
            if dist < .09: rows.append(a_); cols.append(b_); w.append(dist+1e-9)
    G = coo_matrix((w, (rows, cols)), (len(X), len(X))).tocsr(); G = G.maximum(G.T)
    ends = n+np.array([len(duct)-1, len(duct)+len(cis)+len(rld)-1]); dist, pred, src = dijkstra(G, indices=ends, min_only=True, return_predecessors=True)
    for a_ in range(n):
        b_ = pred[a_]
        if b_ < 0: continue
        paths.append(dict(k='l', r=.002, p=resample(np.array([X[a_], X[b_]]), .004)))
    # ---- Brain fluid: made in the choroid plexus, through the ventricles, out around the brain and cord, back into the blood at the top.
    V3, aq, V4 = mid('third-ventricle'), line(*nrv['aqueduct-of-midbrain'][:1], .001), mid('fourth-ventricle')
    if np.linalg.norm(aq[0]-V3) > np.linalg.norm(aq[-1]-V3): aq = aq[::-1]
    for s in 'lr':
        Lv = nrv[f'lateral-ventricle.{s}'][0]; c = line(Lv, radius(*nrv[f'lateral-ventricle.{s}']))
        if np.linalg.norm(c[0]-V3) < np.linalg.norm(c[-1]-V3): c = c[::-1]
        paths.append(dict(k='f', r=.003, p=np.vstack([mid(f'choroid-plexus.{s}'), c, resample(np.array([c[-1], V3]), .003)])))
    W4 = nrv['fourth-ventricle'][0]; out = W4[np.argmin(W4[:, 1]-W4[:, 2])]; magna = out+[0, -.008, -.01]
    paths.append(dict(k='f', r=.002, p=np.vstack([resample(np.array([V3, aq[0]]), .002), aq, resample(np.array([aq[-1], V4, out, magna]), .003)])))
    brain = np.vstack([nrv[i][0] for i in nrv if 'Brain' in man[i].get('group', []) and 'Cerebrum' in man[i].get('group', [])]); cx = brain[:, 0].mean()
    sl = brain[np.abs(brain[:, 0]-cx) < .006]; C = sl.mean(0); ang = np.arctan2(sl[:, 2]-C[2], sl[:, 1]-C[1]); rim = []
    sss = lines['superior-sagittal-sinus'][0]
    for a_ in np.linspace(-2.6, .6, 40):
        s_ = sl[np.abs(ang-a_) < .06]
        if len(s_): p = s_[np.argmax(np.linalg.norm(s_[:, 1:]-C[1:], axis=1))]; rim.append(C+(p-C)*1.04)
    rim = np.array(rim); rim[:, 0] = cx
    paths.append(dict(k='f', r=.002, p=resample(np.vstack([magna, rim, at(sss, rim[-1][1])]), .004)))
    cord = line(nrv['white-matter-of-spinal-cord'][0], radius(*nrv['white-matter-of-spinal-cord']), .004); cord = cord[np.argsort(-cord[:, 1])]
    paths.append(dict(k='f', r=.002, p=resample(np.vstack([magna, cord-[0, 0, .006]]), .006)))
    # ---- Write: ducts into the lymph layer, paths for the viewer.
    keep = {i: lym[i] for i in lym if i not in DUCTS}; V, F, J, off = [], [], [], 0
    for i, (v, f) in list(keep.items())+[(i, tube(L, r)) for i, (L, r) in drawn.items()]:
        J.append(dict(id=i, size=float(np.linalg.norm(np.ptp(v, 0))), v=[off, len(v)], f=[sum(len(x) for x in F), len(f)])); V.append(v); F.append(f); off += len(v)
    np.vstack(V).astype('<f4').tofile(d+'lymph.v'); np.vstack(F).astype('<u4').tofile(d+'lymph.f'); json.dump(J, open(d+'lymph.json', 'w'))
    parts = [p for p in man.values() if p['id'] not in DUCTS]
    for i, (L, r) in drawn.items():
        v = tube(L, r)[0]; parts.append(dict(id=i, slug=i, name=DUCTS[i], layer='lymph', system='lymphatic', group=['Lymphatic system', 'Lymphatic ducts'], color='#9fc27a', src='Drawn from published anatomy', box=[round(float(x), 5) for x in (*v.min(0), *v.max(0))]))
    json.dump(parts, open(d+'manifest-parts.json', 'w', encoding='utf8'), ensure_ascii=False)
    out = dict(paths=[dict(k=p['k'], **({'id': p['id']} if 'id' in p else {}), r=round(p['r']*1000, 1), p=np.round(np.asarray(p['p'])*1000).astype(int).ravel().tolist()) for p in paths if len(p['p']) > 1])
    json.dump(out, open(f'{ROOT}/public/data/{sex}/flow.json', 'w'), separators=(',', ':'))
    import collections; print(sex, len(out['paths']), 'paths', collections.Counter(p['k'] for p in out['paths']), sum(len(p['p']) for p in out['paths'])//3, 'points')

if __name__ == '__main__':
    import concurrent.futures as cf
    with cf.ProcessPoolExecutor(2) as ex: list(ex.map(run, sys.argv[1:] or ['male', 'female']))
