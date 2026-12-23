"""Split content/in/all.json into N chunk files, keeping related structures together. Usage: content_split.py N"""
import sys
from common import *
R = json.load(open(ROOT+'/content/in/all.json', encoding='utf8')); n = int(sys.argv[1])
R.sort(key=lambda r: (r['layer'], r['group'], r['name'])); k = -(-len(R)//n)
for i in range(n):
    c = R[i*k:(i+1)*k]; json.dump(c, open(f'{ROOT}/content/in/{i+1:02d}.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1); print(f'{i+1:02d}', len(c), sorted({r["layer"] for r in c}))
