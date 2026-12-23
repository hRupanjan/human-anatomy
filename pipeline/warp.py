"""Z-Anatomy (male) -> HRA female body warp.
Stage 1 poses limbs segment by segment; stage 2 is a smooth RBF field pinned by matching bones and by limb/head skin."""
import numpy as np
from scipy.spatial import cKDTree
from scipy.spatial.distance import cdist
from concurrent.futures import ThreadPoolExecutor
from scipy.ndimage import map_coordinates
from joints_f import *
MID = -.006                                                   # female body midline (x)
S0 = np.array([MID, .075, -.835])                             # trunk offset Z -> F
mirror = lambda p: np.asarray(p)*[-1, 1, 1]+[2*MID, 0, 0]
unit = lambda a: a/np.linalg.norm(a)

def seg(a, b, A, B, r, ref=None, Ref=None):
    """affine taking segment ab to AB, radial scale r; optional reference vectors fix the twist"""
    def frame(d, q):
        d = unit(d); q = np.array([0, 1., 0]) if q is None else q; u = unit(q-d*(q@d)); return np.stack([d, u, np.cross(d, u)], 1)
    P, Q = frame(b-a, ref), frame(B-A, ref if Ref is None else Ref)
    M = Q @ np.diag([np.linalg.norm(B-A)/np.linalg.norm(b-a), r, r]) @ P.T; return M, A-M@a

def procrustes(X, Y):
    x, y = X.mean(0), Y.mean(0); U, s, Vt = np.linalg.svd((X-x).T@(Y-y)); D = np.diag([1, 1, np.sign(np.linalg.det(Vt.T@U.T))])
    R = Vt.T@D@U.T; k = (s*np.diag(D)).sum()/((X-x)**2).sum(); return k*R, y-k*R@x

