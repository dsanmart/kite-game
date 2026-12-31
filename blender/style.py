"""Everything that gives the rider a personality: hair in loose locks, tattoos, and the prints on shorts and vest."""
import numpy as np, bpy
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFont
from tex import noise, fbm, smooth, band
nu = lambda a: np.array(a, float) / (np.linalg.norm(a) + 1e-9)

# ---------- the rider's own hair: long, bleached by the sun and blown about, down to the jaw and the neck. Heavy locks that lie over each other, and single strands on the outline
class Hairline:
    """signed distance to the edge of the hair, > 0 where it grows. The edge is a line drawn round the head: angle from the front, height"""
    A = np.radians([0, 14, 28, 40, 50, 57, 59.5, 61, 69, 71.5, 76, 92, 104, 112, 122, 138, 160, 180.]); Z = np.array([.8920, .8912, .8868, .8785, .8650, .8465, .822, .796, .793, .820, .8325, .8375, .8315, .811, .785, .763, .748, .743]); K = .078
    def __init__(s, y0):
        from scipy.interpolate import PchipInterpolator
        s.y0 = y0; a = np.linspace(0, np.pi, 700); s.f = PchipInterpolator(s.A, s.Z); L = np.stack([a * s.K, s.f(a)], 1); from scipy.spatial import cKDTree; s.t = cKDTree(L)
    def __call__(s, P): a = np.arctan2(np.abs(P[:, 0]), -(P[:, 1] - s.y0)); d, _ = s.t.query(np.stack([a * s.K, P[:, 2]], 1)); return np.where(P[:, 2] > s.f(a), d, -d)
def roomy(P, line): return (1 - .30 * smooth(-.015, .025, P[:, 1]) * smooth(.875, .835, P[:, 2])) * (1 - .22 * smooth(.880, .905, P[:, 2]) * smooth(-.02, -.09, P[:, 1])) * (1 - .52 * smooth(.012, .0, line(P)) - .30 * smooth(.895, .855, P[:, 2]) * (1 - .3 * smooth(.012, .0, line(P))))        # short hair needs roots closer together
def scatter(V, N, faces, mask, space, edge, n=2900, seed=7):
    """evenly spread points on part of a surface, with its direction"""
    from scipy.spatial import cKDTree
    rng = np.random.default_rng(seed); T = np.array([(f[0], f[k], f[k + 1]) for f in faces for k in range(1, len(f) - 1)]); ar = np.linalg.norm(np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]), axis=1); k = rng.choice(len(T), 60000, p=ar / ar.sum()); w = rng.dirichlet((1, 1, 1), 60000); P = (V[T[k]] * w[..., None]).sum(1); Q = (N[T[k]] * w[..., None]).sum(1); ok = mask(P); P, Q = P[ok], Q[ok]; rho = space(P); Q /= np.linalg.norm(Q, axis=1, keepdims=True); lo, hi = .001, .02
    for _ in range(14):                                                          # the spacing that gives about n points
        r = (lo + hi) / 2; t = cKDTree(P); free = np.ones(len(P), bool); keep = []
        for i in range(len(P)):
            if free[i]: keep.append(i); free[t.query_ball_point(P[i], r * rho[i])] = False
            if len(keep) > n * 1.6: break
        lo, hi = (r, hi) if len(keep) > n else (lo, r)
    keep = np.array(keep); keep = keep[rng.random(len(keep)) < .22 + .78 * smooth(.0, .0080, edge(P[keep]))]        # thins out over the last eight millimetres
    return P[keep], Q[keep]
def dome(P, top, y0, eye, k=1.):
    """the crown of a full head of hair: everything on it stands up to two and a half centimetres higher than the skull, nothing at the hairline"""
    P = P.copy(); P[..., 2] += k * .0220 * np.exp(-((P[..., 0] / .064) ** 2 + ((P[..., 1] - y0 + .006) / .082) ** 2) ** 1.4) * smooth(eye + (top - eye) * .55, top - .012, P[..., 2]); return P
