// Plays recorded human movement on our skeleton: blends clips, matches the steps to the speed, plants the feet on the
// ground and lets the upper body lag behind a little. Works for the rider and for everyone on the beach.
import * as THREE from '../../vendor/three.module.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, v = (x = 0, y = 0, z = 0) => new V3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, ease = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
const Y = v(0, 1, 0); let FPS = 30, BONES = [], CLIPS = {}, N = 0, W = 0, raw = null;
// the recordings are a big file that the menu and the water do not need, so they arrive after the game has started
let job; export const loadMotion = () => job ||= import('../../assets/motion.js').then(m => { ({ FPS, BONES, CLIPS } = m); N = BONES.length; W = 3 + 4 * N; const t = atob(m.DATA.replace(/\s+/g, '')), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); raw = new Int16Array(b.buffer); }); export const motionReady = () => !!raw;
export { CLIPS }; export const length = n => CLIPS[n].n / FPS;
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
export class Motion {
  constructor(model, style = 'm') { this.m = model; this.leg = model.len.thigh + model.len.calf; this.set = GAITS[style] || GAITS.m; this.reset(); }
  reset() { this.on = []; this.ph = 0; this.foot = { l: { off: v() }, r: { off: v() } }; this.mix = { q: new Float64Array(N * 4), r: [0, 0, 0], c: [0, 0] }; this.lag = v(); this.lagV = v(); this.vel = null; this.drop = 0; this.head = null; this.q = {}; for (const b of BONES) this.q[b] = new Q4(); this.yaw0 = null; }
  // start a clip and fade everything else out. A clip that is already playing just carries on
  play(name, { fade = .25, rate = 1, at = 0, again = false } = {}) { let e = this.on.find(x => x.name === name && x.goal); if (e && !again) { e.rate = rate; return e; } for (const x of this.on) { x.goal = 0; x.fade = fade; } e = { name, c: CLIPS[name], t: at, rate, w: this.on.length ? 0 : 1, goal: 1, fade }; this.on.push(e); return e; }
  // walk, jog or run at v metres a second, or backwards
  go(speed, fade = .22) { const e = this.play('gait', { fade }); e.v = speed; return e; }
  get now() { return this.on.find(x => x.goal); }
  done(name) { const e = this.now; return !e || (e.name === name && !e.c.loop && e.t >= length(name) - .05); }
  sample(dt) {
    const o = this.mix; o.q.fill(0); o.r[0] = o.r[1] = o.r[2] = o.c[0] = o.c[1] = 0; let sum = 0; for (const e of this.on) { e.w = clamp(e.w + (e.goal ? 1 : -1) * dt / Math.max(.01, e.fade), 0, 1); sum += sm(0, 1, e.w); } this.on = this.on.filter(e => e.goal || e.w > 0);
    for (const e of this.on) { const w = sm(0, 1, e.w) / (sum || 1); if (e.name === 'gait') this.gait(o, e, w, dt); else { e.t += dt * e.rate; if (w > 0) add(o, e.c, e.t, w, e.c.loop || (e.travel ?? this.travel) !== false); } }
    for (let n = 0; n < N; n++) { const p = n * 4; this.q[BONES[n]].set(o.q[p], o.q[p + 1], o.q[p + 2], o.q[p + 3]).normalize(); } return o;
  }
  gait(o, e, w, dt) {
    const k = this.leg, s = Math.abs(e.v || 0); if (e.v < -.05) { const c = CLIPS.back; e.b = (e.b || 0) + dt * s / (Math.abs(c.speed) * k); add(o, c, e.b, w); this.reach = 1; return; }
    const G = this.set.map(n => CLIPS[n]), V = G.map(c => c.speed * k); let i = 0; while (i < G.length - 2 && s > V[i + 1]) i++; const u = clamp((s - V[i]) / (V[i + 1] - V[i]), 0, 1), a = G[i], b = G[i + 1], sv = V[i] + (V[i + 1] - V[i]) * u, r = s / sv, long = r > 1 ? Math.pow(r, .55) : Math.pow(r, .35);   // faster than the clip: longer steps as well as quicker ones
    const Ta = a.n / FPS, Tb = b.n / FPS, T = Ta * (1 - u) + Tb * u; this.ph = (this.ph + dt * r / long / T) % 1; add(o, a, this.ph * Ta, w * (1 - u)); add(o, b, this.ph * Tb, w * u); this.reach = 1 + (long - 1) * w;
  }
  // put the pose on the skeleton. at: point on the ground under the body, yaw: which way it faces, o.ground(x, z): height of the ground there,
  // o.up: extra tilt of the whole body, o.look: point to look at, o.air: 0..1 feet off the ground, o.use(bone, q): last word on any bone
  apply(at, yaw, dt, o = {}) {
    const m = this.m, k = this.leg, mix = this.mix, F = new Q4().setFromAxisAngle(Y, yaw), g = o.ground, air = o.air || 0, q = {}, P = this.P ||= v(); if (o.tilt) F.premultiply(o.tilt);
    // the chest and arms arrive a moment after the hips
    const lagT = o.stiff ? 0 : 1; if (this.prev) { const nv = at.clone().sub(this.prev).multiplyScalar(1 / Math.max(dt, .004)); if (this.vel) { const acc = nv.clone().sub(this.vel).multiplyScalar(1 / Math.max(dt, .004)).clampLength(0, 30); this.lagV.addScaledVector(acc, -dt * .055).addScaledVector(this.lag, -dt * 90).multiplyScalar(Math.exp(-dt * 11)); this.lag.addScaledVector(this.lagV, dt * 4).clampLength(0, .16); } this.vel = this.vel ? this.vel.lerp(nv, 1 - Math.exp(-dt * 16)) : nv; } this.prev = at.clone(); if (dt > .2) this.lag.set(0, 0, 0);
    const lagQ = this.lag.lengthSq() > 1e-7 ? new Q4().setFromAxisAngle(v().crossVectors(Y, this.lag).normalize(), this.lag.length() * lagT) : null, some = a => lagQ ? new Q4().slerp(lagQ, a) : null;
    const root = v(mix.r[0], mix.r[1], mix.r[2]).multiplyScalar(k); if (o.still) root.x = root.z = 0; root.applyQuaternion(F); P.copy(at).add(root); if (o.tilt && o.pivot != null) P.copy(at).addScaledVector(Y, o.pivot).add(v(0, mix.r[1] * k - o.pivot, 0).applyQuaternion(F));
    for (const b of BONES) q[b] = F.clone().multiply(this.q[b]); if (lagQ) for (const [b, a] of [['spine_02', .5], ['spine_03', 1], ['neck_01', .7], ['clavicle_l', 1], ['clavicle_r', 1], ['upperarm_l', 1.7], ['upperarm_r', 1.7], ['lowerarm_l', 2.3], ['lowerarm_r', 2.3], ['hand_l', 2.8], ['hand_r', 2.8]]) q[b].premultiply(some(a));
    if (o.use) o.use(q, F);
    // legs first: where would the feet be, where should they be
    const R = m.rest, wq = b => q[b], pel = P, down = (this.drop = this.drop), foot = {};
    for (const s of ['l', 'r']) {
      const hip = R['thigh_' + s].p.clone().sub(R.pelvis.p).applyQuaternion(wq('pelvis')).add(pel), knee = R['calf_' + s].p.clone().sub(R['thigh_' + s].p).applyQuaternion(wq('thigh_' + s)).add(hip), ank = R['foot_' + s].p.clone().sub(R['calf_' + s].p).applyQuaternion(wq('calf_' + s)).add(knee), toe = R['ball_' + s].p.clone().sub(R['foot_' + s].p).applyQuaternion(wq('foot_' + s)), ball = ank.clone().add(toe);
      if (this.reach && this.reach !== 1) { const f = v(0, 0, 1).applyQuaternion(F), d = ball.clone().sub(pel).dot(f); ball.addScaledVector(f, d * (this.reach - 1)); }
      if (g && air < .99) { const h = g(ball.x, ball.z) - at.y; ball.y += h * (1 - air); }
      const L = this.foot[s], c = mix.c[s === 'l' ? 0 : 1] * (1 - air); if (c > (L.at ? .35 : .6) && g && !o.free) { if (!L.at) { L.at = ball.clone().add(L.off); } const e = L.at.clone().sub(ball); e.y = 0; if (e.length() > .15) { L.at = null; } else L.off.copy(e); } else L.at = null; if (!L.at) L.off.multiplyScalar(Math.exp(-dt * 9)); L.off.y = 0; ball.add(L.off); L.c = c;
      if (g && air < .5) ball.y = Math.max(ball.y, g(ball.x, ball.z) + .012); foot[s] = { hip, knee, ank: ball.clone().sub(toe), pole: knee.clone().sub(hip.clone().add(ank).multiplyScalar(.5)) }; if (foot[s].pole.lengthSq() < 4e-4) foot[s].pole.addScaledVector(v(0, 0, .1).applyQuaternion(wq('pelvis')), 1);
    }
    let need = o.dip || 0; const full = m.len.thigh + m.len.calf - .006; for (const s of ['l', 'r']) { const e = foot[s].ank.distanceTo(foot[s].hip) - full; if (e > 0) need = Math.max(need, Math.min(.16, e * 1.25)); } this.drop = air > .5 ? ease(this.drop, 0, 10, dt) : need > this.drop ? ease(this.drop, need, 30, dt) : ease(this.drop, need, 7, dt); P.y -= this.drop;
    m.pel.copy(P); m.root.position.copy(P); const pw = m.w.pelvis; pw.p.set(0, 0, 0); pw.q.copy(q.pelvis).multiply(R.pelvis.q); m.b.pelvis.position.set(0, 0, 0); m.b.pelvis.quaternion.copy(pw.q);
    for (const b of ['spine_01', 'spine_02', 'spine_03']) m.turn(b, q[b]); this.look(q, o, dt); m.turn('neck_01', q.neck_01); m.turn('head', q.head);
    for (const s of ['l', 'r']) { m.turn('clavicle_' + s, q['clavicle_' + s]); m.turn('upperarm_' + s, q['upperarm_' + s]); m.turn('lowerarm_' + s, q['lowerarm_' + s]); m.turn('hand_' + s, q['hand_' + s]); m.fingers?.(s, q['hand_' + s], o.curl?.[s] ?? .30);
      const f = foot[s]; m.ik('thigh_' + s, 'calf_' + s, m.len.thigh, m.len.calf, f.ank.clone().sub(P), f.pole); m.turn('foot_' + s, q['foot_' + s]); m.turn('ball_' + s, q['ball_' + s]); }
    m.chestQ = q.spine_03; return P;
  }
  // turn neck and head towards a point, as far as a neck goes, with the clip's own nodding left in
  look(q, o, dt) {
    const w = this.lw = ease(this.lw || 0, o.look ? 1 : 0, 5, dt); if (o.look) (this.lp ||= o.look.clone()).lerp(o.look, 1 - Math.exp(-dt * 7)); if (w < .01 || !this.lp) return;
    const m = this.m, eye = m.w.spine_03.p.clone().add(m.pel).add(v(0, .32, 0)), to = this.lp.clone().sub(eye).normalize(), cf = v(0, 0, 1).applyQuaternion(q.spine_03), an = cf.angleTo(to); if (an > 1.25) to.copy(cf.clone().lerp(to, 1.25 / an)).normalize(); const hf = v(0, 0, 1).applyQuaternion(q.head), d = new Q4().setFromUnitVectors(hf, to); q.neck_01.premultiply(new Q4().slerp(d, .4 * w)); q.head.premultiply(new Q4().slerp(d, .92 * w));
  }
}
