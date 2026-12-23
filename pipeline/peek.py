"""Point-splat previews of cached geometry (no GPU). peek.py OUT.png CACHE:regex[:front|side|back] ..."""
import sys, json, re, os, numpy as np
from PIL import Image
def load(d): return np.load(d+'/v.npy', mmap_mode='r'), np.load(d+'/f.npy', mmap_mode='r'), json.load(open(d+'/meta.json', encoding='utf8'))
def splat(tris, cols, view='front', H=900, box=None, spp=1500000):
    """area-weighted surface samples with z-buffer and lambert shading"""
    a, b, c = tris[:, 0], tris[:, 1], tris[:, 2]; n = np.cross(b-a, c-a); ar = np.linalg.norm(n, axis=1)
    rng = np.random.default_rng(0); i = rng.choice(len(tris), spp, p=ar/ar.sum()); u = rng.random((spp, 2)); u = np.where(u.sum(1, keepdims=True) > 1, 1-u, u)
    p = a[i]+(b[i]-a[i])*u[:, :1]+(c[i]-a[i])*u[:, 1:]; nn = n[i]/np.maximum(ar[i], 1e-12)[:, None]
    x, y, d = {'front': (p[:, 0], p[:, 2], -p[:, 1]), 'back': (-p[:, 0], p[:, 2], p[:, 1]), 'side': (p[:, 1], p[:, 2], p[:, 0])}[view]
    dn = {'front': nn[:, 1], 'back': nn[:, 1], 'side': nn[:, 0]}[view]
    lo, hi = box or ((x.min(), y.min()), (x.max(), y.max())); s = (H-20)/(hi[1]-lo[1]); W = int((hi[0]-lo[0])*s)+20
    X = ((x-lo[0])*s+10).astype(int); Y = (H-10-(y-lo[1])*s).astype(int); k = (X >= 0) & (X < W) & (Y >= 0) & (Y < H); X, Y, d, i, dn = X[k], Y[k], d[k], i[k], dn[k]
    o = np.argsort(d); im = np.full((H, W, 3), 255, 'u1'); im[Y[o], X[o]] = (cols[i[o]]*(.35+.65*np.abs(dn[o]))[:, None]*255).clip(0, 255)
    return im
def pick(d, pat):
    v, f, m = load(d); T, C = [], []
    for x in m:
        if re.search(pat, '|'.join([x.get('system', ''), x['name']]+x['parents'])):
            t = np.asarray(v[x['v'][0]:sum(x['v'])])[f[x['f'][0]:sum(x['f'])]]; T.append(t); C.append(np.repeat([(x['color'] or [.7, .7, .7])[:3]], len(t), 0))
    return np.concatenate(T), np.concatenate(C).astype(float)
if __name__ == '__main__':
    ims = []
    for a in sys.argv[2:]:
        d, pat, view = (a.split('::')+['front'])[:3]; t, c = pick('raw/cache/'+d, pat); print(a, t.reshape(-1, 3).min(0), t.reshape(-1, 3).max(0)); ims.append(splat(t, c, view))
    Image.fromarray(np.concatenate(ims, 1)).save(sys.argv[1])
