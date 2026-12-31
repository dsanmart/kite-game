"""Builds the people on the beach and the kiters you meet: four CC0 MakeHuman bodies, each with two faces, clothes that fell on them in a cloth simulation, hair in two styles,
   brows and lashes hair by hair, eyes, teeth and a beard; and the hats and sunglasses they all share.
   python people.py <makehuman data dir> <hair and brow packs> <out dir>      FAST=1 skips the cloth simulation, KEEP=<folder> uses finished ones again"""
import sys, os, time, numpy as np, bpy, bmesh
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import mh, anatomy, cloth, style, mane, hats, pack; from folk import *; from wear import *; from tex import *; from PIL import Image
D, PK, OUT = [q + '/' for q in sys.argv[1:4]]; FAST = os.environ.get('FAST'); bpy.ops.wm.read_factory_settings(use_empty=True); B = Base(D); T0 = time.time(); say = lambda *a: print(f'{time.time() - T0:6.0f}s', *a, flush=True)
UP = [(('lowerarm',) + fingers, 'upperarm_'), (('calf', 'foot', 'ball'), 'thigh_'), (('head',), 'neck_01')]; LONG = [(fingers, 'lowerarm_')] + UP[1:]
U = 'universal-'; LR = lambda n, w: {'l-' + n: w, 'r-' + n: w}
# two faces on every body. Both are grown up
WHO = {
    'ana': dict(targets_=[('caucasian-female-young', .80), ('caucasian-female-old', .20)], shape={**LR('cheek-bones-incr', .3), 'nose-width2-decr': .4, 'mouth-lowerlip-volume-incr': .25, 'head-fat-decr': .35, **LR('upperleg-muscle-incr', .35), **LR('lowerarm-muscle-incr', .35), **LR('upperarm-muscle-incr', .2)}, muscle=.30,
                second=([('asian-female-young', .62), ('caucasian-female-old', .38)], {'nose-width2-decr': .2, 'chin-width-incr': .25, 'head-fat-decr': .2, 'mouth-lowerlip-volume-incr': .3}), brow=(3, 300), lash=(1, 250), hair=('tail', 'long'), skin=[('ana', .55), ('=onlytheghosts_middle_aged_eurasian_female', .45)]),
    'mara': dict(targets_=[('african-female-young', .60), ('caucasian-female-young', .22), ('caucasian-female-old', .18)], shape={**LR('cheek-volume-decr', .3), 'mouth-lowerlip-volume-incr': .35, 'nose-point-down': .1, 'head-fat-decr': .15}, muscle=.18,
                 second=([('african-female-young', .30), ('caucasian-female-young', .30), ('caucasian-female-old', .40)], {**LR('cheek-bones-incr', .5), 'nose-hump-incr': .3, 'head-rectangular': .25, 'mouth-scale-horiz-incr': .25}), brow=(9, 300), lash=(4, 250), hair=('curls', 'bun'), skin=[('mara', 1.)]),
    'leo': dict(targets_=[('caucasian-male-young', .5), ('african-male-young', .5), (U + 'male-young-maxmuscle-averageweight', .45)], shape={'measure-neck-circ-incr': .3, 'torso-vshape-incr': .4, 'chin-bones-incr': .3, 'head-rectangular': .2, **LR('upperarm-muscle-incr', .5), **LR('lowerleg-muscle-incr', .5), 'mouth-lowerlip-volume-incr': .4}, muscle=.62,
                second=([('caucasian-male-young', .85), ('caucasian-male-old', .15), (U + 'male-young-maxmuscle-averageweight', .3)], {'chin-prominent-incr': .4, 'chin-width-incr': .2, 'nose-hump-incr': .35, 'forehead-temple-decr': .3, **LR('cheek-bones-incr', .3)}), brow=(6, 330), lash=(3, 210), hair=('crop', 'swept'), skin=[('leo', .62), ('=toigo_light_skin_male_bronze', .38)]),
    'tom': dict(targets_=[('caucasian-male-old', .55), ('caucasian-male-young', .45), (U + 'male-old-averagemuscle-maxweight', .35)], shape={'nose-hump-incr': .5, 'chin-width-incr': .4, 'eyebrows-trans-down': .4, 'forehead-temple-decr': -.25}, muscle=.15,
                second=([('caucasian-male-old', .80), ('african-male-young', .20)], {'head-fat-decr': .7, **LR('cheek-volume-decr', .6), 'nose-scale-vert-incr': .3, 'chin-prominent-incr': .4, 'head-rectangular': -.15, 'forehead-temple-decr': -.35}), brow=(8, 330), lash=(3, 190), hair=('thin', 'swept'), skin=[('tom', .85), ('=toigo_light_skin_male_freckles', .15)]) }
FACE = {'_grin': {'mouthSmileLeft': .62, 'mouthSmileRight': .56, 'cheekSquintLeft': .62, 'cheekSquintRight': .60, 'mouthDimpleLeft': .22, 'mouthDimpleRight': .20, 'mouthStretchLeft': .12, 'mouthStretchRight': .12, 'mouthUpperUpLeft': .14, 'mouthUpperUpRight': .14, 'eyeSquintLeft': .42, 'eyeSquintRight': .40, 'browOuterUpLeft': .08, 'browOuterUpRight': .08},
        '_wow': {'browInnerUp': .45, 'browOuterUpLeft': .42, 'browOuterUpRight': .38, 'eyeWideLeft': .22, 'eyeWideRight': .22}, '_jaw': {'jawOpen': .26, 'mouthFunnel': .16, 'mouthLowerDownLeft': .16, 'mouthLowerDownRight': .16, 'mouthUpperUpLeft': .08, 'mouthUpperUpRight': .08}, '_blink': {'eyeBlinkLeft': 1., 'eyeBlinkRight': 1.}}
FACE = {k: sum(w * B.face(n) for n, w in m.items()) for k, m in FACE.items()}; SMILE, JAW = np.linalg.norm(B.face('mouthSmileLeft'), axis=1), np.linalg.norm(B.face('jawOpen'), axis=1)
def marks(b):
    """where the features of a face are, read from the mesh"""
    V = b.V; u = B.used; P = V[u]; e = np.array(sorted({i for f in B.groups['helper-l-eye'] for i in B.faces[f][0]})); E = V[e]; c = P[np.argmax(SMILE[u] * (P[:, 0] > 0))]; m = (np.abs(P[:, 0]) < .004) & (P[:, 1] < c[1] - .008) & (P[:, 2] < E[:, 2].min()) & (P[:, 2] > c[2] - .06); M, J = P[m], JAW[u][m]; ul, ll = M[(J < .3 * JAW.max()) & (M[:, 1] > M[:, 1].min() + .009) & (np.abs(M[:, 2] - c[2]) < .012)][:, 2], M[(J > .55 * JAW.max()) & (np.abs(M[:, 2] - c[2]) < .012)][:, 2]
    line = (ul.min() + ll.max()) / 2 if len(ul) and len(ll) else c[2]; nose = M[np.argmin(M[:, 1])]; return dict(mouth=line, corner=c, nose=nose, eye=E.mean(0), jaw=P[(np.abs(P[:, 0]) < .004) & (P[:, 1] < c[1] + .02) & (P[:, 2] > c[2] - .075)][:, 2].min())
def lips(at, P): x = np.abs(P[..., 0]) / (at['corner'][0] + .001); h = P[..., 2] - (at['mouth'] + (at['corner'][2] - at['mouth']) * np.minimum(x, 1.2) ** 2); t = np.clip(1 - x ** 2.2, 0, 1) ** .7; return smooth(.0018, -.0016, np.maximum(h - .0085 * t, -h - .0098 * t)) * (x < 1) * (P[..., 1] < at['corner'][1] + .004)
def stubble(at, y0):
    def f(P):
        x, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]; my = at['corner'][1]; t = np.clip((y - my) / (y0 - .008 - my), 0, 1); up = at['mouth'] + .002 + .060 * t ** 1.4; jaw = smooth(-.004, .018, up - z) * smooth(at['jaw'] - .036, at['jaw'] - .008, z) * smooth(y0 + .004, y0 - .016, y); tash = np.exp(-((z - (at['mouth'] + .0135)) / .0052) ** 2) * smooth(at['corner'][0] + .009, at['corner'][0] - .006, x) * (y < my + .010); return np.maximum(jaw, tash) * (1 - lips(at, P))
    return f
