"""Everything that gives the rider a personality: hair in loose locks, tattoos, and the prints on shorts and vest."""
import numpy as np, bpy
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFont
from tex import noise, fbm, smooth, band
nu = lambda a: np.array(a, float) / (np.linalg.norm(a) + 1e-9)

# ---------- hair: about 430 flat locks that start on the scalp and are swept back, longer at the neck
def locks(head, scalp, normals, line, top, n=430, seed=5):
    """head: cloth.Body of the head. scalp: points to grow from. line(P): height above the hairline. Returns verts, faces, uv, uv1, and which lock each face belongs to"""
    rng = np.random.default_rng(seed); keep = []; order = rng.permutation(len(scalp)); gap = .0080
    for i in order:
        if line(scalp[i][None])[0] > .002 and all(np.linalg.norm(scalp[i] - scalp[j]) > gap for j in keep): keep.append(i)
        if len(keep) >= n: break
    vs, fs, uv, uv1, low = [], [], [], [], []; SEG = 9
    for q, i in enumerate(keep):
        p, nn = scalp[i].copy(), normals[i]; h = np.clip((p[2] - (top - .12)) / .12, 0, 1); front = np.clip(-(p[1] + .02) / .08, -1, 1); side = p[0] / .075
        L = (.105 + .055 * h + .035 * smooth(.2, -.6, front)) * rng.uniform(.78, 1.18); L *= 1 - .22 * smooth(.35, 1., front) * (1 - h)
        flow = np.array([side * .75 + rng.normal() * .22, .95 + rng.normal() * .15, -.28 - .65 * (1 - h)]); flow -= nn * (flow @ nn); d = nu(flow / np.linalg.norm(flow) + nn * (.26 * h + .16) * rng.uniform(.5, 1.3)); w0 = rng.uniform(.0095, .0185); ph, wv = rng.uniform(0, 6.3), rng.uniform(.0020, .0075); lift = .004 + .010 * rng.random() + .010 * h; col = rng.integers(0, 4); b0 = len(vs); st = L / SEG; tw = rng.normal() * .35
        c = p + nn * .003
        for k in range(SEG + 1):
            u = k / SEG; dd, _ = head.dist(c[None], 8); g = head.N[head.t.query(c)[1]]; want = lift * smooth(0, .3, u) + .002
            if dd[0] < want: c = c + g * (want - dd[0])
            side_ = nu(np.cross(d, g)); side_ = nu(side_ * np.cos(tw * u) + g * np.sin(tw * u)); wob = side_ * wv * np.sin(ph + u * 7.5) * u * 2; w = w0 * (1 - .60 * u ** 1.6); m = c + wob
            for s in (-1, 0, 1): vs.append(m + side_ * s * w + g * (.0022 * (1 - s * s))); uv.append(((col + .5 + s * .47) / 4, u * .995)); uv1.append((L * u ** 1.6, q / len(keep)))
            d = nu(d + np.array([0, .10, -.30 - .5 * u]) * (.55 + .25 * h) + rng.normal(size=3) * .05); d = nu(d - g * min(0, d @ g) * .9); c = c + d * st
        for k in range(SEG):
            for s in (0, 1): a = b0 + k * 3 + s; fs.append((a, a + 1, a + 4, a + 3)); low.append(q)
    return np.array(vs), fs, np.array(uv), np.array(uv1), np.array(low)

def strands(size=512):
    """red: how solid, green: light and dark strands, blue: a smooth value to vary the colour. Four different locks side by side; v runs from root to tip"""
    rng = np.random.default_rng(9); W = size; R = np.zeros((size, W)); G = np.zeros((size, W)) + .5; B = np.zeros((size, W)); v = np.linspace(0, 1, size); c = W // 4
    for l in range(4):
        x = np.arange(c) / c
        for s in range(78):
            r = rng.random(); x0 = .5 + (r - .5) * .92; end = 1 - .52 * abs(r - .5) * 2 * rng.random() - .16 * rng.random(); ph, am = rng.uniform(0, 6.3), rng.uniform(.004, .030); th = rng.uniform(.006, .015); tone = rng.uniform(.18, 1); cx = x0 + (0.5 - x0) * .32 * v ** 2 + am * np.sin(ph + v * rng.uniform(4, 10)) * v; w = th * np.clip((end - v) / .30, 0, 1) ** .6
            d = np.abs(x[None] - cx[:, None]); a = np.clip((w[:, None] - d) / .0035 + .5, 0, 1) * (w[:, None] > .0006); q = slice(l * c, l * c + c); G[:, q] = G[:, q] * (1 - a) + (tone * (1 - .5 * (d / np.maximum(w[:, None], 1e-4)) ** 2)) * a; R[:, q] = np.maximum(R[:, q], a); B[:, q] = B[:, q] * (1 - a) + rng.random() * a
    return Image.fromarray((np.clip(np.stack([R, G, B], 2), 0, 1) * 255).astype(np.uint8))