def mop(H, pts, nrm, line, top, y0, eye, seed=5, loose=46, fringe=190):
    """H: what the hair rests on, head, neck and shoulders. Returns verts, faces, uv, uv1, which card each face belongs to, and the strand direction at every vertex"""
    from mane import flow, gather, curl, unit; from scipy.spatial import cKDTree
    rng = np.random.default_rng(seed); X = np.array; m0 = len(pts); ft = np.nonzero((pts[:, 1] < y0 - .060) & (line(pts) < .030) & (pts[:, 2] > eye + .055))[0]; k_ = rng.choice(ft, fringe); pts = np.concatenate([pts, pts[k_] + np.cross(nrm[k_], rng.normal(size=(fringe, 3))) * .0035]); nrm = np.concatenate([nrm, nrm[k_]]); own = np.arange(len(pts)) >= m0; m0 = len(pts); low = np.nonzero(pts[:, 2] < eye + (top - eye) * .80)[0]; fl = rng.choice(low, loose, replace=False); own = np.r_[own, np.zeros(loose, bool)]; p, n = np.concatenate([pts, pts[fl]]), np.concatenate([nrm, nrm[fl]]); m = len(p); fly = np.arange(m) >= m0; e = line(p); hh = top - eye; SEG = 8
    # every lock has its own direction, length and height: neighbours overlap instead of lying side by side
    g0 = rng.choice(m0, 132, replace=False); lk = cKDTree(p[g0]).query(p)[1]; cd = (rng.normal(size=(132, 3)) * [.30, .20, .14])[lk]; cl = rng.uniform(.74, 1.14, 132)[lk]; ch = rng.random(132)[lk]; fr = rng.random(132)[lk]
    up_ = smooth(eye + hh * .30, eye + hh * .88, p[:, 2]); x = p[:, 0] - .022 + .046 * (rng.random(132)[lk] - .5); cross = (rng.random(132)[lk] < .16) & (up_ > .5) & (p[:, 1] > y0 - .062); sg = np.where((x > 0) ^ cross, 1., -1.); sd = sg * smooth(0, .016, np.abs(x)); up = up_; f = smooth(y0 + .0, y0 - .085, p[:, 1]); bk = smooth(y0 - .01, y0 + .06, p[:, 1]); edge = smooth(.014, .0, e)
    fall = own | (f > .55) * (fr < .16) * (up > .25)                                      # some of the front locks fall over the forehead, the rest go back over the head
    side = (1 - up) * (1 - bk); a = np.stack([sd * (.50 + .36 * f) * (1 - .5 * bk), .80 - .62 * f * (fr < .72) - .55 * side * (fr < .6), -.18 - .60 * (1 - up) - .5 * side], 1); a[fall] = np.stack([sd * .55, -.55 + 0 * x, -.25 + 0 * x], 1)[fall]; a = unit(a + cd * np.where(own, .7, 1)[:, None] + rng.normal(size=(m, 3)) * np.where(own, .22, 0)[:, None]); a = unit(a - n * (a * n).sum(1, keepdims=True))
    L = (.112 + .062 * up + .014 * bk * (1 - up)) * cl * rng.uniform(.84, 1.08, m) * (1 - .10 * edge); L = np.where(fall, np.minimum(L * .62, np.maximum(.022, (p[:, 2] - eye - .022) * 1.2)) * np.where(own, rng.uniform(.55, 1.1, m), 1), L); L *= np.where(fly, rng.uniform(.7, 1.12, m), 1); L = np.minimum(L, np.maximum(.045, p[:, 2] - (eye - .152)) + .075 * up + .010)
    lift = .0026 + (.0056 + .0160 * up) * (.25 + .75 * ch) * rng.uniform(.55, 1., m) * (1 - .55 * edge) + .0025 * fly + .004 * cross; d = unit(a + n * ((.62 * up * (.4 + .6 * f) + .16) * rng.uniform(.7, 1.3, m) * (1 - .3 * edge))[:, None])
    # over the ears and at the temples a lock keeps to the head, below them it hangs free
    def pull(c, d, u, g):
        face = smooth(.062, .046, np.abs(c[:, 0])) * smooth(y0 - .05, y0 - .085, c[:, 1]) * smooth(eye + hh * .52, eye + hh * .30, c[:, 2]); out = c - X([0, y0 + .01, 0]); out[:, 2] = 0; out = unit(out); flick = float(smooth(.55, 1., np.float64(u)))
        return np.stack([sg * face * 1.3, .05 + .9 * face, -.42 - .30 * u + 0 * x], 1) + out * (flick * (.26 * ch - .08))[:, None] - g * (np.clip((H.dist(c, 8)[0] - lift * 1.15) / .012, 0, 1.4) * smooth(eye - .020, eye + .030, c[:, 2]) * smooth(.040, .066, np.abs(c[:, 0])))[:, None]
    P, S = flow(H, p - n * .0008, n, d, L, SEG, lambda u: lift * smooth(0, .28, np.array(u)) + .0015, pull, rng=rng, jit=.030, tw=.55)
    def bend(w, r): return lambda G: curl(G, unit(np.cross(unit(np.gradient(G, axis=1)), [0, 1., .2])), r * rng.uniform(.5, 1.6, len(G)), rng.uniform(.6, w, len(G)), rng, .5)[0]
    Q = gather(P[:m0], p[:m0], 260, rng, .60, bend(1.2, .0030), .30, .03); u = np.linspace(0, 1, SEG); far = np.linalg.norm(p[:m0] - p[g0][lk[:m0]], axis=1); w = (.86 * smooth(.05, .62, u))[None, :, None] * np.where(own[:m0], .35, 1)[:, None, None] * smooth(.05, .02, far)[:, None, None]; G = P[g0] + (bend(1.7, .0125)(P[g0]) - P[g0]) * (1 - .55 * up[g0])[:, None, None]; Q = Q * (1 - w) + (G[lk[:m0]] + (Q[:, :1] - P[g0][lk[:m0]][:, :1]) * .20) * w; P = np.concatenate([Q, P[m0:]]); tw = rng.normal(size=m) * .30
    # pulled together, a lock can end up inside the head: out again
    for _ in range(2):
        for k in range(1, SEG): dd, near = H.dist(P[:, k], 8); g = H.N[H.t.query(P[:, k])[1]]; P[:, k] -= g * (np.clip(dd - (.0075 + .0070 * ch), 0, .05) * smooth(eye + hh * .45, eye + hh * .75, P[:, k, 2]))[:, None] * (near < .08)[:, None]; P[:, k] += g * np.clip(.0022 + lift * .45 * smooth(0, .3, u[k]) + .0070 * smooth(.030, .014, np.abs(P[:, k, 2] - eye - .008)) * smooth(.050, .066, np.abs(P[:, k, 0])) - dd, 0, .05)[:, None] * (near < .08)[:, None]
    P = dome(P, top, y0, eye, .84 + .16 * smooth(0, .25, u)[None] * (.6 + .8 * ch[:, None]))
    for _ in range(2): P[:, 1:-1] = (P[:, :-2] + 2 * P[:, 1:-1] + P[:, 2:]) / 4
    T = unit(np.gradient(P, axis=1)); W0 = np.where(fly, rng.uniform(.0007, .0014, m), rng.uniform(.0038, .0066, m) * (1 - .22 * up) * (1 - .66 * edge) * np.where(own, rng.uniform(.30, .62, m) / (1 - .55 * edge), 1)); W = W0[:, None] * np.interp(u, [0, .25, .6, .85, 1], [.70, 1, .86, .46, .06])[None]
    a0 = rng.uniform(0, .32, m); a1 = a0 + np.where(fly, .07, rng.uniform(.46, .68, m)); col = rng.integers(0, 4, m); V = np.stack([P - S * W[..., None], P + S * W[..., None]], 2).reshape(-1, 3); uv = np.stack([np.stack([np.repeat(((col + q) / 4)[:, None], SEG, 1), np.repeat(u[None], m, 0) * np.where(fly, .90, rng.uniform(.50, .70, m))[:, None]], 2) for q in (a0, a1)], 2).reshape(-1, 2)
    soft = L[:, None] * u[None] ** 1.5 * (np.where(fly, 1.25, .55 + .35 * up) * np.where(fall, .15, 1))[:, None]; uv1 = np.repeat(np.stack([soft, np.repeat(((lk * 7 % 40 + rng.random(m) * .98) / 40)[:, None], SEG, 1)], 2)[:, :, None], 2, 2).reshape(-1, 2); b = np.arange(m)[:, None] * SEG * 2 + np.arange(SEG - 1)[None] * 2; F = np.stack([b, b + 1, b + 3, b + 2], 2).reshape(-1, 4)
    return V, [tuple(map(int, q)) for q in F], uv, uv1, np.repeat(np.arange(m), SEG - 1), np.repeat(T[:, :, None], 2, 2).reshape(-1, 3)

