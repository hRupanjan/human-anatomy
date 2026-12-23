"""Locate limb joint centres: from bones in Z-Anatomy, from skin only in the HRA female."""
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra, connected_components
from scipy.spatial import cKDTree
from common import *

def shell(v, f):
    """largest connected component"""
    g = coo_matrix((np.ones(len(f)*2), (np.r_[f[:, 0], f[:, 1]], np.r_[f[:, 1], f[:, 2]])), (len(v), len(v))); n, l = connected_components(g, False)
    k = np.bincount(l).argmax(); keep = l == k; r = np.cumsum(keep)-1; return v[keep], r[f[keep[f[:, 0]]]]
def graph(v, f):
    e = np.unique(np.sort(np.r_[f[:, :2], f[:, 1:], f[:, ::2]], 1), axis=0); d = np.linalg.norm(v[e[:, 0]]-v[e[:, 1]], axis=1)
    return coo_matrix((d, (e[:, 0], e[:, 1])), (len(v), len(v))).tocsr()
def rings(v, G, seed, dist, tol=.0015):
    """centroids of geodesic rings at the given distances from a seed vertex"""
    d = dijkstra(G, False, seed, limit=max(dist)+.01); return np.array([v[np.abs(d-s) < tol].mean(0) for s in dist])

FING = ['first', 'second', 'third', 'fourth', 'fifth']
def z_hand(z, s):
    """per finger: list of joint centres, proximal to distal, ending at the bone tip"""
    c = lambda n: z.geo(f'{n}.{s}')[0]; out = []
    def ends(v):   # centres of proximal and distal ends along the long axis
        m = v.mean(0); a = np.linalg.svd(v-m, full_matrices=False)[2][0]; t = (v-m)@a; q = [v[t < np.quantile(t, .08)].mean(0), v[t > np.quantile(t, .92)].mean(0)]
        w = c('Lunate bone').mean(0); return sorted(q, key=lambda p: np.linalg.norm(p-w))
    for i, n in enumerate(FING):
        ch = [ends(c(f'{n.capitalize()} metacarpal bone'))]+[ends(c(f'{k} phalanx of {n} finger of hand')) for k in ('Proximal', 'Middle', 'Distal') if not (i == 0 and k == 'Middle')]
        out.append(np.array([ch[0][0]]+[(ch[j][1]+ch[j+1][0])/2 for j in range(len(ch)-1)]+[ch[-1][1]]))
    return out
def z_arm(z, s):
    h = z.geo('Humerus.'+s)[0]; top = h[h[:, 2] > h[:, 2].max()-.045]; sh = top[np.argsort(np.abs(top[:, 0]))[:len(top)//2]].mean(0)
    lo = h[h[:, 2] < h[:, 2].min()+.02].mean(0); w = np.r_[z.geo('Lunate bone.'+s)[0], z.geo('Scaphoid bone.'+s)[0]].mean(0); return np.array([sh, lo, w])

TIPS = np.array([[.4513, .0695], [.469, -.0125], [.4443, -.0468], [.4135, -.0612], [.380, -.039]])   # x,z of left fingertips, read off the render
def f_hand(v, f, zh, zw):
    """female left/right finger joints. zh: Z finger chains, zw: Z wrist"""
    G = graph(v, f); T = cKDTree(v[:, [0, 2]]); res = {}
    for s in 'lr':
        chains = []
        for i, t in enumerate(TIPS):
            q = np.array(t); 
            if s == 'r': q = np.array([-.0122*1-q[0], q[1]])                      # body midline sits near x=-0.006
            near = np.array(T.query_ball_point(q, .02)); c0 = v[near].mean(0)
            hand = v[near]; k = near[np.argmin(hand[:, 2]-.9*(hand[:, 0] if s == 'l' else -hand[:, 0])*(i < 2)-(.3 if i == 0 else 0)*hand[:, 2])]
            chains.append(k)
        res[s] = chains
    return G, res
if __name__ == '__main__':
    z, fs = Src('z'), Src('f'); v, f = shell(*fs.geo(next(n for n in fs.by if n.endswith('_skin')))); print('skin', v.shape, v.min(0), v.max(0))
    zv = {s: z_hand(z, s) for s in 'lr'}; print('Z arm', z_arm(z, 'l').round(3).tolist())
    for ch in zv['l']: print('  Z finger seg mm', (np.linalg.norm(np.diff(ch, axis=0), axis=1)*1000).round(1), ch[-1].round(3))
    G, tips = f_hand(v, f, zv, None)
    for s in 'lr':
        for i, k in enumerate(tips[s]):
            r = rings(v, G, k, [.012, .02, .03, .04, .05, .06, .07, .08]); print(s, i, v[k].round(4), 'ring x,z', r[:, [0, 2]].round(3).tolist())
