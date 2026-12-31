// Directs the kite moves animated in Blender: decides which one plays, lets them overlap (head, then shoulders, then hips,
// then board) and passes everything through springs, so one move always grows out of the last.
import { CHANNELS, MOVES } from '../../assets/moves.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, TAU = Math.PI * 2, N = CHANNELS.length, I = Object.fromEntries(CHANNELS.map((c, i) => [c, i]));
// how quickly each part follows: legs react first, head and shoulders lead rotations, the free arm is loosest
const SPEED = { d: 24, hx: 12, hz: 13, pp: 13, pr: 12, py: 11, sf: 11, ss: 9.5, st: 10, hn: 9, ht: 9.5, bp: 13, br: 12, by: 11, kn: 12, pull: 10, ax: 10, ay: 10.5, az: 9.5, aw: 11, bw: 11, sh: 14, fi: 16 }, W = CHANNELS.map(c => SPEED[c]);
// how much each part swings past before it settles: the looser, the lower
const LOOSE = { d: 1, bp: .86, br: .86, by: .86, kn: .9, pull: .95, aw: 1, bw: 1, sh: 1, fi: 1, ax: .62, ay: .60, az: .60, ss: .66, st: .66, sf: .72, hn: .64, ht: .66 }, Z = CHANNELS.map(c => LOOSE[c] ?? .78);
export const secs = n => MOVES[n].k.length / 30;
function at(n, t, out) { const m = MOVES[n], L = m.k.length; let f = t * 30; f = m.loop ? ((f % L) + L) % L : clamp(f, 0, L - 1); const i = Math.floor(f), a = m.k[i], b = m.k[m.loop ? (i + 1) % L : Math.min(L - 1, i + 1)], u = f - i; for (let k = 0; k < N; k++) out[k] = a[k] + (b[k] - a[k]) * u; return out; }
export class Moves {
  constructor() { this.x = new Float64Array(N); this.v = new Float64Array(N); this.goal = new Float64Array(N); this.a = new Float64Array(N); this.K = {}; this.reset(); }
  reset() { this.T = {}; this.mode = null; this.w = {}; this.ready = false; this.side = 0; this.calm = 0; this.solo = null; this.nth = 0; this.hv = 0; this.lh = null; this.amp = 0; this.now = ''; at('cruise', 0, this.x); this.v.fill(0); }
  // seconds since something started; starts again when it has been off
  since(k, on, dt) { if (!on) { this.T[k] = null; return 0; } return this.T[k] = this.T[k] == null ? 0 : this.T[k] + dt; }
  ease(k, to, r, dt) { return this.w[k] = (this.w[k] || 0) + (to - (this.w[k] || 0)) * (1 - Math.exp(-r * dt)); }
  mix(n, t, w, turn = 1) { if (w < .004) return; at(n, t, this.a); if (w > .5) this.now = n; if (turn !== 1) for (const c of ['st', 'ht', 'py', 'ss']) this.a[I[c]] *= turn; const g = this.goal, a = this.a; for (let k = 0; k < N; k++) g[k] += (a[k] - g[k]) * w; }
  // S: state, m: +1 when the nose is on the rider's left
  update(S, dt, m) {
    const t = S.t, air = S.mode === 'air', ride = S.mode === 'ride', was = this.mode, W1 = this.w; if (S.mode !== was) { this.mode = S.mode; if (ride && was === 'air') { this.amp = clamp((S.absorb || .2) * 1.25, .18, 1); this.T.land = 0; } if (ride && was === 'swim') this.T.rise = 0; if (air) this.T.up = 0; }
    const g = this.goal;
    if (ride || S.mode === 'walk') {
      at('cruise', t, g); this.now = 'cruise'; const e = this.ease('edge', sm(.48, .95, S.edge), 6, dt), f = this.ease('flat', sm(.44, .14, S.edge), 5, dt); this.mix('edge', t, e); this.mix('flat', t, f);
      const lt = this.since('load', S.load > .01, dt); this.mix('load', Math.max(lt * .9, S.load * 1.1), this.ease('load', S.load > .01 ? 1 : 0, S.load > .01 ? 13 : 30, dt));
      // turning round
      const sd = Math.sign(Math.sin(S.heading)) || 1; if (this.side && sd !== this.side && S.speed < 6) this.T.swing = 0; this.side = sd; const slow = S.turning && S.speed < 7.5 && this.T.swing == null, st = this.since('slide', slow, dt); this.mix('slide', st, this.ease('slide', slow ? 1 : 0, 7, dt));
      for (const [k, n] of [['swing', 'swing'], ['rise', 'rise'], ['land', 'absorb']]) if (this.T[k] != null) { const T = this.T[k] += dt, L = secs(n); this.mix(n, T, (k === 'land' ? Math.pow(this.amp, .7) : 1) * sm(L, L - .22, T)); if (T > L) this.T[k] = null; }
      // leaning into a turn, shoulders first
      { let dh = this.lh == null ? 0 : S.heading - this.lh; dh -= Math.round(dh / TAU) * TAU; this.lh = S.heading; this.hv += (clamp(dh / Math.max(dt, .004), -1.6, 1.6) - this.hv) * (1 - Math.exp(-dt * 6)); const q = this.hv * sm(2, 7, S.speed); g[I.st] -= q * 15 * m; g[I.ht] -= q * 16 * m; g[I.ss] += q * 7 * m; g[I.d] -= Math.abs(q) * .035; }
      // nothing much to do for a few seconds: one hand comes off the bar
      if (ride) { const easy = S.speed > 5 && Math.abs(S.steer) < .32 && S.load < .01 && !S.turning && S.edge < .97 && !(S.stumble > .02) && this.T.land == null && !S.cheer && !(S.drag > .05) && !(S.shaka > .05); this.calm = easy ? this.calm + dt : 0; if (this.calm > 3.2 && !this.solo) { this.solo = ['hang', 'flick', 'wing'][this.nth++ % 3]; this.T.solo = 0; } if (this.solo) { const T = this.T.solo += dt, L = this.solo === 'flick' ? secs('flick') : 5.5, w = this.ease('solo', easy && T < L - .3 ? 1 : 0, easy ? 5 : 16, dt); this.mix(this.solo, T, w); if (T > .4 && w < .02) { this.solo = null; this.calm = -2.5; } } }
      this.mix('soul', t, this.ease('soul', S.drag || 0, 7, dt)); const sk = this.ease('shaka', S.shaka > .02 ? 1 : 0, 10, dt); this.mix('shaka', t, sk);
      if (ride && S.cheer && MOVES[S.cheer] && !S.unhooked) { const T = S.cheerT, L = secs(S.cheer); this.mix(S.cheer, T, sm(0, .16, T) * sm(L, L - .4, T) * (1 - sm(0, .15, S.load)) * (1 - (S.drag || 0))); }
      const ws = this.since('wob', S.stumble > .02, dt); this.mix('wobble', ws, sm(0, .25, S.stumble || 0));
    } else if (air) {
      const T = this.T.up = (this.T.up ?? 0) + dt, big = S.popped ? 'pop' : 'lift'; at('float', t, g); this.now = 'float'; if (T <= dt * 1.5) { this.sig = ['floatOne', 'floatPoke', 'floatLay'][this.nair = ((this.nair ?? -1) + 1) % 3]; } this.mix(this.sig || 'floatOne', T, this.ease('sig', T > .45 && S.clear > 2.2 && S.tta > .95 && !S.pass && !(S.boardOff > .02) ? .92 : 0, S.tta > .95 ? 4.5 : 9, dt)); this.mix(big, T, sm(.82, .5, T));
      const con = this.ease('contra', S.yawRate * S.side > 1.2 && T > .8 ? 1 : 0, S.yawRate * S.side > 1.2 ? 8 : 2.5, dt), pull = this.ease('yank', T > .3 ? sm(1800, 3300, S.tension) : 0, 6, dt), yt = this.since('yank', pull > .15, dt); this.mix('yank', yt, pull * .85 * (1 - con)); this.mix('contra', this.since('con', con > .1, dt), con * (.72 + .25 * pull));
      // rolls: throw, tuck, and open up when the turn is nearly done
      const rv = S.rollV || 0, turned = Math.abs(S.roll) > .12, dir = Math.abs(rv) > .4 ? Math.sign(rv) : this.rd || 1; this.rd = dir; const left = ((-dir * S.roll) % TAU + TAU) % TAU, on = S.rollIn || (Math.abs(rv) > .9 && turned && left > .12), rw = this.ease('roll', S.rollIn ? 1 : on ? sm(.35, 2.1, left) : 0, S.rollIn ? 22 : 9, dt), rt = this.since('roll', on, dt); if (on && rt < .02) this.late = S.vel.y < -1.5; if (this.late && dir < 0) this.mix('late', rt, rw); else if (rt < .46) this.mix(dir < 0 ? 'throwBack' : 'throwFront', rt, rw); else this.mix(dir < 0 ? 'tuckBack' : 'tuckFront', rt, rw);
      const yv = S.yawV || 0, yon = S.yawIn || Math.abs(yv) > 1.3, yw = this.ease('spin', S.yawIn ? 1 : yon ? sm(.8, 3.5, Math.abs(yv)) : 0, S.yawIn ? 20 : 8, dt), yt2 = this.since('spin', yon, dt); this.mix('spin', yt2, yw * (1 - rw), -(Math.sign(yv) || 1) * m);
      const reach = this.ease('spot', S.vel.y < -.8 ? sm(.85, .30, S.tta) : 0, 12, dt) * (1 - rw) * (1 - yw * .7); this.mix('spot', .55 * sm(.9, .12, S.tta), reach); if (S.legs > .02) { g[I.d] += (.80 - g[I.d]) * .7 * S.legs * (1 - rw); }
      const gn = S.grab, gt = this.since('grab', !!gn, dt); if (gn) { if (this.gn !== gn && this.gn) this.T.grab = .12; this.gn = gn; } const gw = this.ease('grab', gn ? 1 : 0, gn ? 14 : 9, dt); if (this.gn && MOVES[this.gn]) this.mix(this.gn, gn ? gt : (this.gl ?? .4), gw); if (gn) this.gl = gt; else if (gw < .02) this.gn = null;
      const off = S.boardOff || 0, ot = this.since('off', off > .02, dt); const os = this.ease('offs', off > .5 && Math.abs(yv) > 1.2 ? 1 : 0, 9, dt), ost = this.since('offs', os > .05, dt); this.mix('boardOff', ot, sm(0, .5, off)); this.mix('offSpin', ost, sm(0, .5, off) * os, (Math.sign(yv) || 1) * -m);
      if (S.pass > 0) this.mix('pass', S.pass * secs('pass'), sm(0, .10, S.pass) * sm(1, .90, S.pass), -S.passDir * m);
    } else { at('swim', t, g); this.now = 'swim'; if (S.mode === 'crash') { g[I.d] = .62 + .12 * Math.sin(t * 9); g[I.sf] = 18 + 20 * Math.sin(t * 7.3); g[I.ss] = 16 * Math.sin(t * 5.1); g[I.st] = 22 * Math.sin(t * 6.2); g[I.kn] = .7 + .25 * Math.sin(t * 8.1); } }
    // unhooked, the hands are all that holds the kite: whatever else is going on, they stay on the bar
    if (S.unhooked) { g[I.aw] = g[I.bw] = g[I.sh] = g[I.fi] = 0; this.solo = null; this.calm = 0; }
    if (!this.ready) { this.x.set(g); this.ready = true; }
    // springs: no overshoot on the legs, a touch on everything loose
    const h = Math.min(dt, .05), pop = air && (this.T.up ?? 9) < .3 || this.T.land != null && this.T.land < .3 ? 1.7 : 1; for (let k = 0; k < N; k++) { const w = W[k] * pop, z = Z[k], n = Math.max(1, Math.ceil(h * w * 2)), q = h / n; for (let i = 0; i < n; i++) { this.v[k] += ((g[k] - this.x[k]) * w * w - 2 * z * w * this.v[k]) * q; this.x[k] += this.v[k] * q; } }
    const K = this.K; for (let k = 0; k < N; k++) K[CHANNELS[k]] = this.x[k]; for (const c of ['hx', 'pr', 'py', 'ss', 'st', 'ht', 'br', 'by']) K[c] *= m; return K;
  }
}
