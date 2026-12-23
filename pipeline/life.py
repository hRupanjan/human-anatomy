"""Writes public/data/life.json: the stages of Growing up and Before birth, from content/life-stages.json. Stages whose folder is not built are left out."""
import json, os
from common import ROOT
S = json.load(open(ROOT+'/content/life-stages.json', encoding='utf8')); out = []
for s in S:
    d = [s['data']] if isinstance(s['data'], str) else list(s['data'].values()); miss = [x for x in d if not os.path.exists(f'{ROOT}/public/data/{x}/manifest.json')]
    if miss: print('left out, not built:', s['id'], miss); continue
    p = f"{ROOT}/raw/build/{d[0]}/steps.json"
    if os.path.exists(p):
        poses = json.load(open(p)); assert len(poses) == len(s['steps']), 'one pose per birth step'; s['steps'] = [t | dict(pose=q) for t, q in zip(s['steps'], poses)]
    if all(os.path.exists(f'{ROOT}/public/data/{x}/morph.json') for x in d): s['grows'] = True
    out.append(s)
json.dump(dict(stages=out), open(ROOT+'/public/data/life.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':')); print(len(out), 'stages', [s['id'] for s in out])
