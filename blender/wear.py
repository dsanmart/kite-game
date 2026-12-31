"""Clothes for the people on the beach. Every garment starts as a cut shape that hangs clear of the body, is divided into even triangles, falls on the body in a
   cloth simulation and keeps its folds: the light mesh takes the shape, a relief map takes the rest."""
import numpy as np, bpy, bmesh
from mathutils import Vector
from scipy.ndimage import gaussian_filter, map_coordinates, gaussian_filter1d
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
from cut import clip, hem
from tex import *
smin = lambda a, b, k: -np.log(np.exp(-np.clip(a, -.5, .5) / k) + np.exp(-np.clip(b, -.5, .5) / k)) * k
unit = lambda a: a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-12)

class Hang:
    """distance to a column that never gets narrower on the way down: cloth hangs from the widest place above it. pts: skin it may touch, axis: x, y of the middle at height z"""
    def __init__(s, pts, top, low, axis, loose=0., keep=1.):
        s.top, s.low, s.ax = top, low, axis; nz = max(8, int((top - low) / .01)); s.nz = nz; z = pts[:, 2]; c = axis(z); d = pts[:, :2] - c; r = np.hypot(d[:, 0], d[:, 1]); a = np.arctan2(d[:, 0], -d[:, 1]); R = np.zeros((nz, 72)); ok = (z < top) & (z > low); i = np.clip(((top - z[ok]) / (top - low) * nz).astype(int), 0, nz - 1); j = np.floor((a[ok] / (2 * np.pi) % 1) * 72).astype(int) % 72; np.maximum.at(R, (i, j), r[ok])
        for q in range(nz):                                                   # fill what no point fell into, then only ever outwards
            m = R[q] > 0
            if m.any(): R[q] = np.interp(np.arange(72), np.nonzero(m)[0], R[q][m], period=72)
            elif q: R[q] = R[q - 1]
        R = np.stack([np.max([np.roll(R, k, 1) * np.cos(k / 72 * 2 * np.pi) for k in range(-7, 8)], axis=0)])[0]; s.body = R.copy(); M = R.copy()
        for q in range(1, nz): M[q] = np.maximum(R[q], M[q - 1] * (1 - .0008) ) * keep + R[q] * (1 - keep)
        M += loose * np.linspace(0, 1, nz)[:, None]; s.R = gaussian_filter(M, (2.2, 1.8), mode=('nearest', 'wrap'))
    def __call__(s, P):
        c = s.ax(P[:, 2]); d = P[:, :2] - c; r = np.hypot(d[:, 0], d[:, 1]); a = np.arctan2(d[:, 0], -d[:, 1]) / (2 * np.pi) % 1 * 72 - .5; i = (s.top - P[:, 2]) / (s.top - s.low) * s.nz - .5; R = map_coordinates(s.R, [np.clip(i, 0, s.nz - 1), a % 72], order=1, mode='grid-wrap'); return r - R + 1.5 * np.maximum(0, P[:, 2] - s.top + .03)

def mesh_of(ob): return np.array([q.co for q in ob.data.vertices]), np.array([p.vertices for p in ob.data.polygons])
def new(name, V, F):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in V], [], [tuple(map(int, f)) for f in F]); me.update(); ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob); [setattr(p, 'use_smooth', True) for p in me.polygons]; return ob
def sel(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def normals(V, F): n = np.zeros_like(V); c = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); [np.add.at(n, F[:, k], c) for k in range(3)]; return unit(n)

def even(bm, L, field, it=14):
    """triangles of about the same size, with clean edges: split long sides, close short ones, turn diagonals, relax, and back onto the surface"""
    for n in range(it):
        E = [e for e in bm.edges if e.calc_length() > L * 1.36]; bmesh.ops.subdivide_edges(bm, edges=E, cuts=1); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3])
        used, tm = set(), {}
        for e in sorted(bm.edges, key=lambda e: e.calc_length()):
            if e.calc_length() > L * .74: break
            a, b = e.verts
            if a in used or b in used: continue
            A, B = a.is_boundary, b.is_boundary
            if A and B and not e.is_boundary: continue
            if len({q for x in a.link_edges for q in [x.other_vert(a)]} & {q for x in b.link_edges for q in [x.other_vert(b)]}) > (1 if e.is_boundary else 2): continue
            if A and not B: a, b = b, a
            elif A == B: b.co = (a.co + b.co) / 2
            tm[a] = b
            for q in (a, b): used.add(q); used.update(x.other_vert(q) for x in q.link_edges)
        bmesh.ops.weld_verts(bm, targetmap=tm); bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges[:]); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3]); bmesh.ops.beautify_fill(bm, faces=bm.faces[:], edges=[e for e in bm.edges if not e.is_boundary], method='ANGLE')
        for _ in range(2):
            bm.normal_update(); to = {}
            for q in bm.verts:
                if q.is_boundary: nb = [e.other_vert(q).co for e in q.link_edges if e.is_boundary]; k = .35
                else: nb = [e.other_vert(q).co for e in q.link_edges]; k = .5
                if len(nb) < 2 or q.is_boundary and len(nb) != 2: continue
                d = sum(nb, Vector()) / len(nb) - q.co; to[q] = q.co + (d if q.is_boundary else d - q.normal * d.dot(q.normal)) * k
            for q, c in to.items(): q.co = c
        if field: vs = [q for q in bm.verts if not q.is_boundary]; P = np.array([q.co for q in vs]); f = field(P); bm.normal_update(); [setattr(q, 'co', q.co - q.normal * float(np.clip(x, -.004, .004))) for q, x in zip(vs, f)]
    lone = [q for q in bm.verts if not q.link_faces]; bmesh.ops.delete(bm, geom=lone, context='VERTS')

