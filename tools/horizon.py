"""Distant land for a spot: real terrain, looked at from the beach and painted into the baked sky.
   python tools/horizon.py <spot> <sky.png> <out.webp> [light]    (numpy, Pillow). light: 1 a clear day, .3 a storm
   Angles are azimuths in the game: 0 downwind and inland, 90 along the beach, 180 upwind."""
import sys, numpy as np
from PIL import Image
RE = 6371e3 * 1.15; D = np.pi / 180
def h2(i, j, s): x = np.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return x - np.floor(x)
def vn(x, y, s): i, j = np.floor(x), np.floor(y); f, g = x - i, y - j; f, g = f * f * (3 - 2 * f), g * g * (3 - 2 * g); return (h2(i, j, s) * (1 - f) + h2(i + 1, j, s) * f) * (1 - g) + (h2(i, j + 1, s) * (1 - f) + h2(i + 1, j + 1, s) * f) * g
def fbm(x, y, s, o=6, ridge=False):
    r, a = 0, .5
    for k in range(o): n = vn(x, y, s + k); r = r + a * ((1 - np.abs(2 * n - 1)) ** 2 if ridge else n); x, y, a = x * 1.97 + y * .23, y * 1.97 - x * .23, a * .5
    return r
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1)); lay = lambda a, b, m: a * (1 - m[..., None]) + np.asarray(b) * m[..., None]
at = lambda az, r: (np.cos(az * D) * r, np.sin(az * D) * r)
def local(x, y, az, r):                                                                 # t: to the right as you look at it, s: away from you
    cx, cy = at(az, r); dx, dy = x - cx, y - cy; c, s = np.cos(az * D), np.sin(az * D); return -dx * s + dy * c, dx * c + dy * s
# ---------- Cape Town from Blouberg: Table Mountain across the bay, Devil's Peak on its left, Lion's Head and Signal Hill on its right
def table(x, y):
    t, s = local(x, y, 250, 12500)                                                       # t grows to the right
    w = fbm(x / 420, y / 420, 3, 5) - .5; t0 = t + 260 * (fbm(x / 700, y / 700, 71, 4) - .5) + 60 * (fbm(x / 130, y / 130, 72, 3) - .5); g = .62 * fbm(t0 / 330, s / 1400, 9, 4, True) + .38 * fbm(t0 / 97, s / 700, 13, 4, True)      # gullies run down the face
    qx, qy = np.abs(t + 100) - 1500, np.abs(s - 700) - 700; d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0) + 300 * w + 150 * (g - .45)
    H = np.where(d < 0, 1062 + 16 * w + 10 * np.sin(t / 700), 0); fall = np.clip(d, 0, None); wall = 1062 - 470 * sm(0, 150, fall) - 60 * sm(150, 330, fall); H = np.where(d < 0, H, wall * np.exp(-np.maximum(0, fall - 260) / 950)) + 40 * w * sm(0, 300, d)
    def peak(t0, s0, h, a, b, p): q = np.hypot((t - t0) / a, (s - s0) / b); return h * np.maximum(0, 1 - q) ** p * (1 + .5 * w + .22 * (g - .4))
    H = np.maximum(H, peak(-2850, 500, 1090, 2300, 2100, 1.18)); H = np.maximum(H, peak(-4300, 1500, 560, 2600, 2400, 1.1)); lion = peak(2650, 600, 610, 1500, 1200, 1.0) + 110 * sm(330, 90, np.hypot(t - 2650, s - 600)); H = np.maximum(H, lion); H = np.maximum(H, 352 * np.exp(-((s - 0) / 500) ** 2) * sm(4700, 3900, t) * sm(2700, 3300, t) * (.9 + .4 * w))
    if True: H = np.where((d < 60) & (np.abs(t + 100) < 1700), np.maximum(H, (1030 + 260 * (fbm(t / 520, s / 900, 81, 6) - .30)) * sm(80, -160, d + 260 * (fbm(t / 300, y / 300, 83, 4) - .5) + 330 * sm(200, 1500, t))), H)       # the tablecloth: cloud that lies on top and spills over the edge
    k = sm(2200, 5000, s); H = np.maximum(H, k * sm(4200, 1500, np.abs(t)) * (650 + 240 * fbm(x / 1500, y / 1500, 21, 5, True)))
    far = local(x, y, 197, 46000); H = np.maximum(H, 900 * fbm(x / 6000, y / 6000, 31, 6, True) * sm(16000, 5000, np.abs(far[1])) * sm(30000, 14000, np.abs(far[0])))           # Hottentots Holland, far across the flats
    r = np.hypot(x, y); az = np.degrees(np.arctan2(y, x)) % 360; return np.maximum(H, 28 * sm(8000, 9500, r) * sm(286, 280, az) * sm(172, 180, az)) * sm(287, 283, az) * sm(165, 172, az)
