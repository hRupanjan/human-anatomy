import json, re, os, numpy as np
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = ROOT + '/raw/cache/'

class Src:
    """A cached source body: list of parts with lazily sliced geometry."""
    def __init__(s, d):
        s.v = np.load(CACHE+d+'/v.npy', mmap_mode='r'); s.f = np.load(CACHE+d+'/f.npy', mmap_mode='r')
        s.meta = json.load(open(CACHE+d+'/meta.json', encoding='utf8')); s.by = {m['name']: m for m in s.meta}
    def geo(s, m):
        if isinstance(m, str): m = s.by[m]
        return np.array(s.v[m['v'][0]:sum(m['v'])], 'f8'), np.array(s.f[m['f'][0]:sum(m['f'])], 'i4')

def slugify(n):
    return re.sub(r'[^a-z0-9]+', '-', n.lower().replace("'", '')).strip('-')

# Z-Anatomy parts derived from non-commercial (CC BY-NC) reference models, or not nameable structures: never shipped.
NC = r'^(Kidney|Renal pelvis|Intrarenal (arteries|veins).*|Cochlea|Vestibule)$'
JUNK = r"^(\?+|\?x|Central canal'|Hairs of eyebrow|Triradiate cartilage|Spinal reticular process)$"
RENAME = {'Bucinator': 'Buccinator', 'Oesophagus': 'Oesophagus', 'Inferior vein of left ventricle (//Posterior \'\')': 'Posterior vein of left ventricle',
    'Middle cerebral artery (M3 segment)': 'Middle cerebral artery (M3-segment)', 'Insular branches of middle cerebral artery (M2)': 'Insular branches of middle cerebral artery (M2-segment)',
    'Lat_Fis-ant-Horizont': 'Horizontal ramus of lateral sulcus', 'Lat_Fis-ant-Vertical': 'Ascending ramus of lateral sulcus', 'Lat_Fis-post': 'Posterior ramus of lateral sulcus',
    'Sulcus interm_prim-Jensen': 'Intermediate sulcus of Jensen'}

# One of the pair carries no side in the source; side taken from its position
UNSIDED = {'Iliocostalis colli muscle': 'l', 'Intra-articular ligament of head of rib': 'l', 'Cochlear nerve': 'r', 'Ulnopisiform ligament': 'r',
    'Common plantar digital branches of medial plantar nerve': 'r', 'Descending branch of lateral circumflex femoral artery': 'r'}

def clean(n):
    side = None; m = re.search(r'\.([lr])$', n)
    if m: side = m[1]; n = n[:-2]
    n = n.strip().rstrip('.'); n = RENAME.get(n, n)
    if re.match('Eyelashes|Lateral temporomandibular', n) and side: side = 'lr'[side == 'l']      # left and right are swapped in the source
    n = re.sub(r'^\((.*)\)$', r'\1', n).replace('*', '')           # (X) marks a variable structure in TA2
    n = re.sub(r'\s+', ' ', n).strip()
    return n, side or UNSIDED.get(n)

NS, CNS, VS = 'Nervous system', 'Central nervous system', 'Visceral systems'
FALLBACK = [('lymph', '', [VS, 'Lymphoid system', 'Lymph nodes']), ('bones', '', ['Skeletal system', 'Axial skeleton', 'Paranasal sinuses']),
    ('joints', '', ['Arthrology', 'Joints of upper limb']), ('muscles', '', ['Muscular system', 'Tendon sheaths']),
    ('nerves', 'auditory-tube', [NS, 'Sense organs', 'Ear']), ('nerves', 'eyeball|cornea|iris|lens|retina|sclera|vitreous|zonular', [NS, 'Sense organs', 'Eye']),
    ('nerves', 'medulla|cochlear|salivatory|ambiguus|hypoglossal|solitary|trochlear|vagus', [NS, CNS, 'Brain', 'Brainstem']),
    ('nerves', 'spinal-ganglion', [NS, 'Peripheral nervous system', 'Spinal nerves']), ('nerves', '', [NS, CNS, 'Spinal cord']),
    ('organs', 'parathyroid', [VS, 'Endocrine glands']), ('organs', 'nasal', [VS, 'Respiratory system']), ('organs', '', [VS, 'Digestive system'])]
def fallback_group(layer, slug):
    """Browse group for parts the source leaves unclassified."""
    return next((g for l, r, g in FALLBACK if l == layer and re.search(r, slug)), [])

LAYER = {'regions': 'skin', 'muscular': 'muscles', 'skeletal': 'bones', 'joints': 'joints', 'cardiovascular': 'vessels', 'nervous': 'nerves', 'lymphatic': 'lymph', 'visceral': 'organs'}

def system_of(layer, name, group):
    s = (name + '|' + '|'.join(group)).lower()
    if layer != 'organs': return {'skin': 'integumentary', 'muscles': 'muscular', 'bones': 'skeletal', 'joints': 'articular', 'vessels': 'cardiovascular', 'nerves': 'nervous', 'lymph': 'lymphatic'}[layer]
    n = name.lower()
    if re.search(r'thyroid|suprarenal|pineal|hypophysis', n): return 'endocrine'
    if re.search(r'bronch|lung|pleura|trachea|epiglottis|nasal|naso|laryngo', n): return 'respiratory'
    if re.search(r'kidney|renal|ureter|bladder(?<!gallbladder)|urethra|calyx', n): return 'urinary'
    if re.search(r'penis|testis|epididymis|deferens|ejaculatory|prostat|seminal|uter|ovar|vagin|mammar|nipple|areola|lactif', n): return 'reproductive'
    return 'digestive'

def group_of(m):
    """Deepest classification path from the Z-Anatomy collection tree, excluding 'Regions of human body'."""
    c = [p.split('/')[1:] for p in m.get('paths', []) if p.startswith('Bonus collection/')]
    reg = [p for p in c if p and p[0].startswith('Regions')]; c = [p for p in c if p and not p[0].startswith('Regions')]
    g = max(c, key=len) if c else (max(reg, key=len) if reg else [])
    r = max(reg, key=len)[-1] if reg else None
    return [re.sub(r"[*'.]+$", '', x).strip() for x in g], r