def seam(bm, g, L):
    """runs a line of edges exactly along g = 0, so that two panels meet in a clean seam"""
    def val(vs): return g(np.array([q.co for q in vs]))
    vs = [q for q in bm.verts]; v = val(vs); e = 1e-3; bm.normal_update()
    for q, x in zip(vs, v):                                                   # points close to the line move onto it
        if abs(x) > L * .30: continue
        c = np.array(q.co); gr = np.array([(g((c + d)[None])[0] - g((c - d)[None])[0]) / (2 * e) for d in np.eye(3) * e]); n = np.array(q.normal); gr -= n * (gr @ n); l = gr @ gr
        if l > .05: q.co = Vector(c - gr * (x / l) * (0 if q.is_boundary and abs(x) > .004 else 1))
    lay = bm.verts.layers.float.new('g'); vs = [q for q in bm.verts]
    for q, x in zip(vs, val(vs)): q[lay] = 0. if abs(x) < 1.2e-3 else float(x)
    for ed_ in bm.edges[:]:
        a, b = ed_.verts; fa, fb = a[lay], b[lay]
        if fa * fb < 0: _, n = bmesh.utils.edge_split(ed_, a, fa / (fa - fb)); n[lay] = 0.
    for f in bm.faces[:]:
        z = [q for q in f.verts if q[lay] == 0.]
        if len(f.verts) > 3 and len(z) >= 2:
            for i in range(len(z)):
                for j in range(i + 1, len(z)):
                    if f.is_valid and z[i] in f.verts and z[j] in f.verts and not any(x.other_vert(z[i]) is z[j] for x in z[i].link_edges): bmesh.utils.face_split(f, z[i], z[j])
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3]); bmesh.ops.dissolve_degenerate(bm, dist=1e-4, edges=bm.edges[:]); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 3]); bm.verts.layers.float.remove(lay)
def surface(name, field, cut, box, L, h=.009, near=None, seams=()):
    """the sheet where field = 0, trimmed along cut = 0, in even triangles with sides of about L"""
    lo, hi = np.array(box[0], float), np.array(box[1], float); n = np.ceil((hi - lo) / h).astype(int) + 1; g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * h for i in range(3)], indexing='ij'), 3).reshape(-1, 3); ok = cut(g) > -.045
    if near is not None: ok &= near(g)
    f = np.full(len(g), .06); f[ok] = field(g[ok]); f = f.reshape(n); v, fs, _, _ = marching_cubes(np.clip(f, -.06, .06), 0, spacing=(h, h, h)); v = v + lo; fs = fs[:, ::-1]; n_ = normals(v, fs); fs = fs[:, ::-1] if (field(v[::5] + n_[::5] * .004) - field(v[::5])).sum() < 0 else fs; ob = new(name, v, fs); bm = bmesh.new(); bm.from_mesh(ob.data)
    for _ in range(3): bmesh.ops.smooth_vert(bm, verts=bm.verts[:], factor=.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    lay = bm.verts.layers.float.new('f'); c = cut(np.array([q.co for q in bm.verts]))
    for q, x in zip(bm.verts, c): q[lay] = float(x)
    clip(bm, lay); hem(bm, 6); seen = set(); isl = []
    for q in bm.verts:
        if q in seen: continue
        st, i = [q], []; seen.add(q)
        while st:
            a = st.pop(); i.append(a)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b not in seen: seen.add(b); st.append(b)
        isl.append(i)
    big = max(len(i) for i in isl); bmesh.ops.delete(bm, geom=[q for i in isl if len(i) < big * .3 for q in i], context='VERTS'); even(bm, L, field); [seam(bm, g, L) for g in seams]; bm.normal_update()
    bm.to_mesh(ob.data); bm.free()
    [setattr(p, 'use_smooth', True) for p in ob.data.polygons]; return ob

def finer(V, F, k=1):
    """the same sheet, every triangle in four. The first vertices stay the ones of the light mesh. Returns points, triangles and, for each new point, the two it lies between"""
    par = [np.stack([np.arange(len(V))] * 2, 1)]
    for _ in range(k):
        E = np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1); U, j = np.unique(E, axis=0, return_inverse=True); j = j.reshape(-1); n = len(F); a, b, c = [j[i * n:(i + 1) * n] + len(V) for i in range(3)]; V = np.concatenate([V, V[U].mean(1)]); F = np.concatenate([np.stack(q, 1) for q in ((F[:, 0], a, c), (a, F[:, 1], b), (c, b, F[:, 2]), (a, b, c))]); par.append(U)
    return V, F, par

