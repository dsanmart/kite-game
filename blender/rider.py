"""Builds the rider: CC0 MakeHuman body with tattooed skin, impact vest and shorts, harness, sunglasses, and three things to wear on
   the head: loose hair, a cap or a helmet. Exports assets/rider.glb and the textures of every style.
   python rider.py <makehuman data dir> <out dir> [preview dir]"""
import sys, json, os, numpy as np, bpy, bmesh
from mathutils import Vector, kdtree
from PIL import Image, ImageDraw, ImageFont, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh; from tex import *; from cut import *; import cloth, style, anatomy, scanface, edges
D, OUT = sys.argv[1] + '/', sys.argv[2] + '/'; PREV = sys.argv[3] + '/' if len(sys.argv) > 3 else None
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene

# ---------- body
v, vt, faces, groups = mh.load_obj(D + 'base.obj')
mh.target(v, D + 'universal-male-young-maxmuscle-averageweight.target.gz', .62); mh.target(v, D + 'caucasian-male-young.target.gz', 1); mh.target(v, D + 'male-young-maxmuscle-averageweight-idealproportions.target.gz', .55)
# a lean, trained body and a calm, even face: defined jaw, high cheekbones, straight brow
SHAPE = {'measure-neck-circ-incr': .35, 'torso-vshape-incr': .11, 'torso-muscle-dorsi-incr': .19, 'torso-muscle-pectoral-incr': .3, 'chin-bones-incr': .30, 'chin-width-incr': .12, 'chin-prominent-incr': .25, 'chin-cleft-incr': .15, 'l-cheek-bones-incr': .44, 'r-cheek-bones-incr': .44, 'l-cheek-volume-decr': .10, 'r-cheek-volume-decr': .10, 'head-rectangular': .06, 'head-fat-decr': .32, 'nose-hump-incr': .12, 'nose-width2-decr': .12, 'eyebrows-trans-down': .20, 'eyebrows-trans-forward': .08, 'forehead-temple-decr': .2, 'mouth-scale-horiz-incr': .06, 'mouth-lowerlip-volume-incr': .15}
for sd in 'lr': SHAPE.update({sd + '-upperarm-muscle-incr': .42, sd + '-upperarm-shoulder-muscle-incr': .14, sd + '-lowerarm-muscle-incr': .7, sd + '-upperleg-muscle-incr': .45, sd + '-lowerleg-muscle-incr': .12})
for n_, w_ in SHAPE.items(): mh.target(v, D + 'shape/' + n_ + '.target.gz', w_)
V = mh.to_blender(v); RIG = json.load(open(D + 'rig.game_engine.json')); J = mh.joints(RIG, V, faces, groups)
# the base figure has a swimmer's shoulders on a hanger: narrower and lower, sloping down from the neck, with a slightly longer upper arm and a man's wrists
def frame_(): 
    for sx, sd in ((1, 'l'), (-1, 'r')):
        S_, E_, H_ = [np.array(J[n + sd][0]) for n in ('upperarm_', 'lowerarm_', 'hand_')]; on = V[:, 0] * sx > 0; L_ = np.linalg.norm(E_ - S_); ax_ = (E_ - S_) / L_; a_ = (V - S_) @ ax_ / L_; x_ = np.abs(V[:, 0]); arm_ = smooth(.0, .22, a_) * smooth(.10, .17, x_); up_ = smooth(S_[2] - .27, S_[2] - .10, V[:, 2]); foot_ = V[:, 2] > -.02
        w_ = smooth(.050, .165, x_) * (up_ * (1 - arm_) + arm_) * (1 - smooth(.20, .96, a_)) * on * foot_; far_ = smooth(.25, .98, a_) * arm_ * on * foot_
        yield w_, far_, sx, S_, E_, H_, ax_, on * foot_
for w_, far_, sx, S_, E_, H_, ax_, on_ in frame_(): V += w_[:, None] * np.array([-sx * .0205, 0, -.0105]) + far_[:, None] * ax_ * .017
J = mh.joints(RIG, V, faces, groups)
for w_, far_, sx, S_, E_, H_, ax_, on_ in frame_():
    f_ = H_ - E_; L_ = np.linalg.norm(f_); f_ /= L_; q_ = V - E_; t_ = q_ @ f_ / L_; rad_ = q_ - (q_ @ f_)[:, None] * f_; k_ = .16 * smooth(.45, .95, t_) * smooth(1.16, 1.0, t_) * on_ * (np.linalg.norm(rad_, axis=1) < .07); V += rad_ * k_[:, None]
J = mh.joints(RIG, V, faces, groups); print('BODY shoulders', np.round(np.linalg.norm(np.array(J['upperarm_l'][0]) - J['upperarm_r'][0]), 3), 'upper arm', np.round(np.linalg.norm(np.array(J['upperarm_l'][0]) - J['lowerarm_l'][0]), 3))
# a scanned face on the same mesh, and its expressions (scanface.py)
SCAN = scanface.Scan(os.environ.get('SCAN_KIT', D + '../ict/kit'), V, faces, groups); V = SCAN.shape(scanface.WHO)
def target(name):            # how one face target moves every vertex, in metres
    d = np.zeros((len(V), 3))
    for l in open(D + 'face/' + name + '.target'):
        p = l.split()
        if len(p) == 4 and p[0].isdigit() and int(p[0]) < len(d): d[int(p[0])] = [float(q) for q in p[1:]]
    return np.stack([d[:, 0], -d[:, 2], d[:, 1]], 1) / 10
# where the features of this face are, read from the mesh: everything painted or grown on it follows these
def features():
    ids = sorted({i for f in groups['body'] for i in faces[f][0]}); B = V[ids]; ln = lambda n: np.linalg.norm(target(n)[ids], axis=1); e_ = V[[i for f in groups['helper-l-eye'] for i in faces[f][0]]]
    c_ = B[np.argmax(ln('mouthSmileLeft') * (B[:, 0] > 0))]; up, lo = ln('mouthUpperUpLeft') + ln('mouthUpperUpRight'), ln('jawOpen'); mid = (np.abs(B[:, 0]) < .004) & (B[:, 1] < c_[1] - .010) & (B[:, 2] < e_[:, 2].min()) & (B[:, 2] > c_[2] - .06); M = B[mid]
    ul = M[(lo[mid] < .30 * lo.max()) & (M[:, 1] > M[:, 1].min() + .009) & (np.abs(M[:, 2] - c_[2]) < .012)][:, 2]; ll = M[(lo[mid] > .55 * lo.max()) & (np.abs(M[:, 2] - c_[2]) < .012)][:, 2]; line = (ul.min() + ll.max()) / 2       # the parting of the lips
    nose_ = M[np.argmin(M[:, 1])]; between = M[(M[:, 2] > line + .008) & (M[:, 2] < nose_[2] - .004)]; base = between[np.argmax(between[:, 1])]; below = M[M[:, 2] < line - .018]; chin_ = below[np.argmin(below[:, 1])]
    return dict(mouth=line, corner=c_, nose=nose_, nosebase=base, chin=chin_, eye=e_.mean(0), jaw=B[(np.abs(B[:, 0]) < .004) & (B[:, 1] < c_[1] + .02) & (B[:, 2] > c_[2] - .075)][:, 2].min())
AT = features(); print('FACE', {k: np.round(q, 4).tolist() for k, q in AT.items()})
LID = {1: np.arange(11465, 11494)}; LID[-1] = np.array([np.argmin(((V - V[i] * [-1, 1, 1]) ** 2).sum(1)) for i in LID[1]])      # the front edge of the lids, a closed loop of the base mesh
BALL = np.zeros(len(V), bool); BALL[[i for g in ('helper-l-eye', 'helper-r-eye') for f in groups[g] for i in faces[f][0]]] = True
def lids(P, sx):            # one eye seen from the nose outwards: x, the edges of both lids along it, and how much each point belongs to them
    c_ = AT['eye'] * [sx, 1, 1]; q = (P - c_) * [sx, 1, 1]; E = q[LID[sx]]; a, b = E[np.argmin(E[:, 0])], E[np.argmax(E[:, 0])]; ln = lambda x: a[2] + (b[2] - a[2]) * (x - a[0]) / (b[0] - a[0]); up = E[:, 2] > ln(E[:, 0]); r = lambda m: (lambda K: K[np.argsort(K[:, 0])])(np.concatenate([E[m], [a, b]])); U_, L_ = r(up), r(~up)
    x = np.clip(q[:, 0], a[0], b[0]); zu, zl = np.interp(x, U_[:, 0], U_[:, 2]), np.interp(x, L_[:, 0], L_[:, 2]); top = q[:, 2] > (zu + zl) / 2; out = np.where(top, q[:, 2] - zu, zl - q[:, 2]); side = np.abs(q[:, 0] - x); on = (q[:, 1] < -.0015) & ~BALL & (np.hypot(q[:, 0], q[:, 2]) < .034); return c_, q, a, b, (x - a[0]) / (b[0] - a[0]), zu, zl, top, out, side, on, np.interp(x, U_[:, 0], np.linalg.norm(U_, axis=1))
def onball(n, d0, k): return n[:, 1] * (1 - k) - np.sqrt(np.maximum(d0 ** 2 - n[:, 0] ** 2 - n[:, 2] ** 2, 1e-8)) * k
print('FACE eye opening mm', np.round(np.ptp(V[LID[1]][:, 0]) * 1000, 1), 'x', np.round(np.ptp(V[LID[1]][:, 2]) * 1000, 1), 'upper lid', np.round((V[LID[1]][:, 2].max() - AT['eye'][2]) * 1000, 1), 'lower', np.round((V[LID[1]][:, 2].min() - AT['eye'][2]) * 1000, 1), 'iris 6.0')
MZ, (MX, MY, CZ), NOSE, EYE = AT['mouth'], AT['corner'], AT['nose'], AT['eye']
def lipline(x): return MZ + (CZ - MZ) * np.minimum(np.abs(x) / MX, 1.2) ** 2          # height of the parting across the mouth
def lipmask(P, grow=0.): x_ = np.abs(P[..., 0]) / (MX + .001 + grow); h_ = P[..., 2] - lipline(P[..., 0]); t_ = np.clip(1 - x_ ** 2.2, 0, 1) ** .7; return smooth(.0016, -.0012, np.maximum(h_ - .0088 * t_, -h_ - .0100 * t_) - grow) * (x_ < 1) * (P[..., 1] < MY + .004)
W = json.load(open(D + 'weights.game_engine.json'))['weights']; bones = [b for b in J if b != 'Root']
WM = np.zeros((len(V), len(bones)), np.float32)
for i, b in enumerate(bones):
    for vi, w in W.get(b, []): WM[vi, i] = w
WM /= WM.sum(1, keepdims=True) + 1e-9; bi = {b: i for i, b in enumerate(bones)}
def wsum(*names): return sum(WM[:, i] for b, i in bi.items() if any(b.startswith(n) for n in names))
bf = [faces[i] for i in groups['body']]; used = sorted({i for f in bf for i in f[0]}); U = np.zeros(len(V), bool); U[used] = True
fingers = ('hand', 'index', 'middle', 'ring', 'pinky', 'thumb')
w_head, w_hand, w_foot = wsum('head'), wsum(*fingers), wsum('foot', 'ball')
# the lines round neck, wrists and ankles: hands and feet are painted finer
def along(p, b, k=0): h, t = np.array(J[b][0]), np.array(J[b][1]); a = (t - h) / np.linalg.norm(t - h); return (p - h) @ a, np.linalg.norm(t - h)
def cuffs(P):
    """signed distance-like value: >0 on arms, legs and trunk, in metres from the nearest line"""
    s = np.full(P.shape[:-1], 9., np.float32)
    for sd in 'lr':
        side = (P[..., 0] > 0) == (sd == 'l')
        a, L = along(P, 'lowerarm_' + sd); c = side & (P[..., 2] < .5) & (np.abs(P[..., 0]) > .33) & (P[..., 2] > .02); s = np.where(c, np.minimum(s, L - .012 - a), s)
        a, L = along(P, 'calf_' + sd); c = side & (P[..., 2] < -.3); s = np.where(c, np.minimum(s, L - .035 - a), s)
    neck = np.array([0, -.022, .705]); up = np.array([0, -.30, .954]); s = np.where((np.abs(P[..., 0]) < .2) & (P[..., 2] > .5), np.minimum(s, -(P - neck) @ up), s); return s
# muscles, tendons and collarbones pushed into the mesh itself
def corners():
    a, b = [], []
    for f, t in bf:
        for k in range(1, len(f) - 1): a.append((f[0], f[k], f[k + 1])); b.append((t[0], t[k], t[k + 1]))
    return np.array(a), np.array(b)
FV, FT = corners(); R0 = np.zeros_like(V)
for f, _ in bf: q = V[f]; R0[f] += np.cross(q[2] - q[0], q[3 % len(f)] - q[1])
R0 /= np.linalg.norm(R0, axis=1, keepdims=True) + 1e-12; eye = V[[i for f in groups['helper-l-eye'] for i in faces[f][0]]]; ez = eye[:, 2].mean(); ey = eye[:, 1].min(); used_h = [i for i in used if w_head[i] > .8]; P5, _, I5 = raster(512, vt[FT], V[FV], R0[FV], np.zeros(len(FV), int), 4); HM = anatomy.height(D + 'skin/muscle.png', P5, I5); hv_, cn = np.zeros(len(V)), np.zeros(len(V)); np.add.at(hv_, FV.ravel(), anatomy.sample(HM, vt[FT]).ravel()); np.add.at(cn, FV.ravel(), 1); hv_ /= np.maximum(cn, 1); MUSCLE = np.clip(1 - .75 * w_hand - .55 * w_foot, 0, 1) * (1 - np.clip(w_head * 1.2, 0, 1)); V = V + R0 * (np.clip(hv_, -.010, .010) * .62 * MUSCLE)[:, None]
adj = [set() for _ in V]
for f, _ in bf:
    for a, b in zip(f, f[1:] + f[:1]): adj[a].add(b); adj[b].add(a)
