// How people stand when nothing happens: weight on one leg, that knee straight, the other one loose, shoulders over the ankles, arms
// hanging or put away somewhere. Worked out on each body from its own bones, so a hand on the hip is on that person's hip.
// Breathing and slow swaying come on top (render/motion.js).
import * as THREE from '../../vendor/three.module.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, v = (x = 0, y = 0, z = 0) => new V3(x, y, z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), M4 = new THREE.Matrix4(), X = v(1, 0, 0), Y = v(0, 1, 0), Z = v(0, 0, 1);
const basis = (x, y, z) => new Q4().setFromRotationMatrix(M4.makeBasis(x, y, z)), perp = (a, n) => a.clone().addScaledVector(n, -a.dot(n)), frameDH = (d, h) => { const z = perp(h, d).normalize(); return basis(v().crossVectors(d, z), d, z); }, rot = (ax, a) => new Q4().setFromAxisAngle(ax, a);
// the turn of a hand, away from rest, that points its fingers along d with the palm facing p
export const handQ = (m, s, d, p) => { d = d.clone().normalize(); p = perp(p, d).normalize(); return basis(v().crossVectors(d, p), d, p).multiply(m.f0['hand_' + s].q); };
// Everything for the left leg carrying the weight. Metres on a body with 87 cm legs, x to the left, z forward.
// hip: how far over the foot, tilt, turn; feet: x, z, turned out; back: lean, tilt, turn of the chest; arms: hang, hip, cross, belt (a hand half in the side pocket)
const POSES = {
  ease: { hip: [.050, .075, .06], feet: [[.085, -.01, .16], [-.125, .055, -.38]], back: [.02, -.045, -.05], l: 'hang', r: 'hang' },
  even: { hip: [.012, .02, -.02], feet: [[.115, .0, .20], [-.115, .02, -.24]], back: [.01, -.01, .02], l: 'hang', r: 'hang' },
  hip: { hip: [.052, .085, .10], feet: [[.080, -.01, .14], [-.140, .07, -.46]], back: [.02, -.05, -.10], l: 'hang', r: 'hip' },
  pocket: { hip: [.050, .080, .08], feet: [[.082, -.01, .15], [-.135, .06, -.42]], back: [.01, -.045, -.07], l: 'hang', r: 'belt' },
  cross: { hip: [.040, .055, -.04], feet: [[.095, .0, .18], [-.115, .035, -.30]], back: [-.02, -.035, .04], l: 'cross', r: 'cross' },
  belt: { hip: [.045, .065, -.06], feet: [[.090, .0, .18], [-.130, .05, -.36]], back: [.0, -.04, .04], l: 'belt', r: 'belt' },
};
export const isStance = n => n[0] === '@';
const flipB = b => b.endsWith('_l') ? b.slice(0, -1) + 'r' : b.endsWith('_r') ? b.slice(0, -1) + 'l' : b;
export function stance(m, name) {
  const kept = m.stances ||= {}; if (kept[name]) return kept[name]; if (name.endsWith('-')) { const a = stance(m, name.slice(0, -1)), q = {}; for (const b in a.q) { const s = a.q[flipB(b)]; q[b] = new Q4(s.x, -s.y, -s.z, s.w); } return kept[name] = { q, r: v(-a.r.x, a.r.y, a.r.z), curl: { l: a.curl.r, r: a.curl.l } }; }
  const S = POSES[name.slice(1)], R = m.rest, k = (m.len.thigh + m.len.calf) / .87, q = {}, sole = m.solesAt, off = (a, b) => R[a].p.clone().sub(R[b].p);
  const eul = (x, y, z) => rot(Y, y).multiply(rot(Z, z)).multiply(rot(X, x)); q.pelvis = eul(.06, S.hip[2], S.hip[1]); q.spine_03 = eul(S.back[0], S.back[2], S.back[1]); q.spine_01 = q.pelvis.clone().slerp(q.spine_03, .35); q.spine_02 = q.pelvis.clone().slerp(q.spine_03, .75); q.neck_01 = q.spine_03.clone().slerp(new Q4(), .5).premultiply(rot(X, .06)); q.head = eul(.02, S.back[2] * .3, 0);
  // legs: the body is as high as the straight leg allows
  const foot = s => { const f = S.feet[s === 'l' ? 0 : 1], d = off('ball_' + s, 'foot_' + s), a = f[2], fq = rot(Y, a - Math.atan2(d.x, d.z)); return { q: fq, a, ank: v(f[0] * k, R['foot_' + s].p.y - sole, f[1] * k).sub(v(Math.sin(a), 0, Math.cos(a)).multiplyScalar(.05 * k)) }; };
  const full = m.len.thigh + m.len.calf, P = v(S.hip[0] * k, 0, -.012 * k), hl = off('thigh_l', 'pelvis').applyQuaternion(q.pelvis), fl = foot('l'), fr = foot('r'), dx = P.x + hl.x - fl.ank.x, dz = P.z + hl.z - fl.ank.z; P.y = fl.ank.y + Math.sqrt((full * .9965) ** 2 - dx * dx - dz * dz) - hl.y;
  { const hr = off('thigh_r', 'pelvis').applyQuaternion(q.pelvis).add(P), L = hr.distanceTo(fr.ank), most = full * .994; if (L > most) P.y -= (L - most) * 1.04; }
  const chain = (a, b, o, to, la, lb, pole) => { const d = to.clone().sub(o); let L = d.length(); d.normalize(); L = clamp(L, Math.abs(la - lb) + .04, la + lb - .002); let pp = perp(pole, d); if (pp.lengthSq() < 1e-5) pp = perp(v(.1, 1, .3), d); pp.normalize(); const c = (la * la + L * L - lb * lb) / (2 * la * L), d1 = d.clone().multiplyScalar(c).addScaledVector(pp, Math.sqrt(Math.max(0, 1 - c * c))), e = o.clone().addScaledVector(d1, la), d2 = o.clone().addScaledVector(d, L).sub(e).normalize(), h = v().crossVectors(d, pp); q[a] = frameDH(d1, h).multiply(m.f0[a]); q[b] = frameDH(d2, h).multiply(m.f0[b]); return d2; };
  for (const [s, f] of [['l', fl], ['r', fr]]) { chain('thigh_' + s, 'calf_' + s, off('thigh_' + s, 'pelvis').applyQuaternion(q.pelvis).add(P), f.ank, m.len.thigh, m.len.calf, v(Math.sin(f.a), .0, Math.cos(f.a))); q['foot_' + s] = f.q; q['ball_' + s] = f.q.clone(); }
  // arms
  const c1 = P.clone().add(off('spine_01', 'pelvis').applyQuaternion(q.pelvis)), c2 = c1.clone().add(off('spine_02', 'spine_01').applyQuaternion(q.spine_01)), c3 = c2.clone().add(off('spine_03', 'spine_02').applyQuaternion(q.spine_02)), curl = {}, cq = q.spine_03, hipW = off('thigh_l', 'pelvis').x + .055 * k;
  for (const s of ['l', 'r']) {
    const g = s === 'l' ? 1 : -1, what = S[s], inC = (x, y, z) => v(g * x, y, z).applyQuaternion(cq), low = what === 'hang'; q['clavicle_' + s] = q.spine_03.clone().multiply(rot(Z, g * (low ? -.05 : what === 'hip' ? .05 : 0))); const cl = c3.clone().add(off('clavicle_' + s, 'spine_03').applyQuaternion(cq)), sh = cl.add(off('upperarm_' + s, 'clavicle_' + s).applyQuaternion(q['clavicle_' + s])), la = m.len.upper, lb = m.len.fore, U = 'upperarm_' + s, D = 'lowerarm_' + s, hd = (d, p) => { q['hand_' + s] = handQ(m, s, d, p); };
    if (what === 'hang') { const to = v(Math.max(g * sh.x + .035 * k, hipW + .084 * k) * g, sh.y - (la + lb) * .965, sh.z + .055 * k), d = chain(U, D, sh, to, la, lb, v(g * .25, 0, -1)); hd(d.clone().add(v(-g * .06, 0, -.10)), v(-g, 0, .16)); curl[s] = .44; }
    if (what === 'hip') { const to = P.clone().add(v(g * (hipW + .058 * k), .105 * k, -.020 * k)), d = chain(U, D, sh, to, la, lb, v(g, .05, -.55)); hd(v(-g * .10, -.45, .9), v(-g, -.25, .10)); curl[s] = .34; }
    if (what === 'belt') { const to = P.clone().add(v(g * (hipW + .034 * k), .045 * k, .070 * k)); chain(U, D, sh, to, la, lb, v(g * .75, .0, -1)); hd(v(-g * .22, -1, .16), v(-g, -.10, -.25)); curl[s] = .50; }
    if (what === 'cross') { const up = g > 0, to = sh.clone().setX(0).add(inC(up ? -.080 : -.095, up ? -.215 : -.275, up ? .215 : .190).multiplyScalar(k)); chain(U, D, sh, to, la, lb, v(g * .8, -1, .05)); hd(up ? inC(-1, .34, -.42) : inC(-1, .30, -.40), up ? inC(-.35, -.1, -1) : inC(-.2, 0, -1)); curl[s] = up ? .42 : .30; }      // one hand lies on the other arm, the other one goes under it
  }
  return kept[name] = { q, r: P, curl };
}