def fall(ob, colv, colf, go_c, go_b, pin, frames=60, self_=True, down=(0, 0, -1), stiff=.06, grow=.03, puff=0., gap=.003):
    """lets the cloth fall. go_c / go_b: functions that take cloth and body points to the pose they fall in. Returns where every vertex ends up, in that pose"""
    sc = bpy.context.scene; V, F = mesh_of(ob); me = bpy.data.meshes.new('col'); me.from_pydata(go_b(colv).tolist(), [], colf); me.update(); col = bpy.data.objects.new('col', me); sc.collection.objects.link(col); col.modifiers.new('c', 'COLLISION'); col.collision.thickness_outer = .002; col.collision.cloth_friction = 6
    ob.data.vertices.foreach_set('co', go_c(V).astype(np.float32).ravel()); ob.data.update(); w = pin(V); g = ob.vertex_groups.new(name='pin')
    for i in np.nonzero(w > .01)[0]: g.add([int(i)], float(w[i]), 'REPLACE')
    sel(ob); m = ob.modifiers.new('cloth', 'CLOTH'); c = m.settings; c.quality = 5; c.mass = .18; c.tension_stiffness = c.compression_stiffness = 18; c.shear_stiffness = 5; c.bending_stiffness = stiff; c.tension_damping = c.compression_damping = 7; c.shear_damping = 4; c.bending_damping = .5; c.air_damping = 1.6; c.vertex_group_mass = 'pin'; c.shrink_min = -grow; c.use_pressure = puff > 0; c.uniform_pressure_force = puff
    q = m.collision_settings; q.collision_quality = 2; q.distance_min = gap; q.use_self_collision = self_; q.self_distance_min = .004; q.self_friction = 4; m.point_cache.frame_start, m.point_cache.frame_end = 1, frames; sc.frame_start, sc.frame_end = 1, frames; sc.gravity = tuple(np.array(down) * 9.8)
    import time; t0 = time.time()
    for f in range(1, frames + 1):
        sc.frame_set(f)
        if f in (3, 10): print('  fall', f, round(time.time() - t0, 1), 's', flush=True)
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); P = np.array([x.co for x in ev.data.vertices]); ob.modifiers.remove(m); ob.vertex_groups.clear(); bpy.data.objects.remove(col); sc.frame_set(1); return P

# ---------- the cut of every garment: a field (0 on the cloth), its edges (metres from each hem, neckline or cuff, > 0 inside) and how its panels lie
NECK, HEM, CUFF, WAIST, CORD = 1, 2, 3, 4, 5
class Cut:
    def __init__(s, field, edges, box, panel, near=.16, L=.031, **k): s.field, s.edges, s.box, s.panel, s.near, s.L = field, edges, box, panel, near, L; s.seams = (); s.k = k
    def cut(s, P): return np.min([e(P) for _, e in s.edges], axis=0)
    def kind(s, P): return np.array([t for t, _ in s.edges])[np.argmin([e(P) for _, e in s.edges], axis=0)]
def side(b, bone, P): l, r = [b.off(bone + s, P) for s in 'lr']; m = P[:, 0] > 0; return np.where(m, l[0], r[0]), np.where(m, l[1], r[1])
def neckline(b, wide=0., deep=0., back=0., vee=0.):
    c = np.array(b.J['neck_01'][0]) + [0, -.006, .004]; f = np.array([0, -.954, -.30]); h = b.shoulder
    def e(P): q = P - c; x = q[:, 0] * (1 + vee * smooth(0, -.12, q[:, 2])); n = (np.hypot(x / (.080 + wide), (q @ f - .014 - deep * .5) / (.088 + deep * .5)) - 1) * .085; return np.maximum(n, h + .010 - deep * .3 + (.060 - back) * smooth(-.045, .045, P[:, 1]) - P[:, 2])
    return e