# ---------- ink
def font(path, s): return ImageFont.truetype(path, s)
def sleeve(FONT, w=2048, h=1536, seed=3):
    """a full blackwork sleeve, unrolled: x goes round the arm (wraps), y from the shoulder (0) to the wrist (1)"""
    im = Image.new('L', (w, h), 0); d = ImageDraw.Draw(im); rng = np.random.default_rng(seed); X = lambda x: x * w; Y = lambda y: y * h
    def wrap(f):
        for o in (-w, 0, w): f(o)
    # shoulder: a rising sun with rays over the outside of the arm
    cx, cy = .5, .185; r = .085 * w
    for k in range(40):
        a = k / 40 * 2 * np.pi; r1, r2 = r * 1.18, r * (1.62 if k % 2 else 2.05); s = .035
        d.polygon([(X(cx) + np.cos(a - s) * r1, Y(cy) + np.sin(a - s) * r1), (X(cx) + np.cos(a) * r2, Y(cy) + np.sin(a) * r2), (X(cx) + np.cos(a + s) * r1, Y(cy) + np.sin(a + s) * r1)], fill=255)
    d.ellipse([X(cx) - r, Y(cy) - r, X(cx) + r, Y(cy) + r], outline=255, width=9); d.ellipse([X(cx) - r * .80, Y(cy) - r * .80, X(cx) + r * .80, Y(cy) + r * .80], fill=235)
    for k in range(5): yy = Y(cy) + r * (.05 + .16 * k); d.rectangle([X(cx) - r, yy, X(cx) + r, yy + 3 + k * 3.2], fill=0)
    # waves: overlapping scales down to the elbow, heavier towards the top
    n = 12; R = w / n / 2 * 1.02
    for row in range(9):
        yy = .325 * h + row * R * .62
        for k in range(-1, n + 1):
            xx = (k + .5 * (row % 2) + .5) * w / n
            for j, q in enumerate((1, .78, .56, .34)): d.ellipse([xx - R * q, yy - R * q, xx + R * q, yy + R * q], fill=0 if j else 0, outline=255, width=[11, 8, 6, 5][j])
            d.ellipse([xx - R * .15, yy - R * .15, xx + R * .15, yy + R * .15], fill=255)
    d.rectangle([0, .325 * h + 9 * R * .62 - 8, w, h], fill=0); y0 = .325 + 9 * R * .62 / h
    d.rectangle([0, Y(y0), w, Y(y0 + .018)], fill=255); d.rectangle([0, Y(y0 + .026), w, Y(y0 + .031)], fill=255)
    # forearm: triangles, a compass rose, dots, and two solid bands at the wrist
    m = 18; ya, yb = y0 + .045, y0 + .095
    for k in range(m): d.polygon([(X(k / m), Y(yb)), (X((k + 1) / m), Y(yb)), (X((k + .5) / m), Y(ya))], fill=255); d.polygon([(X((k + .22) / m), Y(yb + .006)), (X((k + .78) / m), Y(yb + .006)), (X((k + .5) / m), Y(yb + .030))], outline=255, width=4)
    cy = (y0 + .13 + .86) / 2; cr = .078 * w
    for cx in (.5, 1.0, 0.0):
        for k in range(16):
            a = k / 16 * 2 * np.pi; L = cr * (1 if k % 4 == 0 else .72 if k % 2 == 0 else .42); b = .11
            d.polygon([(X(cx), Y(cy)), (X(cx) + np.cos(a - b) * L * .34, Y(cy) + np.sin(a - b) * L * .34), (X(cx) + np.cos(a) * L, Y(cy) + np.sin(a) * L)], fill=255); d.line([(X(cx), Y(cy)), (X(cx) + np.cos(a) * L, Y(cy) + np.sin(a) * L), (X(cx) + np.cos(a + b) * L * .34, Y(cy) + np.sin(a + b) * L * .34)], fill=255, width=4)
        d.ellipse([X(cx) - cr * .55, Y(cy) - cr * .55, X(cx) + cr * .55, Y(cy) + cr * .55], outline=255, width=6)
    for k in range(900):
        xx, yy = rng.random(), rng.uniform(y0 + .135, .855); dd = min(abs(xx - .5), abs(xx), abs(xx - 1)) * w; e = np.hypot(dd, (yy - cy) * h) / cr
        if e > 1.08 and rng.random() < np.exp(-(e - 1.08) * 1.4): s = rng.uniform(2, 5.5); d.ellipse([X(xx) - s, Y(yy) - s, X(xx) + s, Y(yy) + s], fill=255)
    d.rectangle([0, Y(.875), w, Y(.918)], fill=255); d.rectangle([0, Y(.930), w, Y(.938)], fill=255)
    return np.asarray(im, np.float32) / 255