def table_col(x, y, H, sl):
    n, m = fbm(x / 300, y / 300, 50, 5), fbm(x / 60, y / 60, 60, 4); C = lay(np.full(H.shape + (3,), (.150, .155, .075)), (.215, .19, .115), sm(.38, .62, n)); layers = .5 + .5 * np.sin(H / 26 + 9 * n); C = lay(C, np.array((.30, .262, .225)) * (.66 + .28 * layers + .9 * (m - .5) + .5 * (n - .4))[..., None], sm(.62, 1.05, sl + .3 * (m - .5)))
    t, s = local(x, y, 250, 12500); C = lay(C, (.93, .94, .96), sm(1072, 1086, H) * (np.abs(t + 100) < 2000) * (s < 1700)); city = .55 * sm(190, 60, H) * (np.hypot(x, y) < 14500) * sm(.35, .55, fbm(x / 500, y / 500, 77, 3)); dots = vn(x / 34, y / 34, 5) > .60; C = lay(C, (.50, .47, .43), city * .35); return np.where((city > .4)[..., None] & dots[..., None], np.array((.92, .88, .82)), C)
# ---------- Le Morne: a block of basalt at the end of the peninsula, green below, bare above, and the island's peaks further round
def morne(x, y):
    t, s = local(x, y, 318, 2700); t = -t; t0 = t + 90 * (fbm(x / 190, y / 190, 71, 4) - .5) + 26 * (fbm(x / 40, y / 40, 72, 3) - .5); w = fbm(x / 150, y / 150, 3, 6) - .5; g = .6 * fbm(t0 / 104, s / 420, 9, 4, True) + .4 * fbm(t0 / 31, s / 260, 13, 4, True); bu = fbm(t / 230 + 3.1, s / 900, 91, 3) - .45; a, b = 560 + 230 * w + 250 * bu, 420 + 190 * w + 210 * bu; q = np.maximum(np.abs((t + 40) / a), np.abs((s - 100) / b)); q = (np.abs((t + 40) / a) ** 3.4 + np.abs((s - 100) / b) ** 3.4) ** (1 / 3.4) + .16 * (g - .45)
    top = 556 - 165 * sm(-160, 620, t) - 60 * sm(-250, -560, t) + 105 * w + 60 * bu - 34 * sm(.1, .5, np.abs(t / 560 + .33)) ; H = np.where(q < 1, top, 0); e = (q - 1) * 460; led = 26 * (fbm(t / 90, s / 200, 95, 3) - .5); wall = top - 120 * sm(0, 26, e + led) - 175 * sm(34, 92, e + led) - 34 * sm(92, 170, e); H = np.where(q < 1, H, wall * np.exp(-np.maximum(0, e - 95) / 300)); H = np.maximum(H, 95 * np.exp(-((t - 1050) / 380) ** 2 - ((s - 50) / 420) ** 2) * (1 + .8 * w))
    r = np.hypot(x, y); az = np.degrees(np.arctan2(y, x)); hills = 640 * fbm(x / 2600, y / 2600, 31, 7, True) ** 1.35 * sm(5200, 9000, r) * sm(17000, 12000, r) * sm(-28, -16, az) * sm(74, 46, az); return np.maximum(np.maximum(H, hills), 7 * sm(1100, 1350, r) * sm(-88, -78, az) * sm(92, 80, az))
def morne_col(x, y, H, sl):
    n, m = fbm(x / 130, y / 130, 50, 5), fbm(x / 22, y / 22, 60, 4); C = lay(np.full(H.shape + (3,), (.040, .075, .022)), (.095, .125, .036), sm(.3, .65, n + .5 * (m - .5))); return lay(C, np.array((.150, .118, .092)) * (.35 + .80 * m + .65 * n)[..., None] * (.92 + .10 * np.sin(H / 13 + 12 * n))[..., None], sm(1.05, 2.1, sl + 1.5 * (m - .5) + 1.7 * (fbm(x / 60, y / 60, 97, 4) - .47)))
