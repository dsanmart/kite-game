"""What is printed on shirts, caps and shorts: one picture, one ink per colour channel, so every shirt can have its own colours. All names and drawings are made up.
   python prints.py <fonts dir> <out dir>"""
import sys, os, glob, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from PIL import Image, ImageDraw, ImageFont
import style
FO, OUT = sys.argv[1] + '/', sys.argv[2] + '/'; U = 192 * 2; S = U * 8                          # drawn at twice the size
A = np.zeros((S, S, 3), np.float32)
def font(kind, s): return ImageFont.truetype(glob.glob(FO + kind)[0], s)
class Sheet:
    def __init__(s, w): s.w = w; s.im = [Image.new('L', (w, w), 0) for _ in range(3)]; s.d = [ImageDraw.Draw(q) for q in s.im]
    def poly(s, k, P, v=255): s.d[k].polygon([(x * s.w, (1 - y) * s.w) for x, y in P], fill=v)
    def disc(s, k, x, y, r, v=255): s.d[k].ellipse([(x - r) * s.w, (1 - y - r) * s.w, (x + r) * s.w, (1 - y + r) * s.w], fill=v)
    def line(s, k, P, w, v=255): s.d[k].line([(x * s.w, (1 - y) * s.w) for x, y in P], fill=v, width=max(1, int(w * s.w)), joint='curve')
    def text(s, k, x, y, t, f, size, wide=None, v=255):
        F = font(f, int(size * s.w)); w = s.d[k].textlength(t, font=F)
        if wide and w > wide * s.w: F = font(f, int(size * s.w * wide * s.w / w))
        s.d[k].text((x * s.w, (1 - y) * s.w), t, fill=v, font=F, anchor='mm')
    def arr(s): return np.stack([np.asarray(q, np.float32) / 255 for q in s.im], 2)
def wave(x0, x1, y, a, n, ph=0): x = np.linspace(x0, x1, 90); return [(q, y + a * np.sin((q - x0) / (x1 - x0) * 2 * np.pi * n + ph)) for q in x]
def arc(x, y, r, a, b, n=60): t = np.linspace(a, b, n); return [(x + r * np.cos(q), y + r * np.sin(q)) for q in t]
def kite(s, k, x, y, r, tilt=0): o = arc(x, y - r * .6, r, np.pi * .14 + tilt, np.pi * .86 + tilt); i = arc(x, y - r * 1.02, r * 1.02, np.pi * .30 + tilt, np.pi * .70 + tilt)[::-1]; s.poly(k, o + i)
def sun(s, k, x, y, r, n=14, half=True):
    s.poly(k, arc(x, y, r * .62, 0, np.pi if half else 2 * np.pi))
    for q in range(n + 1): a = q / n * (np.pi if half else 2 * np.pi); s.line(k, [(x + np.cos(a) * r * .74, y + np.sin(a) * r * .74), (x + np.cos(a) * r, y + np.sin(a) * r)], r * .055)
BE, SH, PM, PA, RO = 'Bebas*', 'Shrik*', 'Permanent*', 'Pacif*', 'Rock*'
def small():
    L = []
    s = Sheet(U); sun(s, 1, .5, .52, .30); [s.line(0, wave(.18, .82, .47 - .055 * k, .012, 3, k), .026) for k in range(2)]; s.text(0, .5, .24, 'LEVANTE', SH, .21, .86); L.append(s)
    s = Sheet(U); s.disc(0, .5, .5, .34); s.disc(0, .5, .5, .30, 0); s.poly(0, [(.2, .42), *wave(.22, .78, .44, .05, 1.5), (.78, .3), *arc(.5, .5, .29, -.75, -2.4)]); [s.line(0, wave(.24, .76, .55 + .06 * k, .022, 2, k), .018) for k in range(2)]; L.append(s)
    s = Sheet(U); s.poly(0, [(.24, .50), (.40, .66), (.50, .60), (.62, .80), (.66, .62), (.80, .60), (.64, .52), (.56, .40), (.44, .46)]); s.text(0, .5, .25, 'SKARV', BE, .32, .8); L.append(s)
    s = Sheet(U); s.text(0, .5, .52, 'bruma', PA, .36, .84); [s.line(1, [(.24 + .06 * k, .27 - .05 * k), (.76 - .06 * k, .27 - .05 * k)], .016) for k in range(3)]; L.append(s)
    s = Sheet(U); [s.line(0 if k else 1, wave(.18, .82, .78 - .10 * k, .030, 2, .6 * k), .034) for k in range(3)]; s.text(0, .5, .32, 'MAREJADA', BE, .24, .82); L.append(s)
    s = Sheet(U); s.text(0, .5, .55, 'Bulería', PM, .34, .84); s.line(1, [(.20, .34), (.48, .39), (.36, .30), (.80, .38)], .026); L.append(s)
    s = Sheet(U); kite(s, 0, .5, .78, .34); [s.line(0, [(.5 + g * .27, .70), (.5, .28)], .010) for g in (-1, 1)]; s.disc(1, .5, .25, .035); L.append(s)
    s = Sheet(U); s.text(0, .5, .60, '36°N', BE, .42, .8); s.line(1, [(.16, .40), (.84, .40)], .018); s.text(0, .5, .28, 'TARIFA', BE, .20, .6); L.append(s); return L
