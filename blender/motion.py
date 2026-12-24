"""Puts recorded human movement (CMU motion capture) on the game's skeleton and packs it into assets/motion.js.
   python motion.py <recordings dir> <makehuman data dir> <out file> [report.json]
   Every bone is stored as a rotation away from the rest pose, looking along +Z, so the rider and all beach people can use the same clips."""
import sys, os, json, base64, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bvh import *; import mh
M = {'pelvis': 'Hips', 'spine_01': 'LowerBack', 'spine_02': 'Spine', 'spine_03': 'Spine1', 'neck_01': 'Neck', 'head': 'Head'}
for a, A in (('l', 'Left'), ('r', 'Right')): M.update({f'clavicle_{a}': A + 'Shoulder', f'upperarm_{a}': A + 'Arm', f'lowerarm_{a}': A + 'ForeArm', f'hand_{a}': A + 'Hand', f'thigh_{a}': A + 'UpLeg', f'calf_{a}': A + 'Leg', f'foot_{a}': A + 'Foot', f'ball_{a}': A + 'ToeBase'})
B = ['pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'foot_l', 'foot_r', 'ball_l', 'ball_r']; ix = {b: i for i, b in enumerate(B)}
PAR = {'spine_01': 'pelvis', 'spine_02': 'spine_01', 'spine_03': 'spine_02', 'neck_01': 'spine_03', 'head': 'neck_01'}
for s in 'lr': PAR.update({f'clavicle_{s}': 'spine_03', f'upperarm_{s}': f'clavicle_{s}', f'lowerarm_{s}': f'upperarm_{s}', f'hand_{s}': f'lowerarm_{s}', f'thigh_{s}': 'pelvis', f'calf_{s}': f'thigh_{s}', f'foot_{s}': f'calf_{s}', f'ball_{s}': f'foot_{s}'})
CHILD = {f'{a}_{s}': f'{b}_{s}' for s in 'lr' for a, b in (('clavicle', 'upperarm'), ('upperarm', 'lowerarm'), ('lowerarm', 'hand'), ('thigh', 'calf'), ('calf', 'foot'))}
# name: recording, from, to (seconds), kind.   cycle = one gait cycle found inside the window, loop = a long loop, once = played through
CLIPS = {
 'idle': ('139_02', .3, 7.7, 'loop'), 'wait': ('137_28', 14., 26., 'loop'), 'waitF': ('137_23', 17., 30., 'loop'), 'waitM': ('137_41', 17., 37., 'loop'), 'stand': ('111_28', 5., 15.5, 'loop'),
 'walk': ('35_01', 0, 3., 'cycle'), 'walkF': ('137_38', 5., 12., 'cycle'), 'walkM': ('137_42', 4., 14., 'cycle'), 'stroll': ('91_29', 4., 16., 'cycle'), 'jog': ('35_17', 0, 1.4, 'cycle'), 'run': ('09_06', 0, 1.2, 'cycle'), 'back': ('111_01', 1.3, 7., 'cycle'), 'carry': ('113_26', 2., 9., 'cycle'),
 'turnL': ('69_16', 1., 8.4, 'spin'), 'turnR': ('69_18', 1., 8., 'spin'),
 'startRun': ('104_53', .75, 2.2, 'once'), 'stopRun': ('104_56', .75, 2.7, 'once'), 'skid': ('127_05', .35, 2.4, 'once'), 'stopWalk': ('16_33', .8, 2.3, 'once'),
 'jump': ('16_01', .6, 2.6, 'once'), 'jumpRun': ('75_02', .2, 1.6, 'once'), 'drop': ('82_03', 11.5, 15., 'once'), 'leapOff': ('82_02', 9.6, 14., 'once'), 'hop': ('133_03', 5.6, 7.6, 'once'),
 'flip': ('87_03', .85, 2., 'once'), 'sideflip': ('90_08', 1.35, 2.7, 'once'), 'handspring': ('90_11', 0, 1.2, 'once'), 'cartwheel': ('49_06', 1.1, 3.6, 'once'), 'cartflip': ('88_05', 0, 1.25, 'once'), 'spin360': ('91_60', .8, 2.5, 'once'),
 'fallFront': ('90_16', 2.5, 4.4, 'once'), 'slip': ('90_17', 2.5, 4.2, 'once'), 'upFront': ('140_01', 1.5, 6., 'once'), 'upBack': ('140_08', 2.2, 6.6, 'once'), 'stumble': ('22_12', 0, 1.6, 'once'), 'trip': ('104_13', .9, 3.2, 'once'),
 'climb': ('13_33', 1.9, 6.2, 'cycle'), 'crawl': ('126_10', 1., 10., 'cycle'), 'breast': ('125_01', 9., 26., 'cycle'),
 'talk': ('19_08', .8, 16.6, 'loop'), 'listen': ('18_08', 1., 16.6, 'loop'), 'wave': ('143_25', .3, 5.4, 'once'), 'hello': ('141_16', 0, 2.5, 'once'), 'shake': ('79_06', .4, 4.9, 'once'), 'five': ('141_22', .5, 1.6, 'once'), 'laugh': ('79_70', .5, 6., 'once'), 'happy': ('79_69', .5, 6.6, 'once'), 'cheer': ('80_43', .5, 7.6, 'once'), 'shrug': ('111_25', .1, 2.5, 'once'), 'point': ('13_26', 1., 6., 'once'), 'yawn': ('141_13', 0, 3.1, 'once'), 'stretch': ('114_10', 40., 53., 'once'),
 'sitSand': ('82_05', .5, 12.6, 'loop'), 'sitSand2': ('82_05', 13.5, 18.6, 'loop'), 'sitChair': ('18_12', .3, 10., 'loop'), 'sitDown': ('143_18', .5, 2.4, 'once'), 'sitUp': ('143_18', 2.4, 3.8, 'once'), 'stool': ('13_01', 13.4, 17.6, 'loop'),
 'lie': ('140_08', 0, 1.9, 'loop'), 'sitHug': ('140_08', 2.0, 2.9, 'loop'), 'drink': ('79_40', .9, 7., 'once'), 'sip': ('13_09', .3, 8.6, 'loop'), 'dance': ('113_04', .4, 7.8, 'loop'), 'dance2': ('111_05', .3, 7.6, 'loop'), 'dance3': ('141_12', .5, 4.4, 'loop'), 'salsa': ('60_01', 8.6, 18.4, 'loop'), 'film': ('79_78', 1.6, 9.6, 'loop'), 'phone': ('79_36', .6, 4.3, 'once'), 'pickUp': ('137_27', 4.6, 7.8, 'once'), 'putDown': ('69_68', 1.9, 4.4, 'once'), 'throw': ('79_92', .9, 3.0, 'once'), 'catch': ('124_09', 11., 17., 'once'),
 'board': ('134_02', 0, 2.2, 'loop'), 'boardL': ('134_15', 0, 2.1, 'once'), 'boardR': ('134_03', 0, 2.9, 'once'), 'boardJump': ('134_05', .8, 2.75, 'once') }
# ---- small rotation toolbox, w last
def m2q(R):
    w = np.sqrt(np.maximum(0, 1 + R[..., 0, 0] + R[..., 1, 1] + R[..., 2, 2])) / 2; x = np.sqrt(np.maximum(0, 1 + R[..., 0, 0] - R[..., 1, 1] - R[..., 2, 2])) / 2; y = np.sqrt(np.maximum(0, 1 - R[..., 0, 0] + R[..., 1, 1] - R[..., 2, 2])) / 2; z = np.sqrt(np.maximum(0, 1 - R[..., 0, 0] - R[..., 1, 1] + R[..., 2, 2])) / 2
    k = np.argmax(np.stack([x, y, z, w], -1), -1)[..., None]; a, b, c = R[..., 2, 1], R[..., 0, 2], R[..., 1, 0]; a2, b2, c2 = R[..., 1, 2], R[..., 2, 0], R[..., 0, 1]; e = 1e-12
    Q = np.select([k == 3, k == 0, k == 1, k == 2], [np.stack([(a - a2) / (4 * w + e), (b - b2) / (4 * w + e), (c - c2) / (4 * w + e), w], -1), np.stack([x, (c + c2) / (4 * x + e), (b + b2) / (4 * x + e), (a - a2) / (4 * x + e)], -1), np.stack([(c + c2) / (4 * y + e), y, (a + a2) / (4 * y + e), (b - b2) / (4 * y + e)], -1), np.stack([(b + b2) / (4 * z + e), (a + a2) / (4 * z + e), z, (c - c2) / (4 * z + e)], -1)]); return Q / np.linalg.norm(Q, axis=-1, keepdims=True)
def q2m(q): x, y, z, w = np.moveaxis(q, -1, 0); return np.stack([np.stack(r, -1) for r in ((1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)), (2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)), (2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)))], -2)
def between(a, b):                                                                # shortest rotation from a to b
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)
def yaw(a): return rot('Y', np.asarray(a, float))
def nl(a, b, w): b = np.where((a * b).sum(-1, keepdims=True) < 0, -b, b); q = a * (1 - w) + b * w; return q / np.linalg.norm(q, axis=-1, keepdims=True)
def smooth_q(q, r=1):                                                              # takes out marker jitter
    for i in range(1, len(q)): q[i] = np.where((q[i] * q[i - 1]).sum(-1, keepdims=True) < 0, -q[i], q[i])
    p = np.concatenate([q[:1]] * r + [q] + [q[-1:]] * r); o = sum(p[k:k + len(q)] * w for k, w in enumerate(np.array([1, 2, 1]) / 4 if r == 1 else np.array([1, 4, 6, 4, 1]) / 16)); return o / np.linalg.norm(o, axis=-1, keepdims=True)
