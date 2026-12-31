"""Skin of the people on the beach: one relief map they all share (muscles, tendons, folds of hands and ears) from the CC0 sculpted map.
   python folkskin.py <makehuman data dir> <out dir>"""
import sys, os, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh, anatomy; from tex import *; from PIL import Image
D, OUT = sys.argv[1] + '/', sys.argv[2] + '/'; S = 1024
v, vt, faces, groups = mh.load_obj(D + 'base.obj'); mh.target(v, D + 'caucasian-male-young.target.gz', 1); V = mh.to_blender(v); FV, FT = [], []
for i in groups['body']:
    a, b = faces[i]
    for k in range(1, len(a) - 1): FV.append((a[0], a[k], a[k + 1])); FT.append((b[0], b[k], b[k + 1]))
FV, FT = np.array(FV), np.array(FT); P, _, I = raster(S, vt[FT], V[FV], V[FV] * 0, np.zeros(len(FV), int), 6)
# big shapes stay soft, so that the same map suits a slim woman and an old man; knuckles, tendons and ears come through
gx, gy = anatomy.slopes(D + 'skin/muscle.png', S); lx, ly = [box(box(q, 14), 14) for q in (gx, gy)]; small = 1.0; sx, sy = lx * .75 + (gx - lx) * small, ly * .75 + (gy - ly) * small; n = np.stack([sx, sy, np.ones_like(sx)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True)
# blue: blotches of blood and pigment under the skin, in space, so they do not stop at a seam
c = .5 + .22 * fbm(P * 22, 3, 5) + .20 * fbm(P * 95, 3, 8); out = np.stack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, c], 2); out[I < 0] = (.5, .5, .5); Image.fromarray((np.clip(out, 0, 1)[::-1] * 255).astype(np.uint8)).save(OUT + 'folk_skin.jpg', quality=90)
