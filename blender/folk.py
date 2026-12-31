"""One person: the CC0 MakeHuman body pushed into shape, its bones and weights, and where the parts of its face are."""
import json, os, numpy as np
import mh, anatomy, cloth; from tex import *; from cut import Skin
unit = lambda a: a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-12)
fingers = ('hand', 'index', 'middle', 'ring', 'pinky', 'thumb')
class Base:
    """what all of them share"""
    def __init__(s, D):
        s.D = D; s.v0, s.vt, s.faces, s.groups = mh.load_obj(D + 'base.obj'); s.rig = json.load(open(D + 'rig.game_engine.json')); W = json.load(open(D + 'weights.game_engine.json'))['weights']; s.bones = [b for b in s.rig if b != 'Root']; s.bi = {b: i for i, b in enumerate(s.bones)}; M = np.zeros((len(s.v0), len(s.bones)))
        for b, i in s.bi.items():
            for v, w in W.get(b, []): M[v, i] = w
        s.WM = M / (M.sum(1, keepdims=True) + 1e-9); s.bf = [s.faces[i][0] for i in s.groups['body']]; s.bt = [s.faces[i][1] for i in s.groups['body']]; s.used = np.array(sorted({i for f in s.bf for i in f})); s.remap = {o: n for n, o in enumerate(s.used)}
        a, b = [], []
        for f, t in zip(s.bf, s.bt):
            for k in range(1, len(f) - 1): a.append((f[0], f[k], f[k + 1])); b.append((t[0], t[k], t[k + 1]))
        s.T, s.TT = np.array(a), np.array(b)
    def w(s, *names): return sum(s.WM[:, i] for b, i in s.bi.items() if any(b.startswith(n) for n in names))
    def face(s, name):
        """how one face target moves every point, in metres"""
        d = np.zeros((len(s.v0), 3))
        for l in open(s.D + 'face/' + name + '.target'):
            p = l.split()
            if len(p) == 4 and p[0].isdigit() and int(p[0]) < len(d): d[int(p[0])] = [float(q) for q in p[1:]]
        return np.stack([d[:, 0], -d[:, 2], d[:, 1]], 1) / 10
    def normals(s, V): n = np.zeros_like(V); T = s.T; c = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); [np.add.at(n, T[:, k], c) for k in range(3)]; return unit(n)

def targets(B, v, tg, shape):
    for t, w in tg:
        f = B.D + t + '.target.gz'
        if os.path.getsize(f) > 200: mh.target(v, f, w)
    for t, w in shape.items(): mh.target(v, B.D + 'shape/' + t + '.target.gz', w)
    return v