def torso(b, low, ease=.018, top=.006, sleeve=.62, wide=.012, neck=None, arms=None, flare=0., loose=0., snug=0., long=None, L=.031, pts=None, straps=None, tight=False):
    """a shirt: over the shoulders, straight down from the widest place, with sleeves as tubes round the arm. long: how far the sleeve goes down the lower arm"""
    H = Hang(b.trunkS if pts is None else pts, b.shoulder - .10, low - .05, lambda z: np.stack([z * 0, z * 0 + b.mid], 1), loose); La = b.tow('upperarm_l', np.zeros((1, 3)))[1]; Lf = b.tow('lowerarm_l', np.zeros((1, 3)))[1]; R0 = np.percentile(b.off('upperarm_l', b.V[b.B.used][(b.warm[b.B.used] > .6) & (b.V[b.B.used][:, 0] > 0)])[0], 92)
    def field(P):
        d = (b.soft if sleeve else b.bare).dist(P)[0]; ch = smooth(b.shoulder + .03, b.shoulder - .15, P[:, 2]); e = ease * (1 - snug * smooth(low + .09, low + .02, P[:, 2])); d = d - (top + (ease - top) * .8 * ch); h = H(P) - e * smooth(b.shoulder - .10, b.shoulder - .26, P[:, 2]) - flare * np.maximum(0, b.shoulder - .22 - P[:, 2]); o = d if tight else smin(d, h, .012)
        if sleeve:
            r, u = side(b, 'upperarm_', P); a = r - (R0 + wide * (.35 + .65 * smooth(.03, .2, u))) + 2 * np.maximum(0, .05 - u) + 3 * np.maximum(0, .16 - np.abs(P[:, 0]))
            if long: r2, u2 = side(b, 'lowerarm_', P); a = a + 4 * np.maximum(0, u - La); a = np.minimum(a, np.where(np.abs(P[:, 0]) > .2, r2 - (R0 * .80 + wide * .7) * (1 - .30 * u2 / Lf) + .012 * smooth(long * Lf - .055, long * Lf - .02, u2) + 4 * np.maximum(0, -u2 - .02), .3)); a = a - .004
            o = smin(o, a, .014)
        return o
    edges = [(NECK, neck or neckline(b)), (HEM, lambda P: P[:, 2] - low)]
    if long: edges.append((CUFF, lambda P: np.where((side(b, 'lowerarm_', P)[0] < .12) & (np.abs(P[:, 0]) > .2), long * Lf - side(b, 'lowerarm_', P)[1], 1)))
    elif sleeve: edges.append((CUFF, lambda P: np.where((np.abs(P[:, 0]) > .155) & (side(b, 'upperarm_', P)[0] < R0 + wide + .045), sleeve * La - side(b, 'upperarm_', P)[1], 1)))
    else: edges.append((CUFF, lambda P: (straps or .118) + .15 * smooth(b.shoulder - .050, b.shoulder - .180, P[:, 2]) - np.abs(P[:, 0]) + .02 * smooth(.03, .09, np.abs(P[:, 1] - b.mid))))
    x0 = float(np.abs(b.V[b.B.used][(b.warm[b.B.used] < .3) & (np.abs(b.V[b.B.used][:, 2] - b.shoulder) < .05) & (b.wh[b.B.used] < .1)][:, 0]).max()) * .97
    def armhole(P): r, u = side(b, 'upperarm_', P); return np.minimum(np.minimum(np.abs(P[:, 0]) - x0, u - .012), .16 - r)
    sides = lambda P: P[:, 1] - (b.mid - .004 + .035 * smooth(b.shoulder - .06, b.shoulder + .02, P[:, 2]))
    def panel(P, N):
        """0 front, 1 back, 2 and 3 sleeves; and flat coordinates close to how it will lie"""
        r, u = side(b, 'upperarm_', P); return np.where((armhole(P) > 0) & (r < .16) & (sleeve > 0), np.where(P[:, 0] > 0, 2, 3), np.where(sides(P) < 0, 0, 1))
    def flat(P, i): 
        if i == 0: return P[:, [0, 2]]
        if i == 1: return P[:, [0, 2]] * [-1, 1]
        sd = 'lr'[i - 2]; g = 1 if i == 2 else -1; h, t = [np.array(q) for q in b.J['upperarm_' + sd][:2]]; a = unit(t - h); up = unit(np.array([0, 0, 1.]) - a * a[2]); ac = np.cross(a, up) * g; q = P - h; u = np.where(b.off('lowerarm_' + sd, P)[1] > 0, La + b.off('lowerarm_' + sd, P)[1], q @ a) if long else q @ a; return np.stack([np.arctan2(q @ ac, q @ up) * .075, -u], 1)
    def split(P, i):                                                          # the seam under the arm
        sd = 'lr'[i - 2]; h, t = [np.array(q) for q in b.J['upperarm_' + sd][:2]]; a = unit(t - h); up = unit(np.array([0, 0, 1.]) - a * a[2]); ac = np.cross(a, up); q = P - h; return (q @ up) < 0, (q @ ac) > 0
    X = .62 if long else .52; c = Cut(field, edges, ((-X, -.40, low - .03), (X, .30, b.shoulder + .16)), panel, L=L); c.flat, c.split, c.tubes = flat, split, (2, 3); c.seams = ([armhole] if sleeve else []) + [lambda P: np.where((armhole(P) > .012) & (sleeve > 0), 1, sides(P))]; return c
def legs(b, leg, waist=None, ease=.014, wide=.014, tight=0., L=.031, h0=0.):
    """shorts: snug at the waist, a straight tube round each thigh"""
    w = waist or b.waist; u = b.B.used; J = b.J; Lt = b.tow('thigh_l', np.zeros((1, 3)))[1]; HH = {}; zc = b.trunk[np.abs(b.trunk[:, 0]) < .012][:, 2].min() - .012
    for s, g in (('l', 1), ('r', -1)):
        a, t = np.array(J['thigh_' + s][0]), np.array(J['thigh_' + s][1]); m = (b.V[u][:, 0] * g > .004) & (b.V[u][:, 2] < b.hip + .02) & (b.V[u][:, 2] > b.hip - .44) & (b.wfore[u] < .02) & (b.warm[u] < .1); HH[s] = Hang(b.V[u][m], b.hip - .01, b.hip - .44, lambda z, a=a, t=t: a[:2] + ((z - a[2]) / (t[2] - a[2]))[:, None] * (t - a)[:2], .0, 1 - tight)
    def field(P):
        gapx = .006 + .035 * np.maximum(0, zc - P[:, 2]) - np.abs(P[:, 0]) - 1.6 * np.maximum(0, P[:, 2] - zc); d = b.cloud.dist(P)[0]; k = smooth(w - .02, w - .14, P[:, 2]); d = d - (.0035 + ease * k); r = np.where(P[:, 0] > 0, HH['l'](P), HH['r'](P)) - (ease * .5 + wide * smooth(b.hip, b.hip - .30, P[:, 2])); return np.maximum(smin(d, r, .010), gapx) if not tight else d                       # two legs, not a skirt
    def end(P): r, q = side(b, 'thigh_', P); return leg * Lt - q
    c = Cut(field, [(WAIST, lambda P: w - P[:, 2] + .012 * smooth(.02, -.08, P[:, 1]) * 0), (HEM, end)], ((-.36, -.30, b.hip - leg * Lt - .06), (.36, .28, w + .03)), lambda P, N: np.where(P[:, 0] > 0, 0, 1), L=L, near=.10)
    def flat(P, i): s = 'lr'[i]; g = 1 if i == 0 else -1; a, t = np.array(J['thigh_' + s][0]), np.array(J['thigh_' + s][1]); q = P[:, :2] - a[:2]; an = np.arctan2(q[:, 1] * g, q[:, 0] * g); return np.stack([an * .105, P[:, 2]], 1)
    def split(P, i): g = 1 if i == 0 else -1; a = np.array(J['thigh_' + 'lr'[i]][0]); return (P[:, 0] - a[0]) * g < 0, P[:, 1] > a[1]
    c.flat, c.split, c.tubes = flat, split, (0, 1); c.seams = [lambda P: P[:, 0]]; return c