def whiskers(points, normals, length, width, down, seed=4, rough=.16, short=False, curl=None):
    """single hairs: eyebrows, beard, lashes, the soft edge of the hair. down(P, N): the way they lie. short: one tapered triangle each. curl: how far the tip turns up or down on its own side"""
    rng = np.random.default_rng(seed); vs, fs, root, tan = [], [], [], []; length = np.broadcast_to(length, len(points))
    for i, (p, n) in enumerate(zip(points, normals)):
        d = down(p, n); d = np.array(d, float) if curl else d - n * (d @ n); d = nu(nu(d) + n * rng.uniform(.25, .75) * (0 if curl else min(1, rough / .16)) + rng.normal(size=3) * rough); L = length[i] * rng.uniform(.6, 1.25); sd = nu(np.cross(d, [0, 0, 1.] if curl else n)) * width / 2; b = len(vs); q = nu(d + np.array([0, 0, -.35 if not curl else curl * (1 if d[2] > -.12 else -.6)]))
        if short: vs += [p - sd, p + sd, p + d * L * .6 + q * L * .4]; fs += [(b, b + 1, b + 2)]; root += [i] * 3; tan += [d] * 3; continue
        vs += [p - sd, p + sd, p + d * L * .55 + sd * .7, p + d * L * .55 - sd * .7, p + d * L * .55 + q * L * .45]; fs += [(b, b + 1, b + 2, b + 3), (b + 3, b + 2, b + 4)]; root += [i] * 5; tan += [d] * 5
    return np.array(vs), fs, np.array(root), np.array(tan)

