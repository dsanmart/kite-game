// Remembers the last half minute as plain state snapshots and plays a jump back in slow motion.
import { mix } from './state.js';
export class Replay {
  constructor() { this.f = []; this.ev = []; this.clip = null; }
  clear() { this.f.length = 0; this.ev.length = 0; this.last = null; }
  push(S, evs) { this.f.push(S); for (const e of evs) this.ev.push([S.t, e]); while (this.f.length && S.t - this.f[0].t > 26) this.f.shift(); while (this.ev.length && S.t - this.ev[0][0] > 26) this.ev.shift(); }
  mark(from, to) { this.last = { from: from - .9, to: to + .9, up: from, down: to }; }
  get can() { return !!this.last && this.f.length > 10 && this.f[0].t < this.last.from + .5; }
  start() { this.clip = { ...this.last, t: this.last.from, frames: this.f.filter(s => s.t >= this.last.from - .1 && s.t <= this.last.to + .1), ev: this.ev.filter(e => e[0] >= this.last.from && e[0] <= this.last.to), i: 0, j: 0 }; if (this.clip.frames.length < 5) this.clip = null; return !!this.clip; }
  step(dt) {
    const c = this.clip, F = c.frames, mid = (c.up + c.down) / 2, slow = c.t > c.up - .15 && c.t < c.up + .5 ? .35 : Math.abs(c.t - mid) < .9 ? .32 : c.t > c.down - .5 && c.t < c.down + .5 ? .35 : .75; this.rate = (this.rate ?? .7) + (slow - (this.rate ?? .7)) * (1 - Math.exp(-dt * 5)); c.t += dt * this.rate;
    while (c.i < F.length - 2 && F[c.i + 1].t < c.t) c.i++; const a = F[c.i], b = F[c.i + 1], out = []; while (c.j < c.ev.length && c.ev[c.j][0] <= c.t) out.push(c.ev[c.j++][1]);
    if (c.t >= c.to || c.t >= F[F.length - 1].t) return null; return { S: mix(a, b, Math.min(1, Math.max(0, (c.t - a.t) / Math.max(1e-4, b.t - a.t)))), dt: dt * this.rate, ev: out };
  }
}