def skirt(b, waist, low, ease=.014, flare=.05, L=.033, dip=0.):
    """a wrapped cloth or the lower half of a dress: one tube round both legs"""
    u = b.B.used; pts = b.V[u][(b.wfore[u] < .02) & (b.warm[u] < .1) & (b.V[u][:, 2] < waist + .02)]; H = Hang(pts, waist, low - .10, lambda z: np.stack([z * 0, z * 0 + b.mid + .004], 1), flare)
    field = lambda P: H(P) - .004 - ease * smooth(waist, waist - .10, P[:, 2]); an = lambda P: np.arctan2(P[:, 0], -(P[:, 1] - b.mid))
    c = Cut(field, [(WAIST, lambda P: waist - P[:, 2] - .010 * np.sin(an(P))), (HEM, lambda P: P[:, 2] - low - dip * np.exp(-((an(P) - .55) / .55) ** 2))], ((-.40, -.36, low - .03), (.40, .34, waist + .03)), lambda P, N: np.where(P[:, 1] < b.mid, 0, 1), near=.30, L=L)
    c.flat = lambda P, i: np.stack([(an(P) if i == 0 else np.arctan2(-P[:, 0], P[:, 1] - b.mid)) * .17, P[:, 2]], 1); c.split = None; c.tubes = (); c.seams = [lambda P: P[:, 1] - b.mid]; return c

# ---------- from a cut shape to something that can be worn
def unwrap(ob, isl, c, P):
    """flat panels in metres: x to the right as you look at it, y up. One set of coordinates per corner of a triangle"""
    F = np.array([p.vertices for p in ob.data.polygons]); me = ob.data; C = P[F].mean(1); half = {}
    for i in c.tubes: half[i] = c.split(C, i)
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    for e in bm.edges:
        f = [q.index for q in e.link_faces]
        if len(f) == 2: a, b = f; e.seam = bool(isl[a] != isl[b] or (isl[a] in half and half[isl[a]][0][a] and half[isl[a]][0][b] and half[isl[a]][1][a] != half[isl[a]][1][b]))
    bm.to_mesh(me); bm.free(); sel(ob); me.uv_layers.new(name='UVMap'); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.unwrap(method='ANGLE_BASED', margin=0); bpy.ops.object.mode_set(mode='OBJECT'); uv = np.zeros(len(me.loops) * 2, np.float32); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2).astype(float)
    for i in np.unique(isl):
        m = isl == i; q = uv[m].reshape(-1, 2); w = c.flat(P[F[m]].reshape(-1, 3), i); area = lambda a, b: np.abs(a[..., 0] * b[..., 1] - a[..., 1] * b[..., 0]).sum(); T = uv[m]; A3 = np.linalg.norm(np.cross(P[F[m][:, 1]] - P[F[m][:, 0]], P[F[m][:, 2]] - P[F[m][:, 0]]), axis=1).sum(); k = np.sqrt(A3 / area(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])); q0, w0 = q.mean(0), w.mean(0); U, _, Vt = np.linalg.svd((q - q0).T @ (w - w0)); R = U @ Vt; uv[m] = ((q - q0) @ R * k + w0).reshape(-1, 3, 2)
    return uv
def rows(boxes, W=1.0):
    """rows of rectangles, all at one scale. boxes: (w, h) in metres. Returns the scale (texture widths per metre) and the lower left corners"""
    o = np.argsort([-h for _, h in boxes]); best = None
    for k in np.arange(.9, .08, -.004):
        x = y = 0; row = 0; at = {}
        for i in o:
            w, h = [q * k + .010 for q in boxes[i]]
            if x + w > 1: x = 0; y += row; row = 0
            row = max(row, h); at[i] = (x + .005, y + .005); x += w
            if x > 1 or y + h > W: break
        else: return k, [at[i] for i in range(len(boxes))]
    raise SystemExit('does not fit')

def rim(V, F):
    """metres from the nearest open edge"""
    c = {}
    for f in F:
        for a, d in ((0, 1), (1, 2), (2, 0)): k = (min(f[a], f[d]), max(f[a], f[d])); c[k] = c.get(k, 0) + 1
    E = np.array([k for k, q in c.items() if q == 1]); P = np.concatenate([V[E[:, 0]] * (1 - t) + V[E[:, 1]] * t for t in np.linspace(0, 1, 9)]); return cKDTree(P).query(V)[0]
class Cloth:
    """the finished piece in the resting pose. V, F, N: the light mesh; HV, HF: the fine one; uv: metres on the panel per corner; isl: panel per triangle"""
