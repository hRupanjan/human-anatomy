"""Before birth: the first cells (diagrams built from published sizes) and the fetus in the uterus, up to birth.
The fetus is the same jointed skeleton with a scanned one year old's organs, both brought to published fetal measurements and curled up."""
from growing import *
from scipy.spatial import Delaunay
from scipy.interpolate import splprep, splev
import trimesh
UT, PL, EM = ['Pregnancy', 'Uterus'], ['Pregnancy', 'Placenta and cord'], ['Early development']
# weeks of pregnancy: crown-heel length, head circumference (Hadlock), placenta width, trunk curl
FETUS = {'w12': (.085, .070, .055, 75), 'w16': (.165, .124, .085, 72), 'w20': (.256, .175, .115, 70), 'w28': (.376, .262, .155, 66), 'w36': (.474, .325, .19, 62), 'birth': (.495, .345, .205, 60)}

def put(b, name, layer, v, f, group, col, system='reproductive', side=None, src='derived', **k): b.add(name, side, layer, np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1), f, group, src=src, system=system, col=col, extra=k)
def tube(path, r, n=14, m=260):
    """round tube along points"""
    t, _ = splprep(np.array(path).T, s=0, k=3); P = np.array(splev(np.linspace(0, 1, m), t)).T; T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; N = np.zeros_like(T); u = np.cross(T[0], [.3, .8, .5]); N[0] = u/np.linalg.norm(u)
    for i in range(1, m): u = N[i-1]-T[i]*(N[i-1]@T[i]); N[i] = u/np.linalg.norm(u)
    B = np.cross(T, N); a = np.linspace(0, 2*np.pi, n, endpoint=False); v = (P[:, None]+r*(np.cos(a)[None, :, None]*N[:, None]+np.sin(a)[None, :, None]*B[:, None])).reshape(-1, 3); i, j = np.meshgrid(np.arange(m-1), np.arange(n), indexing='ij'); q = lambda x, y: x*n+y % n
    f = np.concatenate([np.stack([q(i, j), q(i+1, j), q(i+1, j+1)], -1).reshape(-1, 3), np.stack([q(i, j), q(i+1, j+1), q(i, j+1)], -1).reshape(-1, 3)]); caps = [[0, y+1, y] for y in range(1, n-1)]+[[(m-1)*n, (m-1)*n+y, (m-1)*n+y+1] for y in range(1, n-1)]
    return v, np.concatenate([f[:, ::-1], np.array(caps)[:, ::-1]]), P, N, B
def iso(fn, lo, hi, n=130):
    d = (hi-lo).max()/n; ax = [np.arange(lo[i], hi[i]+d, d) for i in range(3)]; g = np.stack(np.meshgrid(*ax, indexing='ij'), -1); v, f, _, _ = marching_cubes(fn(g).astype('f4'), 0); return lo+v*d, f
def ball(c, r, n=3): m = trimesh.creation.icosphere(n, r); return m.vertices+np.array(c), m.faces

