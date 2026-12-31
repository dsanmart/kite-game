"""The rider's face, taken from real people: shape and expressions of USC's ICT-FaceKit (light stage scans, MIT licence, see CREDITS.md), laid over the MakeHuman head.
   No new mesh: every point of our face is tied to a place on the scanned surface, takes its position from a mix of the scanned identities and its movement from the scanned expressions.
   scan = Scan(kit, V, faces, groups); V = scan.shape(WHO); FACE, LIGHT = scan.expressions(FACES); maps = scan.relief(texture size, vt, V)        that is all rider.py does with it
   The kit is not in this repository: github.com/ICT-VGL/ICT-FaceKit, in <makehuman data dir>/../ict/kit or wherever SCAN_KIT says. SCAN_CACHE: where to keep the numbers read from it"""
import os, glob, numpy as np
from collections import defaultdict
from scipy.spatial import cKDTree
from scipy import sparse
from scipy.sparse.linalg import splu
from tex import smooth
LM = np.array([1225, 1888, 1052, 367, 1719, 1722, 2199, 1447, 966, 3661, 4390, 3927, 3924, 2608, 3272, 4088, 3443, 268, 493, 1914, 2044, 1401, 3615, 4240, 4114, 2734, 2509, 978, 4527, 4942, 4857, 1140, 2075, 1147, 4269, 3360, 1507, 1542, 1537, 1528, 1518, 1511, 3742, 3751, 3756, 3721, 3725, 3732, 5708, 5695, 2081, 0, 4275, 6200, 6213, 6346, 6461, 5518, 5957, 5841, 5702, 5711, 5533, 6216, 6207, 6470, 5517, 5966])   # the 68 landmarks of the kit
SKIN = 11144            # polygons of face, head and neck come first in the kit, 9230 of them the face itself
BORDER, UPPER, LOWER, LIDS = (455, 7214), (474, 7229), (493, 7242), (11465, 11466)      # edges of our mesh: on the border of the lips, along the upper and the lower side of their parting, along the lids of his left eye
def zup(a): return np.stack([a[..., 0], -a[..., 2], a[..., 1]], -1) / 100       # the kit: centimetres, y up
def read(kit):
    """neutral head, its polygons, 100 identity shapes and the expressions, from the text files. Kept as one file next to the kit for the next build"""
    keep = os.environ.get('SCAN_CACHE') or os.path.join(os.path.dirname(os.path.abspath(kit.rstrip('/'))), 'scan_cache.npz')
    if not os.path.exists(keep):
        D = kit + '/FaceXModel/'; rd = lambda p: np.array([l.split()[1:4] for l in open(p) if l.startswith('v ')], np.float32); N = rd(D + 'generic_neutral_mesh.obj'); F = [[int(a.split('/')[0]) - 1 for a in l.split()[1:]] for l in open(D + 'generic_neutral_mesh.obj') if l.startswith('f ')]; F = np.array([f + [-1] * (4 - len(f)) for f in F])
        ex = sorted(os.path.basename(p)[:-4] for p in glob.glob(D + '*.obj')); ex = [n for n in ex if n[0].islower() and not n.startswith(('identity', 'generic'))]; np.savez(keep, N=N, F=F, ID=np.array([rd(f'{D}identity{k:03d}.obj') - N for k in range(100)]), EN=np.array(ex), EX=np.array([rd(D + n + '.obj') - N for n in ex]))
    return np.load(keep)
def fan(fs): return np.array([(f[0], f[k], f[k + 1]) for f in fs for k in range(1, len(f) - 1)])
def normals(V, T):
    n = np.zeros_like(V, dtype=float); c = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]]); [np.add.at(n, T[:, k], c) for k in range(3)]; return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
class Net:              # who is next to whom on a mesh
    def __init__(s, F):
        s.F = F; s.nb, s.vf = defaultdict(set), defaultdict(set)
        for k, f in enumerate(F):
            for a, b in zip(f, f[1:] + f[:1]): s.nb[a].add(b); s.nb[b].add(a); s.vf[a].add(k)
    def ring(s, a, b):  # follow a line of the mesh straight on until it closes
        L = [a, b]
        while 1:
            p, c = L[-2:]; o = [x for x in s.nb[c] if x != p and not s.vf[x] & s.vf[p] & s.vf[c]]
            if len(s.nb[c]) != 4 or len(o) != 1 or o[0] == a: return L
            L.append(o[0])
    def path(s, V, stops):          # the shortest way along the edges through some points
        import heapq; out = [stops[0]]
        for a, b in zip(stops, stops[1:]):
            D, P, H = {a: 0}, {}, [(0, a)]
            while H:
                d, i = heapq.heappop(H)
                if i == b: break
                for j in s.nb[i]:
                    e = d + np.linalg.norm(V[i] - V[j])
                    if e < D.get(j, 9e9): D[j] = e; P[j] = i; heapq.heappush(H, (e, j))
            L = [b]
            while L[-1] != a: L.append(P[L[-1]])
            out += L[::-1][1:]
        return out
