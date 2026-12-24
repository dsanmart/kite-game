"""Reads CMU motion-capture recordings (BVH, 120 frames a second) into plain numpy arrays."""
import numpy as np
UNIT = .056444                                                     # CMU length unit in metres
def rot(ax, a):
    c, s, o, z = np.cos(a), np.sin(a), np.ones_like(a), np.zeros_like(a)
    return np.stack([np.stack(r, -1) for r in {'X': ((o, z, z), (z, c, -s), (z, s, c)), 'Y': ((c, z, s), (z, o, z), (-s, z, c)), 'Z': ((c, -s, z), (s, c, z), (z, z, o))}[ax]], -2)
class Bvh:
    """R[frame, joint] = world rotation, P[frame, joint] = world position in metres. Frame 0 is a T-pose looking along +Z"""
    def __init__(s, path, step=4):                                  # step 4: 30 frames a second
        L = [l.strip() for l in open(path)]; s.names, s.par, off, ch, st, end = [], [], [], [], [], False; m = L.index('MOTION')
        for l in L[:m]:
            p = l.split()
            if p[0] in ('ROOT', 'JOINT'): s.names.append(p[1]); s.par.append(st[-1] if st else -1); st.append(len(s.names) - 1); end = False
            elif p[0] == 'End': st.append(-9); end = True
            elif p[0] == 'OFFSET' and not end: off.append([float(x) for x in p[1:]])
            elif p[0] == 'CHANNELS': ch.append(p[2:])
            elif p[0] == '}':
                if st: st.pop()
                end = False
        D = np.array([[float(x) for x in l.split()] for l in L[m + 3:] if l]); D = np.concatenate([D[:1], D[1::step]]); n = len(D); s.n = n; s.off = np.array(off) * UNIT; s.R = np.zeros((n, len(s.names), 3, 3)); s.P = np.zeros((n, len(s.names), 3)); k = 0
        for j, c in enumerate(ch):
            R = np.broadcast_to(np.eye(3), (n, 3, 3)); t = np.broadcast_to(s.off[j], (n, 3)).copy()
            for a in c:
                if a.endswith('position'): t[:, 'XYZ'.index(a[0])] = D[:, k] * UNIT
                else: R = R @ rot(a[0], np.radians(D[:, k]))
                k += 1
            p = s.par[j]
            if p < 0: s.R[:, j], s.P[:, j] = R, t
            else: s.R[:, j] = s.R[:, p] @ R; s.P[:, j] = s.P[:, p] + (s.R[:, p] @ t[..., None])[..., 0]
        s.i = {b: k for k, b in enumerate(s.names)}
    def at(s, b): return s.P[:, s.i[b]]
    def facing(s): a = s.at('LeftUpLeg') - s.at('RightUpLeg'); return np.arctan2(-a[:, 2], a[:, 0])   # yaw: 0 looks along +Z, positive to the left (+X)