# ---------- Hood River: the far wall of the gorge with its steps of basalt, the river running out of sight both ways, a white volcano behind
def gorge(x, y):
    az = np.degrees(np.arctan2(y, x)) % 360; back = -x; s = back - 1500; w = fbm(x / 900, y / 900, 3, 6) - .5; g = fbm(y / 520, x / 1900, 9, 6, True); base = sm(0, 2300, s + 900 * w + 700 * (g - .45)); rise = 620 * base * (.62 + .62 * fbm(y / 3300, x / 3300, 15, 5)) + 260 * sm(2200, 6000, s) * fbm(x / 1700, y / 1700, 19, 6, True); f = (rise + 90 * (fbm(y / 2600, x / 2600, 55, 5) - .5)) / (92 + 46 * (fbm(y / 5200 + 7, x / 5200, 56, 3) - .5)); st = np.floor(f) + sm(.52, .80, f - np.floor(f)); pat = sm(.40, .60, fbm(y / 1500, x / 1500, 57, 5)); H = np.where(s > 0, rise + (st - f) * 92 * (.12 + .55 * pat), 0) + 24 * w * (s > 0)
    H = H * sm(0, 260, s); ax, ay = at(208, 52000); q = np.hypot(x - ax, y - ay); H = np.maximum(H, (3980 * np.maximum(0, 1 - q / 15500) ** 1.55 + 260 * (fbm(x / 1300, y / 1300, 41, 5, True) - .5) * sm(15000, 3000, q)) * (q < 15000))
    near = sm(0, 2600, np.abs(y) - 1500 - 1.4 * np.maximum(0, -x - 200)) * sm(-900, 300, x); H = np.maximum(H, near * (430 * fbm(x / 1500, y / 1500, 61, 6, True) + 180)); return H
def gorge_col(x, y, H, sl):
    n, m = fbm(x / 420, y / 420, 50, 5), fbm(x / 70, y / 70, 60, 4); C = lay(np.full(H.shape + (3,), (.25, .205, .098)), (.155, .150, .070), sm(.35, .6, n)); wood = sm(.46, .56, n * .55 + .3 * m + .14 * sm(150, 480, H) - .10 * sm(.4, .9, sl)); C = lay(C, np.array((.030, .046, .024)) * (.6 + .9 * m)[..., None], wood); C = lay(C, np.array((.120, .098, .080)) * (.6 + .8 * m)[..., None], sm(.80, 1.15, sl + .35 * (m - .5)))
    snow = sm(1500, 2100, H + 500 * (m - .5)); return lay(C, (.86, .89, .94), snow)
# ---------- Dakhla: low desert on both sides of the lagoon, flat-topped hills, pale dunes
def desert(x, y):
    r = np.hypot(x, y); az = np.degrees(np.arctan2(y, x)) % 360; w = fbm(x / 700, y / 700, 3, 6); far = sm(5200, 6800, r + 1200 * (w - .5)); mesa = sm(.50, .57, fbm(x / 1500, y / 1500, 12, 4)); H = far * (10 + 26 * w + 52 * mesa * (.8 + .3 * w)); H = np.maximum(H, sm(.55, .75, fbm(x / 900, y / 900, 25, 4, True)) * 26 * sm(4200, 5200, r) * sm(12000, 8000, r)); return H * (1 - .8 * sm(14, 4, np.abs((az - 262 + 180) % 360 - 180)))
def desert_col(x, y, H, sl):
    n, m = fbm(x / 300, y / 300, 50, 5), fbm(x / 45, y / 45, 60, 4); C = lay(np.full(H.shape + (3,), (.62, .47, .30)), (.72, .59, .41), sm(.35, .65, n)); return lay(C, np.array((.42, .27, .165)) * (.8 + .4 * m)[..., None] * (.9 + .22 * np.sin(H / 3.2))[..., None], sm(.22, .55, sl + .25 * (m - .5)))
