// People on the beach notice you. They look at you, greet you, step out of the way, stumble if you run into them, clasp your hand and talk.
// A meeting is a little scene with a clock: you walk to the mark, they turn to you, and only then does it start.
import { shoreLine, pierAt, deck, ground, walls, spotId, SPOT } from './sim/spot.js';
import { HELLO, FROM, touching, apart, beside, hello, move, moveSecs, drift, add, line } from './render/greet.js';
import { FOLK, LOCAL, RIDER, voiceOf, keeperOf, moodOf } from './lines.js';
const NAMES = ['ana', 'leo', 'mara', 'tom'], $ = id => document.getElementById(id), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }, pick = (a, r) => a[Math.floor(r * a.length) % a.length];
const { hi: HI, dodge: DODGE, bump: BUMP, sand: SAND, talk: TALK, sitting: SITTING, bar: BAR } = FOLK;
// what only makes sense in Tarifa stays there
const local = a => spotId === 'tarifa' ? a : a.filter(t => !/Hola|Buenas|Vamos|Eso es|Levante/.test(t));
const low = f => f.kind === 'lie' || f.kind === 'stool' || f.kind === 'sit' && !f.up, upright = f => !low(f) && f.kind !== 'swim', REACH = .60;
// a hand up and a small wave, out of a longer one
const WAVE = t => t < .36 ? .14 + t * .95 : .48 + .20 * (1 - Math.cos((t - .36) * 9.5));
export class Social {
  constructor(goals, sound) { this.goals = goals; this.sound = sound; this.reset(); }
  reset() { this.t = 0; this.line = null; this.who = null; this.still = 0; this.off = null; this.end(); this.show(''); this.words(null); this.hello = -99; }
  show(k, t = '') { const s = k + '|' + t; if (this.shown === s) return; this.shown = s; $('act').classList.toggle('on', !!k); if (k) { $('actk').textContent = k; $('actt').textContent = t; } }
  say(f, text, secs = 2.4) { const d = this.sound.speak?.(f.voice || NAMES[f.m], text, { x: f.x, y: f.y + 1.6, z: f.z }, .94 + .12 * h(f.seed, 17), f) || 0; this.line = { f, text, until: this.t + Math.max(secs, d + .5) }; return d || .9 + text.length * .055; }
  // you say something back. It counts as your words even when there is no sound yet
  mine(text) { const d = this.sound.speak?.('rider', text, null, 1, 'rider', .8) || 0; this.line = { me: true, text, until: this.t + Math.max(1.1, d + .35) }; return d || .7 + text.length * .05; }
  // what they can say to you: nobody praises a board that is not there
  hi() { const S = this.S, g = S?.gear, board = !g || Math.hypot(g.x - S.pos.x, g.z - S.pos.z) < 4; return local(HI).filter(x => board || !/board/.test(x)); }
  st(f) { return f.st ||= { ox: 0, oz: 0, vx: 0, vz: 0, tx: 0, tz: 0, met: -99, dodge: -99, seen: 0, busy: false, face: null, look: null, cues: null, t0: 0, deal: null, mv: null, hi: -999, lost: 0, go: 1 }; }
  free(f) { const s = this.st(f); s.busy = false; s.face = null; s.deal = null; s.mv = null; s.rush = 0; s.watch = false; s.held = this.t + .5; }
  gesture(f, ...cues) { const s = this.st(f); s.cues = cues; s.t0 = this.t; }
  // the first time you clasp hands and end up talking. If you are running, or have just greeted them, a nod does and you do not even stop
  verb(f, S = this.S) {
    const s = this.st(f), v = Math.abs(S?.walkV || 0), on = !!S?.gear && !f.carry && upright(f) && !f.flies && s.act !== 'fly'; if (f.kind === 'swim' || f.kind === 'ball') return null; const hurry = v > 2.8 && this.sim?.runT > 0; if (v > 1 && (hurry || this.t - s.hi < 90 || !on || /sip|film/.test(f.clip || '')) && upright(f)) return this.t - (s.nodded ?? -99) > 6 ? 'Say hi' : null;
    return on && this.t - s.hi > 90 && !/sip|film/.test(f.clip || '') ? 'Say hello' : 'Talk';
  }
  // lips move with the voice
  lips(S, beach) { this.paco = (beach.folk || []).find(f => f.keeper && Math.abs(f.z - S.pos.z) < 400); for (const f of beach.folk || []) { const n = f === this.paco && this.sound.who?.has(voiceOf(SPOT.keeper)) ? voiceOf(SPOT.keeper) : f; if (f.mouth || this.sound.who?.has(n)) f.mouth = this.sound.mouth(n); } }
  frame(S, sim, beach, dt) {
    this.t = S.t; const t = S.t, foot = S.mode === 'walk' || S.mode === 'leap', me = S.pos, V = S.vel, walking = S.mode === 'walk', far = 2.4 + .75 * Math.max(0, Math.abs(S.walkV || 0) - 1); this.beach = beach; this.sim = sim; this.S = S; this.who = null; let best = far; if (this.line && (t > this.line.until || t < this.line.until - 12)) this.line = null;
    const eye = beach.eye || me, folk = (beach.folk || []).filter(f => beach.live.has(f.key) && !f.keeper); this.shopAt = this.where?.(S) || null; let see = null, seeD = 3.4;
    for (const f of folk) {
      const dx = f.x - me.x, dz = f.z - me.z, d = Math.hypot(dx, dz), s = this.st(f), mine = this.scene?.f === f; if (s.held > t + 9 || s.held < t - 60) s.held = 0;
      this.move(f, s, dt, t); if (d > 9) s.rest = null; if (d > 30) { s.ox = s.oz = s.tx = s.tz = 0; s.seen = 0; } if (d > 9 || !foot) { if (!mine) s.look = null; continue; }
      const on = Math.abs((S.gy || 0) - f.y) < 1.2, closing = (V.x * dx + V.z * dz) / Math.max(.2, d), up = upright(f), dir = s.go > .5 && f.go > .2 ? f.yaw : null; if (!on) continue;
      if (this.scene && !mine && up && d < .62) { const k = (.62 - d) / Math.max(.05, d) * Math.min(1, dt * 7); s.ox += dx * k; s.oz += dz * k; s.tx += dx * k; s.tz += dz * k; }   // room for you next to the one you talk to
      // eyes first: they notice you a few steps away if you come into view, and let go a moment after you have passed
      const front = Math.cos(wrap(Math.atan2(-dz, -dx) - f.yaw)), sees = (d < (s.look ? 5.6 : 4.8) || d < 8 && closing > .8 && (d - .5) / closing < 2.3) && (front > -.35 || d < 1.6 || s.look && d < 2.2) && f.kind !== 'lie' && !(t > s.bored && t < s.bored + 16 && closing < .5); if (sees) s.held = Math.max(s.held || 0, t + .5); if (!mine) { s.look = sees || t < s.held ? eye : null; if (!s.busy && s.face != null && (s.part ? t > s.part || t < s.part - 5 : !s.look)) { s.face = null; s.part = 0; } if (s.rest != null && (d > 6 || t < s.held - 30)) s.rest = null; } s.seen = s.look ? s.seen + dt : 0;
      if (s.look && f.eye && up && d < seeD && s.seen > .25 && s.seen < 2.2 && t - s.met < 3) { seeD = d; see = f.eye; }
      const l = Math.hypot(V.x, V.z), miss = l > .1 ? (V.x * dz - V.z * dx) / l : 0, tta = closing > .1 ? (d - .5) / closing : 9;   // how far to the side you would pass, and when
      const reach = REACH + (up ? .040 * Math.max(0, closing - 1.5) : 0); if (walking && !mine && !S.act && up && closing > 2.6 && (d - reach) / closing < .17 && Math.abs(miss) < .42 && !s.watch && !(this.way?.R && this.way.f === f) && t - (s.hurt ?? -9) > 1.2) { sim.brace(); this.push = { f, t, hit: 0 }; } if (walking && !mine && !S.act && up && d < reach) this.touchy(f, s, S, sim, d, dx, dz, closing, up, t, reach); else if (walking && low(f) && d < 1.9 && this.shins(f, S, sim)) { if (l > 1.2 && t - s.dodge > 5) { s.dodge = t; this.say(f, pick(SAND, h(t, 2))); } }
      else if (walking && !mine && up && !s.busy && closing > 2 && tta < 1.35 && Math.abs(miss) < .75 && t - s.dodge > 3.5) {   // out of the way, most of the time: they look up first, then one real step
        s.look = eye; s.held = t + 1.2; if (tta < .95 && t - (s.slow ?? -9) > 2) { s.slow = t; if (h(f.seed, Math.floor(t)) < .8) { s.dodge = t; const c = Math.sign(miss) || 1, k = .78 - Math.min(.5, Math.abs(miss)) * .5; this.aside(f, s, -V.z / l * c * k, V.x / l * c * k, 2.1); s.face = Math.atan2(-dz, -dx); s.until = t + 1.5; s.watch = true; s.busy = true; this.say(f, pick(DODGE, h(t, 3)), 1.4); } }
      } else if (walking && !mine && !this.scene && !s.busy && (closing > .5 && tta > .35 ? s.seen > .12 && tta < 1.7 || s.seen > .5 && d < 3.3 : l < 1.2 && s.seen > .5 && d < 3.3) && closing < 6.5 && t - s.met > 50 && t - this.hello > 2.6 && f.kind !== 'ball' && f.kind !== 'swim' && f.kind !== 'lie') { s.met = t; if (h(f.seed, 8) < .8) this.greet(f, s, S, t, up, dx, dz); }
      if (s.watch) s.face = Math.atan2(-dz, -dx);
      if (f.go > .5 && !s.busy && l < 1.2) { const g = this.scene && !mine ? this.scene.f : null, qx = g ? (dx + f.x - g.x) / 2 : dx, qz = g ? (dz + f.z - g.z) / 2 : dz, fx = Math.cos(f.yaw), fz = Math.sin(f.yaw), on = -(qx * fx + qz * fz), to = qx * fz - qz * fx, need = (g ? 1.75 : .85) - Math.abs(to); if (on > (g ? -.6 : .2) && on < (g ? 5.5 : 3) && need > .05) { const c = (to > 0 ? 1 : -1) * dt * (g ? 2 : 1.6) * Math.min(1, need * 3); s.tx += fz * c; s.tz -= fx * c; } }   // whoever walks goes round you, and round the two of you while you talk
      if (s.until && t > s.until) { s.until = 0; if (!mine) this.free(f); }
      const ahead = (Math.cos(S.heading) * dx + Math.sin(S.heading) * dz) / Math.max(.2, d); if (walking && d < best && ahead > .1 && !this.scene && this.verb(f)) { best = d; this.who = f; }
    }
    if (this.world?.rig) { this.world.rig.crowd = this.paco ? [...folk, this.paco] : folk; if ((this.shadeT ?? -9) < t - .5 || this.shadeT > t) { this.shadeT = t; const b = Math.round(me.z / 46); this.world.rig.shades = [-1, 0, 1].flatMap(k => beach.slot(b + k).props).filter(q => q[0] === 'par').map(q => q[1]); } } this.apart(folk, dt); if (this.scene) this.play(S, sim, eye, dt); this.steer(S, sim); this.board(S, sim); this.hands2(S); this.buying = false; this.moves(S); this.signal(S); if (S.act?.spot) this.gearing(S, S.act); const R = this.world?.rider; if (R) { R.see = this.scene ? null : this.push ? this.push.f.eye : this.greeted && this.t < this.greeted.until ? this.greeted.f.eye : see; for (const x of R.motion?.hits?.splice(0) || []) if (x.puff) { if (!S.deck && S.gy > .02 && S.mode === 'walk') { beach.puff?.({ x: me.x + Math.cos(S.heading) * .25, y: S.gy, z: me.z + Math.sin(S.heading) * .25 }, { x: Math.cos(S.heading), z: Math.sin(S.heading) }, x.puff); this.sound.foot?.('sand', 1); } } else if (x.rung) this.sound.rung?.(x.hand); else if (x.deck) this.sound.foot?.('wood', .7); else if (S.mode === 'walk' && x.d > .10) this.sound.foot?.(S.deck ? 'wood' : S.gy < -.02 ? 'water' : 'sand', clamp(.18 + .5 * x.d, .2, .5)); }
    this.keeper(S, sim, eye); this.ball(S, beach, dt, folk); this.jumps(S, beach); this.prompt(S, sim, dt); this.words(S);
  }
  // where they are pushed or step to, away from where they belong. A knock is a speed that dies out, a step is a place to go to
  move(f, s, dt) {
    const K = 30, C = 11, k = Math.exp(-dt * 4.2); s.wx ||= 0; s.wz ||= 0; const most = s.rush || 1.5; let vx = (s.tx - s.ox) * 5.5, vz = (s.tz - s.oz) * 5.5; const l = Math.hypot(vx, vz); if (l > most) { vx *= most / l; vz *= most / l; } const e = 1 - Math.exp(-dt * 12); s.wx += (vx - s.wx) * e; s.wz += (vz - s.wz) * e; s.ox += (s.wx + s.vx) * dt; s.oz += (s.wz + s.vz) * dt; s.tx += s.vx * dt; s.tz += s.vz * dt; s.vx *= k; s.vz *= k;
    if (f.path && !s.busy && !s.until) { const q = Math.exp(-dt * .35); s.tx *= q; s.tz *= q; if (Math.hypot(s.tx, s.tz) < .02) s.tx = s.tz = 0; }
  }
  aside(f, s, x, z, rush = 1.5) { s.tx = s.ox + x; s.tz = s.oz + z; s.rush = rush; }
  // nobody walks through anybody
  apart(folk, dt) { for (let i = 0; i < folk.length; i++) for (let j = i + 1; j < folk.length; j++) { const a = folk[i], b = folk[j]; if (a.kind === 'swim' || b.kind === 'swim' || a.kind === 'ball' && b.kind === 'ball') continue; const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), r = low(a) || low(b) ? .95 : .62; if (d > r || d < .01) continue; const k = (r - d) / d * Math.min(1, dt * 7), A = this.st(a), B = this.st(b), wa = low(a) || a.mate ? 0 : 1, wb = low(b) || b.mate ? 0 : 1; if (wa) { A.ox -= dx * k; A.oz -= dz * k; A.tx -= dx * k; A.tz -= dz * k; } if (wb) { B.ox += dx * k; B.oz += dz * k; B.tx += dx * k; B.tz += dz * k; } } }
  // people are solid. Walk into them and they give a little; run into them and they lose their balance, and so do you
  touchy(f, s, S, sim, d, dx, dz, closing, up, t, reach) {
    const n = Math.max(.05, d), ux = dx / n, uz = dz / n, V = S.vel, R = this.world?.rider?.motion, greet = this.way?.R && this.way.f === f; if (greet) { /* a greeting in passing: he has made room, nobody is knocked */ } else if (closing > 2.1 && up && !(t - (s.hurt ?? -9) < 1.2)) {
      const v = Math.min(5.6, Math.hypot(V.x, V.z)), side = Math.sign(V.x * uz - V.z * ux) || 1; s.vx = ux * v * .62 + V.x * .12; s.vz = uz * v * .62 + V.z * .12; s.rush = 2.4; s.hurt = t; s.watch = false; sim.brace(.5); this.push = { f, t: this.push?.f === f ? this.push.t : t - .10, hit: t }; this.goRound(f, side); s.busy = true; s.until = t + 2.6; s.look = this.beach.eye; s.held = t + 2.8; s.face = null; this.gesture(f, [0, 'jolt', { x: ux * .9, z: uz * .9 }], [.45, 'shrug', { w: .9, secs: .9 }]); if (R) { R.lagV.x -= ux * 1.0 + uz * side * .3; R.lagV.z -= uz * 1.0 - ux * side * .3; }
      setLater(this, .28, () => { this.say(f, pick(BUMP, h(t, 1))); s.face = Math.atan2(S.pos.z - f.z, S.pos.x - f.x); }); s.dodge = t; this.sound.hit(.16, 0);
    } else if (closing > .4 && up && !s.busy && t - s.dodge > 1) { s.dodge = t; const c = Math.sign(V.x * uz - V.z * ux) || 1; this.aside(f, s, ux * .16 + -uz * c * .20, uz * .16 + ux * c * .20, 1.1); s.look = this.beach.eye; s.held = t + 1.4; } else if (closing > 2 && t - s.dodge > 5) { s.dodge = t; this.say(f, pick(SAND, h(t, 2))); }
    const room = greet ? .52 : REACH, p = Math.min(this.t < this.soft ? .022 : 9, Math.max(room, reach - .1 - (REACH - room)) - d) / n * (greet ? .5 : 1); if (p > 0) { sim.pos.x -= dx * p; sim.pos.z -= dz * p; } if (closing > .3 && !this.way?.R) sim.walkV *= Math.exp(-(1 / 60) * 6);
    if (closing > .05 && this.way?.f !== f) this.goRound(f, -(Math.sign(V.x * uz - V.z * ux) || 1));   // and you walk round them, on the side you are on already
  }
  // somebody is in your way: while you hold W you turn and walk round them, never through them and never sideways. A and D always win
  goRound(f, side) { this.way = { f, side, end: this.t + 2.6 }; }
  freeSide(f, S, turn) {
    if (Math.abs(turn || 0) > .2) return Math.sign(turn); const al = Math.atan2(f.z - S.pos.z, f.x - S.pos.x), folk = this.beach?.folk || []; let best = 1, low1 = 1e9; for (const sd of [1, -1]) { const x = S.pos.x + Math.cos(al + sd * .9) * 1.5, z = S.pos.z + Math.sin(al + sd * .9) * 1.5, w = walls(x, z, true); let c = -.2 * sd * Math.sign(wrap(S.heading - al)); for (const q of folk) if (q !== f) c += 3 * sm(1.4, .5, Math.hypot(q.x - x, q.z - z)); if (w && Math.hypot(w.x - x, w.z - z) > .02) c += 4; if (x < shoreLine(z)) c += 1; if (c < low1) { low1 = c; best = sd; } } return best;
  }
  // your own board on the sand is something to walk round as well
  board(S, sim) {
    const g = S.gear; if (!g || Math.abs((S.gy || 0) - g.y) > .5 || S.mode !== 'walk' || S.act || this.way) { this.detour = null; return; } const c = Math.cos(g.h), q = Math.sin(g.h), from = (x, z) => { const u = clamp((x - g.x) * c + (z - g.z) * q, -.58, .58), px = x - g.x - u * c, pz = z - g.z - u * q; return { d: Math.hypot(px, pz), px, pz, u }; }, at = from(S.pos.x, S.pos.z); if (at.d > 1.3) { this.detour = null; return; }
    if (S.walkV > .05) {   // straight on if the way is free, otherwise along the board to its nearest end, and then on in the direction you had
      const h0 = this.detour?.h ?? S.heading; let hit = false; for (let k = .1; k < 1.4; k += .1) { const p = from(S.pos.x + Math.cos(h0) * k, S.pos.z + Math.sin(h0) * k); if (p.d < .46 && p.d < at.d) hit = true; }
      if (Math.abs(sim.carve) > .2 && !this.detour) return; if (hit) { const D = this.detour ||= { h: h0, e: Math.sign(at.u * .5 + (Math.cos(h0) * c + Math.sin(h0) * q)) || 1, t: this.t }; const ex = g.x + c * .62 * D.e + at.px / Math.max(.05, at.d) * .54, ez = g.z + q * .62 * D.e + at.pz / Math.max(.05, at.d) * .54; sim.round = { h: Math.atan2(ez + q * .35 * D.e - S.pos.z, ex + c * .35 * D.e - S.pos.x), t: sim.t }; } else if (this.detour) { sim.round = { h: h0, t: sim.t }; if (Math.abs(wrap(S.heading - h0)) < .06 || this.t - this.detour.t > 3) this.detour = null; }
    } else this.detour = null;
    if (at.d < .42) { const k = (.42 - at.d) / Math.max(.02, at.d); sim.pos.x += at.px * k; sim.pos.z += at.pz * k; }
  }
  steer(S, sim) {
    const w = this.way; if (!w) return; const f = w.f, dx = f.x - S.pos.x, dz = f.z - S.pos.z, d = Math.hypot(dx, dz), al = Math.atan2(dz, dx), off = wrap(S.heading - al); if (this.t > w.end || this.t < w.end - 5 || S.mode !== 'walk' || S.act || d > (w.R ? 4 : 2.6) || Math.abs(off) > 1.75) { this.way = null; return; }
    const R = w.R || (low(f) ? 1.25 : .84), need = d > R ? Math.asin(R / d) : Math.PI / 2 + Math.min(.45, (R - d) * 2.4); if (off * w.side < need) sim.round = { h: al + w.side * need, t: sim.t, go: !!w.R };
  }
  // both hands against the one you run into, and off again
  hands2(S) {
    const R = this.world?.rider, p = this.push; if (!R) return; R.brace = null; if (!p) return; const t = this.t - p.t, x = this.beach.live.get(p.f.key), o = p.hit ? this.t - p.hit : -1, w = sm(0, .16, t) * (p.hit ? sm(.62, .22, o) : sm(.55, .35, t)); if (!x || t > 1.2 || t < 0 || w <= 0 && t > .2) { this.push = null; return; }
    if (!p.hit && t > .40 && !p.said) { p.said = 1; const s = this.st(p.f); s.look = this.beach.eye; s.held = this.t + 1.6; this.say(p.f, pick(DODGE, h(this.t, 3)), 1.4); this.goRound(p.f, 1); if (!s.busy) { const x = p.f.x - S.pos.x, z = p.f.z - S.pos.z, l = Math.hypot(x, z) || 1; s.busy = s.watch = true; s.until = this.t + 1.4; s.face = Math.atan2(-z, -x); this.aside(p.f, s, x / l * .22, z / l * .22, 1.2); } }   // stopped just in time
    const dx = S.pos.x - p.f.x, dz = S.pos.z - p.f.z, d = Math.hypot(dx, dz) || 1, n = { x: -dx / d, y: 0, z: -dz / d }, at = {}; for (const s of ['l', 'r']) { const a = x.w['upperarm_' + s].p, c = x.w.spine_03.p, q = { x: a.x * .62 + c.x * .38 + x.pel.x - n.x * .125, y: a.y * .8 + c.y * .2 + x.pel.y - .10, z: a.z * .62 + c.z * .38 + x.pel.z - n.z * .125 }; at[(q.x - S.pos.x) * Math.sin(S.heading) - (q.z - S.pos.z) * Math.cos(S.heading) > 0 ? 'l' : 'r'] = q; } R.brace = { at, n, w };
  }
  // somebody who sits or lies takes more room than their hips: the legs count too
  shins(f, S, sim) { const b = this.beach.live.get(f.key), P = [['pelvis', .46], ['head', .40], ['calf_l', .38], ['calf_r', .38], ['foot_l', .36], ['foot_r', .36]]; let hit = false; if (b) for (let k = 0; k < 3; k++) for (const [n, R] of P) { const x = sim.pos.x - b.w[n].p.x - b.pel.x, z = sim.pos.z - b.w[n].p.z - b.pel.z, d = Math.hypot(x, z); if (d >= R) continue; hit = true; const q = (R - d) / Math.max(.02, d); sim.pos.x += x * q; sim.pos.z += z * q; } if (hit) sim.walkV *= .93; return hit; }
  // no key needed: the eyes are on you already, now the chest follows, with a word and a nod or a small wave. Whoever is walking walks on
  greet(f, s, S, t, up, dx, dz) {
    this.hello = t; const r = h(f.seed, 6), R = this.world?.rider?.motion, side = wrap(Math.atan2(-dz, -dx) - f.yaw) > 0 ? 'r' : 'l'; s.held = t + 2; f.smile = t + 1.8; this.say(f, pick(this.hi(), h(f.seed, 7)), 1.7);
    if (!up || f.carry || /sip|film/.test(f.clip || '') || r < .3) this.gesture(f, [.12, 'nod', { a: .24, n: 1, T: .55 }]); else this.gesture(f, [0, 'wave', { time: WAVE, arm: 'l', flip: side === 'r', secs: 1.2, w: .9, fade: .30, out: .5 }]);
    setLater(this, .75, () => { if (this.greeted && this.t < this.greeted.until) return; R?.nod(.17, 1, .5); if (h(t, 14) < .6 && !this.scene && !S.act) this.mine(pick(local(RIDER.hi), h(t, 15))); });
  }
  // what the key does right now
  prompt(S, sim, dt) {
    const slow = Math.abs(S.walkV) < .4 && S.mode === 'walk'; this.still = slow ? this.still + dt : 0; const g = S.gear, near = g && Math.hypot(g.x - S.pos.x, g.z - S.pos.z) < 3.2; const on = !!S.act && !S.act.shop || S.mode === 'climb'; if (on) this.shotT = S.t; document.body.classList.toggle('moment', on); document.body.classList.toggle('near', !!this.world?.rig?.twoU || S.t - (this.shotT ?? -9) < 2.2 && S.t >= this.shotT);
    if (this.shopAt && !S.act) { const [k, t] = { door: ['G', 'Put your kite down to go in'], talk: ['E', 'Talk to ' + SPOT.keeper], kite: ['E', 'Look at the kites'], board: ['E', 'Look at the boards'], harness: ['E', 'Look at the harnesses'] }[this.shopAt]; this.show(k, t); }
    else if (S.act) this.show('');
    else if (sim.ladder) this.show('E', 'Climb the ladder'); else if (this.who) this.show('E', this.verb(this.who)); else if (near && S.mode === 'walk') this.show('G', 'Pick up your gear'); else if (!g && this.still > 1.2 && !sim.onDeck && sim.depth < -.12) this.show('G', 'Put your gear down'); else this.show('');
  }
  // Paco turns to you. His hands stay quiet for a greeting and get going when he talks about kites
  paces(S, text, at) {
    this.buying = true; const f = this.paco, secs = Math.max(1.2, this.sound.speak?.(voiceOf(SPOT.keeper), text, at, 1, f || voiceOf(SPOT.keeper)) || 1.2 + text.length * .05); this.shopSay = { until: S.t + secs, mood: moodOf(text) }; if (!f) return; this.t = S.t; const s = this.st(f), big = text.length > 48; s.busy = true; s.ready = 'warm'; s.look = this.beach?.eye || this.world?.beach.eye || S.pos; s.face = Math.atan2(S.pos.z - f.z, S.pos.x - f.x); s.held = S.t + secs + 1; s.until = 0; this.gesture(f, ...this.hands(f, secs, big ? 1 : .55));
  }
  // a last word as you leave, a nod, and back to what he was doing
  bye(text) { const f = this.paco, s = this.st(f); if (text) this.say(f, text, 2.6); this.gesture(f, [.2, 'nod', { a: .2, n: 1, T: .5 }], [.5, 'wave', { time: WAVE, arm: 'l', flip: true, secs: 1.2, w: .9, fade: .30, out: .5 }]); s.until = this.t + 3; }
  // the shopkeeper looks up when you come through the door, says hello as you cross the mat, and looks after you
  keeper(S, sim, eye) {
    const f = this.paco; if (!f) return; const s = this.st(f), d = Math.hypot(S.pos.x - f.x, S.pos.z - f.z), here = S.mode === 'walk' && Math.abs(f.z - S.pos.z) < 6 && d < 7.4; if (s.held > this.t + 60 || s.held < this.t - 60) s.held = 0;
    if (s.until && this.t > s.until) { s.until = 0; this.free(f); } if (!here) { s.look = this.t < s.held ? eye : null; if (!s.look) { s.busy = false; s.face = null; s.in = false; } return; }
    s.look = eye; s.held = this.t + .6; if (d < 5.6) { s.busy = true; s.face = Math.atan2(S.pos.z - f.z, S.pos.x - f.x); if (!s.in) { s.in = true; if (S.gear && this.t - (s.greeted ?? -99) > 25) { s.greeted = this.t; this.say(f, pick(keeperOf(spotId).look, h(this.t, 18)), 1.8); this.gesture(f, [.15, 'nod', { a: .22, n: 1, T: .55 }]); } } }
  }
  // gestures for a line: small ones, on the beat, not all the time
  hands(f, secs) { this.plan(f, secs, '').forEach(([t, n]) => setLater(this, t, () => { this.last = f; f.st.mv = { n, s: this.beach?.live.get(f.key)?.freeHand() || 'r', t0: this.t, size: .85 }; })); return []; }
  key(S) {
    const sim = this.sim, f = this.who; if (!sim) return; { const c = this.scene; if (c?.what === 'talk' && c.act.on && c.step) return this.hurry(c, S); } if (this.shopAt && this.shopAt !== 'door' && !sim.act) return void this.enter?.(this.shopAt); if (sim.act) return; if (sim.ladder) return void sim.startClimb(); if (S.mode !== 'walk' || !f) return; { const w = this.verb(f); if (w === 'Say hi') this.quick(f, S); else this.meet(f, w, S); }
  }
  // E again while someone talks: yes, yes, go on
  hurry(c, S) { const t = this.sim.t - c.t0; if (t - (c.hur ?? -9) < .35) return; c.hur = t; if (c.step === 1) c.next = 0; else if (c.step === 2) { if (t - c.from < .25) return; this.sound.hush?.(c.f); c.f.st.cues = [[0, 'hush', {}]]; c.f.st.t0 = this.sim.t; c.secs = Math.min(c.secs, t - c.from - .30); this.world?.rider?.motion?.nod(.16, 1, .36); } else if (c.step === 3) { this.sound.hush?.('rider'); c.secs = Math.min(c.secs, t - c.from - .2); } else if (c.step === 4) c.secs = Math.min(c.secs, t - c.from); }
  // a free place to stand: d in front of them and o to the side, as close as possible to the line you are on already
  mark(f, S, d, o) {
    const go = f.go > .2 ? f.go * (f.st?.go ?? 1) / 6 : 0; f = { ...f, x: f.x + Math.cos(f.yaw) * go, z: f.z + Math.sin(f.yaw) * go, me: f }; const a0 = Math.atan2(S.pos.z - f.z, S.pos.x - f.x), dry = shoreLine(f.z) - f.x < 0, others = (this.beach.folk || []).filter(x => x !== f.me && Math.abs(x.y - f.y) < 1 && Math.hypot(x.x - f.x, x.z - f.z) < 4); let best = null; for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7]) { const a = a0 + k * .38, x = f.x + Math.cos(a) * d - Math.sin(a) * o, z = f.z + Math.sin(a) * d + Math.cos(a) * o; let c = Math.abs(k) * .5; if (low(f)) { const w = Math.abs(wrap(a - f.yaw)); c += 6 * sm(1.5, 1.95, w) + 3 * sm(.75, .35, w); } for (const q of others) c += 9 * sm(.95, .45, Math.hypot(q.x - x, q.z - z)); if (dry && x < shoreLine(z) + 1.5) c += 3; if (Math.abs((deck(x, z) > -9 ? deck(x, z) : ground(x, z)) - f.y) > .5) c += 4; const w = walls(x, z, true); if (w && Math.hypot(w.x - x, w.z - z) > .02) c += 9; if (!best || c < best.c) best = { c, x, z, a, dx: x - f.x, dz: z - f.z }; } return best;
  }
  // it starts here. You go to the mark, they turn towards it
  meet(f, what, S) {
    const sim = this.sim, s = this.st(f), hi = what === 'Say hello', M = this.mark(f, S, hi ? .98 : low(f) ? 1.30 : 1.06, hi ? 0 : .28 * (h(f.seed, 23) < .5 ? 1 : -1)), eye = f.eye || { x: f.x, y: f.y + 1.6, z: f.z }, to = Math.atan2(f.z - M.z, f.x - M.x), v = Math.abs(S.walkV || 0);
    if (!sim.startAct({ clip: 'idle', base: 'idle', loop: true, walk: true, go: true, hold: .3, x: M.x, z: M.z, h: to, look: eye, with: f, kind: hi ? 'hello' : 'talk', pace: clamp(v, 1.25, 2.6) })) return;
    if (f.kind === 'walk') { s.tx = s.ox; s.tz = s.oz; } s.tx = s.ox; s.tz = s.oz; this.way = this.push = null; s.busy = true; s.watch = false; s.ready = hi; s.until = 0; s.look = this.beach.eye; s.face = low(f) ? s.face : Math.atan2(S.pos.z - f.z, S.pos.x - f.x); s.cues = null; s.act = null; s.met = this.t; this.line = null; this.scene = { f, what: hi ? 'hello' : 'talk', act: sim.act, t: 0, step: 0, face: to, dx: M.dx, dz: M.dz };
    if (!hi && upright(f) && (this.t - s.hi > 90 || h(this.t, 48) < .4)) { this.mv = { n: 'shaka', s: S.gear ? 'r' : 'l', t0: this.t, size: .8 }; s.mv = this.t - s.hi > 90 ? { n: 'shaka', s: 'r', t0: this.t + .22, size: .75 } : null; }
  }
  // moving off, or running out of time, closes it: they keep their eyes on you for a moment
  end() { const c = this.scene; if (!c) return; this.scene = null; { const R = this.world?.rider; if (R) R.deal = null; if (c.what === 'hello' || c.step < 9) this.mv = null; this.soft = this.t + .9; const s = c.f.st; s.tx = s.ox; s.tz = s.oz; } if (c.what === 'talk' && (c.step === 2 || c.step === 3) && this.line) { this.sound.hush?.(c.step === 2 ? c.f : 'rider'); this.line.until = Math.min(this.line.until, this.t + .35); }   // left in the middle of a word
    const s = this.st(c.f); const to = s.face; this.free(c.f); s.held = this.t + .9; if (c.step === 9 && !low(c.f) && to != null) { s.face = to; s.part = this.t + 1.0; s.bored = this.t + 1.6; if (c.f.kind === 'stand' && !c.f.clip) { const o = wrap(c.f.yaw - to); s.rest = Math.abs(o) > 1.75 ? to + 1.75 * Math.sign(o) : null; } }   // nobody turns his back on you: a quarter turn, and all the way only once you have gone
     if (c.step < 9) s.cues = [[0, 'hush', {}]], s.t0 = this.t; if (this.sim?.act === c.act) this.sim.act = null; }
  play(S, sim, eye, dt) {
    const c = this.scene, f = c.f, s = this.st(f), a = c.act; s.look = eye; if (sim.act !== a || S.mode !== 'walk') { if (S.mode === 'walk') this.goRound(f, this.freeSide(f, S, this.sim.carve)); return this.end(); } if (c.what === 'hello') { this.greeting(c, f, s, a, S, sim, dt); if (!c.said) return; } else if (!a.on) { a.x = f.x + c.dx; a.z = f.z + c.dz; a.near = Math.hypot(a.x - S.pos.x, a.z - S.pos.z) < .8; if (!low(f)) s.face = Math.atan2(S.pos.z - f.z, S.pos.x - f.x); return; } if (c.what === 'hello') { this.talk(c, f, s, a, S, sim.t - c.t0, sim); return; } a.go = false; c.wait = (c.wait || 0) + dt;
    { const x = this.beach.live.get(f.key), R = this.world?.rider; s.not = R?.motion?.now?.name; a.not = x?.motion?.now?.name; }
    if (!c.step) { const x = this.beach.live.get(f.key), off = s.face == null || !x ? 0 : Math.abs(wrap(s.face - x.yaw)); if (off > .2 && c.wait < 1.6) return;  c.step = 1; a.t0 = sim.t; c.t0 = sim.t; this[c.what + 'Start'](c, f, s, a, S); }
    const t = sim.t - c.t0; this[c.what](c, f, s, a, S, t, sim);
  }
  // ---- clasp, shoulders, a pat, and into the talk. It starts while you are still walking: the clock is set so that the hands meet as you arrive
  greeting(c, f, s, a, S, sim, dt) {
    const X = this.beach.live.get(f.key), R = this.world?.rider; if (!X || !R) return; const eye = f.eye || { x: f.x, y: f.y + 1.6, z: f.z };
    if (c.T == null) {
      const dx = f.x - S.pos.x, dz = f.z - S.pos.z, D = Math.hypot(dx, dz), v = Math.hypot(a.v.x, a.v.z), off = Math.abs(wrap(Math.atan2(-dz, -dx) - X.yaw)); s.face = Math.atan2(-dz, -dx); a.x = f.x - dx / D * .9; a.z = f.z - dz / D * .9; a.h = Math.atan2(dz, dx); a.near = D < 2.6; if (off > .7) a.pace = Math.min(a.pace, .9); if (!c.hey && D < 2.6) { c.hey = 1; this.say(f, pick(this.hi(), h(f.seed, 7)), 1.0); }
      if (D > .95 + (v + .25) * .60 && this.t - a.was < 3.5 || off > 1.1) return; c.T = sim.t - FROM; c.step = 1; a.on = a.script = true; a.t0 = sim.t; c.u = { x: dx / D, z: dz / D }; c.D0 = D; c.v0 = v; c.nx = s.ox; c.nz = s.oz; c.px = f.x; c.pz = f.z; c.side = h(f.seed, 23) < .5 ? 1 : -1; f.smile = this.t + 3.4; c.hug = (s.n || 0) > 0;   // the shoulder is for people you have talked to before
    }
    // people stand with their weight on one leg and lean this way and that: tilt and sway take that out again while the shoulders meet
    const t = sim.t - c.T, hug = c.hug, K = hug ? HELLO.friend : HELLO.new, u = c.u, L = { x: u.z, z: -u.x }, tilt = hug ? (X.w.spine_03.p.x - R.w.spine_03.p.x) * u.x + (X.w.spine_03.p.z - R.w.spine_03.p.z) * u.z : 0, D = apart(t, c.D0, c.v0, 1.02, hug ? c.C ||= touching(R, X) : 0) - (c.tilt = (c.tilt || 0) + (tilt - (c.tilt || 0)) * (1 - Math.exp(-7 * dt))) * sm(0, .28, t) * sm(1, .62, t), sway = hug ? (X.pel.x + X.w.spine_03.p.x - f.x - R.pel.x - R.w.spine_03.p.x + S.pos.x) * L.x + (X.pel.z + X.w.spine_03.p.z - f.z - R.pel.z - R.w.spine_03.p.z + S.pos.z) * L.z : 0, b = beside(t, hug) + .5 * (c.sway = (c.sway || 0) + (sway - (c.sway || 0)) * (1 - Math.exp(-7 * dt))) * sm(-.1, .26, t) * sm(1.05, .66, t), n = line(hug ? [[-.40, 0], [0, .05], [.30, .14], [.46, .115], [.58, .13], [.86, .045], [1.25, .03]] : [[-.40, 0], [0, .05], [.20, .07], [.90, 0]], t), o = c.side * .26 * sm(K.out + .2, K.end + .1, t), x = -u.x * n - L.x * b, z = -u.z * n - L.z * b, q = hug ? sm(.06, .28, t) * sm(.80, .58, t) : 0;
    if (t > (hug ? .24 : .12)) a.go = false;   // you walk until the last step
    s.ox = s.tx = c.nx + x; s.oz = s.tz = c.nz + z; s.wx = s.wz = 0; a.x = c.px - u.x * (n + D) + L.x * (b + o); a.z = c.pz - u.z * (n + D) + L.z * (b + o); { const h0 = Math.atan2(u.z, u.x), h1 = Math.atan2(f.z - a.z, f.x - a.x); a.h = h0 + wrap(h1 - h0) * (hug ? sm(.70, 1.15, t) : 1); } s.face = wrap(a.h + Math.PI);   // side by side you do not turn to each other's middle
    // close up you look past each other's shoulder, not into each other's nose
    const E = this.beach.eye, past = (e, k) => ({ x: e.x + k * (u.x * 1.6 + L.x * .75) * q, y: e.y - .10 * q, z: e.z + k * (u.z * 1.6 + L.z * .75) * q }); a.look = past(eye, 1); s.look = past(E, -1);
    R.deal = hello(t, R, X, 0, hug); s.deal = hello(t, X, R, 1, hug); const at = { x: (f.x + S.pos.x) / 2, y: f.y + 1.2, z: (f.z + S.pos.z) / 2 };
    if (t >= 0 && !c.met) { c.met = 1; a.clip = hug ? 'laugh' : 'idle'; this.sound.clasp?.(at); this.goals.greet(f.key); s.hi = this.t; } c.pat ??= 0; if (t >= K.pats[c.pat]) this.sound.pat?.(at, c.pat++ ? .7 : 1);
    if (t > K.said && !c.said) { c.said = 1; s.ready = 'warm'; a.warm = this.t + 5; a.clip = 'idle'; a.kind = 'talk'; c.t0 = sim.t; c.step = 1; this.talkStart(c, f, s, a, S); c.next = .06; } if (t > K.end + .02) { c.what = 'talk'; a.script = false; a.pace = .5; R.deal = s.deal = null; }
  }
  // ---- in passing. Nothing stops and nobody touches: you look at each other, chin up and a smile; a moment later they answer with a small hand
  quick(f, S) {
    const s = this.st(f), dx = f.x - S.pos.x, dz = f.z - S.pos.z, cx = Math.cos(S.heading), cz = Math.sin(S.heading), left = dx * cz - dz * cx > -.12, along = dx * cx + dz * cz, wait = .19 + .05 * h(f.seed, 51), M = this.world?.rider?.motion; s.nodded = s.met = this.hello = this.t; s.held = this.t + 2; f.smile = this.t + 2.2; this.greeted = { f, until: this.t + 1.1 }; this.goals.greet(f.key); if (this.line?.f === f) this.line = null;
    this.mv = null; { const R = this.world?.rider; if (R) R.glad = S.t + 1.7; } M?.nod(-.19, 1, .50); s.mv = f.carry || /sip|film/.test(f.clip || '') ? null : { n: 'hi', s: left ? 'r' : 'l', t0: this.t + wait, size: .9 }; this.last = f; this.gesture(f, [0, 'hush', {}], [wait, 'nod', { a: -.15, n: 1, T: .5 }]);   // no second hand if one was up already
     setLater(this, wait + .12, () => this.say(f, pick(this.hi(), h(this.t, 7)), 1.1)); if (f.go == null || f.go < .2) { s.face = Math.atan2(-dz, -dx); s.part = this.t + 1.5; }
    // straight at them: they make room and you keep your line
    const lat = Math.abs(dx * cz - dz * cx), room = Math.abs(S.walkV || 0) > 4 ? .95 : .75; if (along > 0 && lat < room) { const k = (room - lat) * (left ? 1 : -1) * .7; s.busy = true; s.watch = false; s.until = this.t + 1.8; this.way = { f, side: left ? 1 : -1, end: this.t + 2, R: .70 }; if (this.push && !this.push.hit) this.sim.knock = null; this.push = null; this.aside(f, s, cz * k, -cx * k, 2.1); }
  }
  // ---- hands that talk: one at a time, the free one, never the same twice in a row
  plan(f, secs, text) { const s = this.st(f), all = /jetty|kite|reef|bridge|mountain|barge|island|wind|Levante|water|sea|out there|yesterday/i.test(text) ? ['point', 'open', 'give', 'self'] : ['open', 'give', 'self', 'open'], out = []; let t = .10 + .2 * h(f.seed, 40 + (s.n || 0)), k = Math.floor(h(this.t, 41) * all.length); while (t < secs - .5) { const n = all[k++ % all.length]; out.push([t, n]); t += moveSecs(n) * .85 + .15 + .7 * h(t + f.seed, 42); } return out; }
  // what both of you are doing with your hands this moment
  moves(S) {
    this.beach ||= this.world?.beach; if (this.buying) this.due();   // in the shop the beach stands still, but hands do not. And you can go in from the menu, before there was a beach
    const R = this.world?.rider; if (!R) return; const c = this.scene, X = c && this.beach.live.get(c.f.key), s = c?.f.st, one = (m, me) => { if (!m) return null; const t = this.t - m.t0; return t > moveSecs(m.n) + .05 || t < -1 ? null : t < 0 ? null : move(m.n, m.s, t, m.size ?? 1, me); };
    const mine = one(this.mv, R);
     if (c?.what === 'hello' && c.T != null) { R.deal = add(R.deal, c.said ? mine : null); s.deal = add(s.deal, c.said ? one(s.mv, X) : null); return; } const say = c?.what === 'talk' && c.act.on; R.deal = S.act && !c && !this.buying ? null : say || this.buying ? add(drift(this.t, 2.7), mine) : mine; if (c && X) s.deal = say && upright(c.f) ? add(drift(this.t, c.f.seed + .4), one(s.mv, X)) : one(s.mv, X); for (const f of [this.last]) if (f?.st && f !== c?.f) { const x = this.beach.live.get(f.key); f.st.deal = x ? one(f.st.mv, x) : null; if (!f.st.deal && f.st.mv && this.t > f.st.mv.t0) { f.st.mv = null; this.last = null; } }
  }
  // ---- talk
  talkStart(c, f, s, a, S) { s.ready ||= 'warm'; a.warm ??= this.t + 4; s.n = (s.n || 0) + 1; s.talked = true; const g = this.goals.next, own = LOCAL[spotId] || []; c.goal = !!g && s.n % 2 === 1; c.text = c.goal ? `${g[2]}.` : pick(!upright(f) ? SITTING : f.clip === 'sip' ? BAR : [...local(TALK), ...own, ...own], h(f.seed, 30 + s.n)); c.next = .35; a.pace = .5; }
  talk(c, f, s, a, S, t) {
    const M = this.world?.rider?.motion; if (c.step === 1 && t > c.next) { c.step = 2; c.secs = this.say(f, c.text, 1.2); c.from = t; if (low(f)) this.gesture(f, [.1, 'nod', { a: .12, n: 1, T: .6 }]); else { c.plan = this.plan(f, c.secs, c.text); } a.cues = null; if (M) M.stayT = Math.min(M.stayT ?? 9, .5); c.nod = t + c.secs * (.45 + .15 * h(f.seed, 12)); }
    if (c.step === 2) { const u = t - c.from, X = this.beach.live.get(f.key); while (c.plan?.length && u > c.plan[0][0]) { const n = c.plan.shift()[1]; if (!(s.mv && this.t - s.mv.t0 < moveSecs(s.mv.n) * .8)) s.mv = { n, s: f.clip === 'sip' ? 'l' : X?.freeHand() || 'r', t0: this.t, size: .85 + .15 * h(this.t, 47) }; }
      if (u > Math.max(.5 * c.secs, c.secs - 1.15)) a.view = 'him';   // you see yourself listen before you answer
      if (c.nod && t > c.nod) { c.nod = 0; M?.nod(.15, c.secs > 2.4 ? 2 : 1, .42); } if (c.secs > 2.3 && u > c.secs * .30 && u < c.secs * .30 + .75) { const p = Math.atan2(S.pos.z - f.z, S.pos.x - f.x), C = this.world?.cam?.position, q = p + clamp(wrap((C ? Math.atan2(C.z - f.z, C.x - f.x) : Math.PI) - p), -.45, .45); s.look = { x: f.x + 20 * Math.cos(q), y: f.y + 1.4, z: f.z + 20 * Math.sin(q) }; } if (u > c.secs + .28) { c.step = 3; c.from = t; const L = RIDER.reply, k = c.goal ? 'goal' : low(f) ? 'sitting' : f.clip === 'sip' ? 'bar' : TALK.indexOf(c.text) >= 0 ? 't' + TALK.indexOf(c.text) : 'any'; a.mine = true; c.secs = this.mine(pick(L[k] || L.any, h(this.t, 16))); this.gesture(f, [Math.min(.45, c.secs * .3), 'nod', { a: .11, n: 1, T: .46 }], [c.secs * .78, 'nod', { a: .19, n: 2, T: .36 }]); { const m = this.beach.live.get(f.key)?.motion; if (m) m.stayT = Math.min(m.stayT ?? 9, .25); } if (S.gear) { const n = moodOf(c.text) === 'funny' ? 'self' : pick(['open', 'give', 'open', 'self', 'point'], h(this.t, 44)); this.mv = { n, s: this.world.rider.freeHand(), t0: this.t + .08, size: .9 }; } } }
    // he heard you: a smile that grows, a last nod and a small hand or just the chin. Then a moment more of looking at each other, and he turns away
    if (c.step === 3) { const u = t - c.from; if (u > c.secs * .5) f.smile = this.t + 2.4; if (c.secs > 1.3 && u > c.secs * .42 && u < c.secs * .42 + .42 && !low(f)) s.look = { x: f.x + 20 * Math.cos(s.face + .5), y: f.y + 1.1, z: f.z + 20 * Math.sin(s.face + .5) };
      if (u > c.secs + .20) { c.step = 4; c.from = t; const done = m => !m || this.t - m.t0 > moveSecs(m.n) + .1, wave = done(s.mv) && upright(f) && !f.carry && !/sip|film/.test(f.clip || '') && h(f.seed + s.n, 52) < .65; c.secs = wave ? 1.80 : 1.15; this.gesture(f, [.05, 'nod', { a: wave ? .13 : .20, n: 1, T: .55 }], ...(wave ? [] : [[.62, 'nod', { a: -.12, n: 1, T: .50 }]])); if (wave) s.mv = { n: 'bye', s: this.beach.live.get(f.key)?.freeHand() || 'r', t0: this.t + .15, size: .9 }; M?.nod(.16, 1, .55); if (wave && S.gear && done(this.mv)) this.mv = { n: 'bye', s: this.world.rider.freeHand(), t0: this.t + .30, size: .8 }; } }
    if (c.step === 4 && t > c.from + c.secs) { c.step = 9; this.end(); }
  }
  // down on one knee, both hands on the board until it lies flat, and a look up as the kite comes down. The same the other way round
  gear(S) {
    const sim = this.sim; if (!sim || S.mode !== 'walk' || sim.act) return; const g = S.gear, f = { x: Math.cos(S.heading), z: Math.sin(S.heading) }; if (g ? Math.hypot(g.x - S.pos.x, g.z - S.pos.z) > 3.4 : sim.onDeck || sim.depth > -.12) return g ? 'far' : 'sand';
    let spot, at; if (g) { const n = { x: -Math.sin(g.h), z: Math.cos(g.h) }, k = Math.sign((S.pos.x - g.x) * n.x + (S.pos.z - g.z) * n.z) || 1; spot = { x: g.x, y: g.y, z: g.z, h: g.h }; at = { x: g.x + n.x * k * .62, z: g.z + n.z * k * .62, h: Math.atan2(-n.z * k, -n.x * k) }; } else { const x = S.pos.x + f.x * .62, z = S.pos.z + f.z * .62; spot = { x, z, y: ground(x, z), h: S.heading + Math.PI / 2 }; at = { x: S.pos.x, z: S.pos.z, h: S.heading }; }
    sim.startAct({ clip: 'idle', loop: false, dur: g ? 2.05 : 2.5, hold: 1.7, walk: true, ...at, what: 'gear', at: .92, spot, up: !!g, shot: 'gear', cues: [] });
  }
  gearing(S, a) { const T = S.t - a.t0; a.look = T < (a.up ? 1.5 : 1.12) || !a.on ? { x: a.spot.x, y: a.spot.y + .1, z: a.spot.z } : a.up ? null : S.gear ? { x: S.gear.kx, y: S.gear.ky + 9 * Math.max(0, 1 - (T - 1.1) / 1.6), z: S.gear.kz } : null; const over = T > (a.up ? 1.72 : 1.40), clip = over ? 'idle' : 'putDown'; if (a.on && a.clip !== clip) { a.clip = clip; a.fade = .22; } }
  // three people keep a ball in the air among themselves
  ball(S, beach, dt, folk) {
    const team = folk.filter(f => f.kind === 'ball'), c = team[0]?.circle; if (!c || team.length < 3 || S.t < (this.B?.last ?? 0)) { this.B = null; if (beach.ball) beach.ball.visible = false; if (!c || team.length < 3) return; }
    const B = this.B ||= { phase: 'hold', at: 0, to: 1, tt: 0, T: 1.2, p: { x: c.x, y: c.y + 1, z: c.z } }; B.last = S.t; const body = k => { const f = team.find(f => f.role === k), a = c.spot(k); return { x: f.x, y: f.y, z: f.z, h: a.h }; }, spot = (b, u) => { const y = 1.24 - .24 * Math.sin(Math.PI * clamp(u / .62, 0, 1)) + .34 * clamp((u - .55) / .45, 0, 1) ** 2, r = .42 + .12 * clamp((u - .6) / .4, 0, 1); return { x: b.x + Math.cos(b.h) * r, y: b.y + y, z: b.z + Math.sin(b.h) * r }; };
    B.tt += dt; const near = Math.hypot(c.x - S.pos.x, c.z - S.pos.z) < 60;
    if (B.phase === 'hold') { const u = clamp(B.tt / .62, 0, 1); B.p = spot(body(B.at), u); if (u >= 1) { B.to = pick([0, 1, 2].filter(k => k !== B.at), h(S.t * 7.3, 5)); B.a = B.p; B.phase = 'fly'; B.tt = 0; B.T = 1.15 + .25 * h(S.t, 6); if (near) this.sound.bop(B.p); } }
    else { const u = B.tt / B.T, b = spot(body(B.to), 0), T = B.T, g = 5.2; if (u < 1) B.p = { x: B.a.x + (b.x - B.a.x) * u, y: B.a.y + (b.y - B.a.y) * u + .5 * g * T * T * u * (1 - u), z: B.a.z + (b.z - B.a.z) * u }; else { B.at = B.to; B.phase = 'hold'; B.tt = 0; } }
    // hands: on the ball while you have it, reaching for it just before, following through just after
    const hand = k => { const w = B.phase === 'hold' ? +(B.at === k) : k === B.to ? clamp((B.tt - B.T + .42) / .34, 0, 1) : k === B.at ? clamp(1 - B.tt / .3, 0, 1) : 0, b = body(k); return { p: B.phase === 'hold' ? B.p : k === B.to ? spot(b, 0) : spot(b, 1), w: w * w * (3 - 2 * w) }; };
    for (const f of team) { f.ball = hand(f.role); f.see = B.p; } beach.toss?.(B.p, S.t);
  }
  // where a jump on foot started, and what it passed over
  jumps(S, beach) {
    if (S.mode === 'walk') { const z = S.pos.z, c = pierAt(z); this.from = { d: S.pos.x - shoreLine(z), o: z - c, y: S.gy }; this.over = false; }
    if (S.mode === 'leap' && !this.over) for (const k of [-1, 0, 1]) for (const [n, a] of beach.slot(Math.round(S.pos.z / 46) + k).props) if (n === 'par' && Math.hypot(a.x - S.pos.x, a.z - S.pos.z) < .9 && S.pos.y - .96 > a.y + 2.42) { this.over = true; this.goals.win('parasol'); }
  }
  // what the rider hears and says right now. His face and his nods follow from it (render/riderModel.js)
  signal(S) {
    const R = this.world?.rider; if (!R) return; const c = this.scene, p = this.shopSay, l = this.line, t = this.sim?.t ?? this.t; let k = null;
    if (this.buying) { const on = p && S.t < p.until; k = { say: on && p.me ? .3 + .7 * (R.say || 0) : 0, hear: on && !p.me ? .3 + .7 * (this.paco?.mouth || 0) : 0, mood: p ? p.mood : '' }; }
    else if (c?.what === 'talk' || c?.said) { const u = t - c.t0 - (c.from || 0); k = { say: c.step === 3 && u < c.secs ? .3 + .7 * (R.say || 0) : 0, hear: c.step === 2 && u < c.secs ? .3 + .7 * (c.f.mouth || 0) : 0, mood: c.step >= 2 ? moodOf(c.text) : '' }; }
    else if (c) k = { say: 0, hear: .3, mood: 'warm' }; else if (l?.f && this.t < l.until - .4 && Math.hypot(l.f.x - S.pos.x, l.f.z - S.pos.z) < 4) k = { say: 0, hear: .4, mood: moodOf(l.text) };
    R.talk = k;
  }
  // in the shop: your answer to Paco, with your hands and a nod to go with it
  reply(S, text, own) { const d = this.sound.speak?.('rider', text, null, 1, 'rider', .8) || .7 + text.length * .05, M = this.world?.rider?.motion; this.shopSay = { me: true, until: S.t + d, mood: this.shopSay?.mood || '' }; if (own && M && S.gear) this.mv = { n: pick(['open', 'give', 'self', 'point'], h(S.t, 45)), s: this.world.rider.freeHand(), t0: S.t + .05, size: .9 }; if (this.paco) this.gesture(this.paco, [d * .8, 'nod', { a: .16, n: 1, T: .45 }]); return d; }
  due() { for (const q of (this.todo ||= []).splice(0)) if (this.t >= q.t) { if (this.t < q.t + 2) q.f(); } else this.todo.push(q); }
  // the line of text over someone's head
  words(S) {
    if (S) this.due();
    const el = $('say'), l = this.line, w = this.world; document.body.classList.toggle('said', !!l && !!S); if (!S || !l || !w) { el.classList.remove('on'); return; } const f = l.f, e = l.me ? w.rider.headP : f.eye || { x: f.x, y: f.y + 1.6, z: f.z }, p = w.rider.pel.clone().set(e.x, e.y + .30, e.z).project(w.cam); if (this.scene && (p.z > 1 || Math.abs(p.x) > .8)) p.set(clamp(p.z > 1 ? -p.x : p.x, -.8, .8), .62, 0); if (p.z > 1 || Math.abs(p.x) > 1.1) { el.classList.remove('on'); return; } el.classList.toggle('me', !!l.me);
    if (el.textContent !== l.text) el.textContent = l.text; el.classList.add('on'); const x = clamp((p.x * .5 + .5) * innerWidth, 130, innerWidth - 130), y = clamp((-p.y * .5 + .5) * innerHeight, 70, innerHeight - 120); el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
  }
}
const setLater = (s, secs, f) => (s.todo ||= []).push({ t: s.t + secs, f });
