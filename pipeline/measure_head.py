"""Estimate adult female transverse spans and vertical heights in atlas millimetres."""
import sys
from pathlib import Path

import numpy as np

from head import RAW, centre, layer, merge


def intersections(triangles, axis, origin):
    """Coordinates where the line through origin parallel to axis meets skin."""
    a, b, c = triangles.transpose(1, 0, 2)
    i, j = (axis + 1) % 3, (axis + 2) % 3
    u, w, h = b - a, c - a, origin - a
    det = u[:, i] * w[:, j] - u[:, j] * w[:, i]
    valid = abs(det) > 1e-10
    denominator = np.where(valid, det, 1)
    k = (h[:, i] * w[:, j] - h[:, j] * w[:, i]) / denominator
    l = (u[:, i] * h[:, j] - u[:, j] * h[:, i]) / denominator
    hit = valid & (k >= 0) & (l >= 0) & (k + l <= 1)
    return (a[:, axis] + u[:, axis] * k + w[:, axis] * l)[hit]


def measure(directory):
    bones = layer(directory, 'bones')
    skin = layer(directory, 'skin')
    v, f = merge([(p, t) for key, (p, t) in skin.items()
                  if p[:, 1].max() > 635 and not key.startswith(('hairs-of-head', 'eyebrow', 'eyelashes'))])
    triangles = v[f]

    def bone(key):
        points, faces = bones[key]
        return points[np.unique(faces)]

    mid = np.mean([centre(bone('nasal-bone.' + s))[0] for s in 'rl'])
    jaw = bone('mandible')
    sutures, arches, angles = [], [], []
    for side, sign in [('r', -1), ('l', 1)]:
        # Include the zygomatic process of the temporal bone.
        t = bone('temporal-bone.' + side)
        process = t[(t[:, 2] > -32) & (t[:, 1] > 726) & (t[:, 1] < 751)]
        arch = np.vstack([bone('zygomatic-bone.' + side), process])
        arches.append(arch[np.argmax(sign * arch[:, 0])])
        # Approximate gonion in a band along the lower posterior tangent.
        ramus = jaw[(jaw[:, 0] - mid) * sign > 24]
        tangent = ramus[:, 1] + ramus[:, 2]
        band = ramus[tangent <= tangent.min() + 5]
        angles.append(band[np.argmax(sign * band[:, 0])])
        nasal = bone('nasal-bone.' + side)
        medial = nasal[abs(nasal[:, 0] - mid) < 3]
        sutures.append(medial[:, 1].max())

    chin = jaw[(abs(jaw[:, 0] - mid) < 7) & (jaw[:, 2] > 20)]
    bone_height = np.mean(sutures) - chin[:, 1].min()
    heights = np.arange(751, 782, .25)
    bridge = np.array([intersections(triangles, 2, [mid, y, 0]).max() for y in heights])
    minima = np.flatnonzero((bridge[1:-1] < bridge[:-2]) & (bridge[1:-1] < bridge[2:])) + 1
    if not len(minima):
        raise ValueError('No local nasal bridge minimum in the female atlas window')
    mental = np.vstack([skin['mental-region.' + s][0] for s in 'lr'])
    tip = mental[(abs(mental[:, 0] - mid) < 7) & (mental[:, 2] > 21)]
    skin_height = heights[minima[0]] - tip[:, 1].min()

    def spans(pair):
        right, left = pair
        outer = intersections(triangles, 0, left).max() - intersections(triangles, 0, right).min()
        return left[0] - right[0], outer

    for name, z, g, h in zip(('bone', 'skin'), spans(arches), spans(angles), (bone_height, skin_height)):
        print(f'{name} bizygomatic {z:.2f} bigonial {g:.2f} height {h:.2f} ratio {g / z:.4f}')


if __name__ == '__main__':
    measure(Path(sys.argv[1]) if len(sys.argv) > 1 else RAW / 'build/female')
