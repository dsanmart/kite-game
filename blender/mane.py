"""Everything that grows on a head: hair in many styles as narrow cards with strands on them, eyebrows and lashes hair by hair, beards."""
import glob, numpy as np
from scipy.spatial import cKDTree
import mh; from tex import *
unit = lambda a: a / (np.linalg.norm(a, axis=-1, keepdims=True) + 1e-12)
class Hairline:
    """signed distance to the edge of the hair, > 0 where it grows. The edge is a line drawn round the head: angle from the front, height"""
    A = np.radians([0, 16, 30, 42, 51, 57, 59.5, 61, 69, 71.5, 76, 92, 104, 112, 122, 138, 160, 180.]); Z = np.array([.8925, .8925, .8965, .8905, .872, .848, .818, .796, .793, .824, .838, .843, .838, .815, .787, .765, .750, .745]); K = .078
    def __init__(s, y0):
        from scipy.interpolate import PchipInterpolator
        s.y0 = y0; a = np.linspace(0, np.pi, 700); s.f = PchipInterpolator(s.A, s.Z); L = np.stack([a * s.K, s.f(a)], 1); from scipy.spatial import cKDTree; s.t = cKDTree(L)
    def __call__(s, P): a = np.arctan2(np.abs(P[:, 0]), -(P[:, 1] - s.y0)); d, _ = s.t.query(np.stack([a * s.K, P[:, 2]], 1)); return np.where(P[:, 2] > s.f(a), d, -d)
def scatter(V, N, faces, mask, space, n=2100, seed=7):
    """evenly spread points on part of a surface, with its direction"""
    from scipy.spatial import cKDTree
    rng = np.random.default_rng(seed); T = np.array([(f[0], f[k], f[k + 1]) for f in faces for k in range(1, len(f) - 1)]); ar = np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1); k = rng.choice(len(T), 60000, p=ar / ar.sum()); w = rng.dirichlet((1, 1, 1), 60000); P = (V[T[k]] * w[..., None]).sum(1); Q = (N[T[k]] * w[..., None]).sum(1); ok = mask(P); P, Q = P[ok], Q[ok]; rho = space(P); Q /= np.linalg.norm(Q, axis=1, keepdims=True); lo, hi = .001, .02
    for _ in range(14):                                                          # the spacing that gives about n points
        r = (lo + hi) / 2; t = cKDTree(P); free = np.ones(len(P), bool); keep = []
        for i in range(len(P)):
            if free[i]: keep.append(i); free[t.query_ball_point(P[i], r * rho[i])] = False
            if len(keep) > n * 1.6: break
        lo, hi = (r, hi) if len(keep) > n else (lo, r)
    return P[keep], Q[keep]
class Line:
    """metres above the edge of the hair, drawn for the rider's head and fitted to this one. back: how far it has receded, soft: a rounder line without corners at the temples"""
    def __init__(s, eye, top, y0, back=0., soft=0.):
        s.k = (.92976 - .8222) / (top - eye); s.eye, s.y0 = eye, y0; H = Hairline; z = H.Z.copy(); d = np.degrees(H.A); z += back * np.exp(-((d - 32) / 20) ** 2) + back * .45 * np.exp(-(d / 30) ** 2); z -= soft * np.array([.008 if a < 20 else .012 if a < 45 else .008 if a < 62 else 0 for a in d]); L = H.__new__(H); L.A, L.Z = H.A, z; H.__init__.__get__(L)(0.); s.L = L
        from scipy.interpolate import PchipInterpolator; a = np.linspace(0, np.pi, 700); L.f = PchipInterpolator(L.A, z); L.t = cKDTree(np.stack([a * L.K, L.f(a)], 1))
    def __call__(s, P): Q = np.array(P, float); Q[:, 1] -= s.y0; Q[:, 2] = .8222 + (Q[:, 2] - s.eye) * s.k; return s.L(Q) / s.k
