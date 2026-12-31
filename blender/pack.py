"""The file the people travel in. Triangles are told as a walk over the surface, one small number each; every point is told as the difference to where its neighbours
   suggest it is; strands are only their middle line. src/render/folk.js reads it back."""
import json, base64, zlib, numpy as np
def walk(F):
    """the order in which the triangles are told. Returns the steps, numbers for the odd cases, the points in the order they turn up, and for each of them the three it is guessed from"""
    F = [tuple(int(a) for a in f) for f in F]; at = {}
    for t, (a, b, c) in enumerate(F):
        for e in ((a, b), (b, c), (c, a)): at.setdefault(e, []).append(t)
    done, used, inn, out, ops, refs, new, order, par = [False] * len(F), set(), {}, {}, bytearray(), [], {}, [], []
    def add(a, p): new[a] = len(order); order.append(a); par.append(p)
    def use(a, b): used.add((a, b)); inn[b] = a; out[a] = b
    for s in range(len(F)):
        if done[s]: continue
        for a in F[s]:
            if a in new: refs.append(len(order) - new[a])
            else: refs.append(0); k = len(order) - 1; add(a, (k, k, k))
        a, b, c = F[s]; done[s] = True; [use(*e) for e in ((a, b), (b, c), (c, a))]; st = [(b, a, c), (c, b, a), (a, c, b)]
        while st:
            u, v, o = st.pop()
            if (u, v) in used: continue
            t = next((t for t in at.get((u, v), ()) if not done[t]), None)
            if t is None: ops.append(0); continue
            f = F[t]; w = f[(f.index(u) + 2) % 3]
            if w not in new: ops.append(1); add(w, (new[u], new[v], new[o]))
            else:
                x, y = inn.get(v), out.get(u)
                if x == w and (v, x) not in used: ops.append(2)
                elif y == w and (y, u) not in used: ops.append(3)
                else: ops.append(4); refs.append(len(order) - new[w])
            done[t] = True; [use(*e) for e in ((u, v), (v, w), (w, u))]; st += [(w, v, u), (u, w, v)]
    return bytes(ops), refs, np.array(order), np.array(par)
class Out:
    def __init__(s): s.b, s.at, s.log, s.was = [], 0, [], 0
    def mark(s, name): s.log.append((name, len(zlib.compress(b''.join(s.b[s.was:]), 9)))); s.was = len(s.b)
    def told(s): print('  '.join(f'{n} {k / 1024:.1f}' for n, k in s.log), flush=True)
    def raw(s, q): o = s.at; s.b.append(q); s.at += len(q); return [o, len(q)]
    def nums(s, X):
        """whole numbers, small ones around zero mostly. Column by column, low bytes before high ones"""
        X = np.asarray(X).astype(np.int64); X = X.reshape(len(X), -1); Z = np.where(X >= 0, 2 * X, -2 * X - 1); two = int(Z.max(initial=0) > 255); assert Z.max(initial=0) < 65536; q = b''.join(((Z[:, c] >> sh) & 255).astype(np.uint8).tobytes() for c in range(Z.shape[1]) for sh in ((0, 8) if two else (0,))); return [s.raw(q)[0], len(X), X.shape[1], two]
    def on(s, X, order, par, flat=False):
        """values at the points of a surface, told as the difference to the guess: the corner opposite, folded over the edge, or for flat things the middle of the edge"""
        X = np.round(np.asarray(X)).astype(np.int64); X = X.reshape(len(X), -1)[order]; u, v, o = par.T; G = np.where((u == v)[:, None], X[u], ((X[u] + X[v]) >> 1) if flat else X[u] + X[v] - X[o]); G[u < 0] = 0; return s.nums(X - G) + [int(flat)]
def octa(N): N = N / (np.abs(N).sum(1, keepdims=True) + 1e-12); x, y = N[:, 0].copy(), N[:, 1].copy(); m = N[:, 2] < 0; sg = lambda a: np.where(a >= 0, 1, -1); x[m], y[m] = ((1 - np.abs(N[:, 1])) * sg(N[:, 0]))[m], ((1 - np.abs(N[:, 0])) * sg(N[:, 1]))[m]; return np.round(np.stack([x, y], 1) * 63).astype(int)
def y_up(P): P = np.asarray(P); return np.stack([P[..., 0], P[..., 2], -P[..., 1]], -1)
def surface(o, F):
    ops, refs, order, par = walk(F); return dict(n=len(order), t=len(F), ops=o.raw(ops), refs=o.nums(np.array(refs))), order, par
def weights(o, W, order, par, levels=32):
    """a column for every bone that does something here"""
    X = np.asarray(W); i = np.argsort(-X, 1)[:, :4]; w = np.zeros_like(X); np.put_along_axis(w, i, np.take_along_axis(X, i, 1), 1); w[w < .02] = 0; w /= w.sum(1, keepdims=True); q = np.round(w * levels); use = np.nonzero(q.max(0) > 0)[0]; return [use.tolist(), o.on(q[:, use], order, par, True)]
def strands(o, P, wide, soft, step=.0004, **more):
    """P: (strands, points, 3), y up. Neighbours follow each other; along a strand only the bends are told"""
    P = np.asarray(P); n, k, _ = P.shape; Q = np.round(P / step).astype(np.int64); r = Q[:, 0]; c = r - r.min(0); code = np.zeros(n, np.int64); g = (c // 24).astype(np.int64)                    # neighbours: by small boxes, back and forth
    code = ((g[:, 1] * 64 + np.where(g[:, 1] % 2, 63 - g[:, 2], g[:, 2])) * 64 + np.where((g[:, 2] + g[:, 1]) % 2, 63 - g[:, 0], g[:, 0])); i = np.argsort(code, kind='stable'); Q = Q[i]; D = np.diff(Q, axis=1); R = [np.diff(Q[:, 0], axis=0, prepend=0), D[:, 0] - np.concatenate([D[:1, 0] * 0, D[:-1, 0]])] + [D[:, j] - D[:, j - 1] for j in range(1, k - 1)]
    w = np.round(np.broadcast_to(wide, n)[i] / .0001).astype(np.int64); s = np.round(np.broadcast_to(soft, n)[i] * 32).astype(np.int64); return dict(n=n, k=k, step=step, path=[o.nums(r) for r in R], wide=o.nums(np.diff(w, prepend=0)), soft=o.nums(np.diff(s, prepend=0)), **more)
def save(path, head, o, note):
    j = json.dumps(head, separators=(',', ':'), ensure_ascii=True).encode(); raw = len(j).to_bytes(4, 'little') + j + b''.join(o.b); z = min((c.compress(raw) + c.flush() for c in [zlib.compressobj(9, zlib.DEFLATED, -15, 9, st) for st in (0, 1)]), key=len); t = base64.b64encode(z).decode(); open(path, 'w').write('// ' + note + '\nexport default `' + t + '`;\n'); print(path.split('/')[-1], len(raw) // 1024, 'KB ->', len(z) // 1024, 'KB', flush=True)