def along(P, n=None, t=None):       # a line of points at even steps, or at given fractions of its length
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; d /= d[-1]; t = np.linspace(0, 1, n) if t is None else t; return np.stack([np.interp(t, d, P[:, k]) for k in range(3)], 1)
def frac(P): d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]; return d / d[-1]
class Surface:          # the nearest place on a triangle mesh: which triangle and where in it
    def __init__(s, V, T): s.V, s.T = V, T; s.n = normals(V, T); s.at = defaultdict(list); [s.at[a].append(k) for k, t in enumerate(T) for a in t]; s.ok = np.unique(T); s.t = cKDTree(V[s.ok])
    def near(s, P, N=None, k=5):
        _, I = s.t.query(P, k); out = []
        for q, (p, ii) in enumerate(zip(P, I)):
            c = sorted({t for i in ii for t in s.at[s.ok[i]]}); A, B, C = s.V[s.T[c, 0]], s.V[s.T[c, 1]], s.V[s.T[c, 2]]; w = bary(p, A, B, C); d = np.linalg.norm(A * w[:, :1] + B * w[:, 1:2] + C * w[:, 2:] - p, axis=1)
            if N is not None: n = (s.n[s.T[c]] * w[..., None]).sum(1); d = d + .012 * np.maximum(0, .55 - n @ N[q])
            j = np.argmin(d); out.append((c[j], *w[j], d[j]))
        o = np.array(out); return o[:, 0].astype(int), o[:, 1:4], o[:, 4]
    def get(s, A, t, w): return (A[s.T[t]] * w[..., None]).sum(1)
def bary(p, A, B, C):   # nearest point of each triangle to p, as weights
    ab, ac, ap = B - A, C - A, p - A; d1, d2 = (ab * ap).sum(1), (ac * ap).sum(1); a, b, c = (ab * ab).sum(1), (ab * ac).sum(1), (ac * ac).sum(1); de = a * c - b * b + 1e-20; v, w = (c * d1 - b * d2) / de, (a * d2 - b * d1) / de; W = np.stack([1 - v - w, v, w], 1); bad = (W < 0).any(1)
    if bad.any():
        best = np.full(len(A), 9e9)
        for i, j, X, Y in ((0, 1, A, B), (0, 2, A, C), (1, 2, B, C)):
            e = Y - X; t = np.clip(((p - X) * e).sum(1) / ((e * e).sum(1) + 1e-20), 0, 1); d = np.linalg.norm(X + e * t[:, None] - p, axis=1); m = bad & (d < best); best[m] = d[m]; Z = np.zeros((m.sum(), 3)); Z[:, i], Z[:, j] = 1 - t[m], t[m]; W[m] = Z
    return W