# ---- our skeleton at rest, from the same file the models are built with
def skeleton(D):
    v, _, faces, groups = mh.load_obj(D + 'base.obj'); mh.target(v, D + 'caucasian-male-young.target.gz', 1); V = mh.to_blender(v); J = mh.joints(json.load(open(D + 'rig.game_engine.json')), V, faces, groups); return {b: np.array([J[b][0][0], J[b][0][2], -J[b][0][1]]) for b in B}
REC, OUT = sys.argv[1] + '/', sys.argv[3]; H = skeleton(sys.argv[2] + '/'); LEG = np.linalg.norm(H['thigh_l'] - H['calf_l']) + np.linalg.norm(H['calf_l'] - H['foot_l']); ANK = .070
def fk(Q, root):                                                                   # rotations away from rest -> joint positions
    R = q2m(Q); P = np.zeros((len(Q), len(B), 3)); P[:, 0] = root
    for b in B[1:]: P[:, ix[b]] = P[:, ix[PAR[b]]] + (R[:, ix[PAR[b]]] @ (H[b] - H[PAR[b]]))
    return P
def load(rec, t0, t1):
    s = Bvh(REC + rec + '.bvh'); a, b = 1 + int(t0 * 30), min(s.n, 2 + int(t1 * 30)); R0 = s.R[0]; Q = np.zeros((b - a, len(B), 4)); leg = np.linalg.norm(s.P[0, s.i['LeftUpLeg']] - s.P[0, s.i['LeftLeg']]) + np.linalg.norm(s.P[0, s.i['LeftLeg']] - s.P[0, s.i['LeftFoot']])
    for bn in B:
        j = s.i[M[bn]]; D = s.R[a:b, j] @ R0[j].T
        c = CHILD.get(bn) or (bn.replace('hand', 'lowerarm') if bn.startswith('hand') else None)       # our arms hang at rest, the recording starts in a T-pose: turn ours up to match first
        if c and not bn.startswith('clavicle'):
            u, w = (bn, c) if CHILD.get(bn) else (c, bn); D = D @ between(H[w] - H[u], s.P[0, s.i[M[w]]] - s.P[0, s.i[M[u]]])
        Q[:, ix[bn]] = m2q(D)
    root = s.P[a:b, s.i['Hips']].copy(); k = LEG / leg; feet = np.minimum(s.P[1:, s.i['LeftToeBase'], 1], s.P[1:, s.i['RightToeBase'], 1]); hipoff = 0
    ft = {q: s.P[a:b, s.i[n]] for q, n in (('l', 'LeftFoot'), ('r', 'RightFoot'))}; tt = {q: s.P[a:b, s.i[n]] for q, n in (('l', 'LeftToeBase'), ('r', 'RightToeBase'))}
    root *= k; Q = smooth_q(Q); return Q, root, {q: ft[q] * k for q in ft}, {q: tt[q] * k for q in tt}, s.facing()[a:b]