def strands(size=1024):
    """red: how solid, green: light and dark strands, blue: a smooth value to vary the colour. Four different locks side by side; v runs from root to tip"""
    rng = np.random.default_rng(9); W = size; R = np.zeros((size, W)); G = np.zeros((size, W)) + .5; B = np.zeros((size, W)); v = np.linspace(0, 1, size); c = W // 4
    for l in range(4):
        x = np.arange(c) / c
        # strands gather in small tufts that end at different lengths, so a lock still has a torn, fibrous tip when it is only a few pixels wide
        tc = (np.arange(8) + rng.uniform(.25, .75, 8)) / 8; te, tt, tw_ = rng.permutation(np.linspace(.48, 1., 8)), rng.uniform(.45, 1., 8), rng.uniform(.35, .85, 8)
        for s in range(170):
            st_ = .13 * rng.random() ** 1.5; r = .03 + .94 * rng.random(); g = np.argmin(np.abs(tc - r)); end = te[g] * (1 - .30 * rng.random() ** 1.6); ph, am = rng.uniform(0, 6.3), rng.uniform(.003, .018); th = rng.choice([rng.uniform(.0016, .0028), rng.uniform(.0030, .0052)], p=[.7, .3]); tone = np.clip(tt[g] * rng.uniform(.62, 1.1), .15, 1); cx = r + (tc[g] - r) * tw_[g] * v ** 1.6 + am * np.sin(ph + v * rng.uniform(3, 8)) * v; w = th * np.clip((end - v) / .50, 0, 1) ** .7 * np.clip((v - st_) / .03, 0, 1)
            d = np.abs(x[None] - cx[:, None]); a = np.clip((w[:, None] - d) / .0024 + .5, 0, 1) * np.clip(w[:, None] / .0011, 0, 1); q = slice(l * c, l * c + c); G[:, q] = G[:, q] * (1 - a) + (tone * (1 - .45 * (d / np.maximum(w[:, None], 1e-4)) ** 2)) * a; R[:, q] = np.maximum(R[:, q], a); B[:, q] = B[:, q] * (1 - a) + rng.random() * a
    return Image.fromarray((np.clip(np.stack([R, G, B], 2), 0, 1) * 255).astype(np.uint8))

