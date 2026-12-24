"""Builds the rider: CC0 MakeHuman body + wetsuit, impact vest, harness, helmet, sunglasses. Exports assets/rider.glb + textures.
   python rider.py <makehuman data dir> <out dir> [preview dir]"""
import sys, json, os, numpy as np, bpy, bmesh
from mathutils import Vector, kdtree
from PIL import Image, ImageDraw, ImageFont, ImageFilter
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh; from tex import *; from cut import *
D, OUT = sys.argv[1] + '/', sys.argv[2] + '/'; PREV = sys.argv[3] + '/' if len(sys.argv) > 3 else None
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene

# ---------- body
v, vt, faces, groups = mh.load_obj(D + 'base.obj')
mh.target(v, D + 'universal-male-young-maxmuscle-averageweight.target.gz', .62); mh.target(v, D + 'caucasian-male-young.target.gz', 1); mh.target(v, D + 'male-young-maxmuscle-averageweight-idealproportions.target.gz', .55)
V = mh.to_blender(v); J = mh.joints(json.load(open(D + 'rig.game_engine.json')), V, faces, groups)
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
cover = cuffs(V); suit = np.clip(cover / .01, 0, 1) * U
P0 = V.copy(); torso = np.clip(wsum('spine', 'pelvis', 'clavicle') * 1.3, 0, 1)
V2 = relax(P0, suit * (.35 + .65 * torso), 9)
def vnormals(P):
    n = np.zeros_like(P)
    for f, _ in bf:
        q = P[f]; c = np.cross(q[2] - q[0], q[3 % len(f)] - q[1]); n[f] += c
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
NB = vnormals(V2); V2 = V2 + NB * (suit * .0045)[:, None]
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
setweights(body, WM[used])

# ---------- gear
parts = []   # (object, id)
def sel(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def apply(o, kind, **k):
    sel(o); m = o.modifiers.new('m', kind)
    for a, b in k.items(): setattr(m, a, b)
    bpy.ops.object.modifier_apply(modifier='m')
def shell(name, field, offset, thick, sm=8, sub=0):
    """a garment: the body surface where field > 0 (metres inside the cut line), pushed out and given real thickness"""
    fs = [f for f, _ in bf if max(field[f]) > -.03]; ids = sorted({i for f in fs for i in f}); m = {o: n for n, o in enumerate(ids)}
    ob = make(name, V2[ids] + NB[ids] * offset, [[m[i] for i in f] for f in fs]); bm = bmesh.new(); bm.from_mesh(ob.data); lay = bm.verts.layers.float.new('f')
    for q, i in zip(bm.verts, ids): q[lay] = field[i]
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True); bmesh.ops.triangulate(bm, faces=bm.faces[:])
    clip(bm, lay); hem(bm, 10); bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.0015); bm.to_mesh(ob.data); bm.free(); [setattr(q, 'use_smooth', True) for q in ob.data.polygons]
    if sm: apply(ob, 'SMOOTH', factor=.5, iterations=sm)
    # keep it outside the body after smoothing, then even out the hem once more
    bm = bmesh.new(); bm.from_mesh(ob.data)
    for it in range(4):
        for q in bm.verts: q.co = SKIN.lift(q.co, offset * .75)
        hem(bm, 10)
    for it in range(3):                                      # a long, even hem: smooth it well, then only keep it off the skin
        hem(bm, 45)
        for q in bm.verts:
            if q.is_boundary: q.co = SKIN.lift(q.co, offset * .45)
    hem(bm, 4); bm.to_mesh(ob.data); bm.free()
    apply(ob, 'SOLIDIFY', thickness=thick, offset=1, use_rim=True)
    if sub: apply(ob, 'BEVEL', width=thick * .35, segments=2, limit_method='ANGLE', angle_limit=.9)
    return ob
