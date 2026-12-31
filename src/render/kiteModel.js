// The kite in the sky: fabric that glows with the sun behind it, billows, and twists when steered. Plus the four lines.
import * as THREE from '../../vendor/three.module.js';
import { SUN } from './common.js';
const V3 = THREE.Vector3, v = (x = 0, y = 0, z = 0) => new V3(x, y, z), from = o => new V3(o.x, o.y, o.z);
const flexGLSL = /* glsl */`
uniform float uSteer, uSlack, uLoadK, uT, uFlat; varying float vTr;
vec3 flex(vec3 p){ float s = p.x / 2.73, a = abs(s), c = clamp(p.z / 1.6, 0., 1.);
  p.y += .10 * uLoadK * c * (1. - c) * 4. * (1. - a * .6);                          // cloth fills between the struts
  p.y += .05 * uLoadK * c * (1. - c) * 4. * cos(s * 7.5 * 3.1416);
  float tw = uSteer * s; p.y -= tw * c * .34 * smoothstep(.15, 1., a); p.z += -tw * .16 * a;    // steering pulls one wingtip's trailing edge in
  p.x *= 1. - .05 * uLoadK * a * a + .05 * uSlack; p.y -= .10 * uLoadK * a * a;
  p.y += (sin(uT * 31. + p.x * 5.) * .5 + sin(uT * 47. - p.x * 9.) * .5) * (.010 + .085 * uSlack) * c * c;   // flutter
  return p; }`;