for sd in 'lr':             # the skin between arm and chest shares its bones more evenly, so a raised arm does not fold it
    s_, k_ = np.array(J['upperarm_' + sd][0]) + [0, 0, -.03], np.array(J['calf_' + sd][0]); am_ = np.maximum(np.exp(-(np.linalg.norm(V - s_, axis=1) / .085) ** 2), .6 * np.exp(-(np.linalg.norm(V - k_, axis=1) / .06) ** 2)); ix_ = [i for i in used if am_[i] > .06]; nb_ = {i: list(adj[i]) for i in ix_}
    for _ in range(9):
        W2 = WM.copy()
        for i in ix_: W2[i] += (WM[nb_[i]].mean(0) - WM[i]) * .7 * am_[i]
        WM = W2
WM /= WM.sum(1, keepdims=True) + 1e-9; WM = WM.astype(np.float32)
def relax(P, amount, it):
    Q = P.copy(); idx = [i for i in used if amount[i] > 0]; nb = {i: list(adj[i]) for i in idx}
    for _ in range(it):
        R = Q.copy()
        for i in idx: R[i] = Q[i] + (Q[nb[i]].mean(0) - Q[i]) * .6 * amount[i]
        Q = R
    return Q
# four expressions and the jaw for speech, from the scans. The strongest one wins in the game
FACE, LIGHT = SCAN.expressions(scanface.FACES)
def setface(ob, get, light=None):       # as the game wants it: y up. light: how the surface turns with each expression, so smile lines catch the light
    for k, dv in [*FACE.items(), *(light or {}).items()]:
        a = ob.data.attributes.new(k, 'FLOAT_VECTOR', 'POINT'); q = get(dv); a.data.foreach_set('vector', np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1).astype(np.float32).ravel())
P0 = V.copy(); torso = np.clip(wsum('spine', 'pelvis', 'clavicle') * 1.3, 0, 1)
smin = lambda a, b, k: -np.log(np.exp(-a / k) + np.exp(-b / k)) * k; bk = lambda y: smooth(-.03, .06, y)
def neckline(P):
    q = P - np.array([0, -.022, .690]); f = np.array([0, -.954, -.30]); return (np.hypot(q[:, 0] / .080, (q @ f - .014) / .098) - 1) * .085
def armhole(P):
    ax, y, z = np.abs(P[:, 0]), P[:, 1], P[:, 2]; return .322 - .024 * np.exp(-((z - .565) / .075) ** 2) * smooth(.035, .085, np.abs(y + .022)) - (ax * .96 + z * .28)
def vest_cut(P):     # the neckline is open down to the breastbone in front and only to the collar behind
    zb = .525 + .098 * smooth(-.045, .045, P[:, 1]); neck = -smin(-neckline(P), P[:, 2] - zb, .010); return smin(smin(smin(P[:, 2] - .250 - .032 * bk(P[:, 1]), armhole(P), .006), neck, .006), .705 - P[:, 2], .006)
def blocks(P):      # 1 on a foam panel, 0 in the seam between two: chest, three rows below it, flexible sides, one big panel on the back
    ax, y, z = np.abs(P[..., 0]), P[..., 1], P[..., 2]; back = smooth(.0, .02, y); side = np.abs(ax - (.112 + .9 * (z - .40) ** 2)) + .05 * (z > .53); g = z + .35 * ax * ax * (1 - back) - .25 * ax * back
    rows = np.minimum.reduce([np.abs(g - q) for q in (.318, .368, .418)]) * (1 - back) + back * np.minimum(np.abs(g - .322), .05); return smooth(.0012, .0095, np.minimum(np.minimum(side, rows), np.where(y < 0, ax - .004, 9)))
def vest_thick(P): return (.58 + .42 * smooth(.262, .335, P[:, 2])) * (.0060 + .0085 * blocks(P) * smooth(.002, .020, vest_cut(P)) * smooth(-.02, .12, P[:, 2] - .20))
V2 = relax(P0, U * torso * .9 * smooth(-.035, .02, vest_cut(V)) * (V[:, 2] < .66), 7)
def vnormals(P):
    n = np.zeros_like(P)
    for f, _ in bf:
        q = P[f]; c = np.cross(q[2] - q[0], q[3 % len(f)] - q[1]); n[f] += c
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
NB = vnormals(V2)
SKIN = Skin(V2, [f for f, _ in bf], NB)

def make(name, verts, fs, uvs=None):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in verts], [], fs); me.update()
    ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob)
    if uvs is not None:
        l = me.uv_layers.new(name='UVMap'); k = 0
        for u in uvs:
            for c in u: l.data[k].uv = c; k += 1
    for p in me.polygons: p.use_smooth = True
    return ob
remap = {o: n for n, o in enumerate(used)}
body = make('body', V2[used], [[remap[i] for i in f] for f, _ in bf], [[vt[i] for i in t] for _, t in bf])
KD = kdtree.KDTree(len(used)); [KD.insert(V2[i], i) for i in used]; KD.balance()
def setweights(ob, M):
    for i, b in enumerate(bones):
        g = ob.vertex_groups.new(name=b); nz = np.nonzero(M[:, i] > .004)[0]
        for j in nz: g.add([int(j)], float(M[j, i]), 'REPLACE')
setweights(body, WM[used]); setface(body, lambda dv: dv[used], {k + 'n': q * (w_head > .02)[:, None] for k, q in LIGHT.items()})

# ---------- gear
parts = []   # (object, id)
def sel(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def apply(o, kind, **k):
    sel(o); m = o.modifiers.new('m', kind)
    for a, b in k.items(): setattr(m, a, b)
    bpy.ops.object.modifier_apply(modifier='m')
warm = wsum('upperarm'); arms = wsum('lowerarm', *fingers); tf = [f for f, _ in bf if max(warm[f]) < .75 and max(arms[f]) < .02 and max(w_head[f]) < .6 and min(V2[f][:, 2]) > -.12]
VS = relax(V2, U * np.clip(wsum('pelvis', 'spine_01', 'thigh') * smooth(-.10, -.02, V2[:, 2]), 0, 1) * smooth(-.16, -.02, V2[:, 2]) * smooth(.40, .28, V2[:, 2]) * smooth(-.07, .0, V2[:, 1]), 20); NS = vnormals(VS); VS = VS + NS * (.0035 * smooth(-.02, .05, VS[:, 1]) * smooth(-.10, .0, VS[:, 2]) * smooth(.34, .24, VS[:, 2]))[:, None]      # cloth spans hollows instead of sinking into them
BODY = cloth.Span(cloth.Body(V2, tf, NB), cloth.Body(VS, tf, NS))
vest = cloth.garment('vest', BODY, ((-.24, -.20, .20), (.24, .14, .72)), .0040, vest_thick, vest_cut, h=.0032, r=.005, faces=10400); parts.append((vest, 1))      # its edges are laid on the body once it has its weights (edges.py)
def har_lim(P): b = bk(P[..., 1]); return .148 - .026 * b, .256 + .050 * b
def har_cut(P): a, b = har_lim(P); return smin(P[:, 2] - a, b - P[:, 2], .008)
def har_thick(P): a, b = har_lim(P); u = (P[:, 2] - a) / (b - a); c = smooth(.06, .02, np.abs(P[:, 0])) * bk(P[:, 1]); return .0100 + .0040 * smooth(.10, .26, u) * smooth(.90, .74, u) + .004 * c
harness = cloth.garment('harness', BODY, ((-.24, -.20, .09), (.24, .14, .34)), .0035, har_thick, har_cut, h=.0036, r=.006, faces=5600); parts.append((harness, 2))
# shorts: loose, longer at the back, they follow the thighs. The two legs never grow together
lf = [f for f, _ in bf if max(arms[f]) < .02 and max(V2[f][:, 2]) < .34 and min(V2[f][:, 2]) > -.40]; LEGS = cloth.Span(cloth.Body(V2, lf, NB), cloth.Body(VS, lf, NS)); HEM = -.232
def short_cut(P): z = P[:, 2]; return smin(smin(z - HEM - .012 * np.sin(np.abs(P[:, 0]) * 30) * smooth(0, .05, P[:, 1]), .186 - z, .004), np.where(z < .030, np.abs(P[:, 0]) - .0045, .1), .004)
def short_gap(P): z = P[:, 2]; lo = smooth(.10, -.16, z); th = np.arctan2(P[:, 1], np.abs(P[:, 0]) - .12); return .0030 + lo * (.021 + .0034 * np.sin(th * 5 + 9 * z + 2.5 * fbm(P * 9, 2, 6))) * (.45 + .55 * smooth(.02, .10, np.abs(P[:, 0])))
def follow(P):            # weights from the skin nearby
    M = np.zeros((len(P), len(bones)))
    for j, p in enumerate(P):
        for co, i, d in KD.find_n(p, 18): M[j] += WM[i] / (d * d + 2e-4)
    return M / M.sum(1, keepdims=True)
def about(p, ax_, a): ax_ = np.array(ax_, float) / np.linalg.norm(ax_); K = np.array([[0, -ax_[2], ax_[1]], [ax_[2], 0, -ax_[0]], [-ax_[1], ax_[0], 0]]); Rm = np.eye(3) + np.sin(a) * K + (1 - np.cos(a)) * K @ K; M = np.eye(4); M[:3, :3] = Rm; M[:3, 3] = np.array(p) - Rm @ np.array(p); return M
POSE = {}
for sd in 'lr':
    k_ = 1 if sd == 'l' else -1; hp, kn_ = np.array(J['thigh_' + sd][0]), np.array(J['calf_' + sd][0]); Tm = about(hp, [0, 1, 0], -k_ * .30) @ about(hp, [1, 0, 0], -.95); POSE['thigh_' + sd] = Tm
    for b in ('calf_', 'foot_', 'ball_'): POSE[b + sd] = Tm @ about(kn_, [1, 0, 0], 1.0)
CF = [f for f in lf]
def hang(o): cloth.drape(o, V2, CF, WM, follow, bones, J, POSE, lambda P: smooth(.050, .105, P[:, 2]), (0, .42, -.90))
shorts = cloth.sheet('shorts', LEGS, ((-.28, -.22, -.27), (.28, .17, .22)), short_gap, .0022, short_cut, h=.0046, faces=5000, hang=hang); parts.append((shorts, 9))
band_ = lambda z0, hh, x0, x1: (lambda P: np.minimum(np.minimum(hh - np.abs(P[:, 2] - z0), np.where(P[:, 1] < -.02, .1, -.1)), np.minimum(np.abs(P[:, 0]) - x0, x1 - np.abs(P[:, 0]))))
parts.append((cloth.garment('hweb', BODY, ((-.19, -.22, .16), (.19, .0, .24)), .0182, .0044, band_(.200, .0150, .085, .150), h=.0026, r=.0012, faces=900), 7)); parts.append((cloth.garment('hbuckle', BODY, ((-.17, -.22, .16), (.17, .0, .24)), .0208, .0066, band_(.200, .0190, .104, .126), h=.0022, r=.003, faces=900), 8))

# under vest and harness the skin sinks in a little, so it never pokes through when a shoulder moves
vf, hf, sf_ = vest_cut(V2), har_cut(V2), short_cut(V2); sf_[(arms > .02) | (warm > .3)] = -.1; vf[(arms > .02) | (w_head > .02) | (V2[:, 2] > .70)] = -.1; hf[(arms > .02) | (warm > .3)] = -.1; sink = np.maximum(smooth(-.002, .026, vf) * .009, smooth(-.002, .022, hf) * .007); sink = np.maximum(sink, smooth(.0, .05, sf_) * .0045)
for o_, n_ in remap.items(): body.data.vertices[n_].co = Vector(V2[o_] - NB[o_] * sink[o_])

def tube(name, pts, r, n=10, cap=True):
    pts = [Vector(p) for p in pts]; vs, fs = [], []
    for k, p in enumerate(pts):
        t = (pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]).normalized(); a = t.cross(Vector((0, 0, 1)) if abs(t.z) < .9 else Vector((1, 0, 0))).normalized(); b = t.cross(a)
        rr = r[k] if hasattr(r, '__len__') else r
        for j in range(n): an = j / n * 2 * np.pi; vs.append(p + (a * np.cos(an) + b * np.sin(an)) * rr)
    for k in range(len(pts) - 1):
        for j in range(n): fs.append([k * n + j, k * n + (j + 1) % n, (k + 1) * n + (j + 1) % n, (k + 1) * n + j])
    if cap: fs += [list(range(n))[::-1], [len(vs) - n + j for j in range(n)]]
    o = make(name, vs, fs); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); return o
