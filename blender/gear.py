"""Kite, bar and twin-tip built from real dimensions. python gear.py <out dir> [preview dir]
   Kite frame when exported: span along X, leading edge towards +Y (glTF: +Z is down the lines ... see kiteModel.js), lines run to the origin side (-Z)."""
import sys, os, numpy as np, bpy, bmesh
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from tex import *
from PIL import Image, ImageDraw, ImageFont
OUT = sys.argv[1] + '/'; PREV = sys.argv[2] + '/' if len(sys.argv) > 2 else None
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene
FONT = next(p for p in ['/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf'] if os.path.exists(p))
def make(name, vs, fs, uv=None, smooth_=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in vs], [], fs); me.update(); o = bpy.data.objects.new(name, me); scene.collection.objects.link(o)
    if uv is not None:
        l = me.uv_layers.new(name='UVMap')
        for p in me.polygons:
            for li, vi in zip(p.loop_indices, p.vertices): l.data[li].uv = uv[vi]
    for p in me.polygons: p.use_smooth = smooth_
    return o

# ---------- kite: 9 m2 flat area, 5 struts, delta-hybrid C shape
SPAN, CHORD, HALF = 7.55, 1.62, np.radians(77)          # flat span, centre chord, half opening angle of the arc
Rarc = SPAN / 2 / HALF
def spine(s):                                            # s in -1..1 along the span -> position and frame (x span, z away from the rider)
    a = s * HALF * (1 - .06 * s * s); flat = .86; p = np.array([np.sin(a) * Rarc, 0, (np.cos(a) - 1) * Rarc * flat]); t = np.array([np.cos(a), 0, -np.sin(a) * flat]); t /= np.linalg.norm(t); return p, t, np.array([-t[2], 0, t[0]])
def chord(s): return CHORD * (1 - .60 * abs(s) ** 2.6)
def le(s): return -.52 * abs(s) ** 2.0 * 1.0            # swept leading edge (y at the front)
def tube_r(s): return .098 * (1 - .62 * abs(s) ** 1.6)
def camber(u, s): return (.105 * chord(s)) * (np.sin(np.pi * u ** .62) ** 1.0) * (1 - .25 * abs(s))
def canopy(s, u):
    p, t, n = spine(s); c = chord(s); y0 = le(s) ; scal = .035 * c * (1 - abs(((s * 3.2 + .5) % 1) - .5) * 2) * smooth(.6, 1, np.array(u))   # scalloped trailing edge between struts
    return p + np.array([0, y0 - u * c + scal, 0]) + n * (camber(u, s) + tube_r(s) * .55 * (1 - u) ** 3)
NS, NU = 96, 22; vs, uv, fs = [], [], []
for i in range(NS + 1):
    s = i / NS * 2 - 1
    for k in range(NU + 1): u = (k / NU) ** 1.25; vs.append(canopy(s, u)); uv.append((.02 + .96 * i / NS, .98 - .60 * u * chord(s) / CHORD + .60 * le(s) / CHORD * .0))
for i in range(NS):
    for k in range(NU): a = i * (NU + 1) + k; fs.append([a, a + 1, a + NU + 2, a + NU + 1])
can = make('canopy', vs, fs, uv)
def tube(name, pts, rad, n, v0, v1):
    pts = [np.array(p, float) for p in pts]; vs, uv, fs = [], [], []
    for k, p in enumerate(pts):
        t = pts[min(k + 1, len(pts) - 1)] - pts[max(k - 1, 0)]; t /= np.linalg.norm(t); ref = np.array([0, 0, 1.]) if abs(t[2]) < .8 else np.array([0, 1., 0]); a = np.cross(t, ref); a /= np.linalg.norm(a); b = np.cross(a, t)
        for j in range(n + 1): an = j / n * 2 * np.pi; vs.append(p + (a * np.cos(an) + b * np.sin(an)) * max(rad[k], .001)); uv.append((.02 + .96 * k / (len(pts) - 1), v0 + (v1 - v0) * j / n))
    for k in range(len(pts) - 1):
        for j in range(n): q = k * (n + 1) + j; fs.append([q, q + n + 1, q + n + 2, q + 1])
    return make(name, vs, fs, uv)
