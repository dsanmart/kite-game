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

class Span(Body):
    """a body together with a smoothed copy that bridges its hollows: cloth lies over both, so it never cuts into the skin"""
    def __init__(s, a, b): s.P, s.N, s.t, s.a, s.b = a.P, a.N, a.t, a, b
    def dist(s, X, k=14): d, n = s.a.dist(X, k); return np.minimum(d, s.b.dist(X, k)[0]), n

def garment(name, body, box, inner, thick, cut, h=.0035, r=.006, faces=9000, relief=None):
    """box: ((x0, y0, z0), (x1, y1, z1)). inner: gap to the skin, thick: numbers or functions of points. cut(P) > 0 inside, in metres"""
    lo, hi = np.array(box[0], float), np.array(box[1], float); n = np.ceil((hi - lo) / h).astype(int) + 1; g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * h for i in range(3)], indexing='ij'), 3).reshape(-1, 3)
    # a coarse look first: only points near the layer are worth the full distance
    near = np.full(len(g), .05); dd, _ = body.t.query(g, k=1, workers=-1, distance_upper_bound=.07); c = cut(g); ok = np.isfinite(dd) & (c > -.03); d = np.full(len(g), .1); d[ok] = body.dist(g[ok])[0]; gap = inner; inner = np.full(len(g), 0. if callable(gap) else float(gap)); 
    if callable(gap): inner[ok] = gap(g[ok])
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
    q, i = body.t.query(c0); far = q > (gap(c0) if callable(gap) else gap) + .5 * (float(np.max(t)) if len(t) else 0)
    if far.any() and (n0[far] * (c0[far] - body.P[i[far]])).sum() < 0: ob.data.flip_normals()
    return ob

def sheet(name, body, box, gap, thick, cut, h=.0045, faces=6000, hang=None):
    """Thin cloth: one clean surface at `gap` from the body, trimmed exactly along cut = 0, then given a little thickness."""
    import bmesh; from cut import clip, hem
    lo, hi = np.array(box[0], float), np.array(box[1], float); n = np.ceil((hi - lo) / h).astype(int) + 1; g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * h for i in range(3)], indexing='ij'), 3).reshape(-1, 3)
    dd, _ = body.t.query(g, k=1, workers=-1, distance_upper_bound=.09); ok = np.isfinite(dd) & (cut(g) > -.03); f = np.full(len(g), .05); f[ok] = body.dist(g[ok])[0] - (gap(g[ok]) if callable(gap) else gap)
    v, fs, _, _ = marching_cubes(f.reshape(n), 0, spacing=(h, h, h)); v = v + lo; me = bpy.data.meshes.new(name); me.from_pydata(v.tolist(), [], fs[:, ::-1].tolist()); me.update(); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
    def mod(kind, **k):
        m = ob.modifiers.new('m', kind); [setattr(m, a, b) for a, b in k.items()]; bpy.ops.object.modifier_apply(modifier='m')
    mod('SMOOTH', factor=.5, iterations=3); 
    if len(fs) > faces: mod('DECIMATE', ratio=faces / len(fs))
    bm = bmesh.new(); bm.from_mesh(ob.data); lay = bm.verts.layers.float.new('f'); c = cut(np.array([q.co for q in bm.verts]))
    for q, x in zip(bm.verts, c): q[lay] = float(x)
    clip(bm, lay); hem(bm, 5); seen = set(); keep = []                       # drop crumbs
    for q in bm.verts:
        if q in seen: continue
        st, isl = [q], []; seen.add(q)
        while st:
            a = st.pop(); isl.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b not in seen: seen.add(b); st.append(b)
        if len(isl) < 200: keep += isl
    bmesh.ops.delete(bm, geom=keep, context='VERTS'); bm.normal_update(); bm.to_mesh(ob.data); bm.free(); c0 = np.array([p.center for p in ob.data.polygons]); n0 = np.array([p.normal for p in ob.data.polygons]); q, i = body.t.query(c0)
    if (n0 * (c0 - body.P[i])).sum() < 0: ob.data.flip_normals()
    if hang: hang(ob)
    mod('SOLIDIFY', thickness=thick, offset=1, use_rim=True)
    for p in ob.data.polygons: p.use_smooth = True
    return ob