class Warp:
    def __init__(s, z, h, log=print):
        s.z, s.h = z, h; s.skin = shell(*h.geo(next(n for n in h.by if n.endswith('_skin')))); s.stage1_setup(log); s.stage2_setup(log)
    def bone(s, *names): return np.concatenate([s.z.geo(n)[0] for n in names])
    def fb(s, n): return s.h.geo('VH_F_'+n)[0]
    def stage1_setup(s, log):
        z = s.z; v, f = s.skin; G, tips = f_hand(v, f, None, None); K = .97; s.seg = []
        limb = lambda reg, side: [m['name'] for m in z.meta if m['system'] == 'skeletal' and m['name'].endswith('.'+side) and any(reg in p for p in m['paths'])]
        inner = []
        for sd in 'lr':
            fl = (lambda p: np.array(p)) if sd == 'l' else mirror
            sh, el, wr = fl([.153, .098, .545]), fl([.240, .075, .305]), fl([.352, .043, .112]); a, b, c = z_arm(z, sd); ch = z_hand(z, sd)
            F = []
            for i in range(5):
                L = np.linalg.norm(np.diff(ch[i], axis=0), axis=1)[::-1]*K; stops = 4e-3+np.r_[0, np.cumsum(L)]     # from bone tip back to CMC
                d = np.arange(.006, [.046, .039, .039, .039, .031][i], .003); r = rings(v, G, tips[sd][i], d); fit = [np.polyfit(d, r[:, k], 2 if 0 < i < 4 else 1) for k in range(3)]
                end = d[-1]; at = lambda t: np.array([np.polyval(q, min(t, end))+(np.polyval(np.polyder(q), end)*(t-end) if t > end else 0) for q in fit])
                F.append(np.array([at(t) for t in stops[:-1]][::-1]))                                              # MCP..tip (without CMC)
            Zm = np.array([c]+[ch[i][1] for i in range(1, 5)]); Fm = np.array([wr]+[F[i][0] for i in range(1, 5)])
            pm = procrustes(Zm, Fm); log(sd, 'palm scale', round(np.cbrt(np.linalg.det(pm[0])), 3), 'residual mm', (np.linalg.norm(Zm@pm[0].T+pm[1]-Fm, axis=1)*1e3).round(1))
            pz, pf = ch[1][1]-ch[4][1], F[1][0]-F[4][0]                                                            # knuckle line fixes forearm twist
            B = lambda *n: s.bone(*[f'{x}.{sd}' for x in n])
            s.seg += [('U'+sd, B('Humerus'), seg(a, b, sh, el, .93)), ('U'+sd, B('Radius', 'Ulna'), seg(b, c, el, wr, .93, pz, pf)),
                      ('U'+sd, B(*[n+' bone' for n in 'Scaphoid,Lunate,Triquetrum,Pisiform,Trapezium,Trapezoid,Capitate,Hamate,Second metacarpal,Third metacarpal,Fourth metacarpal,Fifth metacarpal'.split(',')]), pm)]
            for i, n in enumerate(FING):
                names = [f'{k} phalanx of {n} finger of hand' for k in ('Proximal', 'Middle', 'Distal') if not (i == 0 and k == 'Middle')]; J, Q = ch[i][1:], F[i]
                if i == 0: names = ['First metacarpal bone']+names; J = ch[0]; Q = np.r_[[pm[0]@ch[0][0]+pm[1]], F[0]]
                for k, nm in enumerate(names): s.seg.append(('U'+sd, B(nm), seg(J[k], J[k+1], Q[k], Q[k+1], .95, pz, pf)))
            # legs: joint centres come from real bones in both bodies
            S = 'L' if sd == 'l' else 'R'; fe, ti = B('Femur'), B('Tibia'); Fe, Ti = s.fb('femur_'+S), s.fb('tibia_'+S); sg = 1 if sd == 'l' else -1
            def head(q): t = q[q[:, 2] > q[:, 2].max()-.05]; return t[np.argsort(sg*t[:, 0])[:max(20, len(t)//3)]].mean(0)
            lo = lambda q: q[q[:, 2] < q[:, 2].min()+.03].mean(0); hi = lambda q: q[q[:, 2] > q[:, 2].max()-.03].mean(0)
            s.seg.append(('L'+sd, fe, seg(head(fe), lo(fe), head(Fe), lo(Fe), 1.))); an, An = lo(ti), lo(Ti)
            s.seg.append(('L'+sd, np.r_[ti, B('Fibula', 'Patella')], seg(hi(ti), an, hi(Ti), An, 1.)))
            foot = B(*[n[:-2] for n in limb('Bones of foot', sd)] or ['Calcaneus', 'Talus', 'Cuboid bone', 'Navicular bone', 'First metatarsal bone', 'Fifth metatarsal bone', 'Distal phalanx of first finger of foot'])
            zs = s.bone(*[m['name'] for m in z.meta if m['system'] == 'regions' and m['name'].endswith('.'+sd) and any('lower limb' in p for p in m['paths'])])
            cut = lambda q, a: q[(q[:, 2] < a[2]-.01) & (np.abs(q[:, 0]-a[0]) < .1)]; qz, qf = cut(zs, an), cut(v, An); e = lambda q: (q.min(0), q.max(0))
            (z0, z1), (f0, f1) = e(qz), e(qf); D = np.diag((f1-f0)/(z1-z0)); s.seg.append(('L'+sd, foot, (D, f0-D@z0))); log(sd, 'foot scale', np.diag(D).round(3), 'ankle jump mm', ((D@an+f0-D@z0-An)*1e3).round(1))
            s.J = getattr(s, 'J', {}); s.J[sd] = dict(sh=sh, el=el, wr=wr, F=F, foot=(qz, an))
        trunk = [m['name'] for m in z.meta if m['system'] == 'skeletal' and not any(x in p for p in m['paths'] for x in ('free lower limb', 'Bones of free upper limb', 'upper limb/Hand')) and not re.search(r'Humerus|Radius|Ulna|metacarp|phalanx|metatars|Femur|Tibia|Fibula|Patella|Calcan|Talus|cuneiform|Cuboid|Navicular|Scaphoid|Lunate|Triquet|Pisif|Trapez|Capitate|Hamate|Sesamoid', m['name'])]
        s.seg.insert(0, ('T', s.bone(*trunk), (np.eye(3), S0))); s.tree = [cKDTree(b[::max(1, len(b)//4000)]) for _, b, _ in s.seg]
    def stage1(s, v, region=None, side=None):
        """distance-weighted blend of segment transforms"""
        W = np.zeros((len(v), len(s.seg)))
        for i, (tag, _, _) in enumerate(s.seg):
            if tag != 'T' and (side and tag[1] != side or region == 'Upper limb' and tag[0] == 'L' or region == 'Lower limb' and tag[0] == 'U' or region in ('Head', 'Neck')): continue
            if tag[0] == 'U' and i % 1 == 0:
                k = np.abs(v[:, 0]) > .1
            elif tag[0] == 'L': k = v[:, 2] < 1.08
            else: k = np.ones(len(v), bool)
            if k.any(): d, _ = s.tree[i].query(v[k], distance_upper_bound=.35, workers=-1); W[k, i] = 1/(np.minimum(d, 9)+.003)**6
        W /= W.sum(1, keepdims=True); out = np.zeros_like(v)
        for i, (_, _, (M, t)) in enumerate(s.seg):
            k = W[:, i] > 1e-4
            if k.any(): out[k] += W[k, i:i+1]*(v[k]@M.T+t)
        return out/np.where(W > 1e-4, W, 0).sum(1, keepdims=True)
    def stage2_setup(s, log):
        src, dst, lam = [], [], []; rng = np.random.default_rng(1)
        def icp(X, Y, n, w, aff=True, it=40):
            """fit posed bone X onto female bone Y (affine ICP), return control pairs"""
            T = cKDTree(Y); X = X[rng.permutation(len(X))[:4000]]; c = X.mean(0); P = (X-c)*(np.ptp(Y, 0)/np.ptp(X, 0)).clip(.8, 1.25)+(Y.max(0)+Y.min(0))/2-((X.max(0)+X.min(0))/2-c)
            for _ in range(it):
                d, j = T.query(P); k = d < np.quantile(d, .85); A = np.c_[P[k], np.ones(k.sum())]; M = np.linalg.solve(A.T@A+1e-6*np.eye(4), A.T@Y[j[k]]+1e-6*np.eye(4)[:, :3]); P = np.c_[P, np.ones(len(P))]@M
            d, _ = T.query(P); src.append(X[:n]); dst.append(P[:n]); lam.append(np.full(len(X[:n]), w)); return np.median(d)*1e3
        z = s.z; e = {}
        num = 'first second third fourth fifth sixth seventh'.split()
        for n in list(range(1, 8)): nm = {1: 'Atlas (C1)', 2: 'Axis (C2)'}.get(n, f'Vertebra C{n}'); e[nm] = icp(s.stage1(z.geo(nm)[0]), s.fb(f'cervical_vertebra_{n}'), 40, 1e-4)
        for n in range(1, 13): e[f'T{n}'] = icp(s.stage1(z.geo(f'Vertebra T{n}')[0]), s.fb(f'thoracic_vertebra_{n}'), 40, 1e-4)
        # this donor has six lumbar vertebrae (a known variant); spread the usual five over the same length
        lum = [s.fb(f'lumbar_vertebra_{n}') for n in range(1, 7)]; cen = np.array([(q.max(0)+q.min(0))/2 for q in lum])
        for n in range(5):
            t = n*5/4; i = min(int(t), 4); c = cen[i]+(cen[i+1]-cen[i])*(t-i); q = s.stage1(z.geo(f'Vertebra L{n+1}')[0]); q = q[rng.permutation(len(q))[:40]]
            m = z.geo(f'Vertebra L{n+1}')[0]; m = s.stage1(np.array([(m.max(0)+m.min(0))/2]))[0]; src.append(q); dst.append((q-m)*[1, 1, 1.12]+c); lam.append(np.full(len(q), 1e-4))
        e['sacrum'] = icp(s.stage1(z.geo('Sacrum')[0]), s.fb('sacrum'), 80, 1e-4); e['manubrium'] = icp(s.stage1(z.geo('Manubrium of sternum')[0]), s.fb('manubrium'), 40, 1e-4); e['sternum'] = icp(s.stage1(z.geo('Body of sternum')[0]), s.fb('sternum'), 40, 1e-4)
        for sd, S in (('l', 'L'), ('r', 'R')):
            for a, b, n in (('Femur', 'femur', 120), ('Tibia', 'tibia', 100), ('Fibula', 'fibula', 60), ('Patella', 'patella', 25)): e[a+sd] = icp(s.stage1(z.geo(f'{a}.{sd}')[0], 'Lower limb', sd), s.fb(f'{b}_{S}'), n, 1e-4)
            c = z.geo('Cornea.'+sd)[0]; C = s.fb('cornea_'+S); a = s.stage1(c)[::max(1, len(c)//10)]; src.append(a); dst.append(a-a.mean(0)+C.mean(0)); lam.append(np.full(len(a), 1e-4))
            # ilium: female blade from HRA; pubis and ischium absent there, so splay them to a female sub-pubic angle
            h = z.geo('Hip bone.'+sd)[0]; il = h[h[:, 2] > .905]; F = s.fb('ilium_compact_bone_'+S); e['ilium'+sd] = icp(s.stage1(il, 'Trunk'), F[F[:, 2] > F[:, 2].min()+.03], 80, 1e-4)
        log('bone fit, median mm:', {k: round(float(x), 1) for k, x in e.items()})
        for tag, b, (M, t) in s.seg:                             # fingers: trust the posed centreline, not nearest skin (neighbouring fingers confuse it)
            if tag[0] == 'U' and np.linalg.norm(np.ptp(b, 0)) < .075 and len(b) < 40000 and b[:, 2].max() < .86: q = b[rng.permutation(len(b))[:14]]; src.append(s.stage1(q, 'Upper limb', tag[1])); dst.append(q@M.T+t); lam.append(np.full(len(q), 1e-4))
        s.pairs = [src, dst, lam]; s.solve(); X, Y = s.skin_pairs(log)
        src.append(X); dst.append(Y); lam.append(np.full(len(X), 2e-3)); s.solve()
        X, Y = s.skin_pairs(log); src[-1], dst[-1], lam[-1] = X, Y, np.full(len(X), 1e-3); s.solve()
    def skin_pairs(s, log):
        """pull male skin of head, arms, hands and feet onto the female skin (torso and thighs keep their extra fat outside the muscle)"""
        z = s.z; v, f = s.skin; n = np.cross(v[f[:, 1]]-v[f[:, 0]], v[f[:, 2]]-v[f[:, 0]]); N = np.zeros_like(v); [np.add.at(N, f[:, k], n) for k in range(3)]; N /= np.linalg.norm(N, axis=1)[:, None]+1e-12
        T = cKDTree(v); X, Y, R = [], [], []; rng = np.random.default_rng(2)
        for reg, cond in (('Head', lambda p: p[:, 2] > 1.50), ('Upper limb', lambda p: p[:, 2] < 1.33), ('Lower limb', lambda p: p[:, 2] < .40)):
            for sd in 'lr':
                q = np.concatenate([z.geo(m)[0] for m in z.meta if m['system'] == 'regions' and m['name'].endswith('.'+sd) and not re.search('digits|Hair|Eye|Nail|Periony|auric|heli|trag|conch|scaph|Lobule', m['name']) and any('/'+('Left ' if sd == 'l' else 'Right ')+reg.lower() in p or (reg == 'Head' and p.endswith('Main divisions/Head')) for p in m['paths'])])
                q = q[cond(q)]; q = q[rng.permutation(len(q))[:350]]; a = s.stage1(q, reg if reg != 'Head' else 'Head', sd); b = a+s.field_exact(a); d, j = T.query(b, k=6)
                y = v[j].mean(1); d = np.linalg.norm(y-b, axis=1); k = d < .03; X.append(a[k]); Y.append(y[k]); R.append(np.median(d)*1e3)
        log('skin gap before this pass, median mm', np.round(R, 1)); return np.concatenate(X), np.concatenate(Y)
    def solve(s):
        X, Y, L = [np.concatenate(a) for a in s.pairs]; n = len(X); K = -cdist(X, X)+np.diag(L*n*.02); P = np.c_[np.ones(n), X]
        A = np.block([[K, P], [P.T, np.zeros((4, 4))]]); s.w = np.linalg.solve(A, np.r_[Y-X, np.zeros((4, 3))]); s.X = X; s.grid = None
    def field_exact(s, p):
        ev = lambda q: -cdist(q, s.X)@s.w[:-4]+np.c_[np.ones(len(q)), q]@s.w[-4:]
        with ThreadPoolExecutor(8) as ex: return np.concatenate(list(ex.map(ev, [p[i:i+4000] for i in range(0, len(p), 4000)])))
    def field(s, p):
        if s.grid is None:
            s.lo = np.array([-.56, -.16, -.86]); s.st = .0125; dim = np.array([90, 36, 144]); g = np.stack(np.meshgrid(*[np.arange(d)*s.st+l for d, l in zip(dim, s.lo)], indexing='ij'), -1); s.grid = s.field_exact(g.reshape(-1, 3)).reshape(*dim, 3)
        c = ((p-s.lo)/s.st).T; return np.stack([map_coordinates(s.grid[..., k], c, order=1, mode='nearest') for k in range(3)], 1)
    def __call__(s, v, region=None, side=None): a = s.stage1(v, region, side); return a+s.field(a)

if __name__ == '__main__':
    import time; from peek import splat; from PIL import Image
    t = time.time(); w = Warp(Src('z'), Src('f')); print('setup', round(time.time()-t, 1), 's')
    v, f = w.skin; T = cKDTree(v); n = np.cross(v[f[:, 1]]-v[f[:, 0]], v[f[:, 2]]-v[f[:, 0]]); N = np.zeros_like(v); [np.add.at(N, f[:, k], n) for k in range(3)]; N /= np.linalg.norm(N, axis=1)[:, None]+1e-12
    im = []; from assemble import z_parts
    for lay, col in (('bones', [.85, .8, .65]), ('muscles', [.7, .3, .27])):
        P, C, bad = [], [], []
        for p in z_parts():
            if p['layer'] != lay: continue
            q = w(p['v'], p['region'], p['side']); s = q[::max(1, len(q)//400)]; d, j = T.query(s); o = ((s-v[j])*N[j]).sum(1); out = np.mean(o > .001)
            if out > .02: bad.append((round(float(out), 2), round(float(o.max())*1e3, 1), p['name'], p['side']))
            P.append(q[p['f']][::(1 if lay == 'bones' else 3)]); C.append(np.tile([col], (len(P[-1]), 1)))
        print(lay, 'parts poking through skin:', len(bad), sorted(bad, key=lambda b: -b[1])[:25]); P, C = np.concatenate(P), np.concatenate(C); box = ((-.5, -.8), (.49, .87)); im += [splat(P, C, 'front', 1000, box), splat(P, C, 'side', 1000, ((-.15, -.8), (.25, .87)))]
        if lay == 'bones': g = P.mean(1); k = (g[:, 0] > .27) & (g[:, 2] < .2); hand = splat(P[k], C[k], 'front', 1000)
    im.append(splat(v[f], np.tile([[.85, .65, .55]], (len(f), 1)), 'front', 1000, box)); im.append(hand); Image.fromarray(np.concatenate(im, 1)).save('raw/peek/warp.png'); print('total', round(time.time()-t, 1), 's')
