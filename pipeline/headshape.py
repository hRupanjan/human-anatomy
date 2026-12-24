"""Adjust the assembled female scan and deep layers together, before fitting hm08."""
import json
from pathlib import Path

import numpy as np


def smooth(x):
    t = np.clip(x, 0, 1)
    return t*t*(3 - 2*t)


def reshape(points):
    """One continuous map for all tissues and shared boundaries, Y up in mm."""
    p = points.copy()
    x, y, z = (points - [-6, 0, -54]).T
    neck = smooth((y - 590) / 82)
    jaw = smooth((748 - y) / 60)
    # The gonial span is already typical. Preserve the posterior angle
    # while tapering the anterior jaw and the soft tissue around the chin.
    front = smooth((z - 24) / 58)
    temple = np.exp(-0.5 * ((y - 783) / 32)**2)
    # Round the front and back corners of the vault above the arches.
    vault = smooth((y - 742) / 51) * smooth((abs(z) - 25) / 60)
    width = (1 - jaw) * (0.048 + 0.014 * temple + 0.020 * vault) + jaw * (0.010 + 0.085 * front)
    p[:, 0] -= neck * width * x
    # Hold the neck cut fixed. Shorten the facial skeleton from the
    # chin upwards, easing into a gentler reduction over the vault.
    h = np.maximum(0, y - 630.35)
    p[:, 1] -= 0.047 * h * smooth(h / 20) - 0.026 * np.maximum(h - 135, 0) * smooth((h - 135) / 45)
    p[:, 2] -= neck * z * (0.019 + 0.022 * smooth((y - 760) / 90))
    return p


def fit(source, destination):
    """Read a fresh assembly. Preserve index order and all structure IDs."""
    parts = json.loads((source / 'manifest-parts.json').read_text(encoding='utf8'))
    meta = {part['id']: part for part in parts}
    for layer in ('bones', 'joints', 'muscles', 'organs', 'nerves', 'vessels', 'lymph', 'skin-base'):
        v = np.fromfile(source / (layer + '.v'), '<f4').reshape(-1, 3)
        # Growth stages use the original skeleton and brain as their template.
        # Only the transition to adulthood should use the new head shape.
        if layer in ('bones', 'nerves'):
            v.tofile(destination / (layer + '-growth.v'))
        faces = np.fromfile(source / (layer + '.f'), '<u4').reshape(-1, 3)
        records = json.loads((source / (layer + '.json')).read_text())
        head = v[:, 1] > .590
        v[head] = reshape(v[head].astype(float) * 1000) / 1000
        for entry in records:
            start, count = entry['v']
            if not head[start:start + count].any():
                continue
            f, n = entry['f']
            used = v[start + np.unique(faces[f:f + n])]
            lo, hi = used.min(0), used.max(0)
            entry['size'] = float(np.linalg.norm(hi - lo))
            meta[entry['id']]['box'] = np.r_[lo, hi].astype(float).round(5).tolist()
        v.tofile(destination / (layer + '.v'))
        (destination / (layer + '.json')).write_text(json.dumps(records))
    (destination / 'manifest-parts.json').write_text(json.dumps(parts, ensure_ascii=False), encoding='utf8')


def routes(source, destination):
    """Refit existing paths from an unmodified export without rebuilding their graphs."""
    def mm(points):
        p = np.asarray(points, dtype=float).reshape(-1, 3)
        return np.rint(reshape(p)).astype(int).ravel().tolist()

    def read(name):
        return json.loads((source / name).read_text(encoding='utf8'))

    flow = read('flow.json')
    for path in flow['paths']:
        path['p'] = mm(path['p'])
    nerves = read('nerves.json')
    for key in ('p', 'medulla'):
        nerves[key] = mm(nerves[key])
    for key in ('thalamus', 'postcentral-gyrus', 'precentral-gyrus'):
        nerves[key] = {side: mm(p) for side, p in nerves[key].items()}
    joints = read('joints.json')
    for key in ('head', 'neck'):
        position = reshape(np.array([joints[key]]) * 1000)[0] / 1000
        joints[key] = position.round(4).tolist()
    for name, data in [('flow', flow), ('nerves', nerves), ('joints', joints)]:
        (destination / (name + '.json')).write_text(json.dumps(data, separators=(',', ':')), encoding='utf8')


if __name__ == '__main__':
    import argparse

    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('kind', choices=['assembly', 'routes'])
    parser.add_argument('source', type=Path, help='Unmodified female directory saved before the head fit')
    args = parser.parse_args()
    destination = root / ('raw/build/female' if args.kind == 'assembly' else 'public/data/female')
    if args.source.resolve() == destination:
        parser.error('Use an unmodified input directory separate from the current fit')
    (fit if args.kind == 'assembly' else routes)(args.source, destination)
