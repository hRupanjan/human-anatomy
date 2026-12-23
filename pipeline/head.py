"""Fit the CC0 MakeHuman hm08 head to the two assembled adults. Y up, millimetres."""

import io
import itertools
import json
import re
import subprocess
import sys
from pathlib import Path

import igl
import numpy as np
from PIL import Image
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'raw'
ASSETS = RAW / 'mhassets'
HAIR = {'male': 'short04', 'female': 'ponytail01'}
CARDS = {'eyebrow': 'eyebrows/eyebrow003', 'eyelashes': 'eyelashes/eyelashes01'}
JOIN = {'male': 1477.35, 'female': 630.35}


def obj(path, body=False):
    v, uv, faces, groups = [], [], [], {}
    group = ''
    for line in path.read_text(encoding='utf8').splitlines():
        if line.startswith('v '):
            v.append(line.split()[1:4])
        elif line.startswith('vt '):
            uv.append(line.split()[1:3])
        elif line.startswith('g '):
            group = line.split()[1]
        elif line.startswith('f '):
            words = line.split()[1:]
            if body and group != 'body':
                if group in ('joint-l-eye', 'joint-r-eye'):
                    groups.setdefault(group, set()).update(int(w.split('/')[0]) - 1 for w in words)
                continue
            corners = [[int(i) - 1 for i in w.split('/')[:2]] for w in words]
            faces.extend([[corners[0], a, b] for a, b in itertools.pairwise(corners[1:])])
    f, t = np.array(faces).transpose(2, 0, 1)
    return np.array(v, float) * 100, f, np.array(uv, float)[t], groups


def base(sex):
    repo = RAW / 'makehuman'
    assert b'CC0' in (repo / 'makehuman/data/3dobjs/base.obj').read_bytes()[:1000]
    v, f, uv, groups = obj(repo / 'makehuman/data/3dobjs/base.obj', True)
    assert f.max() < 13380 and len(f) == 2 * 13378  # hm08 body quads
    # The archive checkout can be sparse. Read targets without modifying its index.
    targets = {f'macrodetails/{ancestry}-{sex}-young': 1 / 3 for ancestry in ('african', 'asian', 'caucasian')}
    if sex == 'female':
        # Average proportions are the neutral hm08 setting. Keep the full
        # young female blend and shape the soft tissue before registration.
        targets.update({
            'head/head-oval': 0.12,
            'chin/chin-width-decr': 0.74,
            'chin/chin-prominent-incr': 0.22,
            'eyebrows/eyebrows-trans-backward': 0.55,
            'nose/nose-scale-horiz-decr': 0.55,
            'nose/nose-scale-depth-decr': 0.20,
            'mouth/mouth-upperlip-height-decr': 0.20,
            'mouth/mouth-lowerlip-height-decr': 0.48,
            'mouth/mouth-lowerlip-volume-decr': 0.25,
            'mouth/mouth-cupidsbow-incr': 0.38,
            'mouth/mouth-angles-up': 0.46,
            'mouth/mouth-scale-horiz-incr': 0.18,
            'mouth/mouth-scale-depth-decr': 0.19,
        })
        for side in 'lr':
            targets[f'eyes/{side}-eye-eyefold-down'] = 0.18
            targets[f'cheek/{side}-cheek-trans-up'] = 0.38
            targets[f'cheek/{side}-cheek-bones-incr'] = 0.24
            targets[f'cheek/{side}-cheek-volume-decr'] = 0.18
    for target, weight in targets.items():
        name = f'makehuman/data/targets/{target}.target'
        data = subprocess.check_output(['git', '-C', repo, 'show', 'HEAD:' + name])
        assert b'CC0' in data[:1000]
        t = np.loadtxt(io.BytesIO(data))
        v[t[:, 0].astype(int)] += t[:, 1:] * (100 * weight)
    eyes = np.array([v[sorted(groups['joint-' + s + '-eye'])].mean(0) for s in 'lr'])
    # Separate UV islands inside the mouth and behind the eyelids would
    # otherwise occupy the anatomical teeth and globe volumes.
    u, w = uv.mean(1).T
    keep = ~(
        ((u < 0.155) & (w > 0.545) & (w < 0.635) & (v[f, 1].mean(1) > eyes[0, 1] - 40))
        | ((u > 0.755) & (w < 0.14))
    )
    return v, f[keep], uv[keep], eyes


def layer(d, name):
    p = json.loads((d / (name + '.json')).read_text())
    v = np.fromfile(d / (name + '.v'), '<f4').reshape(-1, 3).astype(float) * 1000
    f = np.fromfile(d / (name + '.f'), '<u4').reshape(-1, 3).astype(np.int64)
    return {a['id']: (v[a['v'][0] : sum(a['v'])], f[a['f'][0] : sum(a['f'])]) for a in p}


def merge(pairs):
    v, f, n = [], [], 0
    for a, b in pairs:
        v.append(a)
        f.append(b + n)
        n += len(a)
    return np.vstack(v), np.vstack(f)


def smooth(x):
    t = np.clip(x, 0, 1)
    return t * t * (3 - 2 * t)


