"""Body fat: how far the adult skin stands off the muscles as the share of fat changes, and the fat under it as a layer of its own.
The pattern (where fat goes first in men and women) is drawn from the usual distribution of fat under the skin; the amount is scaled so that the added volume weighs what it should.
fat.py  ->  raw/build/<sex>/skin.{t,t2}, fat.{json,v,f,t,t2}, public/data/<sex>/fat.json      t: most fat, t2: least"""
from rig import *
from scipy.ndimage import map_coordinates, binary_fill_holes
BASE, TOP, LOW = dict(male=.15, female=.30), dict(male=.42, female=.48), dict(male=.08, female=.20)
# thickness added, relative units ~ cm. Trunk: height from hips (0) to neck (1) -> front, side, back
TRUNK = dict(male=([-.12, .0, .15, .32, .50, .68, .85, 1.0], [2.5, 4.5, 8.5, 9.5, 7.5, 4.2, 2.6, 1.5], [4.0, 4.5, 5.8, 6.2, 5.0, 3.2, 2.2, 1.6], [5.0, 4.6, 3.6, 4.0, 3.4, 2.8, 2.6, 2.4]),
             female=([-.12, .0, .15, .32, .50, .68, .85, 1.0], [2.8, 5.0, 8.0, 6.8, 4.6, 3.8, 2.4, 1.5], [7.8, 7.8, 6.8, 5.0, 4.0, 3.0, 2.0, 1.5], [7.0, 6.2, 4.6, 4.4, 3.8, 3.2, 2.6, 2.4]))
LIMB = dict(male=dict(thigh=(4.4, 1.8), shank=(1.7, .7), foot=(.5, .3), arm=(3.0, 1.8), fore=(1.4, .5), hand=(.4, .25)), female=dict(thigh=(6.8, 2.6), shank=(2.5, .9), foot=(.6, .3), arm=(4.2, 2.6), fore=(1.7, .6), hand=(.45, .25)))
STILL = re.compile(r'eyebrow|eyelash|nail|perionyx|auricul|helix|tragus|concha|scapha|antitrag|antihel|triangular-fossa|cymba|crura|eminentia|lobule|orbital|nasal|philtrum|(?<![a-z])oral|lip|mouth|labial|hairs-of-head|parietal|occipital|digits')

def surface(sex, layer):
    d = f'{ROOT}/raw/build/{sex}/{layer}'; V, F = np.fromfile(d+'.v', '<f4').reshape(-1, 3).astype('f8'), np.fromfile(d+'.f', '<u4').reshape(-1, 3); J = json.load(open(d+'.json')); G = np.concatenate([F[q['f'][0]:sum(q['f'])]+q['v'][0] for q in J]); return V, G, J
def spread(v, f, step):
    t = v[f]; ar = np.linalg.norm(np.cross(t[:, 1]-t[:, 0], t[:, 2]-t[:, 0]), axis=1); rng = np.random.default_rng(0); i = rng.choice(len(t), int(ar.sum()/2/step**2*6), p=ar/ar.sum()); u = rng.random((len(i), 2)); u = np.where(u.sum(1, keepdims=True) > 1, 1-u, u); return t[i, 0]+(t[i, 1]-t[i, 0])*u[:, :1]+(t[i, 2]-t[i, 0])*u[:, 1:]
class Solid:
    """signed distance to the skin on a grid, inside negative"""
    def __init__(s, v, f, d=.004):
        s.d = d; seal = .0078/d; s.lo = v.min(0)-.03; sh = np.ceil((np.ptp(v, 0)+.06)/d).astype(int); g = np.zeros(sh, bool); g[tuple(((spread(v, f, d)-s.lo)/d).astype(int).T)] = True
        o = label(edt(~g) > seal, connectivity=1); solid = edt(o != o[0, 0, 0]) > seal;      # sealed first, so that nothing leaks in through gaps between regions
        s.solid = solid; s.sdf = np.where(solid, -edt(solid), edt(~solid))*d; s.vol = solid.sum()*d**3
    def at(s, a, p): return map_coordinates(a, ((p-s.lo)/s.d-.5).T, order=1, mode='nearest')
    def slope(s, a, p): n = np.stack([s.at(g, p) for g in np.gradient(a)], 1); return n/np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]

