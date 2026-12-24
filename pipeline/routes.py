"""Open tubes and nerves for the adult bodies, after flow.py:
food from the mouth to the anus, air in and out of the lungs, urine from the kidneys out of the body (added to flow.json, kinds g, r, u,
each path with a speed `s`; sphincters are short slow paths where food or urine waits), and the nerves as a tree leading to the spinal cord
(nerves.json), for following a prick from the skin to the brain.
routes.py [male|female]"""
import json, sys, numpy as np
from flow import layer, line, radius, resample, trace, ROOT

def run(sex):
    d = f'{ROOT}/raw/build/{sex}/'; man = {p['id']: p for p in json.load(open(d+'manifest-parts.json', encoding='utf8'))}
    org, nrv, mus = layer(d, 'organs'), layer(d, 'nerves'), layer(d, 'muscles'); allp = {**mus, **nrv, **org}
    mid = lambda i: allp[i][0].mean(0); tube = lambda i: line(allp[i][0], radius(*allp[i]))
    bridge = lambda a, b: resample(np.array([a, b]), .003)
    paths = []
    def chain(kind, steps, start=None):
        """steps: (part id or point list, speed). Each part's centre line is turned to start near where the last ended."""
        at = start
        for what, s in steps:
            L = np.array(what, float) if not isinstance(what, str) else tube(what)
            if isinstance(what, str) and at is not None and np.linalg.norm(L[-1]-at) < np.linalg.norm(L[0]-at): L = L[::-1]
            if at is not None and np.linalg.norm(L[0]-at) > .002: L = np.vstack([bridge(at, L[0])[:-1], L])
            if len(L := resample(L, .003)) >= 2: paths.append(dict(k=kind, s=s, r=.004, p=L))
            at = L[-1]
        return at
    def wait(a, b, s=.06, hold=.015):
        """Move on to b, then slowly through the last part, where a sphincter holds things back."""
        a, b = np.asarray(a), np.asarray(b); k = max(0., 1-hold/max(np.linalg.norm(b-a), 1e-6)); m = a+(b-a)*k
        return [([a, m], 1), ([m, b], s)]
    # ---- Food. Speeds are relative; the slowest places are where food waits.
    T = org['tongue'][0]; tip = T[np.argmax(T[:, 2])]; back = T[T[:, 1] > np.quantile(T[:, 1], .8)].mean(0)
    oe = tube('oesophagus'); oe = oe if oe[0][1] > oe[-1][1] else oe[::-1]
    # The stomach is a wide bag, so its path is drawn: in at the cardia, through the body, out at the pylorus.
    S, Dv = org['stomach'][0], org['duodenum'][0]; from scipy.spatial import cKDTree
    cardia = S[np.argmin(np.linalg.norm(S-oe[-1], axis=1))]; pyl = S[np.argmin(cKDTree(Dv).query(S)[0])]; body = S[S[:, 1] < np.median(S[:, 1])].mean(0)
    st = resample(np.array([cardia, (cardia+body)/2+[0, -.01, 0], body, (body+pyl)/2, pyl]), .003)
    du = tube('duodenum'); du = du if np.linalg.norm(du[0]-pyl) < np.linalg.norm(du[-1]-pyl) else du[::-1]
    R = org['rectum'][0]; low = R[np.argmin(R[:, 1])]
    sph = [i for i in mus if i.startswith('external-anal-sphincter')]; anus = np.mean([mus[i][0].mean(0) for i in sph], 0) if sph else low+[0, -.025, -.01]
    end = chain('g', [([tip+[0, 0, .012], tip, back], 1), (['oropharynx'][0], 3), ('laryngopharynx', 3), (oe, 2)])
    end = chain('g', [*wait(end, st[0]), (st, .3), *wait(st[-1], du[0], .04), (du, .8), ('jejunum', .7), ('ileum', .7)], end)
    cae = mid('caecum'); end = chain('g', wait(end, cae, .08), end)
    end = chain('g', [('ascending-colon', .25), ('transverse-colon', .25), ('descending-colon', .25), ('sigmoid-colon', .25), ('rectum', .15)], end)
    chain('g', [*wait(end, anus, .04, .03), ([anus, anus+[0, -.02, -.01]], 1)], end)
    # ---- Air, from the nose down through the bronchi; the viewer runs it in and out with the breath.
    nose = org['mucosa-of-nasal-cavity'][0] if 'mucosa-of-nasal-cavity' in org else None
    front = nose[np.argmax(nose[:, 2])] if nose is not None else mid('nasopharynx')+[0, .01, .06]
    tr = tube('trachea'); tr = tr if tr[0][1] > tr[-1][1] else tr[::-1]
    chain('r', [([front+[0, -.005, .005], front, mid('nasopharynx')], 1), ('oropharynx', 1), ('laryngopharynx', 1), (tr, 1)])
    br = {i: (tube(i), .003) for i in org if 'bronch' in i and 'node' not in i}
    br['trachea'] = (tr, .009); trace(br, {'trachea': lambda L: L[np.argmax(L[:, 1])]}, True)
    paths += [dict(k='r', s=1, r=.003, id=i, p=resample(L, .003)) for i, (L, _) in br.items() if i != 'trachea' and len(L) > 1]
    # ---- Urine: kidney to bladder, where it waits, then out.
    B = mid('urinary-bladder'); ur = tube('urethra'); ur = ur if np.linalg.norm(ur[0]-B) < np.linalg.norm(ur[-1]-B) else ur[::-1]
    for s in 'lr':
        u = tube(f'ureter.{s}'); u = u if u[0][1] > u[-1][1] else u[::-1]
        chain('u', [([mid(f'renal-pelvis.{s}'), u[0]], .5), (u, .5), ([u[-1], B], .05)])
    chain('u', [(ur, 1.2)], B)
    f = f'{ROOT}/public/data/{sex}/flow.json'; J = json.load(open(f)); J['paths'] = [p for p in J['paths'] if p['k'] not in 'gru']
    J['paths'] += [dict(k=p['k'], s=p['s'], r=round(p['r']*1000, 1), **({'id': p['id']} if 'id' in p else {}), p=np.round(p['p']*1000).astype(int).ravel().tolist()) for p in paths]
    json.dump(J, open(f, 'w'), separators=(',', ':'))
    # ---- Nerves: each runs towards the cord along the nerve it joins.
    central = lambda i: 'Central nervous system' in man[i].get('group', []) and i not in ('cauda-equina',)
    keep = {i: (tube(i), radius(*nrv[i])) for i in nrv if not central(i) and len(nrv[i][0]) >= 12 and man[i]['layer'] == 'nerves'}
    cord = tube('white-matter-of-spinal-cord'); cord = cord[np.argsort(cord[:, 1])]; keep['white-matter-of-spinal-cord'] = (resample(cord, .004), .004)
    # The models have gaps low in the back: the cauda equina is a short stub and the lumbar and sacral plexuses are missing,
    # so leg nerves would reach the cord by odd detours. Draw them from published anatomy, ending exactly on the nerves they join.
    S = layer(d, 'bones')['sacrum'][0].mean(0); drawn = {'cauda-equina': [cord[0], S]}
    top = lambda i: keep[i][0][np.argmax(keep[i][0][:, 1])]
    for s in 'lr':  # where a sciatic centre line stops short of the knee, carry it down to where the tibial nerve starts
        sc, tb = f'sciatic-nerve.{s}', f'tibial-nerve.{s}'
        if sc in keep and tb in keep:
            L, r = keep[sc]; L = L if L[0, 1] < L[-1, 1] else L[::-1]; t = top(tb)
            if np.linalg.norm(t-L[0]) > .01: keep[sc] = (np.vstack([resample(np.array([t, L[0]]), .004)[:-1], L]), r)
    for s, x in (('l', 1), ('r', -1)):
        if f'sciatic-nerve.{s}' in keep: drawn[f'sacral-plexus.{s}'] = [S, S+[x*.03, 0, 0], top(f'sciatic-nerve.{s}')]
        if f'obturator-nerve.{s}' in keep:
            t = top(f'obturator-nerve.{s}'); drawn[f'lumbar-plexus.{s}'] = [cord[np.argmin(np.abs(cord[:, 1]-t[1]-.03))], t] + ([mid(f'femoral-nerve.{s}')] if f'femoral-nerve.{s}' in allp else [])
    for i, L in drawn.items(): keep[i] = (resample(np.array(L, float), .004), .003)
    par = trace(keep, {'white-matter-of-spinal-cord': lambda L: L[np.argmax(L[:, 1])]}, False)
    # Nerves not joined to the tree (gaps in the models) join the nearest nerve that is, from their nearer end.
    from scipy.spatial import cKDTree
    while len(par) < len(keep):
        got = [i for i in keep if i in par]; P = np.vstack([keep[i][0] for i in got]); lab = np.repeat(np.arange(len(got)), [len(keep[i][0]) for i in got]); tr = cKDTree(P)
        best = min((min((tr.query(L[0])[0], 0), (tr.query(L[-1])[0], 1)), i) for i, (L, _) in keep.items() if i not in par)
        (dist, e), i = best; L, r = keep[i]; L = L[::-1] if e == 0 else L; keep[i] = (L, r); j = tr.query(L[-1])[1]
        par[i] = (got[lab[j]], int(j - np.searchsorted(lab, lab[j])))
    # The shortest way along the nerves from every point to the cord, over links along each nerve and where nerves touch.
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import dijkstra
    ids = list(keep); n = [len(keep[i][0]) for i in ids]; off = np.r_[0, np.cumsum(n)]; P = np.vstack([keep[i][0] for i in ids]); lab = np.repeat(np.arange(len(ids)), n)
    R = np.array([keep[i][1] for i in ids]); tr = cKDTree(P); a, b, jump = [], [], []
    for k, i in enumerate(ids):
        a += range(off[k], off[k+1]-1); b += range(off[k]+1, off[k+1])
        if par[i][0]: a.append(off[k+1]-1); b.append(off[ids.index(par[i][0])]+par[i][1])
        for e in (off[k], off[k+1]-1):
            q = np.array(tr.query_ball_point(P[e], R[k]+.02), int); q = q[lab[q] != k]; q = q[np.linalg.norm(P[q]-P[e], axis=1) < R[k]+R[lab[q]]+.006]
            q = q[(P[q, 0]*P[e, 0] > 0) | (np.abs(P[q, 0]) < .015) | (abs(P[e, 0]) < .015)]  # touching nerves on opposite sides are not joined
            jump += [0]*(len(a)-len(jump)); a += [e]*len(q); b += q.tolist(); jump += len(q)*[1]
        jump += [0]*(len(a)-len(jump))
    a, b, jump = np.array(a), np.array(b), np.array(jump, bool)
    # A jump between nerves that only touch costs more than following the nerve itself, so routes keep to real branches.
    w = np.linalg.norm(P[a]-P[b], axis=1)+1e-6; dr = np.array([i in drawn for i in ids]); j = jump & ~dr[lab[a]] & ~dr[lab[b]]; w[j] = w[j]*4+.05
    G = coo_matrix((w, (a, b)), (len(P), len(P))).tocsr(); G = G.maximum(G.T)
    c = ids.index('white-matter-of-spinal-cord')
    dist, pred, _ = dijkstra(G, indices=np.arange(off[c], off[c+1]), min_only=True, return_predecessors=True)
    print(sex, 'nerve points cut off from the cord:', int(np.isinf(dist).sum()))
    out = dict(p=np.round(P*1000).astype(int).ravel().tolist(), next=np.where(np.isinf(dist) | (pred < 0), -1, pred).astype(int).tolist(), lines=[dict(id=i, s=int(off[k]), n=n[k]) for k, i in enumerate(ids)],
               cord=dict(s=int(off[c]), n=n[c]), **{k: {s: np.round(mid(f'{k}.{s}')*1000).astype(int).tolist() for s in 'lr'} for k in ('thalamus', 'postcentral-gyrus', 'precentral-gyrus')},
               medulla=np.round((mid('pyramid-of-medulla-oblongata.l')+mid('pyramid-of-medulla-oblongata.r'))/2*1000).astype(int).tolist())
    json.dump(out, open(f'{ROOT}/public/data/{sex}/nerves.json', 'w'), separators=(',', ':'))
    print(sex, 'food, air, urine', len(paths), 'paths;', len(par), 'of', len(keep), 'nerves reach the cord')

if __name__ == '__main__':
    for s in sys.argv[1:] or ['male', 'female']: run(s)
