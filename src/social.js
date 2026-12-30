// People on the beach notice you. They look, greet, step out of the way, stumble if you run into them, talk, high five, dance and play ball.
import { shoreLine, pierAt, spotId, SPOT } from './sim/spot.js';
import { FOLK, LOCAL, voiceOf } from './lines.js';
const NAMES = ['ana', 'leo', 'mara', 'tom'], $ = id => document.getElementById(id), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), h = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }, pick = (a, r) => a[Math.floor(r * a.length) % a.length];
const { hi: HI, dodge: DODGE, bump: BUMP, sand: SAND, talk: TALK, sitting: SITTING, bar: BAR, five: FIVE, ball: BALL, dance: DANCE, danced: DANCED } = FOLK;
// what only makes sense in Tarifa stays there
const local = a => spotId === 'tarifa' ? a : a.filter(t => !/Hola|Buenas|Vamos|Eso es|Levante/.test(t));
const upright = f => f.kind !== 'lie' && (f.kind !== 'sit' || f.up) && f.kind !== 'swim';
// alone on the sand and in a good mood
const SOLO = ['dance2', 'happy', 'salsa', 'dance3', 'cheer', 'dance'];
export class Social {
  constructor(goals, sound) { this.goals = goals; this.sound = sound; this.reset(); }
  reset() { this.t = 0; this.line = null; this.who = null; this.still = 0; this.off = null; this.clap = 0; this.show(''); this.words(null); }
  show(k, t = '') { const s = k + '|' + t; if (this.shown === s) return; this.shown = s; $('act').classList.toggle('on', !!k); if (k) { $('actk').textContent = k; $('actt').textContent = t; } }
  say(f, text, secs = 2.4) { const d = this.sound.speak?.(f.voice || NAMES[f.m], text, { x: f.x, y: f.y + 1.6, z: f.z }, .94 + .12 * h(f.seed, 17), f) || 0; this.line = { f, text, until: this.t + Math.max(secs, d + .5) }; }
  st(f) { return f.st ||= { ox: 0, oz: 0, vx: 0, vz: 0, met: -99, dodge: -99, act: null, until: 0, face: null, lost: 0, go: 1 }; }
  react(f, act, secs, face) { const s = this.st(f); s.act = act; s.until = this.t + secs; s.face = face; }
  verb(f) { const s = this.st(f); if (f.kind === 'swim' || f.kind === 'ball') return null; if (f.flies) return 'Talk'; if (/^dance/.test(f.clip || '')) return 'Join in'; if (!upright(f)) return 'Talk'; return s.fived ? 'Talk' : s.talked || f.kind === 'walk' || h(f.seed, 21) < .4 ? 'High five' : 'Talk'; }
  // lips move with the voice
  lips(S, beach) { this.paco = (beach.folk || []).find(f => f.keeper && Math.abs(f.z - S.pos.z) < 400); for (const f of beach.folk || []) { const n = f === this.paco && this.sound.who?.has(voiceOf(SPOT.keeper)) ? voiceOf(SPOT.keeper) : f; if (f.mouth || this.sound.who?.has(n)) f.mouth = this.sound.mouth(n); } }
  frame(S, sim, beach, dt) {
    this.t = S.t; const t = S.t, foot = S.mode === 'walk' || S.mode === 'leap', me = S.pos, v = S.vel, walking = S.mode === 'walk'; this.beach = beach; this.sim = sim; this.who = null; let best = 2.3; if (this.line && (t > this.line.until || t < this.line.until - 9)) this.line = null;
    const folk = (beach.folk || []).filter(f => beach.live.has(f.key) && !f.keeper); this.shopAt = this.where?.(S) || null;
    for (const f of folk) {
      const dx = f.x - me.x, dz = f.z - me.z, d = Math.hypot(dx, dz); const s = this.st(f); if (t < s.until - 60) s.until = 0; if (s.act && t > s.until) { s.act = null; s.face = null; s.touch = null; }
      s.ox += s.vx * dt; s.oz += s.vz * dt; const k = Math.exp(-dt * 6.5); s.vx *= k; s.vz *= k; if (d > 30) { s.ox = s.oz = 0; } if (d > 9 || !foot) continue;
      const on = Math.abs((S.gy || 0) - f.y) < 1.2, closing = (v.x * dx + v.z * dz) / Math.max(.2, d), up = upright(f), busy = !!s.act; if (!on) continue;
      if (walking && d < .55 && !S.act) {                                                   // people are solid
        if (closing > 2.6 && up) { this.react(f, 'stumble', 1.6, null); s.vx = v.x * .75; s.vz = v.z * .75; sim.walkV *= .3; this.say(f, pick(BUMP, h(t, 1))); s.dodge = t; this.sound.hit(.16, 0); } else if (closing > 2 && t - s.dodge > 5) { s.dodge = t; this.say(f, pick(SAND, h(t, 2))); }
        const p = (.55 - d) / Math.max(.05, d); sim.pos.x -= dx * p; sim.pos.z -= dz * p; if (closing > .5) sim.walkV *= Math.exp(-dt * 8);
      } else if (walking && up && !busy && closing > 3 && d < 2.8 && t - s.dodge > 4) {     // out of the way, most of the time
        s.dodge = t; if (h(f.seed, Math.floor(t)) < .78) { const c = Math.sign(v.x * dz - v.z * dx) || 1, l = Math.hypot(v.x, v.z); s.vx = -v.z / l * c * 6.4; s.vz = v.x / l * c * 6.4; this.react(f, 'hop', .9, null); this.say(f, pick(DODGE, h(t, 3)), 1.4); }
      } else if (walking && up && !busy && d < 4.4 && closing < 3 && t - s.met > 50 && f.kind !== 'ball') { s.met = t; if (h(f.seed, 8) < .75) { this.react(f, h(f.seed, 6) < .5 ? 'hello' : 'wave', 1.9, f.kind === 'walk' ? null : Math.atan2(-dz, -dx)); s.keep = f.kind === 'walk'; this.say(f, pick(local(HI), h(f.seed, 7))); } }
      const ahead = (Math.cos(S.heading) * dx + Math.sin(S.heading) * dz) / Math.max(.2, d); if (walking && d < best && ahead > .1 && !(s.act === 'talk' || s.act === 'five') && this.verb(f)) { best = d; this.who = f; }
    }
    if (this.clap && t > this.clap) { this.clap = 0; this.sound.clap(this.clapAt); }
    if (S.act?.dance && t - S.act.t0 > 4 && !this.danced) { this.danced = true; this.say(S.act.dance, local(DANCED)[0] || 'Yes!'); }
    this.play(S, sim, beach, dt, folk); this.jumps(S, beach); this.prompt(S, sim, dt); this.words(S);
  }
  // what the key does right now
  prompt(S, sim, dt) {
    const B = this.B, slow = Math.abs(S.walkV) < .4 && S.mode === 'walk'; this.still = slow ? this.still + dt : 0; const g = S.gear, near = g && Math.hypot(g.x - S.pos.x, g.z - S.pos.z) < 3.2;
    if (this.shopAt && !S.act) { const [k, t] = { door: ['G', 'Put your kite down to go in'], talk: ['E', 'Talk to ' + SPOT.keeper], kite: ['E', 'Look at the kites'], board: ['E', 'Look at the boards'], harness: ['E', 'Look at the harnesses'] }[this.shopAt]; this.show(k, t); }
    else if (S.act?.ball) this.show('E', B && B.phase === 'fly' && B.to === 3 && B.T - B.tt < .75 ? 'Now!' : B?.run ? `${B.run} in a row` : 'Press as the ball arrives'); else if (S.act) this.show('');
    else if (sim.ladder) this.show('E', 'Climb the ladder'); else if (this.ballSpot && S.mode === 'walk') this.show('E', 'Play ball'); else if (this.who) this.show('E', this.verb(this.who)); else if (near && S.mode === 'walk') this.show('G', 'Pick up your gear'); else if (g && this.still > 2.5 && !sim.act) this.show('E', 'Dance'); else if (!g && this.still > 1.2 && !sim.onDeck && sim.depth < -.12) this.show('G', 'Put your gear down'); else this.show('');
  }
  // Paco turns to you and talks with his hands
  paces(S, text, at) { const f = this.paco, secs = Math.max(1.2, this.sound.speak?.(voiceOf(SPOT.keeper), text, at, 1, f || voiceOf(SPOT.keeper)) || 1.2 + text.length * .05); if (!f) return; this.t = S.t; this.react(f, 'talk', secs, Math.atan2(S.pos.z - f.z, S.pos.x - f.x)); }
  key(S) {
    const sim = this.sim, f = this.who, B = this.B; if (!sim) return; if (this.shopAt && this.shopAt !== 'door' && !sim.act) return void this.enter?.(this.shopAt); if (sim.act?.ball) { if (B) B.press = S.t; return; } if (sim.act?.loop) { sim.act = null; return; } if (sim.act) return; if (sim.ladder) return void sim.startClimb(); if (!f && !this.ballSpot) { if (S.mode === 'walk' && S.gear) { const c = SOLO[this.solo = ((this.solo ?? -1) + 1) % SOLO.length]; sim.startAct({ clip: c, dur: 4.5, free: .5, loop: /dance|salsa/.test(c), }); } return; }
    if (S.mode !== 'walk') return; if (this.ballSpot) { const p = this.ballSpot; sim.startAct({ clip: 'waitM', loop: true, free: .5, x: p.x, z: p.z, h: p.h, ball: { p: null, w: 0 } }); if (B) { B.joined = true; B.run = 0; } return; }
    if (!f) return; const s = this.st(f), dx = f.x - S.pos.x, dz = f.z - S.pos.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, to = Math.atan2(uz, ux), back = Math.atan2(-uz, -ux), head = { x: f.x, y: f.y + (upright(f) ? 1.62 : .8), z: f.z }, what = this.verb(f);
    if (what === 'High five') { const D = .92, p = { x: f.x - ux * D * .5, y: f.y + 1.56, z: f.z - uz * D * .5 }, t0 = sim.t; if (!sim.startAct({ clip: 'five', dur: 1.55, x: f.x - ux * D, z: f.z - uz * D, h: to, touch: p, hand: S.gear ? 'r' : 'l', look: head })) return; this.react(f, 'five', 1.6, back); s.touch = { touch: p, hand: 'r', t0 }; s.fived = true; this.clap = t0 + .77; this.clapAt = p; this.goals.five(f.key); this.say(f, pick(local(FIVE), h(f.seed, 3)), 1.8); }
    else if (what === 'Talk') { const D = Math.max(1.15, Math.min(d, 1.8)); if (!sim.startAct({ clip: 'listen', dur: 3.6, free: .8, x: f.x - ux * D, z: f.z - uz * D, h: to, look: head })) return; if (upright(f)) this.react(f, 'talk', 3.6, back); s.n = (s.n || 0) + 1; s.talked = true; s.fived = false; const g = this.goals.next; this.say(f, g && s.n % 2 ? `${g[2]}.` : pick(!upright(f) ? SITTING : f.clip === 'sip' ? BAR : [...local(TALK), ...(LOCAL[spotId] || []), ...(LOCAL[spotId] || [])], h(f.seed, 30 + s.n)), 4.6); }
    else if (sim.startAct({ clip: f.clip, loop: true, free: .4, h: S.heading, dance: f })) { this.danced = false; this.say(f, DANCE[0]); }
  }
  gear(S) { const sim = this.sim; if (!sim || S.mode !== 'walk' || sim.act) return; const g = S.gear; if (g ? Math.hypot(g.x - S.pos.x, g.z - S.pos.z) > 3.4 : sim.onDeck || sim.depth > -.12) return g ? 'far' : 'sand'; sim.startAct({ clip: g ? 'pickUp' : 'putDown', dur: 2.0, free: 1.5, what: 'gear', at: .85, h: g ? Math.atan2(g.z - S.pos.z, g.x - S.pos.x) : null }); }
  // the ball circle: three people and a free place for you
  play(S, sim, beach, dt, folk) {
    this.ballSpot = null; const team = folk.filter(f => f.kind === 'ball'), c = team[0]?.circle; if (!c || team.length < 3 || S.t < (this.B?.last ?? 0)) { this.B = null; if (beach.ball) beach.ball.visible = false; if (!c || team.length < 3) { if (sim.act?.ball) sim.act = null; return; } }
    const B = this.B ||= { phase: 'hold', at: 0, to: 1, tt: 0, T: 1.2, run: 0, joined: false, p: { x: c.x, y: c.y + 1, z: c.z } }; B.last = S.t; if (B.joined && !sim.act?.ball) { B.joined = false; B.run = 0; if (B.to === 3) B.to = 0; if (B.at === 3) { B.phase = 'drop'; B.tt = 0; } }
    const free = c.spot(3); if (!B.joined && S.mode === 'walk' && Math.hypot(free.x - S.pos.x, free.z - S.pos.z) < 1.7) this.ballSpot = free;
    const body = k => { if (k === 3) return { x: S.pos.x, y: S.gy, z: S.pos.z, h: S.heading }; const f = team.find(f => f.role === k), a = c.spot(k); return { x: f.x, y: f.y, z: f.z, h: a.h }; }, spot = (b, u) => { const y = 1.24 - .24 * Math.sin(Math.PI * clamp(u / .62, 0, 1)) + .34 * clamp((u - .55) / .45, 0, 1) ** 2, r = .42 + .12 * clamp((u - .6) / .4, 0, 1); return { x: b.x + Math.cos(b.h) * r, y: b.y + y, z: b.z + Math.sin(b.h) * r }; };
    B.tt += dt; const near = Math.hypot(c.x - S.pos.x, c.z - S.pos.z) < 60;
    if (B.phase === 'hold') { const u = clamp(B.tt / .62, 0, 1); B.p = spot(body(B.at), u); if (u >= 1) { const o = [0, 1, 2, ...(B.joined ? [3, 3] : [])].filter(k => k !== B.at); B.to = pick(o, h(S.t * 7.3, 5)); B.a = B.p; B.phase = 'fly'; B.tt = 0; B.T = 1.15 + .25 * h(S.t, 6); B.press = -9; if (near) this.sound.bop(B.p); } }
    else if (B.phase === 'fly') { const u = B.tt / B.T, b = spot(body(B.to), 0), T = B.T, g = 5.2; if (u < 1) B.p = { x: B.a.x + (b.x - B.a.x) * u, y: B.a.y + (b.y - B.a.y) * u + .5 * g * T * T * u * (1 - u), z: B.a.z + (b.z - B.a.z) * u }; const hit = B.to !== 3 || S.t - B.press < .55 && S.t >= B.press; if (u >= 1 && hit) { B.at = B.to; B.phase = 'hold'; B.tt = 0; if (B.at === 3) { B.run++; this.sound.tone(520 + 40 * Math.min(8, B.run), .07, .03); if (B.run >= 5) this.goals.win('ball'); } } else if (B.tt > T + .14) { B.phase = 'drop'; B.tt = 0; B.run = 0; B.at = 3; const f = team[Math.floor(h(S.t, 9) * 3)]; this.react(f, 'laugh', 2.2, null); this.say(f, pick(BALL, h(S.t, 10))); } }
    else { const y = c.y + .17; B.vy = (B.tt <= dt ? 0 : B.vy) - 9 * dt; B.p = { ...B.p, y: Math.max(y, B.p.y + B.vy * dt) }; if (B.p.y <= y) B.vy = Math.abs(B.vy) * .5; if (B.tt > 1.9) { B.phase = 'hold'; B.tt = 0; B.at = Math.floor(h(S.t, 12) * 3); } }
    // hands: on the ball while you have it, reaching for it just before, following through just after
    const reach = k => { if (B.phase === 'hold') return B.at === k ? 1 : B.at2 === k ? 0 : 0; if (B.phase === 'fly') return k === B.to ? clamp((B.tt - B.T + .42) / .34, 0, 1) : k === B.at ? clamp(1 - B.tt / .3, 0, 1) : 0; return 0; }, hand = k => { const w = reach(k), b = body(k); return { p: B.phase === 'hold' ? B.p : k === B.to ? spot(b, 0) : spot(b, 1), w: w * w * (3 - 2 * w) }; };
    for (const f of team) { f.ball = hand(f.role); f.see = B.p; } if (sim.act?.ball) { sim.act = Object.assign(sim.act, { ball: hand(3), look: B.p }); } beach.toss?.(B.p, S.t);
  }
  // where a jump on foot started, and what it passed over
  jumps(S, beach) {
    if (S.mode === 'walk') { const z = S.pos.z, c = pierAt(z); this.from = { d: S.pos.x - shoreLine(z), o: z - c, y: S.gy }; this.over = false; }
    if (S.mode === 'leap' && !this.over) for (const k of [-1, 0, 1]) for (const [n, a] of beach.slot(Math.round(S.pos.z / 46) + k).props) if (n === 'par' && Math.hypot(a.x - S.pos.x, a.z - S.pos.z) < .9 && S.pos.y - .96 > a.y + 2.42) { this.over = true; this.goals.win('parasol'); }
  }
  // the line of text over someone's head
  words(S) {
    const el = $('say'), l = this.line, w = this.world; if (!S || !l || !w) { el.classList.remove('on'); return; } const f = l.f, p = w.rider.pel.clone().set(f.x, f.y + (upright(f) ? 1.98 : 1.15), f.z).project(w.cam); if (p.z > 1 || Math.abs(p.x) > 1.1) { el.classList.remove('on'); return; }
    if (el.textContent !== l.text) el.textContent = l.text; el.classList.add('on'); const x = clamp((p.x * .5 + .5) * innerWidth, 130, innerWidth - 130), y = clamp((-p.y * .5 + .5) * innerHeight, 70, innerHeight - 120); el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-100%)`;
  }
}
