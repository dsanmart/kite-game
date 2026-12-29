"""The hills behind the beach: rain falls on rough ground and carves valleys, then real ground photos are laid on by slope, wetness and height.
   python land.py <dir with Poly Haven photos> <assets dir>     (numpy, scipy and Pillow; no Blender needed)
   Writes hills.webp (height, 12 bits in red and green), hills_normal.jpg (slope and shade) and hills_color.jpg. One tile is 2048 m of coast and 2600 m inland, and repeats along the coast."""
import sys, numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom
PH, OUT = sys.argv[1] + '/', sys.argv[2] + '/'; NZ, ND = 768, 640; LZ, LD = 2048., 2600.; D0 = 150.; rng = np.random.default_rng(12); dz, dd = LZ / NZ, LD / ND
wrap = lambda a, s: gaussian_filter(a, s, mode=('nearest', 'wrap'))
def noise(cz, cd, seed):         # smooth noise, repeats in z. rows: inland distance, columns: along the coast
    g = np.random.default_rng(seed).random((cd + 3, cz)); y = np.linspace(0, cd, ND, endpoint=False); x = np.arange(NZ) / NZ * cz; i, j = y.astype(int), x.astype(int); u, v = y - i, x - j; u, v = u * u * (3 - 2 * u), v * v * (3 - 2 * v); a = lambda p, q: g[(i + p)[:, None], (j + q)[None] % cz]
    return (a(0, 0) * (1 - v) + a(0, 1) * v) * (1 - u)[:, None] + (a(1, 0) * (1 - v) + a(1, 1) * v) * u[:, None]
def fbm(cz, cd, o, seed, ridge=False):
    r, amp = 0, .5
    for k in range(o): n = noise(cz * 2 ** k, cd * 2 ** k, seed + k); r = r + amp * ((1 - np.abs(2 * n - 1)) ** 2 if ridge else n); amp *= .5
    return r
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
D = D0 + np.arange(ND)[:, None] * dd; warp = (fbm(4, 5, 3, 90) - .45) * 520
H = sm(250, 1500, D + warp) * (50 + 300 * fbm(3, 4, 6, 5, True) * (.55 + .75 * noise(2, 2, 40))) + sm(150, 700, D) * 26 * fbm(9, 11, 4, 70) + sm(500, 1100, D + warp * .6) * 70 * noise(5, 6, 33); H *= sm(2750, 2250, D) * .35 + .65
# rain: thousands of drops at a time, each picks up earth where it runs fast and drops it where it slows down
def rain(H, drops, steps, k):
    y, x = rng.random(drops) * (ND - 3) + 1, rng.random(drops) * NZ; vy, vx, sed, w, sp = [np.zeros(drops) for _ in range(5)]; w += 1; ch = np.zeros_like(H)
    for _ in range(steps):
        i, j = y.astype(int), x.astype(int) % NZ; fy, fx = y - i, x - np.floor(x); j1 = (j + 1) % NZ; a, b, c, d = H[i, j], H[i, j1], H[i + 1, j], H[i + 1, j1]; h = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy; gx = ((b - a) * (1 - fy) + (d - c) * fy) / dz; gy = ((c - a) * (1 - fx) + (d - b) * fx) / dd
        vx, vy = vx * .55 - gx, vy * .55 - gy; L = np.hypot(vx, vy) + 1e-6; nx, ny = x + vx / L, np.clip(y + vy / L, 1, ND - 2.01); i2, j2 = ny.astype(int), np.floor(nx).astype(int) % NZ; f2y, f2x = ny - i2, nx - np.floor(nx); jj = (j2 + 1) % NZ; h2 = (H[i2, j2] * (1 - f2x) + H[i2, jj] * f2x) * (1 - f2y) + (H[i2 + 1, j2] * (1 - f2x) + H[i2 + 1, jj] * f2x) * f2y
        dh = h2 - h; cap = np.minimum(np.maximum(-dh, .01) * sp * w * 1.6, 4.); give = np.where(dh > 0, np.minimum(dh, sed), np.where(sed > cap, (sed - cap) * .25, -np.minimum((cap - sed) * k, np.maximum(-dh, 0) * .8))); sed = sed - give; sp = np.sqrt(np.maximum(sp * sp - dh * .35, .04)); sp = np.minimum(sp, 6); w *= .985
        for p, q, m in ((i, j, (1 - fy) * (1 - fx)), (i, j1, (1 - fy) * fx), (i + 1, j, fy * (1 - fx)), (i + 1, j1, fy * fx)): np.add.at(ch, (p, q), give * m)
        x, y = nx, ny
    return H + np.clip(wrap(ch, .45), -.9, .7)                                        # no spot changes much in one shower
for n in range(46):
    H = rain(H, 9000, 70, .22)
    if n % 5 == 4: H = H * .72 + wrap(H, 1.) * .28                                     # loose earth slides
