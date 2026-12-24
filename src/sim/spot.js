// The spot: where the beach is, how deep the water gets and how high the sand rises. The same numbers are in
// render/common.js and render/shore.js as shader code, so what you walk on is what you see. The shore is at +X, downwind.
export const SHORE_X = 430, PERIOD = 4096, WALK = 215;                   // WALK: how far inland you can go
export const shoreLine = z => SHORE_X + 46 * Math.sin(z * .00153398 + 1) + 22 * Math.sin(z * .00460194 + .4) + 7 * Math.sin(z * .0122718);   // repeats every 4096 m
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, fr = x => x - Math.floor(x), mod = (a, n) => a - n * Math.floor(a / n);
const PZ = 170, PE = 1024;                                                // jetties: where the first one is and how far apart
// a sandbar out at sea, one per jetty: BAR.o along from the jetty, BAR.d out from the waterline. It breaks the waves, so the water behind it is flat
export const BAR = { o: -230, d: 118, long: 46, wide: 9, top: .34 };
export const barAt = (x, z) => { const c = PZ + PE * Math.round((z - PZ) / PE), u = (z - c - BAR.o) / BAR.long, v = (shoreLine(z) - x - BAR.d) / BAR.wide; return { u, v, k: Math.exp(-(u * u * u * u) - v * v) }; };
export const depthAt = (x, z) => { const d = shoreLine(z) - x; if (d < 0) return d * .06; const h = 7.5 * (1 - Math.exp(-d * .011)) + d * .004; if (d < 60 || d > 170) return h; return h + (-BAR.top - h) * Math.min(1, barAt(x, z).k * 1.04); };
// flat water between the bar and the beach: 0 none, 1 flat
export const lagoon = (x, z) => { const d = shoreLine(z) - x; if (d < 4 || d > 150) return 0; const u = barAt(x, z).u; return ss(BAR.d + 4, BAR.d - 14, d) * ss(4, 26, d) * ss(1.25, .72, Math.abs(u)); };
// how much of the waves is left in shallow water: 1 out at sea, 0 on the sand
export const waveFade = (x, z) => x < 175 ? 1 : ss(0, 3.2, depthAt(x, z)) * (1 - .90 * lagoon(x, z));
function hh(x, y) { x = fr(x * .1031); y = fr(y * .1030); const k = x * (y + 33.33) + y * (x + 33.33); x += k; y += k; return fr((x + y) * y * 7.13); }
function vz(x, y, n) { const ix = Math.floor(x), iy = Math.floor(y); let u = x - ix, w = y - iy; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w); const a = mod(iy, n), b = mod(iy + 1, n), m = (p, q, t) => p + (q - p) * t; return m(m(hh(ix, a), hh(ix + 1, a), u), m(hh(ix, b), hh(ix + 1, b), u), w); }
function fb(x, y, s) { let v = 0, a = .5, n = PERIOD / s; x /= s; y /= s; for (let i = 0; i < 5; i++) { v += a * vz(x, y, n); x *= 2; y *= 2; n *= 2; a *= .5; } return v; }
// height of the ground: sand above the waterline, seabed (negative) below it
export function ground(x, z) {
  const d = x - shoreLine(z); if (d < 0) return -depthAt(x, z); const q = mod(z, PERIOD);
  let h = Math.min(d * .055, 2.1); if (d > 38) h += ss(38, 75, d) * 2.6 * vz(d / 32, q / 32, 128);
  if (d > 20) { const e = (q - 900) / 330; h += Math.exp(-e * e) * 34 * ss(20, 210, d) * ss(620, 240, d) * (.85 + .25 * vz(d / 64, q / 64, 64)); }
  if (d > 40 && d < 84) { const e = (pierOff(z) - DUNE.at) / DUNE.wide; h += Math.exp(-e * e) * DUNE.high * ss(82, 56, d) * ss(42, 52, d); }   // a dune with a steep side towards the sea
  if (d > 120) h += ss(120, 600, d) * 16 * fb(d + 77, q + 77, 256);
  return h;
}
// Wooden jetties: a ramp up from the sand, a flat deck out over the water and a little kicker at the end to jump from.
export const PIER = { every: PE, first: PZ, half: 1.6, land: 17, sea: -34, high: 2.2 };
export const pierAt = z => PIER.first + PIER.every * Math.round((z - PIER.first) / PIER.every);   // the nearest one along the beach
export const pierHeight = d => PIER.high - ss(6, PIER.land, d) * (PIER.high - .80) + ss(-30.5, PIER.sea, d) * .55;
// along the beach from each jetty: the platform on its side, the trampoline, the rocks and the dune
export const TOWER = { high: 5, from: -30.5, to: -23, side: 4.7, stair: -12.5 }, TRAMP = { z: -15, d: 15, r: 2.0, up: .50 }, DUNE = { at: 62, wide: 17, high: 5.6 };
export const ROCKS = [[-92, 3, 3.6, 1.5], [-94.5, -3, 3.4, 2.1], [-91.5, -9, 3.8, 3.0], [-93.5, -15.5, 3.9, 4.1], [-91.5, -22.5, 4.3, 5.4], [-98, -12, 3, 1.9], [-86.5, -16, 3, 2.4]];   // along, out, radius, height
// things out on the water, measured from the nearest jetty: o along, d out
export const BOAT = { o: 250, d: 82, long: 4.6, wide: 1.55, high: 2.75, hull: 1.05 }, BUOYS = { o: 128, from: 46, step: 11, n: 6, r: .62, high: 1.7 };
// is there something solid here, and how high above the sea does it reach? { h, name }
export function solid(x, z) {
  if (x < 175) return null; const dk = deck(x, z), c = pierAt(z), o = z - c; if (dk > -9) return { h: dk, name: o < -80 ? 'rocks' : o > PIER.half ? 'platform' : 'jetty', deck: true };
  if (Math.abs(o - BOAT.o) < 3) { const bx = shoreLine(c + BOAT.o) - BOAT.d, u = (x - bx) / BOAT.long, w = (o - BOAT.o) / BOAT.wide; if (Math.abs(w) < 1 && Math.abs(u) < 1 && Math.abs(w) < 1.15 - Math.max(0, -u) ** 3) return { h: u > -.25 && u < .45 ? BOAT.high : BOAT.hull, name: 'boat' }; }
  if (Math.abs(o - BUOYS.o) < 1) { const d = shoreLine(c + BUOYS.o) - x, k = Math.round((d - BUOYS.from) / BUOYS.step); if (k >= 0 && k < BUOYS.n && Math.hypot(d - BUOYS.from - k * BUOYS.step, o - BUOYS.o) < BUOYS.r) return { h: BUOYS.high, name: 'buoy' }; }
  return null;
}
// what a jump passes over at this spot
export function below(x, z) { if (x < 175) return null; const s = solid(x, z); if (s && s.name !== 'buoy') return s.name; const c = pierAt(z), o = z - c, d = shoreLine(z) - x; if (Math.abs(o - BUOYS.o) < .7 && d > BUOYS.from - 2 && d < BUOYS.from + BUOYS.step * (BUOYS.n - 1) + 2) return 'buoy line'; return depthAt(x, z) < .15 && d > 60 ? 'sandbar' : null; }
const pierOff = z => z - pierAt(z);
export const inTramp = (x, z) => { const o = pierOff(z) - TRAMP.z; if (Math.abs(o) > TRAMP.r) return false; const zc = z - o; return Math.hypot(o, x - shoreLine(zc) - TRAMP.d) < TRAMP.r; };
export function deck(x, z) {
  if (x < 300) return -99; const c = pierAt(z), o = z - c, d = x - shoreLine(c); let h = -99;
  if (Math.abs(o) <= PIER.half) { if (d <= PIER.land && d >= PIER.sea) h = pierHeight(d); }
  else if (o > 0 && o <= TOWER.side && d < TOWER.stair && d > TOWER.from) { if (d < TOWER.to) h = TOWER.high; else if (o < PIER.half + 1.5) h = PIER.high + (TOWER.stair - d) / (TOWER.stair - TOWER.to) * (TOWER.high - PIER.high); }
  else if (o < -80 && o > -104) { for (const [rz, rd, r, top] of ROCKS) { const q = Math.hypot(o - rz, d - rd) / r; if (q < 1) h = Math.max(h, top * Math.pow(1 - q * q * q, .55) - .4 * (1 - q)); } if (h < .15) h = -99; }
  else if (inTramp(x, z)) h = ground(x, z) + TRAMP.up;
  return h;
}
