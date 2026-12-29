// Camera language taken from the reference clips: low and close behind the rider, off to the side away from the kite,
// staying near the water when the rider goes up so the height reads, then rising to show the landing.
import * as THREE from '../vendor/three.module.js';
import { SHOP, shopAt } from './sim/spot.js';
const V3 = THREE.Vector3, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, lerp = (a, b, t) => a + (b - a) * t;
const ease = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt)), RAD = Math.PI / 180, from = o => new V3(o.x, o.y, o.z);
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
export const VIEWS = ['chase', 'line', 'drone', 'beach'];
export class CameraRig {
  constructor(cam) { this.cam = cam; this.view = 'chase'; this.shakeOn = true; this.reset(); }
  reset() { this.init = false; this.shake = 0; this.jolt = new V3(); this.jv = new V3(); this.lastT = 0; this.fov = 58; this.roll = 0; this.air = 0; this.loopW = 0; this.desc = 0; this.orbit = 0; this.anchor = null; }
  // the shop has walls: outside, the camera stays outside; inside, it stays in the room or looks in through the open front
  room(p, pel) {
    const s = shopAt(pel.z), a = pel.x - s.x, b = pel.z - s.z, D = SHOP.deep, W = SHOP.wide; if (Math.abs(a) > D + 7 || Math.abs(b) > W + 7) return; let u = p.x - s.x, w = p.z - s.z;
    if (Math.abs(a) < D && Math.abs(b) < W) { u = Math.min(u, D - .35); const open = u < -D + .1, m = open ? SHOP.door - .25 : W - .35; w = clamp(w, -m, m); if (u < -D - 1.6) u = -D - 1.6; p.x = s.x + u; p.z = s.z + w; p.y = Math.min(p.y, s.y + 2.45); return; }
    const X = D + .35, Z = W + .35; if (Math.abs(u) > X || Math.abs(w) > Z || p.y > s.y + 3.8) return; let t = 0; for (const [q, e, L] of [[a, u, X], [b, w, Z]]) if (Math.abs(q) > L) t = Math.max(t, (Math.sign(q) * L - q) / (e - q)); p.lerpVectors(pel, p, t); p.y = Math.max(p.y, pel.y + .5);
  }
  cycle() { this.view = VIEWS[(VIEWS.indexOf(this.view) + 1) % VIEWS.length]; this.init = false; return this.view; }
  hit(a, dir) { this.shake = Math.min(1, this.shake + a); if (dir) this.jv.addScaledVector(dir, a * 5.5); }
  // stand somewhere and look at something: the kite shop. p and to in the world; k is how fast it gets there
  stand(o, dt) {
    const c = this.cam, d = (this.sd ||= new V3()), w = o.to.clone().sub(o.p).normalize(); if (!this.standing) { this.standing = true; d.set(0, 0, -1).applyQuaternion(c.quaternion); } const k = 1 - Math.exp(-dt * (o.k || 3.6)); c.position.lerp(o.p, k); d.lerp(w, k).normalize(); this.fov += (o.fov - this.fov) * k; c.fov = this.fov; c.updateProjectionMatrix(); c.up.set(0, 1, 0); c.lookAt(c.position.clone().add(d)); c.updateMatrixWorld();
  }
  update(S, model, dt, waveAt, view = this.view, shot = null) {
    if (shot) return this.stand(shot, dt); if (this.standing) { this.standing = false; this.off?.copy(this.cam.position).sub(model.pel); this.y = this.cam.position.y; this.look?.copy(this.sd); }
    dt = Math.min(dt, .05); const c = this.cam, pel = model.pel.clone(), n = from(S.kn), kite = from(S.kp), vel = from(S.vel), sp = Math.hypot(vel.x, vel.z), inAir = S.mode === 'air';
    if (view !== this.last) { this.init = false; this.last = view; }
    const walk = S.mode === 'walk' || S.mode === 'leap', aim = sp > 2 && !walk ? Math.atan2(vel.z, vel.x) : S.heading; if (!this.init) { this.az = aim; this.pel = pel.clone(); this.level = S.sy; }
    this.az += wrap(aim - this.az) * (1 - Math.exp(-dt * (inAir ? .9 : walk ? 2.6 : 3.0))); this.level = ease(this.level, S.sy, S.mode === 'leap' ? 1.1 : 2.2, dt);
    // follow the rider closely sideways, more loosely up and down
    this.pel.x = pel.x; this.pel.z = pel.z; this.pel.y = pel.y;
    const h = Math.max(0, S.clear), hi = Math.max(sm(.6, 6, h), inAir ? .62 * sm(.5, 1.6, S.modeT) * sm(.9, 1.8, h) : 0); this.air = ease(this.air, inAir ? hi : 0, inAir ? 3.2 : 2.6, dt); const air = this.air;
    this.loopW = ease(this.loopW, inAir && Math.abs(S.yawRate) > 1.4 ? 1 : 0, Math.abs(S.yawRate) > 1.4 ? 3 : .9, dt);
    const trick = inAir && h > 1 && (Math.abs(S.rollV) > 1.2 || Math.abs(S.yawV) > 1.2 || S.grab || S.oneFoot || S.boardOff > .2 || S.slide > .3) && Math.abs(S.yawRate) < 1.6 ? 1 : 0; this.trick = ease(this.trick || 0, trick, trick ? 3.2 : 1.6, dt); const TK = this.trick;
    this.desc = ease(this.desc, inAir && vel.y < -1.5 && S.tta < 1.7 ? 1 : 0, 3, dt);
    const azE = this.az + wrap(-this.az) * (view === 'chase' ? Math.min(.72, .26 * air + .62 * this.loopW * air) : 0);   // swing round to look downwind when the kite is out there
    const fwd = new V3(Math.cos(azE), 0, Math.sin(azE)), right = new V3(-fwd.z, 0, fwd.x), ks = Math.sign(n.dot(right)) || 1;    // ks: which side of the frame the kite is on
    this.ks = this.init ? ease(this.ks, ks, 1.6, dt) : ks; const K = this.ks; this.foot = ease(this.foot || 0, walk ? 1 : 0, 2.5, dt);
    const edge = S.mode === 'ride' ? S.edge : 0, lean = S.mode === 'ride' ? 1 - S.up.y : 0;
    const pal = walk && S.act && (S.act.look || S.act.dance) ? S.act : null; if (pal) this.palAt = pal.ball ? null : pal.look || pal.dance; this.two = ease(this.two || 0, pal ? 1 : 0, pal ? 3.2 : 2.4, dt); const two = this.two < .01 ? 0 : this.two * this.two * (3 - 2 * this.two), ball = pal ? (this.isBall = !!pal.ball) : this.isBall;   // with someone: both of you in the picture
    let pos, look, fov, roll = 0, rp = 9, rl = 12;
    if (view === 'chase') {
      const speedK = sm(5, 15, sp), dist = lerp(2.95 + .45 * speedK - .5 * S.load - .2 * edge, 6.3 + 4.2 * this.loopW - 1.5 * TK, air) - .9 * this.desc * air;
      const height = lerp(1.22 - .25 * edge - .32 * S.load, 1.45 + h * lerp(.34, .80 - .12 * this.loopW, sm(2.5, 11, h)), air) + this.desc * (h * .14 + 1.1) * sm(.8, 3, h);
      pos = this.pel.clone().addScaledVector(fwd, -dist - .9 * this.foot).addScaledVector(right, K * (.38 + .55 * edge) * (1 - air)); pos.y = this.level + height + .35 * this.foot;
      // aim: past the rider, turned towards the kite so the rider sits off-centre and the lines lead across the frame
      const ground = pel.clone().addScaledVector(fwd, 6).addScaledVector(right, K * 2.0); ground.y = lerp(pel.y, this.level + .95, .55) + .06;
      const dr = pel.clone().sub(pos).normalize(), dk = kite.clone().sub(pos).normalize(), sep = dr.angleTo(dk);
      const want = clamp(sep / RAD * 1.16 + 16, 58, 94), room = clamp((sep - .74 * want * RAD * .5) / Math.max(sep, .01), .22, .60); const ad = dr.clone().lerp(dk, room).normalize(); const land = pel.clone().addScaledVector(vel, .55).sub(pos).normalize();
      const airDir = ad.lerp(land, this.desc * .8).normalize(); ground.sub(pos);
      airDir.lerp(dr, TK * .72).normalize(); look = ground.normalize().lerp(airDir, sm(.05, .75, air)).normalize();
      if (two) { const a = S.heading + Math.PI + (ball ? .62 : 1.12), d = ball ? 4.6 : 3.1, mid = pel.clone(); if (ball) mid.addScaledVector(fwd, 1.6); else if (this.palAt) mid.lerp(new V3(this.palAt.x, pel.y, this.palAt.z), .5); const q = mid.clone().add(new V3(Math.cos(a) * d, 0, Math.sin(a) * d)); q.y = pel.y + (ball ? .85 : .55); pos.lerp(q, two); look.lerp(mid.setY(pel.y + .34).sub(pos).normalize(), two).normalize(); }
      { const b = S.board; if (b) (this.bp ||= new V3()).set(b.x, S.sy + .1, b.z); this.seek = ease(this.seek || 0, b && S.mode === 'swim' ? 1 : 0, b ? 1.6 : 2.4, dt); const q = this.seek * this.seek * (3 - 2 * this.seek); if (q > .01 && this.bp) {   // the board is out there: stand behind yourself so that both are in the picture
        const to = this.bp.clone().sub(pel).setY(0), d = Math.min(30, to.length()); if (d > .3) to.normalize(); else to.copy(fwd); this.seekD = (this.seekD || to.clone()).lerp(to, 1 - Math.exp(-dt * 1.4)).normalize(); const p = pel.clone().addScaledVector(this.seekD, -4.4 - .10 * d).addScaledVector(new V3(-this.seekD.z, 0, this.seekD.x), 2.7); p.y = this.level + 2.5 + .06 * d; pos.lerp(p, q); look.lerp(pel.clone().addScaledVector(this.seekD, Math.min(d, 16) * .30).setY(this.level - .25).sub(pos).normalize(), q).normalize(); } }
      fov = lerp(57 + 11 * speedK + 2 * edge, lerp(lerp(want, 62, this.desc), 50, TK), sm(.05, .8, air)); roll = K * (.16 * lean + .02) * (1 - air) + clamp(S.carve, -1.5, 1.5) * .06 * (1 - air);
    } else if (view === 'line') {                                         // small camera clamped on the lines, looking down at the rider
      const p = model.barC.clone().addScaledVector(kite.clone().sub(model.barC).normalize(), 3.4); pos = p.addScaledVector(fwd, -.4); pos.y = Math.max(pos.y, this.level + 1.2); look = pel.clone().addScaledVector(fwd, .9).add(new V3(0, .15, 0)).sub(pos).normalize(); fov = 82; roll = 0; rp = 14; rl = 14;
    } else if (view === 'drone') {
      this.orbit += dt * .10; const a = this.az + Math.PI + .75 * K + .5 * Math.sin(this.orbit), d = 8.6 + h * .4; pos = pel.clone().add(new V3(Math.cos(a) * d, 0, Math.sin(a) * d)); pos.y = this.level + 3.6 + h * .8; look = pel.clone().add(new V3(0, .6 + h * .05, 0)).addScaledVector(n, 2.5 * air).sub(pos).normalize(); fov = 50; rp = 3; rl = 6;
    } else {                                                              // beach: long lens from downwind
      if (!this.anchor || Math.hypot(this.anchor.x - pel.x, this.anchor.z - pel.z) > 95) this.anchor = pel.clone().add(new V3(30, 0, 0)).addScaledVector(fwd, 52); pos = this.anchor.clone(); pos.y = this.level + 2.3; const t = pel.clone(); t.y += h * .12 + .4; look = t.sub(pos).normalize(); fov = clamp(2 * Math.atan((2.0 + h * .42) / Math.max(8, pel.distanceTo(pos))) / RAD, 9, 60); rp = 40; rl = 9;
    }
    // keep out of the water, whatever the waves are doing
    if (!this.init) { this.off = pos.clone().sub(pel); this.look = look.clone(); this.fov = fov; this.roll = roll; this.init = true; }
    const off = pos.clone().sub(pel); this.off.x = ease(this.off.x, off.x, rp, dt); this.off.z = ease(this.off.z, off.z, rp, dt); const y = pos.y; this.y = this.y == null || view !== this.ly ? y : ease(this.y, y, view === 'chase' ? 6 : rp, dt); this.ly = view;
    this.look.lerp(look, 1 - Math.exp(-dt * rl * (view === 'chase' && inAir ? .7 : 1))).normalize(); this.fov = ease(this.fov, fov, fov > this.fov + 4 ? 6 : 3.2, dt); this.roll = ease(this.roll, roll, 4, dt);
    c.position.set(pel.x + this.off.x, this.y, pel.z + this.off.z); const wl = waveAt(c.position.x, c.position.z); if (c.position.y < wl + .5) c.position.y = this.y = wl + .5;
    if (view === 'chase' && walk) this.room(c.position, pel, S);
    // shake: chop at speed, kite yanks, heavy landings
    const s = this.shakeOn ? 1 : 0, T = S.t; this.shake *= Math.exp(-dt * 3.2); // a hand-held camera on a soft arm: a landing drops it, the kite's yank throws it, then it settles
    if (S.mode === 'ride' || inAir) { const surge = clamp((S.tension - this.lastT) / dt, 0, 14000); if (surge > 3500 && S.tension > 1700) this.jv.addScaledVector(n, (surge - 3500) * dt * .0011); } this.lastT = S.tension;
    this.jv.addScaledVector(this.jolt, -70 * dt); this.jv.multiplyScalar(Math.exp(-dt * 9)); this.jolt.addScaledVector(this.jv, dt); this.jolt.clampLength(0, .55); const buzz = (S.mode === 'ride' ? .0035 * sm(5, 14, sp) : 0) * s, sh = this.shake * .05 * s;
    c.position.addScaledVector(this.jolt, s); if (c.position.y < wl + .4) c.position.y = wl + .4; const L = this.look.clone(); L.x += (Math.sin(T * 23) * .6 + Math.sin(T * 41.7) * .4) * (sh + buzz); L.y += (Math.sin(T * 27.3 + 1) * .6 + Math.sin(T * 47) * .4) * (sh + buzz * 1.4); L.z += Math.sin(T * 25.1 + 2) * (sh + buzz);
    // the rider never leaves the picture, however hard the launch: turn the head to follow if they get near the edge
    if (view === 'chase' || view === 'drone') { const to = pel.clone().addScaledVector(model.U, .15).sub(c.position).normalize(), lim = this.fov * RAD * .5 * lerp(.74, .50, TK), a = L.angleTo(to); if (a > lim) { L.normalize().lerp(to, 1 - lim / a).normalize(); this.look.lerp(L, .25).normalize(); } }
    c.fov = this.fov; c.updateProjectionMatrix(); c.up.set(0, 1, 0); if (Math.abs(L.y) > .985) c.up.copy(fwd); c.lookAt(c.position.clone().add(L)); c.rotateZ(this.roll + Math.sin(T * 19) * sh * .5); c.updateMatrixWorld();
  }
}