H = np.maximum(H, 0); gz, gd = (np.roll(H, -1, 1) - np.roll(H, 1, 1)) / (2 * dz), np.gradient(H, dd, axis=0); slope = np.hypot(gz, gd)
hollow = wrap(H, 7) - H; hollow2 = wrap(H, 2.2) - H; ao = np.clip(1 - hollow * .030 - hollow2 * .10, .45, 1.25)
print('height', H.max().round(), 'slope 90%', np.percentile(slope, 90).round(2), flush=True)
small = lambda a, h, w: zoom(np.concatenate([a, a[:, :6]], 1), (h / ND, w / NZ), order=1)[:h, :w]; q = np.clip(small(H, 400, 512) / 420, 0, 1) * 4095; q = (np.round(q).astype(np.uint16)) << 4; Image.fromarray(np.stack([(q >> 8).astype(np.uint8), (q & 255).astype(np.uint8), np.zeros_like(q, np.uint8)], 2)).save(OUT + 'hills.webp', lossless=True, method=6)
nz_ = np.stack([-gd, -gz], 2) / np.sqrt(1 + slope ** 2)[..., None]; Image.fromarray((np.clip(np.stack([nz_[..., 0] * .5 + .5, nz_[..., 1] * .5 + .5, ao * .8], 2), 0, 1) * 255).astype(np.uint8)).save(OUT + 'hills_normal.jpg', quality=90)
# ---- colour, about a metre a pixel
CZ, CD = 2048, 1300; up = lambda a: zoom(np.concatenate([a, a[:, :8]], 1), (CD / ND, CZ / NZ), order=1)[:CD, :CZ]; Hc, sl, hl, h2, aoc = up(H), up(slope), up(hollow), up(hollow2), up(ao)
def photo(n, size, tone, mix=.35):       # tiles `size` metres wide, its own colour pulled part of the way to `tone`
    im = np.asarray(Image.open(PH + n + '_diff.jpg').convert('RGB').resize((size, int(size * CD / CZ * LZ / LD) or 1), Image.LANCZOS), np.float32) / 255; h, w = im.shape[:2]; r = int(np.ceil(CD / h)); c = CZ // w if CZ % w == 0 else int(np.ceil(CZ / w)); t = np.tile(im, (r, c, 1))[:CD, :CZ]; m = im.reshape(-1, 3).mean(0); return np.clip(t * (1 - mix) + t / m * np.array(tone) * mix, 0, 1)
n1, n2, n3 = [up(fbm(*a)) for a in ((22, 28, 4, 200), (90, 110, 3, 300), (6, 8, 4, 400))]
grass = photo('withered_grass', 128, (.44, .36, .19), .72) * (1 - n1[..., None] * .35); green = photo('sparse_grass', 128, (.24, .26, .115), .7); earth = photo('dry_ground_01', 128, (.50, .36, .23), .6); rock = photo('aerial_rocks_02', 256, (.34, .305, .25), .82)
lay = lambda A, B, m: A * (1 - m[..., None]) + B * m[..., None]; C = lay(grass, green, sm(.38, .62, n3 + hl * .018 + .10)); C = lay(C, earth, sm(.46, .60, n1 + h2 * -.05) * .55); C = lay(C, rock, sm(.86, 1.20, sl + (n2 - .45) * .55 - hl * .012) * .85)
# bushes: small dark tufts, thick in the hollows where water collects, none on bare rock
seed = np.random.default_rng(3); bush = np.zeros((CD, CZ), np.float32); p = np.clip(.22 + sm(-1.5, 5, hl) * .75 + (n1 - .45) * 1.5, 0, 1) * (sl < 1.1) * (Hc > 3); K = 150000; by, bx = seed.integers(0, CD, K), seed.integers(0, CZ, K); keep = seed.random(K) < p[by, bx]
for y, x, r in zip(by[keep], bx[keep], seed.uniform(.7, 2.3, keep.sum())): R = int(np.ceil(r)); yy, xx = np.mgrid[-R:R + 1, -R:R + 1]; m = np.clip(r + .4 - np.hypot(yy * LD / CD / (LZ / CZ) , xx), 0, 1); np.maximum.at(bush, (np.clip(y + yy, 0, CD - 1), (x + xx) % CZ), m)
lit = np.roll(bush, (1, 1), (0, 1)) - np.roll(bush, (-1, -1), (0, 1)); C = lay(C, np.stack([.105 + .05 * n2 + .05 * lit, .125 + .05 * n2 + .05 * lit, .055 + .02 * n2 + .02 * lit], 2), bush * .92); C *= (1 - .35 * np.roll(bush, (2, -2), (0, 1)) * (1 - bush))[..., None]
C *= np.clip(aoc, .5, 1.15)[..., None]; Image.fromarray((np.clip(C, 0, 1) * 255).astype(np.uint8)).save(OUT + 'hills_color.jpg', quality=88); print('done')
# ---- close-up detail: grey pictures, average .5, without the big light and dark areas that would show the repeat
im = Image.fromarray((np.clip(C, 0, 1) * 255).astype(np.uint8)); im.resize((512, 325), Image.LANCZOS).save(OUT + 'hills_low.jpg', quality=88)
def detail(n, out, size, box=None, soft=.10, gain=1.):
    p = Image.open(PH + n + '_diff.jpg').convert('L'); p = p.crop([int(b * p.width) for b in box]) if box else p; a = np.asarray(p.resize((size, size), Image.LANCZOS), float) / 255
    a = a / gaussian_filter(a, size * soft, mode='wrap')
    if box:                                                                             # a cut-out does not repeat by itself: blend its edges
        k = size // 8; t = np.linspace(0, 1, k)
        for ax in (0, 1): a = np.moveaxis(a, ax, 0); b = a.copy(); b[:k] = a[:k] * t[:, None] + a[-k:][::1] * (1 - t[:, None]); a = np.moveaxis(b[:-k], 0, ax); a = np.asarray(Image.fromarray(a.astype(np.float32)).resize((size, size), Image.LANCZOS))
    a = .5 + (a - a.mean()) * .5 * gain; Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(OUT + out + '.jpg', quality=90)
detail('damp_sand', 'sand', 1024, gain=1.5); detail('withered_grass', 'grass', 512, gain=1.2); detail('old_planks_02', 'wood', 512, (.46, .05, .585, .80), .2, 1.3); detail('reed_roof_04', 'thatch', 512, (.05, .12, .95, .95), .2, 1.1)
