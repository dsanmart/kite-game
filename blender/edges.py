"""Lays the edges of a vest on the body. The foam is as thick as a plank right up to the armhole and never moved with the arm, so it stood off like a breastplate.
Works on points (Blender axes): the last centimetres get thin and close to the skin, and there the cloth goes along with the shoulder a little."""
import numpy as np
from scipy.spatial import cKDTree
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def lay(P, W, d, skin, normals, weights, near=.034, thin=.30, along=.55):
    """P: points, W: their bone weights, d: distance to the edge along the cloth, skin / normals / weights: the body. Returns new points and weights"""
    q, i = cKDTree(skin).query(P, k=8); w = 1 / (q ** 2 + 4e-6); w /= w.sum(1, keepdims=True); n = (normals[i] * w[..., None]).sum(1); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9; b = (skin[i] * w[..., None]).sum(1)
    top = sm(.575, .640, P[:, 2]); thin = thin + .28 * top; along = along + .38 * top      # up on the shoulder the skin moves most: the strap goes with it and keeps more of its thickness
    h = ((P - b) * n).sum(1); k = thin + (1 - thin) * sm(.0, near, d); to = np.where(h > .0012, np.maximum(h * k, .0012), h); a = (along * sm(.028, .0, d))[:, None]
    return P + n * (to - h)[:, None], W * (1 - a) + (weights[i] * w[..., None]).sum(1) * a