def comb(s):
    """takes out what the simulation left tangled: a point that went somewhere else than all its neighbours, and wobbles along a hem"""
    H0, HF, _ = finer(s.P0, s.F); D = s.HV - H0; E, c = np.unique(np.sort(np.concatenate([HF[:, [0, 1]], HF[:, [1, 2]], HF[:, [2, 0]]]), 1), axis=0, return_counts=True); n = len(D)
    def mean(X, E): A = np.zeros_like(X); np.add.at(A, E[:, 0], X[E[:, 1]]); np.add.at(A, E[:, 1], X[E[:, 0]]); return A / np.maximum(np.bincount(E.ravel(), minlength=n), 1)[:, None]
    rough = np.linalg.norm(D - mean(D, E), axis=1) > .008
    for _ in range(3): rough = rough | (np.bincount(E.ravel(), weights=np.stack([rough[E[:, 1]], rough[E[:, 0]]], 1).ravel(), minlength=n) > 0) if rough.sum() < n * .1 else rough
    for _ in range(40): D[rough] = mean(D, E)[rough]
    B = E[c == 1]; on = np.unique(B)
    for _ in range(5): D[on] = D[on] * .4 + mean(D, B)[on] * .6
    R = H0 + D
    for k in (.5, .5, .5, .5, .5, -.35, -.35, -.35, .4): R[on] = R[on] + (mean(R, B)[on] - R[on]) * k
    nk = cKDTree(s.P0).query(H0[on])[1]; q = on[(s.kind[nk] == NECK)]                                    # the back of a neckline is one calm curve
    if len(q) > 20:
        q = q[(R[q, 1] > np.percentile(R[q, 1], 40)) & (np.abs(R[q, 0]) < .070)]
        if len(q) > 8:
            w = smooth(.070, .045, np.abs(R[q, 0]))
            for ax in (1, 2): f = np.polyfit(R[q, 0], R[q, ax], 2); d = (np.polyval(f, R[q, 0]) - R[q, ax]) * w; t = cKDTree(R[q]); dd, i = t.query(R); R[:, ax] += d[i] * smooth(.030, .0, dd)
    s.HV = R; s.HN = normals(s.HV, HF); s.V = s.HV[:s.n]; s.N = normals(s.V, s.F); return s
def build(name, b, c, T, under=None, forbid=(), pin=None, frames=46, stiff=.8, grow=.008, sim=True, smooth_w=8, lift=.0035, soft=False):
    """under: other Cloth pieces already worn, which it falls on"""
    import os, pickle; kf = os.environ.get('KEEP') and f"{os.environ['KEEP']}/{b.name}_{name}{'' if sim else '_fast'}.pkl"
    if kf and os.path.exists(kf): return comb(pickle.load(open(kf, 'rb')))             # the simulation takes minutes: KEEP=<folder> uses its result again until you delete it
    B = b.B; BV, BC = (b.VS, b.soft) if soft else (b.V, b.cloud); near = lambda g: b.cloud.t.query(g, k=1, distance_upper_bound=c.near, workers=-1)[0] < c.near; ob = surface(name, c.field, c.cut, c.box, c.L, near=near, seams=c.seams); P0, F = mesh_of(ob); isl = c.panel(P0[F].mean(1), None)
    for _ in range(3):                                                        # no lone triangles across a seam
        E = {}
        for t, f in enumerate(F):
            for a, d in ((0, 1), (1, 2), (2, 0)): E.setdefault((min(f[a], f[d]), max(f[a], f[d])), []).append(t)
        nb = [[] for _ in F]
        for q in E.values():
            if len(q) == 2: nb[q[0]].append(q[1]); nb[q[1]].append(q[0])
        isl = np.array([isl[t] if sum(isl[q] == isl[t] for q in nb[t]) >= 2 or len(nb[t]) < 2 else max(set(isl[q] for q in nb[t]), key=[isl[q] for q in nb[t]].count) for t in range(len(F))])
    uv = unwrap(ob, isl, c, P0); HV, HF, par = finer(P0, F); M = b.follow(HV, HF, forbid, smooth_w)
    if sim:
        colf = [f for f in B.bf if max(b.wh[f]) < .7 and max(B.w('foot', 'ball', 'index', 'middle', 'ring', 'pinky', 'thumb')[f]) < .3]; cv, cw = [BV], [B.WM]; n = len(BV); cf = [list(f) for f in colf]
        for o in under or []: cv.append(o.V + o.N * .0022); cw.append(o.M); cf += (o.F + n).tolist(); n += len(o.V)
        cv, cw = np.concatenate(cv), np.concatenate(cw); hi = new('hi', HV, HF); Q = fall(hi, cv, cf, lambda q: skinned(M, T, q), lambda q: skinned(cw, T, q), pin or (lambda q: 0 * q[:, 0]), frames, stiff=stiff, grow=grow); R = unskinned(M, T, Q); bpy.data.objects.remove(hi)
    else: R = HV.copy()
    if not sim and soft: n = normals(R, HF); an = np.arctan2(R[:, 0], -R[:, 1]); w = np.exp(-((R[:, 2] - b.waist - .03) / .05) ** 2) + .8 * np.exp(-((np.abs(R[:, 0]) - .15) / .05) ** 2 - ((R[:, 2] - b.shoulder + .10) / .06) ** 2); R = R + n * (.0010 * w * (np.sin(R[:, 2] * 190 + 4 * fbm(R * 12, 2, 3) + 2 * np.sin(an * 2)) - .3) + .0006 * fbm(R * 40, 2, 5))[:, None]      # a few creases of a tight fit
    E = np.unique(np.sort(np.concatenate([HF[:, [0, 1]], HF[:, [1, 2]], HF[:, [2, 0]]]), 1), axis=0); n = np.maximum(np.bincount(E.ravel(), minlength=len(R)), 1)[:, None]; bd = np.zeros(len(R), bool); cnt = {}
    for f in HF:
        for a, d in ((0, 1), (1, 2), (2, 0)): k = (min(f[a], f[d]), max(f[a], f[d])); cnt[k] = cnt.get(k, 0) + 1
    for (a, d), q in cnt.items():
        if q == 1: bd[a] = bd[d] = True
    for k in (.35, -.18) if sim else ():                                       # take the grain of the triangles out, keep the folds
        A = np.zeros_like(R); np.add.at(A, E[:, 0], R[E[:, 1]]); np.add.at(A, E[:, 1], R[E[:, 0]]); R = R + (A / n - R) * k * (~bd)[:, None]
    for _ in range(2):                                                        # never closer than this to the skin, nor to what is worn under it
        d, nr = BC.t.query(R, k=6); w = 1 / (d ** 2 + 1e-5); w /= w.sum(1, keepdims=True); no = unit((BC.N[nr] * w[..., None]).sum(1)); h = (((R[:, None] - BC.P[nr]) * BC.N[nr]).sum(2) * w).sum(1); R = R + no * np.clip(lift - h, 0, .03)[:, None] * (d[:, 0] < .06)[:, None]
        for o in under or []: t = cKDTree(o.V); d, nr = t.query(R, k=4); w = 1 / (d ** 2 + 1e-5); w /= w.sum(1, keepdims=True); no = unit((o.N[nr] * w[..., None]).sum(1)); h = (((R[:, None] - o.V[nr]) * o.N[nr]).sum(2) * w).sum(1); R = R + no * np.clip(.004 - h, 0, .03)[:, None] * (d[:, 0] < .035)[:, None]
    s = Cloth(); s.name = name; s.n = len(P0); s.HV, s.HF, s.HN = R, HF, normals(R, HF); s.V, s.F = R[:s.n], F; s.N = normals(s.V, F); s.M = M[:s.n]; s.HM = M; s.uv, s.isl = uv, isl; s.P0 = P0; s.edge = rim(P0, F); s.kind = c.kind(P0); d = np.abs(b.cloud.dist(s.V)[0]); s.loose = np.clip((d - .006) / .035, 0, 1); s.bd = bd[:s.n]; kf and pickle.dump(s, open(kf, 'wb')); print(f'  {name}: {len(F)} triangles, {len(HF)} fine, gap to the skin {np.percentile(d, [5, 50, 95]).round(3)}', flush=True); bpy.data.objects.remove(ob); return comb(s)