class Mane:
    """collects strands: their middle lines, half as many points as are drawn. The game makes the cards (src/render/folk.js)"""
    def __init__(s): s.groups = []
    def cards(s, path, side, w, soft, rng, narrow=.6, cut=1., start=0., keep=4, around=None, tw=.3):
        """path: (n, k, 3), w: half width (n,). start, cut: which part of the picture of a strand to use, from the root on. keep: points that are stored. around: the cards lie flat round this point"""
        n, k, _ = path.shape; q = np.linspace(0, k - 1, keep); i = np.minimum(q.astype(int), k - 2); f = (q - i)[None, :, None]; P0, P1, P2, P3 = [path[:, np.clip(i + d, 0, k - 1)] for d in (-1, 0, 1, 2)]; C = .5 * (2 * P1 + (P2 - P0) * f + (2 * P0 - 5 * P1 + 4 * P2 - P3) * f ** 2 + (3 * P1 - P0 - 3 * P2 + P3) * f ** 3)
        s.groups.append(dict(P=C, k=k, wide=np.broadcast_to(w, n), soft=np.broadcast_to(soft, n), narrow=narrow, cut=cut, start=start, tw=tw, around=around))
def flow(H, p, n, d, L, k, lift, pull, keep=.9, rng=None, jit=.03, tw=.3):
    """walks every strand forward. lift(u): how high above the skin it lies, pull(c, d, u, g): what bends it"""
    m = len(p); c = p + n * .0012; P, S = [], []; tw = rng.normal(size=m) * tw
    for q in range(k):
        u = q / (k - 1); dd, near = H.dist(c, 8); g = H.N[H.t.query(c)[1]]; w = lift(u); c = c + g * np.clip(w - dd, 0, .05)[:, None] * (near < .08)[:, None]; sd = unit(np.cross(d, g)); sd = unit(sd * np.cos(tw * u)[:, None] + g * np.sin(tw * u)[:, None]); P.append(c); S.append(sd); d = unit(d + pull(c, d, u, g) + rng.normal(size=(m, 3)) * jit); d = unit(d - g * np.minimum(0, (d * g).sum(1))[:, None] * keep * (near < .05)[:, None]); c = c + d * (L / (k - 1))[:, None]
    P, S = np.stack(P, 1), np.stack(S, 1); Q = P.copy(); Q[:, 1:-1] = (P[:, :-2] + 2 * P[:, 1:-1] + P[:, 2:]) / 4; return Q, S
def curl(P, S, r, turns, rng, start=.15):
    """winds every strand round its own path"""
    n, k, _ = P.shape; T = unit(np.gradient(P, axis=1)); B = np.cross(T, S); u = np.linspace(0, 1, k)[None]; f = rng.uniform(0, 6.3, n)[:, None] + turns[:, None] * 2 * np.pi * u; a = r[:, None] * smooth(0, start, u); Q = P + (S * np.cos(f)[..., None] + B * np.sin(f)[..., None]) * a[..., None]; return Q, unit(-S * np.sin(f)[..., None] + B * np.cos(f)[..., None] + S * .3)
def clumps(p, rng, n, sd): c = cKDTree(p[rng.choice(len(p), min(n, len(p)), replace=False)]); i = c.query(p)[1]; return rng.normal(size=(c.n, 3))[i] * sd, rng.uniform(.8, 1.14, c.n)[i], i

def gather(P, p, m, rng, k, bend=None, keep=.24, far=.045):
    """strands come together in locks: each one drifts towards the nearest of m guides. bend: what is done to the guides first"""
    g = rng.choice(len(p), m, replace=False); d, a = cKDTree(p[g]).query(p); G = P[g] if bend is None else bend(P[g]); u = np.linspace(0, 1, P.shape[1]); w = (k * smooth(.0, .55, u))[None, :, None] * smooth(far, far * .4, d)[:, None, None]; return P * (1 - w) + (G[a] + (P[:, :1] - P[g][a][:, :1]) * keep + rng.normal(size=(len(p), 1, 3)) * .0018) * w
def roots(b, line, n, seed, dense=None, lo=.0):
    B = b.B; hd = [f for f in B.bf if min(b.wh[f]) > .55 and min(b.V[f][:, 2]) > b.J['head'][0][2] - .03]; p, q = scatter(b.V, b.N, hd, lambda P: line(P) > lo, dense or (lambda P: 1 - .40 * smooth(.014, .0, line(P))), n, seed); return p, q
def fine(M, b, H, line, p, d, rng, n=190):
    """the edge of the hair: thin short single ones that stand further and further apart, lying the way their neighbours do"""
    q, m = roots(b, line, n * 2, 11, lambda P: 1 + 0 * P[:, 0], -.0045); e = line(q); ok = (e < .008) & (q[:, 1] < b.J['head'][0][1] + .03) & (rng.random(len(q)) < smooth(-.006, .003, e) + .25); q, m = q[ok][:n], m[ok][:n]; a = d[cKDTree(p).query(q)[1]] + rng.normal(size=q.shape) * .22; k = len(q)
    P, S = flow(H, q - m * .0004, m, unit(a), rng.uniform(.011, .021, k), 4, lambda u: .0012 + .0018 * u, lambda c, d, u, g: 0 * c, rng=rng, jit=.05); M.cards(P, S, .00085 * rng.uniform(.7, 1.3, k), .12, rng, .7, .8, keep=3)
