"""Texture painting in numpy: turns a mesh's UV layout into maps of 3D position and normal, so patterns can be painted in 3D."""
import numpy as np

def raster(size, uv, pos, nrm, ids, pad=6):
    """uv, pos, nrm: (tris, 3, k); ids: (tris,). Returns position map, normal map, id map (-1 = empty)."""
    P = np.zeros((size, size, 3), np.float32); N = np.zeros_like(P); I = np.full((size, size), -1, np.int16)
    px = uv * size - .5
    for t in range(len(uv)):
        a, b, c = px[t]; x0, y0 = np.floor(px[t].min(0)).astype(int) - 1; x1, y1 = np.ceil(px[t].max(0)).astype(int) + 2
        x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, size), min(y1, size)
        if x1 <= x0 or y1 <= y0: continue
        X, Y = np.meshgrid(np.arange(x0, x1), np.arange(y0, y1)); d = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1])
        if abs(d) < 1e-9: continue
        w0 = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / d; w1 = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / d; w2 = 1 - w0 - w1
        m = (w0 > -.08) & (w1 > -.08) & (w2 > -.08)
        if not m.any(): continue
        W = np.stack([w0[m], w1[m], w2[m]], 1); P[Y[m], X[m]] = W @ pos[t]; N[Y[m], X[m]] = W @ nrm[t]; I[Y[m], X[m]] = ids[t]
    grow([P, N, I], I, pad); N /= np.linalg.norm(N, axis=2, keepdims=True) + 1e-9
    return P, N, I

def grow(maps, I, n):
    for _ in range(n):
        e = I < 0
        for ax, s in ((0, 1), (0, -1), (1, 1), (1, -1)):
            r = np.roll(I, s, ax); m = e & (r >= 0) & (I < 0)
            for M in maps:
                if M is not I: M[m] = np.roll(M, s, ax)[m]
            I[m] = r[m]

def noise(p, seed=0):
    p = np.asarray(p, np.float32); i = np.floor(p).astype(np.int64); f = p - i; f = f * f * (3 - 2 * f)
    def h(x, y, z):
        n = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 1274126177) & 0xffffffff
        n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff; return ((n ^ (n >> 16)) & 0xffff) / 65535.
    r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * (f[..., 2] if dz else 1 - f[..., 2])
                r = r + w * h(i[..., 0] + dx, i[..., 1] + dy, i[..., 2] + dz)
    return r * 2 - 1

def fbm(p, o=4, seed=0): return sum(noise(np.asarray(p) * 2 ** k, seed + k) * .5 ** k for k in range(o))
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def band(x, c, w, s=.0015): return smooth(c - w / 2 - s, c - w / 2 + s, x) * (1 - smooth(c + w / 2 - s, c + w / 2 + s, x))

def normal_from_height(H, P, I, strength=1.):
    """tangent-space normal map from a height map in metres; the texel size is measured from the position map"""
    def d(M, ax): return (np.roll(M, -1, ax) - np.roll(M, 1, ax)) / 2
    ok = I >= 0
    for ax in (0, 1):
        for s in (1, -1): ok &= np.roll(I, s, ax) == I
    su = np.linalg.norm(d(P, 1), axis=2) + 1e-7; sv = np.linalg.norm(d(P, 0), axis=2) + 1e-7
    gx = np.where(ok, d(H, 1) / np.maximum(su, 2e-4), 0) * strength; gy = np.where(ok, d(H, 0) / np.maximum(sv, 2e-4), 0) * strength
    n = np.stack([-gx, -gy, np.ones_like(gx)], 2); return n / np.linalg.norm(n, axis=2, keepdims=True)

def box(a, r):
    for ax in (0, 1):
        c = np.cumsum(np.concatenate([np.zeros_like(np.take(a, [0], ax)), a], ax).astype(np.float64), ax); n = a.shape[ax]
        hi = np.minimum(np.arange(n) + r + 1, n); lo = np.maximum(np.arange(n) - r, 0); w = (hi - lo).astype(np.float32); a = (np.take(c, hi, ax) - np.take(c, lo, ax)) / (w[:, None] if ax == 0 else w[None])
    return a.astype(np.float32)
