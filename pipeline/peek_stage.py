"""Preview built stages: peek_stage.py OUT.png stage[:front|side|back] ...   layers behind the outline show through it"""
import sys; from peek import *; from common import ROOT
def look(st, view, H=900, only='', box=None):
    d = f'{ROOT}/raw/build/{st}/'; man = {p['id']: p for p in json.load(open(d+'manifest-parts.json', encoding='utf8'))}; g = {}
    for l in dict.fromkeys(p['layer'] for p in man.values()):
        V, F = np.fromfile(d+l+'.v', '<f4').reshape(-1, 3), np.fromfile(d+l+'.f', '<u4').reshape(-1, 3); V = np.stack([V[:, 0], -V[:, 2], V[:, 1]], 1)
        for q in json.load(open(d+l+'.json')):
            if only and not re.search(only, l+'|'+q['id']): continue
            t = V[q['v'][0]:sum(q['v'])][F[q['f'][0]:sum(q['f'])]]; c = man[q['id']]['color']; g.setdefault(l in ('outline', 'amnion'), []).append((t, np.repeat([[int(c[i:i+2], 16)/255 for i in (1, 3, 5)]], len(t), 0)))
    cat = lambda k: (np.concatenate([t for t, _ in g[k]]), np.concatenate([c for _, c in g[k]])); a = np.concatenate([t.reshape(-1, 3) for k in g for t, _ in g[k]]); ax = {'front': (a[:, 0], a[:, 2]), 'back': (-a[:, 0], a[:, 2]), 'side': (a[:, 1], a[:, 2])}[view]
    box = box or ((ax[0].min(), ax[1].min()), (ax[0].max(), ax[1].max())); im = splat(*cat(False), view, H, box) if False in g else None
    if True in g: o = splat(*cat(True), view, H, box); im = o if im is None else np.where((im == 255).all(2, keepdims=True), o*.5+127, im*.85+o*.15).astype('u1')
    return im
if __name__ == '__main__': Image.fromarray(np.concatenate([look(*(a.split(':')+['front'])[:2]) for a in sys.argv[2:]], 1)).save(sys.argv[1])
