"""Children's organs from expert CT outlines (Pediatric-CT-SEG, CC BY 4.0) -> meshes in mm. Used by growing.py.
The body surface, breasts and gonads are outlined in the source too; they are never read here."""
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter
from skimage.draw import polygon2mask
from skimage.measure import marching_cubes, label
from assemble import *
ORG = ROOT+'/raw/ped/all'
# chosen by pick_child.py. No newborn in the collection has whole lungs, so the newborn is the 1 year old's scan brought to newborn size.
STAGE = {'0y-m': '1M-0CFB450D', '0y-f': '1F-050CB44A', '1y-m': '1M-0CFB450D', '1y-f': '1F-050CB44A', '5y-m': '5M-9D907991', '5y-f': '5F-2B699758',
         '10y-m': '10M-6E9604DD', '10y-f': '10F-E0460BDB', '15y-m': '15M-BC9C164F', '15y-f': '15F-681D8FF3'}
VS, DIG, RES, URI, GEN, END = 'Visceral systems', 'Digestive system', 'Respiratory system', 'Urinary system', 'Genital systems', 'Endocrine glands'
PART = {  # outline name: (name, side, layer, system, group, colour)
    'Bones': ('Bones of the trunk', None, 'bones', 'skeletal', ['Skeletal system'], '#dccba4'), 'Heart': ('Heart', None, 'vessels', 'cardiovascular', ['Cardiovascular system'], '#a83a36'),
    'Lung_L': ('Lung', 'l', 'organs', 'respiratory', [VS, RES], '#d9a0a0'), 'Lung_R': ('Lung', 'r', 'organs', 'respiratory', [VS, RES], '#d9a0a0'),
    'Liver': ('Liver', None, 'organs', 'digestive', [VS, DIG], '#8c4030'), 'Gall Bladder': ('Gallbladder', None, 'organs', 'digestive', [VS, DIG], '#6f8f4e'), 'Stomach': ('Stomach', None, 'organs', 'digestive', [VS, DIG], '#d08f78'),
    'Duodenum': ('Duodenum', None, 'organs', 'digestive', [VS, DIG], '#d9a184'), 'Small Intestine': ('Small intestine', None, 'organs', 'digestive', [VS, DIG], '#dfae92'), 'Large Intestine': ('Large intestine', None, 'organs', 'digestive', [VS, DIG], '#c48870'),
    'Rectum': ('Rectum', None, 'organs', 'digestive', [VS, DIG], '#b87a66'), 'Esophagus': ('Oesophagus', None, 'organs', 'digestive', [VS, DIG], '#c98f7c'), 'Pancreas': ('Pancreas', None, 'organs', 'digestive', [VS, DIG], '#dcb67a'),
    'Spleen': ('Spleen', None, 'organs', 'lymphatic', [VS, 'Lymphoid system'], '#7c3a4a'), 'Thymus': ('Thymus', None, 'organs', 'lymphatic', [VS, 'Lymphoid system'], '#d8b0a0'),
    'Kidney Left': ('Kidney', 'l', 'organs', 'urinary', [VS, URI], '#96483c'), 'Kidney Right': ('Kidney', 'r', 'organs', 'urinary', [VS, URI], '#96483c'), 'Bladder': ('Urinary bladder', None, 'organs', 'urinary', [VS, URI], '#d9b98c'),
    'Adrenal Left': ('Suprarenal gland', 'l', 'organs', 'endocrine', [VS, END], '#d8a848'), 'Adrenal Right': ('Suprarenal gland', 'r', 'organs', 'endocrine', [VS, END], '#d8a848'),
    'UteroCervix': ('Uterus', None, 'organs', 'reproductive', [VS, GEN], '#b85c60'), 'Prostate': ('Prostate', None, 'organs', 'reproductive', [VS, GEN], '#b8806a')}

def mesh(slices, d):
    """stack of closed outlines -> surface. Each slice becomes a signed distance map, blended between slices so steps vanish."""
    zs = np.array(sorted(slices)); P = np.concatenate([p for q in slices.values() for p in q]); lo, hi = P.min(0)-4*d, P.max(0)+4*d; sh = np.ceil((hi-lo)/d).astype(int)
    S = []
    for z in zs:
        m = np.zeros(sh, bool)
        for p in slices[z]: m ^= polygon2mask(sh, (p-lo)/d)
        S.append((edt(m)-edt(~m))*d if m.any() else np.full(sh, -9.))
    step = np.median(np.diff(zs)) if len(zs) > 1 else 2.; cap = np.full(sh, -step); S = np.stack([np.minimum(S[0], 0)-step]+S+[np.minimum(S[-1], 0)-step]).astype('f4'); zz = np.concatenate([[zs[0]-step], zs, [zs[-1]+step]])
    Z = np.arange(zz[0], zz[-1]+d, d); i = np.clip(np.searchsorted(zz, Z, 'right')-1, 0, len(zz)-2); t = np.clip((Z-zz[i])/(zz[i+1]-zz[i]), 0, 1)[:, None, None]
    V = gaussian_filter(S[i]*(1-t)+S[i+1]*t, .8); L = label(V > 0); n = np.bincount(L.ravel()); n[0] = 0; V[(L > 0) & (n[L] < max(40, .002*n.max()))] = -1; V[[0, -1]] = -1  # closed at both ends
    v, f, _, _ = marching_cubes(V, 0); return np.c_[lo[0]+v[:, 1]*d, lo[1]+v[:, 2]*d, zz[0]+v[:, 0]*d], f[:, ::-1]
