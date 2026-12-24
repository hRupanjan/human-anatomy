"""Joint centres of the adult bodies, from the bones, for moving the body (public/data/<sex>/joints.json, metres, raw Y-up).
Each limb segment runs from one joint to the next; the viewer bends every layer around these points.
joints.py [male|female]"""
import json, sys, numpy as np
from flow import layer, ROOT

def run(sex):
    b = layer(f'{ROOT}/raw/build/{sex}/', 'bones'); B = lambda i: b[i][0]
    def ends(i):
        """Both ends of a long bone along its length: (upper end, lower end), each the centre of its last 6 percent."""
        V = B(i); c = V.mean(0); u = np.linalg.svd(V-c, full_matrices=False)[2][0]; u = u if u[1] > 0 else -u; t = (V-c) @ u; L = t.max()-t.min()
        return V[t > t.max()-.06*L].mean(0), V[t < t.min()+.06*L].mean(0)
    J = {}
    for s in 'lr':
        hu, el = ends(f'humerus.{s}'); _, wr = ends(f'radius.{s}'); _, wu = ends(f'ulna.{s}'); wr = (wr+wu)/2
        F = B(f'distal-phalanx-of-third-finger-of-hand.{s}')
        fe, kn = ends(f'femur.{s}'); _, an = ends(f'tibia.{s}')
        # The head of the femur is the inner part of its top, away from the greater trochanter.
        V = B(f'femur.{s}'); top = V[V[:, 1] > fe[1]-.03]; hip = top[np.abs(top[:, 0]) < np.median(np.abs(top[:, 0]))].mean(0)
        toe = B(f'distal-phalanx-of-third-finger-of-foot.{s}')
        J |= {f'shoulder.{s}': hu, f'elbow.{s}': el, f'wrist.{s}': wr, f'fingers.{s}': F[np.argmax(np.linalg.norm(F-wr, axis=1))],
              f'hip.{s}': hip, f'knee.{s}': kn, f'ankle.{s}': B(f'talus.{s}').mean(0), f'toes.{s}': toe[np.argmax(toe[:, 2])]}
    J['pelvis'] = (J['hip.l']+J['hip.r'])/2; J['neck'] = B('vertebra-c7').mean(0)
    J['head'] = np.array([J['neck'][0], max(V[:, 1].max() for k, (V, _) in b.items() if 'parietal-bone' in k), J['neck'][2]+.02])
    json.dump({k: np.round(v, 4).tolist() for k, v in J.items()}, open(f'{ROOT}/public/data/{sex}/joints.json', 'w'), separators=(',', ':'))
    print(sex, {k: np.round(v, 2).tolist() for k, v in J.items() if k.endswith('.l') or '.' not in k})

if __name__ == '__main__':
    for s in sys.argv[1:] or ['male', 'female']: run(s)
