"""Loads the CC0 MakeHuman base body, shape targets, rig and weights as plain numpy / dicts."""
import gzip, json, numpy as np
from collections import defaultdict

def load_obj(path):
    v, vt, faces, groups, g = [], [], [], defaultdict(list), None
    for l in open(path):
        p = l.split()
        if not p: continue
        if p[0] == 'v': v.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': vt.append([float(x) for x in p[1:3]])
        elif p[0] == 'g': g = p[1]
        elif p[0] == 'f':
            c = [q.split('/') for q in p[1:]]
            groups[g].append(len(faces)); faces.append(([int(q[0]) - 1 for q in c], [int(q[1]) - 1 for q in c]))
    return np.array(v), np.array(vt), faces, groups

def target(v, path, w):
    for l in gzip.open(path, 'rt'):
        p = l.split()
        if len(p) == 4 and p[0].isdigit(): v[int(p[0])] += w * np.array([float(x) for x in p[1:]])

def to_blender(v):  # decimetres, Y up, facing +Z  ->  metres, Z up, facing -Y
    return np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1) / 10

def joints(rig, v, faces, groups):
    """bone name -> (head, tail, parent) using the strategies stored in the rig file"""
    def pos(e):
        s = e.get('strategy')
        if s == 'CUBE': return v[sorted({i for f in groups[e['cube_name']] for i in faces[f][0]})].mean(0)
        if s == 'VERTEX': return v[e['vertex_index']]
        if s == 'MEAN': return v[e['vertex_indices']].mean(0)
        return np.array(e['default_position'])
    return {n: (pos(b['head']), pos(b['tail']), b['parent'], b.get('roll', 0)) for n, b in rig.items()}