def hair(b, H, line, what, seed=3):
    """what: crop, thin, swept, long, tail, bun, curls. Returns a Mane"""
    rng = np.random.default_rng(seed); M = Mane(); eye, top, y0 = b.eye[2], b.top, b.J['head'][0][1]; hh = top - eye; X = np.array; bk = lambda y: smooth(y0 - .02, y0 + .055, y)
    if what in ('crop', 'thin', 'swept'):
        p, n = roots(b, line, dict(crop=1050, thin=1250, swept=1000)[what], seed); e = line(p); up = smooth(eye + hh * .30, eye + hh * .82, p[:, 2]); f = smooth(y0 + .03, y0 - .08, p[:, 1]); cd, cl, _ = clumps(p, rng, 130, X([.26, .16, .10])); edge = smooth(.020, .001, e); x = p[:, 0]; burn = smooth(eye + hh * .32, eye + hh * .1, p[:, 2]) * smooth(y0 + .02, y0 - .02, p[:, 1])
        a = np.stack([x * 3 - .25, x * 0 + (.95 if what == 'swept' else .55 - 1.1 * f), x * 0 - .10], 1) * up[:, None] + np.stack([-x * 2 * bk(p[:, 1]), .5 - .4 * bk(p[:, 1]), x * 0 - .95], 1) * (1 - up)[:, None]; a = a * (1 - burn)[:, None] + X([0, .12, -1.]) * burn[:, None] + cd * (1 - .6 * edge)[:, None]; a = unit(a - n * (a * n).sum(1, keepdims=True))
        Lt, Ls = dict(crop=(.042, .019), thin=(.030, .019), swept=(.082, .040))[what]; L = (Lt * up + Ls * (1 - up)) * cl * rng.uniform(.8, 1.15, len(p)) * (1 - .45 * edge) * (1 - burn * .25); d = unit(a + n * (.75 * up + .16)[:, None] * rng.uniform(.6, 1.3, len(p))[:, None] * (1 - .5 * edge)[:, None] * (1.25 if what == 'crop' else .6)); h = (.0036 + .008 * rng.random(len(p)) ** 1.4 * (.12 + .88 * up)) * (1 - .55 * edge) * (1.7 if what == 'swept' else 1); w = ((.0017 if what == 'thin' else .0030) + .0010 * up) * rng.uniform(.75, 1.2, len(p)) * (1 - .45 * edge) * (1 - .45 * burn)      # broad pieces on a short sideburn look like scales
        P, S = flow(H, p - n * .0008, n, d, L, 5, lambda u: h * smooth(0, .4, np.array(u)), lambda c, d, u, g: X([0, .10, -.20 - .2 * u]) - g * (.25 * (1 - up))[:, None], rng=rng); P = gather(P, p, 260, rng, .55 if what == 'swept' else .35, keep=.35, far=.03); M.cards(P, S, w, .30 + .45 * up * (1.4 if what == 'swept' else 1), rng, .55, keep=4); fine(M, b, H, line, p, d, rng)
    if what in ('tail', 'bun'):
        out = unit(X([0, .80, .60]) if what == 'bun' else X([0, .96, .28])); c0 = X([0, y0 + .01, eye + hh * (.62 if what == 'bun' else .52)]); s_ = c0 + out[None] * np.linspace(.05, .2, 300)[:, None]; dd = H.dist(s_)[0]; tie = s_[np.argmin(np.abs(dd - .006))]; p, n = roots(b, line, 760, seed, lambda P: 1 - .30 * smooth(.016, .0, line(P))); to = tie - p; D = np.linalg.norm(to, axis=1); cd, cl, _ = clumps(p, rng, 70, X([.10, .10, .10])); d = unit(to); d = unit(d - n * (d * n).sum(1, keepdims=True) + cd + n * .10); h = .0032 + .0055 * rng.random(len(p)) ** 1.5
        P, S = flow(H, p - n * .0006, n, d, D * 1.13, 7, lambda u: h * smooth(0, .3, np.array(u)) + .002 * u, lambda c, d, u, g: unit(tie - c) * (.75 + u), rng=rng, jit=.012, tw=.15); fine(M, b, H, line, p, d, rng); P = P + (tie - P) * smooth(.80, 1.0, np.linspace(0, 1, 7))[None, :, None] * .85; M.cards(P, S, .0052 * rng.uniform(.7, 1.25, len(p)), .05, rng, .35, .9, keep=5, tw=.15)
        fly = rng.choice(len(p), 46, replace=False); q = p[fly]; P, S = flow(H, q, n[fly], unit(d[fly] + n[fly] * .5 + rng.normal(size=(46, 3)) * .4), rng.uniform(.04, .10, 46), 6, lambda u: .004 + 0 * h[fly], lambda c, d, u, g: X([0, .1, -.35]), rng=rng); M.cards(P, S, np.full(46, .0010), 1., rng)
        if what == 'tail':
            m = 190; r = rng.normal(size=(m, 3)); r -= out * (r @ out)[:, None]; r = unit(r) * (rng.random(m) ** .5 * .011)[:, None]; P, S = flow(H, tie + r + out * .004, np.tile(out, (m, 1)), unit(out * .9 + r * 26 + X([0, 0, .15])), rng.uniform(.17, .27, m), 10, lambda u: np.full(m, .012), lambda c, d, u, g: X([0, .02, -.42]), rng=rng, jit=.02); P = gather(P, P[:, 0], 14, rng, .55, keep=.8, far=.08); M.cards(P, S, .0060 * rng.uniform(.6, 1.2, m), .70, rng, .5, 1., .24, keep=6)
        else:
            m = 130; c1 = tie + out * .020; ax = unit(out + rng.normal(size=(m, 3)) * .55); e1 = unit(np.cross(ax, rng.normal(size=(m, 3)))); e2 = np.cross(ax, e1); t = np.linspace(0, 1, 9)[None] * rng.uniform(2.2, 4.4, m)[:, None]; R = (.025 + .011 * rng.random(m))[:, None]; lat = rng.uniform(-.75, .95, m)[:, None]; rr = R * np.sqrt(1 - lat ** 2); P = c1 + (e1[:, None] * np.cos(t)[..., None] + e2[:, None] * np.sin(t)[..., None]) * rr[..., None] + ax[:, None] * (lat * R)[..., None]; S = unit(np.cross(unit(np.gradient(P, axis=1)), P - c1)); M.cards(P, S, .0062 * rng.uniform(.7, 1.2, m), .06, rng, .25, .85, .24, keep=6, around=c1)
    if what == 'long':
        body = b.cloud; p, n = roots(b, line, 1300, seed); e = line(p); m = len(p); part = .018; x = p[:, 0] - part; sg = np.where(x > 0, 1., -1.); sd = sg * smooth(0, .02, np.abs(x)); up = smooth(eye + hh * .35, eye + hh * .9, p[:, 2]); f = smooth(y0 + .02, y0 - .08, p[:, 1]); cd, cl, _ = clumps(p, rng, 60, X([.12, .12, .06])); edge = smooth(.016, .0, e); fy = b.at['nose'][1]
        a = np.stack([sd * (.80 + .7 * f), .80 - .1 * f + 0 * x, -.30 - .5 * (1 - up)], 1) + cd; a = unit(a - n * (a * n).sum(1, keepdims=True)); L = (.225 + .05 * up) * cl * rng.uniform(.88, 1.08, m) * (1 - .12 * f); h = .002 + .013 * rng.random(m) ** 1.3 * (1 - .5 * edge); d = unit(a + n * (.35 * up + .12)[:, None])
        def pull(c, d, u, g): face = smooth(.075, .055, np.abs(c[:, 0])) * smooth(y0 - .02, y0 - .06, c[:, 1]) * smooth(eye + hh * .62, eye + hh * .40, c[:, 2]); return np.stack([sg * face * 1.6 - np.sign(c[:, 0]) * .08 * float(smooth(.35, .8, np.float64(u))), .10 + 1.1 * face, -.40 + 0 * x], 1)
        P, S = flow(body, p - n * .0006, n, d, L, 8, lambda u: h * smooth(0, .25, np.array(u)) + .003, pull, rng=rng, jit=.022); P[..., 0] = np.where((np.abs(P[..., 0]) < .066) & (P[..., 1] < y0 - .045) & (P[..., 2] < eye + hh * .42), sg[:, None] * .066, P[..., 0])
        ok = ~((np.abs(P[..., 0]) < .067) & (P[..., 1] < y0 - .045) & (line(P.reshape(-1, 3)).reshape(m, -1) < -.010)).any(1); P, S, p, m = P[ok], S[ok], p[ok], int(ok.sum())       # nothing hangs across the face
        def bend(G): k = len(G); t = unit(np.gradient(G, axis=1)); q = unit(np.cross(t, [0, 1., .2])); return curl(G, q, .0048 * rng.uniform(.4, 1.4, k), rng.uniform(.9, 1.5, k), rng, .6)[0]
        P = gather(P, p, 150, rng, .82, bend); M.cards(P, S, .0040 * rng.uniform(.6, 1.3, m), .24, rng, .55, keep=6)
    if what == 'curls':
        p, n = roots(b, line, 1150, seed); e = line(p); m = len(p); up = smooth(eye + hh * .30, eye + hh * .9, p[:, 2]); cd, cl, _ = clumps(p, rng, 80, X([.35, .35, .25])); edge = smooth(.018, .0, e); L = (.080 + .030 * up) * cl * rng.uniform(.8, 1.15, m) * (1 - .4 * edge); h = .004 + .020 * rng.random(m) * (1 - .6 * edge); d = unit(n * (.62 + .05 * up)[:, None] + cd * 1.2 + X([0, .22, -.20]))
        P, S = flow(H, p - n * .0006, n, d, L, 9, lambda u: h * smooth(0, .4, np.array(u)) + .002, lambda c, d, u, g: X([0, .04, -.46]) + g * .04, rng=rng, jit=.04)
        def bend(G): k = len(G); t = unit(np.gradient(G, axis=1)); q = unit(np.cross(t, [.3, 1., .2])); return curl(G, q, .0062 * rng.uniform(.7, 1.25, k), rng.uniform(1.3, 2.0, k), rng, .12)[0]
        P = gather(P, p, 300, rng, .92, bend, .20, .03); S = unit(S + rng.normal(size=S[:, :1].shape) * .8); M.cards(P, S, .0030 * rng.uniform(.6, 1.3, m), .16, rng, .45, keep=8, tw=.9)
    return M