ss = np.linspace(-1, 1, 81); lepts = [spine(s)[0] + np.array([0, le(s) + tube_r(s) * .3, 0]) for s in ss]; rad = [tube_r(s) * min(1, ((1 - abs(s)) / .035 + .05)) ** .5 for s in ss]
tubes = [tube('le', lepts, rad, 14, .22, .33)]
for k, s in enumerate((-.80, -.42, 0, .42, .80)):
    us = np.linspace(.0, .985, 16); r0 = .052 if s == 0 else .044 if abs(s) < .5 else .036; pts = []
    for u in us: p, t, n = spine(s); pts.append(canopy(s, u) - n * (r0 * (1 - .55 * u) * .92))
    tubes.append(tube('strut%d' % k, pts, [r0 * (1 - .55 * u) * min(1, (1 - u) / .06 + .02) ** .5 for u in us], 10, .02 + .036 * k, .05 + .036 * k))
for o in tubes:
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in tubes]; bpy.context.view_layer.objects.active = tubes[0]; bpy.ops.object.join(); frame = tubes[0]; frame.name = 'frame'
# bridle and line attachment points, read by the game: front bridle on the leading edge, back lines at the wing-tip trailing corners
anchors = dict(front=[(spine(s)[0] + np.array([0, le(s) + .02, 0])).round(4).tolist() for s in (-.62, -.40, -.20, .20, .40, .62)], back=[canopy(s, .93).round(4).tolist() for s in (-.985, .985)], chord=CHORD)

# painting: U = span, V = chord. Coral centre, cream and navy tips, sun logo
S = 2048; C = np.zeros((S, S, 3), np.float32); yy, xx = np.mgrid[0:S, 0:S]; X = (xx + .5) / S; Y = (yy + .5) / S; sp = (X - .02) / .96 * 2 - 1; ch_ = (.98 - Y) / .60
def hexc(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
def paint(m, col): m = np.clip(m, 0, 1)[..., None]; C[:] = C * (1 - m) + hexc(col) * m
paint(np.ones((S, S)), '#ea5a2d'); a = np.abs(sp); paint(smooth(.500, .503, a + .16 * ch_), '#f3ece0'); paint(band(a + .16 * ch_, .515, .022, .002), '#14202c'); paint(smooth(.800, .803, a + .10 * ch_), '#14202c'); paint(band(a - .05 * ch_, .28, .014, .001) * (ch_ > .1), '#f6b73c')
paint(smooth(.10, .097, ch_) * smooth(.5, .5, a), '#14202c')
im = Image.new('L', (S, S), 0); d = ImageDraw.Draw(im); f = ImageFont.truetype(FONT, 150); bb = d.textbbox((0, 0), 'LEVANTE', font=f); d.text((S / 2 - bb[2] / 2, S - .69 * S), 'LEVANTE', fill=255, font=f); T = np.asarray(im, np.float32)[::-1, ::-1] / 255   # mirrored so it reads the right way round from below, where the rider is
paint(np.asarray(Image.fromarray((T * 255).astype(np.uint8)).transform((S, S), Image.AFFINE, (1, .16, -.16 * .62 * S, 0, 1, 0)), np.float32) / 255, '#f3ece0')
r = np.hypot((X - .5) * 3.4, Y - .80); paint(smooth(.090, .088, r), '#f6b73c'); wv = Y - .782 - .010 * np.sin((X - .5) * 130); paint(smooth(.090, .088, r) * smooth(.0008, -.0008, wv), '#14202c'); paint(smooth(.090, .088, r) * band(wv, -.024, .009, .0008), '#f3ece0')
strut = np.zeros((S, S), np.float32)
for s in (-.80, -.42, 0, .42, .80): strut = np.maximum(strut, band(sp, s, .012, .001))
panels = np.maximum(strut, band((sp * 9.0) % 1, .5, .012, .003) * .5); rip = ((xx // 9 % 1 == 0) & ((xx % 9 == 0) | (yy % 9 == 0))).astype(np.float32)
C *= (1 - .16 * panels - .035 * rip + .03 * fbm(np.stack([X * 30, Y * 14, X * 0], 2), 3, 2))[..., None]
fr = Y < .345; C[fr] = hexc('#f3ece0'); m = fr & (Y > .20); C[m] = hexc('#14202c'); C[m & (np.abs(a - .5) < .06)] = hexc('#ea5a2d'); C[fr] *= (1 + .03 * noise(np.stack([X[fr] * 500, Y[fr] * 500, X[fr] * 0], 1), 4))[..., None]
Image.fromarray((np.clip(C, 0, 1)[::-1] * 255).astype(np.uint8)).save(OUT + 'kite_color.jpg', quality=88)

# ---------- twin-tip 138 x 41 cm with rocker, pads, straps, fins, handle.   X = length, Y = width, Z = up
Lb, Wb, Tb = 1.38, .41, .011
def outline(u): return Wb / 2 * (1 - .16 * u * u - .84 * np.maximum(0, np.abs(u) - .80) ** 2.4 / .2 ** 2.4 * .86)
def rocker(x): return .045 * (2 * x / Lb) ** 2
vs, uv, fs = [], [], []; NX, NY = 72, 12
for side in (1, 0):
    for i in range(NX + 1):
        u = np.sin((i / NX - .5) * np.pi); x = u * Lb / 2; w = outline(u)
        for k in range(NY + 1):
            q = k / NY * 2 - 1; e = 1 - .75 * max(0, abs(q) - .82) / .18; conc = -.005 * (1 - q * q) * (1 - u * u); zz = rocker(x) + (Tb / 2 * e if side else -Tb / 2 * e + -conc * 1.0) * (1 - .4 * u * u); vs.append((x, q * w, zz)); uv.append((.01 + .98 * (u + 1) / 2, (.505 if side else .005) + .235 * (q * w / (Wb / 2) + 1) / 2))
B = (NX + 1) * (NY + 1)
for side in (0, 1):
    for i in range(NX):
        for k in range(NY): a = side * B + i * (NY + 1) + k; q = [a, a + NY + 1, a + NY + 2, a + 1]; fs.append(q if side == 0 else q[::-1])
for i in range(NX):
    for k in (0, NY): a = i * (NY + 1) + k; q = [a, a + NY + 1, B + a + NY + 1, B + a]; fs.append(q if k else q[::-1])
deck = make('deck', vs, fs, uv)
extra = []
def box(name, c, sz, uvc, bev=.006, rot=0.):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for q in bm.verts: q.co = Vector((q.co.x * sz[0], q.co.y * sz[1], q.co.z * sz[2]))
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bev, min(sz) * .45), segments=3, affect='EDGES'); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); scene.collection.objects.link(o); o.location = c; o.rotation_euler[2] = rot
    l = me.uv_layers.new(name='UVMap'); [setattr(q, 'uv', uvc) for q in l.data]; [setattr(p, 'use_smooth', True) for p in me.polygons]; extra.append(o); return o
