"""Builds the rider: CC0 MakeHuman body, tattooed skin or a wetsuit, impact vest, shorts, harness, sunglasses, and three things to wear on
   the head: loose hair, a cap or a helmet. Exports assets/rider.glb and the textures of every style.
   python rider.py <makehuman data dir> <out dir> [preview dir]"""
import sys, json, os, numpy as np, bpy, bmesh
from mathutils import Vector, kdtree
from PIL import Image, ImageDraw, ImageFont, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh; from tex import *; from cut import *; import cloth, style, anatomy
D, OUT = sys.argv[1] + '/', sys.argv[2] + '/'; PREV = sys.argv[3] + '/' if len(sys.argv) > 3 else None
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene

# ---------- body
v, vt, faces, groups = mh.load_obj(D + 'base.obj')
mh.target(v, D + 'universal-male-young-maxmuscle-averageweight.target.gz', .62); mh.target(v, D + 'caucasian-male-young.target.gz', 1); mh.target(v, D + 'male-young-maxmuscle-averageweight-idealproportions.target.gz', .55)
# a lean, trained body, and a face of his own: strong jaw, high cheekbones, straight brow, a nose that has been hit by a bar once
SHAPE = {'measure-neck-circ-incr': .35, 'torso-vshape-incr': .35, 'torso-muscle-dorsi-incr': .5, 'torso-muscle-pectoral-incr': .3, 'chin-bones-incr': .45, 'chin-width-incr': .35, 'chin-prominent-incr': .35, 'chin-cleft-incr': .35, 'l-cheek-bones-incr': .55, 'r-cheek-bones-incr': .5, 'l-cheek-volume-decr': .6, 'r-cheek-volume-decr': .6, 'head-rectangular': .3, 'head-fat-decr': .55, 'nose-hump-incr': .35, 'nose-width2-decr': .25, 'nose-point-down': .12, 'nose-scale-vert-incr': .2, 'eyebrows-trans-down': .22, 'eyebrows-trans-forward': .08, 'forehead-temple-decr': .3, 'mouth-scale-horiz-incr': .25, 'mouth-lowerlip-volume-incr': .2, 'mouth-dimples-in': .3}
for sd in 'lr': SHAPE.update({sd + '-upperarm-muscle-incr': .55, sd + '-upperarm-shoulder-muscle-incr': .5, sd + '-lowerarm-muscle-incr': .7, sd + '-upperleg-muscle-incr': .45, sd + '-lowerleg-muscle-incr': .75})
for n_, w_ in SHAPE.items(): mh.target(v, D + 'shape/' + n_ + '.target.gz', w_)
V = mh.to_blender(v); J = mh.joints(json.load(open(D + 'rig.game_engine.json')), V, faces, groups)
for sx, k in ((1, 1.), (-1, .55)): e_ = np.exp(-(((V[:, 0] - sx * .027) / .013) ** 2 + ((V[:, 2] - .806) / .011) ** 2)) * (V[:, 1] < -.12); V[:, 2] += .0048 * k * e_; V[:, 0] += sx * .0022 * k * e_; e_ = np.exp(-(((V[:, 0] - sx * .042) / .014) ** 2 + ((V[:, 2] - .826) / .014) ** 2)) * (V[:, 1] < -.10); V[:, 1] -= .0022 * k * e_
W = json.load(open(D + 'weights.game_engine.json'))['weights']; bones = [b for b in J if b != 'Root']
WM = np.zeros((len(V), len(bones)), np.float32)
for i, b in enumerate(bones):
    for vi, w in W.get(b, []): WM[vi, i] = w
WM /= WM.sum(1, keepdims=True) + 1e-9; bi = {b: i for i, b in enumerate(bones)}
def wsum(*names): return sum(WM[:, i] for b, i in bi.items() if any(b.startswith(n) for n in names))
bf = [faces[i] for i in groups['body']]; used = sorted({i for f in bf for i in f[0]}); U = np.zeros(len(V), bool); U[used] = True
fingers = ('hand', 'index', 'middle', 'ring', 'pinky', 'thumb')
w_head, w_hand, w_foot = wsum('head'), wsum(*fingers), wsum('foot', 'ball')
# where the suit ends: neck, wrists, ankles
def along(p, b, k=0): h, t = np.array(J[b][0]), np.array(J[b][1]); a = (t - h) / np.linalg.norm(t - h); return (p - h) @ a, np.linalg.norm(t - h)
def cuffs(P):
    """signed distance-like value: > 0 where the suit covers, in metres from the nearest cuff"""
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
def relax(P, amount, it):
    Q = P.copy(); idx = [i for i in used if amount[i] > 0]; nb = {i: list(adj[i]) for i in idx}
    for _ in range(it):
        R = Q.copy()
        for i in idx: R[i] = Q[i] + (Q[nb[i]].mean(0) - Q[i]) * .6 * amount[i]
        Q = R
    return Q
FACE = {'_grin': {'mouthSmileLeft': .85, 'mouthSmileRight': .95, 'cheekSquintLeft': .7, 'cheekSquintRight': .7, 'mouthUpperUpLeft': .35, 'mouthUpperUpRight': .40, 'mouthLowerDownLeft': .25, 'mouthLowerDownRight': .25, 'jawOpen': .16, 'mouthDimpleLeft': .4, 'mouthDimpleRight': .4, 'eyeSquintLeft': .5, 'eyeSquintRight': .5},
        '_effort': {'browDownLeft': .9, 'browDownRight': .9, 'eyeSquintLeft': .6, 'eyeSquintRight': .6, 'noseSneerLeft': .5, 'noseSneerRight': .5, 'mouthStretchLeft': .6, 'mouthStretchRight': .6, 'mouthPressLeft': .5, 'mouthPressRight': .5, 'jawForward': .3, 'mouthUpperUpLeft': .15, 'mouthLowerDownLeft': .2, 'mouthLowerDownRight': .2},
        '_wow': {'jawOpen': .36, 'browInnerUp': .9, 'browOuterUpLeft': .9, 'browOuterUpRight': .9, 'eyeWideLeft': .8, 'eyeWideRight': .8, 'mouthFunnel': .10, 'mouthSmileLeft': .15, 'mouthSmileRight': .15}, '_blink': {'eyeBlinkLeft': 1., 'eyeBlinkRight': 1.}}
def expression(mix):
    d = np.zeros((len(V), 3))
    for n_, w_ in mix.items():
        for l in open(D + 'face/' + n_ + '.target'):
            p = l.split()
            if len(p) == 4 and p[0].isdigit() and int(p[0]) < len(d): d[int(p[0])] += w_ * np.array([float(q) for q in p[1:]])
    return np.stack([d[:, 0], -d[:, 2], d[:, 1]], 1) / 10
FACE = {k: expression(m_) for k, m_ in FACE.items()}
def setface(ob, get):       # as the game wants it: y up
    for k, dv in FACE.items():
        a = ob.data.attributes.new(k, 'FLOAT_VECTOR', 'POINT'); q = get(dv); a.data.foreach_set('vector', np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1).astype(np.float32).ravel())
cover = cuffs(V); suit = np.clip(cover / .01, 0, 1) * U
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
def vest_thick(P): return .0060 + .0085 * blocks(P) * smooth(.002, .020, vest_cut(P)) * smooth(-.02, .12, P[:, 2] - .20)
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
setweights(body, WM[used]); setface(body, lambda dv: dv[used])

