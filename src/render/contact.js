// Anything that touches the sea, in one place. Say where a point of a body is and how thick it is there, every frame, and the
// rest follows: water sheared off in a V while it cuts along, a plop when it goes in, foam and ripples left behind, drips after it comes out.
// Hands, hips, knees, feet, swimmers and other kiters all go through here, so the same movement always makes the same water.
import * as THREE from '../../vendor/three.module.js';
import { pack } from './spray.js';
const V3 = THREE.Vector3, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, R = (a, b) => a + Math.random() * (b - a);
export class Contact {
  // sea(x, z): height of the water. foam(x, z, r, a): leave foam there, with a below 0 only ripples
  constructor(spray, sea, foam) { this.s = spray; this.sea = sea; this.foam = foam; this.at = new Map(); this.used = [null, null]; this.hand = { c: 0, u: 0, p: new V3() }; this.wetArm = { l: 0, r: 0 }; }
  reset() { this.at.clear(); this.hand.c = 0; }
  // key: whose point it is. p: its lowest point. size: how thick it is, metres. thr: how much it throws. lift: slower than this it only makes ripples. punch: throws it higher than its speed alone would, top: but never faster than this. curtain: gets one of the two pairs of fine curtains
  // Gives back how hard it cuts the water right now, 0 to 1
  touch(key, p, size, dt, { thr = 1, lift = 2.2, curtain = 0, drip = 1, punch = 1, top = 9, v = null, sea = null } = {}) {
    if (dt <= 0) return 0; if (!(Math.abs(p.x + p.y + p.z) < 1e7)) { this.at.delete(key); return 0; } let q = this.at.get(key); if (!q) this.at.set(key, q = { p: p.clone(), v: new V3(), c: 0, y: 0, in: false, foam: 0, w: 0, out: 9, wet: 0, side: 1, side0: Math.random() * 6, run: Math.random() * 50, wait: 0 }); q.seen = this.t;
    const L = this.s, far = q.p.distanceTo(p); if (far > 4 + 30 * dt) { q.p.copy(p); q.c = 0; q.yw = undefined; return 0; } if (v) q.v.copy(v); else q.v.lerp(p.clone().sub(q.p).multiplyScalar(1 / dt), 1 - Math.exp(-dt * 30));
    const y = sea ?? this.sea(p.x, p.z), d = y - p.y, u = Math.hypot(q.v.x, q.v.z), T = u > .05 ? new V3(q.v.x / u, 0, q.v.z / u) : new V3(1, 0, 0), S = new V3(-T.z, 0, T.x), was = q.in, yA = q.yw ?? y, at = f => yA + (y - yA) * f; q.yw = y; q.in = d > 0; q.wait -= dt;
    const deep = clamp((d + size * .15) / (size * 1.4), 0, 1) * sm(size * 3 + .35, size * 3, d), c = q.c = deep * sm(lift, lift * 2.4, u) * thr, from = q.p;
    // (something half a metre down moves water, but throws none)
    // going in: the faster and flatter it lands, the bigger the plop
    const down = Math.max(0, -q.v.y); if (q.in && !was && q.wait < 0) { const k = size * (down * .9 + u * .16) * thr; if (k > .03) { this.plop(p.clone().setY(y), q.v, k, size, key); q.wait = .22; } }
    // cutting along: a small curtain to each side, clumps and drops thrown back and out, the finest as mist
    if (c > .02) {
      const g = size / .05, big = Math.sqrt(g), up = Math.min(top, (1.1 + .235 * u) * (.55 + .55 * c) * Math.min(1.5, big) * punch), out = (.35 + .105 * u) * (.6 + .5 * c) * Math.min(1.6, big), n = Math.min(5, Math.ceil(u * dt / .13)), pt = f => new V3(from.x + (p.x - from.x) * f, 0, from.z + (p.z - from.z) * f);
      // it never runs evenly: the tail swells and sinks with the chop
      const X = q.run, beat = .80 + .28 * Math.sin(X * 1.3 + q.side0) + .20 * Math.sin(X * 2.9 + 1); const pair = curtain ? this.lend(key) : -1; if (pair >= 0) for (let i = 0; i < n; i++) { const f = (i + 1) / n, o = pt(f); o.y = at(f) - .01; q.run += u * dt / n; q.j = (q.j || 0) * .80 + R(-.5, .5) * .34; for (const e of [0, 1]) { const s = e ? 1 : -1, j = 1 + .35 * q.j * s; L.fine[pair * 2 + e].line(o.clone().addScaledVector(S, s * size * .4), new V3(S.x * s * out * j + T.x * u * .36, up * clamp(beat * .95 + .16 * q.j, .2, 1.3), S.z * s * out * j + T.z * u * .36), Math.min(1, .35 + c * 1.1), q.run + e * 7.3, dt * (1 - f)); } }
      if (pair < 0) q.run += u * dt; q.w += dt * c * L.k * Math.min(3, big); while (q.w > 0) { q.w -= 1 / 600; const f = Math.random(), o = pt(f), s = q.side = -q.side, y0 = at(f), k = Math.random(), hi = clamp(beat, .35, 1.4);
        // the white mass: water closing behind the hand and thrown up in lumps, half of it straight up the middle
        if (k < .24) { const mid = k < .11, b = R(.22, .55) * u, w = mid ? out * R(-.35, .35) : out * R(.2, 1.1) * s, z0 = mid ? 0 : s * size * .4; L.puff.add(o.x + S.x * z0, y0 + .01, o.z + S.z * z0, T.x * b + S.x * w, up * R(.25, mid ? 1.25 : 1.) * hi, T.z * b + S.z * w, (.026 + .050 * Math.random()) * (.6 + .4 * g) + .016, R(.32, .78), 1, 2.3, 1.2, y0, pack(S.x * s, mid ? 1.6 : .8, S.z * s)); }
        else if (k < .27) L.mist(o.x, y0 + .08 + .15 * Math.random(), o.z, T.x * u * R(.1, .4) + R(-.3, .3), up * R(.3, .8) * hi, T.z * u * R(.1, .4) + R(-.3, .3), R(.07, .16) * big, R(.6, 1.3), .15 * c);
        else { const b = R(.22, .72) * u, w = out * R(-.2, 1.75) * s; L.drop.add(o.x, y0 + .01, o.z, T.x * b + S.x * w + R(-.2, .2), up * R(.35, 1.6) * hi, T.z * b + S.z * w + R(-.2, .2), .0013 + Math.random() ** 2 * .0040 * Math.min(1.4, big), R(.35, .85), 1, 0, .45, y0); } }
    }
    // foam: a thin line where it went, and two fainter ones that open up behind
    if (q.in && u > .25) { const step = Math.max(.08, size * 1.1); q.foam += u * dt; let n = 0; while (q.foam > step && n++ < 8) { q.foam -= step; const o = p.clone().addScaledVector(T, -q.foam - size), w = Math.max(.075, size * .95), a = deep * sm(.4, 3.5, u); this.foam(o.x + R(-.6, .6) * w, o.z + R(-.6, .6) * w, w * R(.9, 2.2), a * R(.70, 1)); if (u > 2.5 && curtain) for (const s of [-1, 1]) { const m = 1.4 * size + .06, l = .5; this.foam(o.x - T.x * l * R(.3, 1.6) + S.x * s * m * R(.5, 1.5), o.z - T.z * l * R(.3, 1.6) + S.z * s * m * R(.5, 1.5), w * R(.5, 1.2), a * R(0, .42)); } else this.foam(o.x, o.z, w * 2.4, -.5 * deep); } }
    // out again: it runs off, then drips
    if (q.in) { q.wet = Math.min(1, q.wet + dt * 6); q.out = 0; } else if ((q.out += dt) < 2.4 && q.wet > .1 && drip) { q.d = (q.d || 0) + dt * q.wet * L.k * drip * (60 * Math.exp(-q.out * 3.2) + 12 * Math.exp(-q.out * 1.1)); for (; q.d > 1; q.d--) L.drop.add(p.x + R(-1, 1) * size * .5, p.y + R(0, size * 2.5), p.z + R(-1, 1) * size * .5, q.v.x * .92 + R(-.15, .15), q.v.y * .6 + R(-.2, .1), q.v.z * .92 + R(-.15, .15), .0022 + Math.random() * .0028, .7, .95, 0, .3, y); }
    q.p.copy(p); q.y = d; return c;
  }
  // the fine curtains are few: whoever has them keeps them until it lets go
  lend(key) { const t = this.t, u = this.used; let i = u.findIndex(x => x?.key === key); if (i < 0) i = u.findIndex(x => !x || t - x.t > .25 || t < x.t); if (i < 0) return -1; if (u[i]?.key !== key) for (const e of [0, 1]) this.s.fine[i * 2 + e].L.length = 0; u[i] = { key, t }; return i; }
  // something drops into the water: a small crown, drops, a ring of foam. k: how hard, about .1 for a hand and 1 for a body
  plop(p, v, k, size = .1, who = null) {
    if (who) this.noise?.(who, Math.min(1, k), p);   // who: so that it is heard as well. noise(who, how hard, where) is set by the game
    const L = this.s, h = clamp(k, .03, 1.6), up = 1.0 + 2.9 * Math.sqrt(h), n = Math.round(clamp(10 + 90 * h, 8, 90) * L.k), out = .35 + 1.7 * Math.sqrt(h); if (h > .16) L.crown(p, { x: v.x * .3, z: v.z * .3 }, out * .9, up * .95, size * .7, clamp(.5 + h, 0, 1));
    for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, c = Math.cos(a), b = Math.sin(a), e = Math.sqrt(Math.random()), w = out * e * R(.5, 1.3); if (i % 5 === 0) L.puff.add(p.x + c * size * .6, p.y + .01, p.z + b * size * .6, v.x * .32 + c * w, up * R(.3, .9), v.z * .32 + b * w, R(.03, .07) * (1 + h), R(.25, .5), .85, 1.8, 1.2, p.y, pack(c, .7, b)); L.drop.add(p.x + c * size * .6, p.y + .01, p.z + b * size * .6, v.x * .3 + c * w, up * R(.35, 1.25), v.z * .3 + b * w, .0016 + Math.random() ** 2 * .005, R(.35, .9), 1, 0, .4, p.y); }
    const x = p.x, z = p.z, r0 = size, rf = size * 1.5 + .25 * Math.sqrt(h), af = clamp(.45 + h, 0, 1); if (rf < .17) this.foam(x, z, rf, af); else L.over(.16 + .5 * rf, (q, u) => { for (let i = 0; i < 3; i++) { const c = Math.random() * 6.283, d = rf * u * R(.2, 1.15); this.foam(x + Math.cos(c) * d, z + Math.sin(c) * d, rf * R(.18, .42), af * R(.6, 1)); } });   // it spreads, it does not appear
    if (h < .8) L.over(.5, (q, u) => this.foam(x, z, r0 * 2 + (.5 + 1.1 * h) * u, -.35 * (1 - u)));
  }
  begin(t) { if (t < (this.t ?? 0) - 1) this.reset(); this.t = t; }
}
// an arm that has been in the water shines up to the elbow. It hooks into whatever the wet surface is made of, and does nothing if there is no wetness in it
export function wetArms(mats, rest) {
  const u = { uArm: { value: new THREE.Vector3(0, 0, Math.abs(rest.lowerarm_l.p.x)) } };
  for (const mat of mats) { const was = mat.onBeforeCompile, k = mat.customProgramCacheKey(); mat.onBeforeCompile = (s, r) => {
    was.call(mat, s, r); if (!s.fragmentShader.includes('uniform float uWet;') || !s.fragmentShader.includes('varying vec3 vRest;')) return; s.uniforms.uArm = u.uArm;
    s.fragmentShader = s.fragmentShader.replace('uniform float uWet;', 'uniform float uWet; uniform vec3 uArm; float gWet = 0.;').replace(/\buWet\b(?!;)/g, 'gWet').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\ngWet = max(uWet, 1.15 * (vRest.x > 0. ? uArm.x : uArm.y) * smoothstep(uArm.z - .03, uArm.z + .09, abs(vRest.x)));');
  }; mat.customProgramCacheKey = () => 'arm' + k; } return u.uArm.value;
}