def contacts(Q, root):
    P = fk(Q, root); C = {}
    for s in 'lr':
        f = P[:, ix['ball_' + s]]; v = np.linalg.norm(np.gradient(f, axis=0), axis=1) * 30; h = f[:, 1] - np.percentile(f[:, 1], 4); c = (v < .55) & (h < .07); c = np.convolve(c, [1, 1, 1], 'same') >= 2; C[s] = c
    return C, P
def pose_gap(P, i, j): a, b = P[i] - P[i, :1] * [1, 0, 1], P[j] - P[j, :1] * [1, 0, 1]; return np.linalg.norm(a - b, axis=-1).mean()
def turn_all(Q, root, a, about):                                                   # turn the whole move about the vertical
    Y = yaw(-a); return m2q(Y @ q2m(Q)), (root - about) @ Y.T
def make(name, rec, t0, t1, kind):
    Q, root, _, _, face = load(rec, t0, t1); n = len(Q); info = {}
    P = fk(Q, root); low = np.minimum(P[:, ix['ball_l'], 1], P[:, ix['ball_r'], 1]); low = low[-n // 4:] if name.startswith('up') else low; floor = np.percentile(low, 40 if name.startswith('up') else 6) - (H['ball_l'][1] - H['foot_l'][1] + ANK); root[:, 1] -= floor
    if kind == 'cycle':
        go = root[-1] - root[0]; still = np.linalg.norm(go[[0, 2]]) / (n / 30) < .35; swim = name in ('crawl', 'breast', 'climb'); a = np.unwrap(face); a = a.mean() if still or name == 'back' or swim else np.arctan2(go[0], go[2])
        if not still and not swim:                                                 # long walks go up and down the room: take a straight stretch
            v = np.gradient(root[:, [0, 2]], axis=0) * 30; sp = np.linalg.norm(v, axis=1); L = min(n, 66); best = None
            for i in range(0, max(1, n - L + 1), 3):
                w = slice(i, i + L); d = root[min(n - 1, i + L - 1)] - root[i]; st = np.linalg.norm(d[[0, 2]]) / (np.sum(sp[w]) / 30 + 1e-6); q = st + .15 * np.linalg.norm(d[[0, 2]]) / L * 30 - .6 * np.std(np.unwrap(face[w]))
                if best is None or q > best[0]: best = (q, i, d)
            i, d = best[1], best[2]; Q, root, face = Q[i:i + L], root[i:i + L], face[i:i + L]; n = len(Q); a = np.arctan2(d[0], d[2]); a = np.unwrap(face).mean() if name == 'back' else a
        Q, root = turn_all(Q, root, a, root[0] * [1, 0, 1]); P = fk(Q, root); lo, hi = (30, 110) if swim else (18, 48) if name in ('walk', 'walkF', 'walkM', 'stroll', 'back', 'carry') else (12, 26); best = None
        for T in range(lo, min(hi, n - 2)):
            for i in range(0, n - T - 1):
                g = pose_gap(P, i, i + T) + .5 * np.linalg.norm((P[i + 1] - P[i]) - (P[i + T + 1] - P[i + T]), axis=-1).mean() + (0 if not swim else .0)
                if best is None or g < best[0] - .0005 * (T < 0): best = (g, i, T)
        g, i, T = best; info['gap'] = g; seg = slice(i, i + T); E = Q[i + T]; w = np.linspace(0, 1, T, endpoint=False)[:, None, None]; Q2 = Q[seg].copy()
        for f in range(T): d = m2q(q2m(Q[i]) @ np.swapaxes(q2m(E), -1, -2)); Q2[f] = m2q(q2m(nl(np.array([[0, 0, 0, 1.]] * len(B)), d, w[f, 0])) @ q2m(Q[seg][f]))
        r = root[seg] - root[i] * [1, 0, 1]; d = root[i + T] - root[i]; v = d * 30 / T; tt = np.arange(T)[:, None] / T; r = r - tt * d * [1, 1, 1]; Q, root = Q2, r; info['speed'] = float(np.linalg.norm(v[[0, 2]])) * (-1 if name == 'back' else 1); root[:, [0, 2]] -= root[:, [0, 2]].mean(0)
        P = fk(Q, root); z = P[:, ix['ball_l'], 2] - P[:, ix['pelvis'], 2]; k0 = int(np.argmax(z * np.sign(info['speed'] or 1))) if not swim else 0; Q, root = np.roll(Q, -k0, 0), np.roll(root, -k0, 0)      # every gait starts with the left foot in front
        vw = np.zeros((T, 3)); vw[:, 2] = info['speed']; C = {}
        for s in 'lr': P = fk(Q, root); f = P[:, ix['ball_' + s]]; q = (np.roll(f, -1, 0) - np.roll(f, 1, 0)) * 15 + vw; C[s] = (np.linalg.norm(q, axis=1) < (.75 if abs(info['speed']) < 2.2 else 1.6)) & (f[:, 1] - f[:, 1].min() < .06)
    else:
        a0 = np.unwrap(face); a = np.median(a0) if kind == 'loop' else a0[0]
        if kind == 'spin':                                                         # stepping round on the spot: take the turning out and remember how fast it was
            k = np.polyfit(np.arange(n), a0, 1); info['turn'] = float(k[0] * 30); Y = yaw(-(np.polyval(k, np.arange(n)))); Q = m2q(Y[:, None] @ q2m(Q)); c = root.mean(0) * [1, 0, 1]; root = (Y @ (root - c)[..., None])[..., 0]; kind = 'loop'
        else: Q, root = turn_all(Q, root, a, (root.mean(0) if kind == 'loop' else root[0]) * [1, 0, 1])
        if kind == 'loop':
            if name.startswith(('dance', 'salsa', 'board')): k = np.arange(n)[:, None]; root = root - np.concatenate([np.polyval(np.polyfit(k[:, 0], root[:, c], 1 if name == 'board' else 3), k) * (c != 1) for c in range(3)], 1)   # stay on the spot
            P = fk(Q, root); X = min(14, n // 5); best = None; q = max(1, n // (6 if n < 90 else 3))
            for i in range(X, X + q, 1 if n < 120 else 2):
                for j in range(n - q, n - 1, 1 if n < 120 else 2): g = pose_gap(P, i, j) + 1.2 * np.linalg.norm(root[i] - root[j]);  best = (g, i, j) if best is None or g < best[0] else best
            g, i, j = best; info['gap'] = g; w = (.5 - .5 * np.cos(np.linspace(0, np.pi, X)))[:, None]; Q2, r2 = Q[i:j].copy(), root[i:j].copy(); Q2[-X:] = nl(Q2[-X:], Q[i - X:i], w[..., None]); r2[-X:] = r2[-X:] * (1 - w) + root[i - X:i] * w; Q, root = Q2, r2
        C, _ = contacts(Q, root)
    if kind == 'once' and not name.startswith('up'):                               # when is the body in the air?
        P = fk(Q, root); h = np.minimum(P[:, ix['ball_l'], 1], P[:, ix['ball_r'], 1]) > .055 + (H['ball_l'][1] - H['foot_l'][1] + ANK); best = (0, 0); k = 0
        while k < len(h):
            e = k
            while e < len(h) and h[e]: e += 1
            if e - k > best[1] - best[0]: best = (k, e)
            k = max(e, k + 1)
        if best[1] - best[0] > 4: info['air'] = [round(best[0] / 30, 3), round(best[1] / 30, 3)]
    if name in ('flip', 'spin360'):                               # take the big rotation out: the game turns the body, the clip shapes it
        R = q2m(Q[:, 0]); a = np.unwrap(np.arctan2(R[:, 2, 1], R[:, 1, 1]) if name != 'spin360' else np.arctan2(R[:, 0, 2], R[:, 2, 2])); k0, k1 = [int(x * 30) for x in info['air']]; f = np.interp(np.arange(len(Q)), [0, max(1, k0 - 1), min(len(Q) - 1, k1 + 1), len(Q) - 1], [0, 0, 1, 1]) if name == 'spin360' else None
        full = np.round((a[-1] - a[0]) / (2 * np.pi)) * 2 * np.pi; prog = np.clip((a - a[0]) / (full or 1), 0, 1); K = np.arange(len(Q)); sst = lambda u: np.clip(u, 0, 1) ** 2 * (3 - 2 * np.clip(u, 0, 1)); prog = prog * sst((K - k0 + 2) / 6); prog = prog + (1 - prog) * sst((K - k1 + 1) / 11); info['full'] = round(float(full), 3); T_ = -full * prog; Q = m2q(rot('X' if name != 'spin360' else 'Y', T_)[:, None] @ q2m(Q))
        info['tuck'] = round((k0 + k1) / 60, 3)
    # plant the feet: while a foot is down it does not move, and the leg is solved to reach it
    P = fk(Q, root); T = len(Q); vz = info.get('speed', 0) / 30 if 'speed' in info else 0; slide0, slide1 = [], []; info['n'] = T; info['c'] = {s: C[s].tolist() for s in 'lr'}
    for s in 'lr':
        c = C[s]; f = P[:, ix['foot_' + s]].copy(); f[:, 2] += np.arange(T) * vz; run = []; k = 0
        while k < T:
            if c[k]:
                e = k
                while e < T and c[e]: e += 1
                run.append((k, e)); k = e
            else: k += 1
        for k, e in run:
            if e - k > 2: slide0.append(np.linalg.norm(np.ptp(P[k:e, ix['ball_' + s]] + np.stack([np.zeros(e - k), np.zeros(e - k), np.arange(k, e) * vz], 1), axis=0)[[0, 2]]))
    info['slide'] = float(max(slide0, default=0)); info['loop'] = kind != 'once'; info['foot'] = round(float(np.percentile(P[:, [ix['ball_l'], ix['ball_r']], 1].min(1), 5)), 3); return Q, root, info
if __name__ == '__main__':
    only = os.environ.get('ONLY'); names = only.split(',') if only else list(CLIPS); head, blob, rep = [], [], {}
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(4) as pool: res = list(pool.map(make, names, *zip(*[CLIPS[n] for n in names])))
    at = 0
    for n, (Q, r, i) in zip(names, res):
        T = len(Q); a = np.round(np.concatenate([(r / LEG * 8000), Q.reshape(T, -1) * 32767], 1)).astype(np.int16); bits = ''.join(str(int(x) + 2 * int(y)) for x, y in zip(i['c']['l'], i['c']['r'])); h = {'n': T, 'at': at, 'loop': i['loop'], 'c': bits}
        for k in ('air', 'full', 'tuck'):
            if k in i: h[k] = i[k]
        for k in ('speed', 'turn'):
            if k in i: h[k] = round(i[k] / (LEG if k == 'speed' else 1), 4)
        head.append((n, h)); blob.append(a.tobytes()); at += T * (3 + 4 * len(B)); rep[n] = {k: v for k, v in i.items() if k != 'c'}; print(f"{n:10s} {CLIPS[n][0]} {T / 30:5.1f}s  speed {i.get('speed', 0):5.2f}  turn {i.get('turn', 0):5.2f}  loop gap {i.get('gap', 0) * 100:4.1f} cm  foot slide {i['slide'] * 100:4.1f} cm  toe {i['foot']}  air {i.get('air')} full {i.get('full')}")
    b = b''.join(blob); open(OUT, 'w').write('// Human movement from the CMU motion-capture library (mocap.cs.cmu.edu), fitted to our skeleton by blender/motion.py\nexport const FPS = 30, BONES = ' + json.dumps(B) + ';\nexport const CLIPS = ' + json.dumps(dict(head), separators=(',', ':')) + ';\nexport const DATA = `\n' + '\n'.join(base64.b64encode(b).decode()[k:k + 200] for k in range(0, (len(b) + 2) // 3 * 4, 200)) + '`;\n'); print('seconds', round(sum(len(q) for q, _, _ in res) / 30), 'bytes', len(b), 'file', os.path.getsize(OUT))