# ---------- gear
parts = []   # (object, id)
def sel(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def apply(o, kind, **k):
    sel(o); m = o.modifiers.new('m', kind)
    for a, b in k.items(): setattr(m, a, b)
    bpy.ops.object.modifier_apply(modifier='m')
warm = wsum('upperarm'); arms = wsum('lowerarm', *fingers); tf = [f for f, _ in bf if max(warm[f]) < .75 and max(arms[f]) < .02 and max(w_head[f]) < .6 and min(V2[f][:, 2]) > -.12]
VS = relax(V2, U * np.clip(wsum('pelvis', 'spine_01', 'thigh') * smooth(-.10, -.02, V2[:, 2]), 0, 1) * smooth(-.16, -.02, V2[:, 2]) * smooth(.40, .28, V2[:, 2]) * smooth(-.07, .0, V2[:, 1]), 34); NS = vnormals(VS); VS = VS + NS * (.0095 * smooth(-.02, .05, VS[:, 1]) * smooth(-.10, .0, VS[:, 2]) * smooth(.34, .24, VS[:, 2]))[:, None]      # cloth spans hollows instead of sinking into them
BODY = cloth.Span(cloth.Body(V2, tf, NB), cloth.Body(VS, tf, NS))
vest = cloth.garment('vest', BODY, ((-.24, -.20, .20), (.24, .14, .72)), .0040, vest_thick, vest_cut, h=.0032, r=.005, faces=17000); parts.append((vest, 1))
def har_lim(P): b = bk(P[..., 1]); return .148 - .026 * b, .256 + .050 * b
def har_cut(P): a, b = har_lim(P); return smin(P[:, 2] - a, b - P[:, 2], .008)
def har_thick(P): a, b = har_lim(P); u = (P[:, 2] - a) / (b - a); c = smooth(.06, .02, np.abs(P[:, 0])) * bk(P[:, 1]); return .0125 + .0050 * smooth(.10, .26, u) * smooth(.90, .74, u) + .004 * c
harness = cloth.garment('harness', BODY, ((-.24, -.20, .09), (.24, .14, .34)), .0085, har_thick, har_cut, h=.0036, r=.006, faces=8000); parts.append((harness, 2))
# shorts: loose, longer at the back, they follow the thighs. The two legs never grow together
lf = [f for f, _ in bf if max(arms[f]) < .02 and max(V2[f][:, 2]) < .34 and min(V2[f][:, 2]) > -.40]; LEGS = cloth.Span(cloth.Body(V2, lf, NB), cloth.Body(VS, lf, NS)); HEM = -.215
def short_cut(P): z = P[:, 2]; return smin(smin(z - HEM - .012 * np.sin(np.abs(P[:, 0]) * 30) * smooth(0, .05, P[:, 1]), .186 - z, .004), np.where(z < .030, np.abs(P[:, 0]) - .0045, .1), .004)
def short_gap(P): z = P[:, 2]; lo = smooth(.10, -.16, z); th = np.arctan2(P[:, 1], np.abs(P[:, 0]) - .12); return .0030 + lo * (.013 + .0020 * np.sin(th * 5 + 9 * z + 2.5 * fbm(P * 9, 2, 6))) * (.45 + .55 * smooth(.02, .10, np.abs(P[:, 0])))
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
shorts = cloth.sheet('shorts', LEGS, ((-.28, -.22, -.27), (.28, .17, .22)), short_gap, .0022, short_cut, h=.0046, faces=8000, hang=hang); parts.append((shorts, 9))
band_ = lambda z0, hh, x0, x1: (lambda P: np.minimum(np.minimum(hh - np.abs(P[:, 2] - z0), np.where(P[:, 1] < -.02, .1, -.1)), np.minimum(np.abs(P[:, 0]) - x0, x1 - np.abs(P[:, 0]))))
parts.append((cloth.garment('hweb', BODY, ((-.19, -.22, .16), (.19, .0, .24)), .0255, .0048, band_(.200, .0150, .085, .150), h=.0026, r=.0012, faces=900), 7)); parts.append((cloth.garment('hbuckle', BODY, ((-.17, -.22, .16), (.17, .0, .24)), .0285, .0080, band_(.200, .0190, .104, .126), h=.0022, r=.003, faces=900), 8))

# under vest and harness the suit sinks in a little, so it never pokes through when a shoulder moves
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
apply(helmet, 'SMOOTH', factor=.5, iterations=2); apply(helmet, 'SOLIDIFY', thickness=.014, offset=-1, use_rim=True); apply(helmet, 'BEVEL', width=.004, segments=2, limit_method='ANGLE', angle_limit=.9); parts.append((helmet, 5))
def on_skin(p, off): co, k, d = KD.find(p); q = Vector(p); return q if (q - co).dot(Vector(NB[k])) > off else co + Vector(NB[k]) * off
SK0 = SKIN; surf = lambda p, off: (lambda r: r[0] + r[1] * off)(SK0.at(Vector(p)))
ch = J['head'][0]; chin = [(np.sin(a) * .078, c[1] - .012 - .055 * np.cos(a) ** 2, c[2] - .068 - .098 * np.cos(a) ** .8) for a in np.linspace(-np.pi / 2, np.pi / 2, 21)]
parts.append((tube('chin', [on_skin(p, .004) for p in chin], .0042, 6), 4))
# sunglasses: two shaped lenses in a solid frame, bent round the face, with arms over the ears
face_pts = np.array([V2[i] for i in used_h if abs(V2[i][0]) < .066 and abs(V2[i][2] - ez) < .024]); BEND = 5.2; gy = (face_pts[:, 1] - BEND * face_pts[:, 0] ** 2 + np.where((np.abs(face_pts[:, 0]) < .012) & (face_pts[:, 2] < ez + .004), .02, 0)).min() - .0045; gz = ez - .0015
def lens2(x, z, grow=0.): u = np.abs(x) - .0338; v = z - .0008 - .085 * u - .0012 * np.sin(u * 60); hw, hh = .0262 + grow, .0198 + grow; hh = np.where(v > 0, hh * .93, hh * (1 - .16 * np.clip(-u / hw, 0, 1))); p = 3.0; return ((np.abs(u / hw) ** p + np.abs(v / hh) ** p + 1e-9) ** (1 / p) - 1) * .0205
def frame2(x, z):
    out = lens2(x, z, .0040); br = np.maximum(np.abs(x) - .0105, np.abs(z - .0085 + 30 * x * x) - .0036); ends = np.maximum(np.maximum(np.abs(x) - .0695, .050 - np.abs(x)), np.abs(z - .0105) - .0052); return np.maximum(smin(smin(out, br, .0016), ends, .0016), -lens2(x, z, -.0006))
def solid(name, f2, half, hx, hz, h, part, y0=0., dome=0., keep=None):
    X, Y, Z = np.meshgrid(np.arange(-hx, hx + h, h), np.arange(-half - .003, half + .003 + h * .7, h * .7), np.arange(-hz, hz + h, h), indexing='ij'); a = f2(X, Z); b = np.abs(Y) - half; r = min(half * .8, .0011); F = np.minimum(np.maximum(a + r, b + r), 0) + np.hypot(np.maximum(a + r, 0), np.maximum(b + r, 0)) - r
    v, fs, _, _ = cloth.marching_cubes(F, 0, spacing=(h, h * .7, h)); v = v + [-hx, -half - .003, -hz]; v[:, 1] += y0 - dome * np.clip(1 - ((np.abs(v[:, 0]) - .0338) / .030) ** 2 - (v[:, 2] / .024) ** 2, 0, 1) + gy + BEND * v[:, 0] ** 2; v[:, 2] += gz; o = make(name, v, fs[:, ::-1].tolist()); apply(o, 'SMOOTH', factor=.5, iterations=2)
    if len(fs) > keep: apply(o, 'DECIMATE', ratio=keep / len(fs))
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); [setattr(p, 'use_smooth', True) for p in o.data.polygons]; parts.append((o, part)); return o
frame_ = solid('frame', frame2, .0019, .0720, .027, .00085, 16, keep=3600); solid('lenses', lambda x, z: lens2(x, z, .0002), .0008, .0640, .025, .0011, 6, y0=.0002, dome=.0016, keep=1400)
def blade(name, pts, hh_, ww, part, n=12):    # a flat arm: rounded section, hh_ tall and ww wide at every point
    vs, fs = [], []
    for k, p in enumerate(pts):
        t = (Vector(pts[min(k + 1, len(pts) - 1)]) - Vector(pts[max(k - 1, 0)])).normalized(); side_ = t.cross(Vector((0, 0, 1))).normalized(); up_ = side_.cross(t)
        for j in range(n): an = j / n * 2 * np.pi; cc, ss = np.cos(an), np.sin(an); vs.append(Vector(p) + side_ * np.sign(cc) * abs(cc) ** .5 * ww[k] / 2 + up_ * np.sign(ss) * abs(ss) ** .5 * hh_[k] / 2)
    for k in range(len(pts) - 1):
        for j in range(n): fs.append([k * n + j, k * n + (j + 1) % n, (k + 1) * n + (j + 1) % n, (k + 1) * n + j])
    fs += [list(range(n))[::-1], [len(vs) - n + j for j in range(n)]]; o = make(name, vs, fs); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); parts.append((o, part))