def baby(H, hc, curl):
    """curled fetus: hips at the origin, spine up, facing +Z"""
    p, o, _, tw = (G := scan('0y-m'), fit('male', G[0]['Bones'][0], G[1]))[1]; D = np.array(p[:3]); O = G[0]; hs = hc/HC['m']; P, _ = adult('male'); late = re.compile(LATE['0y'])
    R = {'neck': rot(12), 'head': rot(16)}
    for s, k in (('l', 1), ('r', -1)): R |= {f'arm.{s}': rot(-38, 0, -8*k), f'fore.{s}': rot(-112, -48*k, 0), f'hand.{s}': rot(-12), f'thigh.{s}': rot(-128, 0, 13*k)@rot(0, 14*k), f'shank.{s}': rot(128, 0, -10*k), f'foot.{s}': rot(-12, -14*k if s == 'l' else 14)}
    def body(k, leg, arm, straight=False): T = D*k*[1.1, 1, 1.1]; n = (T+hs)/2; q = lambda s, w=1.12: (s*w, s, s*w); return pose('male', dict(trunk=T, neck=(n[0], n[1]*.8, n[2]), head=(hs,)*3, arm=q(arm), fore=q(arm), hand=(arm,)*3, thigh=q(leg), shank=q(leg), foot=(leg,)*3), {} if straight else R, .72, lambda m: bool(late.search(m['slug'])), None if straight else curl, tw)
    top = lambda Q: max(v[:, 1].max() for i, (m, v, _) in Q.items() if 'parietal' in i); low = lambda Q, w: min(v[:, 1].min() for i, (m, v, _) in Q.items() if w in i)
    sit = lambda k: (lambda Q: top(Q)-low(Q, 'hip-bone'))(body(k, 1, 1, True)[0])-.68*H; a, z = sit(.1), sit(.9); k = .1-a*.8/(z-a); Q = body(k, 1., 1., True)[0]; leg = (top(Q)-H)/low(Q, 'calcaneus'); arm = .92*H/(top(P)-low(P, 'calcaneus'))
    Q, X = body(k, leg, arm); R3 = rot(p[3]); Oc = {n: (X['curl'](((v-o-p[4:7]*.1)@R3)*k*[1.1, 1, 1.1])[0], f) for n, (v, f) in O.items() if n != 'Bones'}
    r = lambda q: q*H; S = outline(Q, dict(trunk=r(.022), neck=r(.024), head=r(.0135), arm=r(.021), fore=r(.018), hand=r(.011), thigh=r(.030), shank=r(.022), foot=r(.014)), np.concatenate([v for v, _ in Oc.values()]), k=.3, n=240, smooth=2.4)
    nav = X['curl'](np.array([[0, .175, 0]])*D*k)[0][0]; a = np.radians(curl)*.175/.578; fwd = np.array([0, -np.sin(a), np.cos(a)]); c = S[0]-nav; h = c@fwd; k_ = np.linalg.norm(c-h[:, None]*fwd, axis=1) < .02*H; nav = nav+fwd*(h[k_].max() if k_.any() else .05*H); return Q, Oc, S, nav, fwd, X

