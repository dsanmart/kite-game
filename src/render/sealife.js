// Life in the water, seen only now and then: flying fish that burst out ahead of you, whales far out that blow, roll,
// show their tail and sometimes breach, and shoals and jellyfish under the surface where the water is clear.
import * as THREE from '../../vendor/three.module.js';
import { stuff, many } from './stuff.js';
import { SKY, skyGLSL, shoreGLSL } from './common.js';
import { pack } from './spray.js';
import { shoreLine, pierAt, depthAt, BAR, SPOT } from '../sim/spot.js';
const V3 = THREE.Vector3, Q4 = THREE.Quaternion, v = (x = 0, y = 0, z = 0) => new V3(x, y, z), C = c => new THREE.Color(c), TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, mix = (a, b, t) => a + (b - a) * t, R = (a = 0, b = 1) => a + Math.random() * (b - a);
// a body made of rings, nose at +X. at(u): { x, y, w, h, b } centre, half sizes and belly factor. col(u, a, th): a = 0 on the back, 1 on the belly
function loft(rings, seg, at, col) {
  const p = [], c = [], ix = []; for (let i = 0; i <= rings; i++) { const u = i / rings, r = at(u); for (let j = 0; j <= seg; j++) { const a = j / seg * TAU, s = Math.sin(a), k = Math.cos(a), q = C(col(u, (1 - k) / 2, a)); p.push(r.x, r.y + r.h * k * (k < 0 ? r.b ?? 1 : 1), r.w * s); c.push(q.r, q.g, q.b); } }
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
// a thin fin from an outline, a little thicker in the middle. to(a, b, t) places it
function fin(pts, thick, col, to, edge = col) {
  const m = pts.reduce((s, q) => [s[0] + q[0] / pts.length, s[1] + q[1] / pts.length], [0, 0]), p = [], c = [], A = C(col), E = C(edge); for (const s of [1, -1]) for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], o = to(m[0], m[1], s * thick), x = to(a[0], a[1], 0), y = to(b[0], b[1], 0); for (const [q, k] of s > 0 ? [[o, A], [x, E], [y, E]] : [[o, A], [y, E], [x, E]]) { p.push(q.x, q.y, q.z); c.push(k.r, k.g, k.b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
}
function join(list) { const P = [], N = [], K = [], put = (a, b) => { for (const x of b) a.push(x); }; for (let g of list) { if (g.index) g = g.toNonIndexed(); put(P, g.attributes.position.array); put(N, g.attributes.normal.array); put(K, g.attributes.color.array); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); return g; }
const LEN = 13.5;
// a humpback: long flat head, deep grooved throat, very long pale flippers, small hooked fin far back, wide notched tail
function whale() {
  const h = u => 1.50 * Math.pow(Math.sin(Math.PI * Math.pow(clamp(u, .002, 1), .60)), .78) * (1 - .12 * u) + .16 * sm(1, .75, u) * sm(.2, .8, u) + .02, dark = C('#23292f'), pale0 = C('#d6d9d4'), fold = th => .5 + .5 * Math.cos(th * 26);   // 26 folds round the body, seen on the throat
  const parts = [loft(72, 156, u => ({ x: LEN * (.5 - u), y: .10 * Math.sin(u * Math.PI) + .22 * sm(.6, 1, u) - .16 * sm(.26, 0, u), h: h(u) * (u < .26 ? mix(.52, 1, sm(0, .26, u)) : 1), w: h(u) * mix(1, .58, sm(.55, .97, u)), b: 1 + .30 * sm(.02, .20, u) * sm(.60, .34, u) }), (u, a, th) => { if (u < .27 && Math.abs(a - .47 - .10 * sm(.17, .27, u)) < .012) return '#0d1013'; const throat = sm(.52, .47, u) * sm(.52, .60, a), g = throat * fold(th), pale = Math.max(throat * .9, sm(.66, .86, a) * sm(.80, .50, u)); const c = dark.clone().lerp(pale0, pale).multiplyScalar(1 - .62 * g); return u < .24 && a < .40 && Math.sin(u * 150) * Math.sin(th * 9) > .80 ? '#59626a' : c; })];
  { const a = parts[0].attributes.position; for (let k = 0; k < a.count; k++) { const th = (k % 157) / 156 * TAU, u = Math.floor(k / 157) / 72, m = sm(.52, .47, u) * sm(.52, .60, (1 - Math.cos(th)) / 2) * sm(0, .05, u) * fold(th) * .055; a.setY(k, a.getY(k) * (1 - m)); a.setZ(k, a.getZ(k) * (1 - m)); } parts[0].computeVertexNormals(); }
  parts.push(fin([[-1.0, 0], [.75, 0], [.35, .22], [-.10, .52], [-.62, .60], [-.55, .30]], .10, '#20262b', (a, b, t) => v(-LEN * .17 + a, 1.32 + b, t)));
  for (const s of [-1, 1]) { parts.push(fin([[.45, 0], [.40, 1.2], [.16, 2.5], [-.18, 3.7], [-.52, 4.15], [-.70, 3.6], [-.62, 2.4], [-.60, 1.1], [-.55, 0]], .11, '#8e979b', (a, b, t) => v(LEN * .20 + a - b * .34, -.62 - b * .30 + t, s * (1.15 + b * .84)), '#dfe3e2')); parts.push(fin([[.52, 0], [.36, .7], [-.05, 1.5], [-.62, 2.25], [-.92, 2.35], [-.82, 1.6], [-.86, .8], [-.62, .06]], .07, '#22282d', (a, b, t) => v(-LEN * .49 + a, .34 + t, s * b), '#59626a')); }
  return join(parts);
}
function flyingFish() {
  const L = .30, k = u => Math.pow(Math.sin(Math.PI * Math.pow(clamp(u, .01, .99), .7)), .8), parts = [loft(16, 12, u => ({ x: L * (.5 - u), y: 0, h: .026 * k(u) + .003, w: .021 * k(u) + .002 }), (u, a) => a < .42 ? '#1d4f86' : a < .56 ? '#7fb2d2' : '#eef4f6')];
  for (const s of [-1, 1]) { parts.push(fin([[.03, 0], [.015, .09], [-.03, .185], [-.075, .20], [-.085, .12], [-.05, 0]], .001, '#9fc3d8', (a, b, t) => v(.055 + a, .012 + b * .16 + t, s * (.016 + b)), '#dcecf4')); parts.push(fin([[.015, 0], [-.02, .075], [-.05, .08], [-.035, 0]], .001, '#a8c8da', (a, b, t) => v(-.045 + a, -.004 + b * .1 + t, s * (.012 + b)), '#dcecf4')); }
  parts.push(fin([[.02, 0], [-.045, .035], [-.03, 0], [-.075, -.062], [-.03, -.012]], .002, '#5f8fb4', (a, b, t) => v(-L * .48 + a, b, t))); return join(parts);
}
function shoalFish() { return join([loft(14, 10, u => { const k = Math.pow(Math.sin(Math.PI * Math.pow(clamp(u, .01, .99), .72)), .85); return { x: .5 - u * .84, y: 0, h: .17 * k + .012, w: .065 * k + .006 }; }, (u, a) => a < .32 ? '#5c7681' : a < .5 ? '#c6d3cf' : '#eef2ec'), fin([[.06, 0], [-.20, .17], [-.13, 0], [-.20, -.17]], .006, '#c9b45c', (a, b, t) => v(-.33 + a, b, t)), fin([[.12, 0], [.02, .09], [-.16, .06], [-.18, 0]], .005, '#6f8790', (a, b, t) => v(.04 + a, .15 + b, t))]); }
function jelly() {
  const p = [], c = [], ring = 28, rows = 12, ix = []; for (let i = 0; i <= rows; i++) { const a = i / rows * 1.75, r = Math.sin(Math.min(a, 1.57)) * (a > 1.57 ? 1 - (a - 1.57) * .9 : 1), y = Math.cos(a) * .72; for (let j = 0; j <= ring; j++) { const b = j / ring * TAU, w = i > rows - 3 ? 1 : .5 + .5 * Math.pow(Math.abs(Math.sin(b * 8)), 6) * (i / rows); p.push(r * Math.cos(b), y, r * Math.sin(b)); c.push(mix(.72, .95, w), mix(.44, .70, w), mix(.62, .82, w)); } } for (let i = 0; i < rows; i++) for (let j = 0; j < ring; j++) { const a = i * (ring + 1) + j, b = a + ring + 1; ix.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); g.computeVertexNormals(); const parts = [g];
  const strip = (r0, a, len, w, col) => { const q = [], k = [], K = C(col), n = 12; for (let i = 0; i < n; i++) for (const [e, f] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) { const t = (i + e) / n, s = (f - .5) * w * (1 - .75 * t), sw = .16 * t * Math.sin(t * 7 + a * 3); q.push((r0 + sw) * Math.cos(a) - s * Math.sin(a), .05 - t * len, (r0 + sw) * Math.sin(a) + s * Math.cos(a)); k.push(K.r, K.g, K.b); } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(q, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(k, 3)); o.computeVertexNormals(); parts.push(o); };
  for (let i = 0; i < 4; i++) strip(.20, i / 4 * TAU + .4, 2.1, .46, '#f0c3cf'); for (let i = 0; i < 16; i++) strip(.86, i / 16 * TAU, 2.6 + .8 * Math.sin(i * 5), .045, '#e59ab4'); return join(parts);
}
// The sea is opaque, so things under it are drawn where they appear on the surface, seen from here: tinted and faded with
// depth. That way waves, foam and the rider still hide them properly.
const SWIM = 'if (uJel < .5) { float sw = sin(uT * 9. + B.z * 6.28 - p.x * 5.); p.z += sw * .10 * (.5 - p.x) * (.5 - p.x); } else { float pu = .5 + .5 * sin(uT * 1.9 + B.z * 6.28), k = p.y > -.02 ? 1. : 0.; p.xz *= mix(1., .80 + .26 * pu, mix(.35, 1., k)); p.y *= mix(1., 1.12 - .24 * pu, k); p.xz += .10 * sin(uT * 1.3 + B.z * 6. + p.y * 2.4) * smoothstep(0., -2.5, p.y) * vec2(1., .7); }';
function under(geo, n, jel) {
  const g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'normal', 'color']) g.setAttribute(k, geo.attributes[k]); const A = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); for (const x of [A, B]) x.setUsage(THREE.DynamicDrawUsage); g.setAttribute('A', A); g.setAttribute('B', B); g.instanceCount = 0;
  const u = { ...SKY, uT: { value: 0 }, uJel: { value: jel } }, m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    // A: position, size.  B: heading, pitch, phase, height of the sea above it
    vertexShader: `in vec4 A, B; uniform float uT, uJel; out vec3 vC, vN; out float vDep, vFar, vUp, vFoam; ${shoreGLSL} void main(){ vec3 p = position, n = normal; ${SWIM} p *= A.w; float cp = cos(B.y), sp = sin(B.y), ch = cos(B.x), sh = sin(B.x); mat3 M = mat3(ch, 0., sh, 0., 1., 0., -sh, 0., ch) * mat3(cp, sp, 0., -sp, cp, 0., 0., 0., 1.); vec3 w = A.xyz + M * p; vN = M * n; vC = color;
      float dep = B.w - w.y; vDep = max(dep, 0.); vec3 cam = cameraPosition; if (dep > 0. && cam.y > B.w + .1) { w.y = B.w - dep * .75; float t = (B.w - cam.y) / (w.y - cam.y); vec3 q = cam + (w - cam) * t; float d = distance(q, cam); w = q + (cam - q) * min(.5, .16 / d) + vec3(0., .03, 0.); } { float line = shoreLine(w.z) - w.x, wsh = sin(line * .19 + uT * .75 + sin(w.z * .035) * 2.2 + 1.) * .5 + .5; vFoam = 1. - .94 * smoothstep(95., 8., line) * smoothstep(.40, .72, wsh); }   // the white water of the surf hides them, as in ocean.js
      vec3 V = cam - w; vFar = length(V); vUp = V.y / vFar; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
    fragmentShader: `precision highp float; uniform float uJel; in vec3 vC, vN; in float vDep, vFar, vUp, vFoam; layout(location=0) out vec4 o; ${skyGLSL} void main(){ vec3 N = normalize(vN); if (!gl_FrontFacing) N = -N; float l = .45 + .55 * max(dot(N, normalize(vec3(SUN.x, 1.1, SUN.z))), 0.); vec3 c = vC * (skyLod(vec3(0., 1., 0.), 7.) * .9 + SUNC * 1.25 * l + .10 * uDay) * l; vec3 T = exp(-vDep * vec3(1.05, .24, .20)); c = c * T + vec3(.004, .060, .066) * uDay * (1. - T.g) * 1.5; float F = pow(1. - clamp(vUp, 0., 1.), 4.); float a = exp(-vDep * .50) * (1. - F) * smoothstep(75., 35., vFar) * vFoam * mix(.92, .66, uJel); if (a < .01) discard; o = vec4(c, a); }` })); m.frustumCulled = false; m.renderOrder = 4; m.visible = false;
  return { mesh: m, u, n, set(i, x, y, z, s, h, pitch, ph, sea) { A.setXYZW(i, x, y, z, s); B.setXYZW(i, h, pitch, ph, sea); }, count(k) { g.instanceCount = k; if (k) A.needsUpdate = B.needsUpdate = true; m.visible = k > 0; } };
}
export class SeaLife {
  constructor(spray, k = 1) {
    this.spray = spray; this.group = new THREE.Group(); this.W = new THREE.Mesh(whale(), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .34, clearcoat: .8, clearcoatRoughness: .22, side: THREE.DoubleSide })); this.bend = { value: 0 }; this.lift = { value: 0 };
    // the whale's back arches and its tail beats, in the vertex shader
    this.W.material.onBeforeCompile = s => { s.uniforms.uBend = this.bend; s.uniforms.uLift = this.lift; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uBend, uLift;').replace('#include <begin_vertex>', 'vec3 transformed = position; { float x = position.x, tail = max(0., -x - 2.5) / 4., a = -uBend * x + uLift * tail, r = position.y; transformed.y = r * cos(a) - uBend * x * x * .5 + uLift * tail * tail * 2.; transformed.x = x - r * sin(a); }'); };
    this.W.frustumCulled = false; this.W.visible = false; this.group.add(this.W); this.nf = 14; this.F = many(flyingFish(), stuff({ roughness: .22 }), this.nf); this.F.frustumCulled = false; this.group.add(this.F); this.dir = v(1, 0, 0); this.tmp = {}; this.seen = { fly: 0, whale: 0, breach: 0, shoal: 0, jelly: 0 };
    this.S = under(shoalFish(), Math.round(70 * k), 0); this.J = under(jelly(), 14, 1);
    this.group.add(this.S.mesh, this.J.mesh); this.reset(0);
  }
  reset(t) { this.t = t; this.next = { fly: t + R(14, 30), whale: t + R(30, 70), shoal: t + R(2, 8), jelly: t + R(10, 30) }; this.fish = []; this.wh = this.shoal = this.jel = null; this.W.visible = this.F.visible = false; this.F.count = 0; this.S.count(0); this.J.count(0); }
  sea(x, z) { return this.waves.at(x, z, this.t, this.tmp).y; }
  update(S, waves, cam, dt) {
    if (S.t < this.t - 1 || S.t > this.t + 20) this.reset(S.t); this.t = S.t; this.waves = waves; if (dt <= 0) return; const t = S.t, N = this.next, me = S.pos, off = shoreLine(me.z) - me.x, e = cam.matrixWorld.elements; this.dir.set(-e[8], 0, -e[10]).normalize();
    if (t > N.fly && !this.fish.length && SPOT.salt) { if (off > 60 && S.mode !== 'walk') { this.flyOut(S); N.fly = t + R(38, 95); } else N.fly = t + 6; }
    if (t > N.whale && !this.wh && SPOT.whales) N.whale = t + (this.callWhale(me) ? R(110, 210) : 5);
    if (t > N.shoal && !this.shoal) N.shoal = t + (this.callShoal(me) ? R(35, 70) : 9);
    if (t > N.jelly && !this.jel && SPOT.salt) N.jelly = t + (this.callJelly(S) ? R(60, 130) : 9);
    this.S.u.uT.value = this.J.u.uT.value = t; this.moveFlyers(dt); this.moveWhale(dt); this.moveShoal(dt, me); this.moveJelly(dt, me);
  }
  // ---- flying fish: they burst out ahead of the board and glide away just over the waves
  flyOut(S) {
    const go = S.speed > 5, a0 = go ? Math.atan2(S.vel.z, S.vel.x) : Math.atan2(this.dir.z, this.dir.x), sp = go ? S.speed : 5, side = Math.random() < .5 ? -1 : 1, n = Math.round(R(6, this.nf)), f = sp * .55 + R(3, 6), l = side * R(.8, 2.6), x = S.pos.x + Math.cos(a0) * f - Math.sin(a0) * l, z = S.pos.z + Math.sin(a0) * f + Math.cos(a0) * l; this.seen.fly++;
    for (let i = 0; i < n; i++) this.fish.push({ p: v(x + R(-2.2, 2.2), 0, z + R(-2.2, 2.2)), a: a0 + side * R(.04, .34), v: R(9.5, 12.5) + sp * .35, vy: R(1.7, 3.2), wait: R(0, .9), t: 0, T: R(1.5, 3.6), s: R(.85, 1.25), hops: Math.random() < .35 ? 1 : 0 });
  }
  moveFlyers(dt) {
    if (!this.fish.length) { this.F.visible = false; return; } let n = 0; const m = new THREE.Matrix4(), q = new Q4(), e = new THREE.Euler(), one = v(1, 1, 1);
    this.fish = this.fish.filter(f => {
      if ((f.wait -= dt) > 0) return true; const d = v(Math.cos(f.a), 0, Math.sin(f.a)), bank = Math.sin(f.t * 1.6 + f.s * 9); if (f.t === 0) { f.p.y = this.sea(f.p.x, f.p.z); this.drops(f.p, d, .5); } f.t += dt; f.a += bank * .10 * dt;
      f.vy += (-2.2 - (f.vy > 0 ? 1.6 : 0) - (f.t > f.T ? 4 : 0)) * dt; f.v *= Math.exp(-.10 * dt); f.p.addScaledVector(d, f.v * dt); f.p.y += f.vy * dt; const y = this.sea(f.p.x, f.p.z); if (f.t < f.T && f.p.y < y + .28 + .22 * f.s && f.vy < 1) f.vy += 16 * dt;   // riding the cushion of air over the waves
      if (f.t > .25 && f.p.y < y + .02) { this.drops(f.p, d, .8); if (!f.hops || f.t < .8) return false; f.hops--; f.t = .01; f.vy = R(1.2, 2); f.T = R(.8, 1.6); f.v *= .92; f.p.y = y + .03; }   // some touch the water with the tail and go again
      if (n < this.nf) { q.setFromEuler(e.set(bank * .25 + (f.t < .5 ? Math.sin(f.t * 90) * .10 : 0), -f.a, Math.atan2(f.vy, f.v) + .05, 'YZX')); m.compose(f.p, q, one.setScalar(f.s * 1.75)); this.F.setMatrixAt(n++, m); } return true;
    }); this.F.count = n; this.F.visible = n > 0; this.F.instanceMatrix.needsUpdate = true;
  }
  drops(p, d, k) { for (let i = 0; i < 9; i++) this.spray.drop.add(p.x, p.y + .02, p.z, d.x * R(1, 5) + R(-.6, .6), R(.6, 2.2) * k, d.z * R(1, 5) + R(-.6, .6), R(.003, .009), R(.25, .6), 1, 0, .5, p.y); this.spray.puff.add(p.x, p.y + .03, p.z, d.x * 2, .7 * k, d.z * 2, .09, .35, .7, 1.2, .8, p.y); }
  // ---- whales: only over deep water, where the camera is looking
  callWhale(me, breach = Math.random() < .42) {
    const a0 = Math.atan2(this.dir.z, this.dir.x); for (let k = 0; k < 14; k++) { const a = a0 + R(-.62, .62), d = R(75, 135), x = me.x + Math.cos(a) * d, z = me.z + Math.sin(a) * d; if (shoreLine(z) - x < 175 || depthAt(x, z) < 5.5) continue; this.wh = { p: v(x, 0, z), h: a + (Math.random() < .5 ? 1 : -1) * (breach ? R(1, 1.9) : R(.35, .85)), t: 0, breach, blows: breach ? 1 : Math.random() < .5 ? 3 : 2, did: 0, up: 0, s: R(.92, 1.12), spin: Math.random() < .5 ? -1 : 1 }; if (shoreLine(z) - x < 230 && Math.cos(this.wh.h) > 0) this.wh.h = Math.PI - this.wh.h; this.seen.whale++; if (breach) this.seen.breach++; return true; } return false;
  }
  moveWhale(dt) {
    const w = this.wh; this.W.visible = !!w; if (!w) return; w.t += dt; const f = v(Math.cos(w.h), 0, Math.sin(w.h)), CY = 7.2, total = w.blows * CY; let y = -6, pitch = 0, roll = 0, bend = .012, lift = 0, sp = 2.4;
    if (w.t < total) {                                                                       // breathing: head up, blow, the long back slides past, down again
      const u = (w.t % CY) / CY, i = Math.floor(w.t / CY); y = -3.4 + 2.75 * Math.sin(Math.PI * sm(.02, .98, u)); pitch = .20 * Math.cos(Math.PI * clamp(u * 1.05, 0, 1)); bend = .010 + .040 * sm(.35, .75, u); lift = -.10 * Math.sin(w.t * 1.4); if (u > .30 && w.did === i) { w.did++; w.now = 1; }
      if (i === w.blows - 1 && !w.breach) { const q = sm(.55, 1, u); pitch -= .42 * q; bend += .012 * q; y += 1.7 * q; lift += .55 * q; }
    } else if (w.breach) {                                                                   // out of the water, a turn, and down on its side
      const u = w.t - total; if (u > 9) { this.wh = null; this.W.visible = false; return; } y = -9; if (u > 2.2) { const q = u - 2.2; sp = 3; y = -8.2 + 12.4 * q - 4.35 * q * q; pitch = mix(1.18, -.42, sm(.7, 2.9, q)); roll = w.spin * mix(0, 2.2, sm(.5, 2.7, q)); bend = -.018 + .03 * sm(1.4, 2.6, q); lift = .12 * Math.sin(q * 5); if (!w.up && y > -3.2) { w.up = 1; this.splash(w.p, f, .5); } if (w.up === 1 && q > 1.5 && y < -.4) { w.up = 2; this.splash(w.p.clone().addScaledVector(f, 2.5), f, 1.6); } }
    } else {                                                                                 // the tail comes up, streaming water, and slides under
      const u = w.t - total; if (u > 6.5) { this.wh = null; this.W.visible = false; return; } const q = u / 4.2; pitch = -mix(.62, 1.42, sm(0, .5, q)); y = mix(-1.7, -4.4, sm(0, .45, q)) - 9 * sm(.55, 1.25, q); bend = mix(.062, .014, sm(.15, .75, q)); lift = mix(.55, -.18, sm(.2, .8, q)); sp = 1.4;
    }
    w.p.addScaledVector(f, sp * dt); w.y = y; this.W.position.set(w.p.x, this.sea(w.p.x, w.p.z) * .7 + y * w.s, w.p.z); this.W.quaternion.setFromEuler(new THREE.Euler(roll, -w.h, pitch, 'YZX')); this.W.scale.setScalar(w.s); this.bend.value = bend; this.lift.value = lift; if (w.now) { w.now = 0; this.blow(w, f); }
    if (w.t > total && !w.breach && Math.random() < dt * 60 * 3) { const tip = v(-LEN * .47, .2, R(-2, 2)).applyQuaternion(this.W.quaternion).multiplyScalar(w.s).add(this.W.position); if (tip.y > .5) this.spray.drop.add(tip.x, tip.y, tip.z, R(-.4, .4), R(-.5, .3), R(-.4, .4), R(.004, .010), 1.2, 1, 0, .4, -1); }
    if (this.stamp && y > -2.2 && Math.random() < dt * 14) this.stamp(w.p.x + R(-3, 3), w.p.z + R(-2, 2), R(.8, 2), .5);
  }
  blow(w, f) {
    const p = this.W.position.clone().addScaledVector(f, LEN * .33 * w.s), L = this.spray; p.y = this.sea(p.x, p.z) + .5;
    L.over(.55, q => { for (let i = 70 * q + Math.random(); i > 1; i--) { const k = Math.random(), up = R(4, 10.5); if (k < .7) L.mist(p.x + R(-.15, .15), p.y + k * .8, p.z + R(-.15, .15), R(-1, 1), up, R(-1, 1), R(.28, .62), R(1.6, 3.2), .34); else L.puff.add(p.x, p.y, p.z, R(-.9, .9), up * .9, R(-.9, .9), R(.16, .34), R(.8, 1.5), .85, 2.4, 1.1, p.y - 1); } }); this.sound?.('blow', p);
  }
  // forty tonnes of whale: curtains thrown up along the body one after the other, then clumps for half a second, rain, and mist that drifts off
  splash(p, f, k) {
    const y = this.sea(p.x, p.z), L = this.spray, q = Math.sqrt(k), at = u => v(p.x + f.x * u, y, p.z + f.z * u), half = 1.2 + 3.4 * Math.min(1, k); L.crown(at(-half * .5), { x: f.x * 2, z: f.z * 2 }, 4.4 * q, 7.6 * q, 1.7 * q, 1); if (k > 1) L.over(.16, (s, u) => { if (u === 1) L.crown(at(half * .6), { x: f.x * 3, z: f.z * 3 }, 5.0 * q, 9.0 * q, 2.0 * q, 1); });
    L.over(.18 + .34 * k, (s, u) => {
      const c = R(-half, half) * .4 + half * (u * 1.6 - .8), o = at(c); for (let i = 125 * k * s * Math.min(1, L.k) + Math.random(); i > 1; i--) { const a = R(0, TAU), r = R(.6, 5) * q, e = 1 - .35 * u; L.puff.add(o.x + Math.cos(a) * r * .35, y + .2, o.z + Math.sin(a) * r * .35, Math.cos(a) * r + f.x * 2, R(2.5, 11.5) * q * e, Math.sin(a) * r + f.z * 2, R(.42, .95), R(1.1, 2.6), 1, 1.5, .55, y, pack(Math.cos(a), .5, Math.sin(a))); }
      for (let i = 420 * k * s * L.k + Math.random(); i > 1; i--) { const a = R(0, TAU), r = R(1, 7) * q; L.drop.add(o.x + Math.cos(a), y + .2, o.z + Math.sin(a), Math.cos(a) * r + f.x * 2, R(3, 12) * q, Math.sin(a) * r + f.z * 2, R(.004, .012), R(1, 2.4), 1, 0, .22, y); }
      for (let i = 30 * k * s + Math.random(); i > 1; i--) L.mist(o.x + R(-2, 2), y + R(.4, 1.6), o.z + R(-2, 2), R(-1.4, 1.4), R(1.5, 5.5) * q, R(-1.4, 1.4), R(1.1, 2.4), R(1.8, 3.6), .24);
    }); if (k > 1) this.sound?.('splash', p);
  }
  // ---- shoals: over the light bottom near the beach, round the jetty and behind the sandbar
  callShoal(me) {
    const c = pierAt(me.z), spots = [[c + R(-7, 10), R(12, 26)], [c + BAR.o + R(-30, 30), R(55, 100)], [me.z + R(-16, 16), R(14, 40)]]; let best = null, bd = 90; for (const [z, d] of spots) { const x = shoreLine(z) - d, q = Math.hypot(x - me.x, z - me.z); if (q < bd && depthAt(x, z) > .85) { bd = q; best = v(x, 0, z); } } if (!best) { const d = R(14, 26), x = me.x + this.dir.x * d, z = me.z + this.dir.z * d; if (depthAt(x, z) > .85 && Math.random() < .5) best = v(x, 0, z); else return false; }
    const n = Math.round(R(.55, 1) * this.S.n); this.shoal = { p: best, h: R(0, TAU), t: 0, T: R(24, 45), scare: 0, f: Array.from({ length: n }, () => ({ x: R(-1, 1), y: R(-1, 1), z: R(-1, 1), ph: Math.random(), s: R(.26, .46), k: R(.7, 1.3) })) }; this.seen.shoal++; return true;
  }
  moveShoal(dt, me) {
    const s = this.shoal; if (!s) return; s.t += dt; const dx = s.p.x - me.x, dz = s.p.z - me.z, d = Math.hypot(dx, dz), near = d < 5; if (s.t > s.T || d > 130) { this.shoal = null; return this.S.count(0); } s.scare += ((near ? 1 : 0) - s.scare) * (1 - Math.exp(-dt * (near ? 5 : .7))); if (near) { const away = Math.atan2(dz, dx) - s.h; s.h += Math.atan2(Math.sin(away), Math.cos(away)) * (1 - Math.exp(-dt * 5)); } else s.h += (.35 * Math.sin(s.t * .33) + .25 * Math.sin(s.t * .71 + 2)) * dt;
    const sp = 1 + 3.2 * s.scare, nx = s.p.x + Math.cos(s.h) * sp * dt, nz = s.p.z + Math.sin(s.h) * sp * dt; if (depthAt(nx, nz) > .8) { s.p.x = nx; s.p.z = nz; } else s.h += 2.4 * dt; const sea = this.sea(s.p.x, s.p.z), dep = depthAt(s.p.x, s.p.z), mid = Math.min(1.15, dep * .55), fade = sm(0, 3, s.t) * sm(s.T, s.T - 3, s.t), w = 1.15 + .9 * s.scare, c = Math.cos(s.h), q = Math.sin(s.h);
    s.f.forEach((f, i) => { const a = s.t * .5 * f.k + f.ph * TAU, al = f.x * 2.1 * w + .35 * Math.sin(a), si = f.z * 1.15 * w + .30 * Math.cos(a * 1.3); this.S.set(i, s.p.x + c * al - q * si, sea - mid + f.y * Math.min(.45, dep * .22) + .06 * Math.sin(a * 2), s.p.z + q * al + c * si, f.s * fade, s.h + .22 * Math.sin(a) + s.scare * f.z * .7, .06 * Math.cos(a * 2), f.ph, sea); }); this.S.count(s.f.length);
  }
  // ---- jellyfish: a loose group drifting just under the surface
  callJelly(S) {
    const me = S.pos, ride = S.speed > 4 && S.mode !== 'walk', a = ride ? Math.atan2(S.vel.z, S.vel.x) + R(-.12, .12) : Math.atan2(this.dir.z, this.dir.x) + R(-.4, .4), d = ride ? R(38, 60) : R(7, 16), p = v(me.x + Math.cos(a) * d, 0, me.z + Math.sin(a) * d); if (shoreLine(p.z) - p.x < 16) p.x = shoreLine(p.z) - R(16, 22); if (Math.hypot(p.x - me.x, p.z - me.z) > 80 || depthAt(p.x, p.z) < .85) return false;
    this.jel = { p, t: 0, T: R(26, 50), j: Array.from({ length: Math.round(R(6, this.J.n)) }, () => ({ x: R(-7, 7), y: R(.18, .75), z: R(-5, 5), s: R(.13, .27), ph: Math.random(), tilt: R(-.35, .35), h: R(0, TAU) })) }; this.seen.jelly++; return true;
  }
  moveJelly(dt, me) {
    const J = this.jel; if (!J) return; J.t += dt; if (J.t > J.T || Math.hypot(J.p.x - me.x, J.p.z - me.z) > 110) { this.jel = null; return this.J.count(0); } if (shoreLine(J.p.z) - J.p.x > 16) J.p.x += .22 * dt; const fade = sm(0, 2.5, J.t) * sm(J.T, J.T - 2.5, J.t);
    J.j.forEach((q, i) => { const x = J.p.x + q.x, z = J.p.z + q.z, dep = depthAt(x, z), sea = this.sea(x, z); this.J.set(i, x, sea - Math.min(q.y, dep * .5) - q.s * .6 + .09 * Math.sin(J.t * 1.9 + q.ph * TAU - .8), z, dep > .55 ? q.s * fade : 0, q.h, q.tilt, q.ph, sea); }); this.J.count(J.j.length);
  }
}
