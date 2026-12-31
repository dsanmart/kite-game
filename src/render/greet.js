// How people greet and what their hands do while they talk. Every move is a function of time for two bodies at once: where the hands go,
// how hips and chest turn, how far apart they stand. Both arms are solved to the same point, so hands really meet on any two bodies.
// Rules: hips first, then chest, then arm, then hand; every path is an arc; nothing waits before a touch and nothing stops after it.
import * as THREE from '../../vendor/three.module.js';
const V3 = THREE.Vector3, v = (x = 0, y = 0, z = 0) => new V3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, UP = v(0, 1, 0);
// a smooth line through keys [[time, value], ...]: no overshoot, still at the turning points, moving through all the others
export function line(K, t) {
  if (t <= K[0][0]) return K[0][1]; const n = K.length; if (t >= K[n - 1][0]) return K[n - 1][1]; let i = 0; while (t > K[i + 1][0]) i++;
  const s = j => { if (K[j][2] != null) return K[j][2]; if (!j || j === n - 1) return 0; const a = (K[j][1] - K[j - 1][1]) / (K[j][0] - K[j - 1][0]), b = (K[j + 1][1] - K[j][1]) / (K[j + 1][0] - K[j][0]); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const [x0, y0] = K[i], [x1, y1] = K[i + 1], h = x1 - x0, u = (t - x0) / h, m0 = s(i) * h, m1 = s(i + 1) * h, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * y1 + (u3 - u2) * m1;
}
const bez = (a, b, c, d, u) => { const w = 1 - u; return a.clone().multiplyScalar(w * w * w).addScaledVector(b, 3 * w * w * u).addScaledVector(c, 3 * w * u * u).addScaledVector(d, u * u * u); };
const mixd = (a, b, u) => a.clone().lerp(b, u).normalize();
// ---- the long one. t = 0 is when the hands meet. For somebody new: a clasp, a nod, half a step back. For a friend the shoulders meet as well, with
// two pats on the back; the second one already pushes you apart
export const FROM = -.62, HELLO = { new: { out: .32, said: .52, end: .98, pats: [] }, friend: { out: .58, said: .84, end: 1.30, pats: [.34, .55], meet: .28 } };
// how far apart the two stand, given where they start, how fast they come and at what distance their chests touch (hug, 0 for no hug). It never stands still: in, a little give at each pat, and out
// The hips stay back and the shoulders lean in: there is a hook on the harness between the two
export const apart = (t, D0, v0, D1, hug) => line(hug ? [[FROM, D0, -v0], [0, .86, -Math.min(1.7, v0 + .6)], [.26, hug + .010, -.75], [.37, hug - .030, 0], [.46, hug - .014, .12], [.54, hug - .030, .10], [.72, hug + .11], [.96, .82], [HELLO.friend.end, D1, 0]] : [[FROM, D0, -v0], [0, .90, -Math.min(1.5, v0 + .4)], [.22, .765, -.10], [.34, .775, .12], [.62, .90], [HELLO.new.end, D1, 0]], t);
export const beside = (t, hug) => hug ? line([[-.25, 0], [.26, .070], [.42, .088], [.54, .076], [.66, .082], [1.08, 0]], t) : line([[-.2, 0], [.2, .018], [.7, 0]], t);          // both step a little to their own left, so that right shoulder finds right shoulder
// the back between the shoulder blades, on the clothes this body wears: how far behind the spine, and which way it faces. Measured once for each outfit
export function backOf(b) {
  const meshes = b.meshes.filter(m => m.visible && m.geometry.attributes.skinIndex && !/hair|brows|eyes|beard|fuzz|shades|cap|helmet|lid|kit|gear/.test(m.name)), key = meshes.map(m => m.name).join(); if (b.backK === key) return b.backAt; b.backK = key; const o = b.rest.spine_03.p, y0 = o.y + .035, z = [0, 0], w = [0, 0]; let f = 0;
  for (const m of meshes) { const p = m.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) - y0, q = p.getZ(i) - o.z; if (Math.abs(y) > .095) continue; if (Math.abs(x) < .12) f = Math.max(f, q); if (Math.abs(x + .07) < .05) { const k = +(y > 0), h = +(x > -.07); z[k] = Math.min(z[k], q); if (Math.abs(x + .07) > .025) w[h] = Math.min(w[h], q); } } }
  return b.backAt = { z: (z[0] + z[1]) / 2 || -.125, y: .035, tilt: clamp(Math.atan2(z[1] - z[0], .095), -.35, .35), turn: clamp(Math.atan2(w[0] - w[1], .055), 0, .45), front: f || .14 };
}
// how far apart two spines are when the chests meet
export const touching = (a, b) => backOf(a).front + backOf(b).front;
// one side of it. me, you: the two bodies; who 0 or 1: they do not do it alike and not quite together
export function hello(t0, me, you, who, hug) {
  const t = t0 - (who ? .045 : 0), k = who ? .86 : 1, P = me.pel, Q = you.pel, u = Q.clone().sub(P).setY(0).normalize(), L = v(u.z, 0, -u.x), rise = b => b.w.upperarm_r.p.y + b.pel.y, H = (rise(me) + rise(you)) / 2, mid = P.clone().add(Q).multiplyScalar(.5), at = (o, a, b, c) => o.clone().addScaledVector(u, a).addScaledVector(L, b).add(v(0, c, 0)), T = hug ? HELLO.friend : HELLO.new, O = T.out;
  const a0 = hug && backOf(me), b0 = hug && backOf(you), far = hug ? clamp(((a0.front + b0.front - b0.z - .06) / (me.len.upper + me.len.fore) - .74) / .07, 0, 1) : 0;   // short arms reach from the shoulder blade
  // a pat goes through both: whoever gets it rocks forward and nods a little, whoever gives it leans into it
  const rock = hug ? T.pats.reduce((a, p, i) => a + (i ? .7 : 1) * Math.sin(Math.PI * clamp((t0 - p) / .20, 0, 1)), 0) : 0, body = hug ? {
    hip: k * line([[-.60, 0], [-.36, -.10], [-.06, .10], [.26, .20], [.46, .10], [.62, .14], [.90, -.06], [1.25, 0]], t), twist: k * line([[-.56, 0], [-.30, -.16], [.02, .16], [.28, -.20], [.42, -.30], [.54, -.24], [.76, .02], [1.0, .05], [1.3, 0]], t),
    reach: far * sm(.0, .28, t) * sm(.95, .62, t), lean: k * line([[-.55, 0], [-.05, .07], [.30, .29], [.46, .255], [.58, .26], [.80, .06], [1.0, -.045], [1.3, 0]], t) + (who ? .085 : .055) * rock, roll: line([[.02, 0], [.32, .055], [.46, .035], [.60, .055], [.85, -.015], [1.15, 0]], t), tip: line([[.02, 0], [.26, .34], [.44, .42], [.64, .36], [.90, 0]], t), dip: (who ? .6 : 1) * line([[-.35, 0], [.06, .012], [.24, .006], [.38, .030], [.47, .014], [.60, .026], [.86, .006], [1.1, 0]], t), nod: .09 * rock + line([[.1, 0], [.34, .10], [.62, .04], [.95, -.03], [1.2, 0]], t), hurry: line([[-.62, .7], [-.3, 1], [.9, 1], [1.3, .3]], t0) } : {
    hip: k * line([[-.60, 0], [-.36, -.10], [-.02, .10], [.22, .04], [.55, -.06], [.95, 0]], t), twist: k * line([[-.56, 0], [-.30, -.16], [.03, .20], [.24, .10], [.50, -.03], [.75, -.04], [1.0, 0]], t),
    lean: k * line([[-.55, 0], [-.05, .07], [.12, .10], [.30, .045], [.58, -.035], [.95, 0]], t), roll: line([[0, 0], [.18, .03], [.5, -.01], [.8, 0]], t), dip: line([[-.35, 0], [.08, .016], [.26, .004], [.50, .016], [.9, 0]], t), nod: line(who ? [[.10, 0], [.27, .17], [.44, -.02], [.62, 0]] : [[.04, 0], [.20, .20], [.36, -.03], [.55, 0]], t0), hurry: line([[-.62, .7], [-.3, 1], [.7, 1], [1.1, .3]], t0) };
  const arms = [], q = who ? t0 - .05 * sm(0, -.35, t0) : t0;   // the hands themselves meet on one clock
  // the right hand: back past the hip, round and up from below, into the other hand. It gives, is pulled in between the two chests, and slides out over the fingers
  { const C = at(mid, 0, 0, H - mid.y - .095 - (hug ? .055 * line([[-.02, 0], [.10, 1], [.24, .35], [.40, 1.1], [.56, .75], [.74, .6]], q) : .065 * line([[-.02, 0], [.09, 1], [.20, -.15], [.32, .45], [.5, .7]], q))), U = clamp((q + .60) / .60, 0, 1), g = U ** 1.35, slip = line([[O, 0], [O + .10, .03], [O + .20, .10], [O + .34, .22]], q), rest = at(P, -.03, -.29, -.10), back = at(P, -.16, -.36, .00), low = C.clone().addScaledVector(u, -.26).addScaledVector(L, -.12).add(v(0, -.26, 0));
    const c = q < 0 ? bez(rest, back, low, C, g) : C.clone().addScaledVector(u, -slip).add(v(0, -.24 * sm(O + .16, O + .52, q), 0)), shut = line([[-.16, .12], [-.03, .26], [.07, .90], [O, .84], [O + .14, .50], [O + .30, .30]], q), up = v(0, .82, 0).addScaledVector(u, .58), d = q < 0 ? mixd(v(0, -1, 0).addScaledVector(u, .25), up, sm(.06, .80, g)) : mixd(up, v(0, -.15, 0).addScaledVector(u, 1), sm(O - .04, O + .24, q)), p = L.clone().add(v(0, .10 * sm(-.3, 0, q), 0)).normalize();
    const w = sm(-.60, -.36, q) * sm(O + .62, O + .20, q); if (w > 0) arms.push({ s: 'r', to: c.clone().addScaledVector(d, -.071).addScaledVector(p, -.021), dir: d, palm: p, w, curl: shut, thumb: .15 + .6 * sm(-.02, .10, q) * sm(O + .22, O + .02, q), pole: v(0, -1, 0).addScaledVector(L, -.50).addScaledVector(u, -.25) }); }
  // the free arm: the elbow lifts out to the side, the forearm folds round, and the palm lies flat between the shoulder blades
  if (hug) {
    const S = backOf(you), cq = you.w.spine_03.q.clone().multiply(you.rest.spine_03.q.clone().invert()), F = v(0, 0, 1).applyQuaternion(cq), X = v(1, 0, 0).applyQuaternion(cq), Y = v(0, 1, 0).applyQuaternion(cq), n = F.clone().addScaledVector(Y, -Math.tan(S.tilt)).addScaledVector(X, Math.tan(S.turn)).normalize(), up = clamp((me.w.upperarm_l.p.y + P.y - you.w.spine_03.p.y - Q.y - S.y) * .5 - .03, -.03, .09), B = you.w.spine_03.p.clone().add(Q).addScaledVector(F, S.z).addScaledVector(X, -.08).addScaledVector(Y, S.y + up).addScaledVector(F, up * Math.tan(S.tilt));
    const lift = who ? line([[.12, .22], [.36, .030], [.43, 0], [.60, 0], [.72, .06]], t) : line([[.10, .22], [.28, .045], [T.pats[0], 0], [.39, .002], [.465, .019], [T.pats[1], 0], [.60, .003], [.74, .07]], t), a = sm(.02, .32, t), away = sm(.60, .84, t);
    const to = B.clone().addScaledVector(n, -lift).addScaledVector(L, .20 * (1 - a) + .20 * away).addScaledVector(u, -.10 * (1 - a) - .20 * away).add(v(0, -.08 * (1 - a) - .10 * away, 0)), d = X.clone().addScaledVector(n, -X.dot(n)).normalize().multiplyScalar(.95).addScaledVector(Y, .24).normalize().lerp(u.clone().add(v(0, .1, 0)).normalize(), .6 * (1 - a) + .5 * away).normalize();
    const w = sm(-.06, .26, t) * sm(1.06, .66, t); if (w > 0) arms.push({ s: 'l', to: to.addScaledVector(d, -.080).addScaledVector(n, -.015), dir: d, palm: n, w, curl: .10 + .12 * (1 - a) + .20 * away, thumb: .15, pole: v(0, -.55, 0).addScaledVector(L, 1).addScaledVector(u, -.10) }); }
  return { arms, body, fast: sm(-.52, -.24, t0) * sm(T.end + .1, T.end - .2, t0) };
}
// ---- one hand at a time, while somebody talks or listens. Places are seen from the chest: x to the side of that hand, y up, z forward, on an arm of 57 cm
const MOVES = {
  open: { T: 1.7, in: .34, out: .55, keys: [[0, .19, -.43, .12], [.34, .07, -.28, .23], [.62, .15, -.235, .26], [1.05, .11, -.275, .245], [1.7, .19, -.41, .16]], d: [.10, .10, 1], p: [-.35, .92, -.10], curl: .30, body: [.05, .10] },
  give: { T: 1.2, in: .30, out: .5, keys: [[0, .20, -.42, .13], [.28, .05, -.23, .23], [.52, .15, -.205, .285], [.80, .13, -.25, .26], [1.2, .20, -.40, .17]], d: [.22, .16, 1], p: [-.60, .75, .05], curl: .34, body: [.03, .12] },
  point: { T: 1.6, in: .36, out: .55, keys: [[0, .21, -.41, .11], [.38, .17, -.17, .25], [.62, .24, -.125, .29], [1.05, .22, -.155, .275], [1.6, .22, -.38, .17]], d: [.62, .16, 1], p: [-.55, -.80, 0], curl: .55, finger: 1, body: [.03, .20] },
  self: { T: 1.4, in: .36, out: .5, keys: [[0, .18, -.40, .16], [.36, -.10, -.13, .165], [.95, -.105, -.14, .160], [1.4, .10, -.30, .26]], d: [-1, .30, .10], p: [0, .05, -1], curl: .24, body: [-.02, .04] },
  // in passing: a small open hand beside the shoulder, up for half a second. The other arm keeps running
  hi: { T: .66, in: .16, out: .24, fast: .6, keys: [[0, .20, -.38, .13], [.17, .17, -.075, .235], [.34, .195, -.05, .25], [.44, .19, -.07, .245], [.66, .20, -.36, .15]], d: [.10, 1, .02], p: [.22, .06, 1], curl: .17, body: [-.01, .05] },
  // and to say goodbye: the same, slower and lower
  bye: { T: 1.05, in: .32, out: .44, keys: [[0, .20, -.38, .13], [.32, .175, -.16, .235], [.54, .195, -.13, .25], [.72, .185, -.15, .245], [1.05, .20, -.36, .15]], d: [.12, 1, .12], p: [.22, .06, 1], curl: .24, body: [.01, .04] },
  shaka: { T: 1.5, in: .30, out: .5, keys: [[0, .22, -.36, .14], [.30, .21, -.02, .30], [.55, .23, .01, .32], [1.0, .22, -.02, .31], [1.5, .22, -.30, .20]], d: [.12, 1, .22], p: [-.55, 0, -.80], curl: .3, shaka: 1, body: [-.01, .05] },
};
const SLOW = 1.42; export const moveSecs = n => SLOW * MOVES[n].T;
// n: which move, s: hand, t: seconds since it began, size: 0 to 1
export function move(n, s, t, size, me) {
  t /= SLOW;
  const g = s === 'l' ? 1 : -1, cq = me.w.spine_03.q.clone().multiply(me.rest.spine_03.q.clone().invert()), l = (x, y, z) => v(g * x, y, z).applyQuaternion(cq), sh = me.w['upperarm_' + s].p.clone().add(me.pel), k = (me.len.upper + me.len.fore) / .57;
  const M = MOVES[n]; if (!M || t < 0 || t > M.T) return null; const w = sm(0, M.in, t) * sm(M.T, M.T - M.out, t) * size, at = i => line(M.keys.map(q => [q[0], q[i]]), t), beat = Math.sin(clamp((t - M.in) / .42, 0, 1) * Math.PI), q = l(at(1) * k, (at(2) - .015 * beat) * k, at(3) * k), nod = line([[M.in * .35, 0], [M.in * 1.55, 1.16], [M.in * 2.3, .90], [M.in * 3.1, 1.04], [M.T - .3, .95], [M.T, .45]], t);
  // it all comes from the elbow, close to the body. The wrist follows late, swings a little too far and back: fingers down first, up last
  const d = l(...M.d).add(M.shaka ? l(.34 * Math.sin(t * 13) * sm(.25, .4, t) * sm(1.15, .9, t), 0, 0) : v()).normalize(), drop = l(M.d[0], M.d[1] - .9, M.d[2] * .7); return { arms: [{ s, to: sh.add(q), dir: mixd(drop, d, nod), palm: l(...M.p), w, curl: M.curl + .10 * (1 - nod), thumb: .2, finger: M.finger ? w : 0, shaka: M.shaka ? sm(.05, .30, t) * sm(M.T, M.T - .3, t) : 0, pole: l(.62, -1, -.42) }], fast: M.fast || 0, body: { hip: 0, twist: -g * (M.body[1]) * w, lean: M.body[0] * w, roll: 0, dip: 0 } };
}
// while two people talk nobody stands like a post: hips, chest and shoulders drift, each at its own slow pace, never the same twice
export const drift = (t, seed) => { const s = (w, p) => .62 * Math.sin(t * w + seed * p) + .38 * Math.sin(t * w * 1.73 + seed * p * 2.1 + 1.3); return { arms: [], fast: 0, body: { hip: .055 * s(.83, 5.1), twist: .075 * s(1.07, 3.3), lean: .012 + .030 * s(.71, 7.7), roll: .028 * s(.94, 2.9), dip: .007 + .007 * s(.83, 5.1), nod: .02 * s(1.31, 4.4), tip: .05 * s(.67, 6.1) } }; };
export const add = (a, b) => { if (!a) return b; if (!b) return a; const o = {}; for (const k of ['hip', 'twist', 'lean', 'roll', 'dip', 'nod', 'tip', 'reach']) o[k] = (a.body[k] || 0) + (b.body[k] || 0); return { arms: [...a.arms, ...b.arms], body: o, fast: Math.max(a.fast || 0, b.fast || 0) }; };
