// Your best heat at each spot, kept in this browser and ridden again beside you.
// Ten times a second: where you were, the kite, how you leaned and turned. Heights are kept above the water, because the waves are never the same twice.
import { spotId } from './sim/spot.js';
export const RATE = 10, N = 18, MODES = ['ride', 'air', 'crash', 'swim', 'walk'];
const KEY = 'levante-ghost-', b64 = a => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
const un = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Float32Array(u.buffer); };
const A = (a, b, f) => { let d = (b - a) % 6.283185307; if (d > Math.PI) d -= 6.283185307; if (d < -Math.PI) d += 6.283185307; return a + d * f; };
export class Ghost {
  constructor(store) { if (store === undefined) try { store = globalThis.localStorage; } catch { store = null; } this.store = store;   // a browser may forbid even looking
    this.rec = null; this.run = null; }
  // a heat begins: fetch the best one from here, start writing down this one
  start() { this.run = { f: [], marks: [], n: 0 }; this.rec = null; try { const o = JSON.parse(this.store?.getItem(KEY + spotId) || 'null'); if (o?.v === 1 && o.f) { const f = un(o.f); if (f.length >= N * 20 && f.length % N === 0 && f.every(Number.isFinite)) this.rec = { f, marks: o.marks || [], total: o.total || 0 }; } } catch { this.rec = null; } return !!this.rec; }
  // t: seconds since the start, total: points so far
  write(t, S, total) {
    const r = this.run; if (!r) return; if (r.marks.at(-1)?.[1] !== total) r.marks.push([+t.toFixed(1), total]);
    while (r.n / RATE <= t) { r.n++; const m = Math.max(0, MODES.indexOf(S.mode === 'leap' ? 'walk' : S.mode)); r.f.push(S.pos.x, S.pos.y - S.sy, S.pos.z, S.kp.x - S.pos.x, S.kp.y - S.pos.y, S.kp.z - S.pos.z, S.kh.x, S.kh.y, S.kh.z, S.heading, S.roll, S.yaw, S.up.x, S.up.z, m, S.load, S.absorb, S.edge); }
  }
  // it was the best one here: from now on this is the ghost
  keep(total) { const r = this.run; this.run = null; if (!r || r.n < 20) return false; try { this.store.setItem(KEY + spotId, JSON.stringify({ v: 1, total, marks: r.marks, f: b64(new Float32Array(r.f)) })); return true; } catch { return false; } }   // no room left in the browser: no ghost, nothing else lost
  // the points it had by now
  points(t) { let p = 0; for (const [a, s] of this.rec?.marks || []) if (a <= t) p = s; return p; }
  // where it is now
  at(t) {
    const r = this.rec; if (!r) return null; const n = r.f.length / N, k = Math.min(n - 2, Math.max(0, Math.floor(t * RATE))), u = Math.min(1, t * RATE - k), a = k * N, b = a + N, g = i => r.f[a + i], L = i => g(i) + (r.f[b + i] - g(i)) * u; if (t * RATE > n) return null;
    const jump = Math.hypot(r.f[b] - g(0), r.f[b + 2] - g(2)) > 12, M = i => jump ? g(i) : L(i), m = g(14); let t0 = k; while (t0 > 0 && r.f[(t0 - 1) * N + 14] === m && k - t0 < 60) t0--;
    return { mode: MODES[m] || 'ride', modeT: t - t0 / RATE, x: M(0), h: M(1), z: M(2), k: [M(3), M(4), M(5)], kh: [M(6), M(7), M(8)], heading: A(g(9), r.f[b + 9], jump ? 0 : u), roll: M(10), yaw: M(11), up: [M(12), M(13)], load: M(15), absorb: M(16), edge: M(17), vx: jump ? 0 : (r.f[b] - g(0)) * RATE, vy: jump ? 0 : (r.f[b + 1] - g(1)) * RATE, vz: jump ? 0 : (r.f[b + 2] - g(2)) * RATE, rollV: jump ? 0 : (r.f[b + 10] - g(10)) * RATE };
  }
}