def pattern(sex, p, n):
    """relative thickness at points of the skin"""
    P, J = adult(sex); raw = np.fromfile(f'{ROOT}/raw/build/{sex}/bones.v', '<f4').reshape(-1, 3); q0 = json.load(open(f'{ROOT}/raw/build/{sex}/bones.json'))[0]; o = raw[q0['v'][0]]-P[q0['id']][1][0]; p = p-o; rng = np.random.default_rng(1)
    segs = C.defaultdict(list)
    for m, v, _ in P.values(): segs[seg(m)].append(v[rng.integers(0, len(v), 300)])
    names = list(segs); D = np.stack([cKDTree(np.concatenate(segs[s])).query(p)[0] for s in names], 1)
    for k, s in enumerate(names):      # the arm hangs beside the trunk: keep each side of the body to its own limbs
        if s[-2:] in ('.l', '.r'): D[:, k] += np.where(p[:, 0]*(1 if s[-1] == 'l' else -1) < 0, .5, 0)
        if s.startswith('thigh'): D[:, k] += np.clip((p[:, 1]+.02)/.1, 0, 1)*.06
        if s.startswith('hand'): D[:, k] += .015
    W = np.exp(-(D-D.min(1, keepdims=True))/.018); W /= W.sum(1, keepdims=True); T = np.zeros(len(p)); f = sex == 'female'
    along = lambda a, b: np.clip(((p-J[a])@(J[b]-J[a]))/((J[b]-J[a])@(J[b]-J[a])), 0, 1)
    for k, s in enumerate(names):
        kind, side = (s.split('.')+[''])[:2]; sx = 1 if side == 'l' else -1
        if kind == 'trunk':
            h, F_, S_, B_ = TRUNK[sex]; u = p[:, 1]/J['neck'][1]; ang = np.arctan2(p[:, 0], p[:, 2]+.02); c = np.cos(ang); t = np.where(c > 0, np.interp(u, h, F_), np.interp(u, h, B_))*c*c+np.interp(u, h, S_)*(1-c*c)
            if f: t += 3.4*np.exp(-(((np.abs(p[:, 0])-.085)/.085)**2+((u-.67)/.15)**2))*np.clip(p[:, 2]/.04+.5, 0, 1)
            else: t += .8*np.exp(-(((np.abs(p[:, 0])-.09)/.07)**2+((u-.68)/.12)**2))*np.clip(p[:, 2]/.05, 0, 1)
        elif kind in LIMB[sex]:
            a, b = {'thigh': ('hip', 'knee'), 'shank': ('knee', 'ankle'), 'foot': ('ankle', 'ankle'), 'arm': ('shoulder', 'elbow'), 'fore': ('elbow', 'wrist'), 'hand': ('wrist', 'wrist')}[kind]; x = along(f'{a}.{side}', f'{b}.{side}') if a != b else 0*T; hi, lo = LIMB[sex][kind]; t = hi+(lo-hi)*x
            if kind == 'thigh': t = t*(1+.25*np.clip(-n[:, 0]*sx, 0, 1)*(1-x)+(.25 if f else 0)*np.clip(n[:, 0]*sx, 0, 1)*(1-x)-.25*np.clip(n[:, 2], 0, 1))
            if kind == 'shank': t = t*(1-.55*np.clip(n[:, 2], 0, 1))
            if kind == 'arm': t = t*(1+.25*np.clip(-n[:, 2], 0, 1))
        elif kind == 'neck': t = (2.2 if not f else 1.8)*(1+.3*np.clip(n[:, 2], 0, 1))
        else:
            y = p[:, 1]-J['skull'][1]; front = np.clip((p[:, 2]-J['skull'][2])/.05, 0, 1); t = .15+1.7*np.exp(-((y+.035)/.032)**2)*(.45+.55*front)+1.6*np.clip((-y-.04)/.03, 0, 1)*front
        T += W[:, k]*t
    return T

def smooth_collar(V, U, inv, cards, top, low):
    """Interpolate the woman's fat offsets across the shared jaw/neck cut."""
    def ease(x):
        t = np.clip(x, 0, 1)
        return t * t * (3 - 2 * t)

    x, y, z = V.T
    front = ease((z + .115) / .065)
    band = ease((y - .570) / .038) * ease((.718 - y) / .038) * front
    band *= ease((.105 - np.abs(x + .006)) / .035)
    band[cards] = 0
    idx = np.flatnonzero(band)
    # Interpolate displacements at the original vertices, not the 0.1 mm
    # rounded positions used to estimate volume. Thin seam triangles would
    # otherwise inherit abrupt changes of normal at either morph endpoint.
    kernel = cKDTree(V[idx]).sparse_distance_matrix(cKDTree(U), .024, output_type='coo_matrix')
    kernel.data = np.exp(-0.5 * (kernel.data / .007) ** 2)
    kernel = kernel.tocsr()
    norm = np.asarray(kernel.sum(1))
    result = []
    for shape in (top, low):
        delta = (kernel @ (shape - U)) / norm
        if shape is low:
            # Almost no inward room over the superficial facial nerve.
            jaw = ease((V[idx, 1] - .620) / .038) * ease((np.abs(V[idx, 0] + .006) - .018) / .024)
            delta *= (1 - .9 * jaw)[:, None]
        target = shape[inv]
        target[idx] += (V[idx] + delta - target[idx]) * band[idx, None]
        result.append(target)
    return result