def big():
    L = []
    s = Sheet(U * 2); sun(s, 1, .5, .56, .30, 18); [s.line(0, wave(.12, .88, .52 - .045 * k, .013, 4, k * 1.1), .020 - .003 * k) for k in range(4)]; s.text(0, .5, .245, 'Levante', SH, .20, .80); s.text(0, .5, .125, 'WHATEVER BLOWS', BE, .070, .7); kite(s, 2, .73, .93, .11, -.3); L.append(s)
    s = Sheet(U * 2); s.poly(0, arc(.5, .60, .33, 0, 2 * np.pi)); s.poly(0, [(.17, .56), *wave(.17, .83, .58, .035, 1.5), (.83, .2), (.17, .2)], 0); s.poly(2, [(.17, .52), *wave(.18, .82, .535, .035, 1.5), *arc(.5, .60, .325, -.32, -np.pi + .32)]); s.poly(1, [(.40, .62), (.50, .92), (.53, .60)]); s.poly(1, [(.55, .61), (.57, .84), (.70, .60)]); s.text(0, .5, .17, 'MAREJADA', BE, .17, .8); s.text(0, .5, .055, 'WAIT FOR THE SET', BE, .062, .6); L.append(s)
    s = Sheet(U * 2); s.poly(0, [(.10, .60), (.32, .78), (.44, .70), (.60, .97), (.655, .72), (.90, .70), (.68, .60), (.58, .44), (.42, .54), (.28, .56)]); s.disc(0, .655, .735, .010, 0); s.text(0, .5, .30, 'SKARV', BE, .30, .84); s.text(1, .5, .13, 'HIGHER. THEN HIGHER.', BE, .080, .76); L.append(s)
    s = Sheet(U * 2)
    for k, (x, h, r) in enumerate(((.30, .60, .8), (.70, .68, 1.))):
        s.line(0, [(x + .05 * r * np.sin(t * 1.6) * (1 if k else -1), .30 + h * .75 * t) for t in np.linspace(0, 1, 20)], .018); tx, ty = x + .05 * r * np.sin(1.6) * (1 if k else -1), .30 + h * .75
        for a in np.linspace(-.5, np.pi + .5, 8): c = [(tx + np.cos(a) * .20 * r * t, ty + np.sin(a) * .12 * r * np.sin(t * np.pi * .6) - .11 * r * t * t) for t in np.linspace(0, 1, 14)]; s.line(0, c, .016); [s.line(0, [p, (p[0] + .02 * np.sign(np.cos(a) + .01), p[1] - .045 * r)], .008) for p in c[3::2]]
    s.disc(1, .50, .52, .13); [s.line(2, wave(.10, .90, .30 - .035 * q, .010, 5, q), .014) for q in range(3)]; s.text(0, .5, .12, 'playa todo el año', PA, .115, .84); L.append(s); return L
def put(cx, cy, a): h, w = a.shape[:2]; A[S - cy * U - h:S - cy * U, cx * U:cx * U + w] = a
for i, s in enumerate(small()): put(i % 4, 3 - i // 4, s.arr())
for i, s in enumerate(big()): put(i % 2 * 2 + 4, 2 - 2 * (i // 2), s.arr())
P = style.print_(U * 4); put(0, 4, np.stack([P[0] * (1 - P[1]) * (1 - P[2]), P[1] * (1 - P[2]), P[2]], 2))   # a colour never lies under another
im = Image.fromarray((A * 255).astype(np.uint8)).resize((1024, 1024), Image.LANCZOS); im.save(OUT + 'prints.webp', quality=70, method=6); print(os.path.getsize(OUT + 'prints.webp') // 1024, 'KB')