def coords(FONT, w=1200, h=300):
    im = Image.new('L', (w, h), 0); d = ImageDraw.Draw(im); f = font(FONT, 128); d.text((w / 2, 95), '36.0°N 5.6°W', fill=255, font=f, anchor='mm')
    x = np.linspace(40, w - 40, 240)
    for k in range(3): d.line([(a, 205 + k * 30 + 13 * np.sin(a / 36 + k * .9)) for a in x], fill=255, width=9 - 2 * k)
    return np.asarray(im, np.float32) / 255

def kite_ink(w=500):
    im = Image.new('L', (w, w), 0); d = ImageDraw.Draw(im); a = np.linspace(-1.15, 1.15, 60); o = [(w * .5 + np.sin(q) * w * .40, w * .46 - np.cos(q) * w * .30) for q in a]; i = [(w * .5 + np.sin(q) * w * .31, w * .46 - np.cos(q) * w * .15) for q in a[::-1]]; d.polygon(o + i, fill=255)
    for q in (-.6, -.2, .2, .6): d.line([(w * .5 + np.sin(q) * w * .42, w * .46 - np.cos(q) * w * .31), (w * .5 + np.sin(q) * w * .29, w * .46 - np.cos(q) * w * .13)], fill=0, width=7)
    for q in (0, -1): d.line([o[q], (w * .5, w * .80)], fill=255, width=6)
    for k in range(2): d.line([(x, w * (.86 + .06 * k) + 9 * np.sin(x / 26 + k)) for x in np.linspace(w * .2, w * .8, 90)], fill=255, width=8)
    return np.asarray(im, np.float32) / 255

# ---------- the print on the shorts: palm fronds and flowers, two layers
def print_(w=1536, seed=11):
    """a square tile that repeats. 0: background, 1: large dark leaves, 2: light leaves, 3: flowers. Returns three masks"""
    rng = np.random.default_rng(seed); out = []
    def frond(d, x, y, a, L, fill):
        c = [(0., 0.)]; h = a; pts = []
        for k in range(26): t = k / 25; h += .030 * np.sign(np.sin(a * 3) or 1); x1, y1 = c[-1]; c.append((x1 + np.cos(h) * L / 25, y1 + np.sin(h) * L / 25)); pts.append((c[-1], h, t))
        for (px, py), hh, t in pts:
            l = L * .46 * np.sin(np.pi * min(1, .10 + t * .90)) ** .7
            for s in (-1, 1):
                b = hh + s * (1.05 - .55 * t); ex, ey = px + np.cos(b) * l, py + np.sin(b) * l; nx, ny = -np.sin(b) * L * .020, np.cos(b) * L * .020; mx, my = px + np.cos(b) * l * .45, py + np.sin(b) * l * .45
                for ox in (-w, 0, w):
                    for oy in (-w, 0, w): d.polygon([(x + px + ox, y + py + oy), (x + mx + nx + ox, y + my + ny + oy), (x + ex + ox, y + ey + oy), (x + mx - nx + ox, y + my - ny + oy)], fill=fill)
    def flower(d, x, y, r, a, fill, hole):
        for ox in (-w, 0, w):
            for oy in (-w, 0, w):
                for k in range(5):
                    b = a + k * 2 * np.pi / 5; px, py = x + ox + np.cos(b) * r * .56, y + oy + np.sin(b) * r * .56; d.ellipse([px - r * .47, py - r * .47, px + r * .47, py + r * .47], fill=fill)
                for k in range(5): b = a + (k + .5) * 2 * np.pi / 5; d.line([(x + ox, y + oy), (x + ox + np.cos(b) * r * .95, y + oy + np.sin(b) * r * .95)], fill=hole, width=int(r * .07))
                b = a + .5; d.line([(x + ox, y + oy), (x + ox + np.cos(b) * r * .75, y + oy + np.sin(b) * r * .75)], fill=hole, width=int(r * .10))
    A, B, F = [Image.new('L', (w, w), 0) for _ in range(3)]; dA, dB, dF = [ImageDraw.Draw(q) for q in (A, B, F)]
    for i, (x, y) in enumerate([(.12, .15), (.62, .08), (.38, .48), (.88, .55), (.15, .82), (.65, .88)]): frond(dA, x * w, y * w, i * 1.9 + .6, w * .44, 255)
    for i, (x, y) in enumerate([(.36, .18), (.86, .26), (.10, .52), (.60, .62), (.40, .84), (.92, .86)]): frond(dB, x * w, y * w, i * 2.3 + 2., w * .27, 255)
    for i, (x, y) in enumerate([(.24, .34), (.74, .40), (.48, .72), (.02, .02)]): flower(dF, x * w, y * w, w * .085, i * 1.1, 255, 0)
    return [np.asarray(q, np.float32) / 255 for q in (A, B, F)]
def tile(M, u, v): h, w = M.shape; return M[(np.floor(v * h).astype(int) % h), (np.floor(u * w).astype(int) % w)]
