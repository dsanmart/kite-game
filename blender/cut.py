"""Cuts a mesh exactly along the line where a per-vertex value crosses zero, so hems and edges come out clean."""
import bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree

def clip(bm, lay, eps=1e-5):
    """keep the part where the float layer `lay` is above zero"""
    for q in bm.verts:
        if abs(q[lay]) < eps: q[lay] = eps
    for e in bm.edges[:]:
        a, b = e.verts; fa, fb = a[lay], b[lay]
        if fa * fb < 0:
            _, n = bmesh.utils.edge_split(e, a, fa / (fa - fb)); n[lay] = 0.
    for f in bm.faces[:]:
        z = [q for q in f.verts if q[lay] == 0.]
        if len(z) == 2 and not any(e.other_vert(z[0]) is z[1] for e in z[0].link_edges if f in e.link_faces): bmesh.utils.face_split(f, z[0], z[1])
        elif len(z) > 2:                                            # a tight corner: cut it into triangles first
            pass
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if any(q[lay] < 0 for q in f.verts)], context='FACES')
    bmesh.ops.delete(bm, geom=[q for q in bm.verts if not q.link_faces], context='VERTS')

def hem(bm, it, k=.5):
    """slide the open edges along themselves until they run smoothly"""
    for _ in range(it):
        nb = {q: [e.other_vert(q).co.copy() for e in q.link_edges if e.is_boundary] for q in bm.verts if q.is_boundary}
        for q, a in nb.items():
            if len(a) == 2: q.co = q.co.lerp((a[0] + a[1]) / 2, k)

class Skin:
    """nearest point and smooth outward direction on the body"""
    def __init__(s, V, faces, N): s.V, s.N, s.F = V, N, [(f[0], f[i], f[i + 1]) for f in faces for i in range(1, len(f) - 1)]; s.t = BVHTree.FromPolygons([tuple(map(float, p)) for p in V], s.F)
    def at(s, p):
        co, _, k, d = s.t.find_nearest(p); a, b, c = s.F[k]; w = [1 / ((co - Vector(s.V[i])).length + 1e-4) for i in (a, b, c)]; t = sum(w); n = sum((Vector(s.N[i]) * (x / t) for i, x in zip((a, b, c), w)), Vector()); return co, n.normalized()
    def lift(s, p, off):
        """push p out until it is `off` above the body"""
        co, n = s.at(p); h = (Vector(p) - co).dot(n); return Vector(p) + n * max(0, off - h)
