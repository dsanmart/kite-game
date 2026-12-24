"""Garments as solid volumes: a layer at some distance from the body, ended by smooth cut surfaces, with rounded edges.
The surface comes from marching cubes, so hems are clean whatever the body mesh underneath looks like. Needs scikit-image and scipy."""
import numpy as np, bpy
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes

class Body:
    """distance from the skin, smooth, from a dense cloud of surface points with normals"""
    def __init__(s, V, faces, N):
        P, Q = [], []
        for f in faces:
            a, b = V[f], N[f]; P += [a.mean(0)]; Q += [b.mean(0)]
            for i in range(len(f)): j = (i + 1) % len(f); P += [a[i], (a[i] + a[j]) / 2, (a[i] + a[j]) / 4 + a.mean(0) / 2]; Q += [b[i], (b[i] + b[j]) / 2, (b[i] + b[j]) / 4 + b.mean(0) / 2]
        s.P = np.array(P); s.N = np.array(Q); s.N /= np.linalg.norm(s.N, axis=1, keepdims=True) + 1e-9; s.t = cKDTree(s.P)
    def dist(s, X, k=14):
        d, i = s.t.query(X, k=k, workers=-1); w = 1 / (d ** 2 + 2.5e-5); w /= w.sum(1, keepdims=True)
        return (((X[:, None] - s.P[i]) * s.N[i]).sum(2) * w).sum(1), d[:, 0]

def garment(name, body, box, inner, thick, cut, h=.0035, r=.006, faces=9000, relief=None):
    """box: ((x0, y0, z0), (x1, y1, z1)). inner: gap to the skin. thick: number or function of points. cut(P) > 0 inside, in metres"""
    lo, hi = np.array(box[0], float), np.array(box[1], float); n = np.ceil((hi - lo) / h).astype(int) + 1; g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * h for i in range(3)], indexing='ij'), 3).reshape(-1, 3)
    # a coarse look first: only points near the layer are worth the full distance
    near = np.full(len(g), .05); dd, _ = body.t.query(g, k=1, workers=-1, distance_upper_bound=.07); c = cut(g); ok = np.isfinite(dd) & (c > -.03); d = np.full(len(g), .1); d[ok] = body.dist(g[ok])[0]
    t = np.full(len(g), float(thick) if np.isscalar(thick) else 0.); 
    if not np.isscalar(thick): t[ok] = thick(g[ok])
    a = np.abs(d - inner - t / 2) - t / 2; b = -c; rr = np.minimum(r, t * .48 + 1e-4)
    f = np.minimum(np.maximum(a + rr, b + rr), 0) + np.hypot(np.maximum(a + rr, 0), np.maximum(b + rr, 0)) - rr; f[~ok] = .05
    v, fs, _, _ = marching_cubes(f.reshape(n), 0, spacing=(h, h, h)); v = v + lo
    me = bpy.data.meshes.new(name); me.from_pydata(v.tolist(), [], fs[:, ::-1].tolist()); me.update(); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    m = ob.modifiers.new('s', 'SMOOTH'); m.factor = .5; m.iterations = 2; bpy.ops.object.modifier_apply(modifier='s')
    if len(fs) > faces: m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = faces / len(fs); bpy.ops.object.modifier_apply(modifier='d')
    for p in ob.data.polygons: p.use_smooth = True
    n0 = np.array([p.normal for p in ob.data.polygons]); c0 = np.array([p.center for p in ob.data.polygons])      # outside out
    q, i = body.t.query(c0); far = q > inner + .5 * (float(np.max(t)) if len(t) else 0)
    if far.any() and (n0[far] * (c0[far] - body.P[i[far]])).sum() < 0: ob.data.flip_normals()
    return ob
