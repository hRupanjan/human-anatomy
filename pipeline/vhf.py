"""Real female leg and hip muscles: the Visible Human Female models from the University of Denver (Andreassen et al. 2022, CC BY 4.0)
replace the female leg muscles, which were the male ones fitted to her skeleton. Each model is carried onto our female bones by
similarity fits of the hip bone, femur, tibia and fibula, and of the foot, blended near the joints. Bones are left as they are.
vhf.py  ->  raw/build/female/muscles.*  (keep a copy first: assemble.py female rebuilds the original)"""
import json, glob, os, re, numpy as np, trimesh
from scipy.spatial import cKDTree
from common import ROOT
from flow import layer

SRC = f'{ROOT}/raw/vhf/Final 3D STL Models-stl'
MUSCLES = {'AdductorBrevis': 'adductor-brevis', 'AdductorLongus': 'adductor-longus', 'AdductorMagnus': 'adductor-magnus', 'BicepsFemorisLong': 'long-head-of-biceps-femoris',
  'BicepsFemorisShort': 'short-head-of-biceps-femoris', 'ExtensorDigitorumLongus': 'extensor-digitorum-longus', 'ExtensorHallucisLongus': 'extensor-hallucis-longus',
  'FlexorDigitorumLongus': 'flexor-digitorum-longus', 'FlexorHallucisLongus': 'flexor-hallucis-longus', 'GastrocnemiusLateral': 'lateral-head-of-gastrocnemius',
  'GastrocnemiusMedial': 'medial-head-of-gastrocnemius', 'GluteusMaximus': 'gluteus-maximus-muscle', 'GluteusMedius': 'gluteus-medius-muscle', 'GluteusMinimus': 'gluteus-minimus-muscle',
  'Gracilis': 'gracilis-muscle', 'Illiacus': 'iliacus-muscle', 'InferiorGemellus': 'inferior-gemellus-muscle', 'ObturatorExternus': 'obturator-externus', 'ObturatorInternus': 'obturator-internus',
  'Pectineus': 'pectineus-muscle', 'PeroneusLongus': 'fibularis-longus-muscle', 'Piriformis': 'piriformis-muscle', 'Plantaris': 'plantaris-muscle', 'Popliteus': 'popliteus-muscle',
  'PsoasMajor': 'psoas-major', 'QuadratisFemoris': 'quadratus-femoris-muscle', 'QuadratusFemoris': 'quadratus-femoris-muscle', 'RectusFemoris': 'rectus-femoris-muscle', 'Sartorius': 'sartorius-muscle',
  'Semimembranosus': 'semimembranosus-muscle', 'Semitendinosus': 'semitendinosus-muscle', 'Semitendonosus': 'semitendinosus-muscle', 'Soleus': 'soleus-muscle',
  'SuperiorGemellus': 'superior-gemellus-muscle', 'TensorFasciaeLatae': 'tensor-fasciae-latae', 'TibialisAnterior': 'tibialis-anterior-muscle', 'TibialisPosterior': 'tibialis-posterior-muscle',
  'VastusIntermedius': 'vastus-intermedius-muscle', 'VastusLateralis': 'vastus-lateralis-muscle', 'VastusMedialis': 'vastus-medialis-muscle'}
# Segment: Denver bones, our bones.
SEGS = {'hip': (['Pelvis'], ['hip-bone']), 'thigh': (['Femur'], ['femur']), 'leg': (['Tibia', 'Fibula'], ['tibia', 'fibula']), 'foot': (['Talus', 'Calcaneous'], ['talus', 'calcaneus'])}
AXES = lambda v: np.stack([-v[:, 0], v[:, 2], v[:, 1]], 1)/1000  # theirs (mm, x to the right, z up, y forward) to ours (m, +X left, Y up, Z forward)

def load(side, kind, name):
    f = glob.glob(f'{SRC}/{side}/VHF_{side}_{kind}_{name}_smooth.stl'); return trimesh.load(f[0]) if f else None

def fit(a, b):
    """Similarity transform taking points a onto surface points b (both ours), by ICP from the centroids."""
    init = np.eye(4); init[:3, 3] = b.mean(0)-a.mean(0)
    M, _, cost = trimesh.registration.icp(a[::max(1, len(a)//4000)], b[::max(1, len(b)//20000)], initial=init, threshold=1e-7, max_iterations=60, reflection=False, scale=True)
    return M, cost

def run():
    d = f'{ROOT}/raw/build/female/'; bones = layer(d, 'bones'); mus = layer(d, 'muscles'); new = {}
    for side, s in (('Left', 'l'), ('Right', 'r')):
        fits, refs = {}, {}
        for g, (theirs, ours) in SEGS.items():
            a = np.vstack([AXES(load(side, 'Bone', n).vertices) for n in theirs]); b = np.vstack([bones[f'{o}.{s}'][0] for o in ours])
            M, cost = fit(a, b); fits[g] = M; refs[g] = cKDTree(a)
            print(side, g, 'scale %.3f' % np.cbrt(np.linalg.det(M[:3, :3])), 'error %.1f mm' % (np.sqrt(cost)*1000))
        for f in sorted(glob.glob(f'{SRC}/{side}/VHF_{side}_Muscle_*_smooth.stl')):
            n = re.search(r'Muscle_(\w+?)(Head)?_smooth', f)[1]; i = f'{MUSCLES[n]}.{s}'
            if i not in mus: print('not in our female set:', i); continue
            m = trimesh.load(f); v = AXES(m.vertices)
            # Each point follows the bones near it: weights fall off over a few centimetres.
            D = np.stack([refs[g].query(v)[0] for g in SEGS], 1); w = np.exp(-(D-D.min(1, keepdims=True))/.02); w /= w.sum(1, keepdims=True)
            vh = np.c_[v, np.ones(len(v))]; out = sum(w[:, [k]]*(vh@fits[g].T)[:, :3] for k, g in enumerate(SEGS))
            new[i] = (out, np.asarray(m.faces, 'u4'))
    V, F, J, off, nf = [], [], [], 0, 0
    for i, (v, f) in mus.items():
        v, f = new.get(i, (v, f)); J.append(dict(id=i, size=float(np.linalg.norm(np.ptp(v, 0))), v=[off, len(v)], f=[nf, len(f)])); V.append(v); F.append(f); off += len(v); nf += len(f)
    np.vstack(V).astype('<f4').tofile(d+'muscles.v'); np.vstack(F).astype('<u4').tofile(d+'muscles.f'); json.dump(J, open(d+'muscles.json', 'w'))
    man = json.load(open(d+'manifest-parts.json', encoding='utf8'))
    for p in man:
        if p['id'] in new: v = new[p['id']][0]; p['src'] = 'Visible Human Female, University of Denver'; p['box'] = [round(float(x), 5) for x in (*v.min(0), *v.max(0))]
    json.dump(man, open(d+'manifest-parts.json', 'w', encoding='utf8'), ensure_ascii=False)
    print(len(new), 'muscles replaced')

if __name__ == '__main__': run()