# ---------- ink
def font(path, s): return ImageFont.truetype(path, s)
def sleeve(FONT, w=2048, h=1536, seed=3):
    """a full blackwork sleeve, unrolled: x goes round the arm (wraps), y from the shoulder (0) to the wrist (1)"""
    im = Image.new('L', (w, h), 0); d = ImageDraw.Draw(im); rng = np.random.default_rng(seed); X = lambda x: x * w; Y = lambda y: y * h
    def wrap(f):
        for o in (-w, 0, w): f(o)
    # shoulder: a rising sun with rays over the outside of the arm
    cx, cy = .5, .185; r = .085 * w
    for k in range(40):
        a = k / 40 * 2 * np.pi; r1, r2 = r * 1.18, r * (1.62 if k % 2 else 2.05); s = .035
        d.polygon([(X(cx) + np.cos(a - s) * r1, Y(cy) + np.sin(a - s) * r1), (X(cx) + np.cos(a) * r2, Y(cy) + np.sin(a) * r2), (X(cx) + np.cos(a + s) * r1, Y(cy) + np.sin(a + s) * r1)], fill=255)
    d.ellipse([X(cx) - r, Y(cy) - r, X(cx) + r, Y(cy) + r], outline=255, width=9); d.ellipse([X(cx) - r * .80, Y(cy) - r * .80, X(cx) + r * .80, Y(cy) + r * .80], fill=235)
    for k in range(5): yy = Y(cy) + r * (.05 + .16 * k); d.rectangle([X(cx) - r, yy, X(cx) + r, yy + 3 + k * 3.2], fill=0)
    # waves: overlapping scales down to the elbow, heavier towards the top
    n = 12; R = w / n / 2 * 1.02
    for row in range(9):
        yy = .325 * h + row * R * .62
        for k in range(-1, n + 1):
            xx = (k + .5 * (row % 2) + .5) * w / n
            for j, q in enumerate((1, .78, .56, .34)): d.ellipse([xx - R * q, yy - R * q, xx + R * q, yy + R * q], fill=0 if j else 0, outline=255, width=[11, 8, 6, 5][j])
            d.ellipse([xx - R * .15, yy - R * .15, xx + R * .15, yy + R * .15], fill=255)
    d.rectangle([0, .325 * h + 9 * R * .62 - 8, w, h], fill=0); y0 = .325 + 9 * R * .62 / h
    d.rectangle([0, Y(y0), w, Y(y0 + .018)], fill=255); d.rectangle([0, Y(y0 + .026), w, Y(y0 + .031)], fill=255)
    # forearm: triangles, a compass rose, dots, and two solid bands at the wrist
    m = 18; ya, yb = y0 + .045, y0 + .095
    for k in range(m): d.polygon([(X(k / m), Y(yb)), (X((k + 1) / m), Y(yb)), (X((k + .5) / m), Y(ya))], fill=255); d.polygon([(X((k + .22) / m), Y(yb + .006)), (X((k + .78) / m), Y(yb + .006)), (X((k + .5) / m), Y(yb + .030))], outline=255, width=4)
    cy = (y0 + .13 + .86) / 2; cr = .078 * w
    for cx in (.5, 1.0, 0.0):
        for k in range(16):
            a = k / 16 * 2 * np.pi; L = cr * (1 if k % 4 == 0 else .72 if k % 2 == 0 else .42); b = .11
            d.polygon([(X(cx), Y(cy)), (X(cx) + np.cos(a - b) * L * .34, Y(cy) + np.sin(a - b) * L * .34), (X(cx) + np.cos(a) * L, Y(cy) + np.sin(a) * L)], fill=255); d.line([(X(cx), Y(cy)), (X(cx) + np.cos(a) * L, Y(cy) + np.sin(a) * L), (X(cx) + np.cos(a + b) * L * .34, Y(cy) + np.sin(a + b) * L * .34)], fill=255, width=4)
        d.ellipse([X(cx) - cr * .55, Y(cy) - cr * .55, X(cx) + cr * .55, Y(cy) + cr * .55], outline=255, width=6)
    for k in range(900):
        xx, yy = rng.random(), rng.uniform(y0 + .135, .855); dd = min(abs(xx - .5), abs(xx), abs(xx - 1)) * w; e = np.hypot(dd, (yy - cy) * h) / cr
        if e > 1.08 and rng.random() < np.exp(-(e - 1.08) * 1.4): s = rng.uniform(2, 5.5); d.ellipse([X(xx) - s, Y(yy) - s, X(xx) + s, Y(yy) + s], fill=255)
    d.rectangle([0, Y(.875), w, Y(.918)], fill=255); d.rectangle([0, Y(.930), w, Y(.938)], fill=255)
    return np.asarray(im, np.float32) / 255