class Body:
    def __init__(s, B, targets_, shape={}, muscle=.4):
        s.B = B; v = targets(B, B.v0.copy(), targets_, shape); V = mh.to_blender(v); s.J = mh.joints(B.rig, V, B.faces, B.groups); N = B.normals(V); w = B.w; s.wh, s.warm, s.wfore, s.wth, s.wcalf = w('head'), w('upperarm'), w('lowerarm', *fingers), w('thigh'), w('calf', 'foot', 'ball')
        if muscle:                                                             # muscles from the sculpted map, as for the rider
            P5, _, I5 = raster(256, B.vt[B.TT], V[B.T], N[B.T], np.zeros(len(B.T), int), 3); H = anatomy.height(B.D + 'skin/muscle.png', P5, I5); hv, cn = np.zeros(len(V)), np.zeros(len(V)); np.add.at(hv, B.T.ravel(), anatomy.sample(H, B.vt[B.TT]).ravel()); np.add.at(cn, B.T.ravel(), 1); V = V + N * (np.clip(hv / np.maximum(cn, 1), -.010, .010) * muscle * np.clip(1 - s.wh * 1.2 - .7 * w(*fingers), 0, 1))[:, None]; N = B.normals(V)
        s.V, s.N = V, N; s.cloud = cloth.Body(V, B.bf, N); s.skin = Skin(V, B.bf, N); z = V[B.used][:, 2]; s.top, s.sole = z.max(), z.min(); s.hip = s.J['thigh_l'][0][2]; s.waist = s.hip + .10; s.shoulder = s.J['upperarm_l'][0][2]
        u = B.used; m = (s.warm[u] < .3) & (s.wfore[u] < .1) & (s.wh[u] < .3); s.trunk = V[u][m]
        # what shirts fall on: the same body with its chest and back smoothed, a little fuller. Cloth spans a chest, it does not trace it
        E = np.unique(np.sort(np.concatenate([B.T[:, [0, 1]], B.T[:, [1, 2]], B.T[:, [2, 0]]]), 1), axis=0); n = np.maximum(np.bincount(E.ravel(), minlength=len(V)), 1)[:, None]; k = (smooth(s.waist - .01, s.waist + .07, V[:, 2]) * smooth(s.shoulder + .02, s.shoulder - .05, V[:, 2]) * np.clip(1 - 1.6 * s.warm, 0, 1) * (s.wfore < .05))[:, None]; Q = V.copy()
        def near(X, much=1.): A = np.zeros_like(X); np.add.at(A, E[:, 0], X[E[:, 1]]); np.add.at(A, E[:, 1], X[E[:, 0]]); return X + (A / n.reshape(-1, *[1] * (X.ndim - 1)) - X) * much
        for _ in range(45): Q = Q + (near(Q) - Q) * .6 * k
        def fuller(Q, gap=0.):                                                        # outwards, evenly, until nothing of the body sticks out of it
            nq = B.normals(Q); h = np.maximum(0, ((V - Q) * nq).sum(1)) * (s.wh < .1) * (s.wfore < .1)
            for _ in range(2): t = h.copy(); np.maximum.at(t, E[:, 0], h[E[:, 1]]); np.maximum.at(t, E[:, 1], h[E[:, 0]]); h = t
            for _ in range(4): h = near(h, .7)
            return Q + nq * (h + gap)[:, None]
        for _ in range(3): Q = fuller(Q)
        for _ in range(14): Q = Q + (near(Q) - Q) * .6 * k
        s.VS = fuller(fuller(Q), .002); s.NS = B.normals(s.VS); s.soft = cloth.Body(s.VS, B.bf, s.NS); s.bare = cloth.Body(s.VS, [f for f in B.bf if max(s.warm[f]) < .62 and max(s.wfore[f]) < .05], s.NS); s.trunkS = s.VS[B.used][m]
        c = s.trunk[(s.trunk[:, 2] > s.waist) & (s.trunk[:, 2] < s.shoulder - .06)]; s.mid = float((c[:, 1].min() + c[:, 1].max()) / 2)
    def tow(s, b, P): h, t = np.array(s.J[b][0]), np.array(s.J[b][1]); a = t - h; L = np.linalg.norm(a); return ((P - h) @ a) / L, L                                  # metres along a bone, and its length
    def off(s, b, P): h, t = np.array(s.J[b][0]), np.array(s.J[b][1]); a = (t - h) / np.linalg.norm(t - h); u = (P - h) @ a; return np.linalg.norm(P - h - u[:, None] * a, axis=1), u    # metres from its line
    def pose(s, arms=.62, legs=0.):
        """arms down at the sides: bone -> matrix"""
        T = {}
        for sd in 'lr':
            g = 1 if sd == 'l' else -1
            for a, root, parts in ((arms * g, 'upperarm_', ('upperarm', 'lowerarm') + fingers), (legs * g, 'thigh_', ('thigh', 'calf', 'foot', 'ball'))):
                if not a: continue
                h = np.array(s.J[root + sd][0]); R = np.eye(4); R[0, 0], R[0, 2], R[2, 0], R[2, 2] = np.cos(a), np.sin(a), -np.sin(a), np.cos(a); R[:3, 3] = h - R[:3, :3] @ h; T.update({b: R for b in s.B.bones if b.endswith('_' + sd) and b.startswith(parts)})
        return np.stack([T.get(b, np.eye(4)) for b in s.B.bones])
    def follow(s, P, F, forbid=(), it=6, k=10):
        """weights for something worn: those of the skin nearby, then evened out over the garment. forbid: (parts of the body, where their share goes)"""
        d, i = s.skin_tree().query(P, k=k); w = 1 / (d ** 2 + 3e-4); w /= w.sum(1, keepdims=True); M = (s.B.WM[s.B.used][i] * w[..., None]).sum(1); bi = s.B.bi
        for parts, to in forbid:
            for b, j in bi.items():
                if b.startswith(parts): M[:, bi[to if to in bi else to + b[-1]]] += M[:, j]; M[:, j] = 0
        E = np.unique(np.sort(np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]]), 1), axis=0); n = np.maximum(np.bincount(E.ravel(), minlength=len(P)), 1)[:, None]
        for _ in range(it): A = np.zeros_like(M); np.add.at(A, E[:, 0], M[E[:, 1]]); np.add.at(A, E[:, 1], M[E[:, 0]]); M = M * .5 + A / n * .5
        return M / M.sum(1, keepdims=True)
    def skin_tree(s):
        if not hasattr(s, '_t'): from scipy.spatial import cKDTree; s._t = cKDTree(s.V[s.B.used])
        return s._t
skinned = lambda M, T, P: np.einsum('nij,nj->ni', np.einsum('ni,ijk->njk', M, T)[:, :3, :3], P) + np.einsum('ni,ijk->njk', M, T)[:, :3, 3]
def unskinned(M, T, P): Q = np.linalg.inv(np.einsum('ni,ijk->njk', M, T)); return np.einsum('nij,nj->ni', Q[:, :3, :3], P) + Q[:, :3, 3]