export class KiteModel {
  constructor(gear, tex, anchors) {
    this.group = new THREE.Group(); this.size = 9; this.u = { uSteer: { value: 0 }, uSlack: { value: 0 }, uLoadK: { value: 1 }, uT: { value: 0 }, uFlat: { value: 0 } };
    const hook = (m, trans) => { m.customProgramCacheKey = () => 'kite'; m.onBeforeCompile = sh => { Object.assign(sh.uniforms, this.u, { uThru: { value: trans ? 1 : 0 } }); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + flexGLSL).replace('#include <begin_vertex>', 'vec3 transformed = flex(position);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uThru; const vec3 SUNW = vec3(${SUN.x.toFixed(4)},${SUN.y.toFixed(4)},${SUN.z.toFixed(4)});`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        { vec3 sv = normalize((viewMatrix * vec4(SUNW, 0.)).xyz); vec3 vv = normalize(vViewPosition); vec3 nn = normalize(vNormal); float through = max(0., -dot(nn, sv) * sign(dot(nn, vv))); totalEmissiveRadiance += diffuseColor.rgb * diffuseColor.rgb * vec3(1., .82, .58) * (through * 1.55 + .16) * uThru; }`); }; return m; };
    const canopy = new THREE.Mesh(gear.canopy, hook(new THREE.MeshStandardMaterial({ map: tex.kite_color, roughness: .62, side: THREE.DoubleSide }), true));
    const frame = new THREE.Mesh(gear.frame, hook(new THREE.MeshStandardMaterial({ map: tex.kite_color, roughness: .5, side: THREE.DoubleSide }), false)); this.canopy = canopy; this.frame = frame;
    for (const m of [canopy, frame]) { m.frustumCulled = false; this.group.add(m); }
    const c = a => v(a[0], a[2], -a[1]); this.own = { canopy: gear.canopy, frame: gear.frame, front: anchors.front.map(c), back: anchors.back.map(c), map: tex.kite_color }; this.front = this.own.front; this.back = this.own.back;
    this.bridle = [v(-1.02, -1.75, .52), v(1.02, -1.75, .52)]; this.p = v(); this.q = new THREE.Quaternion(); this.lines = new Lines(11, 14);
  }
  // another kite, or your own colours: k = { canopy, frame, front, back, map }, null for the one it came with
  wear(k) { k ||= this.own; for (const n of ['canopy', 'frame']) { const m = this[n], old = m.geometry; m.geometry = k[n]; if (old !== k[n] && old !== this.own[n]) old.dispose(); m.material.map = k.map; m.material.needsUpdate = true; } if (this.map && this.map !== k.map) this.map.dispose(); this.map = k.map === this.own.map ? null : k.map; this.front = k.front; this.back = k.back; }
  resize(size) { this.size = size; this.group.scale.setScalar(Math.sqrt(size / 9)); }
  update(S, rider, dt) {
    const n = from(S.kn), h = from(S.kh), g = this.group; const l = 1 - Math.exp(-dt * 12), u = this.u;
    u.uSteer.value += (S.steer - u.uSteer.value) * l; u.uSlack.value += (S.slack - u.uSlack.value) * l; u.uLoadK.value += (Math.min(1.25, .25 + S.tension / 1700) - u.uLoadK.value) * l; u.uT.value = S.t;
    g.position.copy(from(S.kp)).addScaledVector(n, .4);
    // a right-handed frame: X = Y x Z
    const X = v().crossVectors(n, h.clone().negate()); g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, n, h.clone().negate())); g.updateMatrixWorld();
    // off the water again: the simulation puts it back in the air at once, here it peels off and climbs there in a second, lying on its side at first
    if (this.wasDown && !S.down && this.last0) this.up = { t: 0, p: this.last0.p.clone(), q: this.last0.q.clone() }; this.wasDown = !!S.down; if (this.up) { this.up.t += dt / 1.15; const e = this.up.t; if (e >= 1 || S.gear) this.up = null; else { const c = e * e * (3 - 2 * e), to = g.position.clone(); g.position.lerpVectors(this.up.p, to, c); g.position.y = this.up.p.y + (to.y - this.up.p.y) * Math.pow(c, 1.5); g.quaternion.copy(this.up.q.clone().slerp(g.quaternion.clone(), Math.min(1, c * 1.25))); g.updateMatrixWorld(); } } if (S.down) { const l = this.last0 ||= { p: v(), q: new THREE.Quaternion() }; l.p.copy(g.position); l.q.copy(g.quaternion); }
    // landed: the kite glides down to the sand and lies on its leading edge, the lines are wound up on the bar
    if (S.gear) this.at = S.gear; const down = this.down = Math.min(1, Math.max(0, (this.down || 0) + (S.gear ? dt / 1.5 : -dt / 1.1))), k = down * down * (3 - 2 * down); this.lines.mesh.visible = down < .25;
    if (k > 0 && this.at) { const s = this.group.scale.x, q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-.42, Math.PI / 2, 0, 'YXZ')); g.position.lerp(v(this.at.kx, this.at.ky + 1.35 * s, this.at.kz), k); g.position.y += Math.sin(Math.PI * k) * 1.2; g.quaternion.slerp(q, k); g.updateMatrixWorld(); u.uSlack.value *= 1 - .9 * k; }
    const w = p => p.clone().applyMatrix4(g.matrixWorld), L = this.lines, sl = S.down ? 1 : S.slack; let i = 0;
    const kd = n, bar = rider.barC, up = bar.clone().addScaledVector(kd, .75);
    L.seg(i++, rider.hook, up, .0045, 0, [.55, .10, .06]);                                                   // depower line
    for (const s of [0, 1]) { const b = w(this.bridle[s]); L.seg(i++, up, b, .0011, sl * 1.2, [.80, .82, .84]); for (let k = 0; k < 3; k++) L.seg(i++, b, w(this.front[s * 3 + k]), .0016, 0, [.12, .13, .15]); }
    for (const s of [0, 1]) { const e = bar.clone().addScaledVector(rider.barX, s ? .25 : -.25); const a = w(this.back[0]), b = w(this.back[1]); const mid = a.clone().sub(b).dot(rider.barX) > 0; L.seg(i++, e, (s === 1) === mid ? a : b, .0011, .10 + sl * 1.6 + .5 * (1 - S.sheet), s ? [.85, .87, .90] : [.85, .16, .10]); }
    L.commit();
  }
}
// Lines are drawn as thin strips facing the camera, never thinner than about a pixel so they don't shimmer.
const PX = { value: 1 / 500 };   // how wide a pixel is one metre away: the same for the lines of everybody
export class Lines {
  constructor(n, seg) {
    // one strip for all lines. A line is only its two ends: the graphics card works out the curve in between
    const g = this.g = new THREE.InstancedBufferGeometry(), f = [], idx = []; for (let i = 0; i <= seg; i++) f.push(i / seg, -1, 0, i / seg, 1, 0); for (let i = 0; i < seg; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setAttribute('position', new THREE.Float32BufferAttribute(f, 3)); g.setIndex(idx); g.instanceCount = n;
    [this.a, this.b, this.c] = ['a', 'b', 'c'].map(k => { const q = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, q); return q; });
    this.u = { uPx: PX };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `in vec4 a, b, c; uniform float uPx; out vec3 vC; out float vA, vE; void main(){ float f = position.x, k = 4. * f * (1. - f) * b.w; vec3 d = b.xyz - a.xyz; vec4 q = viewMatrix * vec4(a.xyz + d * f + vec3(.8, -.6, 0.) * k, 1.); vec3 t = (viewMatrix * vec4(d / max(length(d), 1e-4), 0.)).xyz; vec3 s = normalize(cross(t, q.xyz) + 1e-6); float px = -q.z * uPx, w = max(a.w, px * .85); vA = clamp(a.w / w * 1.7, .34, 1.); vA *= smoothstep(.35, 2.6, -q.z) * .8 + .2 * smoothstep(.1, .5, -q.z); vA *= 1. - .45 * smoothstep(50., 240., -q.z); vE = position.y; vC = c.rgb; q.xyz += s * position.y * w; gl_Position = projectionMatrix * q; }`,
      fragmentShader: `precision highp float; in vec3 vC; in float vA, vE; layout(location=0) out vec4 o; void main(){ o = vec4(vC * .55, vA * (1. - .5 * vE * vE)); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  seg(l, a, b, w, sag, col) { this.a.setXYZW(l, a.x, a.y, a.z, w); this.b.setXYZW(l, b.x, b.y, b.z, sag); this.c.setXYZW(l, col[0], col[1], col[2], 0); }
  commit() { this.a.needsUpdate = this.b.needsUpdate = this.c.needsUpdate = true; }
}