def coords(FONT, w=1200, h=300):
    im = Image.new('L', (w, h), 0); d = ImageDraw.Draw(im); f = font(FONT, 128); d.text((w / 2, 95), '36.0°N 5.6°W', fill=255, font=f, anchor='mm')
    x = np.linspace(40, w - 40, 240)
    for k in range(3): d.line([(a, 205 + k * 30 + 13 * np.sin(a / 36 + k * .9)) for a in x], fill=255, width=9 - 2 * k)
    return np.asarray(im, np.float32) / 255

def kite_ink(w=500):
    im = Image.new('L', (w, w), 0); d = ImageDraw.Draw(im); a = np.linspace(-1.15, 1.15, 60); o = [(w * .5 + np.sin(q) * w * .40, w * .46 - np.cos(q) * w * .30) for q in a]; i = [(w * .5 + np.sin(q) * w * .31, w * .46 - np.cos(q) * w * .15) for q in a[::-1]]; d.polygon(o + i, fill=255)
    for q in (-.6, -.2, .2, .6): d.line([(w * .5 + np.sin(q) * w * .42, w * .46 - np.cos(q) * w * .31), (w * .5 + np.sin(q) * w * .29, w * .46 - np.cos(q) * w * .13)], fill=0, width=7)
    for q in (0, -1): d.line([o[q], (w * .5, w * .80)], fill=255, width=6)
    for k in range(2): d.line([(x, w * (.86 + .06 * k) + 9 * np.sin(x / 26 + k)) for x in np.linspace(w * .2, w * .8, 90)], fill=255, width=8)
    return np.asarray(im, np.float32) / 255

# ---------- the print on the shorts: palm fronds and flowers, two layers
def print_(w=1536, seed=11):
    """a square tile that repeats. 0: background, 1: large dark leaves, 2: light leaves, 3: flowers. Returns three masks"""
    rng = np.random.default_rng(seed); out = []
    def frond(d, x, y, a, L, fill):
        c = [(0., 0.)]; h = a; pts = []
        for k in range(26): t = k / 25; h += .030 * np.sign(np.sin(a * 3) or 1); x1, y1 = c[-1]; c.append((x1 + np.cos(h) * L / 25, y1 + np.sin(h) * L / 25)); pts.append((c[-1], h, t))
        for (px, py), hh, t in pts:
            l = L * .46 * np.sin(np.pi * min(1, .10 + t * .90)) ** .7
            for s in (-1, 1):
                b = hh + s * (1.05 - .55 * t); ex, ey = px + np.cos(b) * l, py + np.sin(b) * l; nx, ny = -np.sin(b) * L * .020, np.cos(b) * L * .020; mx, my = px + np.cos(b) * l * .45, py + np.sin(b) * l * .45
                for ox in (-w, 0, w):
                    for oy in (-w, 0, w): d.polygon([(x + px + ox, y + py + oy), (x + mx + nx + ox, y + my + ny + oy), (x + ex + ox, y + ey + oy), (x + mx - nx + ox, y + my - ny + oy)], fill=fill)
    def flower(d, x, y, r, a, fill, hole):
        for ox in (-w, 0, w):
            for oy in (-w, 0, w):
                for k in range(5):
                    b = a + k * 2 * np.pi / 5; px, py = x + ox + np.cos(b) * r * .56, y + oy + np.sin(b) * r * .56; d.ellipse([px - r * .47, py - r * .47, px + r * .47, py + r * .47], fill=fill)
                for k in range(5): b = a + (k + .5) * 2 * np.pi / 5; d.line([(x + ox, y + oy), (x + ox + np.cos(b) * r * .95, y + oy + np.sin(b) * r * .95)], fill=hole, width=int(r * .07))
                b = a + .5; d.line([(x + ox, y + oy), (x + ox + np.cos(b) * r * .75, y + oy + np.sin(b) * r * .75)], fill=hole, width=int(r * .10))
    A, B, F = [Image.new('L', (w, w), 0) for _ in range(3)]; dA, dB, dF = [ImageDraw.Draw(q) for q in (A, B, F)]
    for i, (x, y) in enumerate([(.12, .15), (.62, .08), (.38, .48), (.88, .55), (.15, .82), (.65, .88)]): frond(dA, x * w, y * w, i * 1.9 + .6, w * .44, 255)
    for i, (x, y) in enumerate([(.36, .18), (.86, .26), (.10, .52), (.60, .62), (.40, .84), (.92, .86)]): frond(dB, x * w, y * w, i * 2.3 + 2., w * .27, 255)
    for i, (x, y) in enumerate([(.24, .34), (.74, .40), (.48, .72), (.02, .02)]): flower(dF, x * w, y * w, w * .085, i * 1.1, 255, 0)
    return [np.asarray(q, np.float32) / 255 for q in (A, B, F)]