ear_ = np.array([V2[i] for i in used_h if abs(V2[i][0]) > .072 and abs(V2[i][2] - ez) < .03]); ey1 = J['head'][0][1] + .010; ew = max(.0755, np.percentile(np.abs([V2[i][0] for i in used_h if abs(V2[i][2] - ez - .008) < .010 and abs(V2[i][1] - ey1) < .02]), 60) + .0025)
for sx in (1, -1):
    x0, y0, z0 = .0688, gy + BEND * .0688 ** 2, gz + .0105; P_ = [(sx * (x0 + .0008), y0 - .0012, z0), (sx * (x0 + .0030), y0 + .0050, z0)] + [(sx * (x0 + .0032 + (ew - x0 - .0032) * smooth(0, 1, np.float64(u))), y0 + (ey1 - y0) * u, z0 - .0015 * u) for u in (.16, .30, .45, .60, .75, .90, 1.)] + [(sx * (ew - .0005), ey1 + .010, z0 - .010), (sx * (ew - .002), ey1 + .016, z0 - .024), (sx * (ew - .003), ey1 + .018, z0 - .034)]
    blade('temple', P_, [.0098, .0104, .0108, .0106, .0098, .0086, .0074, .0066, .0062, .0060, .0062, .0050], [.0040] * 2 + [.0034] * 7 + [.0036, .0040, .0036], 16); blade('badge', [(sx * (x0 + .0050), y0 + (ey1 - y0) * u, z0 - .0002) for u in (.10, .125, .15)], [.0030, .0034, .0030], [.0014] * 3, 17, 8)

# hair: a full head of it under the locks, then the locks
hz = J['head'][0][2]; ptop = V[used][:, 2].max(); hh_ = ptop - hz; hy0 = J['head'][0][1]
def hairline(P): fr = np.clip((-(P[:, 1] - hy0) - .02) / .10, -1, 1); return P[:, 2] - (hz + hh_ * (.36 + .335 * smooth(-.15, .75, fr) - .20 * smooth(.0, -.9, fr) + .030 * np.cos(P[:, 0] * 60) * smooth(.5, .9, fr)))
hd = [f for f, _ in bf if min(w_head[f]) > .55 and max(V2[f][:, 1]) > -9 and min(V2[f][:, 2]) > hz - .03]; HEAD = cloth.Body(V2, hd, NB)
shell_ = cloth.garment('hairshell', HEAD, ((-.11, -.19, hz - .02), (.11, .12, ptop + .04)), -.004, lambda P: .0050 + .0105 * smooth(.010, .040, hairline(P)) + .0025 * noise(P * np.array([150, 60, 60]), 4), lambda P: hairline(P) - .010, h=.0042, r=.003, faces=2600)
P_ = np.concatenate([np.array([V2[f].mean(0) for f in hd]), np.array([V2[i] for i in sorted({i for f in hd for i in f})])]); N_ = np.concatenate([np.array([NB[f].mean(0) for f in hd]), np.array([NB[i] for i in sorted({i for f in hd for i in f})])]); N_ /= np.linalg.norm(N_, axis=1, keepdims=True); ok_ = np.abs(P_[:, 0]) < .081
LV, LF, LU, LW, LOCK, LT = style.locks(HEAD, P_[ok_], N_[ok_], hairline, ptop); cp = lambda P: (P[:, 2] - (c[2] + .010 + .10 * (P[:, 1] - c[1]) * -1 * .35)); by_ = LV.reshape(LOCK.max() + 1, -1, 3); under = np.array([cp(q).max() < .004 for q in by_]); nape = under & np.array([q[0, 1] > c[1] + .012 and q[0, 2] < c[2] - .020 for q in by_]); KIND = np.where(nape, 0, np.where(under, 1, 2))[LOCK]
def hairmesh(name, F, shell=None):
    ids = sorted({i for f in F for i in f}); m = {o: k for k, o in enumerate(ids)}; vs = [LV[i] for i in ids]; tn = [LT[i] for i in ids]; uv, w = [LU[i] for i in ids], [LW[i] for i in ids]; fs = [[m[i] for i in f] for f in F]
    if shell is not None:
        b = len(vs); nv = np.array([q.co for q in shell.data.vertices]); a = np.arctan2(nv[:, 0], nv[:, 1] - .0); vs += list(nv); o_ = nv - np.array([0, hy0 + .01, ptop - .10]); o_ /= np.linalg.norm(o_, axis=1, keepdims=True); f_ = np.stack([nv[:, 0] * 10, np.full(len(nv), .95), np.full(len(nv), -.55)], 1); f_ -= o_ * (f_ * o_).sum(1, keepdims=True); tn += list(f_ / np.linalg.norm(f_, axis=1, keepdims=True)); uv += [(.125 + .09 * np.sin(q * 9) , .25 + .3 * (ptop - p[2]) / .2) for q, p in zip(a, nv)]; w += [(-1., 0.)] * len(nv); fs += [[b + i for i in p.vertices] for p in shell.data.polygons]
    o = make(name, vs, fs); me = o.data; L1, L2 = me.uv_layers.new(name='UVMap'), me.uv_layers.new(name='UV2')
    for l in me.loops: L1.data[l.index].uv = uv[l.vertex_index]; L2.data[l.index].uv = (w[l.vertex_index][0] * 4 if w[l.vertex_index][0] > 0 else w[l.vertex_index][0], w[l.vertex_index][1])
    me.normals_split_custom_set_from_vertices([tuple(map(float, t)) for t in tn])      # the normal slot carries the strand direction; the game works out the real one
    M = np.zeros((len(vs), len(bones)), np.float32); M[:, bi['head']] = 1; setweights(o, M); return o
hair_nape, hair_low, hair_top = [hairmesh(n_, [f for f, l in zip(LF, KIND) if l == k_], shell_ if k_ == 2 else None) for k_, n_ in enumerate(('hairnape', 'hairlow', 'hairtop'))]; bpy.data.objects.remove(shell_)

