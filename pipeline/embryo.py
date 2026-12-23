"""Before birth, weeks 4 to 8 after fertilisation: surface models of real embryos of the Carnegie Collection (NIH 3D, CC BY).
Each is turned so the head is up and its left side faces the viewer, and scaled to the typical greatest length for its stage.
embryo.py  ->  raw/build/cs12 ... cs23"""
import trimesh
from prenatal import *
# stage: file, turn (raw axes -> ours), greatest length (m), after O'Rahilly and Müller, Developmental Stages in Human Embryos
STAGES = {'cs12': ('Stage_12', 'xyz', .004), 'cs14': ('Stage_14', 'xyz', .006), 'cs16': ('Stage_16', 'xyz', .0095),
          'cs18': ('Stage18', 'zy-x', .015), 'cs20': ('Stage20', 'zy-x', .020), 'cs23': ('Stage23', 'zy-x', .029)}

def turn(v, how):
    ax = {'x': v[:, 0], 'y': v[:, 1], 'z': v[:, 2], '-x': -v[:, 0]}
    return np.stack([ax[a] for a in re.findall('-?[xyz]', how)], 1)

def build(st):
    f, how, gl = STAGES[st]; m = trimesh.load(f'{ROOT}/raw/embryo/{f}.stl'); m = max(m.split(only_watertight=False), key=lambda q: len(q.faces))
    v = turn(np.asarray(m.vertices, 'f8'), how); v = v-(v.min(0)+v.max(0))/2
    h = trimesh.Trimesh(v, m.faces).convex_hull.vertices; d = max(np.linalg.norm(h-p, axis=1).max() for p in h); v *= gl/d
    fc = np.asarray(m.faces)
    if trimesh.Trimesh(v, fc).volume < 0: fc = fc[:, ::-1]
    b = Body(); put(b, 'Embryo', 'skin', v, fc, EM, '#e2a996', 'integumentary', src='Carnegie Collection'); b.write(st)
    return st, f'{len(fc)} triangles, greatest length {gl*1000:.1f} mm'

if __name__ == '__main__':
    import concurrent.futures as F
    with F.ProcessPoolExecutor(6) as ex:
        for r in ex.map(build, sys.argv[1:] or STAGES): print(*r, flush=True)
