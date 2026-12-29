"""Real skin and muscles from the CC0 MakeHuman skin packs, on the same UV layout as the body.
   muscle.png, pores.png: sculpted normal maps (Mindfront); bronze.png: base colour (Margaret Toigo); dark.png: fine detail (Mindfront)."""
import numpy as np
from PIL import Image
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import cg
from tex import raster, box, smooth

def load(path, size, srgb=False): return np.asarray(Image.open(path).convert('RGB').resize((size, size), Image.LANCZOS), np.float32)[::-1] / 255        # row 0 is v = 0, like tex.raster
def slopes(path, size): n = load(path, size) * 2 - 1; z = np.maximum(n[..., 2], .25); return n[..., 0] / z, n[..., 1] / z

def height(path, P, I, reach=.075):
    """turns a normal map back into relief in metres: least squares over every UV island, then only what is smaller than `reach` is kept"""
    S = P.shape[0]; gx, gy = slopes(path, S); ok = I >= 0; idx = -np.ones((S, S), int); idx[ok] = np.arange(ok.sum()); d = lambda ax: np.linalg.norm(np.roll(P, -1, ax) - P, axis=2); R, Cc, D, B = [], [], [], []; k = 0
    for ax, g in ((1, gx), (0, gy)):
        nb = np.roll(idx, -1, ax); step = d(ax); m = ok & (nb >= 0) & (step < .02); m[(slice(None), -1) if ax else (-1, slice(None))] = False; n = m.sum(); r = np.arange(n) + k; R += [r, r]; Cc += [nb[m], idx[m]]; D += [np.ones(n), -np.ones(n)]; B.append(-((g + np.roll(g, -1, ax)) / 2 * step)[m]); k += n
    A = coo_matrix((np.concatenate(D), (np.concatenate(R), np.concatenate(Cc))), shape=(k, ok.sum())).tocsr(); b = np.concatenate(B); h, _ = cg(A.T @ A + 1e-5 * __import__('scipy.sparse', fromlist=['eye']).eye(A.shape[1]), A.T @ b, maxiter=900, rtol=1e-5); H = np.zeros((S, S), np.float32); H[ok] = h
    px = np.median(d(1)[ok & np.roll(ok, -1, 1)]); r = max(2, int(reach / px)); w = box(box(ok.astype(np.float32), r), r); low = box(box(H, r), r) / np.maximum(w, 1e-3); return np.where(ok, H - low, 0)

def sample(M, uv): S = M.shape[0]; x = np.clip(uv[..., 0] * S - .5, 0, S - 1.001); y = np.clip(uv[..., 1] * S - .5, 0, S - 1.001); i, j = x.astype(int), y.astype(int); fx, fy = x - i, y - j; return (M[j, i] * (1 - fx) + M[j, i + 1] * fx) * (1 - fy) + (M[j + 1, i] * (1 - fx) + M[j + 1, i + 1] * fx) * fy

def detail(path, size, r=22):
    """fine light and dark of a photo-like skin, without its overall colour: 1 is neutral"""
    c = load(path, size); l = c @ np.array([.30, .55, .15], np.float32) + .02; q = max(2, size * r // 2048); ok = (l > .045).astype(np.float32); low = box(box(l * ok, q), q) / np.maximum(box(box(ok, q), q), 1e-3); return np.where(ok > 0, np.clip(l / np.maximum(low, .02), .45, 1.6), 1)
