// What the jetty and the rocks do to the sand around them: their long shadows, the damp dark at the foot, and their picture in the wet sand.
// No shadow map: a thin sheet lies on the ground and asks, for every point, what stands in the way of the sun. The same question asked for the mirrored line of sight gives the reflection
import * as THREE from '../../vendor/three.module.js';
import { SKY, SUN, fl, v3 } from './common.js';
import { shoreLine, ground, PIER, ROCKS, SPOT } from '../sim/spot.js';
const W = PIER.half + .06, POST0 = PIER.sea + .5, GAP = 4.1;
// how much of the light from direction D stays away from P. x: metres from the waterline, y: up, z: along from the jetty. Edges are soft the further off the thing is
const JETTY = `
float high(float d){ return ${fl(PIER.high)} - smoothstep(6., ${fl(PIER.land)}, d) * ${fl(PIER.high - .80)} + fall(${fl(PIER.sea)}, -30.5, d) * .55; }
float block(vec3 P, vec3 D){ if (D.y < .004) return 0.; float t = (2.1 - P.y) / D.y; t = (high(P.x + t * D.x) - .06 - P.y) / D.y; t = (high(P.x + t * D.x) - .06 - P.y) / D.y; float a = 0.; if (t > 0.) { vec3 q = P + t * D; float w = .03 + .012 * t; a = fall(${fl(PIER.half + .06)} - w, ${fl(PIER.half + .06)} + w, abs(q.z)) * fall(${fl(PIER.land)} - w, ${fl(PIER.land)} + w, q.x) * step(${fl(PIER.sea)}, q.x) * .93; }
  float dz = abs(D.z) < 1e-3 ? 1e-3 : D.z, across = abs(dz) / max(length(D.xz), 1e-3); for (int s = 0; s < 2; s++) { float u = ((s == 0 ? ${fl(-W)} : ${fl(W)}) - P.z) / dz; if (u < 0.) continue; vec3 q = P + u * D; float k = clamp(floor((q.x - ${fl(POST0)}) / ${fl(GAP)} + .5), 0., 11.), o = abs(q.x - ${fl(POST0)} - k * ${fl(GAP)}) * across, w = .02 + .010 * u, top = high(q.x) + (q.x < 4. ? .55 : 0.); a = max(a, fall(max(.115 - w, 0.), .115 + w, o) * min(1., .24 / (.23 + w)) * fall(top - w, top + w, q.y)); }
  return a; }
float foot(vec3 P){ float k = clamp(floor((P.x - ${fl(POST0)}) / ${fl(GAP)} + .5), 0., 11.); vec2 q = vec2(P.x - ${fl(POST0)} - k * ${fl(GAP)}, abs(P.z) - ${fl(W)}); float r = max(length(q) - .10, 0.); return .62 * exp(-r * r / .012) + .30 * exp(-r / .22); }`;
const STONES = `
const vec4 R[${ROCKS.length}] = vec4[${ROCKS.length}](${ROCKS.map(([z, d, r, h]) => `vec4(${[d, z, r, h].map(fl).join(', ')})`).join(', ')});
float block(vec3 P, vec3 D){ float a = 0.; for (int i = 0; i < ${ROCKS.length}; i++) { vec3 s = vec3(R[i].z * .98, R[i].w, R[i].z * .98), o = (P - vec3(R[i].x, 0., R[i].y)) / s, d = D / s; float t = -dot(o, d) / dot(d, d); if (t < 0.) continue; vec3 q = o + t * d; float n = length(q), w = .05 + .012 * t; a = max(a, fall(1. - w, 1. + w, n + .05 * sin(q.x * 7. + q.y * 5.))); } return a; }
float foot(vec3 P){ float a = 0.; for (int i = 0; i < ${ROCKS.length}; i++) { float r = length(P.xz - R[i].xy) - R[i].z * .95; a = max(a, .75 * exp(-max(r, 0.) / (.18 + .12 * R[i].w))); } return a; }`;
const sheet = (stones, plain) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...SKY, uCam: { value: new THREE.Vector3() } }, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor,
  // where the last wave still runs it lies on top of the water
  vertexShader: 'in float d; out float vD; out vec3 vP; void main(){ vP = position; vD = d; float wash = 1. - smoothstep(8., 12., d); vec4 p = modelViewMatrix * vec4(position, 1.); p.xyz += viewMatrix[1].xyz * wash * (.02 + .0016 * length(p.xyz)); vec4 c = projectionMatrix * vec4(p.xyz * (1. - .0015 - (.02 + .055 * wash + .10 * (1. - smoothstep(-1., 3., d))) / max(1., length(p.xyz))), 1.); gl_Position = projectionMatrix * p; gl_Position.z = c.z / c.w * gl_Position.w; }',
  fragmentShader: `precision highp float; in float vD; in vec3 vP; layout(location=0) out vec4 o; uniform float uDay; uniform vec3 uCam;
#define fall(a, b, x) (1. - smoothstep(a, b, x))
    const vec3 SUN = ${v3(SUN.toArray())}; ${stones ? STONES : JETTY}
    void main(){ float line = vD, sun = smoothstep(.55, 1., uDay), a = block(vP, SUN) * .80 * mix(.12, 1., sun); a = 1. - (1. - a) * (1. - foot(vP) * .8); a *= smoothstep(-4.5, -1.5, line)${stones ? '' : ` * (abs(vP.z) < ${fl(PIER.half + .1)} ? smoothstep(.02, .16, high(vP.x) - .05 - vP.y) : 1.)`}; vec3 add = vec3(.012, .014, .022) * a * uDay;
      ${plain ? '' : `vec3 V = vP - uCam; float l = length(V); V /= l; float wet = fall(1.0, 6.8, line) * smoothstep(-5., -2.5, line); if (wet > .01) { float f = .03 + .97 * pow(1. - clamp(-V.y, 0., 1.), 5.), wv = .012 * sin(vP.x * 9. + 2. * sin(vP.z * 3.)); float m = block(vP, normalize(vec3(V.x + wv, max(-V.y, .01), V.z + wv))) * min(.80, f * 1.5) * wet; add = add * (1. - m) + vec3(.020, .017, .014) * m * uDay; a = 1. - (1. - a) * (1. - m); }`}
      o = vec4(add, 1. - a); }` });
