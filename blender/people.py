"""Builds the people on the beach: four CC0 MakeHuman bodies with clothes, hair, caps and eyes, on the same skeleton as the rider.
   python people.py <makehuman data dir> <out dir> [preview dir]
   Colour is stored per vertex: rgb = paint and shading, a = which part it is (part / 8), so the game can recolour every person."""
import sys, json, os, numpy as np, bpy, bmesh
from mathutils import Vector
from mathutils.bvhtree import BVHTree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import mh; from tex import *; from cut import *
D, OUT = sys.argv[1] + '/', sys.argv[2] + '/'; PREV = sys.argv[3] + '/' if len(sys.argv) > 3 else None
SKIN_, TOP, BOTTOM, HAIR, CAP, GLASS, RAW = 0, 1, 2, 3, 4, 5, 6
v0, vt, faces, groups = mh.load_obj(D + 'base.obj'); RIG = json.load(open(D + 'rig.game_engine.json')); WJ = json.load(open(D + 'weights.game_engine.json'))['weights']
bones = [b for b in RIG if b != 'Root']; bi = {b: i for i, b in enumerate(bones)}; WM = np.zeros((len(v0), len(bones)), np.float32)
for i, b in enumerate(bones):
    for vi, w in WJ.get(b, []): WM[vi, i] = w
WM /= WM.sum(1, keepdims=True) + 1e-9
def wsum(*names): return sum(WM[:, i] for b, i in bi.items() if any(b.startswith(n) for n in names))
fingers = ('hand', 'index', 'middle', 'ring', 'pinky', 'thumb'); bf = [faces[i][0] for i in groups['body']]; used = sorted({i for f in bf for i in f}); remap = {o: n for n, o in enumerate(used)}
bpy.ops.wm.read_factory_settings(use_empty=True); scene = bpy.context.scene