def womb(b, st, tags={}):
    H, hc, pw, curl = FETUS[st]; Q, O, S, nav, fwd, X = baby(H, hc, curl); mid = (S[0].min(0)+S[0].max(0))/2
    B0 = rot(0, -90)@rot(0, 0, 180); q = (S[0]-mid)@B0.T; ev, V = np.linalg.eigh(np.cov(q[:, :2].T)); u = V[:, 1]*np.sign(V[1, 1]); A = rot(0, 0, np.degrees(np.arctan2(u[0], u[1])))@B0; w0 = lambda v: (v-mid)@A.T
    # placenta: the full-term HRA model at this week's width, curved onto the wall
    g = trimesh.load(ROOT+'/raw/hra/3d-vh-f-placenta-full-term.glb'); M = {}
    for n in g.graph.nodes_geometry: T, q = g.graph[n]; m = g.geometry[q].copy().apply_transform(T); M[n.replace('VH_F_', '')] = (np.array(m.vertices), np.array(m.faces))
    c0 = (M['basal_plate'][0].min(0)+M['basal_plate'][0].max(0))/2; ev, V = np.linalg.eigh(np.cov((M['basal_plate'][0]-c0).T)); n0 = V[:, 0]; n0 = n0*np.sign((M['chorionic_plate'][0].mean(0)-M['basal_plate'][0].mean(0))@n0)     # towards the baby
    d = np.array([.50, .80, -.34]); d /= np.linalg.norm(d); sc = pw/.2; al = trimesh.geometry.align_vectors(n0, -d)[:3, :3]; t1 = np.cross(d, [0, 0, 1.]); t1 /= np.linalg.norm(t1); t2 = np.cross(d, t1); flat = {k: ((v-c0)@al.T*sc, f) for k, (v, f) in M.items() if 'umbilical' not in k and k != 'amnion'}; back = max((v@d).max() for v, _ in flat.values()); thick = back-min((v@d).min() for k, (v, _) in flat.items() if k != 'placenta_vessels')
    ax_ = np.array([.74, 1, .70]); egg = lambda v: np.linalg.norm(v/ax_/np.stack([1+.16*np.clip(v[..., 1]/Rz, -1.2, 1.2), np.ones(v.shape[:-1]), 1+.16*np.clip(v[..., 1]/Rz, -1.2, 1.2)], -1), axis=-1)
    Rz = .3*H; body = w0(S[0]); drop = np.zeros(3); fl = .012*H
    for _ in range(40):     # smallest pear shape that holds the baby and leaves room for the placenta
        near = np.arccos(np.clip(body@d/np.linalg.norm(body, axis=1), -1, 1)) < pw/2/Rz; need = max((egg(body)+fl).max(), (egg(body[near])+fl+thick*1.15).max() if near.any() else 0); drop = drop-d*max(0, need-(egg(body)+fl).max())*.25; body = w0(S[0])+drop; Rz = .5*Rz+.5*need
    w = lambda v: w0(v)+drop; nv = w(nav[None])[0]; nf = fwd@A.T; L = np.ptp(body, 0)
    def pl(v):
        p = v@t1, v@t2; e = d*Rz*.85+p[0][:, None]*t1+p[1][:, None]*t2; e /= np.linalg.norm(e, axis=1)[:, None]; r = Rz*Rz/egg(e*Rz); return e*(r-(back-v@d))[:, None]
    P = {k: (pl(v), f) for k, (v, f) in flat.items()}; e = flat['chorionic_plate'][0]; root = P['chorionic_plate'][0][np.argmax(-e@d-3*np.linalg.norm(e-e.mean(0), axis=1))]
    # cord: from the placenta, in a loose loop in front of the limbs, to the navel
    front = body[:, 2].max(); e = .022*H; path = [root+d*.004*sc, root-d*.05*H, np.array([L[0]*.10, L[1]*.36, front*.75+e]), np.array([-L[0]*.28, L[1]*.16, front+1.6*e]), np.array([-L[0]*.40, -L[1]*.06, front+1.2*e]), np.array([-L[0]*.52, -L[1]*.02, front*.45]), nv+nf*.05*H, nv-nf*.01*H]
    cr = .0135*H; cv, cf, cp, cn, cb = tube(path, cr)
    put(b, 'Umbilical cord', 'organs', cv, cf, PL, '#e4cfc4', tag=tags.get('cord')); a = np.linspace(0, 2*np.pi*9, len(cp))
    for i, (nm, side, col) in enumerate((('Umbilical vein', None, '#b3403c'), ('Umbilical artery', 'l', '#4a66a8'), ('Umbilical artery', 'r', '#4a66a8'))):
        ph = a+i*2*np.pi/3; h = cp+cr*.62*(np.cos(ph)[:, None]*cn+np.sin(ph)[:, None]*cb); v, f, *_ = tube(h[::3], cr*(.36 if i == 0 else .25), 8, 420); put(b, nm, 'vessels', v, f, PL, col, 'cardiovascular', side, tag=tags.get('cord'))
    for k, nm, layer, col in (('basal_plate', 'Basal plate of placenta', 'organs', '#8e3a3c'), ('chorionic_plate', 'Chorionic plate of placenta', 'organs', '#a9535a'), ('placenta_vessels', 'Placental vessels', 'vessels', '#7d3f63')): put(b, nm, layer, *P[k], PL, col, src='HRA', tag=tags.get('placenta'))
    # uterus: a smooth wall around baby and placenta, opened at the front; its neck below
    wall = {'w12': .010, 'w16': .009, 'w20': .008, 'w28': .007, 'w36': .006, 'birth': .006}[st]; hole = .052 if st == 'birth' else 0; cut = front*.10
    def edge(o):
        """directions fanned around the back (-Z) out to the cut plane; radius of the pear shape at each"""
        a = np.linspace(0, 2*np.pi, 181)[:-1]; lo, hi = np.zeros(180), np.full(180, np.pi*.8)
        D_ = lambda th, a: np.stack([np.sin(th)*np.cos(a), np.sin(th)*np.sin(a), -np.cos(th)], -1); P_ = lambda th, a: (lambda e: e*((Rz/egg(e*Rz))*Rz+o)[..., None])(D_(th, a))
        for _ in range(40): m_ = (lo+hi)/2; up = P_(m_, a)[:, 2] > cut; hi = np.where(up, m_, hi); lo = np.where(up, lo, m_)
        t = np.linspace(0, 1, 90)[:, None]; return P_(t*lo, a[None])
    def shell(i, o):
        A_, B_ = edge(o), edge(i); n, m = A_.shape[:2]; I, K_ = np.meshgrid(np.arange(n-1), np.arange(m), indexing='ij'); q = lambda x, y: x*m+y % m; f = np.concatenate([np.stack([q(I, K_), q(I+1, K_), q(I+1, K_+1)], -1).reshape(-1, 3), np.stack([q(I, K_), q(I+1, K_+1), q(I, K_+1)], -1).reshape(-1, 3)])
        v = np.concatenate([A_.reshape(-1, 3), B_.reshape(-1, 3)]); k = np.arange(m); r0, r1 = (n-1)*m+k, (n-1)*m+(k+1) % m; N = n*m; f = np.concatenate([f, f[:, ::-1]+N, np.stack([r0, r0+N, r1], 1), np.stack([r1, r0+N, r1+N], 1)])
        if hole: c = v[f].mean(1); f = f[~((np.hypot(c[:, 0], c[:, 2]) < hole) & (c[:, 1] < 0))]
        return v, f
    def lathe(prof, a0, a1, n=48):
        """closed profile (radius, height), out along one side and back along the other, turned from a0 to a1 degrees"""
        p = np.array(prof); a = np.radians(np.linspace(a0, a1, n)); v = np.stack([p[:, 0]*np.cos(a)[:, None], np.repeat(p[:, 1][None], n, 0), p[:, 0]*np.sin(a)[:, None]], -1).reshape(-1, 3); m = len(p); I, K_ = np.meshgrid(np.arange(n-1), np.arange(m), indexing='ij'); q = lambda x, y: x*m+y % m
        f = np.concatenate([np.stack([q(I, K_), q(I+1, K_+1), q(I+1, K_)], -1).reshape(-1, 3), np.stack([q(I, K_), q(I, K_+1), q(I+1, K_+1)], -1).reshape(-1, 3)]); h = m//2; cap = np.array([t for x in range(h-1) for t in ([x, x+1, m-1-x], [x+1, m-2-x, m-1-x])]); return v, np.concatenate([f, cap, cap[:, ::-1]+(n-1)*m])
    y0 = -Rz-wall
    if hole:
        z = lambda r: -np.sqrt(max(0, 1-(r/(.7*.84*Rz))**2))*Rz; rs = np.linspace(.0015, hole+.004, 14); prof = [(r, z(r)-.0005) for r in rs]+[(r, z(r)-wall-.004-.016*np.exp(-(r/.017)**4)) for r in rs[::-1]]
        for side, a in (('l', (270, 360)), ('r', (180, 270))): put(b, 'Cervix of uterus', 'organs', *lathe(prof, *a), UT, '#a9525a', side=side, tag='cervix.'+side)
    else:
        t = .010+.006*H/.5; y1 = -Rz+.001; ys = np.linspace(y1+.004, y1-.031, 16); wd = np.interp(ys, [y1-.031, y1-.027, y1-.008, y1+.004], [t*.75, t, t, t*1.35]); prof = [(.0014, y) for y in ys]+list(zip(wd[::-1], ys[::-1])); put(b, 'Cervix of uterus', 'organs', *lathe(prof, 180, 360), UT, '#a9525a')
    uv, uf = shell(0, wall); put(b, 'Uterus', 'organs', uv, uf, UT, '#c0686a', tag=tags.get('uterus')); av, af = shell(-.006*H-.0004, -.003*H-.0002); put(b, 'Amniotic sac', 'organs', av, af, UT, '#dfc3cf', tag=tags.get('uterus'))
    return Q, O, S, w, X, body, uv, dict(root=root, nv=nv, nf=nf)