HF = np.array([f for f in hd for _ in (0,)], dtype=object); rg = np.random.default_rng(8)
def grow(mask, n):             # random points on the face where mask is likely, with the skin's direction
    A_ = np.concatenate([V2[f][None] if len(f) == 4 else V2[list(f) + [f[-1]]][None] for f in hd]); B_ = np.concatenate([NB[f][None] if len(f) == 4 else NB[list(f) + [f[-1]]][None] for f in hd]); area = np.linalg.norm(np.cross(A_[:, 2] - A_[:, 0], A_[:, 3] - A_[:, 1]), axis=1); k = rg.choice(len(A_), n * 40, p=area / area.sum()); a, b = rg.random((2, n * 40, 1)); w = lambda Q: (Q[k, 0] * (1 - a) + Q[k, 1] * a) * (1 - b) + (Q[k, 3] * (1 - a) + Q[k, 2] * a) * b; p, q = w(A_), w(B_); keep = rg.random(len(p)) < mask(p); return p[keep][:n], (q / np.linalg.norm(q, axis=1, keepdims=True))[keep][:n]
def browmask(P): x_ = np.abs(P[:, 0]); return np.exp(-(((P[:, 2] - (ez + .0195 + .16 * (x_ - .016) - 4.2 * (x_ - .034) ** 2)) / .0036) ** 2)) * smooth(.011, .017, x_) * smooth(.060, .046, x_) * (P[:, 1] < -.09)
def beardmask(P): x_, z_ = np.abs(P[:, 0]), P[:, 2]; e_ = np.where(x_ > .030, .7905 + .40 * (x_ - .030), .7905) - z_; return np.maximum(smooth(-.003, .008, e_), band(z_, .8195, .008, .003) * smooth(.032, .024, x_)) * smooth(.715, .745, z_) * (P[:, 1] < -.05) * np.where((x_ < .025) & (np.abs(z_ - .806) < .0085), 0, 1)
bp, bn = grow(browmask, 420); wv1, wf1, wr1, wt1 = style.whiskers(bp, bn, .0080, .00055, lambda p, n: np.array([np.sign(p[0]) * 1., .2, .25 if abs(p[0]) < .035 else -.35])); dp, dn = grow(beardmask, 1300); wv2, wf2, wr2, wt2 = style.whiskers(dp, dn, .0034, .00036, lambda p, n: np.array([np.sign(p[0]) * .25, .15, -1.]), 6)
fv = np.concatenate([wv1, wv2]); ff = wf1 + [tuple(i + len(wv1) for i in f) for f in wf2]; hairface = make('hairface', fv, ff); L1, L2 = hairface.data.uv_layers.new(name='UVMap'), hairface.data.uv_layers.new(name='UV2')
for l in hairface.data.loops: L1.data[l.index].uv = (.1, .5); L2.data[l.index].uv = (-1. if l.vertex_index < len(wv1) else -2., .5)
hairface.data.normals_split_custom_set_from_vertices([tuple(map(float, t)) for t in np.concatenate([wt1, wt2])]); M = np.zeros((len(fv), len(bones)), np.float32); M[:, bi['head']] = 1; setweights(hairface, M); near_ = np.array([KD.find(p)[1] for p in np.concatenate([bp[wr1], dp[wr2]])]); setface(hairface, lambda dv: dv[near_])
# eyes, teeth and tongue
ids_e, fe, ce = [], [], []; mp = {}
for g_ in ('helper-l-eye', 'helper-r-eye', 'helper-upper-teeth', 'helper-lower-teeth', 'helper-tongue'):
    fs_ = [faces[f][0] for f in groups[g_]]; idx_ = sorted({i for f in fs_ for i in f}); P_e = V[idx_]; c_e = P_e.mean(0)
    for i in idx_:
        mp[i] = len(ids_e); ids_e.append(i); d_ = np.hypot(V[i][0] - c_e[0], V[i][2] - c_e[2]); fr_ = V[i][1] < c_e[1]
        if 'eye' in g_: ce.append((.012, .010, .010, 1) if d_ < .0030 and fr_ else (.10, .20, .24, 1) if d_ < .0066 and fr_ else (.78, .73, .69, 1))
        else: ce.append((.15, .045, .04, 1) if 'tongue' in g_ else (.52, .47, .38, 1))
    fe += [[mp[i] for i in f] for f in fs_]
eyes = make('eyes', V[ids_e], fe); a = eyes.data.attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.array(ce, np.float32).ravel()); eyes.data.color_attributes.active_color = eyes.data.color_attributes['Col']; M = np.zeros((len(ids_e), len(bones)), np.float32); M[:, bi['head']] = 1; setweights(eyes, M); setface(eyes, lambda dv: dv[ids_e])

# cap, worn backwards
def head_r(P): return cloth.Body.dist(HEAD, P, 8)[0]
cap = cloth.sheet('cap', HEAD, ((-.13, -.21, hz + .02), (.13, .15, ptop + .05)), lambda P: .0095 + .006 * smooth(.03, .08, cp(P)), .0024, cp, h=.0044, faces=1800); parts.append((cap, 10)); ed = np.array([q.co for q in cap.data.vertices]); ed = ed[cp(ed) < .008]; RX, RY0, RY1 = np.abs(ed[:, 0]).max(), ed[:, 1].min(), ed[:, 1].max(); cy_ = (RY0 + RY1) / 2; ry = (RY1 - RY0) / 2; vs, fs = [], []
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
    if k in (5, 6, 10, 16, 17) or o.name.startswith('chin'): M[:, bi['head']] = 1
    elif k == 14: M[:, bi['lowerarm_l']] = 1
    elif k in (13, 15): M[:, bi['lowerarm_l' if k == 13 else 'lowerarm_r']] = 1
    elif k == 3 or o.name.startswith('strap'): M[:, bi['spine_01']] = .5; M[:, bi['pelvis']] = .5
    else:
        for q in o.data.vertices:
            for co, i, d in KD.find_n(q.co, 18): M[q.index] += WM[i] / (d * d + 2e-4)
        for b, i in bi.items():                             # garments never follow the arms, so they don't stretch when an arm goes up
            if b.startswith(('upperarm', 'lowerarm') + fingers) or k == 11 and b.startswith('head'): M[:, bi['spine_03']] += M[:, i] * .8; M[:, bi['clavicle_l' if b.endswith('l') else 'clavicle_r']] += M[:, i] * .2; M[:, i] = 0
            if b.startswith('thigh') and k in (2, 7, 8): M[:, bi['pelvis']] += M[:, i]; M[:, i] = 0      # a waist harness stays on the hips when the legs move
        M /= M.sum(1, keepdims=True)
    setweights(o, M); a = o.data.attributes.new('part', 'INT', 'FACE'); a.data.foreach_set('value', np.full(len(o.data.polygons), k, np.int32))
bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o, _ in parts]; bpy.context.view_layer.objects.active = vest; bpy.ops.object.join(); gear = vest; gear.name = 'gear'
sel(gear); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.1, island_margin=.004); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.003); bpy.ops.object.mode_set(mode='OBJECT')
SETS = {'shorts': (9,), 'helmet': (4, 5), 'cap': (10,), 'shades': (6, 16, 17)}; pieces = {'gear': gear}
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
    for q in bpy.data.objects: q.hide_render = q.name in hide
    sel(ob); bpy.ops.object.bake(type='AO', margin=6); a = np.array(img.pixels[:], np.float32).reshape(size, size, 4)[..., 0]; return a