def previous_points(folder, name):
    return np.fromfile(folder / name, '<f4').reshape(-1, 3).astype(float)


def head_weight(points):
    """Only the upper neck and head may change during a face refit."""
    t = np.clip((points[:, 1] - .590) / .040, 0, 1)
    return (t * t * (3 - 2 * t))[:, None]


def keep_body_shapes(folder, v, cards, high, low):
    # Sampling the whole mesh again changes even distant fat offsets when
    # a head edit changes the seed population. Match by rest position,
    # since the number of vertices per skin region can also change.
    old = previous_points(folder, 'skin.v')
    body = v[:, 1] < .630
    body[cards] = False
    p = v[body]
    dist, idx = cKDTree(old).query(p)
    if np.any(dist[p[:, 1] <= .590] > 1e-7):
        raise ValueError('Body reference and current skin differ below the neck')
    weight = head_weight(p)
    for name, target in [('skin.t', high), ('skin.t2', low)]:
        original = previous_points(folder, name)[idx] + (p - old[idx])
        target[body] = original + weight * (target[body] - original)


def refit_fat_surface(folder, v, f):
    """Keep the original fat topology and fit only its upper end."""
    import igl

    old = previous_points(folder, 'fat.v')
    faces = np.fromfile(folder / 'fat.f', '<u4').reshape(-1, 3)
    weight = head_weight(old)
    head = weight[:, 0] > 0
    p = old[head]
    _, _, on = igl.point_mesh_squared_distance(p, v, f.astype(np.int64))
    # Use a continuous field. A fixed neighbour count can flip tiny
    # marching-cubes triangles when adjacent vertices pick different sets.
    tree = cKDTree(p)
    kernel = tree.sparse_distance_matrix(tree, .012, output_type='coo_matrix')
    kernel.data = np.exp(-0.5 * (kernel.data / .003)**2)
    kernel = kernel.tocsr()
    old[head] += weight[head] * (kernel @ (on - p)) / np.asarray(kernel.sum(1))
    return old, faces, weight