fy = min(p.co.y for p in harness.data.vertices)
bar = tube('bar', [(x, fy - .010 + 1.75 * x * x, .200) for x in np.linspace(-.112, .112, 21)], [.0115 if abs(x) < .10 else .0135 for x in np.linspace(-.112, .112, 21)], 12); parts.append((bar, 3))
plate = tube('plate', [(x, fy - .009 + 1.75 * x * x, .200) for x in np.linspace(-.040, .040, 9)], .0165, 12); parts.append((plate, 3))
hook = tube('hook', [(0, fy - .012, .196), (0, fy - .030, .189), (0, fy - .046, .190), (0, fy - .058, .200), (0, fy - .060, .216), (0, fy - .054, .230), (0, fy - .048, .238)], [.0105, .0095, .009, .0088, .0085, .008, .0065], 12); parts.append((hook, 3))

# helmet: an ellipsoid fitted to the skull, trimmed above the brow and below the ears
hv = V2[[i for i in used if w_head[i] > .9 and V2[i][2] > .80]]; hc = (hv.max(0) + hv.min(0)) / 2; skull = V2[[i for i in used if w_head[i] > .9 and V2[i][2] > .845]]
c = np.array([0, (skull[:, 1].max() + skull[:, 1].min()) / 2, skull[:, 2].max() - .098]); R = np.array([skull[:, 0].max() + .024, (skull[:, 1].max() - skull[:, 1].min()) / 2 + .020, .116])
bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=64, v_segments=40, radius=1)
for q in bm.verts:
    x, y, z = q.co; q.co = Vector((c[0] + x * R[0] * (1 - .05 * max(0, z)), c[1] + y * R[1], c[2] + z * R[2] * (1.0 if z > 0 else 1.15)))
def trim(p):
    f = np.clip((c[1] - p.y) / R[1], -1, 1)                  # 1 = front, -1 = back
    return c[2] + (.012 if f > .55 else .012 - .085 * smooth(.55, .25, np.array(f)) if f > -.35 else -.073 + .02 * smooth(-.35, -.9, np.array(f)))
lay = bm.verts.layers.float.new('f'); bmesh.ops.triangulate(bm, faces=bm.faces[:])
for q in bm.verts: q[lay] = q.co.z - trim(q.co)
clip(bm, lay); hem(bm, 6)
me = bpy.data.meshes.new('helmet'); bm.to_mesh(me); bm.free(); helmet = bpy.data.objects.new('helmet', me); scene.collection.objects.link(helmet); [setattr(p, 'use_smooth', True) for p in me.polygons]
apply(helmet, 'SMOOTH', factor=.5, iterations=2); apply(helmet, 'SOLIDIFY', thickness=.014, offset=-1, use_rim=True); apply(helmet, 'BEVEL', width=.004, segments=2, limit_method='ANGLE', angle_limit=.9); apply(helmet, 'DECIMATE', ratio=.62); parts.append((helmet, 5))
def on_skin(p, off): co, k, d = KD.find(p); q = Vector(p); return q if (q - co).dot(Vector(NB[k])) > off else co + Vector(NB[k]) * off
SK0 = SKIN; surf = lambda p, off: (lambda r: r[0] + r[1] * off)(SK0.at(Vector(p)))
jz_ = AT['jaw']; chin = [(.071 * np.sin(a), -.062 - .046 * np.cos(a) ** 1.2, jz_ - .004 + .118 * abs(np.sin(a)) ** 2.6) for a in np.linspace(-np.pi / 2 * .98, np.pi / 2 * .98, 31)]
parts.append((tube('chin', [surf(p, .0024) for p in chin], .0034, 6), 4))
# sunglasses for sport: low and wide, bent far round the head, dark lenses that rise towards the temples and run into broad arms
face_pts = np.array([V2[i] for i in used_h if abs(V2[i][0]) < .066 and abs(V2[i][2] - ez) < .024]); BEND = 6.1; gy = (face_pts[:, 1] - BEND * face_pts[:, 0] ** 2 + np.where((np.abs(face_pts[:, 0]) < .012) & (face_pts[:, 2] < ez + .004), .02, 0)).min() - .0040; gz = ez - .0010
def lens2(x, z, grow=0.):
    u = np.abs(x) - .0365; q = np.clip(u / .031, -1.2, 1.2); v = z - .0012 - .050 * u - .9 * u * u; hw = .0310 + grow; top = .0132 - .0022 * q; low = (.0166 - .0050 * q) * (1 - .30 * smooth(-.30, -1., q)); hh = np.where(v > 0, top, low) + grow; return ((np.abs(u / hw) ** 2.7 + np.abs(v / hh) ** 2.7 + 1e-9) ** (1 / 2.7) - 1) * .0165
def frame2(x, z):
    out = lens2(x, z + .0004, .0022); br = np.maximum(np.abs(x) - .0110, np.abs(z - .0062 + 26 * x * x) - .0034); ends = np.maximum(np.maximum(np.abs(x) - .0700, .050 - np.abs(x)), np.abs(z - .0066 - .10 * (np.abs(x) - .06)) - .0056); return np.maximum(smin(smin(out, br, .0016), ends, .0022), -lens2(x, z, -.0009))
def solid(name, f2, half, hx, hz, h, part, y0=0., dome=0., keep=None):
    X, Y, Z = np.meshgrid(np.arange(-hx, hx + h, h), np.arange(-half - .003, half + .003 + h * .7, h * .7), np.arange(-hz, hz + h, h), indexing='ij'); a = f2(X, Z); b = np.abs(Y) - half; r = min(half * .8, .0011); F = np.minimum(np.maximum(a + r, b + r), 0) + np.hypot(np.maximum(a + r, 0), np.maximum(b + r, 0)) - r
    v, fs, _, _ = cloth.marching_cubes(F, 0, spacing=(h, h * .7, h)); v = v + [-hx, -half - .003, -hz]; v[:, 1] += y0 - dome * np.clip(1 - ((np.abs(v[:, 0]) - .0338) / .030) ** 2 - (v[:, 2] / .024) ** 2, 0, 1) + gy + BEND * v[:, 0] ** 2; v[:, 2] += gz; o = make(name, v, fs[:, ::-1].tolist()); apply(o, 'SMOOTH', factor=.5, iterations=2)
    if len(fs) > keep: apply(o, 'DECIMATE', ratio=keep / len(fs))
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); [setattr(p, 'use_smooth', True) for p in o.data.polygons]; parts.append((o, part)); return o
frame_ = solid('frame', frame2, .0019, .0720, .027, .00085, 16, keep=2300); solid('lenses', lambda x, z: lens2(x, z, .0002), .0008, .0640, .025, .0011, 6, y0=.0002, dome=.0016, keep=900)
def blade(name, pts, hh_, ww, part, n=12):    # a flat arm: rounded section, hh_ tall and ww wide at every point
    vs, fs = [], []
    for k, p in enumerate(pts):
        t = (Vector(pts[min(k + 1, len(pts) - 1)]) - Vector(pts[max(k - 1, 0)])).normalized(); side_ = t.cross(Vector((0, 0, 1))).normalized(); up_ = side_.cross(t)
        for j in range(n): an = j / n * 2 * np.pi; cc, ss = np.cos(an), np.sin(an); vs.append(Vector(p) + side_ * np.sign(cc) * abs(cc) ** .5 * ww[k] / 2 + up_ * np.sign(ss) * abs(ss) ** .5 * hh_[k] / 2)
    for k in range(len(pts) - 1):
        for j in range(n): fs.append([k * n + j, k * n + (j + 1) % n, (k + 1) * n + (j + 1) % n, (k + 1) * n + j])
    fs += [list(range(n))[::-1], [len(vs) - n + j for j in range(n)]]; o = make(name, vs, fs); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); parts.append((o, part))
ear_ = np.array([V2[i] for i in used_h if abs(V2[i][0]) > .072 and abs(V2[i][2] - ez) < .03]); ey1 = J['head'][0][1] + .010; ew = max(.0755, np.percentile(np.abs([V2[i][0] for i in used_h if abs(V2[i][2] - ez - .008) < .010 and abs(V2[i][1] - ey1) < .02]), 60) + .0025)
eb_ = max(V2[i][1] for i in used_h if abs(V2[i][0]) > .079 and .80 < V2[i][2] < ez + .012); bx_ = np.percentile([abs(V2[i][0]) for i in used_h if eb_ - .004 < V2[i][1] < eb_ + .012 and ez - .03 < V2[i][2] < ez + .006 and abs(V2[i][0]) > .05], 30) + .0024; ey1 = eb_ - .012; print('EAR back', round(eb_, 4), 'behind it', round(bx_, 4), 'temple', round(ew, 4))
for sx in (1, -1):
    x0, y0, z0 = .0692, gy + BEND * .0692 ** 2, gz + .0074; P_ = [(sx * (x0 + .0008), y0 - .0012, z0), (sx * (x0 + .0030), y0 + .0050, z0)] + [(sx * (x0 + .0032 + (ew - x0 - .0032) * smooth(0, 1, np.float64(u))), y0 + (ey1 - y0) * u, z0 - .0015 * u) for u in (.16, .30, .45, .60, .75, .90, 1.)] + [(sx * (ew * .4 + bx_ * .6), ey1 + .012, z0 - .006), (sx * bx_, ey1 + .018, z0 - .018), (sx * (bx_ - .001), ey1 + .020, z0 - .030)]
    blade('temple', P_, [.0108, .0124, .0134, .0130, .0116, .0098, .0082, .0070, .0064, .0062, .0064, .0050], [.0040] * 2 + [.0032] * 7 + [.0036, .0040, .0036], 16)

# hair: a full head of it under the locks, then the locks
hz = J['head'][0][2]; ptop = V[used][:, 2].max(); hh_ = ptop - hz; hy0 = J['head'][0][1]
LINE = style.Hairline(hy0); hairline = lambda P: LINE(P) + (.0026 * noise(P * 95, 71) + .0016 * noise(P * 260, 72)) * smooth(.02, .004, np.abs(LINE(P)))       # signed distance: > 0 where hair grows
hd = [f for f, _ in bf if min(w_head[f]) > .55 and max(V2[f][:, 1]) > -9 and min(V2[f][:, 2]) > hz - .03]; HEAD = cloth.Body(V2, hd, NB)
shell_ = cloth.garment('hairshell', HEAD, ((-.11, -.19, hz - .02), (.11, .12, ptop + .04)), -.004, lambda P: .0060 - .0012 * smooth(.850, .885, P[:, 2]) + .0010 * smooth(.010, .035, hairline(P)), lambda P: np.minimum(np.minimum(hairline(P) - .015, (P[:, 2] - .802) * .8), np.where(np.abs(P[:, 0]) > .0745, P[:, 2] - .846, 1)), h=.0036, r=.003, faces=2600)
REST = cloth.Body(V2, [f for f, _ in bf if min(V2[f][:, 2]) > .40 and max(np.abs(V2[f][:, 0])) < .30], NB); cp = lambda P: (P[:, 2] - (c[2] + .010 + .10 * (P[:, 1] - c[1]) * -1 * .35)); print('FACE hat', [round(float(q), 4) for q in (*c, *R)])
LV, LF, LU, LW, LOCK, LT = style.mop(REST, *style.scatter(V2, NB, [f for f in hd], lambda P: (hairline(P) > .0) * np.where(P[:, 2] < .848, (np.abs(P[:, 0]) < .0755) & (P[:, 1] > -.03), True), lambda P: (1 - .55 * smooth(.016, .002, hairline(P))) * (1.14 - .42 * smooth(.880, .920, P[:, 2])), hairline, n=1000), hairline, ptop, hy0, ez)
def hairmesh(name, F, shell=None):
    ids = sorted({i for f in F for i in f}); m = {o: k for k, o in enumerate(ids)}; vs = [LV[i] for i in ids]; tn = [LT[i] for i in ids]; uv, w = [LU[i] for i in ids], [LW[i] for i in ids]; fs = [[m[i] for i in f] for f in F]
    if shell is not None:
        b = len(vs); nv = style.dome(np.array([q.co for q in shell.data.vertices]), ptop, hy0, ez, .88); a = np.arctan2(nv[:, 0], nv[:, 1] - .0); vs += list(nv); o_ = nv - np.array([0, hy0 + .01, ptop - .10]); o_ /= np.linalg.norm(o_, axis=1, keepdims=True); f_ = np.stack([nv[:, 0] * 10, np.full(len(nv), .95), np.full(len(nv), -.55)], 1); f_ -= o_ * (f_ * o_).sum(1, keepdims=True); tn += list(f_ / np.linalg.norm(f_, axis=1, keepdims=True)); uv += [(.125 + .09 * np.sin(q * 9) , .25 + .3 * (ptop - p[2]) / .2) for q, p in zip(a, nv)]; w += [(-1., 0.)] * len(nv); fs += [[b + i for i in p.vertices] for p in shell.data.polygons]
    HGT = np.clip((REST.dist(np.array([list(q) for q in vs]), 8)[0] - .0070) / .080, 0, 1) * 244 + 5      # how far each point stands off the head: wet hair loses that height
    o = make(name, vs, fs); me = o.data; L1, L2 = me.uv_layers.new(name='UVMap'), me.uv_layers.new(name='UV2')
    for l in me.loops: L1.data[l.index].uv = uv[l.vertex_index]; L2.data[l.index].uv = (w[l.vertex_index][0] if w[l.vertex_index][0] < 0 else (np.floor(min(w[l.vertex_index][0] / .2, 1) * 120) * 256 + HGT[l.vertex_index]) / 32767, w[l.vertex_index][1])
    me.normals_split_custom_set_from_vertices([tuple(map(float, t)) for t in tn])      # the normal slot carries the strand direction; the game works out the real one
    M = np.zeros((len(vs), len(bones)), np.float32); M[:, bi['head']] = 1; setweights(o, M); return o