S = int(os.environ.get('TEX', 2048)); AS = min(1024, S)
import time; t00 = time.time(); log = lambda m: print('STEP', m, round(time.time() - t00, 1), flush=True)
T = tris(body, lambda i: 0); P, N, I = raster(S, *T); ok = I >= 0
cv = cuffs(P); st = smooth(-.0008, .0008, cv) * (P[..., 2] < .75)
log('raster'); sun = fbm(P * 9, 4, 3); mz = P[..., 2]; head_ = smooth(.66, .74, mz); base_ = anatomy.load(D + 'skin/bronze.png', S); ok3 = I >= 0; mean_ = base_[ok3].mean(0); C = np.clip(hexc('#a37f69') * (base_ / mean_) ** 1.05, 0, 1).astype(np.float32); pit_ = np.maximum.reduce([np.exp(-(np.linalg.norm(P - (np.array(J['upperarm_' + q][0]) * .86 + np.array(J['upperarm_' + q][1]) * .14 + [0, 0, -.085]), axis=2) / .105) ** 2) for q in 'lr']); fine_ = anatomy.detail(D + 'skin/dark.png', S) * (1 - head_) + (.35 + .65 * anatomy.detail(D + 'skin/old.png', S)) * head_; C *= (np.clip(fine_, .5, 1.45) ** (.85 - .72 * pit_))[..., None]; C *= (1 + .05 * sun)[..., None]
mz = P[..., 2]; py = P[..., 1]; px = np.abs(P[..., 0]); gs = lambda q, m, w: np.exp(-((q - m) / w) ** 2)
def flush(m, k): m = np.clip(m, 0, 1) * k * (.75 + .5 * smooth(-.3, .4, fbm(P * 30, 3, 12))); C[:] = C * (1 - m[..., None] * np.array([.02, .26, .30]))
face = (py < -.09) & (mz > .74); nose = gs(mz, .842, .022) * gs(px, 0, .017) * (py < -.150); cheek = gs(mz, .835, .020) * gs(px, .038, .020) * (py < -.11); flush(nose * face, .60); flush(cheek * face, .42); flush(gs(mz, .765, .015) * gs(px, 0, .022) * face, .3); flush(smooth(.062, .076, px) * gs(mz, .845, .035) * (mz > .78), .7); flush(smooth(.76, .70, mz) * smooth(.56, .66, mz), .30)
freck = smooth(.55, .75, noise(P * 520, 21)) * smooth(.0, .5, fbm(P * 40, 2, 22)) * np.clip(nose + cheek, 0, 1); C *= (1 - .07 * freck * face)[..., None]
lips = np.exp(-(((mz - .806) / .0075) ** 2)) * np.exp(-(P[..., 0] / .021) ** 2) * (py < -.15); paint(C, lips * .18, '#9a5650')
edge_ = np.where(px > .030, .7915 + .42 * (px - .030), .7915) - mz; stub = np.maximum(smooth(-.004, .006, edge_ + .003 * fbm(P * 90, 2, 15)), band(mz, .8205, .0085, .003) * smooth(.034, .026, px)) * smooth(.70, .75, mz) * (py < -.055) * (1 - lips); hairs = smooth(-.1, .6, noise(P * np.array([1500, 1500, 900]), 9)); paint(C, stub * (.24 + .16 * hairs + .10 * smooth(-.4, .4, fbm(P * 60, 2, 14))), '#54402f')
brow = browmask(P.reshape(-1, 3)).reshape(S, S); paint(C, brow * .62, '#4a3524'); scalp_ = smooth(-.004, .010, hairline(P.reshape(-1, 3)).reshape(S, S)) * (mz > .78); paint(C, scalp_ * smooth(.002, .016, hairline(P.reshape(-1, 3)).reshape(S, S)) * .80, '#6a4c33')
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
            dd = nu(h - (a1[0] if h is not a1[0] else wr)); q2 = P - h; tt = q2 @ dd; rad = np.linalg.norm(q2 - tt[..., None] * dd, axis=2); m = np.exp(-(tt / wd) ** 2) * (rad < .017) * hand; flush(m * up, .55 * k)
            if h is not a1[0]: Hh -= .00034 * m * up * np.maximum(0, np.sin(tt * 2100 + 2.2 * fbm(P * 120, 2, 33))) ** 2; Hh -= .0005 * np.exp(-(tt / .0010) ** 2) * (rad < .017) * hand * (1 - up)
        if f != 'thumb': ln = a1[0] - wr; LL = np.linalg.norm(ln); ln = ln / LL; q = P - wr; tt = q @ ln; rad = np.linalg.norm(q - tt[..., None] * ln, axis=2); lat = q @ nu(np.cross(ln, dor)); Hh += .0011 * np.exp(-(lat / .0030) ** 2) * smooth(.15, .4, tt / LL) * smooth(1.02, .85, tt / LL) * up * (rad < .03)
    pal = hand * smooth(.2, .6, -(N @ dor)); crease = band(fbm(P * 34, 2, 44), .02, .030, .02) + .8 * band(fbm(P * 30 + 7, 2, 45), .05, .026, .02); Hh -= .00045 * crease * pal; flush(pal, .30); paint(C, pal * .22, '#d9a98f')
    ft, bl = np.array(J['foot_' + sd][0]), np.array(J['ball_' + sd][0]); fo = sid & (mz < -.70) & (cv < .004); tp = fo * smooth(.3, .7, N[..., 2])
    for k in (-1.4, -.6, .2, 1.0): a_, b_ = ft + [k * .004, -.01, 0], bl + [k * .020, 0, 0]; ln = b_ - a_; LL = np.linalg.norm(ln[:2]); u = ((P[..., 0] - a_[0]) * ln[0] + (py - a_[1]) * ln[1]) / LL ** 2; off = (P[..., 0] - a_[0]) * ln[1] / LL - (py - a_[1]) * ln[0] / LL; Hh += .0010 * np.exp(-(off / .0034) ** 2) * smooth(.15, .4, u) * smooth(1.05, .85, u) * tp
    flush(fo * smooth(-.79, -.81, mz), .45); flush(fo * gs(mz, -.745, .02), .25)
    for a, b in zip(FULL[2:5], (C, Hh, nail)): a[SEL] = b[:, 0]