FEET = .265
for sx in (-1, 1):
    r_ = sx * -.16; z0 = rocker(FEET) + Tb / 2; box('pad', (sx * FEET, 0, z0 + .009), (.125, .285, .020), (.1, .90), .008, r_)
    vs, uv2, fs2 = [], [], []; n = 18                      # foot strap: a wide arch over the forefoot
    for i in range(n + 1):
        a = i / n * np.pi; yy_, zz_ = np.cos(a) * .066, np.sin(a) ** .8 * .074
        for w_, o_ in ((-.036, 0), (.036, 0), (.036, .009), (-.036, .009)): vs.append((w_, yy_ * (1 + o_ * 9), zz_ + o_ * np.sin(a))); uv2.append((.3, .90))
    for i in range(n):
        for k in range(4): a = i * 4 + k; b = i * 4 + (k + 1) % 4; fs2.append([a, b, b + 4, a + 4])
    st = make('strap', vs, fs2, uv2); st.location = (sx * FEET, -.030, z0 + .012); st.rotation_euler[2] = r_; bm = bmesh.new(); bm.from_mesh(st.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(st.data); bm.free(); extra.append(st)
    for sy in (-1, 1):
        x = sx * .60; y = sy * (outline(x / (Lb / 2)) - .050); o = box('fin', (x, y, rocker(x) - .030), (.070, .005, .042), (.5, .90), .002)
h = []; box('handle', (0, 0, .040), (.115, .022, .010), (.3, .90), .004); [box('post', (q, 0, .022), (.014, .020, .036), (.3, .90), .003) for q in (-.05, .05)]
bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in extra + [deck]]; bpy.context.view_layer.objects.active = deck; bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); bpy.ops.object.join(); deck.name = 'board'
S2 = 1024; C = np.zeros((S2, S2, 3), np.float32); yy, xx = np.mgrid[0:S2, 0:S2]; X = (xx + .5) / S2; Y = (yy + .5) / S2; paint(np.ones((S2, S2)), '#f3ece0')
top = (Y > .5) & (Y < .75); bot = Y < .25; xm = (X - .5) * Lb; ym = np.where(top, (Y - .505) / .235 - .5, (Y - .005) / .235 - .5) * Wb
paint(top * 1., '#14202c'); paint(top * smooth(.40, .403, np.abs(xm) + ym * .5), '#ea5a2d'); paint(top * band(np.abs(xm) + ym * .5, .385, .012), '#f3ece0')
paint(bot * 1., '#f6b73c'); paint(bot * smooth(.30, .303, np.abs(xm + ym * .6)), '#ea5a2d'); paint(bot * band(np.abs(xm + ym * .6), .29, .016), '#14202c')
im = Image.new('L', (S2, S2), 0); d = ImageDraw.Draw(im); f = ImageFont.truetype(FONT, 78); bb = d.textbbox((0, 0), 'LEVANTE', font=f); d.text((S2 / 2 - bb[2] / 2, S2 - .125 * S2 - 48), 'LEVANTE', fill=255, font=f); T = np.asarray(im, np.float32)[::-1] / 255; paint(T[:, ::-1], '#14202c')
paint((Y > .8) * (X < .2) * 1., '#23282e'); paint((Y > .8) * (X > .2) * (X < .4) * 1., '#0f1215'); paint((Y > .8) * (X > .4) * 1., '#15191d')
Image.fromarray((np.clip(C, 0, 1)[::-1] * 255).astype(np.uint8)).save(OUT + 'board_color.jpg', quality=90)