def tile(M, u, v): h, w = M.shape; return M[(np.floor(v * h).astype(int) % h), (np.floor(u * w).astype(int) % w)]

# ---------- sunglasses for the people on the beach: the rider's shape, lighter
def sunglasses(make, face_pts, ez, ear_y, half_w):
    """returns meshes: frame with lenses, and the two arms. face_pts: points of the face around the eyes"""
    from skimage.measure import marching_cubes
    B = 5.2; gy = (face_pts[:, 1] - B * face_pts[:, 0] ** 2 + np.where((np.abs(face_pts[:, 0]) < .012) & (face_pts[:, 2] < ez + .004), .02, 0)).min() - .004; h = .0016
    def lens(x, z, g=0.): u = np.abs(x) - .0338; v = z - .0008 - .085 * u; a, b = .0262 + g, .0198 + g; return ((np.abs(u / a) ** 3 + np.abs(v / b) ** 3 + 1e-9) ** (1 / 3) - 1) * .0205
    X, Y, Z = np.meshgrid(np.arange(-.074, .074, h), np.arange(-.006, .0065, h * .7), np.arange(-.027, .029, h), indexing='ij'); rim = np.minimum(np.minimum(lens(X, Z, .0042), np.maximum(np.abs(X) - .0105, np.abs(Z - .0085 + 30 * X * X) - .0038)), np.maximum(np.maximum(np.abs(X) - .0695, .050 - np.abs(X)), np.abs(Z - .0105) - .0055)); thick = np.where(lens(X, Z, -.0004) < 0, .0008, .0021)
    v, f, _, _ = marching_cubes(np.maximum(rim, np.abs(Y) - thick), 0, spacing=(h, h * .7, h)); v += [-.074, -.006, -.027]; v[:, 1] += gy + B * v[:, 0] ** 2; v[:, 2] += ez - .0015; out = [make('glasses', v, f[:, ::-1].tolist())]
    for sx in (1, -1):
        x0, y0, z0 = .0688, gy + B * .0688 ** 2, ez + .009; P = [(sx * (x0 + (half_w - x0) * smooth(0, 1, np.float64(u))), y0 + (ear_y - y0) * u, z0 - .0015 * u) for u in np.linspace(0, 1, 6)] + [(sx * (half_w - .002), ear_y + .014, z0 - .018), (sx * (half_w - .003), ear_y + .017, z0 - .032)]; vs, fs = [], []
        for p in P: vs += [(p[0] - .0016, p[1], p[2] - .004), (p[0] + .0016, p[1], p[2] - .004), (p[0] + .0016, p[1], p[2] + .004), (p[0] - .0016, p[1], p[2] + .004)]
        for k in range(len(P) - 1):
            for j in range(4): fs.append([k * 4 + j, k * 4 + (j + 1) % 4, (k + 1) * 4 + (j + 1) % 4, (k + 1) * 4 + j])
        out.append(make('arm', vs, fs))
    return out