# ---------- hairs one by one, from the CC0 brow and lash packs, each a strip that gets thinner
def strands(b, dirs, keep, seed=1):
    """dirs: folder with an .mhclo and .obj whose hairs are rings of three points. Returns root, middle and tip of every hair"""
    B = b.B; f = glob.glob(dirs + '/*.mhclo')[0]; rows, sc, on = [], {}, False
    for l in open(f):
        q = l.split()
        if not q: continue
        if q[0][1:] == '_scale': sc[q[0][0]] = (int(q[1]), int(q[2]), float(q[3]))
        elif q[0] == 'verts': on = True
        elif on:
            if len(q) == 9: rows.append([float(x) for x in q])
            elif len(q) == 1: rows.append([float(q[0])] * 3 + [1, 0, 0, 0, 0, 0])
            else: break
    R = np.array(rows); I, W, O = R[:, :3].astype(int), R[:, 3:6], R[:, 6:]; V0 = np.stack([b.V[:, 0], b.V[:, 2], -b.V[:, 1]], 1) * 10; k = np.array([abs(V0[sc[a][0]][j] - V0[sc[a][1]][j]) / sc[a][2] for j, a in enumerate('xyz')]); P = (V0[I] * W[..., None]).sum(1) + O * k; P = np.stack([P[:, 0], -P[:, 2], P[:, 1]], 1) / 10
    r = len(P) // 3; C = P.reshape(r, 3, 3).mean(1); IR, WR = I.reshape(r, 3, 3)[:, 0], W.reshape(r, 3, 3).mean(1); th = np.linalg.norm(P.reshape(r, 3, 3) - C[:, None], axis=2).mean(1); step = np.linalg.norm(np.diff(C, axis=0), axis=1); same = np.r_[False, (IR[1:] == IR[:-1]).all(1) & (step < .006) & (th[1:] < th[:-1] * 1.35)]; st = np.nonzero(~same)[0]; H = [np.arange(a, z) for a, z in zip(st, np.r_[st[1:], r]) if z - a >= 3]
    rng = np.random.default_rng(seed); H = [H[i] for i in rng.permutation(len(H))[:keep]]; H = [h[::-1] if th[h[0]] < th[h[-1]] else h for h in H]; return np.stack([C[[h[0], h[len(h) // 2], h[-1]]] for h in H])