hair = hairmesh('hair', LF, shell_); bpy.data.objects.remove(shell_)

gf = [f for f, _ in bf if min(V2[f][:, 2]) > AT['jaw'] - .035 and max(w_head[f]) > .05 and max(np.abs(V2[f][:, 0])) < .11]; rg = np.random.default_rng(8)
def grow(mask, n):             # random points on the face where mask is likely, with the skin's direction
    A_ = np.concatenate([V2[f][None] if len(f) == 4 else V2[list(f) + [f[-1]]][None] for f in gf]); B_ = np.concatenate([NB[f][None] if len(f) == 4 else NB[list(f) + [f[-1]]][None] for f in gf]); area = np.linalg.norm(np.cross(A_[:, 2] - A_[:, 0], A_[:, 3] - A_[:, 1]), axis=1); k = rg.choice(len(A_), n * 40, p=area / area.sum()); a, b = rg.random((2, n * 40, 1)); w = lambda Q: (Q[k, 0] * (1 - a) + Q[k, 1] * a) * (1 - b) + (Q[k, 3] * (1 - a) + Q[k, 2] * a) * b; p, q = w(A_), w(B_); keep = rg.random(len(p)) < mask(p); return p[keep][:n], (q / np.linalg.norm(q, axis=1, keepdims=True))[keep][:n]
def browmask(P): x_ = np.abs(P[:, 0]); return np.exp(-(((P[:, 2] - (ez + .0195 + .16 * (x_ - .016) - 4.2 * (x_ - .034) ** 2)) / .0036) ** 2)) * smooth(.0125, .019, x_) * smooth(.058, .043, x_) * (P[:, 1] < -.09)
def beard(P):                  # how much stubble there is, 0..1: from the sideburns along the jaw to the chin and the upper lip, thin and without an edge anywhere
    x_, y_, z_ = np.abs(P[..., 0]), P[..., 1], P[..., 2]; t_ = np.clip((y_ - MY) / (-.056 - MY), 0, 1); up_ = MZ + .004 + .056 * t_ ** 1.5; jaw_ = smooth(-.004, .026, up_ - z_) * smooth(AT['jaw'] - .030, AT['jaw'] - .002, z_) * smooth(-.040, -.062, y_)
    tash = np.exp(-((z_ - (MZ + .0145)) / .0050) ** 2) * smooth(MX + .006, MX - .010, x_) * (y_ < MY + .008); return np.maximum(jaw_, .85 * tash) * (1 - lipmask(P, .0022)) * (1 - smooth(.000, .004, NOSE[2] - .0085 - z_) * 0)
def thick(P): x_, y_, z_ = np.abs(P[..., 0]), P[..., 1], P[..., 2]; return np.clip(np.exp(-(((x_) / .030) ** 2 + ((z_ - (AT['jaw'] + .006)) / .022) ** 2)) + np.exp(-(((z_ - (MZ + .0115)) / .0062) ** 2)) * smooth(MX + .010, MX - .004, x_) * (y_ < MY + .012) + .55 * np.exp(-(((x_ - MX - .006) / .007) ** 2 + ((z_ - MZ + .012) / .020) ** 2)) * (y_ < MY + .02), 0, 1)      # the beard is longest and closest on the chin, the lip and round the mouth
# upper brow hairs lie down, lower ones up: they meet along the ridge
bp, bn = grow(browmask, 1650); wv1, wf1, wr1, wt1 = style.whiskers(bp, bn, .0062, .00021, lambda p, n: np.array([np.sign(p[0]) * 1., .2, np.interp(abs(p[0]), [.014, .021, .032, .046, .058], [1.3, .55, .16, -.14, -.42]) - .34 * np.clip((p[2] - (ez + .0195 + .16 * (abs(p[0]) - .016) - 4.2 * (abs(p[0]) - .034) ** 2)) / .0036, -1.2, 1.2)]), 4, .11, short=True); dp, dn = grow(lambda P: beard(P) ** 1.3 * np.where((P[:, 2] > MZ + .003) & (np.abs(P[:, 0]) < MX + .004), 1, .24 + .36 * thick(P)), 3400); tk_ = thick(dp)
# down along the jaw, forward on the chin, and the moustache out to both sides of the lip
wv2, wf2, wr2, wt2 = style.whiskers(dp, dn, (.0044 + .0062 * tk_ * np.where(dp[:, 2] > MZ + .003, .30, 1)) * (.55 + .45 * np.clip(beard(dp), 0, 1)), .00050, lambda p, n: np.array([np.sign(p[0]) * (1.05 if p[2] > MZ + .004 and abs(p[0]) < MX else .10), -.10 if abs(p[0]) < .03 else .22, -1.]), 6, .26, short=True)
# sideburns, and short fine hairs along the edge, so the cut grows out of the skin
bmask = lambda P: (.10 + .90 * smooth(-.0060, .0035, hairline(P))) * (hairline(P) > -.0070) * np.where((P[:, 2] < .850) & (P[:, 1] < -.03), 1, smooth(.014, .006, hairline(P))) * np.where(P[:, 2] < .840, np.abs(P[:, 0]) < .0755, 1) * np.where((P[:, 2] < .850) & (P[:, 1] < -.03), 1., .55)
hp, hn = grow(bmask, 1000); wv3, wf3, wr3, wt3 = style.whiskers(hp, hn, .0085, .00034, lambda p, n: np.array([0, .30, -1.]) if p[2] < .846 and p[1] < -.03 else np.array([p[0] * 3, .9, -.35 if p[2] < .88 else .1]), 9, .20, short=True)
# eyelashes, rooted along the edge of the lids and moving with them
LP, LN, LD, LA, LB, LF_ = [], [], [], [], [], []; r5 = np.random.default_rng(12)
for sx in (1, -1):
    c_ = EYE * [sx, 1, 1]; Q_ = V2[LID[sx]] - c_; m_ = Q_.mean(0); ring_ = LID[sx][np.argsort(np.arctan2(Q_[:, 2] - m_[2], (Q_[:, 0] - m_[0]) * .45))]; m = len(ring_); xa_, xb_ = V2[ring_][:, 0].min(), V2[ring_][:, 0].max(); za_, zb_ = V2[ring_][np.argmin(V2[ring_][:, 0])][2], V2[ring_][np.argmax(V2[ring_][:, 0])][2]
    for k in range(m):
        a_, b_ = ring_[k], ring_[(k + 1) % m]; mid_ = (V2[a_] + V2[b_]) / 2; u_ = (mid_[0] - xa_) / (xb_ - xa_); up_ = mid_[2] > za_ + (zb_ - za_) * u_; ends = smooth(.0, .16, u_) * smooth(1., .90, u_) if sx < 0 else smooth(1., .84, u_) * smooth(0., .10, u_); out_ = (u_ - .5) * 2 * (1 if sx > 0 else 1); n_h = int(np.linalg.norm(V2[a_] - V2[b_]) / (.00036 if up_ else .00075)) + 1
        for j in range(n_h):
            if r5.random() > (ends + .05) * (.62 + .38 * np.sin(k * 2.6 + j * 1.7)): continue
            f_ = (j + r5.random()) / n_h; p_ = V2[a_] * (1 - f_) + V2[b_] * f_; LP.append(p_); LN.append([out_ * .35, -1., .10 if up_ else -.25]); LD.append([out_ * .50 + r5.normal() * .16, -1., (.10 if up_ else -.30) + r5.normal() * .10]); LA.append(a_); LB.append(b_); LF_.append(f_ if up_ else -f_ - 1e-6)