def closest(v, f, p, k=12):
    """nearest point on the surface: exact against the k triangles with the nearest centres"""
    t = v[f]
    j = cKDTree(t.mean(1)).query(p, k)[1]
    a, b, c = t[j, 0], t[j, 1], t[j, 2]
    P = p[:, None]
    ab, ac = b - a, c - a
    n = np.cross(ab, ac)
    n2 = (n * n).sum(-1) + 1e-30
    # project onto the plane, then clamp to the triangle by barycentric weights
    q = P - ((P - a) * n).sum(-1, keepdims=True) * n / n2[..., None]

    def bary(x):
        v0, v1, v2 = ab, ac, x - a
        d00, d01, d11, d20, d21 = (
            (v0 * v0).sum(-1),
            (v0 * v1).sum(-1),
            (v1 * v1).sum(-1),
            (v2 * v0).sum(-1),
            (v2 * v1).sum(-1),
        )
        den = d00 * d11 - d01 * d01 + 1e-30
        return (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den

    u, w = bary(q)
    inside = (u >= 0) & (w >= 0) & (u + w <= 1)

    def seg(x, y):
        d = y - x
        s = np.clip(((P - x) * d).sum(-1) / ((d * d).sum(-1) + 1e-30), 0, 1)
        return x + s[..., None] * d

    cand = np.stack([np.where(inside[..., None], q, seg(a, b)), seg(b, c), seg(c, a)], 2)
    d = ((cand - P[:, :, None]) ** 2).sum(-1)
    d = np.where(inside[..., None], np.stack([d[..., 0], np.inf + 0 * d[..., 0], np.inf + 0 * d[..., 0]], -1), d)
    i = d.reshape(len(p), -1).argmin(1)
    return cand.reshape(len(p), -1, 3)[np.arange(len(p)), i]


def cut(v, f, z, d):
    """the part of a surface on one side of the plane at height z (d=1 above, -1 below); cut edges share their new points"""
    s = (v[:, 1] - z) * d
    pos = s[f] >= 0
    n = pos.sum(1)
    out = [f[n == 3]]
    nv = [v]

    def mid(i, j):
        e = np.sort(np.stack([i, j], 1), 1)
        key = e[:, 0] * len(v) + e[:, 1]
        u, inv = np.unique(key, return_inverse=True)
        a, b = u // len(v), u % len(v)
        t = (s[a] / (s[a] - s[b]))[:, None]
        base = sum(len(x) for x in nv)
        nv.append(v[a] + t * (v[b] - v[a]))
        return base + inv.ravel()

    for m in (1, 2):
        g = f[n == m]
        pg = pos[n == m]
        odd = np.argmax(pg if m == 1 else ~pg, 1)
        g = np.stack(
            [g[np.arange(len(g)), (odd + k) % 3] for k in range(3)], 1
        )  # the lone vertex first, order kept
        if not len(g):
            continue
        ab, ac = mid(g[:, 0], g[:, 1]), mid(g[:, 0], g[:, 2])
        if m == 1:
            out.append(np.stack([g[:, 0], ab, ac], 1))
        else:
            out += [np.stack([ab, g[:, 1], g[:, 2]], 1), np.stack([ab, g[:, 2], ac], 1)]
    V = np.concatenate(nv)
    F = np.concatenate(out).astype(int)
    if not len(F):
        return np.zeros((0, 3)), np.zeros((0, 3), int)
    u, inv = np.unique(F, return_inverse=True)
    W, k = np.unique(
        np.round(V[u], 7), axis=0, return_inverse=True
    )  # the same cut point from both sides is one point
    return W, k.ravel()[inv].reshape(-1, 3)


def centre(v):
    return (v.min(0) + v.max(0)) * 0.5


def landmarks(sex, skin, nerves, v, eyes):
    globes = np.array([centre(nerves['sclera.' + s][0]) for s in 'lr'])
    mid = globes.mean(0)
    origins = eyes.mean(0)

    def pair(name):
        return np.vstack([skin[name + '.' + s][0] for s in 'lr'])

    nose = pair('nasal-region')
    chin = pair('mental-region')
    crown = pair('parietal-region')
    lip = pair('labial-commissure')
    # Work in eye-centred local coordinates. Use both globe centres for the
    # transverse scale, with vertical and sagittal scales set by the skull.
    A = [*eyes, v[297], v[747], v[5162], v[881], v[474]]
    B = [
        *globes,
        nose[nose[:, 2].argmax()],
        [mid[0], chin[:, 1].min(), chin[:, 2].max() - 8],
        [mid[0], chin[:, 1].min() + 14, chin[:, 2].max()],
        [mid[0], crown[:, 1].max(), mid[2] - 69],
        [mid[0], lip[:, 1].mean(), lip[:, 2].max()],
    ]
    if sex == 'female':
        B[2] = B[2] - [0, 0, 2.5]
        B[3][1] += 4
        B[4][1] += 3
        B[6][2] += 1
    for i, s in enumerate('lr'):
        sign = 1 if i == 0 else -1
        tragus = centre(skin['tragus.' + s][0])
        A.extend([origins + [sign * 69, -18, -79], origins + [sign * 52, -74, -49]])
        jaw = [sign * 55, -74, -48] if sex == 'male' else [sign * 42, -78, -48]
        B.extend([tragus, mid + jaw])
        # Stabilise the lid frame so the nose and forehead cannot drag it along.
        for delta in ([0, 0, 13], [sign * 12, 0, 7], [-sign * 10, 0, 9]):
            A.append(eyes[i] + delta)
            B.append(globes[i] + delta)
    A, B = np.array(A), np.array(B)
    affine = np.linalg.lstsq(np.c_[A - origins, np.ones(len(A))], B - mid, rcond=None)[0]

    def initial(p):
        return (p - origins) @ affine[:3] + affine[3] + mid

    # Smoothly follow the scalp, temple and jaw. Never use dense closest
    # points on the features (particularly the scan's closed eyelids).
    sv, sf, labels = surface(skin, JOIN[sex])
    sel = scalp_candidates(v, origins)
    x, y, z = (v[sel] - origins).T
    sel = sel[(y > -85) & ((y > 40) | (z < -38) | (abs(x) > 52)) & (abs(x) < 76)]
    samples = v[sel[np.unique(np.round(v[sel] / 14), axis=0, return_index=True)[1]]]
    q = initial(samples)
    _, _, on = igl.point_mesh_squared_distance(q, sv, sf)
    a = np.vstack([A, samples])
    delta = 0.78 * (on - q)
    if sex == 'female':
        # Follow the cranium, but leave widening the lower face to contain().
        x, y, z = (samples - origins).T
        face = smooth((z + 90) / 40) * smooth((55 - y) / 40)
        delta[:, 0] *= 1 - face * (delta[:, 0] * x > 0)
        delta[:, 1:] *= 1 - 0.75 * face[:, None]
    b = np.vstack([B, q + delta])
    # Regularised thin-plate displacement field in units of a head width.
    reg = np.r_[np.full(len(A), 0.001), np.full(len(q), 0.045)]
    rbf = RBFInterpolator((a - origins) / 100, b - initial(a), smoothing=reg)

    def warp(p):
        return initial(p) + rbf((p - origins) / 100)

    out = v.copy()
    near = v[:, 1] > origins[1] - 220
    out[near] = warp(v[near])
    if sex == 'female':
        # Limit transverse stretch between the pinned lids and jaw. Keep
        # the ear anchors, midline features and the neck transition fixed.
        x, y, z = (out - mid).T
        side = smooth((abs(x) - 18) / 27) * smooth((z + 65) / 46)
        jaw = smooth((-y - 8) / 63) * smooth((y + 151) / 38)
        chin = smooth((-y - 78) / 24) * smooth((z + 22) / 25)
        cheek = smooth((-y - 10) / 28) * smooth((82 + y) / 32)
        out[:, 0] -= np.sign(x) * side * (jaw * (7.5 + 3 * chin) + 1.8 * cheek)
        # Round the malar region above a narrower, gently tapering jaw.
        malar = np.exp(-0.5 * (((abs(x) - 40) / 17)**2 + ((y + 25) / 14)**2))
        out[:, 2] += 3.4 * malar * smooth((z + 19) / 25)
        out[:, 0] -= 4.6 * np.sign(x) * side * jaw * smooth((y + 139) / 55)
        chin_tip = np.exp(-0.5 * ((y + 103) / 19)**2) * smooth((z + 10) / 35)
        out[:, 0] -= 0.078 * x * chin_tip
        out[:, 1] += 2.3 * chin_tip * smooth((abs(x) - 7) / 27)
        # Compress both lips towards the closed seam, with the strongest
        # falloff below the centre. Leave room for the incisors behind it.
        dy = out[:, 1] - B[6, 1]
        lips = np.exp(-0.5 * ((x / 21)**2 + (dy / 13)**2)) * smooth((z - 16) / 16)
        out[:, 1] -= 0.35 * dy * lips
        out[:, 2] -= 3.0 * lips
    print(
        sex,
        'landmark errors mm (eyes, nose, chin, mental, crown, lips, ears and jaw)',
        np.linalg.norm(warp(A) - B, axis=1).round(2),
    )
    return out, globes, (sv, sf, labels)


def scalp_candidates(v, origin):
    return np.where((v[:13380, 1] > origin[1] - 130) & (abs(v[:13380, 0]) < 110))[0]


def surface(skin, z):
    pairs, labels = [], []
    for name, (v, f) in skin.items():
        if name.split('.')[0] in (*CARDS, 'hairs-of-head') or v[:, 1].max() < z - 30:
            continue
        g = f[v[f, 1].max(1) >= z - 30]
        pairs.append((v, g))
        labels.extend([name] * len(g))
    return *merge(pairs), np.array(labels)


def refine(v, f, uv):
    # One Loop subdivision pass, interpolating UVs separately at seams.
    edges, inv = np.unique(
        np.sort(np.vstack([f[:, [i, (i + 1) % 3]] for i in range(3)])), axis=0, return_inverse=True
    )
    a, b, c = f.T
    i, j, k = inv.reshape(3, -1) + len(v)
    mid = v[edges].mean(1)
    opposite = np.vstack([v[c], v[a], v[b]])
    count = np.bincount(inv.ravel())
    delta = np.zeros_like(mid)
    np.add.at(delta, inv.ravel(), opposite)
    interior = count == 2
    mid[interior] = 0.75 * mid[interior] + 0.125 * delta[interior]
    sums, deg = np.zeros_like(v), np.zeros(len(v))
    for p, q in [edges.T, edges.T[::-1]]:
        np.add.at(sums, p, v[q])
        np.add.at(deg, p, 1)
    use = deg > 0
    use[edges[~interior]] = False
    w = v.copy()
    w[use] += 0.375 * (sums[use] / deg[use, None] - v[use])
    u = np.concatenate([uv, 0.5 * (uv + np.roll(uv, -1, axis=1))], axis=1)
    return (
        np.vstack([w, mid]),
        np.vstack([np.c_[a, i, k], np.c_[i, b, j], np.c_[k, j, c], np.c_[i, j, k]]),
        np.vstack([u[:, t] for t in ([0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5])]),
    )


def ocular_surface(nerves, side):
    # Front intersections of parallel rays with the actual sclera/cornea,
    # including the asymmetric deformation of the female globes.
    a, b = merge([nerves[k + '.' + side] for k in ('sclera', 'cornea')])
    o, e1, e2 = a[b].transpose(1, 0, 2)
    e1, e2 = e1 - o, e2 - o

    def cross(a, b):
        return a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]

    det = cross(e1, e2)

    def front(p):
        result = []
        for batch in np.array_split(p, 1 + len(p) // 40):
            x = batch[:, None] - o
            u = cross(x, e2) / (det + 1e-16)
            v = cross(e1, x) / (det + 1e-16)
            z = o[:, 2] + u * e1[:, 2] + v * e2[:, 2]
            hit = (u >= -1e-6) & (v >= -1e-6) & (u + v <= 1.000001)
            result.extend(np.where(hit, z, -np.inf).max(1))
        return np.array(result)

    return front


def eye_fit(v, f, globes, fronts, sex):
    loops = igl.boundary_loop_all(f)
    for globe, front in zip(globes, fronts):
        loop = min(loops, key=lambda l: np.linalg.norm(v[l].mean(0) - globe))
        rim = v[loop]
        assert len(loop) == 28
        # Seat the mucosal rim just inside the sclera, with the external
        # lid margin projecting beyond it. Move the surrounding rings too.
        d, j = cKDTree(rim).query(v, 5)
        q = rim - globe
        q[:, 1] *= 1.28 if sex == 'male' else 1.08
        q[:, 1] += (0.2 if sex == 'male' else 1.0) - q[:, 1].mean()
        q[:, 0] -= 0.45 * q[:, 0].mean()
        if sex == 'female':
            # Draping the upper lid over the iris also brings the outer
            # corner down a little. Re-seat the rim on the measured globe.
            q[:, 1] += 0.10 - 0.58 * smooth((q[:, 1] + 2) / 7)
        q[:, 2] = np.sqrt(np.maximum(6, 12.45**2 - q[:, 0] ** 2 - q[:, 1] ** 2))
        depth = front(q + globe) - globe[2] - 0.32
        q[:, 2] = np.where(np.isfinite(depth), depth, q[:, 2])
        weight = np.exp(-0.5 * (d / 3.5) ** 2) / (d + 0.25)
        offset = ((q + globe - rim)[j] * weight[:, :, None]).sum(1)
        v += offset / np.maximum(weight.sum(1), 1e-10)[:, None] * np.exp(-0.5 * (d[:, :1] / 5) ** 2)
        v[loop] = q + globe


def fit(sex, d):
    skin = layer(d, 'skin-base')
    v, f, uv, eyes = base(sex)
    nerves = layer(d, 'nerves')
    fronts = [ocular_surface(nerves, side) for side in 'lr']
    w, globes, old = landmarks(sex, skin, nerves, v, eyes)
    eye_fit(w, f, globes, fronts, sex)
    z = JOIN[sex]
    # Keep the torso and shoulders of the source mesh out of the cut.
    near = (v[:, 1] > eyes[0, 1] - 205) & (abs(v[:, 0]) < 180)
    bindings = w.copy()
    w[~near, 1] = z - 100
    g = w[f, 1].max(1) > z - 25
    w, f, uv = refine(w, f[g], uv[g])
    sv, sf, _ = old
    reach = 12 + 55 * smooth((globes[0, 2] - w[:, 2] - 8) / 83)
    band = (w[:, 1] > z - 15) & (w[:, 1] < z + reach)
    p = w[band]
    on = closest(sv, sf, p, 32)
    on[:, 1] = p[:, 1]
    w[band] += (on - p) * smooth((z + reach[band] - p[:, 1]) / (reach[band] - 6))[:, None]
    return skin, w, f, uv, globes, old, fronts, bindings


def section(skin, z):
    """Slice every intersecting region once. Return the outer contour,
    excluding the inward-facing backs of the male atlas' region slabs."""
    pieces, edges = {}, []
    for name, (v, f) in skin.items():
        if name.split('.')[0] in (*CARDS, 'hairs-of-head'):
            continue
        if v[:, 1].max() < z:
            pieces[name] = v, f
        elif v[:, 1].min() < z:
            a, b = pieces[name] = cut(v, f, z, -1)
            e = igl.edges(b)
            edges.extend(a[e[(abs(a[e, 1] - z) < 0.0001).all(1)]])
    edges = np.array(edges)
    centre2 = centre(edges.reshape(-1, 3))
    centre2[1] = z

    def angle(p):
        return np.arctan2(p[..., 0] - centre2[0], p[..., 2] - centre2[2])

    # Cast a ray through each cut vertex; take the outermost intersection.
    points = np.unique(edges.reshape(-1, 3), axis=0)
    a, b = (edges - centre2)[:, :, [0, 2]].transpose(1, 0, 2)

    def cross(x, y):
        return x[..., 0] * y[..., 1] - x[..., 1] * y[..., 0]

    def radius(theta):
        u = np.stack([np.sin(theta), np.cos(theta)], axis=-1)[:, None]
        t = cross(a, u) / (cross(u, b - a) + 1e-15)
        return np.where((t >= -1e-6) & (t <= 1 + 1e-6), ((a + t[..., None] * (b - a)) * u).sum(2), 0).max(1)

    rad = radius(angle(points))
    points = points[np.linalg.norm(points - centre2, axis=1) >= rad - 0.00005]
    ring = points[angle(points).argsort()]
    return pieces, ring, centre2


def stitch(skin, w, f, uv, z):
    pieces, ring, c = section(skin, z)
    # Clip with UVs per corner to keep both sides of every texture seam.
    corners = np.c_[w[f].reshape(-1, 3), uv.reshape(-1, 2)]
    gap = 3
    a, g = cut(corners, np.arange(len(corners)).reshape(-1, 3), z + gap, 1)
    v, inv = np.unique(a[:, :3], axis=0, return_inverse=True)
    g, tex = inv.ravel()[g], a[g, 3:]
    neck = max(igl.boundary_loop_all(g), key=len)
    neck = np.array(neck)
    assert np.allclose(v[neck, 1], z + gap)

    def angle(p):
        return np.arctan2(p[:, 0] - c[0], p[:, 2] - c[2])

    # Connect to the contour at its actual height, preserving the taper
    # into the shoulders. Follow edge order around the upper boundary.
    _, upper, _ = section(skin, z + gap)
    if np.median(np.diff(np.unwrap(angle(v[neck])))) < 0:
        neck = neck[::-1]
    neck = np.roll(neck, -angle(v[neck]).argmin())
    s = np.unwrap(angle(v[neck]))
    s = 0.92 * np.maximum.accumulate(s) + 0.08 * np.linspace(s[0], s[0] + 2 * np.pi, len(s), endpoint=False)
    radius = np.interp(s, angle(upper), np.linalg.norm((upper - c)[:, [0, 2]], axis=1), period=2 * np.pi)
    v[neck] = c + np.c_[radius * np.sin(s), np.full(len(s), gap), radius * np.cos(s)]
    lo = np.arange(len(ring)) + len(v)
    v = np.vstack([v, ring])
    strip = []
    seq = np.argsort(np.r_[angle(ring), s])
    i = j = -1
    for event in seq:
        if event < len(lo):
            strip.append([lo[i], lo[i + 1], neck[j]])
            i += 1
        else:
            strip.append([lo[i], neck[j + 1], neck[j]])
            j += 1
    g = np.vstack([g, strip])
    tex = np.vstack([tex, np.zeros((len(strip), 3, 2))])
    # Relax slivers created where the plane passed close to an existing
    # vertex. Constrain the bottom ring exactly and protect the jaw.
    edges = igl.adjacency_matrix(g).tocsr().astype(float)
    deg = np.maximum(np.asarray(edges.sum(axis=1)).ravel(), 1)
    height = v[:, 1] - z
    falloff = 10 + 30 * smooth((c[2] + 60 - v[:, 2]) / 65)
    blend = 0.52 * smooth(1 - height / falloff)
    blend[lo] = 0
    for _ in range(12):
        v += (edges @ v / deg[:, None] - v) * blend[:, None]
    # The oral cavity is represented by the anatomy layers. Seal the
    # narrow slit behind the lips with dark mucosa, leaving both eyes open.
    (mouth,) = [l for l in igl.boundary_loop_all(g) if len(l) == 76]
    fill = np.c_[np.roll(mouth, -1), mouth, np.full(len(mouth), len(v))]
    v = np.vstack([v, v[mouth].mean(0) - [0, 0, 1.2]])
    return pieces, v, np.vstack([g, fill]), np.vstack([tex, np.full((len(fill), 3, 2), -1.0)])


def closed(v, f, globes, fronts):
    """Close the lower neck and the palpebral apertures for winding queries."""
    loops = igl.boundary_loop_all(f)
    assert len(loops) == 3
    for loop in loops:
        p = v[loop].mean(0)
        if len(loop) == 56:
            # A flat disk would falsely count the naturally exposed cornea
            # as penetration. Close along the measured optical surface.
            front = fronts[np.linalg.norm(globes - p, axis=1).argmin()]
            rim = v[loop]
            p[2] = front(p[None])[0]
            for t in np.linspace(0.12, 0.9, 7):
                ring = rim * (1 - t) + p * t
                ring[:, 2] = np.maximum(ring[:, 2], front(ring))
                nxt = np.arange(len(ring)) + len(v)
                f = np.vstack(
                    [f, np.c_[np.roll(loop, -1), loop, nxt], np.c_[np.roll(loop, -1), nxt, np.roll(nxt, -1)]]
                )
                v = np.vstack([v, ring])
                loop = nxt
        f = np.vstack([f, np.c_[np.roll(loop, -1), loop, np.full(len(loop), len(v))]])
        v = np.vstack([v, p])
    assert igl.is_edge_manifold(f)[0] and not igl.boundary_loop_all(f)
    return v, f


def samples(d, z):
    points, labels = [], []
    for layer_name in ('muscles', 'bones', 'nerves'):
        for name, (v, f) in layer(d, layer_name).items():
            if layer_name == 'nerves' and not name.startswith(('sclera.', 'cornea.')):
                continue
            if v[:, 1].max() < z:
                continue
            q = np.vstack([v[np.unique(f)], v[f].mean(1)])
            q = q[q[:, 1] > z + 0.1]
            points.append(q)
            labels.extend([layer_name + '/' + name] * len(q))
    return np.vstack(points), np.array(labels)


def soften_face(v, g, tex, mid):
    """Redistribute local pressure from the clearance pass over the cheeks."""
    x, y, depth = (v - mid).T
    cheek = smooth((abs(x) - 22) / 19) * smooth((69 - abs(x)) / 15)
    cheek *= smooth((depth + 35) / 30) * smooth((-y - 8) / 23) * smooth((y + 115) / 32)
    adj = igl.adjacency_matrix(g).tocsr().astype(float)
    deg = np.maximum(np.asarray(adj.sum(axis=1)).ravel(), 1)
    for _ in range(12):
        v += (adj @ v / deg[:, None] - v) * (0.46 * cheek[:, None])

    # Sample the shared lip seam after registration. Lift both corners
    # together and smooth the uneven pull of the muscles underneath.
    rim = v[np.unique(g[tex[:, 0, 0] < 0])]
    half = np.ptp(rim[:, 0]) / 2
    x, y, z = (v - centre(rim)).T
    near = (np.abs(x) < 55) & (np.abs(y) < 38) & (z > -24)
    weights = np.exp(-0.5 * ((v[near, :1] - rim[:, 0]) / 5)**2)
    line = (weights @ rim[:, 1]) / weights.sum(1)
    target = np.median(rim[:, 1]) - 0.9 + 4.3 * smooth((abs(x[near]) / half)**1.7)
    fall = smooth((55 - abs(x[near])) / 27) * smooth((z[near] + 24) / 20)
    v[near, 1] += (target - line) * fall * np.exp(-0.5 * (y[near] / 13)**2)
    lower = np.exp(-0.5 * ((x[near] / 17)**2 + ((y[near] + 10) / 6)**2))
    v[near, 1] += 1.8 * lower * fall


def soften_jaw(pieces, v, g, mid, z):
    """Fair the fitted jaw and the scan collar as one surface, in mm."""
    # Include both copies of the join. The field is evaluated at physical
    # positions, so coincident vertices move together across region borders.
    collar = [(a, b) for a, b in pieces.values() if a[:, 1].max() > z - 40]
    p, f = merge([(v, g), *collar])
    x, y, depth = (p - mid).T
    h = p[:, 1] - z
    # Reach below the original cut as well as up to the jaw. Keep the
    # chin tip, lips, ears and the posterior neck outside the smoothing band.
    front = smooth((depth + 96) / 45)
    band = smooth((h + 38) / 38) * smooth((77 - h) / 38) * front
    band *= smooth((80 - abs(x)) / 22) * (1 - smooth((depth - 4) / 24) * smooth((h - 9) / 22))
    # Let the under-chin plane recede gradually into the throat. Leave
    # extra space laterally for the platysma and the angle of the mandible.
    throat = band * smooth((38 - h) / 38) * smooth((40 - abs(x)) / 25)
    p[:, 2] -= 6.5 * throat
    p[:, 0] -= np.sign(x) * smooth((abs(x) - 15) / 30) * band * 1.5
    # The angle of the ramus is already narrow. Reduce the soft tissue
    # over it with a long falloff into the neck and up to the masseter.
    angle = np.exp(-0.5 * (((h - 45) / 22)**2 + ((depth + 45) / 26)**2))
    p[:, 0] -= 4.7 * np.sign(x) * smooth((abs(x) - 23) / 29) * angle * band
    # Fair the vertical furrow between the cheek and the masseter on the
    # connected surface, before splitting it into named regions.
    cheek = smooth((abs(x) - 18) / 18) * smooth((70 - abs(x)) / 14)
    cheek *= smooth((depth + 34) / 39) * smooth((-y - 9) / 15) * smooth((y + 115) / 28)
    # Smooth the temples and occiput into the crown. Stay off the pinna.
    crown = smooth((y - 8) / 38) * smooth((20 - depth) / 40)
    band = np.maximum.reduce([band, cheek, 0.52 * crown])
    active = np.flatnonzero(band > 0)

    # Normal component of the surface Laplacian. Integrate over triangle
    # area so the dense scan and sparse hm08 edges have equal influence.
    # Keep the cut on its original plane while relaxing across it.
    mobility = smooth(np.abs(h[active]) / 12)
    f = f[h[f].max(1) > -65]
    for radius in (9, 7, 5, 4):
        a, b, c = p[f].transpose(1, 0, 2)
        centres = (a + b + c) / 3
        area = np.cross(b - a, c - a)
        weights = cKDTree(p[active]).sparse_distance_matrix(cKDTree(centres), radius * 3, output_type='coo_matrix')
        weights.data = np.exp(-0.5 * (weights.data / radius) ** 2)
        n = weights @ area
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        weights.data *= np.linalg.norm(area, axis=1)[weights.col]
        avg = (weights @ centres) / np.maximum(np.asarray(weights.sum(1)), 1e-9)
        step = ((avg - p[active]) * n).sum(1)
        direction = n.copy()
        direction[:, 1] *= mobility
        scale = np.maximum((direction * n).sum(1), 0.55)
        p[active] += direction * (0.83 * band[active] * step / scale)[:, None]

    v[:] = p[:len(v)]
    start = len(v)
    for a, _ in collar:
        a[:] = p[start:start + len(a)]
        start += len(a)


def contain(d, z, v, f, globes, fronts):
    pts, names = samples(d, z)
    # Protect the superficial facial nerve and parotid structures separately
    # so the original eye, muscle and bone sample counts stay comparable.
    extra = []
    for name, pattern in [('nerves', 'facial-nerve-vii'), ('organs', 'parotid'), ('lymph', 'parotid')]:
        for key, (a, b) in layer(d, name).items():
            if pattern in key:
                extra.append(a[np.unique(b)])
    probes = np.vstack([pts, *extra])
    # Probe the whole head, including the mandible, teeth and the neck
    # muscles above the join. Use the exact nearest triangle for distance.
    for it in range(7):
        a, b = closed(v, f, globes, fronts)
        exterior = np.flatnonzero(np.abs(igl.fast_winding_number(a, b, probes)) < 0.5)
        ds, fi, q = igl.point_mesh_squared_distance(probes[exterior], a, b)
        dist = np.sqrt(ds)
        superficial = exterior >= len(pts)
        bad = exterior[(dist > 1) & ~superficial]
        print('pass', it, 'outside >1mm', len(bad), '/', len(pts), 'max mm', round(dist.max(initial=0), 2))
        if not it or it == 6:
            from collections import Counter

            print(Counter(names[bad].tolist()).most_common(12))
        if it == 6 or (not len(bad) and not superficial.any()):
            break
        # Sparse displacement constraints, pooled at a 3 mm spacing, then
        # spread with a Gaussian kernel. Never displace the welded cut.
        ok = ((dist > 0.2) | superficial) & (fi < len(f)) & (q[:, 1] > z + 1)
        p = q[ok]
        if not len(p):
            break
        delta = probes[exterior[ok]] - p
        order = np.argsort(-dist[ok])
        pick = order[np.unique(np.round(p[order] / 3), axis=0, return_index=True)[1]]
        p, delta = p[pick], delta[pick]
        width = max(4, 12 - 2 * it)
        mat = cKDTree(v).sparse_distance_matrix(cKDTree(p), width * 3, output_type='coo_matrix')
        mat.data = np.exp(-0.5 * (mat.data / width) ** 2)
        delta *= (1 + 1.1 / np.maximum(np.linalg.norm(delta, axis=1), 1e-8))[:, None]
        dx = (mat @ delta) / np.maximum(0.9, np.asarray(mat.sum(1)))
        lock = smooth((v[:, 1] - z) / 12)
        for eye in globes:
            # Protect the exposed margin and the two surrounding lid rings.
            # Scalp constraints otherwise pull the thin lower lid forward.
            xy = np.linalg.norm((v - eye)[:, :2] * [0.65, 1], axis=1)
            lock *= 1 - smooth((13 - xy) / 6) * smooth((v[:, 2] - eye[2]) / 5)
        v += dx * lock[:, None]
    for group in ('muscles/', 'bones/', 'nerves/'):
        total = np.char.startswith(names, group)
        print(
            group,
            total[bad].sum(),
            '/',
            total.sum(),
            'outside >1mm',
            round(total[bad].sum() * 100 / total.sum(), 4),
            '%',
        )
        if total[bad].any():
            raise ValueError(f'{group} samples outside by over 1 mm')
    return v


def complexion(image):
    """Balance baked-in shading on the young female diffuse map."""
    rgb = np.array(image, dtype=np.float32)
    # The face is sideways in the atlas. Use quarter-atlas pixel units,
    # with y measuring distance from the facial midline.
    y, x = np.mgrid[:image.height, :image.width]
    x = x * (504 / image.width)
    y = abs(y * (1008 / image.height) - 504)

    def spot(cx, cy, rx, ry):
        return np.exp(-0.5 * (((x - cx) / rx)**2 + ((y - cy) / ry)**2))

    skin = rgb[:, :, :3]
    eyes = spot(280, 56, 23, 32)
    mouth = spot(380, 0, 29, 51)
    lip = np.clip((skin[:, :, 0] - skin[:, :, 1] - 47) / 32, 0, 1) * mouth
    blend = 0.77 * eyes + 0.42 * mouth - 0.32 * lip
    skin += (np.array([229, 191, 165]) - skin) * blend[:, :, None]
    skin += spot(272, 55, 11, 28)[:, :, None] * [7, 7, 6]
    skin += spot(318, 78, 23, 33)[:, :, None] * [8, -6, -3]
    skin += lip[:, :, None] * [7, -3, -1]
    return Image.fromarray(np.clip(rgb, 0, 255).astype('uint8'))


def atlas(sex, tex, g):
    """Pack the face UV island and three alpha maps into one 2K WebP.
    Pixels outside those islands (including the unused MH body) stay clear."""
    out = Image.new('RGBA', (2048, 2048))
    rects = {
        'skin': (8, 8, 1008, 2016),
        'hairs-of-head': (1032, 8, 1008, 1008),
        'eyebrow': (1032, 1032, 496, 496),
        'eyelashes': (1544, 1032, 496, 496),
    }
    assets = {**CARDS, 'hairs-of-head': 'hair/' + HAIR[sex], 'skin': 'skins/young_caucasian_' + sex}
    for key, folder in assets.items():
        path = ASSETS / folder
        mat = (path / (path.name + '.mhmat')).read_text(encoding='utf8')
        assert 'CC0' in mat[:1000]
        name = re.search(r'^diffuseTexture\s+(\S+)', mat, re.MULTILINE)[1]
        image = Image.open(path / name).convert('RGBA')
        if key == 'skin':
            image = image.crop((1296, 352, 2048, 1760))
            if sex == 'female':
                image = complexion(image)
        if key in CARDS:
            from PIL import ImageFilter

            alpha = image.getchannel('A')
            blur = 1.25 if key == 'eyebrow' else 0.7
            if sex == 'female' and key == 'eyebrow':
                alpha = alpha.point(lambda x: min(255, 1.22 * x))
                blur = 0.55
            image.putalpha(alpha.filter(ImageFilter.GaussianBlur(blur)))
        x, y, width, height = rects[key]
        out.paste(image.resize((width, height), Image.Resampling.LANCZOS), (x, y))

    def coords(key, uv):
        x, y, width, height = rects[key]
        return ([x + 0.5, y + 0.5] + (uv * [1, -1] + [0, 1]) * [width - 1, height - 1]) / 2048

    # Untextured neck below the head UV island. The material also fades
    # the lower part of the face map to the body colour.
    head = (tex[:, :, 0].min(1) > 1296 / 2048) & (tex[:, :, 1].min(1) > 1 - 1760 / 2048)
    uv = np.zeros_like(tex)
    uv[head] = coords('skin', (tex[head] * 2048 - [1296, 288]) / [752, 1408])
    uv[tex[:, 0, 0] < 0] = [0.25, 0.997]  # oral mucosa
    # Fade the albedo along the true UV seam under the jaw. A horizontal
    # fade alone would leave a hard edge where the island turns up the ear.
    from PIL import ImageDraw
    from scipy.ndimage import distance_transform_edt

    seam = np.intersect1d(g[head], g[~head & (tex[:, 0, 0] >= 0)])
    mask = Image.new('L', (1024, 2048), 255)
    draw = ImageDraw.Draw(mask)
    for tri, t in zip(g[head], uv[head]):
        edge = t[np.isin(tri, seam)]
        if len(edge) >= 2:
            draw.line([tuple(p) for p in edge * 2048], fill=0, width=8)
    alpha = (255 * smooth(distance_transform_edt(np.asarray(mask)) / 100)).astype('uint8')
    face = out.crop((0, 0, 1024, 2048))
    face.putalpha(Image.fromarray(alpha))
    out.paste(face, (0, 0))
    # Encoding can take several seconds. Keep the last valid atlas visible
    # to the dev server and data validator until the replacement is ready.
    destination = ROOT / 'public/data' / sex / 'head.webp'
    pending = destination.with_suffix('.webp.tmp')
    out.save(pending, format='WEBP', quality=91, method=6)
    pending.replace(destination)
    return uv, coords, np.asarray(out)[:, :, 3]


def accessory(folder, w, before, v, faces, sex):
    path = ASSETS / folder
    a, f, uv, _ = obj(path / (path.name + '.obj'))
    data = (path / (path.name + '.mhclo')).read_text(encoding='utf8')
    assert 'CC0' in data[:1000]
    rows = [r.split() for r in data.split('verts 0')[1].splitlines() if r.strip() and r.split()[0].isdigit()][
        : len(a)
    ]
    assert len(rows) == len(a)
    if len(rows[0]) == 1:
        # The hm08 lash proxy references its dedicated helper vertices.
        # Sample their positions only; no helper faces are ever exported.
        a = w[np.array(rows, int).ravel()]
    else:
        table = np.array(rows, float)
        scale = []
        for i, axis in enumerate('xyz'):
            x, y, size = re.search('^' + axis + r'_scale\s+(\d+)\s+(\d+)\s+(\S+)', data, re.MULTILINE).groups()
            scale.append(abs(w[int(x), i] - w[int(y), i]) / float(size))
        a = (w[table[:, :3].astype(int)] * table[:, 3:6, None]).sum(1) + table[:, 6:] * scale
    # Carry the scalp clearance correction through the roots. The long
    # free end of the ponytail keeps its original shape.
    dist, j = cKDTree(before).query(a, 8)
    weights = 1 / (dist + 0.5) ** 2
    a += ((v - before)[j] * weights[:, :, None]).sum(1) / weights.sum(1)[:, None] * smooth(1 - dist[:, :1] / 45)
    if folder.startswith('eyelashes'):
        # Shorten the coarse lower fringe and seat its roots on the lid.
        for side in (-1, 1):
            sel = a[:, 0] * side > 0
            rim = next(l for l in igl.boundary_loop_all(faces) if len(l) == 56 and v[l, 0].mean() * side > 0)
            q = v[rim]
            lower = a[sel, 1] < q[:, 1].mean()
            dist, indices = cKDTree(q[:, :2]).query(a[sel, :2], 3)
            ww = 1 / (dist + 0.4) ** 2
            root = (q[indices] * ww[:, :, None]).sum(1) / ww.sum(1)[:, None]
            a[sel] = root + (a[sel] - root) * np.where(lower, 0.45, 0.75)[:, None] + [0, 0, 0.35]
    if folder.startswith('eyebrows'):
        # Contract across the arch and taper the outer third.
        for side in (-1, 1):
            sel = a[:, 0] * side > 0
            x, y = a[sel, :2].T
            weights = np.exp(-0.5 * ((x - x[:, None]) / 3.0) ** 2)
            arch = weights @ y / weights.sum(1)
            inner = smooth((x.mean() - x) * side / 19)
            if sex == 'female':
                t = (x - x.min()) / np.ptp(x)
                if side < 0:
                    t = 1 - t
                arc = 4 * t * (1 - t)
                a[sel, 1] = y.mean() + 3.5 + 4.2 * arc - 4 * t**4 + (y - arch) * (0.77 - 0.14 * inner)
            else:
                tail = smooth(((x - x.mean()) * side - 8) / 15)
                a[sel, 1] = arch + (y - arch) * (0.50 - 0.12 * tail) + 2.8 * inner
        _, _, pt = igl.point_mesh_squared_distance(a, v, faces)
        a = pt + [0, 0, 0.48]
    if folder == 'hair/short04':
        # Subdivide long facets before seating the cards. Retain some
        # separation between overlapping locks, including at the nape.
        a, f, uv = refine(a, f, uv)
        ds, idx, pt = igl.point_mesh_squared_distance(a, v, faces)
        p, q, r = v[faces[idx]].transpose(1, 0, 2)
        normal = np.cross(q - p, r - p)
        normal /= np.maximum(1e-10, np.linalg.norm(normal, axis=1, keepdims=True))
        a = pt + normal * (0.65 + 2.2 * np.tanh(np.sqrt(ds) / 8))[:, None]
    return a, f, uv


def roots(v, g, a, b, tex, alpha):
    """Project visible hair onto the scalp, in mm, independent of UV seams."""
    tri = a[b]
    area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) / 2
    rng = np.random.default_rng(8)
    i = rng.choice(len(b), size=int(area.sum()), p=area / area.sum())
    weights = rng.dirichlet(np.ones(3), len(i))
    u, w = (np.einsum('ij,ijk->ik', weights, tex[i]) * 2048).astype(int).T
    p = np.einsum('ij,ijk->ik', weights, tri[i])[alpha[w, u] > 90]
    ds, _, q = igl.point_mesh_squared_distance(p, v, g)
    # Ignore the free end of the ponytail. Smooth the edge over about 7 mm.
    cloud = cKDTree(q[ds < 14**2])

    def density(points):
        count = cloud.query_ball_point(points, 3.5, return_length=True)
        return smooth((count - 4) / 37)

    ds, _, q = igl.point_mesh_squared_distance(a, v, g)
    return density(v), np.maximum(density(q), smooth((np.sqrt(ds) - 7) / 7))