def sel(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def apply(o, kind, **k):
    sel(o); m = o.modifiers.new('m', kind)
    for a, b in k.items(): setattr(m, a, b)
    bpy.ops.object.modifier_apply(modifier='m')
def make(name, vs, fs):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(map(float, p)) for p in vs], [], fs); me.update(); ob = bpy.data.objects.new(name, me); scene.collection.objects.link(ob); [setattr(p, 'use_smooth', True) for p in me.polygons]; return ob
def person(name, targets, top, bottom, hair, cap, glasses, sleeve=.45, hem_=.02, leg=.55, hair_len=0., belly=0.):
    v = v0.copy(); [mh.target(v, D + t + '.target.gz', w) for t, w in targets if os.path.getsize(D + t + '.target.gz') > 200]
    V = mh.to_blender(v); J = mh.joints(RIG, V, faces, groups); n = np.zeros_like(V)
    for f in bf: q = V[f]; c = np.cross(q[2] - q[0], q[3 % len(f)] - q[1]); n[f] += c
    N = n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12); SK = Skin(V, bf, N); parts = []; x, y, z = np.abs(V[:, 0]), V[:, 1], V[:, 2]
    hz = J['head'][0][2]; ptop = z[used].max(); hh = ptop - hz; wh = wsum('head'); warm, wfore, wth, wcalf = wsum('upperarm'), wsum('lowerarm', *fingers), wsum('thigh'), wsum('calf', 'foot', 'ball')
    def tow(b, P=V): h, t = np.array(J[b][0]), np.array(J[b][1]); a = t - h; return ((P - h) @ a) / (a @ a), np.linalg.norm(a)
    def shell(nm, field, off, thick, sm, part, it=1):
        fs = [f for f in bf if max(field[f]) > -.03]; ids = sorted({i for f in fs for i in f}); m = {o: k for k, o in enumerate(ids)}; ob = make(nm, V[ids] + N[ids] * off, [[m[i] for i in f] for f in fs]); bm = bmesh.new(); bm.from_mesh(ob.data); lay = bm.verts.layers.float.new('f')
        for q, i in zip(bm.verts, ids): q[lay] = field[i]
        bmesh.ops.triangulate(bm, faces=bm.faces[:]); clip(bm, lay); bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.003); hem(bm, 12); bm.to_mesh(ob.data); bm.free(); [setattr(q, 'use_smooth', True) for q in ob.data.polygons]
        if sm: apply(ob, 'SMOOTH', factor=.5, iterations=sm)
        bm = bmesh.new(); bm.from_mesh(ob.data)
        for _ in range(3):
            for q in bm.verts: q.co = SK.lift(q.co, off * .7)
            hem(bm, 6)
        bm.to_mesh(ob.data); bm.free(); parts.append([ob, part, thick]); return ob
    hip = J['thigh_l'][0][2]; waist = hip + .10; cover = np.full(len(V), -1.)
    # shorts, then the shirt over them
    f = np.where(z > hip - .03, waist - z, 9); 
    for s in 'lr': t, L = tow('thigh_' + s); f = np.where((wth > .3) & ((V[:, 0] > 0) == (s == 'l')) & (z < hip + .02), np.minimum(f, (leg - t) * L), f)
    f[(wfore > .02) | (warm > .05) | (wcalf > .5)] = -.1; loose = .018 if bottom == 'board' else .006; ob = shell('bottom', f, loose, .004, 10 if bottom == 'board' else 3, BOTTOM); cover = np.maximum(cover, f)
    if bottom == 'board':                                                                   # board shorts hang away from the leg
        for q in ob.data.vertices:
            d = max(0., hip - .02 - q.co.z); s = np.sign(q.co.x) or 1; c = J['thigh_l' if s > 0 else 'thigh_r']; k = min(1, d / .22); a = Vector(c[0]).lerp(Vector(c[1]), min(1, d / .42)); o = q.co - a; o.z = 0; q.co += o * (.16 * k) * (1 + .12 * np.sin(np.arctan2(o.y, o.x) * 5 + q.co.z * 9))
    if top:
        nk = J['neck_01'][0]; r = np.linalg.norm((V - (np.array(nk) + [0, -.012, .012])) * [1, .85, .9], axis=1); f = np.minimum((r - .083) * .9, z - (waist - .01 - hem_ - .06))
        for s in 'lr': t, L = tow('upperarm_' + s); f = np.where((warm > .25) & ((V[:, 0] > 0) == (s == 'l')), np.minimum(f, (sleeve - t) * L), f)
        f[(wfore > .15) | (wh > .2) | (wth > .75)] = -.1; tight = top == 'rash'; ob = shell('top', f, .005 if tight else .013, .003, 2 if tight else 16, TOP); cover = np.maximum(cover, f - .01)
        T2 = BVHTree.FromPolygons([q.co.copy() for q in parts[0][0].data.vertices], [list(p.vertices) for p in parts[0][0].data.polygons])
        def over():                                                                          # the shirt always lies over the shorts
            for q in ob.data.vertices:
                c_, n_, _, d_ = T2.find_nearest(q.co)
                if c_ and d_ < .05 and q.co.z < waist + .012: o = Vector((c_.x, c_.y + .0, 0)); o.normalize(); h = (q.co - c_).dot(o); q.co += o * max(0, .012 - h)
        if not tight:                                                                        # a loose shirt hangs from chest and shoulders
            for q in ob.data.vertices:
                d = max(0., J['spine_03'][0][2] + .05 - q.co.z); k = min(1, d / .25) if abs(q.co.x) < .24 else 0; w = 1 + (.10 * k) * (1 + .6 * np.sin(np.arctan2(q.co.y + .02, q.co.x) * 7 + q.co.z * 14)); q.co.x *= w; q.co.y = (q.co.y + .02) * (1 + (w - 1) * 1.5) - .02
        over(); over()
    # hair: a cap of the scalp with some volume, and a curtain or tail for long hair
    front = np.clip((-(y - np.array(J['head'][0])[1]) - .02) / .10, -1, 1); line = hz + hh * (.36 + .40 * smooth(-.15, .75, front) - .10 * smooth(.0, -.9, front)); sk = V[used][(wh[used] > .8) & (z[used] > ptop - .10)]; hc = np.array([0, (sk[:, 1].min() + sk[:, 1].max()) / 2, ptop - .105]); RS = np.array([np.abs(sk[:, 0]).max(), (sk[:, 1].max() - sk[:, 1].min()) / 2]); hf = np.where(wh > .6, z - line, -.1)
    if hair:
        ob = shell('hair', hf, .004, .003, 3, HAIR)
        for q in ob.data.vertices:
            p = np.array(q.co)[None]; o = Vector(q.co) - Vector(hc); o.normalize(); a = np.arctan2(o.x, -o.y); up = max(0, o.z); fr = np.clip((-(q.co.y - J['head'][0][1]) - .02) / .10, -1, 1); d = q.co.z - (hz + hh * float(.36 + .40 * smooth(-.15, .75, np.array(fr)) - .10 * smooth(.0, -.9, np.array(fr)))); k = float(smooth(0, .045, np.array(d))) * (.25 if cap else 1); q.co += o * float(k * (.010 + .008 * (hair_len > 0) + .008 * up + .0045 * np.sin(a * 17 + p[0, 2] * 70) + .006 * fbm(p * 34, 2, 7)[0]))
        if hair_len > 0:
            nx, nz_ = 41, 15; vs, fs = [], []; bot = hz + .02 - hair_len
            for i in range(nx):
                a = (i / (nx - 1) - .5) * 2 * 1.95; hx, hy = np.sin(a), np.cos(a)
                for k in range(nz_):
                    u = k / (nz_ - 1); zz = ptop - .055 - (ptop - .055 - bot + .012 * np.sin(i * 1.7)) * u; rr = (.088 + .012 * np.sin(np.pi * min(1, u * 1.4))) * (1 + .05 * np.sin(i * 2.1 + u * 3)) * (1 - .16 * u); p = Vector((hc[0] + hx * rr * .90, hc[1] + hy * rr * 1.08 + .004 + .02 * u, zz)); vs.append(SK.lift(p, .010 + .003 * np.sin(i * 1.3)))
            for i in range(nx - 1):
                for k in range(nz_ - 1): fs.append([i * nz_ + k, i * nz_ + k + 1, (i + 1) * nz_ + k + 1, (i + 1) * nz_ + k])
            parts.append([make('curtain', vs, fs), HAIR, .010])
    if cap:                                                                                  # a baseball cap: dome and brim
        R = np.array([RS[0] + .014, RS[1] + .015, .100]); vs, fs = [], []; m, k_ = 40, 10
        for k in range(k_ + 1):
            e = k / k_ * np.pi / 2
            for i in range(m): a = i / m * 2 * np.pi; vs.append((hc[0] + np.sin(a) * np.cos(e) * R[0], hc[1] - np.cos(a) * np.cos(e) * R[1], hc[2] + .022 + np.sin(e) * R[2]))
        for k in range(k_):
            for i in range(m): fs.append([k * m + i, k * m + (i + 1) % m, (k + 1) * m + (i + 1) % m, (k + 1) * m + i])
        parts.append([make('cap', vs, fs), CAP, .004]); vs, fs = [], []
        for i in range(25):
            a = (i / 24 - .5) * 2 * 1.12
            for k in range(6): u = k / 5; vs.append((np.sin(a) * R[0] * (1 + .05 * u), hc[1] - np.cos(a) * R[1] - u * .072 * np.cos(a * .72) ** .6, hc[2] + .024 - .020 * u * u - .016 * (np.sin(a) ** 2) * u))
        for i in range(24):
            for k in range(5): fs.append([i * 6 + k, i * 6 + k + 1, (i + 1) * 6 + k + 1, (i + 1) * 6 + k])
        parts.append([make('brim', vs, fs), CAP, .004])
    eyes = [np.array(sorted({i for f in groups['helper-%s-eye' % s] for i in faces[f][0]})) for s in 'lr']
    for s, ids in zip('lr', eyes): m = {o: k for k, o in enumerate(ids)}; parts.append([make('eye' + s, V[ids], [[m[i] for i in faces[f][0]] for f in groups['helper-%s-eye' % s]]), RAW, 0])
    if glasses:
        E = V[eyes[0]]; ez, ey = E[:, 2].mean(), E[:, 1].min(); vs, fs = [], []; nx, nz_ = 33, 7
        for i in range(nx):
            a = (i / (nx - 1) - .5) * 2; h = .020 * (1 - .30 * abs(a) ** 3) * (1 - .66 * np.exp(-(a / .10) ** 2))
            for k in range(nz_): b = k / (nz_ - 1) * 2 - 1; vs.append((a * .072, ey - .021 + .058 * abs(a) ** 2.6 + .004 * b * b, ez + b * h))
        for i in range(nx - 1):
            for k in range(nz_ - 1): fs.append([i * nz_ + k, (i + 1) * nz_ + k, (i + 1) * nz_ + k + 1, i * nz_ + k + 1])
        parts.append([make('glasses', vs, fs), GLASS, .002])
    # the body itself: leave out what the clothes hide, keep the face detailed and thin out the rest
    hide = cover > .035; body = make('body', V[used], [[remap[i] for i in f] for f in bf if not all(hide[f])]); g = body.vertex_groups.new(name='thin'); 
    for i in used: g.add([remap[i]], float(np.clip(1 - 1.4 * wh[i], 0, 1) * (1 - .45 * wfore[i])), 'REPLACE')
    apply(body, 'DECIMATE', ratio=.50, vertex_group='thin', vertex_group_factor=1.); parts.insert(0, [body, SKIN_, 0])
    for ob, k, th in parts:
        if th: apply(ob, 'SOLIDIFY', thickness=th, offset=1, use_rim=True)
        if k in (TOP, BOTTOM) and len(ob.data.vertices) > 1500: apply(ob, 'DECIMATE', ratio=1500 / len(ob.data.vertices))
        if k == HAIR and len(ob.data.vertices) > 1700: apply(ob, 'DECIMATE', ratio=1700 / len(ob.data.vertices))
    # weights: every garment follows the skin under it; hair and hats follow the head
    for ob, k, th in parts:
        P = np.array([q.co for q in ob.data.vertices]); M = np.zeros((len(P), len(bones)), np.float32)
        if k in (HAIR, CAP, GLASS, RAW): M[:, bi['head']] = 1
        else:
            for j, p in enumerate(P):
                co, _, t, d = SK.t.find_nearest(Vector(p)); ab = SK.F[t]; w = np.array([1 / ((co - Vector(V[i])).length + 1e-4) for i in ab]); M[j] = (WM[list(ab)] * (w / w.sum())[:, None]).sum(0)
            if k in (TOP, BOTTOM):
                for b, i in bi.items():
                    if b.startswith(('lowerarm',) + fingers): M[:, bi['upperarm_' + b[-1]]] += M[:, i]; M[:, i] = 0
                    if b.startswith(('calf', 'foot', 'ball')): M[:, bi['thigh_' + b[-1]]] += M[:, i]; M[:, i] = 0
        M /= M.sum(1, keepdims=True); ob.vertex_groups.clear()
        for i, b in enumerate(bones):
            gg = ob.vertex_groups.new(name=b)
            for q in np.nonzero(M[:, i] > .01)[0]: gg.add([int(q)], float(M[q, i]), 'REPLACE')
    # paint, with soft shading where parts touch
    vs, fs = [], []
    for ob, k, th in parts: b0 = len(vs); vs += [q.co.copy() for q in ob.data.vertices]; fs += [[b0 + i for i in p.vertices] for p in ob.data.polygons]
    tree = BVHTree.FromPolygons(vs, fs); rng = np.random.default_rng(3); rays = rng.normal(size=(26, 3)); rays /= np.linalg.norm(rays, axis=1, keepdims=True)
    E0 = [V[e] for e in eyes]; mouth = V[used][(wh[used] > .8)]; fy = lambda zz: mouth[np.abs(mouth[:, 2] - zz) < .012][:, 1].min(); ez = E0[0][:, 2].mean(); face_y = V[used][:, 1][wh[used] > .8].min(); chin = hz + .0
    lipz = ez - .070
    for ob, k, th in parts:
        me = ob.data; P = np.array([q.co for q in me.vertices]); Nn = np.array([q.normal for q in me.vertices]); C = np.ones((len(P), 4), np.float32); C[:, 3] = k / 8
        sh = np.zeros(len(P))
        for j, (p, nn) in enumerate(zip(P, Nn)):
            r = rays * np.sign(rays @ nn)[:, None]; o = Vector(p + nn * .004); w = r @ nn; h = np.array([tree.ray_cast(o, Vector(q), .16)[0] is None for q in r]); sh[j] = (w * h).sum() / w.sum()
        sh = .35 + .65 * np.clip(sh, 0, 1); a = 1 + .06 * fbm(P * 20, 3, 4)
        if k == SKIN_:
            ax = np.abs(P[:, 0]); red = np.exp(-((P[:, 2] - (ez - .032)) / .022) ** 2 - ((ax - .036) / .022) ** 2) * (P[:, 1] < face_y + .07); C[:, 1] -= .13 * red; C[:, 2] -= .14 * red
            lip = np.exp(-((P[:, 2] - lipz) / .0075) ** 2 - (ax / .022) ** 4) * (P[:, 1] < face_y + .05); C[:, :3] *= 1 - lip[:, None] * np.array([.16, .42, .38])
            brow = np.exp(-((P[:, 2] - (ez + .020 - 2.2 * (ax - .036) ** 2)) / .0055) ** 2) * smooth(.012, .018, ax) * smooth(.056, .048, ax) * (P[:, 1] < face_y + .07); C[:, :3] *= 1 - .86 * brow[:, None]
            scalp = np.clip((P[:, 2] - np.interp(P[:, 1], [-9, 9], [9, 9])) * 50, 0, 1); C[:, :3] *= 1 - .5 * scalp[:, None]
        if k == RAW:
            c = P.mean(0); f = P[:, 1].min(); d = np.hypot(P[:, 0] - c[0], P[:, 2] - c[2]); fr = P[:, 1] < c[1]; C[:, :3] = [.82, .80, .77]; C[(d < .0068) & fr, :3] = [.16, .10, .06]; C[(d < .0034) & fr, :3] = [.01, .01, .01]
        if k == HAIR: a = 1 + .30 * np.sin(np.arctan2(P[:, 0], P[:, 1] - hc[1]) * 34 + 9 * fbm(P * 9, 2, 2)) + .15 * noise(P * 90, 3)
        C[:, :3] *= (sh * a)[:, None]; me.attributes.new('Col', 'FLOAT_COLOR', 'POINT'); me.attributes['Col'].data.foreach_set('color', np.clip(C, 0, 1).ravel()); me.color_attributes.active_color = me.color_attributes['Col']; me.color_attributes.render_color_index = 0
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o, _, _ in parts]; bpy.context.view_layer.objects.active = body; bpy.ops.object.join(); body.name = name; body.data.name = name
    arm = bpy.data.armatures.new('rig_' + name); rig = bpy.data.objects.new('rig_' + name, arm); scene.collection.objects.link(rig); sel(rig); bpy.ops.object.mode_set(mode='EDIT')
    for b, (h, t, p, r) in J.items():
        if b != 'Root': e = arm.edit_bones.new(b); e.head, e.tail = Vector(h), Vector(t); e.roll = r
    for b, (h, t, p, r) in J.items():
        if b != 'Root' and p in arm.edit_bones: arm.edit_bones[b].parent = arm.edit_bones[p]
    bpy.ops.object.mode_set(mode='OBJECT'); body.parent = rig; body.modifiers.new('rig', 'ARMATURE').object = rig; body.data.materials.clear(); print('PERSON', name, 'verts', len(body.data.vertices), 'height', round(float(ptop - z[used].min()), 2), flush=True)
    sel(rig); body.select_set(True); bpy.ops.export_scene.gltf(filepath=OUT + name + '.glb', export_format='GLB', export_materials='NONE', export_animations=False, export_skins=True, export_yup=True, export_tangents=False, export_texcoords=False, use_selection=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False)
    return rig, body