def skin_tree(b): return BVHTree.FromPolygons([tuple(map(float, p)) for p in b.V], [tuple(map(int, t)) for t in B.T])
def shade(tree, P, N, reach=.16, n=26):
    rng = np.random.default_rng(3); r = unit(rng.normal(size=(n, 3))); o = np.zeros(len(P))
    for j, (p, m) in enumerate(zip(P, N)): q = r * np.sign(r @ m)[:, None]; s = Vector(p + m * .004); w = q @ m; o[j] = (w * np.array([tree.ray_cast(s, Vector(d), reach)[0] is None for d in q])).sum() / w.sum()
    return np.clip(o, 0, 1)
def bmesh_tree(V, F): return BVHTree.FromPolygons([tuple(map(float, p)) for p in V], [tuple(map(int, f)) for f in F])
def weld(V, F, U, *per):
    """one point for every pair of place and texture place. per: values per point that come along"""
    q = {}; idx = np.zeros(F.size, int); src, uv = [], []
    for k, (a, u) in enumerate(zip(F.ravel(), U.reshape(-1, 2))):
        key = (a, round(u[0], 5), round(u[1], 5)); i = q.get(key)
        if i is None: i = q[key] = len(src); src.append(a); uv.append(u)
        idx[k] = i
    src = np.array(src); return src, idx.reshape(-1, 3), np.array(uv)

# ---------- what makes a shirt a shirt, a hoodie a hoodie. Small pieces are joined to the garment they belong to
def tube(path, r, k=6, flat=1.):
    P = np.array(path, float); T = unit(np.gradient(P, axis=0)); a = unit(np.cross(T, [0, 0, 1.] if abs(T[:, 2]).max() < .9 else [0, 1., 0])); b = np.cross(T, a); th = np.arange(k) / k * 2 * np.pi; r = np.broadcast_to(r, len(P)); V = np.stack([P + (a * np.cos(t) + b * np.sin(t) * flat) * r[:, None] for t in th], 1).reshape(-1, 3); F = []
    for i in range(len(P) - 1):
        for j in range(k): q = (i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j); F += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
    n = len(P) * k
    for e, f in ((0, 1), (len(P) - 1, -1)): F += [(e * k, e * k + j, e * k + j + 1)[::-f] for j in range(1, k - 1)]
    return V, np.array(F)
def blob(name, f, box, h, faces, smooth_=2):
    """a closed shape from a distance function"""
    lo, hi = np.array(box[0], float), np.array(box[1], float); n = np.ceil((hi - lo) / h).astype(int) + 1; g = np.stack(np.meshgrid(*[lo[i] + np.arange(n[i]) * h for i in range(3)], indexing='ij'), 3).reshape(-1, 3); v, fs, _, _ = marching_cubes(np.clip(f(g), -.05, .05).reshape(n), 0, spacing=(h, h, h)); ob = new(name, v + lo, fs[:, ::-1]); sel(ob)
    for kind, kw in (('SMOOTH', dict(iterations=smooth_, factor=.5)), ('DECIMATE', dict(ratio=min(1, faces / len(fs))))): m = ob.modifiers.new('m', kind); [setattr(m, a, q) for a, q in kw.items()]; bpy.ops.object.modifier_apply(modifier='m')
    V, F = mesh_of(ob); bpy.data.objects.remove(ob); c = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); vol = (V[F[:, 0]] * c).sum() / 6; return V, (F if vol > 0 else F[:, ::-1])