def add_baby(b, Q, O, S, w, tag=None, split=None):
    keep = re.compile('Baby')
    for i, (m, v, f) in Q.items(): add(b, i, m, w(v), f, tag=(tag and (tag+'-head' if seg(m) == 'head' else tag)))
    for n, (v, f) in O.items(): nm, side, layer, system, g, col = PART[n]; put(b, nm, layer, w(v), f, g, col, system, side, 'Pediatric-CT-SEG', tag=tag)
    v, f = S
    if split is None: put(b, 'Body of the baby', 'skin', w(v), f, ['Baby'], '#dea58c', 'integumentary', tag=tag)
    else:
        g = split(v)[f].mean(1); k = g > -.012
        for nm, s, t in (('Head of the baby', k, tag+'-head'), ('Body of the baby', g < .012, tag)): put(b, nm, 'skin', w(v), f[s], ['Baby'], '#dea58c', 'integumentary', tag=t)

def cells(st):
    """diagrams: zygote, eight cells, blastocyst. Sizes as published; zona pellucida opened at the front."""
    b = Body(); u = 1e-6; rng = np.random.default_rng(4); L = lambda g, c=(0, 0, 0): np.linalg.norm(g-np.array(c)*u, axis=-1); R = 80*u
    def zona(r0, r1): v, f = iso(lambda g: -np.maximum(np.maximum(L(g)-r1, r0-L(g)), g[..., 2]-.12*r1), np.full(3, -1.1*r1), np.full(3, 1.1*r1), 120); put(b, 'Zona pellucida', 'organs', v, f[:, ::-1], EM, '#d9c7a4')
    if st == 'd1':
        zona(60*u, 74*u); put(b, 'Zygote', 'skin', *ball((0, 0, 0), 55*u, 4), EM, '#e3b7a0'); put(b, 'Male pronucleus', 'organs', *ball(np.array([13, 4, 30])*u, 14*u), EM, '#6f86b8'); put(b, 'Female pronucleus', 'organs', *ball(np.array([-13, -3, 31])*u, 12*u), EM, '#b5617c')
        for i, c in enumerate(([30, 50.5, 9], [38, 43, 18])): put(b, f'{("First", "Second")[i]} polar body', 'organs', *ball(np.array(c)*u*.985, 7*u), EM, '#c99a6e')
    if st == 'd3':
        zona(60*u, 73*u); P = np.array([[x, y, z] for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)])*1.0; P[P[:, 2] > 0] = P[P[:, 2] > 0]@rot(0, 0, 38).T
        for i, p in enumerate(P): put(b, f'Blastomere {i+1}', 'skin', *ball(p*25*u, 25*u*(1+rng.uniform(-.05, .05)), 4), EM, '#e0b09a'); put(b, f'Nucleus of blastomere {i+1}', 'organs', *ball(p*25*u, 8*u), EM, '#7f6fa8')
    if st == 'd6':
        R = 95*u; pts = trimesh.creation.icosphere(2, 1).vertices; k = ~((pts[:, 2] > .15) & (pts[:, 1] < .95)); V, Fs, n = [], [], 0
        for p in pts[k]:
            v, f = ball((0, 0, 0), 1, 2); t = p*(v@p)[:, None]; v = p*R+(t*8*u+(v-t)*14.5*u); V.append(v); Fs.append(f+n); n += len(v)
        put(b, 'Trophoblast', 'organs', np.concatenate(V), np.concatenate(Fs), EM, '#d3a05f'); V, Fs, E, Ef, n, ne = [], [], [], [], 0, 0; q = []
        while len(q) < 34:
            p = rng.normal(size=3)*[34, 14, 26]+[0, 56, -6]
            if np.linalg.norm(p) < 82 and p[1] > 34 and all(np.linalg.norm(p-o) > 13 for o in q): q.append(p)
        low = np.argsort([p[1] for p in q])[:13]
        for i, p in enumerate(q):
            v, f = ball(p*u, 10*u, 2)
            if i in low: E.append(v); Ef.append(f+ne); ne += len(v)
            else: V.append(v); Fs.append(f+n); n += len(v)
        put(b, 'Epiblast', 'organs', np.concatenate(V), np.concatenate(Fs), EM, '#5f86b5'); put(b, 'Hypoblast', 'organs', np.concatenate(E), np.concatenate(Ef), EM, '#d6b84f')
    b.write(st)