class Scan:
    def __init__(s, kit, V, faces, groups):
        """V: all points of the MakeHuman figure, metres, z up"""
        K = read(kit); s.V0 = V.copy(); s.UVF = [faces[f] for f in groups['body']]; s.F = [faces[f][0] for f in groups['body']]; s.T = fan(s.F); s.net = Net(s.F); L1 = s.net.ring(*LIDS); s.lid = {1: np.array(L1), -1: np.array([np.argmin(((V - V[i] * [-1, 1, 1]) ** 2).sum(1)) for i in L1])}; s.names = list(K['EN']); s.eyes = {sx: sorted({i for f in groups[g] for i in faces[f][0]}) for sx, g in ((1, 'helper-l-eye'), (-1, 'helper-r-eye'))}
        s.teeth = {n: sorted({i for f in groups['helper-' + n] for i in faces[f][0]}) for n in ('upper-teeth', 'lower-teeth', 'tongue')}
        KF = [[a for a in f if a >= 0] for f in K['F'][:SKIN].tolist()]; s.KN = Net(KF[:9230]); s.KT = fan(KF); s.B, s.ID, s.EX = zup(K['N']), zup(K['ID']), zup(K['EX']); s.KF = KF; s.fit()
    # ---------- which place on the scan belongs to each of our points
    def lines(s):       # matching lines on both faces: lids, border and parting of the lips. Pairs (our points, places on the scan)
        V, B, a, b = s.V0, s.B, [], []; far = lambda L: int(np.argmax(V[L][:, 0])); add = lambda i, P: (a.extend(i), b.extend(P))
        for ed, up, stops in ((BORDER, 1, (51, 52, 53, 54)), (BORDER, 0, (57, 56, 55, 54)), (UPPER, 1, (62, 63, 64)), (LOWER, 0, (66, 65, 64))):
            R = s.net.ring(*ed)
            for sx in (1, -1): h = s.half(R, sx, up); mir = {48: 54, 49: 53, 50: 52, 54: 48, 53: 49, 52: 50, 55: 59, 56: 58, 63: 61, 64: 60, 65: 67}; st = [k if sx > 0 else mir.get(k, k) for k in stops]; L = s.KN.path(B, [int(LM[k]) for k in st]); add(h, along(B[L], t=frac(V[h])))
        for sx, st in ((1, (42, 43, 44, 45, 46, 47, 42)), (-1, (39, 38, 37, 36, 41, 40, 39))):
            R = np.array(s.lid[sx]); R = R[np.argsort(-np.arctan2(*(V[R] - V[R].mean(0))[:, [2, 0]].T * np.array([[2.4], [sx]])))]; x = V[R][:, 0] * sx; i0, i1 = np.argmin(x), np.argmax(x); R = np.roll(R, -i0); i1 = (i1 - i0) % len(R)
            for part, tr in ((R[:i1 + 1], st[:4]), (np.r_[R[i1:], R[:1]], st[3:])): L = s.KN.path(B, [int(LM[k]) for k in tr]); add(part, along(B[L], t=frac(V[part])))
        return a, b
    def half(s, L, sx, up):    # from the middle of the mouth to a corner
        V = s.V0; L = np.array(L); X = V[L][:, 0] * sx; c = np.argmax(X); m = [k for k in range(len(L)) if abs(X[k]) < 1e-5]; m = max(m, key=lambda k: V[L[k]][2]) if up else min(m, key=lambda k: V[L[k]][2]); n = len(L); f = (c - m) % n; g = (m - c) % n; q = [(m + k) % n for k in range(f + 1)] if f < g else [(m - k) % n for k in range(g + 1)]; return L[q]
    def marks(s):       # single points, by the same rule on both heads
        def mid(P, ids):
            M = np.array([i for i in ids if abs(P[i, 0]) < 2e-4]); q = P[M]; pick = lambda m, f: int(M[m][f(q[m])]); tip = pick(q[:, 1] < q[:, 1].min() + 1e-6, lambda r: 0); z = P[tip, 2]; face = q[:, 1] < P[tip, 1] + .045
            sel = pick(face & (q[:, 2] > z + .025) & (q[:, 2] < z + .058), lambda r: np.argmax(r[:, 1])); gl = pick(face & (q[:, 2] > P[sel, 2] + .008) & (q[:, 2] < P[sel, 2] + .035), lambda r: np.argmin(r[:, 1])); return tip, sel, gl
        A, C = s.V0, s.B; ha = [i for f in s.F for i in f if A[i, 2] > .70]; hc = [i for f in s.KF[:9230] for i in f]; a, c = mid(A, set(ha)), mid(C, set(hc)); near = lambda P, ids, q: int(np.array(ids)[np.argmin(np.linalg.norm(P[ids] - q, axis=1))]); ha, hc = sorted(set(ha)), sorted(set(hc)); out = list(zip(a, c))
        for x, y in (((0, -.1573, .7218), (0, -.1105, -.060)), ((0, -.150, .7035), (0, -.098, -.0775)), ((0, -.1519, .7697), (0, -.1035, -.0105)), *[p for sx in (1, -1) for p in (((sx * .0165, -.152, .7815), (sx * .0185, -.106, .0005)), ((sx * .0700, -.062, .803), (sx * .0785, -.018, .016)), ((sx * .058, -.075, .735), (sx * .062, -.030, -.045)))]): out.append((near(A, ha, np.array(x)), near(C, hc, np.array(y))))
        return [i for i, _ in out], [C[j] for _, j in out]
    def fit(s):
        V, B = s.V0, s.B; a, b = s.lines(); la, lb = s.marks(); A, P = np.array(a + la), np.array(b + lb); u, k = np.unique(A, return_index=True); A, P = u, P[k]
        # a first smooth warp through the matching lines, then the skin settles onto the scan
        r = lambda X, Y: np.linalg.norm(X[:, None] - Y[None], axis=2); n = len(A); one = np.c_[np.ones(n), V[A]]; M = np.block([[r(V[A], V[A]) + np.eye(n) * 2e-4, one], [one.T, np.zeros((4, 4))]]); W = np.linalg.solve(M, np.r_[P, np.zeros((4, 3))])
        ids = np.unique(s.T); ids = ids[V[ids][:, 2] > .66]; s.ids = ids; X = np.full_like(V, np.nan); X[ids] = r(V[ids], V[A]) @ W[:n] + np.c_[np.ones(len(ids)), V[ids]] @ W[n:]
        # the skin we can see: everything between the outer edge of the lids and the parting of the lips. Pockets behind them follow later
        edge = {i for sx in (1, -1) for i in s.lid[sx]} | set(s.net.ring(*UPPER)); seed = int(A[np.argmin(V[A][:, 1])]); st, seen = [seed], {seed}
        while st:
            i = st.pop()
            for j in s.net.nb[i]:
                if j not in seen and V[j, 2] > .66: seen.add(j); (None if j in edge else st.append(j))
        s.seen = np.array(sorted(seen)); m = {i: k for k, i in enumerate(s.seen)}; N = len(m); E = np.array([(m[i], m[j]) for i in s.seen for j in s.net.nb[i] if j in m and i < j]); L = sparse.csr_matrix((np.ones(len(E) * 2), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (N, N)); L = sparse.diags(np.asarray(L.sum(1)).ravel()) - L; LL = L.T @ L
        S = Surface(B, s.KT); s.S = S; x = X[s.seen].copy(); x0 = x.copy(); hard = np.zeros(N); tg = np.zeros((N, 3)); [(hard.__setitem__(m[i], 1), tg.__setitem__(m[i], q)) for i, q in zip(A, P) if i in m]; T_ = np.array([[m[i] for i in t] for t in s.T if all(i in m for i in t)])
        for al, be in ((2., .3), (.8, .12), (.3, .05), (.12, .02), (.05, .01), (.03, .006)):
            t, w, d = S.near(x, normals(x, T_)); q = S.get(B, t, w); g = smooth(.010, .004, d) * (1 - hard) + 1e-4; H = sparse.diags(g + hard * 8) + al * LL + be * L; x = splu(H.tocsc()).solve((g * 1.)[:, None] * q + (hard * 8)[:, None] * tg + (al * LL + be * L) @ x0); x0 = x0 * .3 + x * .7
        t, w, d = S.near(x, normals(x, T_)); s.tri, s.w, s.off = t, w, d; s.X = x; s.TX = T_; print('SCAN fit: median gap %.2f mm, 95%% %.2f, points %d' % (np.median(d) * 1000, np.percentile(d, 95) * 1000, N))
        # pockets behind lids and lips, and the rest of the head: they follow what moves around them. Deep in the mouth that is the jaw above or below, not the lips
        s.mask = s.blend(V, .66, .705); s.reach = s.blend(V, .625, .700, 1); R = s.net.ring(*UPPER); lo = [int(i) for sx in (1, -1) for i in s.half(R, sx, 0)[:-1]]; depth, st, root = {i: 0 for i in R}, list(R), {i: i for i in R}; low = set(lo); s.lower = np.array(lo)
        while st:
            i = st.pop(0)
            for j in s.net.nb[i]:
                if j not in depth and j not in m: depth[j] = depth[i] + 1; root[j] = root[i]; st.append(j); (low.add(j) if i in low else None)
        s.depth, s.root = depth, root; deep = [i for i, d in depth.items() if d > 4]; s.bag = {'upper-teeth': np.array([i for i in deep if i not in low]), 'lower-teeth': np.array([i for i in deep if i in low])}; s.lips = np.array([i for i, d in depth.items() if 0 < d <= 4]); s.inner = {n: np.array([i for i in s.lips if (i in low) == (n[0] == 'l')]) for n in s.bag}
        s.known = np.r_[s.seen, s.bag['upper-teeth'], s.bag['lower-teeth']]; m = {i: k for k, i in enumerate(s.known)}; ids = [i for i in s.ids if i not in m]; s.hid = np.array(ids); every = np.r_[s.known, s.hid]; q = {i: k for k, i in enumerate(every)}; E = np.array([(q[i], q[j]) for i in every for j in s.net.nb[i] if j in q and i < j]); w = 1 / (np.linalg.norm(V[every[E[:, 0]]] - V[every[E[:, 1]]], axis=1) + 2e-4)
        L = sparse.csr_matrix((np.r_[w, w], (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), (len(q), len(q))); L = (sparse.diags(np.asarray(L.sum(1)).ravel()) - L).tocsr(); k = len(m); s.Lhs, s.Lhk = splu((L[k:, k:] + sparse.eye(len(ids)) * 1e-9).tocsc()), L[k:, :k]
    def blend(s, V, z0, z1, wide=0): x, y, z = V.T; return smooth(-.047 + .012 * wide, -.092 + .012 * wide, y) * smooth(z0, z1, z) * smooth(.928, .884, z)
    def spread(s, D, jaw):      # movement of the visible skin, and of the two rows of teeth -> of every point of the head
        o = np.zeros((len(s.V0), 3)); o[s.seen] = D
        for n, i in s.bag.items(): o[i] = jaw[n](i)
        X = np.abs(s.V0[:, 0]); r = np.array(s.net.ring(*UPPER)); c = r[np.argmax(X[r])]      # at the corners of the mouth the pocket hangs between the two jaws and goes with the cheek
        for n, i in s.bag.items(): q = np.array([s.root[k] for k in i]); t = smooth(.62, .97, X[q] / X[c]) * smooth(12, 6, np.array([s.depth[k] for k in i])); h = smooth(.004, -.004, s.V0[i, 2] - s.V0[c, 2]); o[i] = o[i] * (1 - t[:, None]) + (jaw['upper-teeth'](i) * (1 - h[:, None]) + jaw['lower-teeth'](i) * h[:, None]) * t[:, None]; o[i, 1] = np.maximum(o[i, 1], o[q, 1] * t)
        o[s.hid] = -s.Lhs.solve(np.asarray(s.Lhk @ o[s.known])); return o
    def on(s, A): return s.S.get(A, s.tri, s.w)         # a field on the scan, read at our points
    # ---------- shape
    def shape(s, who, own=None):
        """who: {number of an identity shape: how much}. Returns all points of the figure with the new face; eyes, lids and teeth fit"""
        G = s.B + sum(w * s.ID[k] for k, w in who.items()); s.G = G; V = s.V0; X, Y, w = s.on(G), V[s.seen], s.mask[s.seen]; w = w * (np.abs(Y[:, 0]) < .066)
        # placed on the neck: size, height and tilt that suit the old head best
        cx, cy = (X * w[:, None]).sum(0) / w.sum(), (Y * w[:, None]).sum(0) / w.sum(); cx[0] = cy[0] = 0; a, b = X - cx, Y - cy; t = np.arctan2((w * (a[:, 1] * b[:, 2] - a[:, 2] * b[:, 1])).sum(), (w * (a[:, 1] * b[:, 1] + a[:, 2] * b[:, 2])).sum()); R = np.array([[1, 0, 0], [0, np.cos(t), -np.sin(t)], [0, np.sin(t), np.cos(t)]]); a = a @ R.T; k = (w[:, None] * a * b).sum() / (w[:, None] * a * a).sum(); s.k, s.R, s.c = k, R, (cx, cy); s.put = lambda P: (P - cx) @ R.T * k + cy; T = s.put(X); T = (T + s.mirror(T) * [-1, 1, 1]) / 2 
        print('SCAN placed: size %.3f, tilt %.1f deg, old and new face differ by %.1f mm on average, %.1f at most' % (k, np.degrees(t), 1000 * (np.linalg.norm(T - Y, axis=1) * w).sum() / w.sum(), 1000 * (np.linalg.norm(T - Y, axis=1) * w).max()))
        # nobody is the same on both sides: the nose leans a little, one corner of the mouth, one brow and one side of the jaw sit differently
        e = lambda x, z, r, q=T: np.exp(-(((q[:, 0] - x) / r) ** 2 + ((q[:, 2] - z) / r) ** 2)) * (q[:, 1] < -.07); ez, mz, nz = s.put(G[LM[36:48]])[:, 2].mean(), s.put(G[LM[60:]])[:, 2].mean(), s.put(G[LM[33:34]])[0, 2]
        T[:, 0] += .0011 * e(0, nz + .006, .013) + .0009 * e(.050, mz - .008, .022) + .0006 * e(-.012, mz - .040, .018); T[:, 2] += .0008 * e(.027, mz, .010) - .0005 * e(-.026, mz, .010) + .0010 * e(.036, ez + .022, .010) - .0004 * e(-.030, ez + .020, .010)
        D = (T - Y) * s.mask[s.seen][:, None]; jaw = s.bite(G); N = V + s.spread(D, jaw); [N.__setitem__(s.teeth[n], N[s.teeth[n]] + f(s.teeth[n])) for n, f in jaw.items()]; s.seat(N, G); s.V = s.lift(N); return s.V.copy()
    def mirror(s, A):
        if not hasattr(s, 'mir'): Y = s.V0[s.seen]; s.mir = cKDTree(Y).query(Y * [-1, 1, 1])[1]
        return A[s.mir]
    def seat(s, N, G):          # eyeballs and teeth move to where the scan has them
        for sx, a in ((1, 21451), (-1, 23021)): c = s.put(G[a:a + 1570]); c = (c.min(0) + c.max(0)) / 2; i = s.eyes[sx]; o = s.V0[i]; o = (o.min(0) + o.max(0)) / 2; L = N[s.lid[sx]][:, 2]; up = L.max() - c[2]; c[2] += min(0, up - .0042); N[i] += c - o; print('SCAN eye', np.round(c, 4), 'was', np.round(o, 4), 'upper lid %.1f mm over the middle of the iris, lower %.1f under' % ((L.max() - c[2]) * 1000, (c[2] - L.min()) * 1000))      # awake: the upper lid cuts off two millimetres of the iris, no more
        s.ball = {sx: (N[s.eyes[sx]].min(0) + N[s.eyes[sx]].max(0)) / 2 for sx in s.eyes}; N_ = N.copy(); j = s.eyes[1]; m = cKDTree(s.V0[s.eyes[-1]]).query(s.V0[j] * [-1, 1, 1])[1]; r = np.array(s.eyes[-1])[m]; N[j] = (N_[j] + N_[r] * [-1, 1, 1]) / 2; N[r] = N[j] * [-1, 1, 1]
    def bite(s, G):             # teeth where the scan has them: its arch, edges at the right height behind the lips, crowns of 10 and 9 millimetres
        out = {}
        for n, a, b, h, up in (('upper-teeth', 17230, 19056, .0128, 1), ('lower-teeth', 19426, 21272, .0112, 0), ('tongue', 19426, 21272, 0, 0)):
            o = s.V0[s.teeth['lower-teeth' if n == 'tongue' else n]]; K = s.put(G[a:b]); l0, h0, l1, h1 = o.min(0), o.max(0), K.min(0), K.max(0); k = (h1 - l1) / (h0 - l0); k[2] = h / (h0[2] - l0[2]) if h else .85; e0, e1 = (l0, l1) if up else (h0, h1); at = np.array([0, l0[1], e0[2]]); to = np.array([0, l1[1], e1[2]]); out[n] = lambda i, k=k, at=at, to=to: (s.V0[i] - at) * k + to - s.V0[i]
        return out
    def clear(s, N, deep=.0004):  # how far a point of the lids has to come out so that it does not sink into the eyeball
        o = N.copy()
        for sx in (1, -1):
            b = s.V[s.eyes[sx]] if hasattr(s, 'V') else N[s.eyes[sx]]; c = (b.min(0) + b.max(0)) / 2; d = b - c; r = np.linalg.norm(d, axis=1); t = cKDTree(d / r[:, None]); i = s.near_eye[sx]; q = N[i] - c; l = np.linalg.norm(q, axis=1); e, k = t.query(q / l[:, None], 4); w = 1 / (e + .02) ** 2; R = (r[k] * w).sum(1) / w.sum(1) + deep; o[i] = c + q * (np.maximum(l, R) / l)[:, None]
        return o
    def part(s, N, move=False): # the inside of the lips stays behind their edge, or it hangs into an open mouth like a rag. move: N is a movement, not places
        N = N.copy()
        for n, i in s.inner.items(): r = np.array([s.root[k] for k in i]); d = np.array([s.depth[k] for k in i]); g = 1 if n[0] == 'u' else -1; e = 0 if move else 1; N[i, 2] = np.maximum(N[i, 2] * g, N[r, 2] * g + e * .0004) * g; N[i, 1] = np.maximum(N[i, 1], N[r, 1] + e * np.minimum(.0008 + .0008 * d, .0030)); N[i, 0] = N[r, 0] if move else np.sign(N[r, 0]) * np.minimum(np.abs(N[i, 0]), np.abs(N[r, 0]))
        return N
    def lift(s, N):
        s.near_eye = {}
        for sx in (1, -1): b = N[s.eyes[sx]]; c = (b.min(0) + b.max(0)) / 2; i = np.r_[s.seen, s.hid]; q = N[i] - c; s.near_eye[sx] = i[(np.hypot(q[:, 0], q[:, 2]) < .024) & (q[:, 1] < -.004)]
        R = s.net.ring(*UPPER); u, l = [np.concatenate([s.half(R, sx, up)[:-1] for sx in (1, -1)]) for up in (1, 0)]; o = np.argsort(N[l][:, 0]); g = N[u][:, 2] - np.interp(N[u][:, 0], N[l][o][:, 0], N[l][o][:, 2]) + .0003      # at rest the lips touch
        for r, k, side in ((u, -.5, 1), (l, .5, -1)):
            d, j = cKDTree(N[r]).query(N[s.seen]); jx = N[r][j][:, 0]; q = np.argsort(N[u][:, 0]); gg = np.interp(jx, N[u][q][:, 0], g[q]); on = np.array([((n := N[i])[2] - np.interp(n[0], N[l][o][:, 0], N[l][o][:, 2]) - .0004) * side > -1e-9 for i in s.seen]); edge = np.isin(s.seen, r); N[s.seen, 2] += k * gg * smooth(.0055, .0, d) * (on | edge)
        return s.clear(s.part(N))
    # ---------- expressions
    def move(s, mix):           # a mix of scanned expressions as movement of all our points, and of the light: how the scan's own fine surface turns
        E = sum(w * s.EX[s.names.index(n)] for n, w in mix.items()); D = s.on(E) @ s.R.T * s.k; D = (D + s.mirror(D) * [-1, 1, 1] * 1.) / 2 if all(n[-2:] not in ('_L', '_R') for n in mix) else D
        # the lower jaw is a bone: it turns as one piece, and teeth and tongue with it
        P = s.put(s.G[19247:21451]); Q = s.put(s.G[19247:21451] + E[19247:21451]); cp, cq = P.mean(0), Q.mean(0); U, _, W = np.linalg.svd((P - cp).T @ (Q - cq)); R = (U @ np.diag([1, 1, np.sign(np.linalg.det(U @ W))]) @ W).T; jaw = {'upper-teeth': lambda i: 0 * s.V[i], 'lower-teeth': lambda i: (s.V[i] - cp) @ R.T + cq - s.V[i]}
        A = s.spread(D * s.reach[s.seen][:, None], jaw); [A.__setitem__(s.teeth[n], jaw['lower-teeth'](s.teeth[n])) for n in ('lower-teeth', 'tongue')]; n0, n1 = normals(s.G, s.KT), normals(s.G + E, s.KT); L = np.zeros_like(A); L[s.seen] = (s.on(n1) - s.on(n0)) @ s.R.T * s.reach[s.seen][:, None]; return A, L
    def expressions(s, mixes, blink='_blink'):
        """mixes: {name: {scanned expression: how much}}. Returns two dictionaries: how every point moves, and how the surface turns"""
        F, L = {}, {}
        for n, m in mixes.items(): F[n], L[n] = s.move(m); F[n] = s.clear(s.V + s.part(F[n], True)) - s.V
        if blink in F: F[blink] = s.close(F[blink])
        return F, L
    def close(s, A):            # the lids meet: whatever gap or overlap the scan leaves on this eyeball goes into the upper lid
        for sx in (1, -1):
            r = s.lid[sx]; P = s.V[r]; x = P[:, 0] * sx; i0, i1 = np.argmin(x), np.argmax(x); n = len(r); a = [(i0 + k) % n for k in range((i1 - i0) % n + 1)]; b = [(i0 - k) % n for k in range((i0 - i1) % n + 1)]; up, lo = (a, b) if P[a][:, 2].mean() > P[b][:, 2].mean() else (b, a); Q = s.V + A; u, l = r[up], r[lo]; xl = Q[l][:, 0] * sx; o = np.argsort(xl)
            gap = np.interp(Q[u][:, 0] * sx, xl[o], Q[l][o][:, 2] + .0002) - Q[u][:, 2]; i = s.near_eye[sx]; d, k = cKDTree(s.V[u]).query(s.V[i]); q = s.V[i]; t = np.interp(q[:, 0] * sx, np.sort(P[lo][:, 0] * sx), P[lo][np.argsort(P[lo][:, 0] * sx)][:, 2]); m = smooth(.011, .0, d) * (q[:, 2] > t + .0004); A = A.copy(); A[i, 2] += gap[k] * m; print('SCAN blink: gap closed by', np.round(np.abs(gap).max() * 1000, 2), 'mm')
        return s.clear(s.V + A) - s.V
    # ---------- relief
    def relief(s, S, vt, V):
        """what the scan knows and our coarser mesh cannot show, as slopes for the normal map, and where folds deepen with a smile, with knitted and with raised brows (0..1). S: texture size, V: points as exported"""
        import tex; KT = s.KT[:]; g = normals(s.G, KT); lapl = lambda P, n: ((s.avg @ (s.avg @ (s.avg @ (s.avg @ P))) - P) * n).sum(1) / (s.edge + .001)       # > 0 in a hollow
        if not hasattr(s, 'avg'): e = np.array([(i, j) for i in s.KN.nb for j in s.KN.nb[i]]); A = sparse.csr_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (len(s.B), len(s.B))); s.avg = sparse.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A; s.edge = np.maximum(np.bincount(e[:, 0], np.linalg.norm(s.B[e[:, 0]] - s.B[e[:, 1]], axis=1), len(s.B)) / np.maximum(np.bincount(e[:, 0], minlength=len(s.B)), 1), .0008)
        F = [g]; c0 = lapl(s.G, g); q = s.put(s.G); L = s.put(s.G[LM]); x, y, z = np.abs(q[:, 0]), q[:, 1], q[:, 2]; ey, mo, gl = L[36:48, 2].mean(), L[60:, 2].mean(), L[27, 2]; lid = np.exp(-(((x - np.abs(L[36:48, 0]).mean()) / .017) ** 6 + ((z - ey) / .008) ** 6)); lip = np.exp(-((x / (np.abs(L[48, 0]) + .001)) ** 8 + ((z - mo) / .013) ** 8)); front = smooth(-.055, -.080, y) * (1 - lid) * (1 - lip)
        where = {'_grin': front * smooth(mo - .034, mo - .020, z) * smooth(ey + .016, ey + .008, z) * smooth(.010, .016, x), '_effort': front * smooth(.030, .018, x) * smooth(ey - .004, ey + .006, z) * smooth(ey + .040, ey + .032, z), '_wow': front * smooth(ey + .024, ey + .032, z) * smooth(.062, .045, x)}
        for n in ('_grin', '_effort', '_wow'):
            E = s.G + sum(w * s.EX[s.names.index(k)] for k, w in FACES[n].items()); m = normals(E, KT); d = np.maximum(lapl(E, m) - c0, 0) * where[n]; F.append(np.c_[m, d])
        # points all over the scan, half a millimetre apart, with what is known there
        k = 5; W = np.array([(a, b, k - a - b) for a in range(k + 1) for b in range(k + 1 - a)]) / k; T = KT[(s.B[KT][:, :, 1] < -.03).all(1)]; at = lambda A: np.einsum('kc,tcd->tkd', W, A[T]).reshape(-1, A.shape[1]); D = cKDTree(at(s.B)); VAL = [at(f) for f in F]
        # our own mesh laid out as the texture: place on the scan and normal of every texel
        seen = np.zeros(len(V), bool); seen[s.seen] = True; X = np.zeros_like(V); X[s.seen] = s.on(s.B); nb = normals(V, s.T); fv, ft = [], []
        for f, t in s.UVF:
            if seen[f].all() and s.mask[f].min() > .02: [(fv.append((f[0], f[j], f[j + 1])), ft.append((t[0], t[j], t[j + 1]))) for j in range(1, len(f) - 1)]
        fv, ft = np.array(fv), np.array(ft); Q, N, I = tex.raster(S, vt[ft], X[fv], nb[fv], np.zeros(len(fv), int), 3); P, _, _ = tex.raster(S, vt[ft], V[fv], nb[fv], np.zeros(len(fv), int), 3); M = tex.raster(S, vt[ft], np.repeat(s.mask[fv][..., None], 3, 2), nb[fv], np.zeros(len(fv), int), 3)[0]; on = I >= 0; _, j = D.query(Q[on]); n = N[on]; n = n / np.linalg.norm(n, axis=1, keepdims=True); d = lambda ax: ((np.roll(P, -1, ax) - np.roll(P, 1, ax)) / 2)[on]
        tu, tv = d(1), d(0); tu -= n * (tu * n).sum(1, keepdims=True); tu /= np.linalg.norm(tu, axis=1, keepdims=True) + 1e-9; tv -= n * (tv * n).sum(1, keepdims=True); tv /= np.linalg.norm(tv, axis=1, keepdims=True) + 1e-9; ok = np.ones_like(on)
        for ax in (0, 1):
            for r in (1, 2, -1, -2): ok &= np.roll(on, r, ax)
        out = {}; soft = ok[on] * smooth(.6, 1., M[on][:, 0]); m = VAL[0][j] @ s.R.T; z = np.maximum((m * n).sum(1), .3); lim = lambda a: np.clip(a, -.6, .6)
        def put(v): A = np.zeros((S, S), np.float32); A[on] = v; return A
        out['slope'] = [put(lim((m * t).sum(1) / z) * soft) for t in (tu, tv)]
        for q, name in enumerate(('_grin', '_effort', '_wow')): c = VAL[q + 1][j][:, 3]; c = np.maximum(c / np.percentile(c[c > 1e-5], 98.) - .16, 0); out[name] = tex.box(put((1 - np.exp(-1.1 * c ** 1.25)) * soft), max(1, S // 700))      # no flat bottom: a fold has one line, not two edges
        # the inside of the mouth, darker with every step away from the lips: no light gets in there
        k = np.zeros(len(V)); [k.__setitem__(i, min(1, d / 3)) for i, d in s.depth.items()]; fs = [(f, t) for f, t in s.UVF if all(i in s.depth for i in f)]; fv = np.array([(f[0], f[j], f[j + 1]) for f, t in fs for j in range(1, len(f) - 1)]); ft = np.array([(t[0], t[j], t[j + 1]) for f, t in fs for j in range(1, len(f) - 1)])
        A, _, I = tex.raster(S, vt[ft], np.repeat(k[fv][..., None], 3, 2), nb[fv] + 1e-9, np.zeros(len(fv), int), 2); out['mouth'] = np.clip(A[..., 0], 0, 1) * (I >= 0); return out
# the identity: how much of each scanned variation makes up our man. Found by asking for a wide jaw and chin, a low straight brow, lean cheeks and a straight nose, and staying as close to the average of the scans as that allows
WHO = dict(enumerate([-0.78, -0.69, 0.84, 0.21, 0.55, -0.25, 1.05, 0.19, 0.30, -0.00, 0.36, -0.20, 0.30, -0.23, -0.40, -1.00, 0.66, 0.14, 1.29, 0.25, -0.00, 0.37, -1.56, -0.05, -0.60, -0.00, -0.17, -0.55, 0.00, -1.25, -0.58, -0.97, 0.56, -0.00, 0.66, -0.48, 0.63, 0.00, -0.83, -0.38, 0.92, 0.10, 0.69, 0.00, 0.12, -0.00, 0.29, 0.65, 0.30, 0.45, 0.05, 0.00, -0.10, 0.00, 1.11, -0.87, 0.42, 0.42, -0.02, -1.20]))
both = lambda **k: {n + e: w for n, w in k.items() for e in ('_L', '_R')}
# the five shapes of the game, mixed from scanned ones. A smile lifts the cheeks and the lower lids; effort knits the brows and presses the lips; the jaw turns
FACES = {'_grin': {'mouthSmile_L': .96, 'mouthSmile_R': .88, **both(cheekSquint=.95, eyeSquint=.25, mouthDimple=.15, mouthUpperUp=.28, noseSneer=.06)},
         '_effort': {**both(browDown=1., eyeSquint=.80, cheekSquint=.55, noseSneer=.45, mouthPress=.55, mouthStretch=.40, mouthUpperUp=.10)},
         '_wow': {'browInnerUp_L': 1.1, 'browInnerUp_R': 1.1, 'browOuterUp_L': 1.05, 'browOuterUp_R': .92, **both(eyeWide=.70)},
         '_jaw': {'jawOpen': .42, 'mouthFunnel': .06, **both(mouthLowerDown=.18, mouthUpperUp=.16)},
         '_blink': {**both(eyeBlink=1., browDown=.06, cheekSquint=.10)}}