def build(sex, body_from=None):
    V, F, J = surface(sex, 'skin'); quiet = np.zeros(len(V), bool); groin = np.zeros(len(V), bool)
    for q in J: quiet[q['v'][0]:sum(q['v'])] = bool(STILL.search(q['id'])); groin[q["v"][0]:sum(q["v"])] = bool(re.search("urogenital|pubic-hair", q["id"]))
    # Alpha cards have no volume. Leave them out of the solid and swept area.
    shell = np.concatenate([F[q['f'][0]:sum(q['f'])] for q in J
                            if not re.search('hairs-of-head|eyebrow|eyelash', q['id'])])
    S = Solid(V, shell); wide = gaussian_filter(S.sdf, .010/S.d); soft = gaussian_filter(S.sdf, .018/S.d); U, inv = np.unique(np.round(V, 4), axis=0, return_inverse=True); inv = inv.reshape(-1); still_ = np.zeros(len(U)); np.maximum.at(still_, inv, quiet.astype(float))
    _, nb = cKDTree(U).query(U, 13); n0 = S.slope(wide, U); n = S.slope(gaussian_filter(S.sdf, .022/S.d), U)      # broad directions, so that folds do not pinch
    pick = np.random.default_rng(3).permutation(len(U))[:14000]; fd, fj = cKDTree(U[pick]).query(U, 48); fw = np.exp(-fd**2/(2*.016**2))*((n0[pick][fj]*n0[:, None]).sum(-1) > .1)+1e-9; fw /= fw.sum(1, keepdims=True); flow1 = lambda X: (X[pick][fj]*fw[..., None]).sum(1); flow = lambda X: flow1(flow1(flow1(X)))
    def even(x, k):
        for _ in range(k): x = .4*x+.6*x[nb].mean(1)
        return x
    # regions that keep their shape, with a soft edge
    dq = cKDTree(U[still_ > 0]).query(U)[0]; free = np.clip(dq/.022, 0, 1); free = .06+.94*free*free*(3-2*free); T = even(pattern(sex, U, n)*free, 12)
    room = np.full(len(U), .2)       # room before the skin meets another part of the body
    out_ = np.zeros(len(U), bool)      # pieces lying just under other skin (nipple, areola) count room only once they are outside
    for t in np.arange(.002, .2, .004): s_ = S.at(S.sdf, U+n*t); room = np.where((room == .2) & out_ & (s_ < -.001), t, room); out_ |= s_ > 0
    tri = inv[shell]; tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
    c3 = np.cross(U[tri[:, 1]]-U[tri[:, 0]], U[tri[:, 2]]-U[tri[:, 0]]); big = ((c3*n[tri].mean(1)).sum(1) > .3*np.linalg.norm(c3, axis=1)) & (S.at(S.sdf, U[tri].mean(1)) > -.004); out = tri[big]
    vol0 = S.vol-.5*S.d*np.linalg.norm(c3, axis=1)[big].sum()/2-(.0045 if sex == 'male' else .0035)      # less the air in the lungs
    f0 = BASE[sex]; lean = 1/(1/1.1+f0/(1-f0)/.9)*vol0*1000; kg = lambda pct: lean/(1-pct); M0 = kg(f0)
    fatty = lambda dv: (f0*M0+.9*1000*dv)/(M0+.9*1000*dv)
    # Keep the eyelid/globe fit and the attached cards stationary. Blend
    # down the cheek into the ordinary facial fat distribution.
    stop = np.clip(((1.571 if sex == 'male' else .742)-U[:, 1])/.05, 0, 1)
    stop = stop*stop*(3-2*stop)
    cards = np.concatenate([np.arange(q['v'][0], sum(q['v'])) for q in J
                            if re.search('hairs-of-head|eyebrow|eyelash', q['id'])])
    stop[inv[cards]] = 0
    def grown(k):
        """fat smooths the shape under it as well as standing out from it"""
        t = np.minimum(T*k, .46*room); t = even(np.minimum(even(t, 10), .5*room), 4); a = np.clip(t/.025, 0, 1)*.75; bulge = S.at(soft, U); D = n*(t-a*np.clip(bulge+.002, -.012, .012))[:, None]; return U+(D+(flow(flow(D))-D)*free[:, None])*stop[:, None]
    def volume(W):
        """swept between the outer skin and the same skin moved"""
        rate = lambda s: (lambda X: (np.cross(X[out[:, 1]]-X[out[:, 0]], X[out[:, 2]]-X[out[:, 0]])/2*(W-U)[out].mean(1)).sum())(U+s*(W-U)); return (rate(0)+4*rate(.5)+rate(1))/6
    need = (TOP[sex]*M0-f0*M0)/(1-TOP[sex])/900; lo, hi = .002, .02
    for _ in range(8):
        k = (lo+hi)/2; lo, hi = (k, hi) if volume(grown(k)) < need else (lo, k)
    top = grown(k); dv = volume(top)
    deep = np.concatenate([q for l in ('muscles', 'bones', 'joints', 'vessels', 'nerves', 'lymph', 'organs') for a, b, _ in [surface(sex, l)] for q in (a, spread(a, b, .006))]); inside = S.at(S.sdf, deep) < -.0005; deep = deep[inside]; g = cKDTree(deep).query(U)[0]; g = np.minimum(g, even(g[nb].min(1), 3)); room2 = np.clip(g-.0015, 0, .03)*free
    want = (f0-LOW[sex])*M0/(1-LOW[sex])/900; wide_ = np.clip(dq/.06, 0, 1); wide_ = wide_*wide_*(3-2*wide_); gz = np.zeros(len(U)); np.maximum.at(gz, inv, groin.astype(float)); gd = np.clip((cKDTree(U[gz > 0]).query(U)[0]-.03)/.07, 0, 1); wide_ = wide_*gd*gd*(3-2*gd); clamp = lambda D: D*np.minimum(1, room2*.85/np.maximum(-(D*n0).sum(1), 1e-9))[:, None]; cut = lambda k: (lambda D: U+clamp(D+(flow(flow(D))-D)*wide_[:, None]))(wide_[:, None]*-n0*even(np.minimum(even(np.minimum(room2*.8, T*k), 8), room2*.8), 6)[:, None]); lo, hi = 0, .04
    for _ in range(8):
        k2 = (lo+hi)/2; lo, hi = (k2, hi) if -volume(cut(k2)) < want else (lo, k2)
    low = U+(cut(k2)-U)*stop[:, None]
    if sex == 'female':
        high_skin, low_skin = smooth_collar(V, U, inv, cards, top, low)
        if body_from:
            keep_body_shapes(body_from, V, cards, high_skin, low_skin)
        # Sample the same field on the volume grid and the underlying fat.
        first = np.unique(inv, return_index=True)[1]
        top, low = high_skin[first], low_skin[first]
        dv = volume(top)
    else:
        high_skin, low_skin = top[inv], low[inv]
    dl = volume(low); pc = [fatty(dl), f0, *(fatty(volume(U+(top-U)*x)) for x in (.25, .5, .75)), fatty(dv)]
    d = f'{ROOT}/raw/build/{sex}/'; high_skin.astype('<f4').tofile(d+'skin.t'); low_skin.astype('<f4').tofile(d+'skin.t2')
    # the fat itself: just under the skin, and following it
    bald = np.concatenate([F[q['f'][0]:sum(q['f'])] for q in J if not re.search('hair|eyebrow|eyelash|nail', q['id'])]); fine = Solid(V, bald, .003); g = gaussian_filter(fine.sdf, .8); g = g-np.quantile(fine.at(g, U[out].mean(1)), .1)+.0025; fv, ff, _, _ = marching_cubes(g, 0); fv = fine.lo+(fv+.5)*fine.d; lab = trimesh_main(fv, ff); fv, ff = lab
    if body_from:
        fv, ff, weight = refit_fat_surface(body_from, fv, ff)
    dd, jj = cKDTree(U).query(fv, 6); w = 1/(dd+1e-4); w /= w.sum(1, keepdims=True); mv = lambda X: fv+((X-U)[jj]*w[..., None]).sum(1); ft, fl = mv(top), mv(low)
    if body_from:
        for name, target in [('fat.t', ft), ('fat.t2', fl)]:
            original = previous_points(body_from, name)
            target[:] = original + weight * (target - original)
    fv.astype('<f4').tofile(d+'fat.v'); ff.astype('<u4').tofile(d+'fat.f'); ft.astype('<f4').tofile(d+'fat.t'); fl.astype('<f4').tofile(d+'fat.t2'); size = float(np.ptp(fv, 0).max())
    json.dump([dict(id='subcutaneous-fat', size=size, v=[0, len(fv)], f=[0, len(ff)])], open(d+'fat.json', 'w'))
    parts = [p for p in json.load(open(d+'manifest-parts.json', encoding='utf8')) if p['layer'] != 'fat']; b = [round(float(x), 5) for x in (*fv.min(0), *fv.max(0))]
    parts.append(dict(id='subcutaneous-fat', slug='subcutaneous-fat', name='Subcutaneous fat', layer='fat', system='integumentary', group=['Skin', 'Fat under the skin'], color='#e9c46f', src='derived', box=b)); json.dump(parts, open(d+'manifest-parts.json', 'w', encoding='utf8'), ensure_ascii=False)
    table = [[round(100*float(x), 1), w] for x, w in zip(pc, (-1, 0, .25, .5, .75, 1))]
    calibration = dict(base=100*f0, lean=round(lean, 1), table=table)
    if body_from:
        # Keep intermediate slider positions fixed as well as endpoints.
        calibration = json.loads((body_from / 'body-fat.json').read_text())
        table = calibration['table']
    json.dump(calibration, open(f'{ROOT}/public/data/{sex}/fat.json', 'w'))
    assert all(a[0] < b[0] for a, b in zip(table, table[1:])), table; assert np.isfinite(top).all() and np.isfinite(low).all()
    return f'{sex}: volume {S.vol*1000:.1f} l, {M0:.0f} kg at {f0:.0%}; added {dv*1000:.1f} l of {need*1000:.1f}, taken {-dl*1000:.1f} of {want*1000:.1f}; table {table}; deepest {np.linalg.norm(top-U, axis=1).max()*100:.1f} cm; k {k:.4f}'
def trimesh_main(v, f):
    import trimesh; m = max(trimesh.Trimesh(v, f, process=False).split(only_watertight=False), key=lambda q: len(q.faces)); f = np.asarray(m.faces); v = np.asarray(m.vertices)
    c = np.cross(v[f[:, 1]]-v[f[:, 0]], v[f[:, 2]]-v[f[:, 0]]); return v, f if (c*v[f[:, 0]]).sum() > 0 else f[:, ::-1]

if __name__ == '__main__':
    import argparse
    import concurrent.futures as X
    from pathlib import Path
    parser = argparse.ArgumentParser()
    parser.add_argument('sex', nargs='*')
    parser.add_argument('--body-from', type=Path, help='Prior female build directory for a face-only refit')
    args = parser.parse_args()
    if args.body_from:
        if args.sex != ['female']:
            parser.error('--body-from requires the female build alone')
        print(build('female', args.body_from), flush=True)
        sys.exit(0)
    with X.ProcessPoolExecutor(2) as ex:
        for r in ex.map(build, args.sex or ('male', 'female')): print(r, flush=True)