U = 'universal-'; P = {
    'ana': dict(targets=[('caucasian-female-young', 1)], top='rash', bottom='tight', hair=1, cap=0, glasses=0, sleeve=.35, leg=.28, hair_len=.13, hem_=.0),
    'mara': dict(targets=[('african-female-young', .6), ('caucasian-female-young', .4)], top='tee', bottom='board', hair=1, cap=1, glasses=1, sleeve=.42, leg=.42, hair_len=.06),
    'leo': dict(targets=[('caucasian-male-young', .5), ('african-male-young', .5), (U + 'male-young-maxmuscle-averageweight', .45)], top=None, bottom='board', hair=1, cap=0, glasses=1, leg=.72),
    'tom': dict(targets=[('caucasian-male-old', .55), ('caucasian-male-young', .45), (U + 'male-old-averagemuscle-maxweight', .35)], top='tee', bottom='board', hair=1, cap=1, glasses=0, sleeve=.5, leg=.78) }
who = os.environ.get('WHO'); names = who.split(',') if who else list(P)
for n in names:
    rig, body = person(n, **P[n])
    if PREV:
        pal = {0: (.62, .40, .28), 1: (.80, .20, .12), 2: (.10, .25, .45), 3: (.10, .06, .04), 4: (.9, .88, .82), 5: (.02, .02, .02), 6: (1, 1, 1)}; me = body.data; C = np.zeros(len(me.vertices) * 4, np.float32); me.color_attributes['Col'].data.foreach_get('color', C); C = C.reshape(-1, 4); C2 = C.copy()
        for k, c in pal.items(): m = np.round(C[:, 3] * 8) == k; C2[m, :3] *= c
        C2[:, 3] = 1; me.color_attributes['Col'].data.foreach_set('color', C2.ravel()); mt = bpy.data.materials.new('p'); mt.use_nodes = True; a = mt.node_tree.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; bs = next(q for q in mt.node_tree.nodes if q.type == 'BSDF_PRINCIPLED'); mt.node_tree.links.new(a.outputs[0], bs.inputs['Base Color']); bs.inputs['Roughness'].default_value = .6; me.materials.append(mt)
        scene.render.engine = 'CYCLES'; scene.cycles.samples = 8; scene.cycles.use_denoising = True; scene.render.resolution_x, scene.render.resolution_y = 380, 640
        if not scene.world: scene.world = bpy.data.worlds.new('w')
        w = scene.world; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .7, .9, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .7; L = bpy.data.lights.new('s', 'SUN'); L.energy = 4; lo = bpy.data.objects.new('s', L); lo.rotation_euler = (.9, 0, .7); scene.collection.objects.link(lo); cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); scene.collection.objects.link(cam); scene.camera = cam
        for k, (pos, tgt, lens) in enumerate((((1.2, -4.0, .5), (0, 0, .05), 60), ((-.9, 2.8, .8), (0, 0, .3), 60), ((.45, -1.2, .9), (0, -.05, .74), 70))): cam.location = pos; cam.rotation_euler = (Vector(tgt) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens; scene.render.filepath = f'{PREV}{n}{k}.png'; bpy.ops.render.render(write_still=True)
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
