// The big waves. The same list drives the physics here and the vertex shader in render/ocean.js,
// so the board sits exactly on the water you see. World: wind blows towards +X, Y is up.
import { V } from './vec.js';
import { waveFade, SPOT, shipWake } from './spot.js';
const G = 9.81;
function rng(seed) { return () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296; }

export class Waves {
  constructor(size = 1) { this.set(size); }
  set(size) {
    this.size = size;
    const r = rng(7), list = [];
    // two swell trains, then wind sea getting shorter and more spread out
    const spec = SPOT.swell || [[62, .46, .18], [47, .34, -.30], [34, .30, .42], [25, .24, -.12], [19, .19, .62], [14.5, .15, -.55], [11, .115, .2],
      [8.6, .085, -.85], [6.8, .062, .75], [5.4, .046, -.3], [4.3, .034, 1.0], [3.4, .025, -1.05]];
    for (const [L, a, ang] of spec) {
      const k = 2 * Math.PI / L, th = ang * .8;
      list.push({ k, a: a * size, dx: Math.cos(th), dz: Math.sin(th), w: Math.sqrt(G * k), p: r() * 6.283, q: 0 });
    }
    let sum = 0; for (const w of list) sum += w.k * w.a;
    const steep = Math.min(.78, sum) / sum;                       // total steepness below 1 so crests never self-cross
    for (const w of list) { w.q = steep; const wa = w.k * w.a; w.sx = w.q * w.a * w.dx; w.sz = w.q * w.a * w.dz; w.aw = w.a * w.w; w.ax = w.a * w.w * w.dx; w.az = w.a * w.w * w.dz; w.nx = w.dx * wa; w.nz = w.dz * wa; w.ny = w.q * wa; }
    this.list = list;
  }
  // displaced point for the flat grid point (gx,gz)
  // maxK: leave out waves shorter than this, which is what the body feels once the knees have taken up the chop
  displace(gx, gz, t, maxK = 9) {
    let x = 0, y = 0, z = 0; const f0 = waveFade(gx, gz); if (!f0) return V(gx, 0, gz);
    for (const w of this.list) { if (w.k > maxK) break;
      const f = w.k * (w.dx * gx + w.dz * gz) - w.w * t + w.p, c = Math.cos(f), s = Math.sin(f);
      x -= w.q * w.a * w.dx * s; z -= w.q * w.a * w.dz * s; y += w.a * c;
    }
    const f1 = Math.min(1, f0); return V(gx + x * f1, y * f0 + (SPOT.barge ? shipWake(gx, gz, t) : 0), gz + z * f1);
  }
  // water surface at a world position: height, normal and vertical speed
  at(x, z, t, out = {}, maxK = 9) {
    const L = this.list, N = L.length; let gx = x, gz = z;
    // which flat point ends up here? Only the sideways push is needed for that, so this is displace() without the height
    for (let i = 0; i < 3; i++) { const f0 = waveFade(gx, gz); let dx = gx, dz = gz; if (f0) { let px = 0, pz = 0; for (let j = 0; j < N; j++) { const w = L[j]; if (w.k > maxK) break; const s = Math.sin(w.k * (w.dx * gx + w.dz * gz) - w.w * t + w.p); px -= w.sx * s; pz -= w.sz * s; } const f1 = Math.min(1, f0); dx = gx + px * f1; dz = gz + pz * f1; } gx += x - dx; gz += z - dz; }
    let y = 0, nx = 0, nz = 0, ny = 1, vy = 0, vx = 0, vz = 0;
    for (let j = 0; j < N; j++) { const w = L[j]; if (w.k > maxK) break;
      const f = w.k * (w.dx * gx + w.dz * gz) - w.w * t + w.p, c = Math.cos(f), s = Math.sin(f);
      y += w.a * c; vy += w.aw * s; vx += w.ax * c; vz += w.az * c; nx += w.nx * s; nz += w.nz * s; ny -= w.ny * c;
    }
    const f0 = waveFade(gx, gz); if (f0 !== 1) { y *= f0; vy *= f0; vx *= f0; vz *= f0; nx *= f0; nz *= f0; ny = 1 + (ny - 1) * f0; }
    if (SPOT.barge) { const h = shipWake(gx, gz, t); if (h) { const e = .4, hx = (shipWake(gx + e, gz, t) - h) / e, hz = (shipWake(gx, gz + e, t) - h) / e; y += h; nx -= hx; nz -= hz; vy -= hz * SPOT.barge.v; } }
    const l = Math.hypot(nx, ny, nz);
    out.y = y; out.vy = vy; out.vx = vx; out.vz = vz; out.n = V(nx / l, ny / l, nz / l);
    return out;
  }
}