def seg(P, a, b): a, b = np.array(a, float), np.array(b, float); t = np.clip(((P - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1); return np.linalg.norm(P - a - t[:, None] * (b - a), axis=1), t
def add(s, b, V, F, zone=CORD, W=None, edge=1., loose=.2, uv=None, forbid=UP):
    """joins a small piece to a finished garment"""
    n = len(s.VV); N = normals(V, F); d, i = cKDTree(s.V).query(V); loose = s.loose[i] if zone == CORD else loose; M = s.M[i] if W is None else W; s.VV, s.NN, s.MM = np.concatenate([s.VV, V]), np.concatenate([s.NN, N]), np.concatenate([s.MM, M]); s.FF = np.concatenate([s.FF, F + n]); u = np.zeros((len(F), 3, 2)) + [[0, 0], [.001, 0], [0, .001]] if uv is None else uv[F]; s.UU = np.concatenate([s.UU, u]); s.II = np.concatenate([s.II, np.full(len(F), -1)]); s.ED = np.concatenate([s.ED, np.full(len(V), edge)]); s.KD = np.concatenate([s.KD, np.full(len(V), zone)]); s.LO = np.concatenate([s.LO, np.full(len(V), loose)]); s.IN = np.concatenate([s.IN, np.zeros(len(V))])
def on(b, s, x, z, back=False):
    """the point of the garment at x, z on the front, and the way out"""
    m = (s.N[:, 1] * (1 if back else -1) > .1); q = np.nonzero(m)[0]; i = q[np.argsort(np.hypot(s.V[q][:, 0] - x, s.V[q][:, 2] - z))[:4]]; w = 1 / (np.hypot(s.V[i][:, 0] - x, s.V[i][:, 2] - z) + 1e-3); w /= w.sum(); p = (s.V[i] * w[:, None]).sum(0); p[0], p[2] = x, z; return p, unit((s.N[i] * w[:, None]).sum(0))
def cord(b, s, z, l=.085, spread=.010):
    for g, k in ((1, 1.), (-1, .86)):
        P = []
        for t in np.linspace(0, 1, 7): x = g * (.004 + spread * np.sin(t * 2.2)); p, n = on(b, s, x, z - l * k * t); P.append(p + n * (.0035 + .002 * np.sin(t * 6)))
        add(s, b, *tube(P, np.r_[np.full(6, .0019), .0026], 5))
    p, n = on(b, s, 0, z); L = [p + n * .004 + np.array([np.sin(a) * .017, 0, np.sin(2 * a) * .0065 - .002]) for a in np.linspace(0, 2 * np.pi, 13)]; add(s, b, *tube(L, .0018, 4)); V, F = blob('k', lambda P: np.linalg.norm((P - p - n * .004) * [1, 1, 1.3], axis=1) - .0052, (p - .012, p + .012), .002, 60); add(s, b, V, F)
def buttons(b, s, z0, z1, n):
    for z in np.linspace(z0, z1, n): p, m = on(b, s, .0, z); a = unit(np.cross(m, [0, 0, 1.])); c = np.cross(m, a); t = np.arange(8) / 8 * 2 * np.pi; r = lambda q, h: p + m * h + np.cos(t)[:, None] * a * q + np.sin(t)[:, None] * c * q; V = np.concatenate([r(.0055, .000), r(.0055, .0026), r(.0040, .0030), [p + m * .0022]]); F = [(i + 8 * k, (i + 1) % 8 + 8 * k, (i + 1) % 8 + 8 * k + 8) for k in (0, 1) for i in range(8)] + [(i + 8 * k, (i + 1) % 8 + 8 * k + 8, i + 8 * k + 8) for k in (0, 1) for i in range(8)] + [(16 + i, 16 + (i + 1) % 8, 24) for i in range(8)]; F = np.array(F); add(s, b, V, F if ((np.cross(V[F[0][1]] - V[F[0][0]], V[F[0][2]] - V[F[0][0]])) @ (V[0] - p)) > 0 else F[:, ::-1])
def collar(b, s, stand=.026, fall_=.052):
    """a shirt collar: up from the neckline and folded over"""
    F = s.F; cnt = {}
    for f in F:
        for k in range(3): a, d = f[k], f[(k + 1) % 3]; cnt.setdefault((min(a, d), max(a, d)), []).append((a, d))
    E = {q[0][0]: q[0][1] for q in cnt.values() if len(q) == 1 and s.kind[q[0][0]] == NECK and s.kind[q[0][1]] == NECK}; a0 = min(E, key=lambda a: (s.V[a][2] if s.V[a][1] < b.mid else 9)); L = [a0]
    while E.get(L[-1]) not in (None, a0) and len(L) < 400: L.append(E[L[-1]])
    P = s.V[L]; t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; n = 34; q = np.linspace(.004, t[-1] + np.linalg.norm(P[0] - P[-1]) - .004, n); C = np.stack([np.interp(q, np.r_[t, t[-1] + np.linalg.norm(P[0] - P[-1])], np.r_[P[:, i], P[0, i]]) for i in range(3)], 1); C = np.stack([gaussian_filter1d(C[:, i], 1.2, mode='nearest') for i in range(3)], 1); nk = np.array(b.J['neck_01'][0]); out = C - nk; out[:, 2] = 0; out = unit(out); e = np.minimum(np.linspace(0, 1, n), 1 - np.linspace(0, 1, n)); back = smooth(.02, .30, e); st = stand * (.25 + .75 * back); fa = fall_ * (1.15 - .15 * back)
    up = np.array([0, 0, 1.]); R0 = C + out * .001 - up * .003; R1 = C + out * (.002 + .004 * back)[:, None] + up * st[:, None]; R2 = R1 + out * .006 + up * .001; Q = []
    for k in np.linspace(.25, 1, 4): x = C + out * (.010 + fa * k * (.62 + .38 * (1 - back)))[:, None] + up * (st * (1 - k) - .004)[:, None]; Q.append(x)
    Q = np.array(Q); Q[:, 0] += [0, -.0, 0]; H = b.cloud
    for k in range(4): d, i = cKDTree(s.V).query(Q[k]); h = ((Q[k] - s.V[i]) * s.N[i]).sum(1); Q[k] += s.N[i] * np.clip(.0055 - h, -.02 * (k == 3), .06)[:, None]
    G = np.stack([R0, R1, R2, *Q]); m = len(G); V = np.concatenate([G.reshape(-1, 3)]); I = np.arange(m * n).reshape(m, n); F = []
    for i in range(m - 1):
        for j in range(n - 1): F += [(I[i, j], I[i, j + 1], I[i + 1, j + 1]), (I[i, j], I[i + 1, j + 1], I[i + 1, j])]
    F = np.array(F); N = normals(V, F); s_ = np.sign((N[I[3]] * (out + up * .8)).sum()); F = F if s_ > 0 else F[:, ::-1]; N = normals(V, F); k = len(V); V2 = V - N * .0022; rim = [I[-1, j] for j in range(n)]; W = [(rim[j], rim[j + 1], rim[j + 1] + k) for j in range(n - 1)] + [(rim[j], rim[j + 1] + k, rim[j] + k) for j in range(n - 1)]; sd = [(I[i, j], I[i + 1, j], I[i + 1, j] + k) for j in (0, n - 1) for i in range(m - 1)] + [(I[i, j], I[i + 1, j] + k, I[i, j] + k) for j in (0, n - 1) for i in range(m - 1)]; V = np.concatenate([V, V2]); F = np.concatenate([F, F[:, ::-1] + k, np.array(W), np.array(sd)]); add(s, b, V, F, zone=0, uv=np.tile(np.stack([np.tile(np.linspace(0, .45, n), m), np.repeat(np.linspace(0, .09, m), n)], 1), (2, 1)))
def hood(b, s):
    """lies on the back between the shoulder blades, open to the front"""
    c = np.array(b.J['neck_01'][0]); h = b.shoulder; rng = np.random.default_rng(4)
    def f(P):
        q = P - np.array([0, c[1] + .034, h + .058]); a = np.arctan2(q[:, 0], q[:, 1]); r = np.hypot(q[:, 0], q[:, 1] * .94); bk = smooth(2.7, .4, np.abs(a)); R = .084 + .020 * bk; t = (.017 + .026 * bk) * smooth(2.80, 2.15, np.abs(a)) - .006 * smooth(2.45, 2.80, np.abs(a)); z = q[:, 2] + .022 * bk; w = .0045 * np.sin(a * 6 + q[:, 2] * 55) * bk + .0025 * np.sin(a * 13 + 1. + q[:, 2] * 90); d = np.hypot(r - R, z / 1.25) - t + w                       # a thick roll round the neck
        k = np.hypot(q[:, 0] * .86, (q[:, 2] + .070) * 1.0) - .078; d2 = np.maximum(np.abs(q[:, 1] - (.112 + .20 * (q[:, 2] + .03))) - .020 + .004 * np.sin(q[:, 0] * 75 + q[:, 2] * 40), k); return np.maximum(smin(d, d2, .016), np.abs(a) - 2.80)                    # and the bag of it hanging down the back
    V, F = blob('hood', f, ((-.18, c[1] - .15, h - .13), (.18, c[1] + .26, h + .15)), .0075, 1700, 4); W = b.follow(V, F, UP); W[:] = 0; k = smooth(h - .02, h + .10, V[:, 2])[:, None]; W[:, B.bi['spine_03']] = (1 - .35 * k)[:, 0]; W[:, B.bi['neck_01']] = (.35 * k)[:, 0]; d, i = b.skin_tree().query(V); no = b.N[B.used][i]; hh = ((V - b.V[B.used][i]) * no).sum(1); V = V + no * np.clip(.004 - hh, 0, .03)[:, None] * (d < .04)[:, None]; add(s, b, V, F, zone=0, W=W, uv=np.stack([V[:, 0] * 1.2, V[:, 2] + V[:, 1]], 1))
    for g in (1, -1): P = [on(b, s, g * (.040 + .004 * t), h + .015 - .17 * t)[0] + on(b, s, g * .04, h + .015 - .17 * t)[1] * .004 for t in np.linspace(0, 1, 8)]; add(s, b, *tube(P, np.r_[np.full(7, .0021), .0030], 5))
def knot(b, s, x, z, y=None, r=.018, tails=.15, zone=0):
    p, n = on(b, s, x, z); q = p + n * r * .7; a = unit(np.array([1., 0, -.25]) - n * n[0]); d = np.array([0, 0, -1.]); f = lambda P: smin(smin(np.linalg.norm((P - q) * [1, .9, 1.15], axis=1) - r, seg(P, q, q + a * r * 1.7 + n * .004)[0] - r * .62, .006), seg(P, q, q - a * r * 1.7 + n * .004)[0] - r * .62, .006); V, F = blob('knot', f, (q - 3.2 * r, q + 3.2 * r), .0045, 420); add(s, b, V, F, zone=zone, uv=V[:, [0, 2]] * 1.)
    for g in (1, -1):
        P = [q + a * g * (.010 + .020 * t) + d * tails * (.8 + .2 * g) * t + n * (.004 + .010 * np.sin(t * 2.5)) for t in np.linspace(0, 1, 8)]; w = .008 + .020 * np.linspace(0, 1, 8) ** .8; V, F = [], []
        for i, c in enumerate(P): e = unit(a + .5 * n * np.sin(i * .9 + g)); V += [c - e * w[i], c + n * .006 * np.sin(i), c + e * w[i]]
        for i in range(7):
            for j in (0, 1): k = i * 3 + j; F += [(k, k + 1, k + 4), (k, k + 4, k + 3)]
        V, F = np.array(V), np.array(F); F = F if (normals(V, F) @ n).sum() > 0 else F[:, ::-1]; add(s, b, V, F, zone=zone, loose=.9, uv=V[:, [0, 2]])
def half_suit(b):
    """a wetsuit peeled down to the hips with the sleeves tied in front"""
    w = b.hip + .070; La = b.tow('calf_l', np.zeros((1, 3)))[1]; c = Cut(lambda P: b.cloud.dist(P)[0] - .0046, [(WAIST, lambda P: w - P[:, 2]), (HEM, lambda P: np.where(P[:, 2] < b.hip - .3, La - .045 - side(b, 'calf_', P)[1], 1))], ((-.36, -.30, b.sole), (.36, .28, w + .03)), lambda P, N: np.where(P[:, 0] > 0, 0, 1), near=.06, L=.036); g = legs(b, .5); c.flat, c.split, c.tubes = g.flat, g.split, g.tubes; s = lip(build('peel', b, c, None, sim=False, forbid=[(('head',), 'neck_01'), (('foot', 'ball'), 'calf_')])); an = np.linspace(-np.pi, np.pi, 40, endpoint=False); ring = []
    for a in an: d = np.array([np.sin(a), -np.cos(a)]); m = np.abs(b.trunk[:, 2] - (w - .012)) < .02; q = b.trunk[m]; r = ((q[:, :2] - [0, b.mid]) @ d).max(); ring.append([d[0] * r, b.mid + d[1] * r, w - .010 + .010 * np.cos(a) + .004 * np.sin(3 * a)])
    ring = np.array(ring); t = cKDTree(np.concatenate([ring * (1 - k) + np.roll(ring, -1, 0) * k for k in (0, .25, .5, .75)])); wob = lambda P: .0035 * np.sin(np.arctan2(P[:, 0], -P[:, 1]) * 13 + P[:, 2] * 40) + .003 * np.sin(np.arctan2(P[:, 0], -P[:, 1]) * 5)
    V, F = blob('roll', lambda P: np.minimum(np.hypot(t.query(P)[0], 0) - .0155 + wob(P), t.query(P + [0, 0, .021])[0] - .0125 + wob(P * 1.1)), ((-.30, -.30, w - .08), (.30, .26, w + .05)), .0062, 1900); add(s, b, V, F, zone=0, uv=np.stack([np.arctan2(V[:, 0], -V[:, 1]) * .17, V[:, 2]], 1), forbid=())
    for g in (1, -1):                                                         # the sleeves: from the back round the hips
        P = []
        for k in np.linspace(0, 1, 13): a = g * (2.5 * (1 - k) + .10 * k); d = np.array([np.sin(a), -np.cos(a)]); m = np.abs(b.trunk[:, 2] - (w - .045)) < .02; r = ((b.trunk[m][:, :2] - [0, b.mid]) @ d).max(); P.append([d[0] * (r + .016), b.mid + d[1] * (r + .016), w - .022 - .034 * np.sin(k * 2.2) + .006 * g])
        V, F = tube(P, .021 - .006 * np.linspace(0, 1, 13), 8, .50); add(s, b, V, F, zone=0, uv=np.stack([np.arctan2(V[:, 0], -V[:, 1]) * .17, V[:, 2]], 1))
    knot(b, s, .006, w - .050, r=.021, tails=.16); return s

def wardrobe(n, b):
    """name -> finished garment. The first is what the others fall on"""
    T = b.pose(.66); run = dict(sim=not FAST); held = lambda P: smooth(b.shoulder - .055, b.shoulder - .015, P[:, 2]); wear = dict(soft=True, pin=held, **run); w = {}; waist = lambda P: smooth(b.waist - .05, b.waist - .02, P[:, 2]); z = lambda k: b.hip + k; fem = n in ('ana', 'mara')
    if n == 'tom':
        w['shorts'] = lip(build('shorts', b, legs(b, .80, b.waist + .005, wide=.016), T, forbid=UP, pin=waist, frames=34, stiff=2.2, **run)); cord(b, w['shorts'], b.waist - .012); U_ = [w['shorts']]
        w['tee'] = lip(build('tee', b, torso(b, z(-.035)), T, U_, UP, **wear)); c = torso(b, z(-.050), ease=.028, top=.007, sleeve=.80, wide=.020, neck=neckline(b, .004, .085, -.004, 1.2)); w['shirt'] = lip(build('shirt', b, c, T, U_, UP, grow=.006, stiff=1.1, **wear)); collar(b, w['shirt']); buttons(b, w['shirt'], b.shoulder - .115, z(.0), 5)
        w['hoodie'] = lip(build('hoodie', b, torso(b, z(-.02), ease=.030, top=.012, wide=.022, long=.97, snug=.75, neck=neckline(b, .006), L=.034), b.pose(.50), U_, LONG, grow=.022, stiff=5, **wear)); hood(b, w['hoodie'])
    if n == 'leo':
        w['shorts'] = lip(build('shorts', b, legs(b, .74, b.waist - .012, wide=.018), T, forbid=UP, pin=waist, frames=34, stiff=2.0, **run)); cord(b, w['shorts'], b.waist - .030); U_ = [w['shorts']]
        w['tee'] = lip(build('tee', b, torso(b, z(-.035), ease=.022, sleeve=.66, wide=.016), T, U_, UP, grow=.010, **wear)); w['tank'] = lip(strap(b, build('tank', b, torso(b, z(-.030), ease=.020, sleeve=0, straps=.130, neck=neckline(b, .002, .060, .030)), b.pose(.42), U_, UP, grow=.008, **wear))); w['peel'] = half_suit(b); w['rash'] = lip(build('rash', b, torso(b, z(-.015), ease=.0035, top=.0035, sleeve=.60, wide=-.003, tight=True, neck=neckline(b, -.010, 0, -.02), L=.032), T, U_, UP, soft=True, sim=False))
    if n == 'ana':
        w['shorts'] = lip(build('shorts', b, legs(b, .40, b.waist - .015, ease=.010, wide=.010, L=.027), T, forbid=UP, pin=waist, frames=30, stiff=1.6, **run)); cord(b, w['shorts'], b.waist - .030, .065); U_ = [w['shorts']]
        w['rash'] = lip(build('rash', b, torso(b, z(-.015), ease=.0035, top=.0035, sleeve=.55, wide=-.004, tight=True, neck=neckline(b, -.012, 0, -.02), L=.029), T, U_, UP, soft=True, sim=False)); w['tee'] = lip(build('tee', b, torso(b, z(-.010), ease=.020, sleeve=.58, wide=.003, neck=neckline(b, .010, .02)), T, U_, UP, grow=.008, **wear))
        w['dress'] = lip(strap(b, build('dress', b, dress(b, z(-.27)), b.pose(.42), None, UP, grow=.006, stiff=.6, frames=50, smooth_w=60, **wear)))
    if n == 'mara':
        w['shorts'] = lip(build('shorts', b, legs(b, .52, b.waist - .012, ease=.012, wide=.014, L=.028), T, forbid=UP, pin=waist, frames=32, stiff=1.8, **run)); cord(b, w['shorts'], b.waist - .028, .075); U_ = [w['shorts']]
        w['tee'] = lip(build('tee', b, torso(b, z(-.045), ease=.030, top=.008, sleeve=.80, wide=.009, neck=neckline(b, .010, .015)), T, U_, UP, grow=.010, **wear)); w['tank'] = lip(strap(b, build('tank', b, torso(b, z(-.005), ease=.012, sleeve=0, straps=.108, neck=neckline(b, -.008, .045, .02), L=.029), b.pose(.42), U_, UP, grow=.004, **wear)))
        w['wrap'] = lip(build('wrap', b, skirt(b, z(.075), z(-.40), dip=.13, flare=.035), T, None, UP, pin=lambda P: smooth(z(.03), z(.055), P[:, 2]), grow=.006, stiff=.7, smooth_w=60, **run)); knot(b, w['wrap'], .075, z(.052), r=.016, tails=.14)
    return w
def dress(b, low):
    """sleeveless, straight from the bust to above the knee, wider below"""
    u = B.used; pts = b.VS[u][(b.wfore[u] < .02) & (b.warm[u] < .3) & (b.wh[u] < .3)]; c = torso(b, low, ease=.014, sleeve=0, straps=.106, neck=neckline(b, -.008, .050, .03), pts=pts, flare=.0, L=.032); H = Hang(pts, b.waist + .05, low - .05, lambda z: np.stack([z * 0, z * 0 + b.mid], 1), .055); f = c.field; c.field = lambda P: np.where(P[:, 2] < b.waist + .06, smin(np.where(P[:, 2] < b.hip - .02, .3, f(P)), H(P) - .012, .012), smin(f(P), H(P) - .012, .012)); c.near = .30; c.box = ((-.46, -.36, low - .03), (.46, .34, b.shoulder + .16)); return c

def kiter(b, w, HB):
    """vest, harness and helmet, over the tight things they wear on the water"""
    V, N, J = b.V, b.N, b.J; keep = [f for f in B.bf if max(b.warm[f]) < .75 and max(b.wfore[f]) < .02 and max(b.wh[f]) < .6 and min(V[f][:, 2]) > -.12]; BODY = cloth.Body(V, keep, N); hz, pz = J['head'][0][2], J['pelvis'][0][2]; s_ = (J['neck_01'][0][2] - pz) / .557; sx = J['upperarm_l'][0][0] / .2; to = lambda P: np.stack([P[:, 0] / sx, P[:, 1] / s_, .129 + (P[:, 2] - pz) / s_], 1); bk = lambda y: smooth(-.03, .06, y); out = []; hc = b.skull['mid']
    def nk(P): q = P - np.array([0, -.022, .690]); f = np.array([0, -.954, -.30]); return (np.hypot(q[:, 0] / .080, (q @ f - .014) / .098) - 1) * .085
    def vest(W): P = to(W); a, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; arm = .322 - .024 * np.exp(-((z - .565) / .075) ** 2) * smooth(.035, .085, np.abs(y + .022)) - (a * .96 + z * .28); k = -smin(-nk(P), z - (.525 + .098 * smooth(-.045, .045, y)), .010); return smin(smin(smin(z - .262 - .034 * bk(y), arm, .006), k, .006), .705 - z, .006)
    def harn(W): P = to(W); q = bk(P[:, 1]); return smin(P[:, 2] - (.148 - .026 * q), (.256 + .050 * q) - P[:, 2], .008)
    def panels(P): T_ = to(P); return np.minimum(np.abs(np.abs(T_[:, 0]) - .118), np.minimum.reduce([np.abs(T_[:, 2] - q) for q in (.33, .39, .45)]))
    box = ((-.27, -.24, pz - .06), (.27, .20, J['neck_01'][0][2] + .06)); g1 = lambda P: .0085 + 0 * P[:, 0]; vs = cloth.garment('vest', BODY, box, .0085, lambda P: .0075 + .0065 * smooth(.001, .008, panels(P)) * smooth(.002, .020, vest(P)), vest, h=.0050, r=.005, faces=3200); hs = cloth.garment('harn', BODY, box, .0115, .017, harn, h=.0055, r=.006, faces=1500); hd = cloth.garment('lid', HB, ((-.14, -.24, hz - .02), (.14, .16, b.top + .06)), .012, .014, lambda P: P[:, 2] - (hc[2] - .010 + .045 * smooth(-.02, .06, -(P[:, 1] - hc[1]))), h=.006, r=.004, faces=1300); V_, F_, N_, C_, Z_, M_ = [], [], [], [], [], []; n = 0
    for o, col, zone in ((vs, 1., 1), (hs, .035, 0), (hd, 1., 1)):
        P, F = mesh_of(o); Q = normals(P, F); c = np.full(len(P), col)
        if o is vs: c *= (1 - .75 * (np.abs(vest(P)) < .010)) * (.72 + .28 * smooth(.0, .006, panels(P)))
        if o is hd: c *= 1 - .8 * (np.abs(np.abs(P[:, 0]) - .022) < .005)
        if o is hd: M = np.zeros((len(P), len(B.bones))); M[:, B.bi['head']] = 1; out.append(('lid', P, F, Q, M, c, np.full(len(P), 1.)))
        else: M = b.follow(P, F, [(('upperarm', 'lowerarm') + fingers, 'spine_03'), (('thigh',), 'pelvis')], 3); V_.append(P); F_.append(F + n); N_.append(Q); C_.append(c); Z_.append(np.full(len(P), zone)); M_.append(M); n += len(P)
        bpy.data.objects.remove(o)
    sp, sn = None, None; f = BODY.P[(np.abs(BODY.P[:, 0]) < .02) & (BODY.P[:, 1] < 0) & (np.abs(to(BODY.P)[:, 2] - .20) < .012)].mean(0) + [0, -.034, 0]                                          # the hook on its plate
    for a, r in (([f + [x, .004 + 1.2 * x * x, 0] for x in np.linspace(-.075, .075, 7)], .011), ([f + q for q in np.array([[0, .004, 0], [0, -.012, .000], [0, -.024, .010], [0, -.022, .026]])], .006)): P, F = tube(a, r, 7, .5 if r > .01 else 1); V_.append(P); F_.append(F + n); N_.append(normals(P, F)); C_.append(np.full(len(P), .42)); Z_.append(np.full(len(P), 0)); M = np.zeros((len(P), len(B.bones))); M[:, B.bi['pelvis']] = 1; M_.append(M); n += len(P)
    k = len(V_[0]); F_[1:] = [f - k for f in F_[1:]]; return [('kit', V_[0], F_[0], N_[0], M_[0], C_[0], Z_[0]), ('harn', *[np.concatenate(q[1:]) for q in (V_, F_, N_, M_, C_, Z_)])] + out

def bodies():
    """the four bodies and one mesh for all of them, thinner where nobody looks closely: which three points of the full body each of its points lies between, and how"""
    L = {n: Body(B, o['targets_'], o['shape'], o['muscle']) for n, o in WHO.items()}; V = np.mean([b.V for b in L.values()], 0); u = B.used; b0 = L['mara']; ob = new('body', V[u], [[B.remap[i] for i in f] for f in B.bf]); ob.data.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array([B.vt[i] for t in B.bt for i in t], np.float32).ravel()); g = ob.vertex_groups.new(name='thin')
    y1 = np.mean([b.J['spine_03'][0] for b in L.values()], 0)[2] + .035; y2 = b0.J['upperarm_l'][0]; joints = [(np.mean([b.J[q][0] for b in L.values()], 0), r) for q, r in (('calf_l', .085), ('foot_l', .055))]; back = lambda q: float(abs(q[0]) < .15 and abs(q[2] - y1) < .12 and q[1] > .0 or .06 < abs(q[0]) < y2[0] + .05 and y2[2] - .07 < q[2] < y2[2] + .14)      # greet.js measures the bare back on these points, to lay a hand on it; straps lie on the shoulders, and knees are round when somebody sits
    for k, i in enumerate(u): g.add([k], float(np.clip(1 - 1.4 * b0.wh[i], 0, 1) * (1 - .45 * b0.wfore[i]) * (1 - back(V[i])) * (1 - .8 * float(min(np.linalg.norm(V[i] - q * [np.sign(V[i][0]), 1, 1]) / r for q, r in joints) < 1))), 'REPLACE')
    sel(ob); md = ob.modifiers.new('d', 'DECIMATE'); md.ratio, md.vertex_group, md.vertex_group_factor = .588, 'thin', 1.; bpy.ops.object.modifier_apply(modifier='d'); bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bm.to_mesh(ob.data); bm.free(); P, F = mesh_of(ob); uv = np.zeros(F.size * 2, np.float32); ob.data.uv_layers[0].data.foreach_get('uv', uv); src, F2, UV = weld(P, F, uv.reshape(-1, 3, 2)); bpy.data.objects.remove(ob)
    t = BVHTree.FromPolygons([tuple(map(float, p)) for p in V], [tuple(map(int, q)) for q in B.T]); I, W = np.zeros((len(P), 3), int), np.zeros((len(P), 3))
    for j, p in enumerate(P): co, _, k, _ = t.find_nearest(Vector(p)); f = B.T[k]; A, Q = V[f], np.array(co); e1, e2, d = A[1] - A[0], A[2] - A[0], Q - A[0]; m = np.array([[e1 @ e1, e1 @ e2], [e1 @ e2, e2 @ e2]]); x = np.linalg.solve(m + np.eye(2) * 1e-14, [d @ e1, d @ e2]); w = np.clip([1 - x.sum(), *x], 0, 1); I[j], W[j] = f, w / w.sum()
    get = lambda X: (X[I] * W.reshape(*W.shape, *[1] * (X.ndim - 1))).sum(1); say('one body for all:', len(P), 'points,', len(F), 'triangles'); return L, get, F, src, F2, UV
def person(n, o, b, get, FB):
    """everything about one person that is not in the shared body, in plain numbers"""
    b2 = Body(B, *o['second'], 0); at = b.at = marks(b); b.name = n; b.eye = at['eye']; J = b.J; y0 = J['head'][0][1]; r = dict(name=n); say(n, 'height', round(b.top - b.sole, 2), {k: np.round(q, 3).tolist() for k, q in at.items()})
    # the second face: the shape of another head, on the same neck
    hk = smooth(.45, 1., b.wh) * smooth(J['head'][0][2] - .035, J['head'][0][2] + .01, b.V[:, 2]); hk[[i for g in B.groups if g.startswith('helper') and ('eye' in g or 'teeth' in g or 'tongue' in g) for f in B.groups[g] for i in B.faces[f][0]]] = 1; DB = (b2.V - np.array(b2.J['head'][0]) + np.array(J['head'][0]) - b.V) * hk[:, None]; V2 = b.V + DB; b_ = b2; b_.V = V2; at2 = marks(b_)
    u = B.used; hd = b.V[u][b.wh[u] > .8]; sl = hd[np.abs(hd[:, 2] - b.eye[2] - .052) < .006]; sl2 = (V2[u][b.wh[u] > .8])[np.abs(hd[:, 2] - b.eye[2] - .052) < .006]; skull = lambda q, e: dict(mid=np.array([0, (q[:, 1].min() + q[:, 1].max()) / 2, e[2] + .052]), r=(float(np.abs(q[:, 0]).max()), float(np.ptp(q[:, 1]) / 2))); b.skull = skull(sl, at['eye']); s2 = skull(sl2, at2['eye']); HB = cloth.Body(b.V, [f for f in B.bf if min(b.wh[f]) > .55 and min(b.V[f][:, 2]) > J['head'][0][2] - .03], b.N)
    def glasses(V, at): q = V[u][b.wh[u] > .8]; e = at['eye'][2]; f = q[(np.abs(q[:, 0]) < .066) & (np.abs(q[:, 2] - e) < .022)]; gy = (f[:, 1] - 5.2 * f[:, 0] ** 2 + np.where((np.abs(f[:, 0]) < .012) & (f[:, 2] < e + .004), .02, 0)).min() - .0035; hw = max(.070, np.percentile(np.abs(q[(np.abs(q[:, 2] - e - .008) < .012) & (np.abs(q[:, 1] - y0 - .010) < .02)][:, 0]), 60) + .002); return [float(gy), float(e - .0015), float(hw)]
    dV = get(b.V); b.drawn = (dV, FB, get(B.WM), normals(dV, FB)); G = wardrobe(n, b); say('clothes done'); r['lash'] = mane.strands(b, PK + f'eyelashes01/eyelashes/mindfront_eyelashes_{o["lash"][0]:02d}', o['lash'][1]); r['brow'] = mane.strands(b, PK + f'eyebrows01/eyebrows/mindfront_eyebrows_{o["brow"][0]:02d}', 900 if n in ('leo', 'tom') else 560, 2); r['arch'] = arch(r['brow']); male = n in ('leo', 'tom'); st = stubble(at, y0)
    r['beard'] = [1500 if n == 'tom' else 1200, .013 if n == 'tom' else .0065, float(at['mouth']) + .02, float(at['jaw']), float(at['eye'][2]) - .008] if male else None; r['tash'] = round(float(at['corner'][0]) + .006, 4); r['eyes'] = eyeballs(b, at); r['eyesB'] = DB
    r['hair'], r['shell'] = [], []
    for h in o['hair']:
        back = .009 if h == 'thin' else .004 if male else 0; ln = mane.Line(b.eye[2], b.top, y0, back, 0 if male else 1.); M = mane.hair(b, HB, ln, h, 3); k = next((i for i, (q, *_) in enumerate(r['shell']) if q == back), None)
        if k is None: sh = cloth.garment('shell', HB, ((-.11, -.20, b.eye[2] - .10), (.11, .14, b.top + .03)), -.004, lambda P: .0050 + .0014 * smooth(.010, .035, ln(P)), lambda P: ln(P) - (.017 if male else .010), h=.0052, r=.003, faces=1300); k = len(r['shell']); r['shell'].append((back, *mesh_of(sh))); bpy.data.objects.remove(sh)
        r['hair'].append(dict(style=h, shell=k, groups=M.groups, tie=[0, y0 + .12, b.eye[2] + .06] if h in ('tail', 'bun') else None, centre=[0, y0 + .01, b.eye[2] + (b.top - b.eye[2]) * .35], crown=[0, y0 - .01, b.top], drop=[b.eye[2] - .06, b.eye[2] - .17] if h == 'long' else None))
    r['kit'] = [(nm, V, F, None if nm == 'lid' else M, np.stack([c * (.4 + .6 * shade(bmesh_tree(V, F), V, N, .06, 16)), z], 1)) for nm, V, F, N, M, c, z in kiter(b, G, HB)] if n == 'leo' else []
    # the skin: what lies under each garment is not drawn while it is worn, and it is darker along every edge
    V = get(b.V); N = normals(V, FB); Mw = get(B.WM); wh = get(b.wh); cov = []
    for k, s in G.items():
        t = bmesh_tree(s.V, s.F); c = np.zeros(len(V)); far = .30 if k in ('dress', 'wrap') else .10; bt = cKDTree(s.V[s.bd]); q_, bi_ = bt.query(V); nb = s.N[s.bd][bi_]
        for j in range(len(V)):
            if wh[j] > .5: continue
            h, _, fi, dd = t.ray_cast(Vector(V[j] + N[j] * -.002), Vector(N[j]), far)
            if h is not None: e = s.edge[s.F[fi]].mean(); c[j] = 1. if e > .028 else .25 + .5 * smooth(0, .032, e)
            elif q_[j] < .05: c[j] = .42 * np.exp(-q_[j] / .014) * smooth(-.2, .5, nb[j] @ unit(s.V[s.bd][bi_[j]] - V[j]) + .4)
        if k in ('dress', 'wrap'): lo = s.V[:, 2].min() + .10; m = (V[:, 2] > lo + (.13 if k == 'wrap' else 0)) & (V[:, 2] < s.V[:, 2].max() - .035) & (Mw[:, [i for q, i in B.bi.items() if q.startswith(('upperarm', 'lowerarm') + fingers)]].sum(1) < .3) & ((V[:, 2] < b.waist + .02) | (k == 'wrap')); c[m] = 1.
        if k == 'peel': c[(Mw[:, [i for q, i in B.bi.items() if q.startswith(('thigh', 'calf'))]].sum(1) > .6) & (V[:, 2] > b.sole + .16) & (V[:, 2] < b.hip - .02)] = 1.
        cov.append(c)
    # what of the shorts lies under a shirt is not drawn either
    if 'shorts' in G:
        s = G['shorts']; cs = []; tops = [k for k in G if k in ('tee', 'shirt', 'hoodie', 'tank', 'rash')]
        for k in tops:
            t = G[k]; tr = bmesh_tree(t.V, t.F); c = np.zeros(len(s.VV))
            for j in range(len(s.VV)):
                v = s.VV[j]; d = np.array([v[0], v[1] - b.mid, 0]); h, _, fi, _ = tr.ray_cast(Vector(v - unit(d) * .010), Vector(unit(d)), .10)
                if h is not None and s.VV[j][2] > b.hip: c[j] = 1. * (t.edge[t.F[fi]].mean() > (.019 if s.KD[j] != CORD else .004))
            cs.append(c)
        s.cov, s.tops = np.stack(cs, 1), tops
    ln = mane.Line(b.eye[2], b.top, y0, .004 if male else 0, 0 if male else 1.); r.update(V=b.V, cov=np.stack(cov, 1), covers=list(G), scalp=smooth(-.005, .016 if male else .010, ln(V)) * (Mw[:, B.bi['head']] > .5), stub=st(V) * (Mw[:, B.bi['head']] > .2) if male else None, male=male)
    # clothes: all panels of all garments on one picture
    bx, ix = [], []
    for k, s in G.items():
        for i in np.unique(s.isl): q = s.uv[s.isl == i].reshape(-1, 2); bx.append(np.ptp(q, axis=0)); ix.append((k, int(i), q.min(0)))
    sc, pl = rows(bx); S = 1024; im = np.zeros((S, S, 3)); im[..., :2] = .5; im[..., 2] = .72; say('cloth picture: 1 px =', round(1000 / S / sc, 2), 'mm'); r['worn'] = []
    for k, s in G.items():
        place = {i: np.array(a) - q * sc for (kk, i, q), a in zip(ix, pl) if kk == k}; x, y, c, mk = relief(s, S, (sc, place)); im[mk] = np.stack([np.clip(x * .42, -1, 1) * .5 + .5, np.clip(y * .42, -1, 1) * .5 + .5, .72 + .26 * c], 2)[mk]; src, F3, KU = weld(s.VV, s.FF, s.UU + s.II[:, None, None] * 7.); isl = np.zeros(len(src), int); isl[F3.ravel()] = np.repeat(s.II, 3); plain = KU - isl[:, None] * 7.; tr = bmesh_tree(np.concatenate([b.V, s.VV]), np.concatenate([B.T, s.FF + len(b.V)])); sh = np.minimum(.30 + .70 * shade(tr, s.VV, s.NN, .12, 22), 1 - .55 * s.IN)
        r['worn'].append(dict(name=k, V=s.VV[src], F=F3, W=s.MM[src], uv=plain, shade=sh[src], loose=s.LO[src], edge=np.clip(s.ED / .06, 0, 1)[src], kind=(s.KD + 8 * (s.IN > 0))[src], isl=isl + 1, cov=s.cov[src] if hasattr(s, 'cov') else None, info=dict(covers=getattr(s, 'tops', []), scale=round(sc, 6), place={str(i): np.round(p, 5).tolist() for i, p in place.items()}, neck=round(float(b.shoulder), 4), waist=round(float(b.waist), 4), hip=round(float(b.hip), 4), mid=round(float(b.mid), 4)))); say(k, len(s.FF), 'triangles')
    Image.fromarray((np.clip(im, 0, 1)[::-1] * 255).astype(np.uint8)).save(OUT + f'cloth_{n}.jpg', quality=94); skin(n, o, b, at, ln, st, male, r['arch'])
    y_ = lambda p: [round(float(q), 5) for q in (p[0], p[2], -p[1])]; fit = lambda s, V, a: dict(mid=y_(s['mid']), r=[round(q, 5) for q in s['r']], glasses=[round(q, 5) for q in glasses(V, a)], eye=y_(a['eye'])); r['fit'] = [fit(b.skull, b.V, at), fit(s2, V2, at2)]; r['joints'] = [y_(J[q][0]) for q in B.bones]; return r
def eyeballs(b, at):
    """eyes, teeth and tongue, and something dark behind lids and lips, or the sky shines through the head"""
    ids, F, uv, col, P = [], [], [], [], []; rm = {}
    for g in ('helper-l-eye', 'helper-r-eye', 'helper-upper-teeth', 'helper-lower-teeth', 'helper-tongue'):
        fs = [B.faces[f][0] for f in B.groups[g]]; q = sorted({i for f in fs for i in f}); X = b.V[q]; c = X.mean(0)
        for i in q:
            rm[i] = len(ids); ids.append(i); d = b.V[i] - c; P.append(b.V[i] + ([0, 0, 0] if 'eye' in g else [0, .0016, -.0014] if 'upper' in g else [0, .0025, 0]))      # the upper teeth show under the lip when somebody talks or grins
            if 'eye' in g: uv.append((d[0] / .0139, d[2] / .0139) if d[1] < .002 else (2., 0.)); col.append(1.)
            else: k = smooth(X[:, 1].max(), X[:, 1].min(), b.V[i][1]); gum = smooth(.45, .80, (b.V[i][2] - X[:, 2].min()) / np.ptp(X[:, 2]) if 'upper' in g else (X[:, 2].max() - b.V[i][2]) / np.ptp(X[:, 2])); uv.append((5 if 'tongue' not in g else 7, gum)); col.append(.12 + .88 * k ** 2)
        F += [(rm[f[0]], rm[f[k]], rm[f[k + 1]]) for f in fs for k in range(1, len(f) - 1)]
    def patch(c, r, i):
        n = len(ids); t = np.arange(10) / 10 * 2 * np.pi
        for q in np.concatenate([[c], c + np.stack([np.cos(t) * r[0], 0 * t + .004, np.sin(t) * r[1]], 1)]): ids.append(i); uv.append((9., 0.)); col.append(0.); P.append(q)
        F.extend((n, n + 1 + (k + 1) % 10, n + 1 + k) for k in range(10))
    for sd in 'lr': q = sorted({i for f in B.groups[f'helper-{sd}-eye'] for i in B.faces[f][0]}); patch(b.V[q].mean(0) + [0, .003, 0], (.019, .013), q[0])
    q = sorted({i for f in B.groups['helper-upper-teeth'] for i in B.faces[f][0]}); patch(np.array([0, at['corner'][1] + .016, at['mouth'] - .004]), (.030, .022), q[0]); return dict(ids=np.array(ids), F=np.array(F), uv=np.array(uv), col=np.array(col), P=np.array(P))
def arch(H):
    """the line of a brow, from the hairs in the pack: how far out, how high, and half its thickness. The game draws the hairs"""
    x, z = np.abs(H[..., 0]).ravel(), H[..., 2].ravel(); q = np.linspace(*np.percentile(x, [3, 97]), 7); c = np.polyfit(x, z, 3); d = np.abs(z - np.polyval(c, x)); h = np.array([np.percentile(d[np.abs(x - p) < .005], 80) for p in q]); h = np.polyval(np.polyfit(q, h, 2), q); return np.round(np.stack([q, np.polyval(c, q), np.clip(h, .0016, .0048)], 1), 5).tolist()
def skin(n, o, b, at, ln, st, male, brows):
    """the picture of the skin: real CC0 skins, blended, without lipstick or red lids, with blood, freckles and tan in the right places"""
    S = 1024; C = sum(w * anatomy.load(q if '=' not in q else '', S) if '=' not in q else w * anatomy.load(__import__('glob').glob(PK + 'skins0?/skins/' + q[1:] + '/*.png')[0], S) for q, w in [((D + 'skin/' + q + '.png') if q[0] != '=' else q, w) for q, w in o['skin']]); P, N, I = raster(S, B.vt[B.TT], b.V[B.T], b.N[B.T], np.zeros(len(B.T), int), 6); L = lambda c: c @ np.array([.35, .5, .15]); y0 = b.J['head'][0][1]; px, py, pz = np.abs(P[..., 0]), P[..., 1], P[..., 2]; front = smooth(y0 - .02, y0 - .05, py) * (pz > at['jaw'] - .02)
    base = np.median(C[(front > .9) & (np.abs(pz - at['eye'][2] + .03) < .015) & (px > .03) & (px < .05)], axis=0); gs = lambda x, c, s: np.exp(-((x - c) / s) ** 2)
    lp = lips(at, P); tone = base * np.array([.93, .74, .72]); C = C + ((L(C)[..., None] / L(base) * .55 + .45) * tone - C) * (lp * .72)[..., None]                       # lips: skin with a little more blood
    e = at['eye']; lid = np.exp(-(((px - e[0]) / .020) ** 2 + ((pz - e[2] - .002) / .015) ** 2)) * front; C = C + ((L(C)[..., None] / L(base) * .75 + .25) * base * np.array([.97, .90, .88]) - C) * (lid * .75)[..., None]
    nose = gs(pz, at['nose'][2] + .004, .016) * gs(px, 0, .017) * (py < at['nose'][1] + .035); ck = gs(pz, e[2] - .030, .017) * gs(px, e[0] + .016, .019) * front; ear = smooth(.070, .080, px) * gs(pz, e[2] - .015, .035); red = np.clip(.42 * nose + .30 * ck + .35 * ear, 0, 1)[..., None]; C = C * (1 - red * np.array([.02, .16, .18]))
    if n in ('ana', 'leo'): f = smooth(.42, .70, noise(P * 760, 21)) * smooth(-.1, .5, fbm(P * 36, 2, 22)) * np.clip(nose + 1.2 * ck + .12 * (N[..., 2] > .2), 0, 1); C = C * (1 - .15 * f[..., None] * np.array([.7, 1, 1.25]))
    A = np.array(brows); bh = np.interp(px, A[:, 0], A[:, 2]) * smooth(A[0, 0] - .004, A[0, 0] + .003, px) * smooth(A[-1, 0] + .004, A[-1, 0] - .006, px); bd = smooth(1.15, .35, np.abs(pz - np.interp(px, A[:, 0], A[:, 1])) / (bh + 1e-5)) * (front > .3); C = C * (1 - (.46 if male else .28) * bd[..., None] * np.array([.88, 1., 1.08]))      # a soft shadow under the brows
    if male: C = C * (1 - (st(P) * (.10 + .10 * smooth(-.1, .5, noise(P * 1100, 5))))[..., None] * np.array([1., .92, .80]))
    C = C * (1 - .10 * smooth(.2, .8, N[..., 2])[..., None] * np.array([.35, 1., 1.15]))                                   # what faces the sun is browner
    d = anatomy.detail(D + 'skin/' + ('old' if n == 'tom' else 'bronze') + '.png', S); C = C * (.55 + .45 * d)[..., None]; Image.fromarray((np.clip(C, 0, 1)[::-1] * 255).astype(np.uint8)).save(OUT + 'skin_' + n + '.jpg', quality=93)
def crowd(L, get, FB, src, F2, UV, R):
    """one file for everybody: the shared body once, then for each person only what is their own"""
    o = pack.Out(); Y = pack.y_up; st = .0002; u8 = lambda x, k: np.round(np.clip(x, 0, 1) * k); mean = np.round(Y(np.mean([get(r['V']) for r in R], 0)) / st); m, od, pr = pack.surface(o, F2); on = lambda X, flat=False: o.on(np.asarray(X)[src] if len(X) == len(mean) else X, od, pr, flat); Vm = get(np.mean([r['V'] for r in R], 0)); ao = .30 + .70 * shade(bmesh_tree(Vm, FB), Vm, normals(Vm, FB)); fem, men = [np.mean([r['scalp'] for r in R if r['male'] == q], 0) for q in (False, True)]; stb = np.mean([r['stub'] for r in R if r['male']], 0); mv = lambda X, k: u8(np.abs(X), k) * np.sign(X)
    m.update(step=st, pos=on(mean), uv=on(np.round(np.c_[UV] * 4096)), skin=pack.weights(o, get(B.WM)[src], od, pr), col=on(np.stack([u8(ao, 31), u8(fem, 31), u8(men, 31), u8(stb, 31)], 1), True), face={k: on(np.round(Y(get(X)) / .00016), True) for k, X in FACE.items()}); o.mark('shared body')
    e0 = R[0]['eyes']; e, eo, ep = pack.surface(o, e0['F']); em = np.round(Y(np.mean([r['eyes']['P'] for r in R], 0)) / st); e.update(step=st, pos=o.on(em, eo, ep), uv=o.on(np.round(np.mean([r['eyes']['uv'] for r in R], 0) * 100), eo, ep, True), col=o.on(u8(np.mean([r['eyes']['col'] for r in R], 0), 31), eo, ep, True), face={k: o.on(np.round(Y(X[e0['ids']]) / .00016), eo, ep, True) for k, X in FACE.items()}); o.mark('shared eyes'); H = dict(bones=[[q, B.rig[q]['parent']] for q in B.bones], body=m, eyes=e, people=[])
    for r in R:
        n = r['name']; DB = Y(get(r['eyesB'])); q = dict(name=n, joints=r['joints'], fit=r['fit'], male=r['male'], pos=on(np.round(Y(get(r['V'])) / st) - mean), two=on(np.round(DB / .00025), True), covers=r['covers'], cover=on(u8(r['cov'], 15), True), eyes=o.on(np.round(Y(r['eyes']['P']) / st) - em, eo, ep), eyes2=o.on(np.round(Y(r['eyesB'][r['eyes']['ids']]) / .00025), eo, ep, True), beard=r['beard']); o.mark(n + ' body')
        q['lash'] = pack.strands(o, Y(r['lash']), .0001, 0, .0002); q['arch'] = r['arch']; q['tash'] = r['tash']
        o.mark(n + ' brows'); q['shells'] = []
        for _, V, F in r['shell']: s, so, sp = pack.surface(o, F); s.update(step=.00035, pos=o.on(np.round(Y(V) / .00035), so, sp)); q['shells'].append(s)
        o.mark(n + ' shells'); q['hair'] = []
        for h in r['hair']: q['hair'].append(dict(style=h['style'], shell=h['shell'], **{k: None if h[k] is None else (np.round(Y(h[k]), 4).tolist() if k != 'drop' else h[k]) for k in ('tie', 'centre', 'crown', 'drop')}, groups=[pack.strands(o, Y(g['P']), g['wide'], g['soft'], .0004, draw=g['k'], narrow=g['narrow'], cut=g['cut'], start=g['start'], tw=g['tw'], around=None if g['around'] is None else np.round(Y(g['around']), 4).tolist()) for g in h['groups']])); o.mark(f"{n} hair {h['style']}")
        q['parts'] = []
        for w in r['worn']: s, so, sp = pack.surface(o, w['F']); s.update(name=w['name'], step=st, pos=o.on(np.round(Y(w['V']) / st), so, sp), uv=o.on(np.round(w['uv'] / .0005), so, sp), skin=pack.weights(o, w['W'], so, sp), col=o.on(np.stack([u8(w['shade'], 31), u8(w['loose'], 15), u8(w['edge'], 127), w['kind'], w['isl']], 1), so, sp, True), cover=None if w['cov'] is None else o.on(w['cov'] * 15, so, sp, True), **w['info']); q['parts'].append(s); o.mark(f"{n} {w['name']}")
        for nm, V, F, W, c in r['kit']: s, so, sp = pack.surface(o, F); s.update(name=nm, step=st, pos=o.on(np.round(Y(V) / st), so, sp), skin=None if W is None else pack.weights(o, W, so, sp), kit=o.on(np.stack([u8(c[:, 0], 31), c[:, 1]], 1), so, sp, True)); q['parts'].append(s); o.mark(f'{n} {nm}')
        H['people'].append(q)
    H['props'] = dict(rx=hats.RX, ry=hats.RY, list=[])
    for k, p in hats.ALL().items(): t = bmesh_tree(p['V'], p['F']); s, so, sp = pack.surface(o, p['F']); s.update(name=k, step=st, pos=o.on(np.round(Y(p['V']) / st), so, sp), nor=o.on(pack.octa(Y(p['N'])), so, sp, True), uv=o.on(np.round(p['uv'] * 500), so, sp, True), col=o.on(np.stack([u8(.35 + .65 * shade(t, p['V'], p['N'], .05, 20), 31), np.round(p['zone'] * 2)], 1), so, sp, True)); H['props']['list'].append(s)
    o.mark('hats and glasses'); o.told(); pack.save(OUT + 'folk.js', H, o, 'the people on the beach, made by blender/people.py')
if __name__ == '__main__':
    L, get, FB, src, F2, UV = bodies(); R = [person(n, WHO[n], L[n], get, FB) for n in WHO]; crowd(L, get, FB, src, F2, UV, R); say('done')