# ---------- control bar, 50 cm: ends coral (left) / navy (right), as real bars colour-code the left hand
pts = [(x, 0, .012 * (abs(x) / .25) ** 3) for x in np.linspace(-.25, .25, 25)]; bar = tube('bar', pts, [.0135 + .004 * max(0, abs(p[0]) - .21) / .04 for p in pts], 12, 0, 1)
col = bar.data.color_attributes.new('Color', 'BYTE_COLOR', 'POINT')
for i, q in enumerate(bar.data.vertices): c = hexc('#c23a1c') if q.co.x < -.05 else hexc('#1c2126') if abs(q.co.x) < .03 else hexc('#23323f'); col.data[i].color = (*c, 1)
import json; json.dump(anchors, open(OUT + 'kite_anchors.json', 'w'))
for o in (can, frame, deck, bar): o.data.materials.clear()
bpy.ops.object.select_all(action='SELECT'); bpy.ops.export_scene.gltf(filepath=OUT + 'gear.glb', export_format='GLB', export_materials='NONE', export_animations=False, use_selection=True, export_yup=True, export_vertex_color='ACTIVE' if False else 'MATERIAL')
A = sum(p.area for p in can.data.polygons); print('canopy area m2', round(A, 2), 'span tip to tip', round(2 * spine(1.)[0][0], 2), 'verts', [len(o.data.vertices) for o in (can, frame, deck, bar)])
if PREV:
    from math import radians
    scene.render.engine = 'CYCLES'; scene.cycles.samples = 8; scene.cycles.use_denoising = True; scene.render.resolution_x, scene.render.resolution_y = 640, 440; scene.world = bpy.data.worlds.new('w'); w = scene.world; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.5, .68, .95, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .8
    L = bpy.data.lights.new('s', 'SUN'); L.energy = 3.5; lo = bpy.data.objects.new('s', L); lo.rotation_euler = (radians(50), 0, radians(30)); scene.collection.objects.link(lo); cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scene.collection.objects.link(cam); scene.camera = cam
    for o, t in ((can, 'kite_color'), (frame, 'kite_color'), (deck, 'board_color')):
        m = bpy.data.materials.new(o.name); m.use_nodes = True; nt = m.node_tree; i = nt.nodes.new('ShaderNodeTexImage'); i.image = bpy.data.images.load(os.path.abspath(OUT + t + '.jpg')); nt.links.new(i.outputs[0], next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Base Color']); o.data.materials.append(m)
    for n, pos, tgt, show in (('kite1', (3, 7, 4), (0, -.5, -1), (can, frame)), ('kite2', (2.5, 5, -7), (0, -.6, -1), (can, frame)), ('board1', (.7, -1.1, .9), (0, 0, 0), (deck,)), ('board2', (.5, -1.0, -.9), (0, 0, 0), (deck,))):
        for o in (can, frame, deck, bar): o.hide_render = o not in show
        cam.location = pos; cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = 35; scene.render.filepath = PREV + n + '.png'; bpy.ops.render.render(write_still=True)