LP, LN, LD, LA, LB, LF_ = [np.array(q) for q in (LP, LN, LD, LA, LB, LF_)]; LN /= np.linalg.norm(LN, axis=1, keepdims=True); it_ = iter(range(len(LP))); wv4, wf4, wr4, wt4 = style.whiskers(LP, LN, np.where(LF_ >= 0, .0062, .0030) * r5.uniform(.6, 1.12, len(LP)), .00019, lambda p, n: LD[next(it_)], 13, .05, curl=1.25); print('FACE lashes', len(LP))
fv = np.concatenate([wv1, wv2, wv3, wv4]); ff = wf1 + [tuple(i + len(wv1) for i in f) for f in wf2] + [tuple(i + len(wv1) + len(wv2) for i in f) for f in wf3] + [tuple(i + len(wv1) + len(wv2) + len(wv3) for i in f) for f in wf4]; hairface = make('hairface', fv, ff); L1, L2 = hairface.data.uv_layers.new(name='UVMap'), hairface.data.uv_layers.new(name='UV2')
TONE_ = np.random.default_rng(31).beta(1.6, 2.2, len(fv) // 3 + 1)      # no two brow hairs have the same colour
for l in hairface.data.loops: L1.data[l.index].uv = (.1, float(TONE_[l.vertex_index // 3])) if l.vertex_index < len(wv1) else (.2, float(TONE_[l.vertex_index // 3])) if l.vertex_index < len(wv1) + len(wv2) else (.9 if l.vertex_index < len(wv1) + len(wv2) + len(wv3) else .4, .5); L2.data[l.index].uv = (-1. if l.vertex_index < len(wv1) else -2., .5)
hairface.data.normals_split_custom_set_from_vertices([tuple(map(float, t)) for t in np.concatenate([wt1, wt2, wt3, wt4])]); near_ = np.array([KD.find(p)[1] for p in np.concatenate([bp[wr1], dp[wr2], hp[wr3]])]); M = np.zeros((len(fv), len(bones)), np.float32); M[:, bi['head']] = 1; M[len(wv1):len(wv1) + len(wv2)] = WM[near_[len(wv1):len(wv1) + len(wv2)]]; setweights(hairface, M); fl_h = np.abs(LF_[wr4])[:, None]; setface(hairface, lambda dv: np.concatenate([dv[near_], dv[LA[wr4]] * (1 - fl_h) + dv[LB[wr4]] * fl_h]))
# the hair on forearms and chest, bleached: it catches the light at the edge of an arm
FT = np.array([(f[0], f[k], f[k + 1]) for f, _ in bf if max(w_head[f]) < .05 for k in range(1, len(f) - 1)]); rh = np.random.default_rng(17); ar_ = np.linalg.norm(np.cross(V2[FT[:, 1]] - V2[FT[:, 0]], V2[FT[:, 2]] - V2[FT[:, 0]]), axis=1); k_ = rh.choice(len(FT), 90000, p=ar_ / ar_.sum()); q_ = rh.dirichlet((1, 1, 1), 90000); FP, FN = [(A[FT[k_]] * q_[..., None]).sum(1) for A in (V2, NB)]; FN /= np.linalg.norm(FN, axis=1, keepdims=True); FD, FQ, FL = np.zeros((90000, 3)), np.zeros(90000), np.zeros(90000)
for sd in 'lr':
    m_ = (FP[:, 0] > 0) == (sd == 'l'); k1 = 1 if sd == 'l' else -1; h_, t_ = [np.array(q) for q in J['lowerarm_' + sd][:2]]; a_ = (t_ - h_) / np.linalg.norm(t_ - h_); u_ = ((FP - h_) @ a_) / np.linalg.norm(t_ - h_); on_ = m_ & (np.abs(FP[:, 0]) > .30) & (u_ > -.22) & (u_ < .98); side_ = np.cross(a_, FN); outer = smooth(-.75, .35, FN @ np.array([k1 * .55, .35, .76])); FQ += on_ * smooth(-.22, .15, u_) * (.10 + .90 * outer); FD[on_] = (a_ * .75 + side_ * (.55 * k1) + [0, 0, -.25])[on_]; FL += on_ * .0165
on_ = (np.abs(FP[:, 0]) < .10) & (FP[:, 1] < -.03) & (FP[:, 2] > .52) & (FP[:, 2] < .655) & (vest_cut(FP) < .001); FQ += on_ * 1.0 * np.exp(-(FP[:, 0] / .05) ** 2) * smooth(.655, .60, FP[:, 2]); FD[on_] = np.stack([-FP[on_, 0] * 9, 0 * FP[on_, 0], -.6 + 0 * FP[on_, 0]], 1); FL += on_ * .0125
FQ *= .35 + .65 * smooth(-.4, .4, fbm(FP * 40, 2, 18)); ok_ = np.nonzero(rh.random(90000) < FQ * .55)[0][:1900]; FP, FN, FD, FL = FP[ok_], FN[ok_], FD[ok_], FL[ok_]; it2 = iter(FD); fzv, fzf, fzr, fzt = style.whiskers(FP - FN * .0006, FN, FL * rh.uniform(.55, 1.15, len(FL)), .00060, lambda p, n: next(it2), 19, .30, short=True); fuzz = make('fuzz', fzv, fzf); fuzz.data.normals_split_custom_set_from_vertices([tuple(map(float, t)) for t in fzt]); setweights(fuzz, (WM[FT[k_[ok_]]] * q_[ok_][..., None]).sum(1)[fzr]); print('FACE fuzz', len(ok_))
# eyes, teeth and tongue
ids_e, fe, ce, ue = [], [], [], []; mp = {}
for g_ in ('helper-l-eye', 'helper-r-eye', 'helper-upper-teeth', 'helper-lower-teeth', 'helper-tongue'):
    fs_ = [faces[f][0] for f in groups[g_]]; idx_ = sorted({i for f in fs_ for i in f}); P_e = V[idx_]; c_e = P_e.mean(0)
    for i in idx_:
        mp[i] = len(ids_e); ids_e.append(i); d_ = np.hypot(V[i][0] - c_e[0], V[i][2] - c_e[2]); fr_ = V[i][1] < c_e[1]
        # the eye is drawn by the game from a position on it: pupil, iris and white. Teeth get darker towards the gums and the back of the mouth
        k_ = smooth(P_e[:, 1].max(), P_e[:, 1].min(), V[i][1]); ue.append(((V[i][0] - c_e[0]) / .0139, (V[i][2] - c_e[2]) / .0139) if 'eye' in g_ and fr_ else (2., 0.) if 'eye' in g_ else (50., 0.) if 'tongue' in g_ else (20 + np.arctan2(V[i][0], -(V[i][1] + .112)) * .036 / .0078, ((V[i][2] - P_e[:, 2].min()) if 'upper' in g_ else (P_e[:, 2].max() - V[i][2])) / np.ptp(P_e[:, 2]) + (0 if 'upper' in g_ else 2)))
        ce.append((1, 1, 1, 1) if 'eye' in g_ else (.10, .032, .028, 1) if 'tongue' in g_ else (*[.14 + .86 * k_ ** 1.6] * 3, 1))
    fe += [[mp[i] for i in f] for f in fs_]
EV_ = V[ids_e].copy(); up_ = set(i for f in groups['helper-upper-teeth'] for i in faces[f][0])
eyes = make('eyes', EV_, fe, [[ue[i] for i in f] for f in fe]); a = eyes.data.attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.array(ce, np.float32).ravel()); eyes.data.color_attributes.active_color = eyes.data.color_attributes['Col']; M = np.zeros((len(ids_e), len(bones)), np.float32); M[:, bi['head']] = 1; setweights(eyes, M); setface(eyes, lambda dv: dv[ids_e])

# cap, worn backwards
def head_r(P): return cloth.Body.dist(HEAD, P, 8)[0]
cap = cloth.sheet('cap', HEAD, ((-.13, -.21, hz + .02), (.13, .15, ptop + .05)), lambda P: .0070 + .006 * smooth(.02, .08, cp(P)), .0024, cp, h=.0044, faces=1800); apply(cap, 'SMOOTH', factor=.5, iterations=4); parts.append((cap, 10)); ed = np.array([q.co for q in cap.data.vertices]); ed = ed[cp(ed) < .008]; RX, RY0, RY1 = np.abs(ed[:, 0]).max(), ed[:, 1].min(), ed[:, 1].max(); cy_ = (RY0 + RY1) / 2; ry = (RY1 - RY0) / 2; vs, fs = [], []
for i in range(29):
    a = (i / 28 - .5) * 2 * 1.10; bx, by = np.sin(a) * RX, cy_ + np.cos(a) * ry
    for k in range(7): u = k / 6; vs.append((bx * (1 + .04 * u), by - .003 + u * .070 * max(0, np.cos(a * .80)) ** .6, c[2] + .010 - .035 * (by - c[1]) + .004 - .024 * u * u - .020 * (np.sin(a) ** 2) * u))
for i in range(28):
    for k in range(6): fs.append([i * 7 + k, i * 7 + k + 1, (i + 1) * 7 + k + 1, (i + 1) * 7 + k])
brim = make('brim', vs, fs); apply(brim, 'SOLIDIFY', thickness=.0038, offset=0, use_rim=True); parts.append((brim, 10)); parts.append((tube('button', [(0, c[1], ed[:, 2].max() + 9), (0, c[1], 0)], .001, 4), 10)) if 0 else None

# necklace with a shark tooth, watch on the left wrist, cords on the right
nk = [surf((np.sin(a) * .088, -.030 - .075 * np.cos(a), .655 - .052 * max(0, np.cos(a)) ** 1.4 + .012 * min(0, np.cos(a))), .0026) for a in np.linspace(-np.pi, np.pi, 57)]; parts.append((tube('cord', nk, .0019, 6, cap=False), 11)); nf = nk[28]; parts.append((tube('tooth', [nf + Vector((0, -.002, .002)), nf + Vector((0, -.0045, -.007)), nf + Vector((0, -.004, -.016)), nf + Vector((.001, -.002, -.026))], [.0030, .0062, .0042, .0006], 8), 12))
def ring(sd, at, off, half, thick, name, part):
    h_, t_ = [np.array(q) for q in J['lowerarm_' + sd][:2]]; ax_ = (t_ - h_) / np.linalg.norm(t_ - h_); o_ = h_ + (t_ - h_) * at; u_ = np.cross(ax_, [0, 1, 0]); u_ /= np.linalg.norm(u_); w_ = np.cross(ax_, u_); vs, fs, m = [], [], 40
    for j in range(m):
        d_ = u_ * np.cos(j / m * 2 * np.pi) + w_ * np.sin(j / m * 2 * np.pi)
        for e in (-half, half): vs.append(surf(o_ + ax_ * e + d_ * .032, off))
    for j in range(m): fs.append([j * 2, j * 2 + 1, (j + 1) % m * 2 + 1, (j + 1) % m * 2])
    o = make(name, vs, fs); apply(o, 'SOLIDIFY', thickness=thick, offset=1, use_rim=True); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); parts.append((o, part)); return o_, ax_
o_, ax_ = ring('l', .905, .0010, .0095, .0022, 'strap_w', 13)
G_ = lambda n: np.array(J[n][0]); wr_ = G_('hand_l'); al_ = nu_ = (G_('middle_01_l') - wr_) / np.linalg.norm(G_('middle_01_l') - wr_); fl_ = np.array(J['middle_03_l'][1]) - np.array(J['middle_03_l'][0]); fl_ /= np.linalg.norm(fl_); dor_ = -(fl_ - al_ * (fl_ @ al_)); dor_ -= ax_ * (dor_ @ ax_); dor_ /= np.linalg.norm(dor_); top_ = surf(o_ + dor_ * .03, .001); dn_ = Vector(dor_); parts.append((tube('dial', [top_, top_ + dn_ * .0075, top_ + dn_ * .0095, top_ + dn_ * .0100], [.0190, .0190, .0176, .0150], 28), 14))
for q, (at, th_) in enumerate(((.860, .0030), (.885, .0022), (.912, .0036))): ring('r', at, .0006, .0018 + .0008 * (q == 2), th_, 'band%d' % q, 15)

ids = []
for o, k in parts:
    M = np.zeros((len(o.data.vertices), len(bones)), np.float32)
    if k in (5, 6, 10, 16) or o.name.startswith('chin'): M[:, bi['head']] = 1
    elif k == 14: M[:, bi['lowerarm_l']] = 1
    elif k in (13, 15): M[:, bi['lowerarm_l' if k == 13 else 'lowerarm_r']] = 1
    elif k == 3 or o.name.startswith('strap'): M[:, bi['spine_01']] = .5; M[:, bi['pelvis']] = .5
    else:
        for q in o.data.vertices:
            for co, i, d in KD.find_n(q.co, 18): M[q.index] += WM[i] / (d * d + 2e-4)
        for b, i in bi.items():                             # garments never follow the arms, so they don't stretch when an arm goes up
            if b.startswith(('upperarm', 'lowerarm') + fingers) or k == 11 and b.startswith('head'): M[:, bi['spine_03']] += M[:, i] * .8; M[:, bi['clavicle_l' if b.endswith('l') else 'clavicle_r']] += M[:, i] * .2; M[:, i] = 0
            if b.startswith('thigh') and k in (2, 7, 8): zv_ = np.array([q.co.z for q in o.data.vertices]); go_ = 1 - (.32 * smooth(.205, .125, zv_) if k == 2 else 0); M[:, bi['pelvis']] += M[:, i] * go_; M[:, i] = M[:, i] * (1 - go_)      # a waist harness stays on the hips when the legs move
        M /= M.sum(1, keepdims=True)
        if k == 1:
            Pv = np.array([q.co for q in o.data.vertices]); zb_ = .525 + .098 * smooth(-.045, .045, Pv[:, 1]); nk_ = -smin(-neckline(Pv), Pv[:, 2] - zb_, .010); us_ = [i for i in used if .2 < V2[i][2] < .75 and abs(V2[i][0]) < .32]
            Pv, M = edges.lay(Pv, M, np.minimum(armhole(Pv), np.maximum(nk_, .012)), np.array([body.data.vertices[remap[i]].co for i in us_]), NB[us_], WM[us_]); o.data.vertices.foreach_set('co', Pv.astype(np.float32).ravel()); o.data.update()
    setweights(o, M); a = o.data.attributes.new('part', 'INT', 'FACE'); a.data.foreach_set('value', np.full(len(o.data.polygons), k, np.int32))
bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o, _ in parts]; bpy.context.view_layer.objects.active = harness; bpy.ops.object.join(); gear = harness; gear.name = 'gear'
sel(gear); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.1, island_margin=.004); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.003); bpy.ops.object.mode_set(mode='OBJECT')
SETS = {'vest': (1,), 'bare': (11, 12, 13, 14, 15), 'shorts': (9,), 'helmet': (4, 5), 'cap': (10,), 'shades': (6, 16)}; pieces = {'gear': gear}
for nm_, ks in SETS.items():
    ids_ = np.zeros(len(gear.data.polygons), np.int32); gear.data.attributes['part'].data.foreach_get('value', ids_); sel(gear); scene.tool_settings.mesh_select_mode = (False, False, True); gear.data.vertices.foreach_set('select', np.zeros(len(gear.data.vertices), bool)); gear.data.edges.foreach_set('select', np.zeros(len(gear.data.edges), bool)); gear.data.polygons.foreach_set('select', np.isin(ids_, ks)); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.separate(type='SELECTED'); bpy.ops.object.mode_set(mode='OBJECT'); o = next(q for q in bpy.context.selected_objects if q is not gear); o.name = nm_; o.data.name = nm_; pieces[nm_] = o

# ---------- painting
def tris(ob, idf):
    me = ob.data; me.calc_loop_triangles(); uvl = me.uv_layers.active.data; co = np.array([q.co for q in me.vertices]); no = np.array([q.normal for q in me.vertices])
    lt = me.loop_triangles; L = np.array([t.loops for t in lt]); Q = np.array([t.vertices for t in lt]); uv = np.array([u.uv for u in uvl]); return uv[L], co[Q], no[Q], np.array([idf(t.polygon_index) for t in lt])
