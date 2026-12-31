// The spot: where the beach is, how deep the water gets and how high the sand rises. The numbers come from spots.js, and
// render/common.js and render/shore.js turn the same ones into shader code, so what you walk on is what you see. The shore is at +X, downwind.
import { SPOTS, SPOT0 } from '../spots.js';
export let SPOT = SPOTS[SPOT0], spotId = SPOT0; let H = SPOT.shore, OPEN = H.base - 255;
export const PERIOD = 4096, WALK = 215;                   // WALK: how far inland you can go
let lastZ = NaN, lastX = 0; export const shoreLine = z => { if (z === lastZ) return lastX; let x = H.base; for (let i = 0; i < H.bends.length; i++) { const b = H.bends[i]; x += b[0] * Math.sin(z * b[1] + b[2]); } lastZ = z; return lastX = x; };   // repeats every 4096 m. Often asked several times in a row for the same place
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, fr = x => x - Math.floor(x), mod = (a, n) => a - n * Math.floor(a / n);
const PZ = 170, PE = 1024;                                                // jetties: where the first one is and how far apart
// a sandbar out at sea, one per jetty: BAR.o along from the jetty, BAR.d out from the waterline. It breaks the waves, so the water behind it is flat
export let BAR = SPOT.bar;
// go somewhere else. Everything that reads the spot reads it live; pictures and shaders are made again by a new World
export function setSpot(id) { spotId = Object.hasOwn(SPOTS, id) ? id : SPOT0; SPOT = SPOTS[spotId]; H = SPOT.shore; lastZ = NaN; OPEN = SPOT.isle || SPOT.bed.deep < 4 ? -1e9 : H.base - Math.max(255, SPOT.bar.d + 137, SPOT.barge ? SPOT.barge.d + 60 : 0, SPOT.bridge ? SPOT.bridge.from + SPOT.bridge.step * SPOT.bridge.n + 60 : 0); BAR = SPOT.bar; DUNE.high = SPOT.dune; for (const k in floors) delete floors[k]; return SPOT; }
export const barAt = (x, z) => { const c = PZ + PE * Math.round((z - PZ) / PE), u = (z - c - BAR.o) / BAR.long, v = (shoreLine(z) - x - BAR.d) / BAR.wide; return { u, v, k: Math.exp(-(u * u * u * u) - v * v) }; };
// an island: metres above the sea, below -2 where there is none. Its edge wanders, its top is flat with steps down to the beach
export function isleAt(x, z) { const I = SPOT.isle; if (!I) return -99; const c = PZ + PE * Math.round((z - PZ - I.o) / PE) + I.o, u = (z - c) / I.long, v = (shoreLine(c) - I.d - x) / I.wide, a = Math.atan2(v, u), q = Math.hypot(u, v) * (1 + .10 * Math.sin(a * 3 + 1) + .07 * Math.sin(a * 5 + 2)); if (q > 2) return -99; const sand = 3.2 * Math.exp(-q * q * q * q) - 2.4 * ss(.6, 1.5, q), r = Math.hypot(u * 1.9 + .25, v * 1.7) * (1 + .12 * Math.sin(a * 4)); return sand + (I.high - 1.2) * ss(1, .72, r) * (.9 + .1 * Math.sin(x * .11) * Math.cos(z * .09)); }
const bed = (x, z) => { const d = shoreLine(z) - x; if (d < 0) return d * .06; const b = SPOT.bed, h = b.deep * (1 - Math.exp(-d * b.fall)) + d * b.slope; if (d < BAR.d - 58 || d > BAR.d + 52) return h; return h + (-BAR.top - h) * Math.min(1, barAt(x, z).k * 1.04); };
// flat water between the bar and the beach: 0 none, 1 flat
export const depthAt = (x, z) => { const h = bed(x, z); return SPOT.isle ? Math.min(h, -isleAt(x, z)) : h; };
// dry land or shallow enough to stand, anywhere
export const nearLand = (x, z) => shoreLine(z) - x < 60 || (!!SPOT.isle && isleAt(x, z) > -2);
export const lagoon = (x, z) => { const d = shoreLine(z) - x; if (d < 4 || d > BAR.d + 32) return 0; const u = barAt(x, z).u; return ss(BAR.d + 4, BAR.d - 14, d) * ss(4, 26, d) * ss(1.25, .72, Math.abs(u)) * SPOT.calm; };
// how much of the waves is left in shallow water: 1 out at sea, 0 on the sand
export const waveFade = (x, z) => x < OPEN ? 1 : ss(0, 3.2, depthAt(x, z)) * (1 - .90 * lagoon(x, z)) * (SPOT.reef ? 1 + reefAt(x, z) : 1);
// the swell stands up before it breaks on the reef
const reefAt = (x, z) => { const R = SPOT.reef, d = (shoreLine(z) - x - BAR.d - R.off) / R.wide, u = Math.abs(barAt(x, z).u); return R.grow * Math.exp(-d * d) * ss(1.15, .7, u); };
// a loaded barge goes up the river, slowly, and drags a wake behind it. t: seconds
let NOW = 0; export const tickSpot = t => { NOW = t; };
export function bargeAt(z, t = NOW) { const B = SPOT.barge; if (!B) return null; const c = PZ + PE * Math.round((z - PZ) / PE); return { x: shoreLine(c) - B.d, z: c - PE / 2 + mod(t * B.v + 330, PE), long: B.long, wide: B.wide, high: B.high, v: B.v }; }
export function shipWake(x, z, t) { const b = bargeAt(z, t); if (!b) return 0; const s = b.z + b.long - z, l = Math.abs(x - b.x); if (s < 0 || s > 420 || l > 190) return 0; const p = l - b.wide - .34 * s, fade = ss(0, 16, s) * Math.exp(-s / 190), arm = Math.exp(-p * p / 26) * Math.cos(p * .75), q = s - 2 * b.long; return fade * (1.25 * arm + (q > 0 ? .55 * Math.sin(q * .42) * Math.exp(-q / 70) * ss(14, 5, l) : 0)); }
function hh(x, y) { x = fr(x * .1031); y = fr(y * .1030); const k = x * (y + 33.33) + y * (x + 33.33); x += k; y += k; return fr((x + y) * y * 7.13); }
function vz(x, y, n) { const ix = Math.floor(x), iy = Math.floor(y); let u = x - ix, w = y - iy; u = u * u * (3 - 2 * u); w = w * w * (3 - 2 * w); const a = mod(iy, n), b = mod(iy + 1, n), m = (p, q, t) => p + (q - p) * t; return m(m(hh(ix, a), hh(ix + 1, a), u), m(hh(ix, b), hh(ix + 1, b), u), w); }
function fb(x, y, s) { let v = 0, a = .5, n = PERIOD / s; x /= s; y /= s; for (let i = 0; i < 5; i++) { v += a * vz(x, y, n); x *= 2; y *= 2; n *= 2; a *= .5; } return v; }
// height of the ground: sand above the waterline, seabed (negative) below it
export function ground(x, z) {
  const d = x - shoreLine(z); if (d < 0) return -depthAt(x, z); const q = mod(z, PERIOD);
  let h = Math.min(d * SPOT.beach.rise, SPOT.beach.flat); if (d > 38) h += ss(38, 75, d) * SPOT.rough * vz(d / 32, q / 32, 128);
  if (d > 20) { const e = (q - SPOT.big.z) / SPOT.big.wide; h += Math.exp(-e * e) * SPOT.big.high * ss(20, 210, d) * ss(620, 240, d) * (.85 + .25 * vz(d / 64, q / 64, 64)); }
  if (d > 40 && d < 84) { const e = (pierOff(z) - DUNE.at) / DUNE.wide; h += Math.exp(-e * e) * DUNE.high * ss(82, 56, d) * ss(42, 52, d); }   // a dune with a steep side towards the sea
  if (d > 120) h += ss(120, 600, d) * SPOT.inland * fb(d + 77, q + 77, 256);
  return h;
}
// Wooden jetties: a ramp up from the sand, a flat deck out over the water and a little kicker at the end to jump from.
export const PIER = { every: PE, first: PZ, half: 1.6, land: 17, sea: -34, high: 2.2 };
export const pierAt = z => PIER.first + PIER.every * Math.round((z - PIER.first) / PIER.every);   // the nearest one along the beach
export const pierHeight = d => PIER.high - ss(6, PIER.land, d) * (PIER.high - .80) + ss(-30.5, PIER.sea, d) * .55;
// along the beach from each jetty: the platform on its side, the trampoline, the rocks and the dune
export const TOWER = { high: 5, from: -30.5, to: -23, side: 4.7, stair: -12.5 }, TRAMP = { z: -15, d: 15, r: 2.0, up: .50 }, DUNE = { at: 62, wide: 17, high: SPOT.dune };
export const ROCKS = [[-92, 3, 3.6, 1.5], [-94.5, -3, 3.4, 2.1], [-91.5, -9, 3.8, 3.0], [-93.5, -15.5, 3.9, 4.1], [-91.5, -22.5, 4.3, 5.4], [-98, -12, 3, 1.9], [-86.5, -16, 3, 2.4]];   // along, out, radius, height
// things out on the water, measured from the nearest jetty: o along, d out
export const BOAT = { o: 250, d: 82, long: 4.6, wide: 1.55, high: 2.75, hull: 1.05 }, BUOYS = { o: 128, from: 46, step: 11, n: 6, r: .62, high: 1.7 };
// is there something solid here, and how high above the sea does it reach? { h, name }
export function solid(x, z) {
  if (x < OPEN) return null; const dk = deck(x, z), c = pierAt(z), o = z - c; if (dk > -9) return { h: dk, name: o < -80 ? 'rocks' : o > PIER.half ? 'platform' : 'jetty', deck: true };
  if (Math.abs(o - BOAT.o) < 3) { const bx = shoreLine(c + BOAT.o) - BOAT.d, u = (x - bx) / BOAT.long, w = (o - BOAT.o) / BOAT.wide; if (Math.abs(w) < 1 && Math.abs(u) < 1 && Math.abs(w) < 1.15 - Math.max(0, -u) ** 3) return { h: u > -.25 && u < .45 ? BOAT.high : BOAT.hull, name: 'boat' }; }
  if (SPOT.bridge) { const B = SPOT.bridge, w = Math.abs(o - B.o), d = shoreLine(c + B.o) - x, k = Math.round((d - B.from) / B.step); if (w < B.leg[1] && k >= 0 && k < B.n && Math.abs(d - B.from - k * B.step) < B.leg[0]) return { h: B.high, name: 'bridge' }; }
  if (SPOT.barge) { const b = bargeAt(z); if (Math.abs(x - b.x) < b.wide && Math.abs(z - b.z) < b.long) return { h: b.high, name: 'barge' }; }
  if (Math.abs(o - BUOYS.o) < 1) { const d = shoreLine(c + BUOYS.o) - x, k = Math.round((d - BUOYS.from) / BUOYS.step); if (k >= 0 && k < BUOYS.n && Math.hypot(d - BUOYS.from - k * BUOYS.step, o - BUOYS.o) < BUOYS.r) return { h: BUOYS.high, name: 'buoy' }; }
  return null;
}
// the bridge from below: the road, the beams over it and the two towers. True if there is steel at this point
export function steel(x, y, z) { const B = SPOT.bridge; if (!B || y < B.high - .4) return false; const c = pierAt(z - B.o) + B.o; if (Math.abs(z - c) > 4.5) return false; const d = shoreLine(c) - x; if (d < -28 || d > B.from + B.step * (B.n - 1) + 28) return false; return y < B.high + 6.3 || (y < B.high + 28 && [5, 6].some(k => Math.abs(d - B.from - k * B.step) < 2.4)); }
// how far along the beach the bridge is: metres, with a sign
export const toBridge = z => SPOT.bridge ? pierAt(z - SPOT.bridge.o) + SPOT.bridge.o - z : 1e9;
// what a jump passes over at this spot
export function below(x, z) { if (x < OPEN) return null; const s = solid(x, z); if (s && s.name !== 'buoy') return s.name; const c = pierAt(z), o = z - c, d = shoreLine(z) - x; if (Math.abs(o - BUOYS.o) < .7 && d > BUOYS.from - 2 && d < BUOYS.from + BUOYS.step * (BUOYS.n - 1) + 2) return 'buoy line'; return depthAt(x, z) < .15 && d > 60 ? 'sandbar' : null; }
const pierOff = z => z - pierAt(z);
export const inTramp = (x, z) => { const o = pierOff(z) - TRAMP.z; if (Math.abs(o) > TRAMP.r) return false; const zc = z - o; return Math.hypot(o, x - shoreLine(zc) - TRAMP.d) < TRAMP.r; };
export function deck(x, z) {
  if (x < H.base - 130) return -99; const c = pierAt(z), o = z - c, d = x - shoreLine(c); let h = -99;
  if (Math.abs(o) <= PIER.half) { if (d <= PIER.land && d >= PIER.sea) h = pierHeight(d); }
  else if (o > 0 && o <= TOWER.side && d < TOWER.stair && d > TOWER.from) { if (d < TOWER.to) h = TOWER.high; else if (o < PIER.half + 1.5) h = PIER.high + (TOWER.stair - d) / (TOWER.stair - TOWER.to) * (TOWER.high - PIER.high); }
  else if (o < -80 && o > -104) { for (const [rz, rd, r, top] of ROCKS) { const q = Math.hypot(o - rz, d - rd) / r; if (q < 1) h = Math.max(h, top * Math.pow(1 - q * q * q, .55) - .4 * (1 - q)); } if (h < .15) h = -99; }
  else if (inTramp(x, z)) h = ground(x, z) + TRAMP.up;
  else if (Math.abs(o - SHOP.o) < SHOP.wide + .2 && d > 20) h = shopFloor(x, z);
  return h;
}
// The kite shop beside the beach bar: a room with a wooden floor, open to the sea. o: along from the jetty, d: from the waterline.
// Inside it, u runs inland from the middle of the room and w along the beach
export const SHOP = { o: 26.5, d: 35.2, deep: 2.9, wide: 3.9, door: 2.0, porch: 1.5 }, shopZ = z => pierAt(z) + SHOP.o, floors = {};
export function shopAt(z) { const cz = shopZ(z); return floors[cz] ||= { z: cz, x: shoreLine(cz) + SHOP.d, y: Math.max(...[-1, 0, 1].flatMap(a => [-1, 1].map(b => ground(shoreLine(cz) + SHOP.d + a * SHOP.deep, cz + b * SHOP.wide)))) + .07 }; }
function shopFloor(x, z) { const s = shopAt(z), u = x - s.x, w = Math.abs(z - s.z); if (w > SHOP.wide + .1 || u > SHOP.deep + .1 || u < -SHOP.deep - SHOP.porch) return -99; if (u > -SHOP.deep - .35) return s.y; if (w > SHOP.door + .5) return -99; const k = (u + SHOP.deep + SHOP.porch) / (SHOP.porch - .35), g = ground(s.x - SHOP.deep - SHOP.porch, z); return g + (s.y - g) * k; }
const D = SHOP.deep, W = SHOP.wide, WALLS = [[D, D + .3, -W - .2, W + .2], [-D - .1, D + .3, -W - .2, -W], [-D - .1, D + .3, W, W + .2], [-D - .12, -D + .06, -W - .2, -SHOP.door], [-D - .12, -D + .06, SHOP.door, W + .2], [1.28, D, -.40, 2.68], [-2.4, 2.4, -W, -W + .56], [-2.55, 1.25, W - .32, W], [2.33, D, -3.58, -.4], [.80, 1.16, -.20, .16], [.80, 1.16, 2.12, 2.48], [-2.80, -2.28, -3.3, -2.12], [-2.60, -2.24, 2.22, 2.58], [2.15, D, 3.0, 3.6], [-4.45, -D, 2.70, W + .2], [-4.45, -D, -W - .2, -2.70], [-6.5, -5.7, -4.05, -2.65], [-7.3, -6.6, -3.7, -3.0], [-5.75, -5.45, -5.12, -4.88], [-5.75, -5.45, 4.88, 5.12], [-3.55, -3.25, 4.62, 7.38]], SHUT = [-D - .12, -D + .06, -SHOP.door, SHOP.door];
// where you end up if you walk into its walls, shelves or counter. With a kite in the air the door is as far as you get
export function walls(x, z, open, r = .27) {
  const s = shopAt(z); let u = x - s.x, w = z - s.z; if (u < -D - 4.8 || u > D + 1 || Math.abs(w) > W + 3.6) return null; let hit = null;
  for (const [a, b, c, d] of open ? WALLS : [...WALLS, SHUT]) { const nu = Math.min(b, Math.max(a, u)), nw = Math.min(d, Math.max(c, w)); let du = u - nu, dw = w - nw, l = Math.hypot(du, dw); if (l >= r) continue; hit = true; if (l > 1e-4) { u = nu + du / l * r; w = nw + dw / l * r; } else { const o = [[u - a, -1, 0], [b - u, 1, 0], [w - c, 0, -1], [d - w, 0, 1]].sort((p, q) => p[0] - q[0])[0]; u += o[1] * (o[0] + r); w += o[2] * (o[0] + r); } }
  return hit ? { x: s.x + u, z: s.z + w } : null;
}
export const inShop = (x, z, m = 0) => { const s = shopAt(z), u = x - s.x, w = z - s.z; return Math.abs(u) < D + m && Math.abs(w) < W + m ? { u, w, y: s.y } : null; };