from folk import skinned, unskinned
def strap(b, s, lo=.150, hi=.075, gap=.0052):
    """what lies on the shoulders lies on the skin: the same bones hold it there, or it stands up like a board as soon as the arm hangs down. lo, hi: metres below the top of the shoulder where that begins and where it is complete. Measured on the thinner body that the game draws"""
    from mathutils.bvhtree import BVHTree; from mathutils import Vector
    BV, T, BW, BN = b.drawn; t = BVHTree.FromPolygons([tuple(map(float, p)) for p in BV], [tuple(map(int, q)) for q in T]); up = .045 * smooth(.105, .070, np.abs(s.HV[:, 0])); k = smooth(b.shoulder - lo + up, b.shoulder - hi + up, s.HV[:, 2]); R, M = s.HV.copy(), s.HM.copy()      # lower down at the arms, so that the middle hangs free
    for j in np.nonzero(k > 0)[0]:
        c, _, i, _ = t.find_nearest(Vector(R[j])); f = T[i]; A, q = BV[f], np.array(c); e1, e2, d = A[1] - A[0], A[2] - A[0], q - A[0]; x = np.linalg.solve(np.array([[e1 @ e1, e1 @ e2], [e1 @ e2, e2 @ e2]]) + np.eye(2) * 1e-14, [d @ e1, d @ e2]); w = np.clip([1 - x.sum(), *x], 0, 1); w /= w.sum(); n = unit(w @ BN[f]); R[j] += (q + n * gap - R[j]) * k[j]; W = w @ BW[f]; q = 1 - smooth(b.shoulder - .100, b.shoulder - .062, R[j][2])
        for sd in 'lr': i, c = b.B.bi['upperarm_' + sd], b.B.bi['clavicle_' + sd]; W[c] += W[i] * q; W[i] *= 1 - q      # beside the armpit the cloth stays with the chest when the arm goes up
        M[j] += (W - M[j]) * k[j]
    s.HV, s.HM = R, M / M.sum(1, keepdims=True); s.HN = normals(R, s.HF); s.V, s.M = R[:s.n], s.HM[:s.n]; s.N = normals(s.V, s.F); s.loose = s.loose * (1 - k[:s.n]); return s