def birth():
    """the 40 week womb set into the adult woman's own pelvis, with one pose per step for baby, head, cord, placenta, uterus and cervix"""
    b = Body(); tags = {k: k for k in ('uterus', 'placenta', 'cord')}; Q, O, S, w, X, body, uv, K = womb(b, 'birth', tags); F_, _ = adult('female')
    sac, hipb = F_['sacrum'][1], np.concatenate([F_['hip-bone.l'][1], F_['hip-bone.r'][1]]); mid = sac[np.abs(sac[:, 0]) < .012]; prom = mid[np.argmax(mid[:, 1]+mid[:, 2])]; sym = hipb[(np.abs(hipb[:, 0]) < .02) & (hipb[:, 2] > np.quantile(hipb[:, 2], .8))]; st_, sb = sym[np.argmax(sym[:, 1])], sym[np.argmin(sym[:, 1])]
    inlet = (prom+[st_[0], st_[1], sym[:, 2].min()])/2; e = prom-st_; ax = np.cross([1., 0, 0], e); ax *= np.sign(ax[1])/np.linalg.norm(ax); tilt = np.degrees(np.arctan2(ax[2], ax[1])); lean = rot(min(tilt, 40)); up = lean[:, 1]
    head = lambda T=None: None; hv = np.concatenate([w(v) for i, (m, v, _) in Q.items() if re.search('parietal|occipital-bone|frontal-bone', i)]); hc = (hv.min(0)+hv.max(0))/2; hr = np.ptp(hv, 0).max()/2; shift = inlet+up*.030-lean@hc; W = lambda v: v@lean.T+shift
    for p in b.parts: v = p['_v']; v = W(np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)); v = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1); p['_v'] = v; u = v[np.unique(p['_f'])]; p['_lo'], p['_hi'] = u.min(0), u.max(0)
    T, new, old = X['T']['head']; nk = new; hd = np.mean([v.mean(0) for i, (m, v, _) in Q.items() if 'parietal' in i], 0)-nk; hd /= np.linalg.norm(hd); add_baby(b, Q, O, S, lambda v: W(w(v)), 'baby', lambda v: (v-nk)@hd-.004)
    for i in ('sacrum', 'coccyx', 'hip-bone.l', 'hip-bone.r', 'vertebra-l5', 'vertebra-l4', 'vertebra-l3'): m, v, f = F_[i]; add(b, i+'-mother', {**m, 'name': m['name']+' of the mother'}, v, f)
    b.write('birth'); HC_, NK, UP = W(w(np.array([nk])))[0]*0+lean@hc+shift, W(w(nk[None]))[0], up
    # poses: 4x4 about a pivot
    def M(R=np.eye(3), at=(0, 0, 0), to=None, s=1.): m = np.eye(4); A = np.asarray(R)*s; m[:3, :3] = A; at = np.asarray(at, float); m[:3, 3] = (at if to is None else np.asarray(to))-A@at; return m
    from scipy.spatial.transform import Rotation as Ro
    turn = lambda ax_, deg: Ro.from_rotvec(np.asarray(ax_)*np.radians(deg)).as_matrix(); root, nv = W(K['root'][None])[0], W(K['nv'][None])[0]; mir = lambda c: [round(float(x), 5) for x in c.T.flatten()]
    cent = W(body).mean(0); exit_ = np.array([0, sb[1]-.055, sb[2]-.030]); midp = np.array([0, (sb[1]+st_[1])/2-.02, (prom[2]+sb[2])/2-.025]); out = np.array([0, sb[1]-.10, sb[2]+.055]); I_ = np.eye(3)
    def step(to, spin, pitch, ext, twist=0, lips=0., ut=1., pl=None, cut=False):
        if pitch is None: t_ = inlet+UP*.07-[0, 0, .03]-to; c_ = turn(UP, spin)@(cent-HC_); pitch = np.degrees(np.arctan2(t_[2], t_[1])-np.arctan2(c_[2], c_[1]))     # the trunk follows the head through the inlet
        B = M(turn([1, 0, 0], pitch)@turn(UP, spin), HC_, to); n1 = (B@np.r_[NK, 1])[:3]; Hd = M(turn([0, 1, 0], twist)@turn([1, 0, 0], ext), n1)@B; p = {'baby': B, 'baby-head': Hd, 'uterus': M(s=ut, at=inlet), 'placenta': M(s=ut, at=inlet) if pl is None else pl}
        a, c = (p['placenta']@np.r_[root, 1])[:3], (B@np.r_[nv, 1])[:3]; o, q = nv-root, c-a; k = np.linalg.norm(q)/np.linalg.norm(o); R = Ro.align_vectors([q/np.linalg.norm(q)], [o/np.linalg.norm(o)])[0].as_matrix(); p['cord'] = M(R, root, a, k) if not cut else M(s=.001, at=root, to=a)
        for s_, g in (('l', 1), ('r', -1)): p['cervix.'+s_] = M(turn(lean[:, 2], 38*g*lips), inlet, inlet+lean[:, 0]*g*.050*lips+UP*.012*lips)@M(s=ut, at=inlet)
        return {k_: mir(v) for k_, v in p.items()}
    far = np.array([.03, sb[1]-.19, sb[2]+.20])
    P = [step(HC_, 0, 0, 0), step(HC_-UP*.018, -20, 0, 0, lips=1), step(midp, -90, None, 0, lips=1, cut=True), step(exit_, -90, None, -38, lips=1, cut=True), step(out, -30, None, -20, twist=30, lips=1, cut=True), step(far, 0, 60, 0, lips=1, ut=.75, cut=True), step(far, 0, 60, 0, lips=.6, ut=.62, pl=M(turn([1, 0, 0], 25), root, np.array([-.09, sb[1]-.10, sb[2]-.02])), cut=True)]
    json.dump(P, open(ROOT+'/raw/build/birth/steps.json', 'w')); print('pelvis: promontory', prom.round(3), 'symphysis', st_.round(3), sb.round(3), 'inlet depth %.0f mm, tilt %.0f; head radius %.0f mm' % (np.linalg.norm(e)*1e3, tilt, hr*1e3))

def build_fetus(st):
    if st == 'birth': birth(); return st
    if st in ('d1', 'd3', 'd6'): cells(st); return st
    b = Body(); Q, O, S, w, *_ = womb(b, st); add_baby(b, Q, O, S, w); b.write(st); return st
if __name__ == '__main__':
    import concurrent.futures as F
    with F.ProcessPoolExecutor(5) as ex: print(list(ex.map(build_fetus, sys.argv[1:] or ['d1', 'd3', 'd6', 'w12', 'w16', 'w20', 'w28', 'w36', 'birth'])))