def drape(ob, body_v, body_f, body_w, cloth_w, bones, joints, pose, pin, down, frames=46, self_=True):
    """Poses body and cloth, lets the cloth fall and fold on the body, and brings it back to the rest pose with the folds in it.
    pose: bone -> 4x4 matrix in rest space. pin(P): 1 where the cloth is held. down: which way is down for the posed body"""
    scene = bpy.context.scene; T = np.stack([pose.get(b, np.eye(4)) for b in bones]); V = np.array([q.co for q in ob.data.vertices]); Mc = np.einsum('ni,ijk->njk', cloth_w(V), T); Mb = np.einsum('ni,ijk->njk', body_w, T); go = lambda M, P: (M[:, :3, :3] @ P[:, :, None])[:, :, 0] + M[:, :3, 3]
    me = bpy.data.meshes.new('col'); me.from_pydata(go(Mb, body_v).tolist(), [], body_f); me.update(); col = bpy.data.objects.new('col', me); scene.collection.objects.link(col); cm = col.modifiers.new('c', 'COLLISION'); col.collision.thickness_outer = .0025; col.collision.cloth_friction = 9
    ob.data.vertices.foreach_set('co', go(Mc, V).astype(np.float32).ravel()); ob.data.update(); g = ob.vertex_groups.new(name='pin'); w = pin(V)
    for i in np.nonzero(w > .01)[0]: g.add([int(i)], float(w[i]), 'REPLACE')
    m = ob.modifiers.new('cloth', 'CLOTH'); c = m.settings; c.quality = 8 if self_ else 5; c.mass = .22; c.tension_stiffness = c.compression_stiffness = 22; c.shear_stiffness = 6; c.bending_stiffness = .06; c.tension_damping = c.compression_damping = 8; c.air_damping = 1.5; c.vertex_group_mass = 'pin'; c.shrink_min = -.035; m.collision_settings.collision_quality = 4; m.collision_settings.distance_min = .003; m.collision_settings.use_self_collision = self_; m.collision_settings.self_distance_min = .003; m.point_cache.frame_start, m.point_cache.frame_end = 1, frames; scene.frame_start, scene.frame_end = 1, frames; scene.gravity = tuple(np.array(down) * 9.8)
    for f in range(1, frames + 1): scene.frame_set(f)
    ob_ = ob; ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); P = np.array([q.co for q in ev.data.vertices]); moved = np.linalg.norm(P - go(Mc, V), axis=1); ob.modifiers.remove(m); ob.vertex_groups.clear(); inv = np.linalg.inv(Mc); R = go(inv, P); far = np.linalg.norm(R - V, axis=1); k = np.minimum(1, .035 / np.maximum(far, 1e-6)); D = (R - V) * k[:, None]; E_ = np.array([e.vertices for e in ob.data.edges]); n_ = np.bincount(E_.ravel(), minlength=len(V))[:, None]
    for _ in range(3): A_ = np.zeros_like(D); np.add.at(A_, E_[:, 0], D[E_[:, 1]]); np.add.at(A_, E_[:, 1], D[E_[:, 0]]); D = D * .5 + A_ / np.maximum(n_, 1) * .5
    R = V + D; ob.data.vertices.foreach_set('co', R.astype(np.float32).ravel()); ob.data.update(); bpy.data.objects.remove(col); scene.frame_set(1); print('DRAPE moved mm', np.percentile(moved, [50, 90, 100]) * 1000, 'back at rest mm', np.percentile(far, [50, 90, 100]) * 1000)