P, N, C, Hh, nail, mz, py, cv = FULL
limb = smooth(.24, .27, px) * (mz < .5) * (cv > -.02) + (mz < -.15) * (cv > -.03); fine = smooth(.50, .72, noise(P * np.array([700, 700, 130]), 61)) * smooth(-.2, .4, fbm(P * 24, 2, 62)); paint(C, limb * fine * np.where(mz < -.15, .26, .17), '#4a3222')
for sd in 'lr':
    e, k = np.array(J['lowerarm_' + sd][0]), np.array(J['calf_' + sd][0]); flush(np.exp(-(np.linalg.norm(P - e, axis=2) / .045) ** 2) * smooth(0, .5, N[..., 1]), .35); flush(np.exp(-(np.linalg.norm(P - k, axis=2) / .055) ** 2) * smooth(0, .5, -N[..., 1]), .35)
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
RO = np.full((S, S), .50, np.float32) + .06 * noise(P * 300, 6) - .10 * lips - .28 * nail - .07 * np.clip(nose, 0, 1); H = .00013 * noise(P * 420, 7) + .00011 * noise(P * 900, 8) * (1 + .8 * face) + .00010 * hairs * stub + Hh
# wetsuit: charcoal neoprene, grey side panels, knee pads, flat seams, print on one leg and arm
neo = np.zeros((S, S, 3), np.float32) + hexc('#1f2429'); ax = np.abs(P[..., 0]); panel = np.zeros((S, S), np.float32)
leg = (P[..., 2] < .06); knee = np.array(J['calf_l'][0]); hipx = .11 + (.196 - .11) * np.clip((.12 - mz) / .87, 0, 1)
outer = np.where(leg, (ax - hipx) - .02 - .02 * np.sin(mz * 6), -1); panel = np.maximum(panel, smooth(0, .002, outer) * smooth(-.68, -.67, mz))
kneepad = (1 - smooth(.9, .93, np.sqrt(((ax - knee[0]) / .062) ** 2 + ((mz - knee[2] + .01) / .095) ** 2))) * (P[..., 1] < knee[1] - .01)
paint(neo, panel, '#46515b'); paint(neo, kneepad, '#13171a')
seams = np.zeros((S, S), np.float32)
def edge(M, w=1.3): g = np.abs(np.gradient(M)[0]) + np.abs(np.gradient(M)[1]); return np.clip(np.asarray(Image.fromarray((np.clip(g * 3, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(w)), np.float32) / 110, 0, 1)
seams = np.maximum(edge(panel), edge(kneepad)); inner = band(np.where(leg, ax - hipx + .035, 9), 0, .0028); seams = np.maximum(seams, inner * smooth(-.66, -.64, mz))
for sd in 'lr':
    a, L = along(P, 'upperarm_' + sd); arm = ((P[..., 0] > 0) == (sd == 'l')) & (np.abs(P[..., 0]) > .17); q = np.where(arm, a, 9.); seams = np.maximum(seams, band(q, .045, .0028)); al, Ll = along(P, 'lowerarm_' + sd); ql = np.where(((P[..., 0] > 0) == (sd == 'l')) & (ax > .36) & (al > .02), al, 9.)
    paint(neo, band(ql, .075, .035) * (1 if sd == 'l' else 0), '#e8e4da'); paint(neo, band(ql, .125, .012) * (1 if sd == 'l' else 0), '#e8542f')
txt = stamp('LEVANTE', 700, 120); lx = -P[..., 0]; legside = leg & (P[..., 0] < 0) & (N[..., 0] < -.35)
paint(neo, project(txt, (.02 - mz) / .36, .5 - (P[..., 1] + .005) / .062) * legside, '#e8e4da'); legside = leg & (P[..., 0] > 0) & (N[..., 0] > .35); paint(neo, project(txt[:, ::-1], 1 - (.02 - mz) / .36 * 1, .5 + (P[..., 1] + .005) / .062)[:, :] * 0, '#e8e4da')
weave = noise(P * np.array([900, 900, 1300]), 11); neo *= (1 + .10 * weave + .10 * sun)[..., None]; neo *= 1 - .35 * seams[..., None]
# folds gather where the suit bends
fold = np.zeros((S, S), np.float32)
def folds(center, axis, reach, freq, amp, seed):
    SEL = np.nonzero(np.linalg.norm(P - np.array(center), axis=2) < .30); out = np.zeros((S, S), np.float32); out[SEL] = soft_folds(P[SEL][:, None], center, axis, reach, freq, amp, seed)[:, 0]; return out
def soft_folds(P, center, axis, reach, freq, amp, seed):
    d = P - np.array(center); al_ = d @ (np.array(axis) / np.linalg.norm(axis)); rad = np.linalg.norm(d - al_[..., None] * (np.array(axis) / np.linalg.norm(axis)), axis=2)
    env = np.exp(-(al_ / reach) ** 2) * (rad < .16); wob = fbm(P * 11, 3, seed); s = np.sin(al_ * freq + wob * 5.5); return env * amp * (np.maximum(0, s) ** 1.6) * (.45 + .55 * smooth(-.3, .5, fbm(P * 17, 2, seed + 5)))
for sd in 'lr':
    e, k = J['lowerarm_' + sd], J['calf_' + sd]; h = J['thigh_' + sd]; s_ = J['upperarm_' + sd]
    fold += folds(e[0], np.array(s_[1]) - s_[0], .085, 190, .0036, 20) + folds(k[0], np.array(h[1]) - h[0], .10, 150, .0042, 30) + folds(np.array(k[1]) + [0, 0, .06], np.array(k[1]) - k[0], .07, 230, .0030, 40) + folds(np.array(h[0]) - [0, 0, .06], np.array(h[1]) - h[0], .08, 120, .0040, 50) + folds(np.array(e[1]) * .75 + np.array(e[0]) * .25, np.array(e[1]) - e[0], .06, 260, .0024, 60)
HW = np.zeros((S, S), np.float32)
def bendfolds(center, axis, inner, reach, wave, amp, seed, wide=.6):
    SEL = np.nonzero(np.linalg.norm(P - np.array(center), axis=2) < .24); out = np.zeros((S, S), np.float32); out[SEL] = folds_at(P[SEL][:, None], center, axis, inner, reach, wave, amp, seed, wide)[:, 0]; return out
def folds_at(P, center, axis, inner, reach, wave, amp, seed, wide):
    ax_ = nu(axis); d = P - np.array(center); al_ = d @ ax_; perp = d - al_[..., None] * ax_; rad = np.linalg.norm(perp, axis=2); io = (perp @ nu(np.array(inner) - ax_ * (np.array(inner) @ ax_))) / (rad + 1e-6); wob = fbm(P * 14, 3, seed); s = al_ * (1.15 - .45 * io); f = np.maximum(0, np.cos(s * 2 * np.pi / wave + wob * 2.6 + 1.2 * np.sin(io * 3 + seed))) ** 1.7
    return amp * np.exp(-(np.abs(al_) / reach) ** 2.2) * f * (.22 + .78 * smooth(-wide, .55, io)) * (.55 + .45 * smooth(-.3, .4, fbm(P * 22, 2, seed + 3))) * (rad < .15)
for sd in 'lr':
    e, k, h, s_, f_ = [J[n + sd] for n in ('lowerarm_', 'calf_', 'thigh_', 'upperarm_', 'foot_')]; m1 = (P[..., 0] > 0) == (sd == 'l'); vv = lambda a: np.array(a[1]) - np.array(a[0])
    HW += m1 * (bendfolds(e[0], nu(vv(s_)) + nu(vv(e)), [0, -1, .15], .070, .0165, .0044, 101) + bendfolds(k[0], nu(vv(h)) + nu(vv(k)), [0, 1, 0], .090, .0215, .0056, 111) + bendfolds(np.array(h[0]) + [0, -.02, -.02], vv(h), [0, -1, 0], .080, .0230, .0052, 121) + bendfolds(np.array(s_[0]) + [.02 if sd == 'l' else -.02, 0, -.02], vv(s_), [-.5 if sd == 'l' else .5, 0, -1], .075, .0200, .0046, 131, .9) + bendfolds(np.array(f_[0]) + [0, 0, .05], vv(k), [0, -1, 0], .045, .0130, .0026, 141))
HW *= st; stretch = .0011 * fbm(P * 23, 3, 70) ; HS = fold * .8 + stretch - .0011 * seams + .00022 * weave
bare = (C.copy(), RO.copy(), H.copy()); C = C * (1 - st[..., None]) + neo * st[..., None]; RO = RO * (1 - st) + (.62 + .12 * weave - .12 * panel) * st; H = H * (1 - st) + (HS + .003 * smooth(0, .003, cv)) * st
log('paint'); HIDE = ('helmet', 'cap', 'hairnape', 'hairlow', 'hairtop'); big = lambda a: np.asarray(Image.fromarray((a * 255).astype(np.uint8)).resize((S, S), Image.BICUBIC), np.float32) / 255; lift_ = lambda a: a + (1 - a) * .75 * pit_; AO = lift_(big(ao(body, AS, HIDE))); AOW = big(ao(body, AS, HIDE + ('shorts',)))      # in the wetsuit there are no shorts to cast a shadow
def save(name, C, AO, RO, MT, H, P, I, strength=1., slope=None):
    q = lambda a: Image.fromarray((np.clip(a, 0, 1)[::-1] * 255 + .5).astype(np.uint8))
    crev = np.clip(1 + np.minimum(0, H - box(H, max(2, S // 340))) * 160, .55, 1)
    q(C * crev[..., None]).save(OUT + name + '_color.jpg', quality=88); q(np.stack([AO * crev, np.clip(RO, .04, 1), MT], 2)).save(OUT + name + '_orm.jpg', quality=86); nm = normal_from_height(H, P, I, strength)
    if slope is not None: nm = np.stack([nm[..., 0] / nm[..., 2] + slope[0], nm[..., 1] / nm[..., 2] + slope[1], np.ones_like(H)], 2); nm /= np.linalg.norm(nm, axis=2, keepdims=True)
    q(nm * .5 + .5).save(OUT + name + '_normal.jpg', quality=90)
mx_, my_ = anatomy.slopes(D + 'skin/muscle.png', S); fx_, fy_ = anatomy.slopes(D + 'skin/pores.png', S); r_ = max(2, S // 160); fx_, fy_ = fx_ - box(fx_, r_), fy_ - box(fy_, r_); on_ = (I >= 0) * (1 - .4 * head_)
log('ao'); save('wet', C, AOW, RO, st, H, P, I, 1., (mx_ * .22 * on_, my_ * .22 * on_)); save('body', bare[0], AO, bare[1], st * 0, bare[2], P, I, 1., ((mx_ * .55 + fx_ * .8) * on_, (my_ * .55 + fy_ * .8) * on_))        # the third surface channel marks the suit, so the game knows what is neoprene and what is skin
nw = normal_from_height(HW, P, I, 1.) * .5 + .5; deep = np.clip(1 - (HW - box(HW, max(2, S // 150))) * -260, 0, 1); nw[..., 2] = np.where(HW + box(HW, max(2, S // 150)) > 2e-5, deep, 1); Image.fromarray((np.clip(nw, 0, 1)[::-1] * 255 + .5).astype(np.uint8)).save(OUT + 'body_wrinkle.jpg', quality=92)

def ids_of(o): a = np.zeros(len(o.data.polygons), np.int32); o.data.attributes['part'].data.foreach_get('value', a); return a
LAY = [tris(o, (lambda q: (lambda i: q[i]))(ids_of(o))) for o in pieces.values()]; T = [np.concatenate(q) for q in zip(*LAY)]; P, N, I = raster(S, *T); C = np.zeros((S, S, 3), np.float32) + .1; RO = np.full((S, S), .6, np.float32); MT = np.zeros((S, S), np.float32); H = np.zeros((S, S), np.float32); x, y, z = P[..., 0], P[..., 1], P[..., 2]
STYLES = {'gear': dict(base='#15181d', ramp=('#ffd23f', '#ff8a2b', '#ff3d5e'), text='#f3ead9', shorts=('#ff7a3c', '#ff4d62'), leaf='#17131c', leaf2='#ffc64a', flower='#fff1dc', trim='#ff6a3a', cap='#15181d', lens=('#b5432c', '#d98d45'), band=('#ff6a3a', '#f3ead9', '#2bb8a6')),
          'acid': dict(base='#12151b', ramp=('#d4ff3a', '#27e0c8', '#5a6bff'), text='#f2f4ee', shorts=('#1fc9bd', '#3f6bff'), leaf='#0f1524', leaf2='#d4ff3a', flower='#f4ffe0', trim='#d4ff3a', cap='#d4ff3a', lens=('#2f63c9', '#35b7b0'), frame='#e9ebe6', band=('#d4ff3a', '#f2f4ee', '#5a6bff')),
          'classic': dict(base='#e4572e', ramp=('#f6b73c', '#f0e9dc', '#17202a'), text='#f0e9dc', shorts=('#1d2a3a', '#1d2a3a'), leaf='#263850', leaf2='#e4572e', flower='#f0e9dc', trim='#e4572e', cap='#f0e9dc', lens=('#2a2f36', '#5a6470'), frame='#5a3a22', band=('#17202a', '#f0e9dc', '#e4572e'))}
def ramp(t, cols): t = np.clip(t, 0, 1) * (len(cols) - 1); q = np.array([hexc(c_) for c_ in cols]); i_ = np.minimum(t.astype(int), len(cols) - 2); f_ = (t - i_)[..., None]; return q[i_] * (1 - f_) + q[i_ + 1] * f_
vcut = vest_cut(P.reshape(-1, 3)).reshape(S, S); block = blocks(P); back = N[..., 1] > .15; PR = style.print_(); har = har_cut(P.reshape(-1, 3)).reshape(S, S); low, lim = har_lim(P); SC = short_cut(P.reshape(-1, 3)).reshape(S, S)
def dress(K):
    C = np.zeros((S, S, 3), np.float32) + .1; old = K is STYLES['classic']
    # vest: surf stripes sweeping across the chest, a big low sun on the back
    Cv = np.zeros((S, S, 3), np.float32) + hexc(K['base']); trim_ = smooth(.0070, .0058, vcut) * smooth(-.03, -.02, vcut)
    sweep = (z - .418) - .62 * x - 1.9 * x * x * np.sign(x); front = ~back
    for k, c_ in enumerate(K['ramp']): paint(Cv, band(sweep, .036 - .026 * k, .0205, .0007) * front, c_)
    sx_, sz_ = x, z - .470; r_ = np.hypot(sx_, sz_); bars = np.ones((S, S), np.float32)
    for k in range(6): bars *= 1 - band(sz_, .006 - .0165 * k, .0022 + .0016 * k, .0005)
    disc = smooth(.0855, .0845, r_) * bars * back; Cv = Cv * (1 - disc[..., None]) + ramp((.085 - sz_) / .17, K['ramp']) * disc[..., None]
    palm = np.zeros((S, S), np.float32); tx = x - .030 - .10 * (z - .39) ** 1 - .55 * np.maximum(0, z - .39) ** 2; palm = np.maximum(palm, smooth(.0034, .0026, np.abs(tx)) * (z > .385) * (z < .492)); px0, pz0 = .030 + .10 * .102 + .55 * .0104, .492
    for a_ in (.15, .75, 1.35, 2.0, 2.7, 3.35, -.45): u_ = (x - px0) * np.cos(a_) + (z - pz0) * np.sin(a_); v_ = -(x - px0) * np.sin(a_) + (z - pz0) * np.cos(a_); v_ = v_ + (3.2 * np.sign(np.cos(a_)) * u_ ** 2 if True else 0); palm = np.maximum(palm, smooth(.0009, .0, np.abs(v_) - .0075 * np.sqrt(np.clip(u_ / .012, 0, 1)) * np.clip((.058 - u_) / .058, 0, 1) * (.60 + .40 * np.sin(u_ * 1500) ** 2)) * (u_ > 0) * (u_ < .058))
    paint(Cv, palm * back * (r_ < .0848), K['base'] if not old else '#17202a'); paint(Cv, project(stamp('LEVANTE', 1100, 170), .5 - x / .205, .5 + (z - .3530) / .034) * back, K['text'])
    paint(Cv, trim_, '#0b0d10' if not old else '#17202a'); thread = band(vcut, .0092, .0016, .0004) * smooth(0, .4, np.sin((x + z * 1.3 + y) * 1500)); paint(Cv, thread * .7, K['ramp'][1]); zipm = band(x, 0, .010, .001) * (N[..., 1] < -.2); paint(Cv, zipm, '#0b0d10')
    Cv *= (1 - .30 * (1 - block) * (1 - trim_) + .05 * noise(P * 600, 3) + .05 * fbm(P * 12, 3, 8))[..., None]; C[I == 1] = Cv[I == 1]
    # shorts: two colours running into each other under palms and flowers, a plain band at the hem
    th = np.arctan2(y + .01, np.abs(x) - .125) / (2 * np.pi); u_, v_ = th * 2 + (x < 0) * .37, z / .285; Cs = ramp(smooth(.12, -.22, z + .02 * np.sin(th * 12)), K['shorts']); paint(Cs, style.tile(PR[0], u_, v_), K['leaf']); paint(Cs, style.tile(PR[1], u_, v_), K['leaf2']); fl = style.tile(PR[2], u_, v_); paint(Cs, fl, K['flower'])
    hem_ = z - HEM - .012 * np.sin(np.abs(x) * 30) * smooth(0, .05, y); paint(Cs, smooth(.0200, .0192, hem_), K['leaf']); paint(Cs, band(hem_, .0225, .0022, .0005), K['flower']); inside_ = (np.where(I == 9, (N[..., 0] * (np.abs(x) - .125) * np.sign(x) + N[..., 1] * (y + .01)), 1) < -.02); Cs[inside_] *= .55
    Cs *= (1 + .05 * np.sin(P[..., 0] * 5200) * np.sin(z * 5200) + .05 * fbm(P * 14, 2, 5))[..., None]; C[I == 9] = Cs[I == 9]
    m = I == 2; Ch = np.zeros((S, S, 3), np.float32) + hexc('#1b1e22'); u = (z - low) / (lim - low); trimm = np.maximum(smooth(.88, .90, u), smooth(.12, .10, u)); paint(Ch, trimm, '#0b0c0e'); paint(Ch, band(har, .010, .0030, .0006), K['trim']); paint(Ch, project(stamp('LEVANTE', 700, 130), .5 - x / .19, .5 + (z - .215) / .034) * (y > .03), K['trim']); C[m] = (Ch * (1 + .08 * noise(P * 500, 6))[..., None])[m]
    m = I == 3; C[m] = hexc('#b9bec4'); m = I == 7; C[m] = (hexc('#1a1d21') * (1 + .35 * (np.sin((x + y) * 2600) * np.sin(z * 2600))[..., None]))[m]; m = I == 8; C[m] = (hexc('#262b30') * (1 + .06 * noise(P * 500, 6))[..., None])[m]; m = I == 4; C[m] = hexc('#22262b')
    m = I == 5; Ce = np.zeros((S, S, 3), np.float32) + hexc('#ece8df' if old else K['base']); paint(Ce, smooth(.024, .0225, np.abs(x)), '#17202a' if old else K['ramp'][1]); paint(Ce, band(np.abs(x), .031, .005, .0008), K['trim'] if old else K['ramp'][0]); paint(Ce, np.maximum(vent, inside), '#0d0f11'); C[m] = Ce[m]
    m = I == 6; C[m] = ramp((z - gz + .018 + .10 * np.abs(x)) / .040, K['lens'][::-1])[m]; m = I == 16; C[m] = hexc(K.get('frame', '#111316')); m = I == 17; C[m] = hexc('#c9ccd0')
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
m = I == 6; RO[m] = .045; MT[m] = .95; m = I == 16; RO[m] = .30; H[m] = 0; m = I == 17; RO[m] = .22; MT[m] = 1
m = I == 9; hem_ = z - HEM; H[m] = (.0024 * np.maximum(0, fbm(P * np.array([26, 26, 9]), 3, 17)) + .0004 * band(hem_, .021, .003, .001) + .00005 * noise(P * 1500, 3) + .0016 * np.maximum(0, np.sin(np.arctan2(y + .01, np.abs(x) - .12) * 22 + 3 * fbm(P * 12, 2, 2))) * smooth(.06, .15, z))[m]; RO[m] = .72
m = I == 10; H[m] = (.00025 * noise(P * 900, 3) + .0004 * np.sin((y - c[1]) * 900) * (y > RY1 - .004) * .4)[m]; RO[m] = .85
m = I == 11; RO[m] = .7; m = I == 12; RO[m] = .22; m = I == 13; RO[m] = .55; H[m] = (.0004 * np.sin(z * 1500))[m]; m = I == 14; RO[m] = .16; MT[m] = .35; m = I == 15; RO[m] = .8; H[m] = (.0005 * np.sin((x + z + y) * 1500))[m]
log('gear paint'); OCC = np.ones((AS, AS), np.float32); small = I[::max(1, S // AS), ::max(1, S // AS)]
for nm_, hidden in (('gear', HIDE), ('shorts', HIDE), ('shades', HIDE), ('helmet', ('cap', 'hairnape', 'hairlow', 'hairtop')), ('cap', ('helmet', 'hairnape', 'hairlow', 'hairtop'))): a = ao(pieces[nm_], AS, hidden); ks = sorted(set(ids_of(pieces[nm_]))); m = np.isin(small, ks); OCC[m] = a[m]
AO = np.asarray(Image.fromarray((OCC * 255).astype(np.uint8)).resize((S, S), Image.BICUBIC), np.float32) / 255
for nm_, K in STYLES.items(): save(nm_, dress(K), AO, RO, MT, H, P, I)
for nm_ in ('acid', 'classic'): [os.remove(OUT + nm_ + q) for q in ('_orm.jpg', '_normal.jpg')]
style.strands().save(OUT + 'hair.jpg', quality=93)

log('gear'); # ---------- skeleton
arm = bpy.data.armatures.new('rig'); rig = bpy.data.objects.new('rig', arm); scene.collection.objects.link(rig); sel(rig); bpy.ops.object.mode_set(mode='EDIT')
for b, (h, t, p, r) in J.items():
    if b == 'Root': continue
    e = arm.edit_bones.new(b); e.head, e.tail = Vector(h), Vector(t); e.roll = r
for b, (h, t, p, r) in J.items():
    if b != 'Root' and p in arm.edit_bones: arm.edit_bones[b].parent = arm.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
for o in (hair_nape, hair_low, hair_top, hairface, eyes): o.parent = rig; o.modifiers.new('rig', 'ARMATURE').object = rig; m = bpy.data.materials.new(o.name); o.data.materials.append(m)
for o in (body, *pieces.values()):
    o.parent = rig; o.modifiers.new('rig', 'ARMATURE').object = rig; o.data.materials.clear(); m = bpy.data.materials.new(o.name); m.use_nodes = True; nt = m.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); o.data.materials.append(m)
    for suf, sock in (('color', 'Base Color'), ('orm', None), ('normal', None)):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.abspath(OUT + ('body' if o is body else 'gear') + '_' + suf + '.jpg'))
        if suf != 'color': t.image.colorspace_settings.name = 'Non-Color'
        if suf == 'color': nt.links.new(t.outputs[0], bs.inputs['Base Color'])
        elif suf == 'orm': s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs[0], s.inputs[0]); nt.links.new(s.outputs[1], bs.inputs['Roughness']); nt.links.new(s.outputs[2], bs.inputs['Metallic'])
        else: nn = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs[0], nn.inputs['Color']); nt.links.new(nn.outputs[0], bs.inputs['Normal'])
print('verts', {o.name: len(o.data.vertices) for o in (body, *pieces.values(), hair_nape, hair_low, hair_top, hairface, eyes)})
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
    for n, pos, tgt, lens_, hid in (('front', (1.1, -4.0, .5), (0, 0, .02), 62, ('helmet', 'cap')), ('back', (-.9, 3.4, .8), (0, 0, .10), 62, ('helmet', 'cap')), ('head', (.5, -1.2, .95), (0, -.04, .76), 82, ('helmet', 'cap')), ('side', (-1.3, -.1, .85), (0, -.02, .76), 82, ('helmet', 'cap')), ('cap', (-.75, -1.0, .95), (0, -.02, .76), 82, ('helmet', 'hairtop')), ('helm', (.75, 1.0, .95), (0, -.02, .74), 82, ('cap', 'hairlow', 'hairtop')), ('arm', (1.35, -.75, .55), (.33, -.05, .40), 82, ('helmet', 'cap')), ('hips', (-1.0, -1.7, .2), (0, 0, .05), 80, ('helmet', 'cap'))):
        for o in bpy.data.objects: o.hide_render = o.name in hid
        cam.location = pos; cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens_; scene.render.filepath = PREV + n + '.png'; bpy.ops.render.render(write_still=True)