// a grid over the part of the beach their shadows can reach. Its corners are those of the sand in shore.js, so the two lie flat on each other
const STEP = 290 / 184;
function lay(stones, c) {
  const flat = Math.hypot(SUN.x, SUN.z), long = Math.min(4, flat / SUN.y), ux = -SUN.x / flat, uz = -SUN.z / flat, H = stones ? 2.4 : 2.9, sx = Math.min(12, H * long) * ux, sz = Math.min(12, H * long) * uz, [d0, d1, z0, z1] = stones ? [-6, 7.5, -98, -83] : [-7, PIER.land, -W - 1, W + 1], x0 = d0 + Math.min(0, sx), x1 = d1 + Math.max(0, sx), a0 = z0 + Math.min(0, sz) - (stones ? 1 : 4), a1 = z1 + Math.max(0, sz) + (stones ? 1 : 4), k0 = Math.floor((c + a0) / 4), nz = Math.ceil((c + a1) / 4) - k0, P = [], I = [], F = [], X = shoreLine(c), S = Array.from({ length: nz + 1 }, (_, k) => X - shoreLine((k0 + k) * 4)), i0 = Math.max(0, Math.floor((Math.max(-8, x0 + Math.min(...S)) + 40) / STEP)), nx = Math.ceil((x1 + Math.max(...S) + 40) / STEP) - i0;   // the coast bends: the same place is not as far from the water everywhere
  if (nx < 1) return new THREE.BufferGeometry();
  for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) { const d = -40 + (i0 + i) * STEP, z = (k0 + k) * 4, w = shoreLine(z) + d; P.push(w - X, d < 0 ? .03 : ground(w, z), z - c); F.push(d); if (i && k) { const n = i * (nz + 1) + k, a = n - nz - 2; I.push(a, a + 1, n - 1, a + 1, n, n - 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('d', new THREE.Float32BufferAttribute(F, 1)); g.setIndex(I); g.computeBoundingSphere(); return g;
}
export class Cast {
  constructor(plain) { this.group = new THREE.Group(); this.m = [0, 1].map(k => { const m = new THREE.Mesh(new THREE.BufferGeometry(), sheet(k, plain)); m.renderOrder = 1.5; this.group.add(m); return m; }); this.c = null; }
  update(c, eye) { if (this.c !== c) { this.c = c; this.group.position.set(shoreLine(c), 0, c); this.m.forEach((m, k) => { m.geometry.dispose(); m.geometry = lay(k, c); }); } const u = this.m[0].material.uniforms.uCam.value.set(eye.x - this.group.position.x, eye.y, eye.z - c); this.m[1].material.uniforms.uCam.value.copy(u); }
}