def split(v, f, uv):
    corners = np.c_[v[f].reshape(-1, 3), uv.reshape(-1, uv.shape[-1])]
    packed, inv = np.unique(corners, axis=0, return_inverse=True)
    return packed, inv.reshape(-1, 3)


def export(sex, skin, pieces, v, g, tex, before, w, old, mid):
    d = RAW / 'build' / sex
    sv, sf, labels = old
    centres = v[g].mean(1)
    ds, j, _ = igl.point_mesh_squared_distance(centres, sv, sf)
    print('nearest old skin mm, median and p95', np.percentile(np.sqrt(ds), [50, 95]).round(2))
    ids = labels[j]
    # Small ear landmarks can be narrower than a triangle. Reserve their
    # nearest available patch without taking the last face of another ID.
    for key in sorted(set(skin) - set(pieces) - set(ids)):
        if key.split('.')[0] in (*CARDS, 'hairs-of-head'):
            continue
        a, b = skin[key]
        dist, _, _ = igl.point_mesh_squared_distance(centres, a, b)
        for i in dist.argsort():
            if (ids == ids[i]).sum() > 2:
                ids[i] = key
                break
    uv, coords, alpha = atlas(sex, tex, g)
    hair = 'hair/' + HAIR[sex]
    a, b, t = accessory(hair, w, before, v, g, sex)
    # Spatial projection can cross the narrow gap behind the pinna.
    ear = np.array([bool(re.search('auricl|helix|tragus|concha', key)) for key in ids])
    if sex == 'female':
        # Two shallow frontal arches meet at a soft central dip.
        a, b, t = refine(a, b, t)
        x, y, depth = (a - mid).T
        sweep = smooth((depth + 50) / 60) * smooth((y - 2) / 40)
        centre_dip = 10 * np.exp(-0.5 * (x / 13)**2)
        temples = 12 * smooth((abs(x) - 26) / 26)
        a[:, 1] -= sweep * (2 + centre_dip + temples)
        a[:, 2] += sweep * 11
        ds, idx, pt = igl.point_mesh_squared_distance(a, v, g)
        height = a[:, 1] - JOIN[sex]
        front = smooth((a[:, 2] + 55) / 50) * smooth((height - 130) / 35)
        crown = smooth((height - 185) / 30) * smooth((a[:, 2] + 150) / 50)
        cap = smooth((height - 113) / 50) * smooth((a[:, 2] + 155) / 60)
        a += (pt - a) * (np.maximum.reduce([front, crown, cap]) * np.maximum(0, 1 - 1.1 / np.sqrt(ds + 1e-8)))[:, None]
        # The lower hairline crosses the forehead more obliquely. Seat
        # these cards on the outside even when a root started inside.
        p, q, r = v[g[idx]].transpose(1, 0, 2)
        normal = np.cross(q - p, r - p)
        normal /= np.maximum(1e-10, np.linalg.norm(normal, axis=1, keepdims=True))
        a += (pt + normal * (1.6 + 0.10 * np.sqrt(ds))[:, None] - a) * sweep[:, None]
    # Sample all strands before clipping cards against the ears. This
    # leaves continuous colour beneath the cut triangles above the helix.
    scalp, fringe = roots(v, g, a, b, coords('hairs-of-head', t), alpha)
    scalp[g[ear]] = 0
    if sex == 'male':
        _, near, on = igl.point_mesh_squared_distance(a[b].mean(1), v, g)
        # The outer helix overlaps the temple in profile. Clip only the
        # recessed bowl below the upper rim, keeping the locks behind it.
        rim = centre(skin['apex-of-auricle.l'][0])
        bowl = ear[near] & (on[:, 1] < rim[1] - 11) & (on[:, 2] > rim[2] - 10)
        b, t = b[~bowl], t[~bowl]
    locks = a, b, t
    groups = {key: [(np.c_[a, np.zeros((len(a), 3))], b)] for key, (a, b) in pieces.items()}
    skin_uv = np.dstack([uv, scalp[g]])
    for key in np.unique(ids):
        use = ids == key
        groups.setdefault(key, []).append(split(v, g[use], skin_uv[use]))
    for slug, folder in {**CARDS, 'hairs-of-head': 'hair/' + HAIR[sex]}.items():
        a, b, t = locks if folder == hair else accessory(folder, w, before, v, g, sex)
        coverage = fringe if folder == hair else np.ones(len(a))
        for key in skin:
            if key.split('.')[0] == slug:
                use = np.ones(len(b), bool)
                if key.endswith(('.r', '.l')):
                    use = (a[b, 0].mean(1) > 0) == key.endswith('.l')
                card_uv = np.dstack([coords(slug, t[use]), coverage[b[use]]])
                groups[key] = [split(a, b[use], card_uv)]
    assert set(groups) == set(skin)
    parts = json.loads((d / 'manifest-parts.json').read_text(encoding='utf8'))
    meta = {p['id']: p for p in parts}
    if sex == 'female':
        for side in 'lr':
            meta['iris.' + side]['color'] = '#76543e'
            meta['sclera.' + side]['color'] = '#d8d1c8'
    out, P, F, nv, nf = [], [], [], 0, 0
    for key in skin:
        a, b = merge(groups[key])
        assert len(b) and np.isfinite(a).all()
        p = a[:, :3] / 1000
        lo, hi = p.min(0), p.max(0)
        if sex == 'female' and hi[1] > (JOIN[sex] - 40) / 1000:
            meta[key]['box'] = np.r_[lo, hi].round(5).tolist()
        if key not in pieces or len(groups[key]) > 1:
            item = meta[key]
            item['box'] = np.r_[lo, hi].round(5).tolist()
            card = item['slug'] in (*CARDS, 'hairs-of-head')
            item['src'] = 'MakeHuman' if card else 'MakeHuman, Z-Anatomy regions'
            if not card:
                item['color'] = '#d9a384'
        out.append({'id': key, 'v': [nv, len(a)], 'f': [nf, len(b)], 'size': float(np.linalg.norm(hi - lo))})
        P.append(a)
        F.append(b)
        nv += len(a)
        nf += len(b)
    P = np.vstack(P)
    (P[:, :3] / 1000).astype('<f4').tofile(d / 'skin.v')
    P[:, 3:5].astype('<f4').tofile(d / 'skin.uv')
    np.rint(P[:, 5] * 255).astype('uint8').tofile(d / 'skin.roots')
    np.vstack(F).astype('<u4').tofile(d / 'skin.f')
    (d / 'skin.json').write_text(json.dumps(out))
    (d / 'manifest-parts.json').write_text(json.dumps(parts, ensure_ascii=False), encoding='utf8')
    print(sex, len(skin), 'skin IDs', nv, 'points', nf, 'triangles')


def build(sex):
    d = RAW / 'build' / sex
    z = JOIN[sex]
    skin, w, f, uv, globes, old, fronts, bindings = fit(sex, d)
    pieces, v, g, tex = stitch(skin, w, f, uv, z)
    # Round the outer edge of the lid into the cheek, without altering
    # the measured intersection between the mucosa and the eye.
    for eye in globes:
        x, y, depth = (v - eye).T
        fall = smooth((14 - np.abs(x)) / 6) * smooth((12 - np.abs(y)) / 7)
        v[:, 2] -= fall * np.maximum(depth - 16.2, 0) * 0.80
    before = v.copy()
    contain(d, z, v, g, globes, fronts)
    if sex == 'female':
        soften_face(v, g, tex, globes.mean(0))
        soften_jaw(pieces, v, g, globes.mean(0), z)
        contain(d, z, v, g, globes, fronts)
    print('correction mm', np.percentile(np.linalg.norm(v - before, axis=1), [50, 95, 100]))
    export(sex, skin, pieces, v, g, tex, before, bindings, old, globes.mean(0))


if __name__ == '__main__':
    for sex in sys.argv[1:] or HAIR:
        build(sex)