def lip(s, thick=.0026, turn=.020):
    """cloth has an edge you can see: every hem is turned over to the inside. Adds the points and triangles, in the order the corner lists want"""
    F = s.F; cnt = {}
    for t, f in enumerate(F):
        for k in range(3): a, d = f[k], f[(k + 1) % 3]; q = (min(a, d), max(a, d)); cnt.setdefault(q, []).append((t, k))
    E = [(F[t][k], F[t][(k + 1) % 3], t, k) for q in cnt.values() if len(q) == 1 for t, k in q]; n = len(s.V); ids = sorted({a for e in E for a in e[:2]}); m1 = {a: n + i for i, a in enumerate(ids)}; m2 = {a: n + len(ids) + i for i, a in enumerate(ids)}; inn = {a: np.zeros(3) for a in ids}
    for a, d, t, k in E: o = F[t][(k + 2) % 3]; e = unit(s.V[d] - s.V[a]); v = s.V[o] - s.V[a]; v = unit(v - e * (v @ e)); inn[a] += v; inn[d] += v
    I = unit(np.array([inn[a] for a in ids])); I = unit(I - s.N[ids] * (I * s.N[ids]).sum(1, keepdims=True)); V1 = s.V[ids] - s.N[ids] * thick - I * .0004; V2 = V1 + I * turn - s.N[ids] * .0012; N1 = unit(-I * .9 - s.N[ids] * .45); N2 = -s.N[ids]; G, U = [], []
    for a, d, t, k in E:
        ua, ud = s.uv[t][k], s.uv[t][(k + 1) % 3]; e = ud - ua; v = np.array([-e[1], e[0]]) / (np.linalg.norm(e) + 1e-9); o = s.uv[t][(k + 2) % 3] - ua; v = v if v @ o > 0 else -v; w = v * .004; x = v * turn
        for tri, u in (((d, a, m1[a]), (ud, ua, ua + w)), ((d, m1[a], m1[d]), (ud, ua + w, ud + w)), ((m1[d], m1[a], m2[a]), (ud + w, ua + w, ua + x)), ((m1[d], m2[a], m2[d]), (ud + w, ua + x, ud + x))): G.append(tri); U.append(u)
    s.nl = len(ids); k2 = lambda a, x, y: np.concatenate([a, x, y]); s.VV, s.NN, s.MM = k2(s.V, V1, V2), k2(s.N, N1, N2), k2(s.M, s.M[ids], s.M[ids]); s.FF, s.UU = np.concatenate([F, np.array(G)]), np.concatenate([s.uv, np.array(U)]); s.II = np.concatenate([s.isl, s.isl[[t for _, _, t, _ in E for _ in range(4)]]]); s.ED = k2(s.edge, s.edge[ids] * 0, s.edge[ids] * 0 + turn); s.KD = k2(s.kind, s.kind[ids], s.kind[ids]); s.LO = k2(s.loose, s.loose[ids], s.loose[ids]); s.IN = k2(np.zeros(n), np.full(len(ids), .45), np.ones(len(ids))); return s
def relief(s, S, place):
    """the folds the light mesh lost, as a tangent-space map the way three.js reads it. place: (scale, corner per panel): texture = metres * scale + corner. Returns slope x, y, crease, mask"""
    k, at = place; tex = lambda uv, isl: uv * k + np.array([at[i] for i in isl])[:, None]; F, HF, n = s.F, s.HF, len(s.F); U = tex(s.uv, s.isl); a, b, c = U[:, 0], U[:, 1], U[:, 2]; ab, bc, ca = (a + b) / 2, (b + c) / 2, (c + a) / 2; HU = np.concatenate([np.stack(q, 1) for q in ((a, ab, ca), (ab, b, bc), (ca, bc, c), (ab, bc, ca))])
    E = np.unique(np.sort(np.concatenate([HF[:, [0, 1]], HF[:, [1, 2]], HF[:, [2, 0]]]), 1), axis=0); deg = np.maximum(np.bincount(E.ravel(), minlength=len(s.HV)), 1); cv = np.zeros(len(s.HV)); H = s.HV
    for it in range(2): A = np.zeros_like(H); np.add.at(A, E[:, 0], H[E[:, 1]]); np.add.at(A, E[:, 1], H[E[:, 0]]); A /= deg[:, None]; cv += ((A - H) * s.HN).sum(1); H = A
    cv = np.clip(cv / .0035, -1, 1); big = raster(S, HU, np.repeat(cv[HF][..., None], 3, 2), s.HN[HF], np.zeros(len(HF), int), 5); e1, e2 = s.V[F[:, 1]] - s.V[F[:, 0]], s.V[F[:, 2]] - s.V[F[:, 0]]; d1, d2 = U[:, 1] - U[:, 0], U[:, 2] - U[:, 0]; det = d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]; det = np.where(np.abs(det) < 1e-12, 1e-12, det); nf = unit(np.cross(e1, e2)); ar = (np.cross(e1, e2) * nf).sum(1)[:, None]; g1, g2 = np.cross(e2, nf) / ar, np.cross(nf, e1) / ar; Tu = unit(g1 * d1[:, :1] + g2 * d2[:, :1]); Tv = unit(g1 * d1[:, 1:] + g2 * d2[:, 1:])
    TU, _, _ = raster(S, U, np.repeat(Tu[:, None], 3, 1), s.N[F], np.zeros(n, int), 5); TV, Nl, I = raster(S, U, np.repeat(Tv[:, None], 3, 1), s.N[F], np.zeros(n, int), 5); Nh = big[1]; pr = lambda T: unit(T - Nl * (T * Nl).sum(2, keepdims=True)); x, y, z = (Nh * pr(TU)).sum(2), (Nh * pr(TV)).sum(2), np.maximum((Nh * Nl).sum(2), .35); return x / z, y / z, big[0][..., 0], I >= 0