LAND = { # terrain, colours, sun (azimuth, elevation), nearest and furthest, haze (metres until two thirds is air)
    'capetown': (table, table_col, (122, 16), 7000, 62000, 30000), 'lemorne': (morne, morne_col, (120, 38), 900, 18000, 15000), 'hoodriver': (gorge, gorge_col, (140, 31), 1300, 70000, 34000), 'dakhla': (desert, desert_col, (110, 42), 3800, 14000, 16000) }
def paint(name, sky, light=1.):
    f, colour, (saz, sel), r0, r1, haze = LAND[name]; im = np.asarray(Image.open(sky).convert('RGB'), float) / 255; Hh, Ww = im.shape[:2]; lin = im ** 2 * 4; SS = 2; W, EYE = Ww * SS, 2.5; R = r0 * (r1 / r0) ** np.linspace(0, 1, 1500); rows = SS * (420 * Hh // 1024); el = ((np.arange(rows) + .5) / (Hh * SS)) ** 2 * np.pi / 2
    az = (np.arange(W) + .5) / W * 2 * np.pi - np.pi; out = np.zeros((rows, W, 3), np.float32); al = np.zeros((rows, W), np.float32); sun = np.array([np.cos(saz * D) * np.cos(sel * D), np.sin(saz * D) * np.cos(sel * D), np.sin(sel * D)]); B = 1024
    for a in range(0, W, B):
        A = az[a:a + B]; x, y = np.cos(A)[:, None] * R, np.sin(A)[:, None] * R; H = f(x, y); E = np.maximum.accumulate(np.arctan2(H - EYE - R ** 2 / (2 * RE), R), 1); idx = np.stack([np.searchsorted(E[k], el) for k in range(len(A))]); hit = (idx < len(R)) & (idx > 0); hit &= np.take_along_axis(H, np.minimum(idx, len(R) - 1), 1) > .5
        k, j = np.nonzero(hit); if_ = idx[k, j]; e0, e1 = E[k, if_ - 1], E[k, if_]; u = np.clip((el[j] - e0) / np.maximum(e1 - e0, 1e-9), 0, 1); r = R[if_ - 1] + (R[if_] - R[if_ - 1]) * u; px, py = np.cos(A[k]) * r, np.sin(A[k]) * r; st = np.maximum(2., r * .0010); h = f(px, py); gx, gy = (f(px + st, py) - f(px - st, py)) / (2 * st), (f(px, py + st) - f(px, py - st)) / (2 * st); sl = np.hypot(gx, gy); nl = np.stack([-gx, -gy, np.ones_like(gx)], 1) / np.sqrt(1 + sl ** 2)[:, None]
        lit = np.clip(nl @ sun, 0, 1)
        for q in (1, 2.2, 4.5, 9, 18, 36, 70): d = st * 2 * q; lit = lit * sm(-.02 * d, .03 * d, h + d * np.tan(sel * D) - f(px + np.cos(saz * D) * d, py + np.sin(saz * D) * d))      # shadows
        c = colour(px, py, h, sl); top = lin[Hh // 3].mean(0); warm = np.array((1, .80, .56)) if sel < 20 else np.array((1, .90, .74)); c = c * (warm * lit[:, None] * 2.6 * light + top * 1.5 * (.55 + .45 * nl[:, 2:3]) + .02); air = 1 - np.exp(-r / haze); col = (A[k] / (2 * np.pi) + .5) * Ww; hz = lin[Hh - 1 - 60 * Hh // 1024][np.clip(col.astype(int), 0, Ww - 1)]
        hz = hz * .55 + hz.mean(1, keepdims=True) * np.array((.36, .44, .54)); out[j, a + k] = c * (1 - air[:, None]) + hz * air[:, None]; al[j, a + k] = 1
    n = rows // SS; o = (out * al[..., None]).reshape(n, SS, Ww, SS, 3).mean((1, 3)); q = al.reshape(n, SS, Ww, SS).mean((1, 3)); low = lin[::-1][:n]; low[:] = low * (1 - q[..., None]) + o; res = np.sqrt(np.clip(lin / 4, 0, 1)); return (np.clip(res, 0, 1) * 255 + .5).astype(np.uint8)
if __name__ == '__main__':
    r = paint(sys.argv[1], sys.argv[2], float(sys.argv[4]) if len(sys.argv) > 4 else 1.); Image.fromarray(r).save(sys.argv[3], **({'quality': 86, 'method': 6} if sys.argv[3].endswith('webp') else {})); print(sys.argv[1], 'ok')
