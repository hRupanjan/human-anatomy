"""How each stage of life turns into the next: an affine map per part, plus a target for every point of the body's surface.
Bones and brain at all ages are the same adult meshes resized, so their maps are fitted point to point. Organs come from different children, so theirs match size and place.
morph.py  ->  public/data/<stage>/morph.json, raw/build/<stage>/<surface>.t   (then pack that layer again)"""
import sys, json, numpy as np
from scipy.spatial import cKDTree
from common import ROOT
AGES = ['0y', '1y', '5y', '10y', '15y']; WEEKS = ['w12', 'w16', 'w20', 'w28', 'w36']
PAIRS = [(f'{a}-{x}', f'{b}-{x}' if b else {'m': 'male', 'f': 'female'}[x]) for x in 'mf' for a, b in zip(AGES, AGES[1:]+[None])]+list(zip(WEEKS, WEEKS[1:]))

def load(st, layers):
    P = {}
    for l in layers:
        d = f'{ROOT}/raw/build/{st}/{l}'
        try: J = json.load(open(d+'.json'))
        except FileNotFoundError: continue
        V, F = np.fromfile(d+'.v', '<f4').reshape(-1, 3), np.fromfile(d+'.f', '<u4').reshape(-1, 3)
        for q in J: P[q['id']] = (V[q['v'][0]:sum(q['v'])].astype('f8'), F[q['f'][0]:sum(q['f'])])
    return P

def affine(a, b):
    m, n = a.mean(0), b.mean(0); s = np.ptp(a, 0).max(); A = (a-m)/s; W = np.linalg.solve(A.T@A+1e-7*len(A)*np.eye(3), A.T@(b-n)).T/s
    return np.c_[W, n-W@m]
def box(a, b):
    q = lambda v: np.quantile(v, [.03, .97], 0); (l, h), (L, H) = q(a), q(b); s = np.clip((H-L)/(h-l), .4, 2.5); return np.c_[np.diag(s), (L+H)/2-s*(l+h)/2]
def normals(v, f):
    c = np.cross(v[f[:, 1]]-v[f[:, 0]], v[f[:, 2]]-v[f[:, 0]]); n = np.zeros_like(v)
    for k in range(3): np.add.at(n, f[:, k], c)
    return n/np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]

def carry(p, pts, ids, M, scale):
    """move points along with the bones around them"""
    d, j = cKDTree(pts).query(p, 40); w = np.exp(-((d-d[:, :1])/scale)); w /= w.sum(1, keepdims=True); m = M[ids[j]]
    return np.einsum('nk,nkij,nkj->ni', w, m[..., :3], np.broadcast_to(p[:, None], (len(p), 40, 3)))+np.einsum('nk,nki->ni', w, m[..., 3])

def onto(p, n, v, f, smooth, nb):
    """pull points onto a surface facing the same way, then even the pull out"""
    N = normals(v, f); d, j = cKDTree(v).query(p, 24); ok = (N[j]*n[:, None]).sum(-1) > .35; d = np.where(ok, d, 9); k = d.argmin(1); q = np.arange(len(p)); hit = ok[q, k]; j = j[q, k]
    pull = np.where(hit[:, None], N[j]*((v[j]-p)*N[j]).sum(1, keepdims=True), 0.)
    for _ in range(smooth): pull = .5*pull+.5*pull[nb].mean(1)
    return p+pull, d[q, k][hit]

def run(a, b):
    grown = b in ('male', 'female'); A = load(a, ('bones', 'nerves', 'organs', 'vessels')); B = load(b, ('bones', 'nerves', 'organs', 'vessels')); M, bone, err = {}, [], []; bones = set(load(a, ('bones',)))
    for i, (v, _) in A.items():
        if i not in B: continue
        w = B[i][0]
        if len(w) == len(v) and (i in bones or not grown): M[i] = affine(v, w); err.append(np.linalg.norm(v@M[i][:, :3].T+M[i][:, 3]-w, axis=1).mean()); i in bones and bone.append(i)
        else: M[i] = box(v, w)
    size = max(np.ptp(np.concatenate([A[i][0] for i in bone]), 0)); rng = np.random.default_rng(0); smp = [A[i][0][rng.integers(0, len(A[i][0]), 250)] for i in bone]; pts, ids, Mb = np.concatenate(smp), np.repeat(np.arange(len(bone)), 250), np.array([M[i] for i in bone]); lone = [i for i in A if i not in M]
    for i in lone: v = A[i][0]; v = v[rng.integers(0, len(v), 400)]; M[i] = affine(v, carry(v, pts, ids, Mb, .012*size))     # shed or not yet matched: goes along with its neighbours
    if grown: organs = [i for i in M if i not in bones]; M |= {i: affine(v, carry(v, pts, ids, Mb, .06*size)) for i in organs for v in [A[i][0][rng.integers(0, len(A[i][0]), 1500)]]}     # the adult's organs are divided differently
    surf = 'outline' if '-' in a else 'skin'; (_, (v, f)), = load(a, (surf,)).items(); nb = cKDTree(v).query(v, 9)[1][:, 1:]; t = carry(v, pts, ids, Mb, .02*size)
    for _ in range(12): t = v+(.4*(t-v)+.6*(t-v)[nb].mean(1))
    gap = np.zeros(1)
    if not grown:
        (_, (w, g)), = load(b, (surf,)).items()
        for k in (14, 5): t, gap = onto(t, normals(t, f), w, g, k, nb)
    assert np.isfinite(t).all() and np.isfinite(np.array(list(M.values()))).all(); t.astype('<f4').tofile(f'{ROOT}/raw/build/{a}/{surf}.t')
    json.dump(dict(to=b, parts={i: [round(float(x), 5) for x in m.reshape(-1)] for i, m in M.items()}), open(f'{ROOT}/public/data/{a}/morph.json', 'w'), separators=(',', ':'))
    print(f'{a} -> {b}: {len(M)} parts, {len(lone)} carried along; fit {1000*np.mean(err):.2f} mm mean, {1000*np.max(err):.2f} worst; surface left {1000*np.quantile(gap, .95):.1f} mm', flush=True)

if __name__ == '__main__':
    import concurrent.futures as C
    with C.ProcessPoolExecutor(6) as ex: list(ex.map(run, *zip(*[p for p in PAIRS if not sys.argv[1:] or p[0] in sys.argv[1:]])))
