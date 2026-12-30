// The rider. A real skinned human, posed every frame from the simulation: feet strapped to the board, hands on the
// bar, body leaning against the pull. No canned animation, so every jump looks the way it was flown.
import * as THREE from '../../vendor/three.module.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, TAU = Math.PI * 2;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const v = (x = 0, y = 0, z = 0) => new V3(x, y, z), from = o => new V3(o.x, o.y, o.z);
const ease = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt));
const perp = (a, n) => a.clone().addScaledVector(n, -a.dot(n));
const M4 = new THREE.Matrix4(), M4Q = new Q4();
const basis = (x, y, z) => new Q4().setFromRotationMatrix(M4.makeBasis(x, y, z));
const frameDH = (d, h) => { const z = perp(h, d).normalize(); return basis(v().crossVectors(d, z), d, z); };   // y along d, z along the hinge
const rotV = (a, axis, t) => a.clone().applyAxisAngle(axis, t);
const FINGERS = ['index', 'middle', 'ring', 'pinky'];
import { Motion, CLIPS, momentAt, motionReady } from './motion.js';
import { Moves } from './moves.js';
import { wetSurface } from './skin.js';
import { Breeze, hairMaterial, flutter } from './hair.js';
import { moveFace } from './light.js';
// where the working muscles sit on the resting body, as a point and a radius
function muscles(R) {
  const P = [], at = (a, b, t, dx, dy, dz, r) => { const p = R[a].p.clone().lerp(R[b].p, t); P.push(new THREE.Vector4(p.x + dx, p.y + dy, p.z + dz, r)); };
  for (const s of ['l', 'r']) { const g = s === 'l' ? 1 : -1; at('upperarm_' + s, 'lowerarm_' + s, .56, 0, .010, .034, .056); at('upperarm_' + s, 'lowerarm_' + s, .52, g * .008, 0, -.036, .060); at('lowerarm_' + s, 'hand_' + s, .24, g * .020, .010, 0, .052); at('calf_' + s, 'foot_' + s, .27, 0, 0, -.045, .070); at('thigh_' + s, 'calf_' + s, .74, 0, 0, .046, .070); }
  return { n: P.length, u: { uBulge: { value: P }, uFlex: { value: new Array(P.length).fill(0) } } };
}
// the harness takes the colours of the one you picked: its dark cloth the first, its bright trim the second
const dyed = (m, u) => { const was = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { was.call(m, s, r); Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float waist; varying float vWaist, vWaistY;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaist = waist; vWaistY = position.y;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWaist, vWaistY; uniform vec2 uDyeY; uniform float uDyeK; uniform vec3 uDyeA, uDyeB;').replace('#include <map_fragment>', '#include <map_fragment>\nif (vWaist * uDyeK > .5) { vec3 c = diffuseColor.rgb; float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b)); diffuseColor.rgb = mix(uDyeA * (.75 + 14. * lo), uDyeB, smoothstep(.10, .22, hi - lo) * smoothstep(.20, .27, abs(vWaistY - uDyeY.x) / uDyeY.y)); }'); }; const k = m.customProgramCacheKey(); m.customProgramCacheKey = () => 'dye' + k; return m; };
export class RiderModel {
  constructor(gltf, gear, tex) {
    this.root = gltf.scene; this.rig = null; this.b = {}; this.rest = {}; this.meshes = [];
    const kept = gltf.userData.rest; if (!kept) this.root.position.set(0, 0, 0); this.root.updateMatrixWorld(true);
    this.root.traverse(o => { if (o.isBone) this.b[o.name] = o; if (o.isSkinnedMesh) this.meshes.push(o); });
    if (kept) this.rest = kept; else for (const [n, o] of Object.entries(this.b)) this.rest[n] = { p: o.getWorldPosition(v()), q: o.getWorldQuaternion(new Q4()), lp: o.position.clone() };
    gltf.userData.rest = this.rest; const R = this.rest, dir = (a, b) => R[b].p.clone().sub(R[a].p).normalize(), dist = (a, b) => R[b].p.distanceTo(R[a].p);
    this.len = { thigh: dist('thigh_l', 'calf_l'), calf: dist('calf_l', 'foot_l'), upper: dist('upperarm_l', 'lowerarm_l'), fore: dist('lowerarm_l', 'hand_l') };
    this.hips = { l: R.thigh_l.p.clone().sub(R.pelvis.p), r: R.thigh_r.p.clone().sub(R.pelvis.p) };
    // rest frames of limbs: direction + hinge axis
    this.f0 = {};
    for (const s of ['l', 'r']) {
      const leg = v(0, 0, 1), arm = v(0, -.35, -1);
      for (const [a, b, p] of [['thigh_', 'calf_', leg], ['calf_', 'foot_', leg], ['upperarm_', 'lowerarm_', arm], ['lowerarm_', 'hand_', arm]]) { const d = dir(a + s, b + s); this.f0[a + s] = frameDH(d, v().crossVectors(d, p)).invert(); }
      const hd = dir('hand_' + s, 'middle_01_' + s), ac = perp(R['index_01_' + s].p.clone().sub(R['pinky_01_' + s].p), hd).normalize(); let palm = v().crossVectors(hd, ac); if (palm.y > 0) palm.negate();
      this.f0['hand_' + s] = { q: basis(...(b3 => [b3[0], b3[1], b3[2]])([v().crossVectors(hd, palm), hd, palm])).invert(), across: ac, dir: hd, palm, flip: v().crossVectors(hd, palm).dot(ac) };
    }
    // finger joints in the hand's own frame (along the hand, out of the palm), so a grip can be worked out exactly
    this.fin = {}; for (const s of ['l', 'r']) { const f = this.f0['hand_' + s], h = R['hand_' + s].p, at = n => { const q = R[n].p.clone().sub(h); return [q.dot(f.dir), q.dot(f.palm)]; };
      for (const n of FINGERS) { const J = [1, 2, 3].map(k => at(`${n}_0${k}_${s}`)), seg = [[J[1][0] - J[0][0], J[1][1] - J[0][1]], [J[2][0] - J[1][0], J[2][1] - J[1][1]]]; this.fin[n + s] = { j: J[0], l: [Math.hypot(...seg[0]), Math.hypot(...seg[1])], r: [Math.atan2(seg[0][1], seg[0][0]), Math.atan2(seg[1][1], seg[1][0]), Math.atan2(seg[1][1], seg[1][0]) + .12] }; } }
    if (!gear) { this.group = new THREE.Group(); this.group.add(this.root); this.w = {}; for (const n in this.b) this.w[n] = { p: v(), q: new Q4() }; this.pel = v(); this.lookQ = null; this.ph = 0; return; }   // only the skeleton: the people on the beach use the same one
    const orm = m => ({ map: tex[m + '_color'], normalMap: tex[m + '_normal'], aoMap: tex[m + '_orm'], roughnessMap: tex[m + '_orm'], metalnessMap: tex[m + '_orm'], roughness: 1, metalness: 1 });
    // water makes everything shine. wet: 1 just out of the water, 0 dry
    this.wet = { value: .8 }; this.breeze = new Breeze(); this.wind = 30; const skinned = orm('body'); skinned.metalnessMap = null; skinned.metalness = 0; this.wrinkle = { value: tex.body_wrinkle || new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1) }; this.wrinkle.value.needsUpdate = true;
    const fabric = () => wetSurface(new THREE.MeshPhysicalMaterial({ ...orm('gear'), clearcoat: .22, clearcoatRoughness: .34 }), { wet: this.wet, beadsPer: 260 });
    this.dyeU = { uDyeK: { value: 0 }, uDyeA: { value: new THREE.Color() }, uDyeY: { value: new THREE.Vector2(0, 1) }, uDyeB: { value: new THREE.Color() } };
    this.mat = { body: wetSurface(new THREE.MeshPhysicalMaterial({ ...skinned, clearcoat: .42, clearcoatRoughness: .30 }), { wrinkles: this.wrinkle, wet: this.wet, suit: true, beadsPer: 330, under: this.under = { value: 1 }, face: this.faceU = { value: new THREE.Vector4() }, flex: this.muscle = muscles(this.rest) }), gear: dyed(fabric(), this.dyeU), shorts: flutter(fabric(), this.breeze), hair: hairMaterial(tex.hair, this.breeze, this.wet), hairface: hairMaterial(tex.hair, this.breeze, this.wet, this.faceU), eyes: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .28, clearcoat: 1, clearcoatRoughness: .04 }) }; this.mat.eyes.onBeforeCompile = s => moveFace(s, this.faceU); this.mat.eyes.customProgramCacheKey = () => 'eyes';
    for (const m of this.meshes) { m.material = this.mat[/body/.test(m.name) ? 'body' : /eyes|hairface/.test(m.name) ? m.name : /hair/.test(m.name) ? 'hair' : /shorts/.test(m.name) ? 'shorts' : 'gear']; m.castShadow = m.receiveShadow = true; m.frustumCulled = false; if (/^hair/.test(m.name)) m.receiveShadow = false; } for (const m of this.meshes) if (m.name === 'hairtop') { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox; this.mat.hair.userData.crown.value.set((b.min.x + b.max.x) / 2, b.max.y - .03, this.rest.head.p.z - .03); } this.head('hair');   // locks shading each other through a shadow map looks blocky; the hair light does it by itself
    this.group = new THREE.Group(); this.group.add(this.root);
    this.board = new THREE.Mesh(gear.board, new THREE.MeshPhysicalMaterial({ map: tex.board_color, roughness: .42, metalness: 0, clearcoat: .8, clearcoatRoughness: .15 })); this.board.castShadow = this.board.receiveShadow = true; this.board.frustumCulled = false; this.group.add(this.board);
    this.own = { geo: gear.board, map: tex.board_color };
    this.bar = new THREE.Mesh(gear.bar, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 })); this.bar.castShadow = true; this.bar.frustumCulled = false; this.group.add(this.bar);
    this.w = {}; for (const n in this.b) this.w[n] = { p: v(), q: new Q4() };
    this.hook = v(); this.barC = v(); this.barX = v(1, 0, 0); this.pel = v(); this.chest = v(); this.headP = v(); this.reset();
  }
  // the face and the muscles answer to what is happening
  live(S, dt) {
    const f = this.faceU.value, t = S.t, air = S.mode === 'air', act = S.act?.clip || '', big = air ? sm(2.5, 9, S.clear) : 0, pull = S.gear ? 0 : sm(900, 2800, S.tension), cheer = S.cheer && S.cheerT > 0 ? 1 : 0; if (S.mode !== this.fMode) { this.fT = 0; this.fMode = S.mode; } this.fT = (this.fT || 0) + dt;
    const effort = Math.max(S.load || 0, S.mode === 'ride' ? .9 * (S.absorb || 0) : 0, .55 * pull, S.mode === 'climb' ? .5 : 0, air ? .7 * sm(.55, .15, S.tta) : 0) * (1 - cheer), wow = air ? big * sm(0, .35, this.fT) * sm(3.2, 1.3, this.fT) * .8 : S.mode === 'crash' ? 1 : 0, grin = Math.max(cheer, S.shaka > .05 ? .8 : 0, S.drag > .3 ? .55 : 0, /happy|cheer|dance|salsa|five|laugh/.test(act) ? .9 : 0, air ? .5 * big * sm(1.2, 2.4, this.fT) * (S.grab ? 1.4 : 1) : 0, .16 + .10 * Math.sin(t * .31)) * (1 - .8 * effort);
    f.x = ease(f.x, clamp(grin, 0, 1), 5, dt); f.y = ease(f.y, clamp(effort, 0, 1), 8, dt); f.z = ease(f.z, clamp(wow, 0, 1) * (1 - .5 * effort), 7, dt); const bl = (t * .27 + .13 * Math.sin(t * .9)) % 1; f.w = bl < .035 ? Math.sin(bl / .035 * Math.PI) : 0; if (this.say > .01) { f.z = Math.max(f.z, .62 * this.say); f.x *= 1 - .5 * this.say; }
    const u = this.muscle.u.uFlex.value; ['l', 'r'].forEach((s, i) => { const d = (a, b) => this.w[a + s].p.distanceTo(this.w[b + s].p), bend = clamp((1 - d('upperarm_', 'hand_') / (this.len.upper + this.len.fore)) * 2.6, 0, 1), knee = clamp((1 - d('thigh_', 'foot_') / (this.len.thigh + this.len.calf)) * 2.4, 0, 1), k = i * 5, w = .45 + .55 * pull, aim = [.0095 * bend * w, .0045 * (1 - bend) * w, .0040 * (.35 + .65 * pull), .0050 * Math.max(knee * .7, S.load || 0), .0075 * knee]; for (let j = 0; j < 5; j++) u[k + j] = ease(u[k + j], aim[j], 9, dt); });
  }
  // what is on the head: loose hair, a cap or a helmet. The hair underneath shows where it would
  head(what) { this.onHead = what; const show = { hair: ['hairnape', 'hairlow', 'hairtop'], cap: ['hairnape', 'hairlow', 'cap'], helmet: ['hairnape', 'helmet'] }[what]; for (const m of this.meshes) if (/hair|cap|helmet/.test(m.name) && m.name !== 'hairface') m.visible = show.includes(m.name); }
  // skin: 'body' in shorts, 'wet' in a wetsuit. cloth: which colours. T: loaded textures
  dress(skin, cloth, T) {
    const b = this.mat.body; b.map = T[skin + '_color']; b.normalMap = T[skin + '_normal']; b.aoMap = b.roughnessMap = T[skin + '_orm']; if (T.body_wrinkle) this.wrinkle.value = T.body_wrinkle; for (const m of [this.mat.gear, this.mat.shorts]) m.map = T[cloth + '_color'];
    for (const m of this.meshes) if (m.name === 'shorts') m.visible = skin === 'body'; this.under.value = skin === 'body' ? 1 : 0;
  }
  reset() { this.psi = 0; this.air = 0; this.cr = .3; this.flex = 0; this.off = 0; this.grabW = 0; this.grabV = v(); this.spin = 0; this.lastYaw = 0; this.lastMode = 'ride'; this.lookQ = null; this.barS = null; this.foot1 = 0; this.kick = 0; this.sway = v(); this.lv = null; this.nh = 0; this.flip = 0; this.hold = 0; this.sunk = 0; this.fold = 0; this.tws = 0; this.ph = 0; this.foot = 0; this.pull = 0; this.need = 0; this.moves?.reset(); this.nose = 0; this.last = null; this.soft = null; this.motion?.reset(); this.float = 0; this.stw = 0; this.face = 0; this.kt = 0; this.kdS = null; this.fl = undefined; }
  // world orientation of a bone -> stored, position follows from the parent
  set(n, q) { const o = this.b[n], p = this.w[o.parent.name], w = this.w[n]; w.q.copy(q); w.p.copy(this.rest[n].lp).applyQuaternion(p.q).add(p.p); o.quaternion.copy(p.q).invert().multiply(q); }
  turn(n, delta) { this.set(n, delta.clone().multiply(this.rest[n].q)); }                     // delta = world rotation away from the rest pose
  // going from one way of moving to another (riding, walking, falling): start from the last pose and let the difference melt away
  handover(T = .32) { this.soft = { t: 0, T, off: {} }; }
  soften() {
    const o = this.soft, last = this.last; if (!o || !last) return; const u = 1 - sm(0, 1, o.t / o.T); this.order ||= (() => { const L = []; this.b.pelvis.traverse(x => { if (x.isBone) L.push(x.name); }); return L; })();
    for (const n of this.order) { const l = last[n]; if (!l) continue; const d = this.w[n].q.clone().multiply(M4Q.copy(this.rest[n].q).invert()); if (!o.off[n]) o.off[n] = l.clone().multiply(d.clone().invert()); d.premultiply(new Q4().slerp(o.off[n], u)); if (n === 'pelvis') { this.w.pelvis.q.copy(d).multiply(this.rest.pelvis.q); this.b.pelvis.quaternion.copy(this.w.pelvis.q); } else this.set(n, d.multiply(this.rest[n].q)); }
  }
  remember() { const last = this.last ||= {}; for (const n in this.w) (last[n] ||= new Q4()).copy(this.w[n].q).multiply(M4Q.copy(this.rest[n].q).invert()); (this.lastP ||= v()).copy(this.pel); }
  ik(a, b, la, lb, target, pole) {                                                       // two-bone chain; pole = where knee or elbow points
    const o = this.w[a].p; this.w[a].p.copy(this.rest[a].lp).applyQuaternion(this.w[this.b[a].parent.name].q).add(this.w[this.b[a].parent.name].p);
    const d = target.clone().sub(o); let L = d.length(); d.multiplyScalar(1 / Math.max(L, 1e-4)); L = clamp(L, Math.abs(la - lb) + .06, la + lb - .004);
    let pp = perp(pole, d); if (pp.lengthSq() < 1e-4) pp = perp(v(.1, 1, .3), d); pp.normalize();
    const c = (la * la + L * L - lb * lb) / (2 * la * L), s = Math.sqrt(Math.max(0, 1 - c * c)), d1 = d.clone().multiplyScalar(c).addScaledVector(pp, s), k = o.clone().addScaledVector(d1, la), d2 = o.clone().addScaledVector(d, L).sub(k).normalize(), h = v().crossVectors(d, pp);
    this.turn(a, frameDH(d1, h).multiply(this.f0[a])); this.turn(b, frameDH(d2, h).multiply(this.f0[b]));
    (this.miss ||= {})[a] = Math.max(0, d.dot(target.clone().sub(o)) - L);
    return d2;
  }
  // close each finger until it touches a round grip at (a, b) in the hand's frame. Returns the three bend angles
  wrap(f, a, b, R) {
    let x = f.j[0], y = f.j[1], t = []; for (let k = 0; k < 3; k++) { const dx = a - x, dy = b - y, L = Math.max(Math.hypot(dx, dy), R + .001); let th = Math.atan2(dy, dx) - Math.asin(R / L); if (k && th < t[k - 1]) th += TAU * Math.ceil((t[k - 1] - th) / TAU); if (k) th = Math.min(th, t[k - 1] + 1.75); t.push(th); if (k < 2) { x += Math.cos(th) * f.l[k]; y += Math.sin(th) * f.l[k]; } }
    return t.map((th, k) => th - f.r[k]);
  }
  // grip: { at: centre of the bar from the wrist, ax: along the bar, w: how closed the hand is on it }
  hand(s, dir, palm, curl, thumb = .5, grip = null) {
    const f = this.f0['hand_' + s], d = dir.clone().normalize(), p = perp(palm, d).normalize(), q = basis(v().crossVectors(d, p), d, p).multiply(f.q), ax = v().crossVectors(d, p); this.turn('hand_' + s, q);
    for (const [i, n] of FINGERS.entries()) { let t = 0; const gt = grip && this.wrap(this.fin[n + s], grip.at.dot(d), grip.at.dot(p), .0235); const sk = this.shk || 0, cu = curl + ((i < 3 ? 1.12 : .02) - curl) * sk, q1 = sk && i === 3 ? q.clone().premultiply(new Q4().setFromAxisAngle(v().crossVectors(d, f.across.clone().applyQuaternion(q)).normalize(), -.32 * sk)) : this.fst ? q.clone().multiply(new Q4().slerp(new Q4().setFromUnitVectors(this.fanDir(s, n), this.fanDir(s, 'middle')), .85 * this.fst)) : q; for (let k = 1; k <= 3; k++) { const b0 = cu * (k === 1 ? 1.15 : k === 2 ? 1.45 : .8) * (.94 + i * .04); t += b0 + ([1.62, 1.66, .95][k - 1] - b0) * (this.fst || 0); if (gt) t += (gt[k - 1] - t) * grip.w; this.turn(`${n}_0${k}_${s}`, new Q4().setFromAxisAngle(ax, t).multiply(q1)); } }
    if (grip && grip.w > .5) {                                                            // thumb goes round the other side and closes over the fingers
      const o = grip.ax.clone().multiplyScalar(Math.sign(grip.ax.dot(ax)) * f.flip || 1), c = grip.at.clone().addScaledVector(o, .030), pt = [c.clone().addScaledVector(d, -.026).addScaledVector(p, .004), c.clone().addScaledVector(d, -.004).addScaledVector(p, .032), c.clone().addScaledVector(d, .030).addScaledVector(p, .034)], R = this.rest;
      for (let k = 1; k <= 3; k++) { const nme = `thumb_0${k}_${s}`, par = this.w[this.b[nme].parent.name], here = this.rest[nme].lp.clone().applyQuaternion(par.q).add(par.p).sub(this.w['hand_' + s].p), rd = (k < 3 ? R[`thumb_0${k + 1}_${s}`].p.clone().sub(R[nme].p) : R[nme].p.clone().sub(R[`thumb_02_${s}`].p)).normalize().applyQuaternion(q), to = pt[k - 1].clone().sub(here).normalize(); this.turn(nme, new Q4().setFromUnitVectors(rd, to).multiply(q)); }
      return;
    }
    if (this.fst > .5) {                                                                   // thumb folded over the front of a fist
      const ac = f.across.clone().applyQuaternion(q), R = this.rest, at = (a, b, c) => d.clone().multiplyScalar(a).addScaledVector(p, b).addScaledVector(ac, c), pt = [at(.062, .030, .036), at(.078, .056, .016), at(.074, .060, -.012)];
      for (let k = 1; k <= 3; k++) { const nme = `thumb_0${k}_${s}`, par = this.w[this.b[nme].parent.name], here = R[nme].lp.clone().applyQuaternion(par.q).add(par.p).sub(this.w['hand_' + s].p), rd = (k < 3 ? R[`thumb_0${k + 1}_${s}`].p.clone().sub(R[nme].p) : R[nme].p.clone().sub(R[`thumb_02_${s}`].p)).normalize().applyQuaternion(q); this.turn(nme, new Q4().setFromUnitVectors(rd, pt[k - 1].clone().sub(here).normalize()).multiply(q)); }
      return;
    }
    const sk = this.shk || 0, out = new Q4().setFromAxisAngle(v().crossVectors(d, f.across.clone().applyQuaternion(q)).normalize(), .55 * sk); let t = -.25 * sk; for (let k = 1; k <= 3; k++) { t += thumb * (1 - sk) * (k === 1 ? .5 : .55); this.turn(`thumb_0${k}_${s}`, new Q4().setFromAxisAngle(ax, t).multiply(out).multiply(q)); }
  }
  // loosely curled fingers on a hand that is already turned the right way (delta away from rest)
  fingers(s, delta, curl = .3) { const f = this.f0['hand_' + s], d = f.dir.clone().applyQuaternion(delta), p = f.palm.clone().applyQuaternion(delta), ax = v().crossVectors(d, p).normalize(); const mid = this.fanDir(s, 'middle'); for (const [i, n] of FINGERS.entries()) { const fan = new Q4().slerp(new Q4().setFromUnitVectors(this.fanDir(s, n), mid), .62); let t = 0; for (let k = 1; k <= 3; k++) { t += curl * (k === 1 ? .9 : k === 2 ? 1.35 : .8) * (.85 + i * .12); this.turn(`${n}_0${k}_${s}`, new Q4().setFromAxisAngle(ax, t).multiply(delta).multiply(fan)); } } let t = 0; for (let k = 1; k <= 3; k++) { t += curl * .45; this.turn(`thumb_0${k}_${s}`, new Q4().setFromAxisAngle(ax, t).multiply(delta)); } }
  fanDir(s, n) { return this.rest[`${n}_02_${s}`].p.clone().sub(this.rest[`${n}_01_${s}`].p).normalize(); }
  // Both hands must be able to hold the bar. If it is too far away the rider pulls it in, and folds towards it.
  reach(kd, chestQ, P, dt) {
    const max = this.len.upper + this.len.fore + .080, gap = () => { let g = -9; for (const s of ['l', 'r']) { const sg = s === 'l' ? 1 : -1, sh = v(sg * .205, 0, .035).applyQuaternion(chestQ).add(this.shoulder(chestQ)).add(P); g = Math.max(g, this.barC.clone().addScaledVector(this.barX, -sg * .105).distanceTo(sh) - max); } return g; };
    let g = gap(); const want = clamp(this.fold + clamp(g * 3, -.45, .45) * dt * 5, 0, .40);
    for (let i = 0, d = this.barC.distanceTo(this.hook); i < 5 && g > 0 && d > .22; i++) { const k = Math.min(d - .22, .05); this.barC.addScaledVector(kd, -k); d -= k; const n = gap(); if (n >= g) { this.barC.addScaledVector(kd, k); break; } g = n; } this.fold = this.gh && this.grabW > .3 ? ease(this.fold, 0, 4, dt) : want;
    const h = this.barC.clone(); if (g > 0) { const sh = this.shoulder(chestQ).add(P); for (let i = 0; i < 6 && g > .001; i++) { this.barC.addScaledVector(sh.clone().sub(this.barC).normalize(), g * 1.25); g = gap(); } }
    const off = this.barC.clone().sub(h); if (!this.pull) this.pull = v(); this.pull.lerp(off, off.length() > this.pull.length() ? 1 : 1 - Math.exp(-dt * 8)); this.barC.copy(h).add(this.pull);
    const c0 = this.shoulder(chestQ).add(P), b = this.barC.clone().sub(c0).applyQuaternion(chestQ.clone().invert()); b.z = Math.max(b.z, .27); b.x = clamp(b.x, -.22, .22); this.barC.copy(b.applyQuaternion(chestQ)).add(c0);   // room for the chest
    this.chestQ = chestQ;
  }
  shoulder(chestQ) { return v(0, this.shY ??= this.rest.upperarm_l.p.y - this.rest.spine_03.p.y, .0).applyQuaternion(chestQ).add(this.w.spine_03.p); }
  // walking: where each foot is in its step. The foot on the ground stays put while the body passes over it
  stride(S, dt) {
    const sp = Math.abs(S.walkV || 0), run = sm(2.4, 4, sp), go = sm(.05, .6, sp), sf = .60 - .25 * run, A = .33 + .05 * run; this.ph = (this.ph + (S.walkV || 0) * dt * sf / (2 * A)) % 1; this.steps = {};
    for (const s of ['l', 'r']) { let u = (this.ph + (s === 'l' ? 0 : .5)) % 1; if (u < 0) u += 1; const st = u < sf, k = st ? u / sf : (u - sf) / (1 - sf); this.steps[s] = st ? { x: A * (1 - 2 * k) * go, y: .055 * sm(.62, 1, k) * go, p: .75 * sm(.60, 1, k) * go - .20 * sm(.2, 0, k) * go } : { x: A * (-1 + 2 * k * k * (3 - 2 * k)) * go, y: (.055 * (1 - k) + (.11 + .16 * run) * Math.sin(Math.PI * k)) * go, p: (.75 * (1 - k) - .2 * k) * go }; }
    this.bob = go * (-.012 + .018 * Math.cos(this.ph * 4 * Math.PI)) - .03 * run;
  }
  // ---- on your own two feet: recorded movement, with the gear carried along
  onFoot(S, dt) {
    dt = Math.min(dt, .05); const M = this.motion ||= new Motion(this, 'm'); M.travel = false; const leap = S.mode === 'leap', sp = S.walkV || 0, T = v(Math.cos(S.heading), 0, Math.sin(S.heading)), was = this.fm; if (this.lastMode !== S.mode && this.lastMode !== 'walk' && this.lastMode !== 'leap') { M.reset(); this.fm = null; this.idle = 0; }
    this.lastMode = S.mode; const trick = leap && (Math.abs(S.roll) > .05 || Math.abs(S.rollV) > 1.5), twist = leap && !trick && (Math.abs(S.yaw) > .05 || Math.abs(S.yawV) > 1.5), clipT = (c, p) => c.air[0] + (c.air[1] - c.air[0]) * p;
    const wet = S.mode === 'swim', climb = S.mode === 'climb', fall = S.mode === 'crash', act = S.mode === 'walk' ? S.act : null;
    if (wet || climb || fall) {                                                                // free of the gear: swim, climb the ladder, fall and get up again
      const key = wet ? 'swim' : climb ? 'climb' : 'fall'; if (this.fm !== key) { this.handover(was === 'leap' ? .30 : .45); this.fm = key; }
      if (fall) M.play(S.modeT < 1.25 ? 'fallFront' : 'upFront', { fade: .3, at: S.modeT < 1.25 ? .35 : .4, rate: S.modeT < 1.25 ? 1.1 : 2.4 }); else if (climb) M.play('climb', { fade: .25, rate: S.modeT < .3 ? .2 : 1.15 }); else { this.sw = ease(this.sw || 0, Math.abs(sp) > .35 ? 1 : 0, 3, dt); M.play(this.sw > .5 ? 'crawl' : 'breast', { fade: .7, rate: this.sw > .5 ? .8 + .2 * Math.abs(sp) : .55 }); } this.wasV = 0;
    } else if (act) {                                                                          // doing something with someone, or with the gear
      if (this.actK !== act.t0) { this.actK = act.t0; this.handover(.28); M.play(act.clip, { fade: .28, again: true, at: act.from || 0, rate: act.rate || 1 }); } this.fm = 'act'; this.wasV = 0;
    } else if (leap) {
      const left = S.leapLeft || 0, all = S.modeT + left; if (this.fm !== 'leap') { this.fm = 'leap'; this.up0 = Math.abs(sp) > 2.2 ? 'jumpRun' : 'jump'; this.ft = null; } if ((trick || twist) && !this.tricky) { this.handover(.24); this.ft = null; } this.tricky = trick || twist; const n = trick ? 'flip' : twist ? 'spin360' : all > 1.12 ? 'leapOff' : this.up0, c = CLIPS[n], e = M.play(n, { fade: trick ? .10 : .14, rate: 0 }), p = S.modeT / Math.max(.05, all);
      const goal = trick ? (left < .32 ? c.air[1] - left * .42 : c.tuck - .025) : clipT(c, p); this.ft = this.ft == null ? goal : this.ft + clamp(goal - this.ft, -1.5 * dt, 1.5 * dt); e.t = this.ft; this.land = n;
    } else {
      this.tricky = false; if (was === 'leap') { this.fm = 'land'; this.landT = 0; this.handover(.22); const e = M.now; if (e) e.rate = 1; }
      if (this.fm === 'land') { this.landT += dt; const e = M.now, hold = this.land === 'flip' ? .40 : Math.abs(sp) > 2 ? .16 : .62; if (e && e.name === 'gait' || this.landT > hold) this.fm = 'go'; }
      if (this.fm !== 'land') {
        this.fm = 'go'; const stop = this.wasV > 3.4 && Math.abs(sp) < this.wasV - .25 && S.edge != null && (this.dec = (this.dec || 0) + dt) > .07; if (Math.abs(sp) >= (this.wasV || 0) - .02) this.dec = 0;
        if (this.stopping) { this.stopping -= dt; { const e = M.now; if (e?.name === 'stopRun' && Math.abs(sp) > .25) { const g = momentAt('stopRun', Math.abs(sp) / M.leg, .3); e.t += clamp(g - e.t, 0, dt * 1.6); e.rate = .2; } else if (e) e.rate = 1; } if (this.stopping <= 0 || (sp > this.sv + .6)) this.stopping = 0; this.sv = Math.min(this.sv, sp); } else if (stop) { this.stopping = 1.15; this.sv = sp; M.play('stopRun', { fade: .18, at: momentAt('stopRun', Math.abs(sp) / M.leg, .3), again: true, rate: .2 }); this.handover(.2); }
        if (!this.stopping) { if (Math.abs(sp) > .22) { M.go(sp, this.idle > .4 ? .3 : .2); this.idle = 0; } else { this.idle = (this.idle || 0) + dt; const tn = S.carve || 0; if (Math.abs(tn) > .5) M.play(tn < 0 ? 'turnL' : 'turnR', { fade: .2, rate: clamp(Math.abs(tn) / .8, .8, 2.4) }); else { const q = Math.floor(this.idle / 9) % 4; M.play(q === 1 ? 'wait' : q === 3 ? 'stand' : 'idle', { fade: .5 }); } } }
      } this.wasV = ease(this.wasV || 0, Math.abs(sp), Math.abs(sp) > (this.wasV || 0) ? 12 : 3, dt);
    }
    M.sample(dt); const at = v(S.pos.x, wet || climb ? S.pos.y - M.mix.r[1] * M.leg * (climb ? 1 : .8 + .2 * this.sw) - (wet ? .02 + .10 * (1 - this.sw) : .02) : leap ? S.pos.y - .96 : S.gy, S.pos.z), yaw = Math.PI / 2 - S.heading; let tilt = null; if (leap && (S.roll || S.yaw)) { const y = new Q4().setFromAxisAngle(v(0, 1, 0), -S.yaw), f = T.clone().applyQuaternion(y), left = v().crossVectors(v(0, 1, 0), f); tilt = new Q4().setFromAxisAngle(left, S.roll).multiply(y); }
    const gy = S.gy, n = S.gn || { x: 0, y: 1, z: 0 }, ground = (x, z) => gy - ((x - S.pos.x) * n.x + (z - S.pos.z) * n.z) / Math.max(.4, n.y); const star = leap ? S.star || 0 : 0, dive = leap ? S.dive || 0 : 0;
    if (wet && this.sw < .98) { const l = v().crossVectors(v(0, 1, 0), T); tilt = new Q4().setFromAxisAngle(l, -1.0 * (1 - this.sw)); }   // treading water: upright
    M.apply(at, yaw, dt, { ground, air: leap || wet || climb ? 1 : 0, tilt, pivot: tilt && !wet ? .96 : null, still: leap || wet || climb, dip: act?.ball ? .10 * act.ball.w : 0, stiff: leap || wet || climb, look: act?.look ? v(act.look.x, act.look.y, act.look.z) : null, use: star + dive > .02 ? (q, F) => { const Ft = F, aim = (b, d, w) => { const from0 = this.rest[b.replace('upperarm', 'lowerarm').replace('thigh', 'calf')].p.clone().sub(this.rest[b].p).normalize(), a = Ft.clone().multiply(new Q4().setFromUnitVectors(from0, d.normalize())); q[b].slerp(a, w); const c = b.replace('upperarm', 'lowerarm').replace('thigh', 'calf'); q[c].slerp(a, w); if (b[0] === 'u') q['hand_' + b.at(-1)].slerp(a, w); else q['foot_' + b.at(-1)].slerp(a.clone().multiply(new Q4().setFromAxisAngle(v(1, 0, 0), .75)), w); }; for (const s of ['l', 'r']) { const g = s === 'l' ? 1 : -1; if (star > .02) { aim('upperarm_' + s, v(g * .95, .55, .1), star); aim('thigh_' + s, v(g * .62, -1, .05), star); } if (dive > .02) { aim('upperarm_' + s, v(g * .13, 1, .22), dive); aim('thigh_' + s, v(g * .07, -1, -.12), dive); } } for (const b of ['pelvis', 'spine_01', 'spine_02', 'spine_03']) q[b].slerp(Ft, .8 * Math.max(star, dive)); } : null, curl: null });
    this.foot = ease(this.foot, 1, 6, dt); this.psi = S.heading; this.air = 0; this.flip = 0; this.hy = null;
    const cq = this.chestQ, U = v(0, 1, 0).applyQuaternion(cq), F = v(0, 0, 1).applyQuaternion(cq), X = v(1, 0, 0).applyQuaternion(cq), P = this.pel; this.U = v(0, 1, 0).applyQuaternion(M.q.pelvis.clone().premultiply(new Q4().setFromAxisAngle(v(0, 1, 0), yaw))); this.F = F; this.X = X;
    if (S.gear) this.layGear(S, dt); else this.carryGear(S, dt, P, cq, X, F, trick || twist || star + dive > .1 || !!act); if (act?.touch) this.touch(act, S.t); if (act?.ball?.p) this.holdBall(act.ball.p, act.ball.w); this.chest.copy(this.w.spine_03.p).add(P); this.headP.copy(this.w.head.p).add(P);
  }
  // another board: its shape and its picture, or null for the one it came with
  ride(b) { b ||= this.own; b.geo ||= this.own.geo; const m = this.board, g = m.geometry, t = m.material.map; if (t === b.map) return; m.geometry = b.geo; m.material.map = b.map; m.material.side = b === this.own ? THREE.FrontSide : THREE.DoubleSide; m.material.needsUpdate = true; if (g !== this.own.geo && g !== b.geo) g.dispose(); if (t !== this.own.map) t.dispose(); }
  // another harness: the one you have on, dyed. It is sewn into the same mesh as the vest, so find it first: the piece that only covers the waist
  hook0() {
    for (const o of this.meshes) { if (!/gear/.test(o.name)) continue; const g = o.geometry, p = g.attributes.position, ix = g.index.array, root = new Int32Array(p.count).map((_, i) => i), at = i => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; }, seen = new Map(); for (let i = 0; i < p.count; i++) { const k = Math.round(p.getX(i) * 2e4) + ',' + Math.round(p.getY(i) * 2e4) + ',' + Math.round(p.getZ(i) * 2e4); if (seen.has(k)) root[at(i)] = at(seen.get(k)); else seen.set(k, i); }
      for (let i = 0; i < ix.length; i += 3) { root[at(ix[i])] = at(ix[i + 1]); root[at(ix[i + 1])] = at(ix[i + 2]); } const parts = new Map(); for (let i = 0; i < p.count; i++) { const r = at(i), y = p.getY(i), q = parts.get(r) || { n: 0, a: 9, b: -9, l: 9, r: -9 }; q.n++; q.a = Math.min(q.a, y); q.b = Math.max(q.b, y); q.l = Math.min(q.l, p.getX(i)); q.r = Math.max(q.r, p.getX(i)); parts.set(r, q); }
      const py = this.rest.pelvis.p.y, best = [...parts].filter(([, q]) => q.r - q.l > .22 && q.b - q.a < .32 && q.b - q.a > .1 && Math.abs((q.a + q.b) / 2 - py) < .22).sort((a, b) => b[1].n - a[1].n)[0]; this.waist = best?.[1]; const a = new Float32Array(p.count); if (best) for (let i = 0; i < p.count; i++) if (at(i) === best[0]) a[i] = 1; g.setAttribute('waist', new THREE.BufferAttribute(a, 1)); }
  }
  dye(c) {
    this.dyeU.uDyeK.value = c ? 1 : 0; if (!c) return; if (!this.waist) { this.hook0(); if (this.waist) this.dyeU.uDyeY.value.set((this.waist.a + this.waist.b) / 2, this.waist.b - this.waist.a); } this.dyeU.uDyeA.value.set(c[0]); this.dyeU.uDyeB.value.set(c[1]);
  }
  // the board and the bar on the sand
  layGear(S, dt) {
    const g = S.gear, k = 1 - Math.exp(-dt * 11), q = new Q4().setFromAxisAngle(v(0, 1, 0), -g.h); this.board.position.lerp(v(g.x, g.y + .075, g.z), k); this.board.quaternion.slerp(q, k); const bx = v(1, 0, 0).applyQuaternion(q), bz = v(0, 0, 1).applyQuaternion(q);
    this.barC.lerp(v(g.x, g.y + .045, g.z).addScaledVector(bz, .46), k); this.barX.copy(bx); this.bar.position.copy(this.barC); this.bar.quaternion.slerp(q, k); this.hook.copy(this.barC); this.barS = null; this.kdS = null; this.barW = 0; this.board.updateMatrixWorld(); this.bar.updateMatrixWorld();
  }
  // one hand to a point in the world, for a high five. Weight rises and falls round the moment they meet
  touch(a, t) { const T = t - a.t0, w = sm(.30, .72, T) * sm(1.15, .82, T); if (w < .01) return; const s = a.hand, sg = s === 'l' ? 1 : -1, cq = this.chestQ, l = (x, y, z) => v(x, y, z).applyQuaternion(cq), f = l(0, 0, 1).setY(0).normalize(), P = this.pel, own = this.w['hand_' + s].p.clone().add(P), to = v(a.touch.x, a.touch.y, a.touch.z).addScaledVector(f, -.035).add(v(0, -.09, 0)); this.ik('upperarm_' + s, 'lowerarm_' + s, this.len.upper, this.len.fore, own.lerp(to, w).sub(P), l(sg * .9, -.7, -.2)); if (w > .4) this.hand(s, v(0, 1, 0).addScaledVector(f, .12).normalize(), f, .05, .1); }
  // both hands on a ball
  holdBall(p, w) { if (w < .01) return; const cq = this.chestQ, l = (x, y, z) => v(x, y, z).applyQuaternion(cq), P = this.pel, b = v(p.x, p.y, p.z), f = l(0, 0, 1); for (const s of ['l', 'r']) { const sg = s === 'l' ? 1 : -1, own = this.w['hand_' + s].p.clone().add(P), to = b.clone().add(l(sg * .165, -.05, -.10)); this.ik('upperarm_' + s, 'lowerarm_' + s, this.len.upper, this.len.fore, own.lerp(to, w).sub(P), l(sg * 1, -.8, -.2)); if (w > .4) this.hand(s, f.clone().multiplyScalar(.8).add(v(0, .6, 0)).normalize(), l(-sg, .1, .25).normalize(), .18, .1); } }
  // board under the right arm, bar in the left hand. In a trick the left hand lets go of the bar and follows the movement
  carryGear(S, dt, P, cq, X, F, free) {
    const l = (x, y, z) => v(x, y, z).applyQuaternion(cq), hips = this.w.pelvis.q.clone().multiply(this.rest.pelvis.q.clone().invert()), hl = (x, y, z) => v(x, y, z).applyQuaternion(hips), bx = hl(-.02, .13, 1).normalize(), by = perp(hl(-1, .10, 0), bx).normalize(), q = basis(bx, by, v().crossVectors(bx, by)); if (v(0, 0, 1).applyQuaternion(q).dot(hl(0, 1, 0)) > 0) { by.negate(); q.copy(basis(bx, by, v().crossVectors(bx, by))); }
    const o = sm(.05, .95, this.foot); this.board.position.lerp(P.clone().add(hl(-.285, .10, .05)), o); this.board.quaternion.slerp(q, o); this.board.updateMatrixWorld();
    { const rail = v(0, 0, .175).applyQuaternion(this.board.quaternion).add(this.board.position).add(hl(.035, .055, 0)).sub(P); this.ik('upperarm_r', 'lowerarm_r', this.len.upper, this.len.fore, rail, l(-.75, -.6, -.6)); this.hand('r', hl(.12, -1, 0), hl(1, 0, 0), .85, .35); }
    this.hook.copy(P).add(hl(0, .10, .17)); let kd = from(S.kp).sub(this.hook).normalize(); { const k = kd.clone().applyQuaternion(cq.clone().invert()), hor = Math.hypot(k.x, k.z), az = clamp(Math.atan2(k.x, k.z), -.7, .7); k.set(Math.sin(az) * hor + .10, clamp(k.y, .2, .90), Math.max(Math.cos(az) * hor, .42)).normalize(); if (!this.kdS) this.kdS = k.clone(); this.kdS.lerp(k, 1 - Math.exp(-dt * 10)).normalize(); kd = this.kdS.clone().applyQuaternion(cq); }
    const th = S.steer * .4, bs = perp(l(-1, 0, 0), kd).normalize(); if (!this.barS) this.barS = bs.clone(); this.barS.lerp(bs, 1 - Math.exp(-dt * 14)); this.barS.copy(perp(this.barS, kd)).normalize(); const bX = this.barS.clone().multiplyScalar(Math.cos(th)).addScaledVector(kd, -Math.sin(th)); this.barX.copy(bX); this.barC.copy(this.hook).addScaledVector(kd, .37);
    const bY = perp(kd, bX).normalize(); this.bar.position.copy(this.barC); this.bar.quaternion.copy(basis(bX.clone().negate(), bY, v().crossVectors(bX.clone().negate(), bY))); this.bar.updateMatrixWorld();
    const w = this.barW = ease(this.barW ?? 1, free ? 0 : 1, free ? 14 : 7, dt); if (w < .02) return; const own = this.w.hand_l.p.clone().add(P), on = this.barC.clone().addScaledVector(bX, -.02), dd = v().crossVectors(bX, kd).normalize(); if (dd.dot(l(0, 1, 0)) > 0) dd.negate(); const hd = dd.clone().multiplyScalar(-.45).addScaledVector(kd, .55).addScaledVector(l(-.2, .2, .3), .8).normalize(), pal = perp(l(0, -.2, 1).addScaledVector(dd, .5), hd).normalize(), wrist = on.clone().addScaledVector(hd, -.10).addScaledVector(pal, -.03);
    const fd = this.ik('upperarm_l', 'lowerarm_l', this.len.upper, this.len.fore, own.lerp(wrist, w).sub(P), l(.8, -.7, -.35)); if (w > .5) this.hand('l', hd, pal, .8, .4, { at: on.clone().sub(P).sub(this.w.lowerarm_l.p).addScaledVector(fd, -this.len.fore), ax: bX, w: sm(.5, 1, w) }); else this.fingers('l', this.w.hand_l.q.clone().multiply(this.rest.hand_l.q.clone().invert()), .4);
  }
  // S = render state taken from the simulation (or a replay)
  // knees as suspension: the hips ride a smooth line while the board follows the chop
  soak(S, ride, dt) {
    if (!ride || this.hy == null || Math.abs(this.hy - S.sy) > .8) { this.hy = S.sy; this.hv = ride ? this.hv || 0 : 0; return this.sk = ease(this.sk || 0, 0, 9, dt); }
    this.hv += ((S.sy - this.hy) * 60 - this.hv * 12) * dt; this.hy += this.hv * dt; return this.sk = ease(this.sk || 0, clamp((S.sy - this.hy) * .8, -.07, .20), 22, dt);
  }
  update(S, dt) {
    // soaked in the water, sprayed while riding, and on the beach the sun dries you in about a minute and a half
    if (this.wet) { const w = this.wet, to = S.mode === 'swim' || S.mode === 'crash' && !S.dry ? 1 : S.mode === 'ride' ? .62 + .25 * Math.min(1, S.speed / 12) : S.mode === 'air' ? .55 : .06; w.value += (to - w.value) * (1 - Math.exp(-dt * (to > w.value ? (to === 1 ? 5 : .5) : S.mode === 'air' ? .05 : .026))); }
    const way = S.mode === 'walk' || S.mode === 'leap' || S.gear || S.mode === 'climb' ? 'foot' : S.mode === 'swim' || S.mode === 'crash' ? 'water' : 'kite', first = !this.last; if (this.way !== way && !first) this.handover(way === 'water' ? .22 : .34); this.way = way; if (this.soft) { this.soft.t += dt; if (this.soft.t > this.soft.T) this.soft = null; }
    if (way === 'foot' && motionReady()) this.onFoot(S, dt); else this.onBoard(S, dt); this.soften(); this.remember(); if (this.faceU) this.live(S, dt); if (this.breeze) this.breeze.update(S, dt, this.wind, this.w.head.p.clone().add(this.pel), this.pel, v(0, 1, 0).applyQuaternion(this.w.head.q.clone().multiply(M4Q.copy(this.rest.head.q).invert())));
  }
  onBoard(S, dt) {
    dt = Math.min(dt, .05); const inAir = S.mode === 'air', crash = S.mode === 'crash', swim = S.mode === 'swim', leap = S.mode === 'leap', walk = S.mode === 'walk' || leap, ride = S.mode === 'ride', n = from(S.kn), t = S.t;
    if (S.mode !== this.lastMode) {
      if (this.lastMode === 'air') { const k = Math.round(this.lastYaw / Math.PI); if (k & 1) { this.flip = Math.PI; this.hold = .7; } }   // landed switch: ride it out, then slide the board back round
      if (crash) { this.tum = clamp(S.roll || 0, -9, 9) % TAU; this.tumV = 5 * Math.sign(this.tum || 1); } this.lastMode = S.mode;
    } if (inAir) this.lastYaw = S.yaw;
    if (ride && this.hold > 0) this.hold -= dt; else this.flip = ease(this.flip, 0, 7, dt);
    // which way the chest points: across the board, on the side nearest the kite
    const h = S.heading, a = h + Math.PI / 2, near = walk ? h : Math.cos(a) + .25 * Math.cos(a - this.psi) > 0 ? a : a + Math.PI; let e = (near - this.psi) % TAU; if (e > Math.PI) e -= TAU; if (e < -Math.PI) e += TAU; this.psiV = ease(this.psiV || 0, clamp(e * (inAir || Math.abs(e) > 1 ? 7 : 16), -7, 7), 14, dt); this.psi += clamp(this.psiV * dt, -Math.abs(e), Math.abs(e)); this.foot = ease(this.foot, walk ? 1 : 0, 6, dt);
    this.air = ease(this.air, inAir ? sm(0, .55, S.clear + .15) : 0, inAir ? 14 : 22, dt); const air = this.air;
    const T = v(Math.cos(h), 0, Math.sin(h)), up = from(S.up).normalize(), dirUp = v(0, 1, 0);
    const lv = from(S.vel); if (!this.lv) this.lv = lv.clone(); const acc = lv.clone().sub(this.lv).multiplyScalar(1 / Math.max(dt, .004)); this.lv.copy(lv); this.sway.lerp(acc.clampLength(0, 40), 1 - Math.exp(-dt * 7));
    let U = up.clone(); if (ride) U.addScaledVector(T, clamp(-.012 * this.sway.dot(T), -.16, .16)).normalize(); else if (inAir) U.addScaledVector(perp(this.sway, U), -.010).normalize();   // legs trail behind when the kite yanks
    // laid out over the water: lean on until a hand can reach it
    this.lay = ease(this.lay || 0, ride ? (S.drag || 0) * sm(3, 6, S.speed) : 0, ride ? 5 : 12, dt); if (this.lay > .01) { const o = v(-Math.cos(this.psi), 0, -Math.sin(this.psi)), th = Math.acos(clamp(U.dot(o), -1, 1)); U = rotV(U, v().crossVectors(U, o).normalize(), clamp(th - .50, 0, .62) * this.lay); }
    let F = perp(v(Math.cos(this.psi), 0, Math.sin(this.psi)), U).normalize();
    // the harness pulls you round to face the kite: the chest first, in the air the hips and board as well
    { const kf = perp(from(S.kp).sub(from(S.pos)).normalize(), U), hor = kf.length(), L0 = v().crossVectors(U, F), az = Math.atan2(kf.dot(L0), kf.dot(F)), w = sm(.12, .5, hor) * (1 - .9 * this.grabW), spin = inAir ? sm(3.5, 1, Math.abs(S.yawV)) * sm(1.2, .2, Math.abs(Math.sin(S.yaw / 2)) * 2) : 1;
      const rest = Math.abs(az) > .8 ? az - Math.sign(az) * .8 : 0; this.face = ease(this.face, inAir ? rest * w * spin * sm(.25, 1, S.tta) : 0, inAir ? 5 : 8, dt); if (Math.abs(this.face) > .001) F = rotV(F, U, this.face);
      let a2 = az - this.face; if (a2 > Math.PI) a2 -= TAU; if (a2 < -Math.PI) a2 += TAU; this.kt = ease(this.kt, walk || swim || crash ? 0 : clamp(a2, -.85, .85) * w * spin * (Math.abs(a2) > 2.4 ? .3 : 1), 7, dt); }
    // unhooked in the air: arms out, body stretched flat behind the bar, board up behind you
    this.ral = ease(this.ral || 0, inAir && S.unhooked && !S.pass && S.modeT > .06 && S.tta > .28 ? 1 : 0, 8, dt); this.uh = ease(this.uh || 0, S.unhooked ? 1 : 0, 6, dt); if (this.ral > .01) { const k = from(S.kp).sub(from(S.pos)).setY(0).normalize(), R = this.ral; U.lerp(k.multiplyScalar(.93).add(v(0, .30, 0)).normalize(), .92 * R).normalize(); F = perp(F.lerp(v(0, -1, 0), .95 * R), U).normalize(); }
    // rotations: spin about the body's length, roll head-over-board
    const yaw = (inAir ? S.yaw : 0) + this.flip; if (yaw) F = rotV(F, U, -yaw);
    let roll = inAir ? S.roll : 0; if (crash) { this.tumV *= Math.exp(-dt * 2.2); this.tum += this.tumV * dt; const g = Math.round(this.tum / TAU) * TAU; this.tum = ease(this.tum, g, 2.6, dt); roll = this.tum; }
    const rollAx = v().crossVectors(U, F).normalize(); if (roll) { U = rotV(U, rollAx, roll); F = rotV(F, rollAx, roll); }
    if (walk) { U.set(0, 1, 0).addScaledVector(T, clamp(.03 + .035 * (S.walkV || 0), -.05, .2)).normalize(); F = perp(v(Math.cos(this.psi), 0, Math.sin(this.psi)), U).normalize(); }
    if (leap) { if (S.yaw) F = rotV(F, U, -S.yaw); if (S.roll) { const ax = v().crossVectors(U, F).normalize(); U = rotV(U, ax, S.roll); F = rotV(F, ax, S.roll); } }
    this.float = ease(this.float || 0, swim ? 1 : 0, swim ? 3.5 : 8, dt); if (this.float > .01) { U.lerp(v(-.5, .85, 0), .8 * this.float).normalize(); F = perp(F, U).normalize(); }
    // the board is gone: stretched out in the water behind the kite, face down, rolled onto the arm that is the fin
    this.dg = ease(this.dg || 0, swim && S.board ? 1 : 0, swim ? 3.2 : 9, dt); this.lost = ease(this.lost || 0, S.board ? 1 : 0, S.board ? 5 : 7, dt); const dg = this.dg * this.dg * (3 - 2 * this.dg); if (dg > .01) { const go = lv.clone().setY(0).multiplyScalar(.25).add(T).normalize(); U.lerp(go.multiplyScalar(.88).add(v(0, .46 + .05 * Math.sin(t * 2.6), 0)).normalize(), dg).normalize(); F = perp(F.lerp(v(.25 + .35 * (S.fin || 0), -1, 0), dg), U).normalize(); }
    let X = v().crossVectors(U, F);                                                       // rider's left
    const nose = T.dot(X) > 0 ? 1 : -1; if (Math.abs(T.dot(X)) > .25 || !this.nose || inAir) this.nose = inAir && this.nose && (S.grab || Math.abs(S.yawV) > .5 || Math.abs(S.roll) > .3) ? this.nose : nose; const K = (this.moves ||= new Moves()).update(S, dt, this.mirror = this.mirror == null || !this.last ? this.nose : ease(this.mirror, this.nose, 8, dt)), DEG = Math.PI / 180;   // the animated move for this moment
    // how much the knees bend
    const spinning = inAir ? clamp((Math.abs(S.rollV) + Math.abs(S.yawV) * .6) / 5, 0, 1) : 0, tta = S.tta, grab = S.grab ? 1 : 0;
    this.steps ||= { l: { x: 0, y: 0, p: 0 }, r: { x: 0, y: 0, p: 0 } }; let c = .26 + .40 * S.load + .75 * S.absorb + .10 * S.edge;
    if (inAir) c = Math.max(.50 + .10 * Math.sin(t * 1.7) + .48 * spinning * sm(.3, .9, tta), .92 * this.grabW) * (1 - .62 * sm(.8, .2, tta) * (1 - spinning)) + (S.legs ? -.25 : 0); if (inAir && S.modeT < .35) c = Math.min(c, .02);
    const st = ride ? clamp(S.stumble || 0, 0, 1) : 0, stw = this.stw = ease(this.stw || 0, sm(0, .5, st), 11, dt); c += stw * .55; if (S.boardOff > .05) c = .12; if (crash) c = .55 + .25 * Math.sin(t * 9); if (swim) c = .75 - .55 * dg; c += (.12 - c) * this.ral; c = clamp(c, 0, 1); this.cr = ease(this.cr, c, inAir ? 7 : 12, dt);
    const chop = ride ? .018 * Math.sin(t * 13.1) * sm(3, 10, S.speed) + .012 * Math.sin(t * 21.7) : 0; const D = clamp(K.d - .30 * this.need * this.grabW + chop - this.soak(S, ride, dt), .36, .85);    // pelvis to deck
    this.grabW = ease(this.grabW, grab, grab ? 7 : 9, dt); this.foot1 = ease(this.foot1, S.oneFoot ? 1 : 0, 7, dt); this.off = ease(this.off, S.boardOff, 12, dt);

    // ---- board. On the water it follows the surface and the edge angle; in the air it hangs under the feet.
    const sn = from(S.sn), lift = .010 + .018 * sm(3, 9, S.speed); const along = v(Math.sin(this.psi), 0, -Math.cos(this.psi));   // the board points where the feet do, also halfway through a turn
    const tiltUp = up.clone().addScaledVector(T, -up.dot(T) * .85).normalize(), rideN = sn.clone().lerp(tiltUp, .46 + .36 * S.edge).normalize(), pitch = .045 + .05 * sm(9, 3, S.speed), sink = .13 * Math.sqrt(Math.max(0, 1 - rideN.y * rideN.y)); let alongR = perp(along, rideN).normalize(); const Tn = this.bs = clamp(along.dot(T), -1, 1); { const side = v().crossVectors(rideN, alongR).normalize(); alongR = rotV(alongR, side, -pitch * Tn); rideN.applyAxisAngle(side, -pitch * Tn); }
    if (this.flip) { alongR = rotV(alongR, rideN, -this.flip); }
    const airN = U.clone(), airX = X.clone(); for (const [ax, a] of [[X, -K.bp], [F, K.br], [U, K.by]]) { airX.applyAxisAngle(ax, a * DEG); airN.applyAxisAngle(ax, a * DEG); }
    if (S.slide) { airN.applyAxisAngle(airX, .3 * S.slide); }
    const qR = basis(alongR, rideN, v().crossVectors(alongR, rideN)), qA = basis(airX, airN, v().crossVectors(airX, airN)); const bq = qR.clone().slerp(qA, air);
    const pos = from(S.pos), bRide = v(pos.x, S.sy + lift - sink, pos.z), P = v(), bp = v();
    const heel = v(0, 0, 1).applyQuaternion(bq);                                          // toe side of the board
    this.sunk = ease(this.sunk || 0, swim || (crash && S.modeT > .35 && S.clear < .5) ? 1 : 0, swim || crash ? 3 : 7, dt);
    if (crash || swim) { P.copy(pos); P.y += (Math.min(P.y, S.sy - .22 + .15 * dg + .04 * Math.sin(t * 2.1)) - P.y) * this.sunk; bp.copy(P).addScaledVector(U, -D); bq.copy(qA); }
    else if (walk) { this.stride(S, dt); P.copy(pos); P.y = leap ? pos.y - .045 : Math.min(pos.y, S.gy + .96) - .045 + this.bob; bp.copy(P).addScaledVector(U, -D); }
    else { const pr = bRide.clone().addScaledVector(U, D), pa = pos.clone(), ba = pos.clone().addScaledVector(U, -D).addScaledVector(F, -K.hz).addScaledVector(X, -K.hx); P.lerpVectors(pr, pa, air); bp.lerpVectors(bRide, ba, air); }
    // hips push towards the kite when loaded, sit back when crouched
    if (ride) P.addScaledVector(F, K.hz).addScaledVector(X, K.hx); else if (!inAir) P.addScaledVector(F, -.08);
    const under = S.sy + .02 - (bp.y - .02); if (ride && under > .12) bp.y += under - .12;

    // ---- pelvis and spine: twist towards travel, fold for grabs
    this.tws = ease(this.tws, walk ? 0 : T.dot(X) > 0 ? 1 : -1, 6, dt); const tw = this.tws * (1 - air) * .42 * (1 - .6 * clamp(this.fold * 1.6, 0, 1)) * (1 - .8 * clamp(Math.abs(this.kt) * 1.4, 0, 1)) + this.kt, lean = (.10 + .42 * this.cr + .18 * S.load) * (1 - .25 * air) + .58 * this.grabW - (ride ? .16 * S.edge : 0) - (this.off > .3 ? -.15 : 0) + .42 * spinning * air * (1 - this.grabW) - .30 * air * sm(.55, .1, S.modeT) + stw * .5 + this.fold + .9 * this.need * this.grabW + (leap ? .75 * S.tuck - .15 * S.dive - .1 * S.star : 0);
    const q0 = basis(X, U, F), turnY = a => new Q4().setFromAxisAngle(v(0, 1, 0), a), turnX = a => new Q4().setFromAxisAngle(v(1, 0, 0), a), turnZ = a => new Q4().setFromAxisAngle(v(0, 0, 1), a);
    const extra = .10 * S.steer * (1 - air * .5), bend = K.sf * DEG + this.fold + .8 * this.need * this.grabW - .30 * dg, bow = -K.ss * DEG + extra, twist = K.st * DEG * (1 - .7 * clamp(Math.abs(this.kt) * 1.4, 0, 1)) + this.kt;
    this.pel.copy(P); this.root.position.copy(P); this.group.position.set(0, 0, 0);
    const pw = this.w.pelvis; pw.p.set(0, 0, 0); const hips = q0.clone().multiply(turnY(K.py * DEG + this.kt * .22)).multiply(turnX(K.pp * DEG + .18 * this.fold)).multiply(turnZ(K.pr * DEG)), parts = [['pelvis', 0, 0, 0], ['spine_01', .34, .28, .34], ['spine_02', .68, .62, .68], ['spine_03', 1, 1, 1]];
    let chestQ; for (const [nme, l, y, r] of parts) { const d = hips.clone().multiply(turnY(twist * y)).multiply(turnX(bend * l)).multiply(turnZ(bow * r)); if (nme === 'pelvis') { pw.q.copy(d).multiply(this.rest.pelvis.q); this.b.pelvis.position.set(0, 0, 0); this.b.pelvis.quaternion.copy(pw.q); } else this.turn(nme, d); chestQ = d; }
    // rig bones are relative to the root object, so make sure nothing above the pelvis adds a transform
    // ---- head looks where the rider is going, up to the kite, or down to the landing
    let look = T.clone().multiplyScalar(ride ? 1 : .55).add(n.clone().multiplyScalar(ride ? .30 + .7 * sm(.3, .8, S.load) : .8 + 1.2 * sm(1.1, .3, S.modeT))); if (inAir && S.vel.y < -1 && tta < 1.6) look = lv.clone().normalize().add(v(0, -.35, 0)); if (crash || swim) look = n.clone().lerp(T.clone().add(v(0, .25, 0)), .8 * dg); if (walk) look = leap ? F.clone().addScaledVector(U, -.12) : T.clone().add(v(0, -.05, 0)); look.normalize(); if (inAir && Math.abs(S.rollV) > 1.2 && tta > .6) look = rotV(look, rollAx, clamp(S.rollV * .16, -.8, .8)); else if (inAir && Math.abs(S.yawV) > 1.2) look = rotV(look, U, -clamp(S.yawV * .14, -.7, .7));   // the head leads a rotation
    { const own = v(0, 0, 1).applyQuaternion(q0.clone().multiply(turnY(K.ht * DEG)).multiply(turnX(K.hn * DEG))); look.lerp(own, inAir ? .72 * (1 - .75 * sm(.7, .25, tta)) : ride ? .55 : 0).normalize(); }   // the animated look, until there is a landing to look at
    const cf = v(0, 0, 1).applyQuaternion(chestQ), cu = v(0, 1, 0).applyQuaternion(chestQ), an = cf.angleTo(look); { const most = 1.15 + .45 * dg; if (an > most) look.copy(cf).lerp(look, most / an).normalize(); }
    const lq = (() => { const z = look, x = v().crossVectors(cu, z).normalize(); return basis(x, v().crossVectors(z, x), z); })(); if (!this.lookQ) this.lookQ = lq.clone(); this.lookQ.slerp(lq, 1 - Math.exp(-dt * 8));
    this.turn('neck_01', chestQ.clone().slerp(this.lookQ, .45)); this.turn('head', chestQ.clone().slerp(this.lookQ, .95));

    // ---- bar: on the line from the hook to the kite, slid in or out, tilted by steering
    const wp = (nme, off) => off.clone().applyQuaternion(this.w[nme].q.clone().multiply(this.rest[nme].q.clone().invert())).add(this.w[nme].p).add(P);
    this.hook.copy(wp('pelvis', v(0, .10, .17))); const kd = from(S.kp).sub(this.hook).normalize();
    // the bar is always in front of the chest: when the kite is behind or straight above, the lines bend round the body, not through it
    { const l = kd.clone().applyQuaternion(chestQ.clone().invert()), hor = Math.hypot(l.x, l.z), az = clamp(Math.atan2(l.x, l.z), -.7, .7); l.set(Math.sin(az) * hor, clamp(l.y, -.25, .93), Math.max(Math.cos(az) * hor, .36 - .5 * dg)).normalize(); if (!this.kdS) this.kdS = l.clone(); this.kdS.lerp(l, 1 - Math.exp(-dt * 14)).normalize(); kd.copy(this.kdS).applyQuaternion(chestQ); }
    let bx = perp(v(-1, 0, 0).applyQuaternion(chestQ), kd); if (bx.lengthSq() < .02) bx = perp(this.barX, kd); bx.normalize();
    if (!this.barS) this.barS = bx.clone(); this.barS.lerp(bx, 1 - Math.exp(-dt * 16)); if (this.barS.lengthSq() < .05) this.barS.copy(bx); this.barS.copy(perp(this.barS, kd)).normalize();
    const th = S.steer * .62, slack = S.down ? .15 : 0; const bX = this.barS.clone().multiplyScalar(Math.cos(th)).addScaledVector(kd, -Math.sin(th)); this.barX.copy(bX);
    this.barC.copy(this.hook).addScaledVector(kd, (.30 + .27 * (1 - (walk ? .75 : S.sheet))) * (1 - .30 * K.pull) - slack); if (this.uh > .01) { this.barC.lerp(wp('spine_03', v(0, .10, .04)).addScaledVector(kd, .46 + .06 * this.ral), this.uh); this.hook.lerp(this.barC, this.uh); } this.reach(kd, chestQ, P, dt); const ps = S.pass || 0, pz = ps ? sm(0, .12, ps) * sm(1, .90, ps) : 0; if (pz) { const k = from(S.kp).sub(P), hz = k.setY(0).normalize(), front = Math.max(0, hz.dot(F)), at = P.clone().addScaledVector(hz, .33 + .12 * front).add(v(0, .10 + .06 * front, 0)); this.barC.lerp(at, pz); this.hook.lerp(this.barC, pz); const ax = v().crossVectors(hz, v(0, 1, 0)); if (ax.dot(bX) < 0) ax.negate(); bX.lerp(ax, pz).normalize(); this.barX.copy(bX); kd.lerp(from(S.kp).sub(this.barC).normalize(), pz).normalize(); } const bY = perp(kd, bX).normalize();
    this.bar.position.copy(this.barC); this.bar.quaternion.copy(basis(bX.clone().negate(), bY, v().crossVectors(bX.clone().negate(), bY))); this.bar.updateMatrixWorld();

    // ---- hands
    const busy = Math.max(this.foot1, this.off, this.grabW, stw, K.aw, this.lay) > .03; if (!busy || this.fl === undefined) this.fl = T.dot(X) > 0; const frontIsLeft = this.fl, rear = frontIsLeft ? 'r' : 'l', frontH = frontIsLeft ? 'l' : 'r';
    let gh = null; if (S.grab) { gh = { Indy: [rear, .03, .19], 'Tail grab': [rear, .55, .10], Stalefish: [rear, .10, -.19], Melon: [frontH, .05, -.19], Mute: [frontH, .12, .19], 'Nose grab': [frontH, .55, .10] }[S.grab]; this.gh = gh; const sx = gh[0] === 'l' ? 1 : -1; this.grabV.set(-sx * (.55 + gh[1]), 0, 0); } else if (this.grabW < .03) this.gh = null; gh = this.gh;
    const chinv = chestQ.clone(); const local = (x, y, z) => v(x, y, z).applyQuaternion(chinv);
    this.board.position.copy(bp); this.board.quaternion.copy(bq);
    if (this.off > .01) { const s = rear === 'l' ? 1 : -1, tq = basis(local(.25 * s, .35, .9).normalize(), ...(() => { const x = local(.25 * s, .35, .9).normalize(), y = perp(local(s * -.9, .1, .2), x).normalize(); return [y, v().crossVectors(x, y)]; })()), tp = P.clone().add(local(.52 * s, .16, .30)); const o = this.off * this.off * (3 - 2 * this.off); this.board.position.lerp(tp, o); this.board.quaternion.slerp(tq, o); }
    if (this.foot > .01) {                                                                 // out of the water the board goes under the arm on the side away from the kite
      const c = this.carry = 'r', sd = c === 'l' ? 1 : -1, o = sm(.05, .95, this.foot), bx = F.clone().add(v(0, .10, 0)).normalize(), by = perp(X.clone().multiplyScalar(sd).add(v(0, .10, 0)), bx).normalize(); this.board.position.lerp(P.clone().addScaledVector(X, sd * .285).add(v(0, .10, 0)).addScaledVector(F, .06), o); this.board.quaternion.slerp(basis(bx, by, v().crossVectors(bx, by)), o);
      { const down = v(0, 0, 1).applyQuaternion(this.board.quaternion); if (down.y > 0) { by.negate(); this.board.quaternion.slerp(basis(bx, by, v().crossVectors(bx, by)), o); } }
    }
    if (this.lost > .005) {                                                                 // floating free, turning slowly, deck up
      const b = S.board; if (b) { const q = new Q4().setFromEuler(new THREE.Euler(.10 * Math.sin(t * 1.9), b.a || 0, .08 * Math.sin(t * 2.3 + 1))); (this.lp ||= v()).set(b.x, b.y + .035 + .02 * Math.sin(t * 2.1), b.z); (this.lq ||= new Q4()).copy(q); } const o = this.lost * this.lost * (3 - 2 * this.lost); if (this.lp && this.lp.distanceTo(P) < 400) { this.board.position.lerp(this.lp, o); this.board.position.y += .9 * Math.sin(Math.PI * o) * (S.board ? 1 : .2); this.board.quaternion.slerp(this.lq, o); }
    }
    this.board.updateMatrixWorld();
    for (const s of ['l', 'r']) {
      const sg = s === 'l' ? 1 : -1, sh = 'clavicle_' + s, on = this.barC.clone().addScaledVector(bX, -sg * (1 - pz) * (this.gh && this.grabW > .3 ? .045 : .105)), palm = kd.clone().multiplyScalar(.75).addScaledVector(bY, -.0).normalize(), ddir = v().crossVectors(bX, kd).multiplyScalar(-1).normalize(); if (ddir.dot(cu) < 0) ddir.negate();
      let hd = ddir.clone().multiplyScalar(.62).addScaledVector(kd, .78).normalize(), pal = perp(kd.clone().multiplyScalar(.62).addScaledVector(ddir, -.78), hd).normalize(), wrist = on.clone().addScaledVector(hd, -.100).addScaledVector(pal, -.030), curl = 1, thumb = .9, free = 0;
      const blend = (w, wr, d2, p2, cu2, th2) => { if (w <= .001) return; free = Math.max(free, w); wrist.lerp(wr, w); hd.lerp(d2, w).normalize(); pal.lerp(p2, w).normalize(); curl += (cu2 - curl) * w; thumb += ((th2 ?? .25) - thumb) * w; };
      if (this.gh && this.gh[0] === s) { const g = this.gh, along2 = (g[1] > .4 ? (g[0] === rear) === (this.b0 = true) : false); const lx = g[1] > .4 ? g[1] * (s === 'l' ? 1 : -1) * 1 : (s === 'l' ? g[1] : -g[1]); const e0 = v(lx, .01, g[2]).applyQuaternion(this.board.quaternion).add(this.board.position), out = g[1] > .4 ? v(Math.sign(lx), 0, 0) : v(0, 0, Math.sign(g[2])); out.applyQuaternion(this.board.quaternion); const bn = v(0, 1, 0).applyQuaternion(this.board.quaternion); blend(sm(.22, .97, this.grabW), e0.clone().addScaledVector(out, .045).addScaledVector(bn, .075), bn.clone().multiplyScalar(-1).addScaledVector(out, .1), out.clone().negate(), .75); }
      if (pz) { const first = S.passDir > 0 ? 'l' : 'r', w = s === first ? sm(.55, .66, ps) * sm(.97, .84, ps) : sm(.03, .15, ps) * sm(.54, .43, ps); blend(w, P.clone().add(local(.50 * sg, .40, .16)), local(.75 * sg, .55, .25), local(0, -.5, .8), .3); }   // one hand carries the bar behind the back, the other takes it over
      if (this.off > .01 && s === rear) { const bqz = this.board.quaternion, gp = v(0, .055, 0).applyQuaternion(bqz).add(this.board.position), bn = v(0, 1, 0).applyQuaternion(bqz), bz = v(0, 0, 1).applyQuaternion(bqz); if (bz.dot(cu) > 0) bz.negate(); blend(sm(0, .5, this.off), gp.clone().addScaledVector(bz, -.085).addScaledVector(bn, .03), bz.clone(), bn.clone().negate(), .95); }
      if (this.foot1 > .01 && s === rear) blend(this.foot1 * .9, P.clone().add(local(.62 * sg, .55, -.05)), local(.8 * sg, .5, 0), local(0, -.4, 1), .15);
      this.shk = this.fst = 0; const fw = clamp(s === rear ? K.aw : K.bw, 0, 1) * (s === rear ? 1 - this.lay : 1);
      if (fw > .01) {                                                                        // a free hand: loose, a fist or a shaka
        const sk = clamp(K.sh, 0, 1), fi = clamp(K.fi, 0, 1), wave = Math.sin(t * 11) * .42 * sk, a = v(K.ax, K.ay + .06, K.az).normalize(); this.shk = sk * fw; this.fst = fi * fw;
        const hdir = local(sg * (a.x * (1 - sk) + sk * (.12 + wave)), a.y * (1 - sk) + sk + fi * .25, a.z * (1 - sk) + sk * .12), low = K.ay < -.2 && !sk ? 1 : 0; blend(fw, this.shoulder(chestQ).add(P).add(local(K.ax * sg, K.ay, K.az)), hdir, sk > .3 ? local(-sg * .45, 0, 1) : low ? local(-sg * .9, 0, .3) : local(-sg * .2, -.6 + fi * .4, .7), .18 + fi * .95, .25 + fi * 1.1);
      }
      if (this.lay > .01 && s === rear) {                                                     // trailing in the water
        const sh0 = this.shoulder(chestQ).add(P).add(local(sg * .2, 0, 0)), o = v(-Math.cos(this.psi), 0, -Math.sin(this.psi)), at = sh0.clone().addScaledVector(o, .17).addScaledVector(T, -.30), n0 = S.sn; at.y = S.sy - ((at.x - S.pos.x) * n0.x + (at.z - S.pos.z) * n0.z) / Math.max(.5, n0.y) + .055 + .02 * Math.sin(t * 7); blend(sm(.15, .8, this.lay), at, T.clone().multiplyScalar(-.75).addScaledVector(o, .25).add(v(0, -.55, 0)), T.clone().multiplyScalar(-.35).add(v(0, -.8, 0)).addScaledVector(o, .1), .12); this.dip = { at, w: this.lay };
      }
      if (dg > .01 && sg * X.x < 0) blend(sm(.1, .9, dg * (.25 + .75 * (S.fin || 0))), this.shoulder(chestQ).add(P).add(v(-.34, -.34, 0)).addScaledVector(T, .10), v(-.45, -.85, 0).normalize(), T.clone().negate(), .1);   // one arm down and out, like a fin
      if (crash) blend(sm(0, .15, S.modeT) * sm(1.6, .9, S.modeT), P.clone().add(local(.55 * sg, .35 + .25 * Math.sin(t * 7 + sg), .15 * Math.cos(t * 6 + sg))), local(.7 * sg, .6, .1), local(0, -.5, .8), .2);
      if (walk && s === this.carry) { const bqz = this.board.quaternion, rail = v(0, .0, .175).applyQuaternion(bqz).add(this.board.position); blend(sm(.2, .9, this.foot), rail.addScaledVector(X, sg * .035).add(v(0, .055, 0)), v(0, -1, 0).addScaledVector(X, -sg * .15).normalize(), X.clone().multiplyScalar(-sg), .9); }
      if (leap && s !== this.carry) { const k = Math.max(S.tuck, S.star, S.dive), tg = v(sg * .28, -.30, .34).multiplyScalar(S.tuck).add(v(sg * .62, .30, .06).multiplyScalar(S.star)).add(v(sg * .08, .74, .16).multiplyScalar(S.dive)).multiplyScalar(1 / Math.max(.001, S.tuck + S.star + S.dive)); blend(sm(.1, .8, k), this.shoulder(chestQ).add(P).add(local(tg.x, tg.y, tg.z)), local(sg * (.2 + S.star), S.star * .5 + S.dive - .6 * S.tuck, .35), local(-sg * .6, 0, .5 - S.dive), .25); }   // let go of the bar
      // the wrist gives a little when the forearm comes in from the side; then the hand is set so the bar lies across the palm
      const place = () => { const r = wrist.clone().sub(P), q = r.clone().applyQuaternion(chestQ.clone().invert()); this.turn(sh, chestQ.clone().multiply(turnZ(sg * clamp((q.y - .35) * .55, -.12, .42))).multiply(turnY(-sg * clamp((q.z - .2) * .8, -.1, .5)))); return this.ik('upperarm_' + s, 'lowerarm_' + s, this.len.upper, this.len.fore, r, local(sg * .75, -.8, -.35)); };
      let fd = place(); for (let k = 0; k < 2; k++) { const b = hd.dot(fd); if (b > .45) break; hd.addScaledVector(fd, .55 - b).normalize(); if (!free) { pal = perp(pal, hd).normalize(); wrist = on.clone().addScaledVector(hd, -.100).addScaledVector(pal, -.030); } fd = place(); }
      if (free > .02) {                                                                      // a wrist only turns so far: keep the palm within reach of the forearm
        const dq = this.w['lowerarm_' + s].q.clone().multiply(this.rest['lowerarm_' + s].q.clone().invert()), n0 = perp(this.f0['hand_' + s].palm.clone().applyQuaternion(dq), hd).normalize(), p0 = perp(pal, hd).normalize(), an = Math.atan2(v().crossVectors(n0, p0).dot(hd), n0.dot(p0)); pal = rotV(p0, hd, (clamp(an, -1.15, 1.15) - an) * sm(.02, .4, free));
      }
      this.hand(s, hd, pal, curl, thumb, free < .5 ? { at: on.clone().sub(P).sub(this.w['lowerarm_' + s].p).addScaledVector(fd, -this.len.fore), ax: bX, w: 1 - sm(0, .5, free) } : null);
    }
    if (this.gh && this.grabW > .5) { const m = this.miss['upperarm_' + this.gh[0]]; this.need = clamp(this.need + (m > .004 ? m * 14 + .3 : m < .001 ? -.05 : 0) * dt, 0, .5); } else this.need = ease(this.need, 0, 5, dt);   // fold and tuck until the hand really is on the rail
    // ---- feet in the straps, toes turned slightly out
    const oneKick = this.foot1, freeSwing = Math.max(this.off, this.lost);
    for (const s of ['l', 'r']) {
      const sg = s === 'l' ? 1 : -1, tq = bq, fwd = v(sg * .26, 0, .965).applyQuaternion(tq), bn = v(0, 1, 0).applyQuaternion(tq);
      let ank = v(sg * .265, .118, -.060).applyQuaternion(tq).add(bp).sub(P), fd = fwd.clone(), fu = bn.clone();
      const free = Math.max(freeSwing, s === rear ? oneKick : 0); if (free > .01) { const w = Math.sin(t * 2.2 + sg), tgt = v(sg * (.17 + .04 * w), -.70, .10 + .13 * w * sg).lerp(v(sg * .62, -.52, .34), s === rear ? clamp(oneKick * 1.5 - freeSwing, 0, 1) : 0); tgt.applyQuaternion(q0); ank.lerp(tgt, free); fd.lerp(v(sg * .2, -.75, .6).applyQuaternion(q0), free).normalize(); fu.lerp(v(0, .6, .75).applyQuaternion(q0), free).normalize(); }
      if (this.foot > .01) { const g = this.steps[s], k = this.foot; ank.lerp(pos.clone().addScaledVector(T, g.x).addScaledVector(X, sg * .10).setY(S.gy - (T.x * S.gn.x + T.z * S.gn.z) * g.x / S.gn.y + .070 + g.y).sub(P), k); fd.lerp(T.clone().add(v(0, -g.p, 0)).addScaledVector(X, sg * .12), k).normalize(); fu.lerp(v(0, 1, 0), k).normalize(); }
      if (leap) {                                                                          // legs split for the jump, tucked for a flip, wide for a star, long for a dive and for landing
        const w = (a, b, k) => a.lerp(b, k), st = sm(.0, .12, S.modeT), rd = sm(.34, .10, S.leapLeft) * (1 - S.dive), run = s === 'l' ? 1 : -1, tg = v(sg * .12, -.70 + .08 * run, .16 * run); w(tg, v(sg * .11, -.36, .30), S.tuck); w(tg, v(sg * .50, -.66, .02), S.star); w(tg, v(sg * .06, -.86, -.10), S.dive); w(tg, v(sg * .13, -.84, .10), rd); const point = Math.max(S.dive, S.star * .6, .35 * (1 - rd));
        ank.lerp(tg.applyQuaternion(q0), st); fd.lerp(v(sg * .15, -point, 1 - .8 * point).applyQuaternion(q0), st).normalize(); fu.lerp(v(0, 1 - .7 * point, point).applyQuaternion(q0), st).normalize(); }
      const pole = v(sg * K.kn * (1 - .8 * this.foot), .25, 1).applyQuaternion(q0); this.ik('thigh_' + s, 'calf_' + s, this.len.thigh, this.len.calf, ank, pole);
      const fz = perp(fd, fu).normalize(), fq = basis(v().crossVectors(fu, fz), fu, fz); this.turn('foot_' + s, fq); this.turn('ball_' + s, fq);
    }
    this.chest.copy(this.w.spine_03.p).add(P); this.headP.copy(this.w.head.p).add(P); this.U = U; this.F = F; this.X = X;
  }
}