warm = wsum('upperarm'); front = lambda c: c[1] < -.02
arms = wsum('lowerarm', *fingers)
x_, y_, z_ = np.abs(V2[:, 0]), V2[:, 1], V2[:, 2]
vf = np.minimum.reduce([z_ - .235, .72 - z_, (.52 - warm) * .13, np.where(z_ > .52, (np.hypot(x_ / .088, (y_ + .032) / .115) - 1) * .09, 1), .5 - w_head]); vf[arms > .02] = -.1
vest = shell('vest', vf, .010, .014, 6); parts.append((vest, 1))
bk = smooth(-.03, .06, y_); hf = np.minimum(z_ - (.135 - .045 * bk), (.245 + .040 * bk) - z_); hf[(arms > .02) | (warm > .3)] = -.1
harness = shell('harness', hf, .020, .016, 10); parts.append((harness, 2))

# under vest and harness the suit sinks in a little, so it never pokes through when a shoulder moves
sink = np.maximum(smooth(-.022, .010, vf) * .017, smooth(-.015, .010, hf) * .012)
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
bar = tube('bar', [(x, fy - .012 + 1.6 * x * x, .195 + .1 * x * x) for x in np.linspace(-.145, .145, 15)], .011); parts.append((bar, 3))
hook = tube('hook', [(0, fy - .012, .195), (0, fy - .040, .188), (0, fy - .058, .200), (0, fy - .060, .222), (0, fy - .050, .238)], .008); parts.append((hook, 3))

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
ch = J['head'][0]; chin = [(np.sin(a) * .078, c[1] - .012 - .055 * np.cos(a) ** 2, c[2] - .068 - .098 * np.cos(a) ** .8) for a in np.linspace(-np.pi / 2, np.pi / 2, 21)]
parts.append((tube('chin', [on_skin(p, .004) for p in chin], .0042, 6), 4))
# wrap sunglasses
eye = V[[i for f in groups['helper-l-eye'] for i in faces[f][0]]]; ez = eye[:, 2].mean(); ey = eye[:, 1].min()
vs, fs = [], []; nx, nz = 33, 7
for i in range(nx):
    a = (i / (nx - 1) - .5) * 2; x = a * .073; h = .019 * (1 - .32 * abs(a) ** 3) * (1 - .55 * np.exp(-(a / .10) ** 2))
    for k in range(nz):
        b = k / (nz - 1) * 2 - 1; vs.append((x, ey - .017 + .055 * abs(a) ** 2.6 + .004 * b * b, ez + .001 + b * h - (.004 * np.exp(-(a / .1) ** 2) if b < 0 else -.006 * np.exp(-(a / .1) ** 2))))
for i in range(nx - 1):
    for k in range(nz - 1): fs.append([i * nz + k, (i + 1) * nz + k, (i + 1) * nz + k + 1, i * nz + k + 1])
gl = make('glasses', vs, fs); apply(gl, 'SOLIDIFY', thickness=.0025, offset=0, use_rim=True); parts.append((gl, 6))

ids = []
for o, k in parts:
    M = np.zeros((len(o.data.vertices), len(bones)), np.float32)
    if k in (5, 6) or o.name.startswith('chin'): M[:, bi['head']] = 1
    elif k == 3 or o.name.startswith('strap'): M[:, bi['spine_01']] = .5; M[:, bi['pelvis']] = .5
    else:
        for q in o.data.vertices:
            for co, i, d in KD.find_n(q.co, 4): M[q.index] += WM[i]
        for b, i in bi.items():                             # garments never follow the arms, so they don't stretch when an arm goes up
            if b.startswith(('upperarm', 'lowerarm') + fingers): M[:, bi['spine_03']] += M[:, i] * .8; M[:, bi['clavicle_l' if b.endswith('l') else 'clavicle_r']] += M[:, i] * .2; M[:, i] = 0
            if b.startswith('thigh') and k == 2: M[:, bi['pelvis']] += M[:, i] * .75; M[:, i] *= .25
        M /= M.sum(1, keepdims=True)
    setweights(o, M); a = o.data.attributes.new('part', 'INT', 'FACE'); a.data.foreach_set('value', np.full(len(o.data.polygons), k, np.int32))
bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o, _ in parts]; bpy.context.view_layer.objects.active = vest; bpy.ops.object.join(); gear = vest; gear.name = 'gear'
sel(gear); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=1.1, island_margin=.004); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.004); bpy.ops.object.mode_set(mode='OBJECT')

# ---------- painting
def tris(ob, idf):
    me = ob.data; me.calc_loop_triangles(); uvl = me.uv_layers.active.data; co = np.array([q.co for q in me.vertices]); no = np.array([q.normal for q in me.vertices])
    lt = me.loop_triangles; L = np.array([t.loops for t in lt]); Q = np.array([t.vertices for t in lt]); uv = np.array([u.uv for u in uvl]); return uv[L], co[Q], no[Q], np.array([idf(t.polygon_index) for t in lt])
def hexc(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
def paint(C, mask, col): m = np.clip(mask, 0, 1)[..., None]; C[:] = C * (1 - m) + (hexc(col) if isinstance(col, str) else col) * m
FONT = next(p for p in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'] if os.path.exists(p))
def stamp(txt, w, h, slant=.22):
    im = Image.new('L', (w * 2, h * 2), 0); f = ImageFont.truetype(FONT, int(h * 1.55)); d = ImageDraw.Draw(im); bb = d.textbbox((0, 0), txt, font=f); d.text((w - (bb[2] - bb[0]) / 2 - bb[0], h - (bb[3] - bb[1]) / 2 - bb[1]), txt, fill=255, font=f)
    im = im.transform(im.size, Image.AFFINE, (1, slant, -slant * h, 0, 1, 0), Image.BICUBIC); return np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255
def project(S, a, b):       # sample a stamp with a, b in 0..1
    h, w = S.shape; x = (a * (w - 1)).astype(int); y = ((1 - b) * (h - 1)).astype(int); ok = (a > 0) & (a < 1) & (b > 0) & (b < 1); return np.where(ok, S[np.clip(y, 0, h - 1), np.clip(x, 0, w - 1)], 0)

def ao(ob, size, hide=()):
    img = bpy.data.images.new('ao' + ob.name, size, size); mat = bpy.data.materials.new('b'); mat.use_nodes = True; n = mat.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; mat.node_tree.nodes.active = n
    ob.data.materials.clear(); ob.data.materials.append(mat); scene.render.engine = 'CYCLES'; scene.cycles.samples = 24 if S > 1024 else 6; scene.cycles.device = 'CPU'
    if not scene.world: scene.world = bpy.data.worlds.new('w')
    scene.world.light_settings.distance = .22; sel(ob); bpy.ops.object.bake(type='AO', margin=6); a = np.array(img.pixels[:], np.float32).reshape(size, size, 4)[..., 0]; return a

S = int(os.environ.get('TEX', 2048)); AS = min(1024, S)
import time; t00 = time.time(); log = lambda m: print('STEP', m, round(time.time() - t00, 1), flush=True)
T = tris(body, lambda i: 0); P, N, I = raster(S, *T); ok = I >= 0
cv = cuffs(P); st = smooth(-.0008, .0008, cv) * (P[..., 2] < .75)
log('raster'); sun = fbm(P * 9, 4, 3); C = np.zeros((S, S, 3), np.float32) + hexc('#b9835f'); C *= (1 + .035 * sun + .015 * noise(P * 260, 5))[..., None]
warmth = np.exp(-((P[..., 2] - .845) / .03) ** 2) * (P[..., 1] < -.12); C *= 1 - np.stack([0 * warmth, .16 * warmth, .18 * warmth], 2)            # cheeks and nose
mz = P[..., 2]; lips = np.exp(-(((mz - .806) / .0075) ** 2)) * np.exp(-(P[..., 0] / .021) ** 2) * (P[..., 1] < -.15); paint(C, lips * .55, '#9c4f45')
beard = smooth(.838, .80, mz) * smooth(.70, .76, mz) * (P[..., 1] < -.055 + .0) * (1 - lips); paint(C, beard * (.30 + .10 * noise(P * 700, 9)), '#3f2c22')
RO = np.full((S, S), .52, np.float32) + .05 * noise(P * 300, 6); H = .00010 * noise(P * 420, 7) + .00007 * noise(P * 900, 8)
# wetsuit: charcoal neoprene, grey side panels, knee pads, flat seams, print on one leg and arm
neo = np.zeros((S, S, 3), np.float32) + hexc('#15181c'); ax = np.abs(P[..., 0]); panel = np.zeros((S, S), np.float32)
leg = (P[..., 2] < .06); knee = np.array(J['calf_l'][0]); hipx = .11 + (.196 - .11) * np.clip((.12 - mz) / .87, 0, 1)
outer = np.where(leg, (ax - hipx) - .02 - .02 * np.sin(mz * 6), -1); panel = np.maximum(panel, smooth(0, .002, outer) * smooth(-.68, -.67, mz))
kneepad = (1 - smooth(.9, .93, np.sqrt(((ax - knee[0]) / .062) ** 2 + ((mz - knee[2] + .01) / .095) ** 2))) * (P[..., 1] < knee[1] - .01)
paint(neo, panel, '#3d464f'); paint(neo, kneepad, '#0c0e10')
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
    d = P - np.array(center); al_ = d @ (np.array(axis) / np.linalg.norm(axis)); rad = np.linalg.norm(d - al_[..., None] * (np.array(axis) / np.linalg.norm(axis)), axis=2)
    env = np.exp(-(al_ / reach) ** 2) * (rad < .16); wob = fbm(P * 11, 3, seed); s = np.sin(al_ * freq + wob * 5.5); return env * amp * (np.maximum(0, s) ** 1.6) * (.45 + .55 * smooth(-.3, .5, fbm(P * 17, 2, seed + 5)))
for sd in 'lr':
    e, k = J['lowerarm_' + sd], J['calf_' + sd]; h = J['thigh_' + sd]; s_ = J['upperarm_' + sd]
    fold += folds(e[0], np.array(s_[1]) - s_[0], .085, 190, .0036, 20) + folds(k[0], np.array(h[1]) - h[0], .10, 150, .0042, 30) + folds(np.array(k[1]) + [0, 0, .06], np.array(k[1]) - k[0], .07, 230, .0030, 40) + folds(np.array(h[0]) - [0, 0, .06], np.array(h[1]) - h[0], .08, 120, .0040, 50) + folds(np.array(e[1]) * .75 + np.array(e[0]) * .25, np.array(e[1]) - e[0], .06, 260, .0024, 60)
stretch = .0011 * fbm(P * 23, 3, 70) ; HS = fold + stretch - .0011 * seams + .00022 * weave
C = C * (1 - st[..., None]) + neo * st[..., None]; RO = RO * (1 - st) + (.62 + .12 * weave - .12 * panel) * st; H = H * (1 - st) + (HS + .003 * smooth(0, .003, cv)) * st
log('paint'); AO = ao(body, AS); AO = np.asarray(Image.fromarray((AO * 255).astype(np.uint8)).resize((S, S), Image.BICUBIC), np.float32) / 255
def save(name, C, AO, RO, MT, H, P, I, strength=1.):
    q = lambda a: Image.fromarray((np.clip(a, 0, 1)[::-1] * 255 + .5).astype(np.uint8))
    crev = np.clip(1 + np.minimum(0, H - box(H, max(2, S // 340))) * 160, .55, 1)
    q(C * crev[..., None]).save(OUT + name + '_color.jpg', quality=88); q(np.stack([AO * crev, np.clip(RO, .04, 1), MT], 2)).save(OUT + name + '_orm.jpg', quality=86); q(normal_from_height(H, P, I, strength) * .5 + .5).save(OUT + name + '_normal.jpg', quality=90)
log('ao'); save('body', C, AO, RO, np.zeros_like(RO), H, P, I)

pid = np.zeros(len(gear.data.polygons), np.int32); gear.data.attributes['part'].data.foreach_get('value', pid)
T = tris(gear, lambda i: pid[i]); P, N, I = raster(S, *T); C = np.zeros((S, S, 3), np.float32) + .1; RO = np.full((S, S), .6, np.float32); MT = np.zeros((S, S), np.float32); H = np.zeros((S, S), np.float32); x, y, z = P[..., 0], P[..., 1], P[..., 2]
# vest: warm coral with cream shoulders, stitched foam blocks, zip, print across the back
m = I == 1; Cv = np.zeros((S, S, 3), np.float32) + hexc('#e4572e'); sh = z + .10 * np.abs(x); paint(Cv, smooth(.535, .537, sh), '#f0e9dc'); paint(Cv, band(sh, .528, .014, .001), '#17202a'); paint(Cv, smooth(.302, .300, z), '#17202a')
back = (N[..., 1] > .15); paint(Cv, project(stamp('LEVANTE', 900, 170), .5 - x / .27, .5 + (z - .487) / .052) * back, '#f0e9dc')
sunr = np.hypot(x, z - .385); disc = smooth(.052, .0505, sunr) * back; paint(Cv, disc, '#f6b73c'); wave = z - .372 - .006 * np.sin(x * 95); paint(Cv, disc * smooth(.001, -.001, wave), '#17202a'); paint(Cv, disc * band(wave, -.014, .005), '#f0e9dc')
gz = np.abs(((z + .02 * np.cos(x * 9)) / .062) % 1 - .5); gxs = np.abs(((x) / .088) % 1 - .5); block = np.minimum(smooth(.5, .43, gz), smooth(.5, .455, gxs)); Hv = .0042 * block * (1 - disc * .7) + .00016 * noise(P * 800, 2) + .0008 * fbm(P * 26, 3, 4); zipm = band(x, 0, .012, .001) * (N[..., 1] < -.2); paint(Cv, zipm, '#101214'); Hv += zipm * .0012 * np.sin(z * 2200)
Cv *= (1 - .30 * (1 - block) + .05 * noise(P * 600, 3) + .06 * fbm(P * 12, 3, 8))[..., None]; C[m] = Cv[m]; RO[m] = .66; H[m] = Hv[m]
# harness: black shell, moulded back plate, grey trim
m = I == 2; Ch = np.zeros((S, S, 3), np.float32) + hexc('#1b1e22'); lim = np.where(y > .02, .285, .245); low = np.where(y > .02, .09, .135); u = (z - low) / (lim - low); trimm = np.maximum(smooth(.88, .90, u), smooth(.12, .10, u)); paint(Ch, trimm, '#0b0c0e'); paint(Ch, project(stamp('LEVANTE', 700, 130), .5 - x / .19, .5 + (z - .215) / .034) * (y > .03), '#e4572e')
ribs = np.sin(z * 260 + np.abs(x) * 60) * (y > .02) * smooth(.06, .08, np.abs(x)); Hh = .0009 * ribs + .0002 * noise(P * 700, 5) + .002 * (1 - trimm); C[m] = (Ch * (1 + .08 * noise(P * 500, 6))[..., None])[m]; RO[m] = (.55 + .2 * trimm)[m]; H[m] = Hh[m]
m = I == 3; C[m] = hexc('#b9bec4'); RO[m] = .28; MT[m] = 1; H[m] = 0
m = I == 4; C[m] = hexc('#22262b'); RO[m] = .75; H[m] = (.0004 * np.sin((x + z) * 1800))[m]
# helmet: white with a dark centre stripe, vents
m = I == 5; Ce = np.zeros((S, S, 3), np.float32) + hexc('#ece8df'); paint(Ce, smooth(.024, .0225, np.abs(x)), '#17202a'); paint(Ce, band(np.abs(x), .031, .005, .0008), '#e4572e'); fr = (c[1] - y) / R[1]; vent = np.zeros((S, S), np.float32)
for vx in (.046, .072):
    for vf in (-.35, .05, .42): vent = np.maximum(vent, 1 - smooth(.8, 1, np.sqrt(((np.abs(x) - vx) / .0075) ** 2 + ((fr - vf) / .13) ** 2)))
vent *= (z > c[2] + .035); inside = ((x - c[0]) / R[0]) ** 2 + ((y - c[1]) / R[1]) ** 2 + ((z - c[2]) / R[2]) ** 2 < .86; paint(Ce, np.maximum(vent, inside), '#0d0f11'); C[m] = Ce[m]; RO[m] = (.26 + .5 * np.maximum(vent, inside) + .05 * fbm(P * 40, 2, 3))[m]; H[m] = (-.004 * vent)[m]
m = I == 6; C[m] = hexc('#120e0a'); RO[m] = .07; MT[m] = .55
log('gear paint'); AO = ao(gear, AS); AO = np.asarray(Image.fromarray((AO * 255).astype(np.uint8)).resize((S, S), Image.BICUBIC), np.float32) / 255; save('gear', C, AO, RO, MT, H, P, I)

log('gear'); # ---------- skeleton
arm = bpy.data.armatures.new('rig'); rig = bpy.data.objects.new('rig', arm); scene.collection.objects.link(rig); sel(rig); bpy.ops.object.mode_set(mode='EDIT')
for b, (h, t, p, r) in J.items():
    if b == 'Root': continue
    e = arm.edit_bones.new(b); e.head, e.tail = Vector(h), Vector(t); e.roll = r
for b, (h, t, p, r) in J.items():
    if b != 'Root' and p in arm.edit_bones: arm.edit_bones[b].parent = arm.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')
for o in (body, gear):
    o.parent = rig; o.modifiers.new('rig', 'ARMATURE').object = rig; o.data.materials.clear(); m = bpy.data.materials.new(o.name); m.use_nodes = True; nt = m.node_tree; bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); o.data.materials.append(m)
    for suf, sock in (('color', 'Base Color'), ('orm', None), ('normal', None)):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(os.path.abspath(OUT + o.name + '_' + suf + '.jpg'))
        if suf != 'color': t.image.colorspace_settings.name = 'Non-Color'
        if suf == 'color': nt.links.new(t.outputs[0], bs.inputs['Base Color'])
        elif suf == 'orm': s = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t.outputs[0], s.inputs[0]); nt.links.new(s.outputs[1], bs.inputs['Roughness']); nt.links.new(s.outputs[2], bs.inputs['Metallic'])
        else: nn = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t.outputs[0], nn.inputs['Color']); nt.links.new(nn.outputs[0], bs.inputs['Normal'])
print('verts', len(body.data.vertices), len(gear.data.vertices))
bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=OUT + 'rider.glb', export_format='GLB', export_materials='NONE', export_animations=False, export_skins=True, export_all_influences=False, export_yup=True, export_tangents=False, use_selection=True)

if PREV:
    from math import radians
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 10; scene.cycles.use_denoising = True; scene.render.resolution_x, scene.render.resolution_y = 420, 700
    w = scene.world; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .7, .9, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .7
    L = bpy.data.lights.new('s', 'SUN'); L.energy = 4; L.angle = .02; lo = bpy.data.objects.new('s', L); lo.rotation_euler = (radians(55), 0, radians(40)); scene.collection.objects.link(lo)
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scene.collection.objects.link(cam); scene.camera = cam; cam.data.lens = 60
    for n, pos, tgt, lens in (('front', (1.2, -4.0, .5), (0, 0, .05), 60), ('back', (-.7, 2.6, .8), (0, 0, .30), 60), ('head', (.5, -1.2, .95), (0, -.05, .78), 70), ('arm', (-.9, .8, .75), (-.12, .02, .50), 75)):
        cam.location = pos; cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens; scene.render.filepath = PREV + n + '.png'; bpy.ops.render.render(write_still=True)