def hexc(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
def paint(C, mask, col): m = np.clip(mask, 0, 1)[..., None]; C[:] = C * (1 - m) + (hexc(col) if isinstance(col, str) else col) * m
FONTS = ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf']; FONT = next(p for p in FONTS if os.path.exists(p))
def stamp(txt, w, h, slant=.22):
    im = Image.new('L', (w * 2, h * 2), 0); f = ImageFont.truetype(FONT, int(h * 1.55)); d = ImageDraw.Draw(im); bb = d.textbbox((0, 0), txt, font=f); d.text((w - (bb[2] - bb[0]) / 2 - bb[0], h - (bb[3] - bb[1]) / 2 - bb[1]), txt, fill=255, font=f)
    im = im.transform(im.size, Image.AFFINE, (1, slant, -slant * h, 0, 1, 0), Image.BICUBIC); return np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255
def project(S, a, b):       # sample a stamp with a, b in 0..1
    h, w = S.shape; x = (a * (w - 1)).astype(int); y = ((1 - b) * (h - 1)).astype(int); ok = (a > 0) & (a < 1) & (b > 0) & (b < 1); return np.where(ok, S[np.clip(y, 0, h - 1), np.clip(x, 0, w - 1)], 0)

def ao(ob, size, hide=()):
    img = bpy.data.images.new('ao' + ob.name, size, size); mat = bpy.data.materials.new('b'); mat.use_nodes = True; n = mat.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; mat.node_tree.nodes.active = n
    ob.data.materials.clear(); ob.data.materials.append(mat); scene.render.engine = 'CYCLES'; scene.cycles.samples = 24 if S > 1024 else 6; scene.cycles.device = 'CPU'
    if not scene.world: scene.world = bpy.data.worlds.new('w')
    scene.world.light_settings.distance = .22
    for q in bpy.data.objects: q.hide_render = q.name in hide and q is not ob
    sel(ob); bpy.ops.object.bake(type='AO', margin=6); a = np.array(img.pixels[:], np.float32).reshape(size, size, 4)[..., 0]; return a

S = int(os.environ.get('TEX', 2048)); AS = min(1024, S)
import time; t00 = time.time(); log = lambda m: print('STEP', m, round(time.time() - t00, 1), flush=True)
T = tris(body, lambda i: 0); P, N, I = raster(S, *T); ok = I >= 0
cv = cuffs(P)
log('raster'); sun = fbm(P * 9, 4, 3); mz = P[..., 2]; head_ = smooth(.66, .74, mz); base_ = anatomy.load(D + 'skin/bronze.png', S); ok3 = I >= 0; mean_ = base_[ok3 & (mz > -.3)].mean(0); low_ = np.stack([box(np.where(ok3, base_[..., q], 0), S // 44) for q in range(3)], 2) / np.maximum(box(ok3.astype(np.float32), S // 44), 1e-3)[..., None]; base_ = base_ * (1 + ((mean_ / np.maximum(low_, .05)) - 1) * (.92 * (1 - head_))[..., None]); C = np.clip(hexc('#a37f6b') * (base_ / mean_) ** 1.05, 0, 1).astype(np.float32); pit_ = np.maximum.reduce([np.exp(-(np.linalg.norm(P - (np.array(J['upperarm_' + q][0]) * .86 + np.array(J['upperarm_' + q][1]) * .14 + [0, 0, -.085]), axis=2) / .105) ** 2) for q in 'lr']); fine_ = anatomy.detail(D + 'skin/dark.png', S) * (1 - head_) + (.35 + .65 * anatomy.detail(D + 'skin/old.png', S)) * head_; C *= (np.clip(fine_, .5, 1.45) ** ((.85 - .72 * pit_) * (1 - .50 * smooth(-.10, -.25, mz))))[..., None]; C *= (1 + .05 * sun)[..., None]
mz = P[..., 2]; py = P[..., 1]; px = np.abs(P[..., 0]); gs = lambda q, m, w: np.exp(-((q - m) / w) ** 2)
def flush(m, k): m = np.clip(m, 0, 1) * k * (.75 + .5 * smooth(-.3, .4, fbm(P * 30, 3, 12))); C[:] = C * (1 - m[..., None] * np.array([.02, .26, .30]))
nz_ = NOSE[2]; ez_ = EYE[2]; face = (py < -.09) & (mz > AT['jaw']); nose = gs(mz, nz_ + .004, .015) * gs(px, 0, .015) * (py < NOSE[1] + .032); cheek = gs(mz, ez_ - .030, .015) * gs(px, EYE[0] + .014, .017) * (py < -.10); flush(nose * face, .52); flush(cheek * face, .30); flush(smooth(.072, .082, px) * gs(mz, .806, .035) * (mz > .76), .62); flush(smooth(.76, .70, mz) * smooth(.56, .66, mz), .14)
# years in the sun: shoulders, neck and forearms redder in patches, freckles where the light falls, and a paler skin where the vest sits
burnt = smooth(.40, .60, mz) * smooth(.74, .66, mz) * smooth(-.25, .55, N[..., 2]); fore = smooth(.33, .37, px) * (mz < .5) * smooth(-.4, .5, N[..., 2] + .4 * N[..., 1]); blot = smooth(-.35, .45, fbm(P * 16, 3, 24)); flush(burnt * (.25 + .75 * blot), .46); flush(fore * (.2 + .8 * blot), .26); C *= (1 - .17 * fore + .06 * smooth(.20, .24, px) * (mz < .55) * (mz > 0) * (1 - fore))[..., None]; flush(gs(mz, .600, .05) * gs(px, 0, .075) * (py < 0) * (.4 + .6 * blot), .30); flush(smooth(.05, .40, fbm(P * 34, 3, 25)) * (1 - head_), .17); C *= (1 + .06 * fbm(P * 21, 3, 26) * (1 - .6 * head_))[..., None]
where = np.clip(1.05 * (nose + cheek) * face + .85 * burnt + .42 * fore + .25 * smooth(.35, .55, mz) * (1 - head_) + .30 * face * gs(mz, ez_ + .045, .02), 0, 1); fr1 = smooth(.50, .72, noise(P * 520, 21)) * smooth(-.15, .45, fbm(P * 40, 2, 22)); fr2 = smooth(.62, .80, noise(P * 270, 27)) * smooth(-.1, .5, fbm(P * 22, 2, 28)); paint(C, where * np.maximum(fr1 * .34, fr2 * .42), '#7a4a30')
lips = lipmask(P); paint(C, lips * .78, '#976c5c'); part_ = np.exp(-((mz - lipline(P[..., 0])) / .0011) ** 2) * smooth(MX + .001, MX - .006, px) * (py < MY + .006); paint(C, part_ * .55, '#4a2320')
sock = 1.8 * np.exp(-(((px - EYE[0]) / .021) ** 2 + ((mz - ez_ - .003) / .017) ** 2)) * (py < -.09); C[:] = C * (1 - .55 * sock[..., None]) + C[face].mean(0) * 1.02 * .55 * sock[..., None]      # the photo's red eyelids
stub = beard(P) * (.62 + .38 * thick(P)); hairs = smooth(.15, .7, noise(P * np.array([1150, 1150, 900]), 9)); paint(C, stub * (.52 + .30 * hairs) * (.70 + .30 * smooth(-.5, .4, fbm(P * 45, 2, 14))), '#443225')
brow = browmask(P.reshape(-1, 3)).reshape(S, S); paint(C, brow * (.44 + .22 * smooth(-.3, .5, noise(np.stack([P[..., 0] * 260, P[..., 1] * 260, (P[..., 2] - .30 * px) * 1500], 2), 47))), '#5b4633'); hl_ = hairline(P.reshape(-1, 3)).reshape(S, S); hl_[(px > .0765) & (mz < .848)] = -.01; scalp_ = smooth(-.0055, .010, hl_ + .005 * fbm(P * 110, 2, 19)) * (mz > .72); roots_ = smooth(-.2, .6, noise(P * np.array([900, 900, 700]), 23)); paint(C, scalp_ * (.50 + .44 * np.maximum(roots_, smooth(.001, .009, hl_))), '#4a3727')
# hands: knuckles, nails, tendons, creases in the palm
Hh = np.zeros((S, S), np.float32); nail = np.zeros((S, S), np.float32); nu = lambda a: np.array(a, float) / (np.linalg.norm(a) + 1e-9)
FULL = (P, N, C, Hh, nail, mz, py, cv)
for sd in 'lr':
    P, N, C, Hh, nail, mz, py, cv = FULL; SEL = np.nonzero(((P[..., 0] > 0) == (sd == 'l')) & (cv < .006) & (mz < .5)); P, N, C, Hh, nail, mz, py, cv = [a[SEL][:, None] for a in FULL]
    sid = (P[..., 0] > 0) == (sd == 'l'); G = lambda n: (np.array(J[n + '_' + sd][0]), np.array(J[n + '_' + sd][1])); wr = G('hand')[0]; fl = nu(G('middle_03')[1] - G('middle_03')[0]) - nu(G('middle_01')[1] - G('middle_01')[0]); al = nu(G('middle_01')[0] - wr); dor = -nu(fl - al * (fl @ al)); hand = sid & (np.linalg.norm(P - wr, axis=2) < .24) & (cv < .004); up = smooth(.05, .5, N @ dor) * hand
    for f in ('thumb', 'index', 'middle', 'ring', 'pinky'):
        a1, a2, a3 = G(f + '_01'), G(f + '_02'), G(f + '_03'); d3 = nu(a3[1] - a3[0]); d1 = nu(a1[1] - a1[0]); dn = dor if f != 'thumb' else nu(np.cross(nu(G('index_01')[0] - wr), nu(G('pinky_01')[0] - G('index_01')[0])) * (1 if sd == 'l' else -1) * 0 + dor * .55 + nu(G('thumb_01')[0] - G('pinky_01')[0]) * .8); dn3 = nu(dn - d3 * (dn @ d3)); lt = np.cross(d3, dn3); L3 = np.linalg.norm(a3[1] - a3[0]); q = P - a3[0]; t = q @ d3 / L3; w = q @ lt; top = smooth(.25, .6, N @ dn3) * hand; r = np.sqrt(((t - .80) / .36) ** 2 + (np.abs(w) / (.0062 if f != 'pinky' else .0050)) ** 2.0); near = (np.linalg.norm(q - (q @ d3)[..., None] * d3, axis=2) < .014) & (t > .2) & (t < 1.6)
        nl = smooth(1.0, .93, r) * top * near; nail = np.maximum(nail, nl); Hh += near * top * (-.00035 * np.exp(-((r - 1.04) / .10) ** 2)); paint(C, nl * .75, '#d3a693'); paint(C, nl * smooth(1.10, 1.14, t) * .7, '#e6d6c6')
        for (h, _), k, wd in ((a2, 1., .0075), (a3, .8, .0060), (a1, .6, .0110)):
            dd = nu(h - (a1[0] if h is not a1[0] else wr)); q2 = P - h; tt = q2 @ dd; rad = np.linalg.norm(q2 - tt[..., None] * dd, axis=2); m = np.exp(-(tt / wd) ** 2) * (rad < .017) * hand; flush(m * up, .46 * k)
            if h is not a1[0]: Hh -= .00034 * m * up * np.maximum(0, np.sin(tt * 2100 + 2.2 * fbm(P * 120, 2, 33))) ** 2; Hh -= .0005 * np.exp(-(tt / .0010) ** 2) * (rad < .017) * hand * (1 - up)
        if f != 'thumb': ln = a1[0] - wr; LL = np.linalg.norm(ln); ln = ln / LL; q = P - wr; tt = q @ ln; rad = np.linalg.norm(q - tt[..., None] * ln, axis=2); lat = q @ nu(np.cross(ln, dor)); Hh += .0011 * np.exp(-(lat / .0030) ** 2) * smooth(.15, .4, tt / LL) * smooth(1.02, .85, tt / LL) * up * (rad < .03)
    pal = hand * smooth(.2, .6, -(N @ dor)); crease = band(fbm(P * 34, 2, 44), .02, .030, .02) + .8 * band(fbm(P * 30 + 7, 2, 45), .05, .026, .02); Hh -= .00045 * crease * pal; flush(pal, .30); paint(C, pal * .22, '#d9a98f')
    ft, bl = np.array(J['foot_' + sd][0]), np.array(J['ball_' + sd][0]); fo = sid & (mz < -.70) & (cv < .004); tp = fo * smooth(.3, .7, N[..., 2])
    for k in (-1.4, -.6, .2, 1.0): a_, b_ = ft + [k * .004, -.01, 0], bl + [k * .020, 0, 0]; ln = b_ - a_; LL = np.linalg.norm(ln[:2]); u = ((P[..., 0] - a_[0]) * ln[0] + (py - a_[1]) * ln[1]) / LL ** 2; off = (P[..., 0] - a_[0]) * ln[1] / LL - (py - a_[1]) * ln[0] / LL; Hh += .0010 * np.exp(-(off / .0034) ** 2) * smooth(.15, .4, u) * smooth(1.05, .85, u) * tp
    flush(fo * smooth(-.79, -.81, mz), .45); flush(fo * gs(mz, -.745, .02), .25)
    for a, b in zip(FULL[2:5], (C, Hh, nail)): a[SEL] = b[:, 0]
P, N, C, Hh, nail, mz, py, cv = FULL
limb = smooth(.24, .27, px) * (mz < .5) * (cv > -.02) + (mz < -.15) * (cv > -.03); fine = smooth(.50, .72, noise(P * np.array([700, 700, 130]), 61)) * smooth(-.2, .4, fbm(P * 24, 2, 62)); paint(C, limb * fine * np.where(mz < -.15, .18, .13), '#5a4230')
for sd in 'lr':
    e, k = np.array(J['lowerarm_' + sd][0]), np.array(J['calf_' + sd][0]); flush(np.exp(-(np.linalg.norm(P - e, axis=2) / .045) ** 2) * smooth(0, .5, N[..., 1]), .28); flush(np.exp(-(np.linalg.norm(P - k, axis=2) / .055) ** 2) * smooth(0, .5, -N[..., 1]), .34)
    a, L = along(P, 'lowerarm_' + sd); on_ = ((P[..., 0] > 0) == (sd == 'l')) & (px > .33) & (a > .02) & (a < L); Hh += .00075 * on_ * band(fbm(P * np.array([16, 16, 11]), 2, 71), 0, .055, .05) * smooth(.0, .5, fbm(P * 9, 2, 72) + .35)
INK = np.zeros((S, S), np.float32); art = style.sleeve(FONT)
def round_arm(sd, zero):       # unroll an arm: how far down it (0 shoulder, 1 wrist) and which way round
    a, L = along(P, 'upperarm_' + sd); b, L2 = along(P, 'lowerarm_' + sd); h1, h2 = np.array(J['upperarm_' + sd][0]), np.array(J['lowerarm_' + sd][0]); up1, up2 = nu(np.array(J['upperarm_' + sd][1]) - h1), nu(np.array(J['lowerarm_' + sd][1]) - h2); w = smooth(-.03, .03, b); ax_ = up1 * (1 - w[..., None]) + up2 * w[..., None]; ax_ /= np.linalg.norm(ax_, axis=2, keepdims=True); o = P - h2; o = o - (o * ax_).sum(2, keepdims=True) * ax_
    x_ = np.array(zero, float) - ax_ * (ax_ @ np.array(zero, float))[..., None]; x_ /= np.linalg.norm(x_, axis=2, keepdims=True) + 1e-9; y_ = np.cross(ax_, x_); return np.where(b < 0, a / L * .5, .5 + b / L2 * .5), np.arctan2((o * y_).sum(2), (o * x_).sum(2)) / (2 * np.pi)
t_, g_ = round_arm('l', [1, 0, .5]); on_ = (P[..., 0] > .17) & (mz < .62) & (mz > .02); INK = np.maximum(INK, style.tile(art, g_ + .5, np.clip((t_ - .01) / .93, 0, .999)) * on_ * smooth(-.0, .06, t_) * smooth(.96, .95, t_) * (1 - np.clip(vest_cut(P.reshape(-1, 3)).reshape(S, S) * 200, 0, 1)))
co_ = style.coords(FONT); a, L = along(P, 'lowerarm_r'); t_, g_ = round_arm('r', [-.55, -.5, .55]); on_ = (P[..., 0] < -.33); INK = np.maximum(INK, project(co_, .5 + (a / L - .47) / .62, .5 - g_ / .30) * on_)
# a kite on the right calf
kn_ = np.array(J['calf_r'][0]); on_ = (P[..., 0] < 0) & (mz < -.40) & (mz > -.62); INK = np.maximum(INK, project(style.kite_ink(), .5 + (P[..., 1] - kn_[1] - .020) / .078, .5 + (mz + .485) / .082) * on_ * (N[..., 0] < -.10))
soft = np.asarray(Image.fromarray((INK * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(S / 2600)), np.float32) / 255; paint(C, soft * (.80 + .08 * fbm(P * 60, 2, 81)), '#1d2a33')
oily = np.clip(burnt * .9 + gs(mz, ez_ + .045, .024) * gs(px, 0, .045) * face + .9 * np.clip(nose, 0, 1) + .55 * cheek * face + .35 * fore + .4 * gs(mz, .60, .04) * gs(px, 0, .10) * (py < 0), 0, 1) * smooth(-.55, .25, fbm(P * 13, 3, 29)); RO = np.full((S, S), .57, np.float32) - .17 * oily + .06 * noise(P * 300, 6) - .05 * lips + head_ * (.09 + .13 * fbm(P * 85, 3, 41) + .10 * noise(P * 430, 42) + .10 * (1 - np.clip(fine_, .6, 1.2))) - .28 * nail - .07 * np.clip(nose, 0, 1); brow_ = smooth(.030, .040, mz - ez_) * smooth(.085, .070, mz - ez_) * smooth(.056, .036, px) * (py < -.09); H = (.00013 * noise(P * 420, 7) + .00011 * noise(P * 900, 8)) * (1 - .52 * head_ + .55 * brow_) - .00016 * brow_ * np.maximum.reduce([np.exp(-((mz - ez_ - z_ - .0022 * np.sin(px * 75 + z_ * 310) - .0012 * noise(P * 60, 48)) / .0011) ** 2) for z_ in (.041, .052, .063)]) * smooth(-.5, .3, noise(P * 45, 49)) + .00004 * hairs * stub + Hh
def ramp(t, cols): t = np.clip(t, 0, 1) * (len(cols) - 1); q = np.array([hexc(c_) for c_ in cols]); i_ = np.minimum(t.astype(int), len(cols) - 2); f_ = (t - i_)[..., None]; return q[i_] * (1 - f_) + q[i_ + 1] * f_
def line_(ax_, az_, bx_, bz_, w, d, sag=0.):     # a groove from a to b on the face, both sides
    u_ = np.array([bx_ - ax_, bz_ - az_]); L_ = np.linalg.norm(u_); u_ /= L_; t_ = ((px - ax_) * u_[0] + (mz - az_) * u_[1]) / L_; o_ = -(px - ax_) * u_[1] + (mz - az_) * u_[0] - sag * np.sin(np.pi * np.clip(t_, 0, 1)); return d * np.exp(-(o_ / w) ** 2) * smooth(-.05, .30, t_) * smooth(1.05, .6, t_)
ec_ = EYE[0] + .0190; FW = np.zeros((S, S), np.float32)
for dz1, dz2, d_ in ((.002, .010, .00042), (-.001, .0005, .00050), (-.004, -.009, .00042)): FW = np.maximum(FW, line_(ec_, ez_ + dz1, ec_ + .012, ez_ + dz1 + (dz2 - dz1) * .7, .0010, d_))
RELIEF = SCAN.relief(S, vt, V); FW = np.maximum(FW, .0010 * RELIEF['_grin']); FW = np.maximum(FW, line_(EYE[0] - .012, ez_ - .0125, EYE[0] + .016, ez_ - .0135, .0013, .00035, -.002))
FW = np.maximum(FW, line_(.0070, ez_ + .010, .0062, ez_ + .027, .0032, .00042) * (.45 + .55 * smooth(-.35, .35, noise(P * 230, 43)))); 
FW = np.maximum.reduce([FW, .00050 * RELIEF['_effort'], .00055 * RELIEF['_wow']])      # where the scans fold
H = H - .28 * FW * (py < -.055)      # years of sun: the same lines show a little at rest
C = C * (1 - .86 * RELIEF['mouth'][..., None] * np.array([.90, 1, 1])); RO = np.maximum(RO, .8 * RELIEF['mouth'])      # dark in there
HW = -FW * (py < -.055)
log('paint'); HEADWEAR = ('helmet', 'cap', 'hair'); ONFACE = ('shades', 'eyes', 'hairface', 'fuzz'); HIDE = HEADWEAR + ONFACE; lids_ = np.maximum.reduce([np.exp(-((np.hypot(P[..., 0] - sx * EYE[0], (mz - ez_) * 1.1) / .026) ** 6)) for sx in (1, -1)]) * (py < -.09); face_floor = lambda a: np.maximum(a + (.45 + .55 * a - a) * head_, .74 * lids_); big = lambda a: np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((S, S), Image.BICUBIC), np.float32) / 255; lift_ = lambda a: a + (1 - a) * .75 * pit_; AO = face_floor(lift_(big(ao(body, AS, HIDE))));
def save(name, C, AO, RO, MT, H, P, I, strength=1., slope=None):
    q = lambda a: Image.fromarray((np.clip(a, 0, 1)[::-1] * 255 + .5).astype(np.uint8))
    crev = np.clip(1 + np.minimum(0, H - box(H, max(2, S // 340))) * 160, .55, 1)
    q(C * crev[..., None]).save(OUT + name + '_color.jpg', quality=88); q(np.stack([AO * crev, np.clip(RO, .04, 1), MT], 2)).save(OUT + name + '_orm.jpg', quality=86); nm = normal_from_height(H, P, I, strength)
    if slope is not None: nm = np.stack([nm[..., 0] / nm[..., 2] + slope[0], nm[..., 1] / nm[..., 2] + slope[1], np.ones_like(H)], 2); nm /= np.linalg.norm(nm, axis=2, keepdims=True)
    q(nm * .5 + .5).save(OUT + name + '_normal.jpg', quality=90)
mx_, my_ = anatomy.slopes(D + 'skin/muscle.png', S); fx_, fy_ = anatomy.slopes(D + 'skin/pores.png', S); r_ = max(2, S // 160); fx_, fy_ = fx_ - box(fx_, r_), fy_ - box(fy_, r_); on_ = (I >= 0) * (1 - .4 * head_)
log('ao'); save('body', C, AO, RO, 0 * RO, H, P, I, 1., ((mx_ * .55 + fx_ * (.8 - .28 * head_)) * on_ + RELIEF['slope'][0], (my_ * .55 + fy_ * (.8 - .28 * head_)) * on_ + RELIEF['slope'][1]))
nw = normal_from_height(HW, P, I, 1.) * .5 + .5; nw[..., 2] = np.clip(1 + HW * 700, .3, 1); Image.fromarray((np.clip(nw, 0, 1)[::-1] * 255 + .5).astype(np.uint8)).save(OUT + 'body_wrinkle.jpg', quality=92)

def ids_of(o): a = np.zeros(len(o.data.polygons), np.int32); o.data.attributes['part'].data.foreach_get('value', a); return a
LAY = [tris(o, (lambda q: (lambda i: q[i]))(ids_of(o))) for o in pieces.values()]; T = [np.concatenate(q) for q in zip(*LAY)]; P, N, I = raster(S, *T); C = np.zeros((S, S, 3), np.float32) + .1; RO = np.full((S, S), .6, np.float32); MT = np.zeros((S, S), np.float32); H = np.zeros((S, S), np.float32); x, y, z = P[..., 0], P[..., 1], P[..., 2]
STYLES = {'gear': dict(base='#15181d', ramp=('#ffd23f', '#ff8a2b', '#ff3d5e'), text='#f3ead9', shorts=('#ff7a3c', '#ff4d62'), leaf='#17131c', leaf2='#ffc64a', flower='#fff1dc', trim='#ff6a3a', cap='#33373a', lens=('#241d1a', '#4a3327'), band=('#ff6a3a', '#f3ead9', '#2bb8a6')),
          'acid': dict(base='#12151b', ramp=('#d4ff3a', '#27e0c8', '#5a6bff'), text='#f2f4ee', shorts=('#1fc9bd', '#3f6bff'), leaf='#0f1524', leaf2='#d4ff3a', flower='#f4ffe0', trim='#d4ff3a', cap='#d4ff3a', lens=('#16222b', '#27464a'), band=('#d4ff3a', '#f2f4ee', '#5a6bff')),
          }
vcut = vest_cut(P.reshape(-1, 3)).reshape(S, S); block = blocks(P); back = N[..., 1] > .15; PR = style.print_(); har = har_cut(P.reshape(-1, 3)).reshape(S, S); low, lim = har_lim(P); SC = short_cut(P.reshape(-1, 3)).reshape(S, S)
def dress(K):
    C = np.zeros((S, S, 3), np.float32) + .1;
    # vest: surf stripes sweeping across the chest, a big low sun on the back
    Cv = np.zeros((S, S, 3), np.float32) + hexc(K['base']); trim_ = smooth(.0070, .0058, vcut) * smooth(-.03, -.02, vcut)
    sweep = (z - .418) - .62 * x - 1.9 * x * x * np.sign(x); front = ~back
    for k, c_ in enumerate(K['ramp']): paint(Cv, band(sweep, .036 - .026 * k, .0205, .0007) * front, c_)
    sx_, sz_ = x, z - .470; r_ = np.hypot(sx_, sz_); bars = np.ones((S, S), np.float32)
    for k in range(6): bars *= 1 - band(sz_, .006 - .0165 * k, .0022 + .0016 * k, .0005)
    disc = smooth(.0855, .0845, r_) * bars * back; Cv = Cv * (1 - disc[..., None]) + ramp((.085 - sz_) / .17, K['ramp']) * disc[..., None]
    palm = np.zeros((S, S), np.float32); tx = x - .030 - .10 * (z - .39) ** 1 - .55 * np.maximum(0, z - .39) ** 2; palm = np.maximum(palm, smooth(.0034, .0026, np.abs(tx)) * (z > .385) * (z < .492)); px0, pz0 = .030 + .10 * .102 + .55 * .0104, .492
    for a_ in (.15, .75, 1.35, 2.0, 2.7, 3.35, -.45): u_ = (x - px0) * np.cos(a_) + (z - pz0) * np.sin(a_); v_ = -(x - px0) * np.sin(a_) + (z - pz0) * np.cos(a_); v_ = v_ + (3.2 * np.sign(np.cos(a_)) * u_ ** 2 if True else 0); palm = np.maximum(palm, smooth(.0009, .0, np.abs(v_) - .0075 * np.sqrt(np.clip(u_ / .012, 0, 1)) * np.clip((.058 - u_) / .058, 0, 1) * (.60 + .40 * np.sin(u_ * 1500) ** 2)) * (u_ > 0) * (u_ < .058))
    paint(Cv, palm * back * (r_ < .0848), K['base']); paint(Cv, project(stamp('LEVANTE', 1100, 170), .5 - x / .205, .5 + (z - .3530) / .034) * back, K['text'])
    paint(Cv, trim_, '#0b0d10'); thread = band(vcut, .0092, .0016, .0004) * smooth(0, .4, np.sin((x + z * 1.3 + y) * 1500)); paint(Cv, thread * .7, K['ramp'][1]); zipm = band(x, 0, .010, .001) * (N[..., 1] < -.2); paint(Cv, zipm, '#0b0d10')
    Cv *= (1 - .30 * (1 - block) * (1 - trim_) + .05 * noise(P * 600, 3) + .05 * fbm(P * 12, 3, 8))[..., None]; C[I == 1] = Cv[I == 1]
    # shorts: two colours running into each other under palms and flowers, a plain band at the hem
    th = np.arctan2(y + .01, np.abs(x) - .125) / (2 * np.pi); u_, v_ = th * 2 + (x < 0) * .37, z / .285 + (x < 0) * .46;      # each leg is cut from another part of the cloth
    Cs = ramp(smooth(.12, -.22, z + .02 * np.sin(th * 12)), K['shorts']); paint(Cs, style.tile(PR[0], u_, v_), K['leaf']); paint(Cs, style.tile(PR[1], u_, v_), K['leaf2']); fl = style.tile(PR[2], u_, v_); paint(Cs, fl, K['flower'])
    hem_ = z - HEM - .012 * np.sin(np.abs(x) * 30) * smooth(0, .05, y); paint(Cs, smooth(.0200, .0192, hem_), K['leaf']); paint(Cs, band(hem_, .0225, .0022, .0005), K['flower']); inside_ = (np.where(I == 9, (N[..., 0] * (np.abs(x) - .125) * np.sign(x) + N[..., 1] * (y + .01)), 1) < -.02); Cs[inside_] *= .55; seam_ = smooth(.0032, .0016, np.abs(x)) * (z > .022); Cs *= (1 - .62 * seam_)[..., None]; Cs *= (1 + .22 * band(np.abs(x - .007), 0, .0014, .0004) * (y < 0) * (z > .03) * smooth(0, .3, np.sin(z * 1900)))[..., None]
    Cs *= (1 + .05 * np.sin(P[..., 0] * 5200) * np.sin(z * 5200) + .05 * fbm(P * 14, 2, 5))[..., None]; C[I == 9] = Cs[I == 9]
    m = I == 2; Ch = np.zeros((S, S, 3), np.float32) + hexc('#1b1e22'); u = (z - low) / (lim - low); trimm = np.maximum(smooth(.88, .90, u), smooth(.12, .10, u)); paint(Ch, trimm, '#0b0c0e'); paint(Ch, band(har, .010, .0030, .0006), K['trim']); paint(Ch, project(stamp('LEVANTE', 700, 130), .5 - x / .19, .5 + (z - .215) / .034) * (y > .03), K['trim']); C[m] = (Ch * (1 + .08 * noise(P * 500, 6))[..., None])[m]
    m = I == 3; C[m] = hexc('#b9bec4'); m = I == 7; C[m] = (hexc('#1a1d21') * (1 + .35 * (np.sin((x + y) * 2600) * np.sin(z * 2600))[..., None]))[m]; m = I == 8; C[m] = (hexc('#262b30') * (1 + .06 * noise(P * 500, 6))[..., None])[m]; m = I == 4; C[m] = hexc('#22262b')
    m = I == 5; Ce = np.zeros((S, S, 3), np.float32) + hexc(K['base']); paint(Ce, smooth(.024, .0225, np.abs(x)), K['ramp'][1]); paint(Ce, band(np.abs(x), .031, .005, .0008), K['ramp'][0]); paint(Ce, np.maximum(vent, inside), '#0d0f11'); C[m] = Ce[m]
    m = I == 6; C[m] = ramp((z - gz + .018 + .10 * np.abs(x)) / .040, K['lens'][::-1])[m]; m = I == 16; C[m] = hexc('#0d0e10')
    # cap: plain, a contrasting brim, a small sun above the strap
    Cc = np.zeros((S, S, 3), np.float32) + hexc(K['cap']); paint(Cc, (y > RY1 - .012).astype(np.float32) * smooth(.028, .024, z - c[2] + .035 * (y - c[1])), K['ramp'][1]); ang = np.arctan2(x, -(y - c[1])); paint(Cc, band(np.abs(((ang / (np.pi / 3)) + .5) % 1 - .5), 0, .020, .008) * (z > c[2] + .03) * .5, '#000000'); fz_ = z - (c[2] + .010 + .035 * (c[1] - y)); hole = smooth(1.04, .97, np.sqrt((x / .036) ** 2 + ((fz_ - .016) / .030) ** 2)) * (fz_ > .016) * (y < c[1]); paint(Cc, hole, '#2b1a0e'); paint(Cc, band(np.sqrt((x / .036) ** 2 + ((fz_ - .016) / .030) ** 2), 1.09, .10, .02) * (fz_ > .014) * (y < c[1]) * .8, K['ramp'][1]); paint(Cc, (np.abs(x) < .005) * band(fz_, .008, .008, .001) * (y < c[1]), K['ramp'][0]); C[I == 10] = (Cc * (1 + .06 * noise(P * 900, 3))[..., None])[I == 10]
    m = I == 11; C[m] = hexc('#2a1d14'); m = I == 12; C[m] = hexc('#efe6d2'); m = I == 13; C[m] = hexc('#101215'); m = I == 14; dc = np.array(top_); rr = np.linalg.norm((P - dc) - ((P - dc) @ dor_)[..., None] * dor_, axis=2); Cd = np.zeros((S, S, 3), np.float32) + hexc('#23272d'); face_ = ((P - dc) @ dor_ > .0090) & (rr < .0165); paint(Cd, face_, '#07090b'); paint(Cd, face_ * band(rr, .0145, .0014, .0004), K['ramp'][0]); q_ = P - dc; paint(Cd, face_ * (np.abs(q_ @ ax_) < .0030) * (rr < .010), K['ramp'][0]); C[m] = Cd[m]
    m = I == 15; C[m] = (ramp(np.clip(along(P, 'lowerarm_r')[0] / along(P, 'lowerarm_r')[1] - .855, 0, .06) / .06, K['band']) * (1 - .35 * np.maximum(0, np.sin((x + z + y) * 1500))[..., None]))[m]
    return C
fr = (c[1] - y) / R[1]; vent = np.zeros((S, S), np.float32)
for vx in (.046, .072):
    for vf in (-.35, .05, .42): vent = np.maximum(vent, 1 - smooth(.8, 1, np.sqrt(((np.abs(x) - vx) / .0075) ** 2 + ((fr - vf) / .13) ** 2)))
vent *= (z > c[2] + .035); inside = ((x - c[0]) / R[0]) ** 2 + ((y - c[1]) / R[1]) ** 2 + ((z - c[2]) / R[2]) ** 2 < .86
# relief and shine are the same in every style
trim_ = smooth(.0070, .0058, vcut) * smooth(-.03, -.02, vcut); zipm = band(x, 0, .010, .001) * (N[..., 1] < -.2); m = I == 1; Hv = .0010 * block + .00016 * noise(P * 800, 2) + .0007 * fbm(P * 26, 3, 4) + .0005 * trim_ - .0006 * band(vcut, .0075, .0016, .0005) + .00035 * band(block, .30, .22, .06) * smooth(0, .4, np.sin((x + z) * 1300)) + zipm * .0012 * np.sin(z * 2200); RO[m] = .62; H[m] = Hv[m]
m = I == 2; u = (z - low) / (lim - low); trimm = np.maximum(smooth(.88, .90, u), smooth(.12, .10, u)); H[m] = (.0009 * np.sin(z * 260 + np.abs(x) * 60) * (y > .02) * smooth(.06, .08, np.abs(x)) + .0002 * noise(P * 700, 5) + .002 * (1 - trimm))[m]; RO[m] = (.55 + .2 * trimm)[m]
m = I == 3; RO[m] = .28; MT[m] = 1; m = I == 7; RO[m] = .78; H[m] = (.00030 * np.sin((x + y) * 2600) * np.sin(z * 2600))[m]; m = I == 8; RO[m] = .38; H[m] = (.0007 * np.maximum(0, np.sin(x * 900)))[m]; m = I == 4; RO[m] = .75; H[m] = (.0004 * np.sin((x + z) * 1800))[m]
m = I == 5; RO[m] = (.26 + .5 * np.maximum(vent, inside) + .05 * fbm(P * 40, 2, 3))[m]; H[m] = (-.004 * vent)[m]
m = I == 6; RO[m] = .045; MT[m] = .95; m = I == 16; RO[m] = .36; H[m] = 0
m = I == 9; hem_ = z - HEM; H[m] = (.0024 * np.maximum(0, fbm(P * np.array([26, 26, 9]), 3, 17)) + .0004 * band(hem_, .021, .003, .001) + .00005 * noise(P * 1500, 3) + .0016 * np.maximum(0, np.sin(np.arctan2(y + .01, np.abs(x) - .12) * 22 + 3 * fbm(P * 12, 2, 2))) * smooth(.06, .15, z))[m]; RO[m] = .72
m = I == 10; H[m] = (.00025 * noise(P * 900, 3) + .0004 * np.sin((y - c[1]) * 900) * (y > RY1 - .004) * .4)[m]; RO[m] = .85
m = I == 11; RO[m] = .7; m = I == 12; RO[m] = .22; m = I == 13; RO[m] = .55; H[m] = (.0004 * np.sin(z * 1500))[m]; m = I == 14; RO[m] = .16; MT[m] = .35; m = I == 15; RO[m] = .8; H[m] = (.0005 * np.sin((x + z + y) * 1500))[m]
log('gear paint'); OCC = np.ones((AS, AS), np.float32); small = I[::max(1, S // AS), ::max(1, S // AS)]
for nm_, hidden in (('gear', HIDE), ('vest', HIDE), ('bare', HIDE), ('shorts', HIDE), ('shades', HIDE), ('helmet', ('cap', 'hair')), ('cap', ('helmet', 'hair'))): a = ao(pieces[nm_], AS, hidden); ks = sorted(set(ids_of(pieces[nm_]))); m = np.isin(small, ks); OCC[m] = a[m]
AO = np.asarray(Image.fromarray((OCC * 255).astype(np.uint8)).resize((S, S), Image.BICUBIC), np.float32) / 255
for nm_, K in STYLES.items(): save(nm_, dress(K), AO, RO, MT, H, P, I)
for nm_ in ('acid',): [os.remove(OUT + nm_ + q) for q in ('_orm.jpg', '_normal.jpg')]
style.strands().save(OUT + 'hair.jpg', quality=93)

log('gear'); # ---------- skeleton
arm = bpy.data.armatures.new('rig'); rig = bpy.data.objects.new('rig', arm); scene.collection.objects.link(rig); sel(rig); bpy.ops.object.mode_set(mode='EDIT')
for b, (h, t, p, r) in J.items():
    if b == 'Root': continue
    e = arm.edit_bones.new(b); e.head, e.tail = Vector(h), Vector(t); e.roll = r
for b, (h, t, p, r) in J.items():
    if b != 'Root' and p in arm.edit_bones: arm.edit_bones[b].parent = arm.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
for o in (hair, hairface, fuzz, eyes): o.parent = rig; o.modifiers.new('rig', 'ARMATURE').object = rig; m = bpy.data.materials.new(o.name); o.data.materials.append(m)
for o in (body, *pieces.values()):
    o.parent = rig; o.modifiers.new('rig', 'ARMATURE').object = rig; o.data.materials.clear(); m = bpy.data.materials.new(o.name); m.use_nodes = True; nt = m.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); o.data.materials.append(m)
    for suf, sock in (('color', 'Base Color'), ('orm', None), ('normal', None)):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.abspath(OUT + ('body' if o is body else 'gear') + '_' + suf + '.jpg'))
        if suf != 'color': t.image.colorspace_settings.name = 'Non-Color'
        if suf == 'color': nt.links.new(t.outputs[0], bs.inputs['Base Color'])
        elif suf == 'orm': s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs[0], s.inputs[0]); nt.links.new(s.outputs[1], bs.inputs['Roughness']); nt.links.new(s.outputs[2], bs.inputs['Metallic'])
        else: nn = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs[0], nn.inputs['Color']); nt.links.new(nn.outputs[0], bs.inputs['Normal'])
print('verts', {o.name: len(o.data.vertices) for o in (body, *pieces.values(), hair, hairface, fuzz, eyes)})
bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=OUT + 'rider.glb', export_format='GLB', export_materials='NONE', export_animations=False, export_skins=True, export_all_influences=False, export_yup=True, export_tangents=False, use_selection=True, export_attributes=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False)

if PREV:
    from math import radians
    hm = bpy.data.materials.new('hairp'); hm.use_nodes = True; nt = hm.node_tree; t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.abspath(OUT + 'hair.jpg')); t.image.colorspace_settings.name = 'Non-Color'; uvn = nt.nodes.new('ShaderNodeUVMap'); uvn.uv_map = 'UVMap'; nt.links.new(uvn.outputs[0], t.inputs[0]); sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs[0], sp.inputs[0]); mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.inputs[6].default_value = (.07, .04, .02, 1); mx.inputs[7].default_value = (.50, .32, .15, 1); nt.links.new(sp.outputs[1], mx.inputs[0]); bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); nt.links.new(mx.outputs[2], bs.inputs['Base Color']); gt = nt.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = .4; nt.links.new(sp.outputs[0], gt.inputs[0]); nt.links.new(gt.outputs[0], bs.inputs['Alpha']); bs.inputs['Roughness'].default_value = .45
    for o in (hair_nape, hair_low, hair_top): o.data.materials.clear(); o.data.materials.append(hm)
    fm = bpy.data.materials.new('fm'); fm.use_nodes = True; next(n for n in fm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color'].default_value = (.10, .055, .03, 1); hairface.data.materials.clear(); hairface.data.materials.append(fm); em = bpy.data.materials.new('em'); em.use_nodes = True; vc = em.node_tree.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; em.node_tree.links.new(vc.outputs[0], next(n for n in em.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color']); eyes.data.materials.clear(); eyes.data.materials.append(em)
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 12; scene.cycles.use_denoising = True; scene.render.resolution_x, scene.render.resolution_y = 520, 760; scene.cycles.transparent_max_bounces = 12
    w = scene.world; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .7, .9, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .7
    L = bpy.data.lights.new('s', 'SUN'); L.energy = 4; L.angle = .02; lo = bpy.data.objects.new('s', L); lo.rotation_euler = (radians(55), 0, radians(40)); scene.collection.objects.link(lo)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scene.collection.objects.link(cam); scene.camera = cam
    for n, pos, tgt, lens_, hid in (('front', (1.1, -4.0, .5), (0, 0, .02), 62, ('helmet', 'cap')), ('back', (-.9, 3.4, .8), (0, 0, .10), 62, ('helmet', 'cap')), ('head', (.5, -1.2, .95), (0, -.04, .76), 82, ('helmet', 'cap')), ('side', (-1.3, -.1, .85), (0, -.02, .76), 82, ('helmet', 'cap')), ('cap', (-.75, -1.0, .95), (0, -.02, .76), 82, ('helmet',)), ('helm', (.75, 1.0, .95), (0, -.02, .74), 82, ('cap',)), ('arm', (1.35, -.75, .55), (.33, -.05, .40), 82, ('helmet', 'cap')), ('hips', (-1.0, -1.7, .2), (0, 0, .05), 80, ('helmet', 'cap'))):
        for o in bpy.data.objects: o.hide_render = o.name in hid
        cam.location = pos; cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens_; scene.render.filepath = PREV + n + '.png'; bpy.ops.render.render(write_still=True)
