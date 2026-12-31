// Plays recorded human movement on our skeleton: blends clips, matches the steps to the speed, lays gestures of the upper body
// over whatever the legs do, and lets the chest lag behind a little. Feet: while you walk they stand where the recording put them
// down; the rest of the time they stay where they are, and take a real step when the body has moved or turned too far for them.
// Works for the rider and for everyone on the beach.
import * as THREE from '../../vendor/three.module.js';
import { stance, isStance, handQ } from './stance.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, v = (x = 0, y = 0, z = 0) => new V3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, ease = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
const Y = v(0, 1, 0); let FPS = 30, BONES = [], CLIPS = {}, N = 0, W = 0, raw = null;
// the recordings are a big file that the menu and the water do not need, so they arrive after the game has started
let job; export const loadMotion = () => job ||= import('../../assets/motion.js').then(m => { ({ FPS, BONES, CLIPS } = m); N = BONES.length; W = 3 + 4 * N; const t = atob(m.DATA.replace(/\s+/g, '')), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); raw = new Int16Array(b.buffer); }).catch(e => { job = null; throw e; }); export const motionReady = () => !!raw;
export { CLIPS }; export const length = n => isStance(n) ? 6 : CLIPS[n].n / FPS;
// one moment of one clip, added to a running mix with weight w. t in seconds
function add(out, c, t, w, travel = true) {
  let f = t * FPS; if (c.loop) f = ((f % c.n) + c.n) % c.n; else f = clamp(f, 0, c.n - 1.001); const i = Math.floor(f), j = c.loop ? (i + 1) % c.n : Math.min(c.n - 1, i + 1), u = f - i, a = c.at + i * W, b = c.at + j * W, q = out.q;
  for (let k = 0; k < 3; k++) if (travel || k === 1) out.r[k] += w * (raw[a + k] * (1 - u) + raw[b + k] * u) / 8000;
  for (let n = 0; n < N; n++) { const o = 3 + n * 4, p = n * 4; let x = raw[a + o], y = raw[a + o + 1], z = raw[a + o + 2], s = raw[a + o + 3], X = raw[b + o], Y2 = raw[b + o + 1], Z = raw[b + o + 2], S = raw[b + o + 3]; if (x * X + y * Y2 + z * Z + s * S < 0) { X = -X; Y2 = -Y2; Z = -Z; S = -S; } x += (X - x) * u; y += (Y2 - y) * u; z += (Z - z) * u; s += (S - s) * u; const g = (q[p] * x + q[p + 1] * y + q[p + 2] * z + q[p + 3] * s < 0 ? -w : w) / 32767; q[p] += x * g; q[p + 1] += y * g; q[p + 2] += z * g; q[p + 3] += s * g; }
  const k = +c.c[i]; out.c[0] += w * (k & 1); out.c[1] += w * (k >> 1 & 1);
}
// at which moment of a slowing-down clip is the body moving this fast (in leg lengths a second)?
const curves = {}; export function momentAt(name, speed, from = 0) { const c = CLIPS[name], C = curves[name] ||= Array.from({ length: c.n }, (_, i) => { const a = Math.max(0, i - 2), b = Math.min(c.n - 1, i + 2); return (raw[c.at + b * W + 2] - raw[c.at + a * W + 2]) / 8000 * FPS / (b - a); }); let i = Math.floor(from * FPS); while (i < c.n - 1 && C[i] > speed) i++; return i / FPS; }
// ways of moving about, slow to fast. Every one starts its cycle with the left foot in front, so they blend step for step
const GAITS = { m: ['stroll', 'walk', 'jog', 'run'], f: ['walkF', 'walk', 'jog', 'run'], strong: ['walkM', 'walk', 'jog', 'run'], carry: ['carry', 'walk', 'jog', 'run'] };
// how much each bone takes from a gesture laid over the legs. An arm that has nothing to do keeps swinging
const OVER = { spine_01: .2, spine_02: .5, spine_03: .85, neck_01: 1, head: 1 }, ARM = ['clavicle_', 'upperarm_', 'lowerarm_', 'hand_'], EMPTY = { q: null, r: [0, 0, 0], c: [0, 0] };
const swap = b => b.endsWith('_l') ? b.slice(0, -1) + 'r' : b.endsWith('_r') ? b.slice(0, -1) + 'l' : b, lerpA = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k, spinY = a => new Q4().setFromAxisAngle(Y, a), diffA = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));
const HEEL = .045, TOE = .055;                                                              // the sole: from behind the ankle to just past the ball of the foot
export class Motion {
  constructor(model, style = 'm') {
    this.m = model; this.leg = model.len.thigh + model.len.calf; this.set = GAITS[style] || GAITS.m; const R = model.rest;
    // how far the joints of the foot are above its sole, from the mesh itself
    let y = model.solesAt; if (y == null) { y = 9; for (const m of model.meshes || []) { if (!/^(body|ana|leo|mara|tom)/.test(m.name) && model.meshes.length > 1) continue; const p = m.geometry.attributes.position; if (p) for (let i = 0; i < p.count; i++) y = Math.min(y, p.getY(i)); } if (y > 8) y = R.ball_l.p.y - .02; model.solesAt = y; }
    this.up = { foot: R.foot_l.p.y - y, ball: R.ball_l.p.y - y }; this.toe = {}; for (const s of ['l', 'r']) { const d = R['ball_' + s].p.clone().sub(R['foot_' + s].p); this.toe[s] = { yaw: Math.atan2(d.x, d.z), d, f: v(d.x, 0, d.z).normalize() }; } this.reset();
  }
  reset() { this.on = []; this.lay = []; this.ph = 0; this.foot = { l: { off: v() }, r: { off: v() } }; this.mix = { q: new Float64Array(N * 4), r: [0, 0, 0], c: [0, 0] }; this.lag = v(); this.lagV = v(); this.vel = null; this.drop = 0; this.q = {}; for (const b of BONES) this.q[b] = new Q4(); this.lw = 0; this.lp = null; this.stayT = null; this.turned = 0; this.hits = []; this.still = 0; this.side = 0; this.stepping = false; this.reach = 1; this.prev = null; this.yaw0 = null; }
  // start a clip and fade everything else out. A clip that is already playing just carries on
  play(name, { fade = .25, rate = 1, at = 0, again = false } = {}) { let e = this.on.find(x => x.name === name && x.goal); if (e && !again) { e.rate = rate; return e; } const old = !again && name === 'gait' && this.on.find(x => x.name === name); for (const x of this.on) { x.goal = 0; x.fade = fade; } if (old) { old.goal = 1; return old; }   // still fading out: the same steps go on
    e = { name, c: CLIPS[name], p: isStance(name) ? stance(this.m, name) : null, t: at, rate, w: this.on.length ? 0 : 1, goal: 1, fade }; this.on.push(e); return e; }
  // walk, jog or run at v metres a second, or backwards. From standing, the foot that is further back goes first
  go(speed, fade = .22) { const was = this.now, on = this.on.some(x => x.name === 'gait'), e = this.play('gait', { fade }); if (!on && was) { const F = this.foot; this.ph = F.l.d != null && F.l.d < F.r.d ? .70 : .20; } e.v = speed; return e; }
  // a gesture of the upper body over whatever the legs are doing. arm: 'l' or 'r' for one arm only, secs: when it starts to fade, w: how strong,
  // flip: the other way round, time: a function that says which moment of the clip to show
  over(name, { fade = .22, out = .35, rate = 1, at = 0, secs = null, arm = null, w = 1, flip = false, time = null, id = null } = {}) { for (const x of this.lay) { x.goal = 0; x.out = Math.min(x.out, .30); } const e = { name, id, c: CLIPS[name], t: at, age: 0, rate, k: 0, goal: 1, fade, out, arm: arm && flip ? (arm === 'l' ? 'r' : 'l') : arm, w, flip, time, secs: secs ?? (time ? 1e9 : (CLIPS[name].n - 1) / FPS / rate - at / rate - out) }; this.lay.push(e); return e; }
  hush(out = .3) { for (const x of this.lay) { x.goal = 0; x.out = out; } }
  // a yes without words: chin down and up again
  nod(a = .20, n = 2, T = .36) { this.nd = { t: 0, a, n, T }; }
  nodding(dt) { const d = this.nd; if (!d) return this.haN || 0; d.t += dt; const u = d.t / d.T; if (u >= d.n) { this.nd = null; return 0; } return d.a * Math.sin(Math.PI * (u % 1)) ** 2 * (1 - .35 * Math.floor(u)); }
  get now() { return this.on.find(x => x.goal); }
  done(name) { const e = this.now; return !e || (e.name === name && e.c && !e.c.loop && e.t >= length(name) - .05); }
  sample(dt) {
    const o = this.mix; o.q.fill(0); o.r[0] = o.r[1] = o.r[2] = o.c[0] = o.c[1] = 0; let sum = 0; for (const e of this.on) { e.w = clamp(e.w + (e.goal ? 1 : -1) * dt / Math.max(.01, e.fade), 0, 1); sum += sm(0, 1, e.w); } this.on = this.on.filter(e => e.goal || e.w > 0); this.gw = this.pw = 0;
    for (const e of this.on) { const w = sm(0, 1, e.w) / (sum || 1); if (e.name === 'gait') { this.gw = w; this.gait(o, e, w, dt); } else if (e.p) { this.pw += w; if (w > 0) this.pose(o, e.p, w); } else { e.t += dt * e.rate; if (w > 0) add(o, e.c, e.t, w, e.c.loop || (e.travel ?? this.travel) !== false); } }
    for (let n = 0; n < N; n++) { const p = n * 4; this.q[BONES[n]].set(o.q[p], o.q[p + 1], o.q[p + 2], o.q[p + 3]).normalize(); }
    this.open = { l: 0, r: 0 }; for (const e of this.lay) {
      e.age += dt; e.t = e.time ? e.time(e.age) : e.t + dt * e.rate; if (e.age > e.secs) e.goal = 0; e.k = clamp(e.k + (e.goal ? dt / Math.max(.01, e.fade) : -dt / Math.max(.01, e.out)), 0, 1); const w = sm(0, 1, e.k) * e.w; if (w <= 0) continue;
      const t = this.tmp ||= { q: new Float64Array(N * 4), r: [0, 0, 0], c: [0, 0] }; t.q.fill(0); add(t, e.c, e.t, 1); const get = b => { const p = BONES.indexOf(e.flip ? swap(b) : b) * 4, q = M.set(t.q[p], t.q[p + 1], t.q[p + 2], t.q[p + 3]).normalize(); if (e.flip) { q.y = -q.y; q.z = -q.z; } return q; };
      for (const b in OVER) this.q[b].slerp(get(b), OVER[b] * w * (e.arm ? .7 : 1)); if (/wave/.test(e.name)) { const s = e.arm || (e.flip ? 'l' : 'r'); this.open[s] = Math.max(this.open[s], w); } for (const s of ['l', 'r']) if (!e.arm || e.arm === s) for (const b of ARM) this.q[b + s].slerp(get(b + s), w);
    } this.lay = this.lay.filter(e => e.goal || e.k > 0); this.alive(dt); return o;
  }
  // one still pose, added to the running mix
  pose(o, p, w) { const k = this.leg; o.r[0] += w * p.r.x / k; o.r[1] += w * p.r.y / k; o.r[2] += w * p.r.z / k; o.c[0] += w; o.c[1] += w; for (let n = 0; n < N; n++) { const q = p.q[BONES[n]], i = n * 4, Q = o.q, g = Q[i] * q.x + Q[i + 1] * q.y + Q[i + 2] * q.z + Q[i + 3] * q.w < 0 ? -w : w; Q[i] += q.x * g; Q[i + 1] += q.y * g; Q[i + 2] += q.z * g; Q[i + 3] += q.w * g; } }
  // stand about: one way of standing after another, each for four to eight seconds. not: what the person opposite is doing
  stand(dt, list = ['@ease', '@hip', '@cross', '@even'], seed = 0, not = null, fade = .95) {
    this.sd ??= seed * 97.3; const n = this.now, on = n && isStance(n.name), base = x => x?.replace('-', ''), R = () => { this.sd = (this.sd * 16.807 + 3.1) % 1000; return this.sd % 1; }; this.stayT = (this.stayT ?? 0) - dt; if (on && this.stayT > 0 && list.some(x => base(x) === base(n.name))) return n;
    this.stayT = 4 + 4 * R(); const fresh = list.filter(x => /ease|even/.test(x)), can = on ? list.filter(x => base(x) !== base(n?.name) && base(x) !== base(not)) : fresh.length ? fresh : list.filter(x => /hip|pocket/.test(x) && base(x) !== base(not)), c = can[Math.floor(R() * can.length)] || list.find(x => base(x) !== base(not)) || list[0], side = on ? n.name.endsWith('-') ? '' : '-' : R() < .5 ? '-' : ''; return this.play(c + side, { fade: on ? fade : .42 });
  }
  // a short laugh: the head goes back a little and the shoulders shake
  laugh(dt) { const h = this.ha; if (!h) return; h.t += dt; const u = h.t / h.T; if (u >= 1) { this.ha = null; return; } const w = sm(0, .15, u) * sm(1, .45, u), k = Math.sin(h.t * 27) * w, q = this.q, turn = (n, ax, a) => q[n].premultiply(M.setFromAxisAngle(ax, a)); for (const n of ['spine_02', 'spine_03', 'clavicle_l', 'clavicle_r']) turn(n, AX, -.035 * w + .012 * k); turn('clavicle_l', AZ, .030 * w + .022 * k); turn('clavicle_r', AZ, -.030 * w - .022 * k); this.haN = -.13 * w + .012 * k; }
  // breathing, and a body that is never quite still
  alive(dt) {
    this.haN = 0; this.laugh(dt);
    const w = this.pw || 0; this.bt = (this.bt ?? (this.sd || 0)) + dt; const t = this.bt, b = Math.sin(t * 1.55), s = this.swayV ||= v(); s.set((.0085 * Math.sin(t * .53 + 1) + .0045 * Math.sin(t * 1.21)) * w, 0, (.0050 * Math.sin(t * .67) + .0025 * Math.sin(t * 1.43 + 2)) * w); if (w < .02) return; const q = this.q, turn = (n, ax, a) => q[n].premultiply(M.setFromAxisAngle(ax, a * w));
    for (const n of ['spine_02', 'spine_03']) turn(n, AX, -.007 - .009 * b); turn('clavicle_l', AZ, .016 * b); turn('clavicle_r', AZ, -.016 * b); const y = .022 * Math.sin(t * .37) + .012 * Math.sin(t * .83 + 1); for (const n of ['spine_03', 'clavicle_l', 'clavicle_r']) turn(n, Y, y); if (!this.lp) { turn('neck_01', Y, .10 * Math.sin(t * .29 + 2)); turn('head', Y, .20 * Math.sin(t * .29 + 2) + .04 * Math.sin(t * .9)); turn('head', AX, .03 * Math.sin(t * .47)); }
    for (const g of ['l', 'r']) { const a = .012 * Math.sin(t * .61 + (g === 'l' ? 0 : 2)); turn('upperarm_' + g, AX, a); turn('lowerarm_' + g, AX, a * 1.6); }
  }
  // arms that hang: clear of the hips, thumbs forward, fingers soft. Recordings come without the twist of the forearm and from slimmer people
  hang(q, F) {
    const m = this.m, R = m.rest, inv = F.clone().invert(), fwd = AZ.clone().applyQuaternion(F), W = R.thigh_l.p.x - R.pelvis.p.x + .115; this.low = this.low || { l: 0, r: 0 }; for (const s of ['l', 'r']) {
      const g = s === 'l' ? 1 : -1, off = (a, b) => R[a].p.clone().sub(R[b].p), sh = off('spine_01', 'pelvis').applyQuaternion(q.pelvis).add(off('spine_02', 'spine_01').applyQuaternion(q.spine_01)).add(off('spine_03', 'spine_02').applyQuaternion(q.spine_02)).add(off('clavicle_' + s, 'spine_03').applyQuaternion(q.spine_03)).add(off('upperarm_' + s, 'clavicle_' + s).applyQuaternion(q['clavicle_' + s])), up = off('lowerarm_' + s, 'upperarm_' + s).applyQuaternion(q['upperarm_' + s]), fo = off('hand_' + s, 'lowerarm_' + s).applyQuaternion(q['lowerarm_' + s]), h = sh.add(up).add(fo).applyQuaternion(inv), d = fo.clone().normalize();
      const low = sm(.42, .16, h.y) * sm(-.16, -.02, h.z + .10) * (1 - (this.pw || 0)), lack = W - g * h.x; if (low > .01 && lack > 0 && !(this.busyHand?.[s])) { const a = g * clamp(lack / (m.len.upper + m.len.fore) * 1.12, 0, .55) * low, t = new Q4().setFromAxisAngle(fwd, a); for (const b of ['upperarm_', 'lowerarm_', 'hand_']) q[b + s].premultiply(t); d.applyQuaternion(t); }
      { // a chest that turns to somebody takes the hanging arms along: never let one end up in front of the lap
        const pq = q.pelvis.clone().multiply(M.copy(R.pelvis.q).invert()), hp = h.clone().applyQuaternion(F).applyQuaternion(pq.clone().invert()), lk = .195 - g * hp.x, wl = sm(.20, .08, hp.y) * sm(-.02, .07, hp.z) * sm(.70, .88, -d.y) * (this.busyHand?.[s] ? 0 : 1); if (lk > 0 && wl > .01) { const t = new Q4().setFromAxisAngle(AZ.clone().applyQuaternion(pq), g * Math.min(.4, lk / (m.len.upper + m.len.fore) * 1.9) * wl); for (const b of ['upperarm_', 'lowerarm_', 'hand_']) q[b + s].premultiply(t); d.applyQuaternion(t); } }
      { const o = this.open?.[s] || 0; if (o > .01) { const e = d.clone().lerp(v(0, 1, 0), .55 * sm(-.2, .5, d.y)).normalize(); q['hand_' + s].slerp(handQ(m, s, e, fwd.clone().addScaledVector(v(-g, 0, 0).applyQuaternion(F), .12)), o * sm(-.25, .35, d.y)); } }
      const down = this.low[s] = sm(.55, .86, -d.y) * (1 - (this.open?.[s] || 0)) * (1 - (this.pw || 0)); if (down > .01) { const k = v(-g, 0, .16).applyQuaternion(F), f = d.clone().add(v(-g * .06, 0, -.05).applyQuaternion(F)); q['hand_' + s].slerp(handQ(m, s, f, k), down); }
    }
  }
  gait(o, e, w, dt) {
    const k = this.leg; e.s = e.s == null ? Math.abs(e.v || 0) : e.s + clamp(Math.abs(e.v || 0) - e.s, -15 * dt, 15 * dt); const s = e.s; if (e.v < -.05) { const c = CLIPS.back; e.b = (e.b || 0) + dt * s / (Math.abs(c.speed) * k); add(o, c, e.b, w); this.reach = 1; return; }
    const G = this.set.map(n => CLIPS[n]), V = G.map(c => c.speed * k); let i = 0; while (i < G.length - 2 && s > V[i + 1]) i++; const u = clamp((s - V[i]) / (V[i + 1] - V[i]), 0, 1), a = G[i], b = G[i + 1], sv = V[i] + (V[i + 1] - V[i]) * u, r = s / sv, long = (r > 1 ? Math.pow(r, .45) : Math.pow(r, .35)) * (1 - .52 * (this.hu || 0));   // faster than the clip: longer steps as well as quicker ones
    const Ta = a.n / FPS, Tb = b.n / FPS, T = Ta * (1 - u) + Tb * u; this.ph = (this.ph + dt * r / long / T) % 1; add(o, a, this.ph * Ta, w * (1 - u)); add(o, b, this.ph * Tb, w * u); this.reach = 1 + (long - 1) * w;
  }
  // put the pose on the skeleton. at: point on the ground under the body, yaw: which way it faces, o.ground(x, z): height of the ground there,
  // o.up: extra tilt of the whole body, o.look: point to look at, o.air: 0..1 feet off the ground, o.use(bone, q): last word on any bone,
  // o.step: stand on your own feet and step when you have to, o.nod: chin down (radians), o.aim: how much the chest follows the eyes
  apply(at, yaw, dt, o = {}) {
    const m = this.m, k = this.leg, mix = this.mix, F = new Q4().setFromAxisAngle(Y, yaw), g = o.ground, air = o.air || 0, q = {}, P = this.P ||= v(); if (o.tilt) F.premultiply(o.tilt);
    // the chest and arms arrive a moment after the hips
    const lagT = o.stiff ? 0 : 1; if (this.prev) { const nv = at.clone().sub(this.prev).multiplyScalar(1 / Math.max(dt, .004)); if (this.vel) { const acc = nv.clone().sub(this.vel).multiplyScalar(1 / Math.max(dt, .004)).clampLength(0, 30); this.lagV.addScaledVector(acc, -dt * .055).addScaledVector(this.lag, -dt * 90).multiplyScalar(Math.exp(-dt * 11)); this.lag.addScaledVector(this.lagV, dt * 4).clampLength(0, .16); } this.vel = this.vel ? this.vel.lerp(nv, 1 - Math.exp(-dt * 16)) : nv; } this.prev = at.clone(); if (dt > .2) this.lag.set(0, 0, 0);
    const lagQ = this.lag.lengthSq() > 1e-7 ? new Q4().setFromAxisAngle(v().crossVectors(Y, this.lag).normalize(), this.lag.length() * lagT) : null, some = a => lagQ ? new Q4().slerp(lagQ, a) : null;
    const root = v(mix.r[0], mix.r[1], mix.r[2]).multiplyScalar(k); if (o.still) root.x = root.z = 0; root.applyQuaternion(F); P.copy(at).add(root); if (o.tilt && o.pivot != null) P.copy(at).addScaledVector(Y, o.pivot).add(v(0, mix.r[1] * k - o.pivot, 0).applyQuaternion(F));
    for (const b of BONES) q[b] = F.clone().multiply(this.q[b]); if (lagQ) for (const [b, a] of [['spine_02', .5], ['spine_03', 1], ['neck_01', .7], ['clavicle_l', 1], ['clavicle_r', 1], ['upperarm_l', 1.7], ['upperarm_r', 1.7], ['lowerarm_l', 2.3], ['lowerarm_r', 2.3], ['hand_l', 2.8], ['hand_r', 2.8]]) q[b].premultiply(some(a));
    // leaning in, turning a shoulder: what a greeting or a gesture asks of hips and back, on top of everything else
    const E = this.extra; if (E) { const rx = v(1, 0, 0).applyQuaternion(F), rz = v(0, 0, 1).applyQuaternion(F), turn = j => spinY(E.hip * (1 - j) + E.twist * j).multiply(new Q4().setFromAxisAngle(rx, E.lean * j)).multiply(new Q4().setFromAxisAngle(rz, -E.roll * j)), all = turn(1); q.pelvis.premultiply(spinY(E.hip)); q.spine_01.premultiply(turn(.4)); q.spine_02.premultiply(turn(.75)); for (const b of ['spine_03', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r']) q[b].premultiply(all); q.neck_01.premultiply(turn(.7)); q.head.premultiply(turn(.45)); if (E.reach) q.clavicle_l.premultiply(new Q4().setFromAxisAngle(Y, -.50 * E.reach)); if (E.nod || E.tip) { const tp = new Q4().setFromAxisAngle(rz, -(E.tip || 0) * .5); q.neck_01.premultiply(tp); q.head.premultiply(tp).premultiply(tp); q.neck_01.premultiply(new Q4().setFromAxisAngle(rx, E.nod * .5)); q.head.premultiply(new Q4().setFromAxisAngle(rx, E.nod)); } }
    // running, the recording pokes the head out in front: the chest comes up until it only just leans, and the neck stands over the shoulders
    { const e = this.on.find(x => x.name === 'gait'), run = this.m.meshes?.length && e ? (this.gw || 0) * sm(2.3, 3.8, e.s || 0) * (e.v < 0 ? 0 : 1) * (1 - air) : 0; if (run > .01) { const pitch = b => { const f = v(0, 0, 1).applyQuaternion(q[b]); return Math.asin(clamp(-f.y, -1, 1)); }, rx = v(1, 0, 0).applyQuaternion(F), tip = (b, a) => q[b].premultiply(new Q4().setFromAxisAngle(rx, a * run)), up = Math.min(0, .20 - pitch('spine_03')); for (const [b, k] of [['spine_01', .35], ['spine_02', .7], ['spine_03', 1], ['clavicle_l', 1], ['clavicle_r', 1]]) tip(b, up * k); tip('neck_01', -.10 - pitch('neck_01')); tip('head', (.03 - pitch('head')) * .8); } }
    if (!(o.air > .5) && !o.free) this.hang(q, F); if (o.use) o.use(q, F); const R = m.rest;
    const foot = this.feet(at, yaw, dt, o, q, F, P);
    let need = Math.max(o.dip || 0, E?.dip || 0); this.hu = ease(this.hu || 0, E?.hurry || 0, 9, dt); const deep = .22 - .17 * this.hu; const full = m.len.thigh + m.len.calf - .006; for (const s of ['l', 'r']) { const e = foot[s].ank.distanceTo(foot[s].hip) - full; if (e > .012 && (!this.stepping || !this.still)) this.foot[s].on = false; if (e > 0) { need = Math.max(need, Math.min(this.stepping ? deep : .05, e * 1.25)); const f = this.foot[s], over = e - deep, h = foot[s].hip; if (this.hu > .1 && over > 0 && f.p && !f.sw) { const x = h.x - f.p.x, z = h.z - f.p.z, l = Math.hypot(x, z) || 1; f.p.x += x / l * over * 1.2; f.p.z += z / l * over * 1.2; } } }   // in a hurry the hips stay up and the back foot comes along on its toes this.drop = air > .5 ? ease(this.drop, 0, 10, dt) : need > this.drop ? ease(this.drop, need, this.stepping ? 70 : 34, dt) : ease(this.drop, need, 7, dt); P.y -= this.drop;
    m.pel.copy(P); m.root.position.copy(P); const pw = m.w.pelvis; pw.p.set(0, 0, 0); pw.q.copy(q.pelvis).multiply(R.pelvis.q); m.b.pelvis.position.set(0, 0, 0); m.b.pelvis.quaternion.copy(pw.q);
    this.follow(q, o, dt, yaw, P); for (const b of ['spine_01', 'spine_02', 'spine_03']) m.turn(b, q[b]); this.look(q, o, dt); m.turn('neck_01', q.neck_01); m.turn('head', q.head);
    for (const s of ['l', 'r']) { m.turn('clavicle_' + s, q['clavicle_' + s]); m.turn('upperarm_' + s, q['upperarm_' + s]); m.turn('lowerarm_' + s, q['lowerarm_' + s]); m.turn('hand_' + s, q['hand_' + s]); m.fingers?.(s, q['hand_' + s], o.curl?.[s] ?? this.fist(s, dt));
      const f = foot[s]; m.ik('thigh_' + s, 'calf_' + s, m.len.thigh, m.len.calf, f.ank.clone().sub(P), f.pole); m.turn('foot_' + s, f.q); m.turn('ball_' + s, f.tq); }
    m.chestQ = q.spine_03; return P;
  }
  // how closed a hand is: soft when it hangs, open when it waves, whatever the pose says when it rests somewhere
  fist(s, dt) { const pace = (this.gw || 0) * (this.on.find(e => e.name === 'gait')?.s || 0); let c = .36 + .42 * sm(1.6, 3.6, pace), w = 0; for (const e of this.on) if (e.p) { const k = sm(0, 1, e.w); c += (e.p.curl[s] - c) * k / Math.max(1e-6, w += k) * 1; } c += (.40 - c) * (this.low?.[s] || 0); let g = 0; for (const e of this.lay) if (!e.arm || e.arm === s) g = Math.max(g, sm(0, 1, e.k) * e.w); c += (.24 - c) * g * .8; c += (.07 - c) * (this.open?.[s] || 0); const C = this.fc ||= { l: c, r: c }; return C[s] = ease(C[s], c, 9, dt); }
  // where both feet go. Each has a place the recording wants it (home) and a place it really is
  feet(at, yaw, dt, o, q, F, P) {
    const m = this.m, R = m.rest, g = o.ground, air = o.air || 0, out = {}, want = {}, stand = !!o.step && air < .5 && !!g; if (stand !== this.stepping) { this.stepping = stand; for (const s of ['l', 'r']) { const L = this.foot[s]; L.at = null; L.sw = null; if (stand) { L.p = null; } else if (L.was) L.fresh = true; } }
    const fwd = v(0, 0, 1).applyQuaternion(F), tiltQ = g ? (() => { const e = .15, n = v(g(at.x - e, at.z) - g(at.x + e, at.z), 2 * e, g(at.x, at.z - e) - g(at.x, at.z + e)).normalize(); return new Q4().setFromUnitVectors(Y, n); })() : new Q4();
    // the lowest point of the sole, seen from the ball joint, for a foot turned by a
    const low = (s, a, tq) => { const T = this.toe[s], heel = T.f.clone().multiplyScalar(-HEEL).add(v(0, -this.up.foot, 0)).sub(T.d).applyQuaternion(a), ball = v(0, -this.up.ball, 0).applyQuaternion(a), toe = T.f.clone().multiplyScalar(TOE).add(v(0, -this.up.ball, 0)).applyQuaternion(tq); return [heel, ball, toe]; };
    for (const s of ['l', 'r']) {
      const hip = R['thigh_' + s].p.clone().sub(R.pelvis.p).applyQuaternion(q.pelvis).add(P), knee = R['calf_' + s].p.clone().sub(R['thigh_' + s].p).applyQuaternion(q['thigh_' + s]).add(hip), ank = R['foot_' + s].p.clone().sub(R['calf_' + s].p).applyQuaternion(q['calf_' + s]).add(knee), toe = this.toe[s].d.clone().applyQuaternion(q['foot_' + s]), ball = ank.clone().add(toe);
      if (this.reach && this.reach !== 1) { const d = ball.clone().sub(P).dot(fwd); const up = g ? ball.y - at.y - this.up.ball : 0; ball.addScaledVector(fwd, d * (this.reach - 1) * sm(.34, .06, up)); }   // a longer stride is made on the ground, not by a leg that sticks out in the air
      const f = this.toe[s].f.clone().applyQuaternion(q['foot_' + s]); want[s] = { hip, knee, a0: ank, ank, toe, ball, yaw: Math.atan2(f.x, f.z), q: q['foot_' + s], tq: q['ball_' + s], c: this.mix.c[s === 'l' ? 0 : 1] * (1 - air) }; this.foot[s].d = ball.clone().sub(P).dot(fwd);
    }
    if (stand) this.steps(want, at, yaw, dt, g, tiltQ, P, o);
    for (const s of ['l', 'r']) {
      const W = want[s], L = this.foot[s], ball = W.ball; let fq = W.q, tq = W.tq, on = false;
      if (stand) { const f = L.now; ball.set(f.x, g(f.x, f.z) + this.up.ball, f.z); fq = tiltQ.clone().multiply(spinY(f.yaw - this.toe[s].yaw)); tq = fq.clone(); if (f.pitch) { const ax = v(1, 0, 0).applyQuaternion(spinY(f.yaw)); fq.premultiply(new Q4().setFromAxisAngle(ax, f.pitch)); if (f.pitch < 0) tq.copy(fq); } ball.y += f.up; const l = low(s, fq, tq); let y = 9; for (const x of l) y = Math.min(y, ball.y + x.y - g(ball.x + x.x, ball.z + x.z)); if (y < 0) ball.y -= y; on = !L.sw; }
      else {
        if (g && air < .99) { const h = g(ball.x, ball.z) - at.y; ball.y += h * (1 - air); }
        const c = W.c; if (L.fresh) { L.fresh = false; L.off.copy(L.was).sub(ball); L.off.y = 0; L.at = null; }
        if (c > (L.at ? .35 : .6) && g && !o.free) { if (!L.at) L.at = ball.clone().add(L.off); const e = L.at.clone().sub(ball); e.y = 0; if (e.length() > .24) L.at = null; else L.off.copy(e); } else L.at = null; if (!L.at) L.off.multiplyScalar(Math.exp(-dt * 6.5)); L.off.y = 0; ball.add(L.off);
        // the sole never goes into the ground, and a foot that carries weight touches it
        if (g && air < .5) { let y = 9; for (const x of low(s, fq, tq)) y = Math.min(y, ball.y + x.y - g(ball.x + x.x, ball.z + x.z)); L.c = clamp((L.c || 0) + (c > .5 ? dt / .07 : -dt / .09), 0, 1); ball.y -= y < 0 ? y : y * (o.free ? 0 : sm(0, 1, L.c)); on = !!L.at && L.c > .95; }
      }
      (L.was ||= v()).copy(ball); L.on = on; L.q = fq; L.tq = tq; W.ank = ball.clone().sub(this.toe[s].d.clone().applyQuaternion(fq));
      // the body has gone further than the leg is long: the heel comes up and the foot rolls over the ball, as when you walk
      const quick = clamp(dt * 60, .5, 6), slow = this.vel ? Math.hypot(this.vel.x, this.vel.z) < 2.6 : true; if (g && air < .5 && !o.free) { const most = (m.len.thigh + m.len.calf) * (stand ? .994 : .986), yw = stand ? L.now.yaw : W.yaw, fx = Math.sin(yw), fz = Math.cos(yw), ax = v(fz, 0, -fx), base = fq, hip = stand && this.shift ? W.hip.clone().add(this.shift) : W.hip, at = a => { fq = new Q4().setFromAxisAngle(ax, a).multiply(base); W.ank = ball.clone().sub(this.toe[s].d.clone().applyQuaternion(fq)); }; const tip = Math.asin(clamp(this.toe[s].f.clone().applyQuaternion(base).y, -1, 1)), top = clamp(1.36 + tip, 0, .95), free = !stand && !L.at; let a = 0; if (!free && (ball.x - hip.x) * fx + (ball.z - hip.z) * fz < .04) while (a < top && W.ank.distanceTo(hip) > most) { a += .02; at(a); } L.roll = Math.min(top, (L.roll || 0) + clamp(a - (L.roll || 0), -.10 * quick, .14 * quick)); at(L.roll); } else L.roll = 0;
      // and a foot never flicks from one angle to another
      if (L.qw && air < .5) { const lim = (slow ? .165 : .30) * quick, a = L.qw.angleTo(fq); if (a > lim) { fq = L.qw.clone().slerp(fq, lim / a); W.ank = ball.clone().sub(this.toe[s].d.clone().applyQuaternion(fq)); } } (L.qw ||= new Q4()).copy(fq); L.q = fq;
      const pole = W.knee.clone().sub(W.hip.clone().add(stand ? W.ank : W.a0).multiplyScalar(.5)); if (stand) { pole.addScaledVector(v(Math.sin(L.now.yaw), 0, Math.cos(L.now.yaw)), .16); } if (pole.lengthSq() < 4e-4) pole.addScaledVector(v(0, 0, .1).applyQuaternion(q.pelvis), 1); if (g && air < .5) { const pb = pole.clone().applyQuaternion(F.clone().invert()); if (pb.z < .03) pb.z = .03; L.pl = L.pl ? L.pl.lerp(pb, clamp((slow ? .30 : .55) * quick, 0, 1)) : pb; { const ax = W.ank.clone().sub(W.hip).applyQuaternion(F.clone().invert()).normalize(), n = L.pl.clone().addScaledVector(ax, -L.pl.dot(ax)); if (n.lengthSq() > 1e-8) { n.normalize(); const o = L.pd ? L.pd.clone().addScaledVector(ax, -L.pd.dot(ax)).normalize() : n, a = o.angleTo(n), most = (slow ? .11 : .30) * quick; if (a > most) n.copy(o).applyAxisAngle(v().crossVectors(o, n).normalize(), most); L.pd = n.clone(); L.pl.copy(n).multiplyScalar(Math.max(.05, L.pl.length())); } } pole.copy(L.pl).applyQuaternion(F); }   // and it never swings round faster than a knee can
      else L.pl = L.pd = null;   // a leg that is almost straight has no clear knee: keep the one it had
      out[s] = { hip: W.hip, ank: W.ank, q: fq, tq, pole };
    }
    if (stand) { const d = this.shift.clone().add(this.swayV ? this.swayV.clone().applyQuaternion(F) : v()); P.add(d); for (const s of ['l', 'r']) out[s].hip.add(d); }
    return out;
  }
  // standing: a foot stays where it is until the body has gone too far, then it takes a real step to where it should be, one foot at a time
  steps(want, at, yaw, dt, g, tiltQ, P, o) {
    const V = this.vel || v(), sp = Math.hypot(V.x, V.z), turn = this.yaw0 == null ? 0 : diffA(this.yaw0, yaw) / Math.max(dt, .004); this.yaw0 = yaw; this.tv = ease(this.tv || 0, clamp(turn, -5, 5), 14, dt); const moving = sp > .07 || Math.abs(this.tv) > .25; this.still = moving ? 0 : this.still + dt; const L = this.foot;
    for (const s of ['l', 'r']) { const f = L[s], W = want[s]; if (!f.p) { const b = f.was || W.ball; f.p = { x: b.x, z: b.z, yaw: f.yw ?? W.yaw }; if (f.was) { const h = b.y - this.up.ball - g(b.x, b.z); if (h > .03) { const d = Math.hypot(b.x - W.ball.x, b.z - W.ball.z); f.sw = { x: b.x, z: b.z, yaw: f.p.yaw, u: 0, T: clamp(.24 + .40 * d, .26, .58), h: .02, y0: h, d }; } } } if (Math.hypot(f.p.x - W.ball.x, f.p.z - W.ball.z) > 1.2) { f.p = { x: W.ball.x, z: W.ball.z, yaw: W.yaw }; f.sw = null; } }
    const goal = (s, left) => { const W = want[s], k = clamp(left + .10, 0, .5) * (1 - .45 * (this.hu || 0)); return { x: W.ball.x + V.x * k, z: W.ball.z + V.z * k, yaw: W.yaw + this.tv * left * .8 }; };
    const busy = ['l', 'r'].filter(s => L[s].sw); if (!busy.length || busy.length === 1 && L[busy[0]].sw.u > .82) {
      const rush = this.rush || 0, lim = moving ? .10 + .06 * (this.extra?.hurry || 0) : .055, ly = moving ? .32 : .16; let best = null, most = 1; for (const s of ['l', 'r']) { if (L[s].sw) continue; const W = want[s], p = L[s].p, dx = W.ball.x - p.x, dz = W.ball.z - p.z, e = Math.hypot(dx, dz) / lim, a = Math.abs(diffA(p.yaw, W.yaw)) / ly; let n = Math.hypot(e, a); if (s === this.last) n *= .8; if (W.hip && Math.hypot(W.hip.x - p.x, W.hip.y - g(p.x, p.z) - this.up.foot, W.hip.z - p.z) > this.leg * .985) n += .8; if (sp > .15) n *= 1 + .12 * Math.sign((dx * V.x + dz * V.z)) ; if (n > most) { most = n; best = s; } }
      if (best && (moving || this.still > .12 || most > 2.2)) { const f = L[best], t = goal(best, .32), d = Math.hypot(t.x - f.p.x, t.z - f.p.z); f.sw = { x: f.p.x, z: f.p.z, yaw: f.p.yaw, u: 0, T: clamp(.35 + .35 * d - .05 * Math.min(1.5, sp), .26, .64) * (1 - .24 * (this.extra?.hurry || 0)), h: .034 + .10 * Math.min(.8, d), y0: 0, d }; this.last = best; }
    }
    let side = 0; for (const s of ['l', 'r']) {
      const f = L[s], w = f.sw; let up = 0, pitch = 0; if (w) {
        w.u = Math.min(1, w.u + dt / w.T); if (w.u < .72 || !w.to) { const t = goal(s, (1 - w.u) * w.T); w.to = w.to ? { x: ease(w.to.x, t.x, 20, dt), z: ease(w.to.z, t.z, 20, dt), yaw: lerpA(w.to.yaw, t.yaw, 1 - Math.exp(-20 * dt)) } : t; }
        const u = w.u, e = u * u * u * (u * (6 * u - 15) + 10); f.p.x = w.x + (w.to.x - w.x) * e; f.p.z = w.z + (w.to.z - w.z) * e; f.p.yaw = lerpA(w.yaw, w.to.yaw, e); up = w.h * Math.sin(Math.PI * u) ** 2 + (w.y0 || 0) * (1 - u) ** 2 * (1 + 2 * u); const far = Math.min(1, (w.d || 0) / .4); w.dir ??= Math.sign((w.to.x - w.x) * Math.sin(w.yaw) + (w.to.z - w.z) * Math.cos(w.yaw)) || 1; pitch = far * w.dir * (.42 * Math.sin(Math.PI * Math.min(1, u * 1.5)) ** 2 - (w.dir > 0 ? .16 : 0) * Math.sin(Math.PI * clamp((u - .45) / .55, 0, 1)) ** 2); if (u >= 1) { f.sw = null; up = 0; pitch = 0; this.hits.push({ s, d: w.d || 0, x: f.p.x, z: f.p.z }); } else side += (s === 'l' ? -1 : 1) * Math.sin(Math.PI * u);
      } f.yw = f.p.yaw; f.now = { x: f.p.x, z: f.p.z, yaw: f.p.yaw, up, pitch };
    }
    // the weight goes over the foot that stays
    this.side = ease(this.side, side, 13, dt); const l = v(1, 0, 0).applyAxisAngle(Y, yaw); (this.shift ||= v()).copy(l).multiplyScalar(this.side * .034).add(v(0, -.012 * Math.abs(this.side), 0));
  }
  // the chest turns a part of the way after the head, a moment later, and the shoulders with it
  follow(q, o, dt, yaw, P) {
    let a = 0; if (o.look && o.aim !== 0) { const d = Math.atan2(o.look.x - P.x, o.look.z - P.z), cf = v(0, 0, 1).applyQuaternion(q.spine_03), e = diffA(Math.atan2(cf.x, cf.z), d); a = clamp(e * .42 * (o.aim ?? 1), -.55, .55); if (Math.abs(e) > 2.4) a = 0; }
    this.turned = ease(this.turned || 0, a, 3.4, dt); if (Math.abs(this.turned) < .002) return; for (const [bs, k] of [[['spine_01'], .25], [['spine_02'], .6], [['spine_03', 'neck_01', 'head', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r', 'hand_l', 'hand_r'], 1]]) { const t = spinY(this.turned * k); for (const b of bs) q[b].premultiply(t); }
  }
  // where the eyes are, for others to look at. Good after apply()
  eyes(to = v()) { const m = this.m; return to.set(0, .085, .085).applyQuaternion(this.headQ || new Q4()).add(m.w.head.p).add(m.pel); }
  // turn neck and head towards a point, as far as a neck goes, with a little of the clip's own nodding left in
  look(q, o, dt) {
    const w0 = this.lw = ease(this.lw || 0, o.look ? 1 : 0, o.look ? 6.5 : 3.5, dt), w = w0 * w0 * (3 - 2 * w0); if (o.look) (this.lp ||= v(o.look.x, o.look.y, o.look.z)).lerp(o.look, 1 - Math.exp(-dt * 13)); else if (w0 < .01) this.lp = this.hg = null; const nod = o.nod || 0;
    if (w > .01 && this.lp) {
      const m = this.m, R = m.rest, neck = m.w.spine_03.p.clone().add(m.pel).add(R.head.p.clone().sub(R.spine_03.p).add(v(0, .085, .06)).applyQuaternion(q.spine_03)), to = this.lp.clone().sub(neck).normalize(), cf = v(0, 0, 1).applyQuaternion(q.spine_03), an = cf.angleTo(to); if (an > 1.36) to.copy(cf.clone().lerp(to, 1.36 / an)).normalize();
      // turned towards the point with the crown up, not tipped over
      const x = v().crossVectors(Y, to).normalize(), goal = new Q4().setFromRotationMatrix(MX.makeBasis(x, v().crossVectors(to, x), to)), own = q.head.clone(); { const ci = q.spine_03.clone().invert(), rel = ci.clone().multiply(goal), was = this.hg, lim = .12 * dt * 60; if (was) { const a = was.angleTo(rel); if (a > lim) rel.copy(was.clone().slerp(rel, lim / a)); } this.hg = rel; goal.copy(q.spine_03).multiply(rel); }   // eyes first, the head takes its time
      q.neck_01.slerp(q.spine_03.clone().slerp(goal, .5), w); q.head.copy(own.slerp(goal, .94 * w));
    }
    // nobody walks about staring at the sand between their feet, or at the sky
    if (w < .99 && o.level !== false && !(o.air > .5)) { const f = v(0, 0, 1).applyQuaternion(q.head), y = Math.asin(clamp(f.y, -1, 1)), z = clamp(y, -.10, .04); if (y !== z) { const a = v(1, 0, 0).applyQuaternion(q.head), k = (y - z) * .8 * (1 - w); q.neck_01.premultiply(new Q4().setFromAxisAngle(a, k * .5)); q.head.premultiply(new Q4().setFromAxisAngle(a, k)); } }
    if (nod) { const a = v(1, 0, 0).applyQuaternion(q.head); q.neck_01.premultiply(new Q4().setFromAxisAngle(a, nod * .4)); q.head.premultiply(new Q4().setFromAxisAngle(a, nod)); } this.headQ = q.head;
  }
}
const M = new Q4(), MX = new THREE.Matrix4(), AX = v(1, 0, 0), AZ = v(0, 0, 1);
// gestures of a scene, in order: [seconds, 'nod' or a clip, options]. n: how many are done
export function cue(M, list, t, n) { while (list && n < list.length && t >= list[n][0]) { const [, c, o] = list[n++]; if (c === 'laugh') M.ha = { t: 0, T: o?.T || 1 }; else if (c === 'nod') M.nod(o?.a, o?.n, o?.T); else if (c === 'hush') M.hush(o?.out); else if (c === 'jolt') { M.lagV.x += o.x; M.lagV.z += o.z; } else M.over(c, o); } return n; }
