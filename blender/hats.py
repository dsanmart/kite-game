"""Things everybody can put on: caps, a bucket hat, a straw hat, a beanie and sunglasses. Made once for a head of a known size; the game stretches them to fit each person.
   Origin: the middle of the head at the height where a hat sits. x: left, y: back, z: up. A quarter of the colour's alpha says which part a point belongs to."""
import numpy as np
from tex import *
unit = lambda a: a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-12)
RX, RY = .080, .102
class Piece:
    def __init__(s): s.V, s.F, s.U, s.Z, s.n = [], [], [], [], 0
    def grid(s, P, uv, zone, wrap=False, flip=False, holes=None):
        a, b = P.shape[:2]; I = np.arange(a * b).reshape(a, b) + s.n; F = []
        for i in range(a - (not wrap)):
            for j in range(b - 1):
                if holes is not None and holes[i, j]: continue
                q = (I[i, j], I[(i + 1) % a, j], I[(i + 1) % a, j + 1], I[i, j + 1]); q = q[::-1] if flip else q; F += [(q[0], q[1], q[2]), (q[0], q[2], q[3])]
        s.V.append(P.reshape(-1, 3)); s.U.append(uv.reshape(-1, 2)); s.Z.append(np.full(a * b, zone)); s.F.append(np.array(F).reshape(-1, 3)); s.n += a * b
    def done(s, crease=None):
        V, F, U, Z = np.concatenate(s.V), np.concatenate(s.F), np.concatenate(s.U), np.concatenate(s.Z); k = {}; w = np.array([k.setdefault((*np.round(p, 5), z // 1 if z != 9 else 9), len(k)) for p, z in zip(V, Z)]); N = np.zeros((len(k), 3)); c = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]]); [np.add.at(N, w[F[:, i]], c) for i in range(3)]; N = unit(N)[w]; use = np.unique(F); m = np.full(len(V), -1); m[use] = np.arange(len(use)); return dict(V=V[use], F=m[F], N=N[use], uv=U[use], zone=Z[use])
def ring(a, r, z): return np.stack([np.sin(a) * RX * r, -np.cos(a) * RY * r, z], -1)
def cap():
    s = Piece(); A = np.radians(np.sort(np.concatenate([np.arange(6)[:, None] * 60 + np.array([-3, 0, 3, 21, 39])]).ravel() % 360)); ph = np.linspace(0, 1, 11) ** .92 * np.pi / 2; a, p = np.meshgrid(A, ph, indexing='ij'); fr = np.cos(a); r = np.cos(p) ** .80; h = .098 + .010 * np.clip(fr, 0, 1); seam = np.exp(-((np.degrees(a) + 30) % 60 - 30) ** 2 / 3.) ; r = r * (1 - .013 * seam * np.cos(p) ** .3) ; P = ring(a, r * (1 + .02 * np.clip(fr, 0, 1) * np.sin(2 * p)), np.sin(p) ** .92 * h - .012); back = np.abs((np.degrees(a) + 360) % 360 - 180); hole = np.zeros((len(A), 10), bool)
    for i in range(len(A)):
        m = (max(back[i, 0], back[(i + 1) % len(A), 0]))
        for j in range(10): hole[i, j] = m < 28 and j < 3 and j > 0 or m < 20 and j == 3
    s.grid(P, np.stack([a / (2 * np.pi), p / (np.pi / 2)], 2), 0, True, holes=hole); q = P[:, :3].copy(); q[..., :2] *= .972; q[:, 0, 2] += .0; s.grid(np.stack([P[:, 0], P[:, 0] * [.985, .985, 1] - [0, 0, .001], q[:, 2]], 1), np.stack([np.repeat(A[:, None] / 6.283, 3, 1), np.tile([0, .1, .3], (len(A), 1))], 2), 2, True, True)
    # the brim: curved over the eyes, with an edge, stitched in rows
    t = np.sin(np.linspace(-1, 1, 25) * np.pi / 2); u = np.linspace(0, 1, 7); T, U_ = np.meshgrid(t, u, indexing='ij'); e = np.sqrt(np.clip(1 - T ** 2, 0, 1)); base = ring(T * 1.14, .998, 0 * T - .0095); Q = base.copy(); Q[..., 1] -= U_ * .070 * e; Q[..., 0] *= 1 + .04 * U_ * e; Q[..., 2] += .003 * U_ * e - .012 * U_ ** 2 * e - 6.5 * base[..., 0] ** 2 * e ** .7 * U_ ** .85          # it starts on the crown, all the way round, and runs out to nothing at both ends
    s.grid(Q, np.stack([T, U_], 2), 1); D = Q - np.stack([0 * T, 0 * T, .0032 * np.minimum(1, e * 3)], 2); s.grid(D, np.stack([T, U_], 2), 1, flip=True); s.grid(np.stack([Q[:, -1], D[:, -1]], 1), np.stack([np.stack([t, t * 0 + 1], 1)] * 2, 1), 1)
    k = np.linspace(0, 2 * np.pi, 11)[:-1]; e = np.linspace(0, np.pi / 2, 4); K, E = np.meshgrid(k, e, indexing='ij'); s.grid(np.stack([np.sin(K) * np.cos(E) * .008, -np.cos(K) * np.cos(E) * .008 - .000, .087 + np.sin(E) * .0045], 2), np.stack([K, E], 2) * 0 + .5, 3, True)
    g = np.linspace(-.52, .52, 9) + np.pi; st = np.stack([ring(g, 1.002, g * 0 - .012), ring(g, .998, g * 0 + .004)], 1); s.grid(st, np.stack([np.stack([g, g * 0], 1)] * 2, 1), 3); g = np.linspace(-.07, .07, 3) + np.pi; st = np.stack([ring(g, 1.022, g * 0 - .013), ring(g, 1.022, g * 0 + .005)], 1); s.grid(st, np.zeros((3, 2, 2)), 3.5); return s.done()
def lathe(prof, zones, wob=None, n=40, squash=None):
    """prof: (radius, height) pairs from the top to the edge and back inside"""
    s = Piece(); A = np.linspace(0, 2 * np.pi, n, endpoint=False); prof = np.array(prof, float); d = np.r_[0, np.cumsum(np.hypot(*np.diff(prof, axis=0).T) * 1)]; i0 = 0
    for z in dict.fromkeys(zones):
        j = [i for i, q in enumerate(zones) if q == z]; j = ([j[0] - 1] if j[0] else []) + j; p = prof[j]; a, r = np.meshgrid(A, p[:, 0], indexing='ij'); h = np.tile(p[:, 1], (n, 1)); w = wob(a, r) if wob else 0; P = ring(a, r, h + w); s.grid(P, np.stack([a / (2 * np.pi), np.tile(d[j], (n, 1))], 2), z, True, True)
    return s.done()
def bucket(): return lathe([(.02, .080), (.42, .080), (.72, .077), (.84, .070), (.90, .048), (.96, .022), (1.01, .002), (1.03, -.004), (1.13, -.018), (1.24, -.034), (1.34, -.048), (1.345, -.051), (1.31, -.049), (1.12, -.023), (1.005, -.007), (.97, .008)], [0] * 7 + [1] * 5 + [2] * 4, lambda a, r: np.clip(r - 1.03, 0, 1) * (.030 * np.cos(2 * a + .4) + .012 * np.sin(3 * a + 1)))
def straw(): return lathe([(.02, .100), (.35, .099), (.66, .094), (.80, .080), (.88, .050), (.95, .026), (.955, .022), (1.01, .004), (1.05, .000), (1.30, -.002), (1.58, -.004), (1.84, -.002), (1.845, -.005), (1.55, -.007), (1.05, -.004), (.98, .006)], [0] * 6 + [3] * 2 + [1] * 4 + [2] * 4, lambda a, r: np.clip(r - 1.05, 0, 1) * (.022 * np.cos(2 * a) - .010 + .008 * np.sin(5 * a)), 44)
def beanie(): return lathe([(.02, .122), (.30, .119), (.58, .108), (.80, .086), (.94, .056), (1.00, .024), (1.035, .020), (1.05, .004), (1.05, -.020), (1.03, -.030), (.985, -.028), (.97, -.005)], [0] * 6 + [1] * 5 + [2], lambda a, r: .0014 * np.sin(a * 20) * 0, 40)
def glasses(a=.0262, b=.0198, p=3., x0=.0338, tilt=.085, rim=.0042, bend=5.2):
    """two lenses in a frame and two arms, for a face of half width .074. Origin: between the eyes, on the front of the frame"""
    from skimage.measure import marching_cubes
    h = .0017; lens = lambda x, z, g=0.: ((np.abs((np.abs(x) - x0) / (a + g)) ** p + np.abs((z - .0008 - tilt * (np.abs(x) - x0)) / (b + g)) ** p + 1e-9) ** (1 / p) - 1) * b; X, Y, Z = np.meshgrid(np.arange(-.074, .074, h), np.arange(-.006, .0065, h * .8), np.arange(-.030, .030, h), indexing='ij'); br = np.maximum(np.abs(X) - .0105, np.abs(Z - .0085 + 30 * X * X) - .0032); hg = np.maximum(np.maximum(np.abs(X) - .0695, .050 - np.abs(X)), np.abs(Z - .0105) - .0045); r = np.minimum(np.minimum(lens(X, Z, rim), br), hg); th = np.where(lens(X, Z, -.0004) < 0, .0007, .0020)
    v, f, _, _ = marching_cubes(np.maximum(r, np.abs(Y) - th), 0, spacing=(h, h * .8, h)); v += [-.074, -.006, -.030]; import wear, bpy; ob = wear.new('g', v, f[:, ::-1]); wear.sel(ob); m = ob.modifiers.new('s', 'SMOOTH'); m.iterations = 2; bpy.ops.object.modifier_apply(modifier='s'); m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = 1500 / len(f); bpy.ops.object.modifier_apply(modifier='d'); V, F = wear.mesh_of(ob); bpy.data.objects.remove(ob); N = wear.normals(V, F); s_ = np.sign((N[:, 1] * V[:, 1]).sum()); N, F = (N, F) if s_ > 0 else (-N, F[:, ::-1]); Zn = np.where(lens(V[:, 0], V[:, 2], -.0012) < 0, 1, 0); uv = V[:, [0, 2]] / .03; V = V.copy(); V[:, 1] += bend * V[:, 0] ** 2; out = [(V, F, N, uv, Zn)]
    for g in (1, -1):
        y1 = .118; P = [(g * (.0688 + .0052 * smooth(0, 1, np.float64(u))), bend * .0688 ** 2 + (y1 - bend * .0688 ** 2) * u, .0105 - .0015 * u) for u in np.linspace(0, 1, 6)] + [(g * .0725, y1 + .013, -.007), (g * .0715, y1 + .016, -.021)]; q, fa, no = [], [], []
        for i, c in enumerate(P): q += [(c[0] + dx, c[1], c[2] + dz) for dx, dz in ((-.0015, -.0036), (.0015, -.0036), (.0015, .0036), (-.0015, .0036))]; no += [unit(np.array([dx, 0, dz])) for dx, dz in ((-1, -.5), (1, -.5), (1, .5), (-1, .5))]
        for i in range(len(P) - 1):
            for j in range(4): k = [i * 4 + j, i * 4 + (j + 1) % 4, i * 4 + 4 + (j + 1) % 4, i * 4 + 4 + j]; fa += [(k[0], k[1], k[2]), (k[0], k[2], k[3])]
        out.append((np.array(q), np.array(fa)[:, ::-1], np.array(no), np.zeros((len(q), 2)), np.zeros(len(q))))
    n = np.cumsum([0] + [len(o[0]) for o in out]); return dict(V=np.concatenate([o[0] for o in out]), F=np.concatenate([o[1] + k for o, k in zip(out, n)]), N=np.concatenate([o[2] for o in out]), uv=np.concatenate([o[3] for o in out]), zone=np.concatenate([o[4] for o in out]))
ALL = lambda: dict(cap=cap(), bucket=bucket(), straw=straw(), beanie=beanie(), shadeA=glasses(), shadeB=glasses(.0240, .0215, 2.1, .0325, .02, .0026), shadeC=glasses(.0262, .0205, 4.5, .0345, .06, .0046))
