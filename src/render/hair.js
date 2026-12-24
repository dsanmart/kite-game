// Hair and loose cloth: both are bent by the wind you ride into, by your own movement and by gravity when you are upside down.
import * as THREE from '../../vendor/three.module.js';
import { SUN, SKY } from './common.js';
const V3 = THREE.Vector3, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
// what moves them, worked out once a frame. air: the wind you feel, lag: what is left behind when the head moves, down: gravity for a tilted head
export class Breeze {
  constructor() { this.u = { uAir: { value: new V3() }, uLag: { value: new V3() }, uDown: { value: new V3() }, uHead: { value: new V3() }, uTime: { value: 0 }, uFlap: { value: 0 }, uHips: { value: new V3() } }; this.v = null; this.lv = new V3(); }
  update(S, dt, knots, head, hips, up) {
    const u = this.u, h = Math.max(dt, .004), under = S.mode === 'swim' || S.mode === 'crash' && !S.dry; u.uTime.value = S.t % 1000; const w = new V3(knots * .514, 0, 0).sub(new V3(S.vel.x, S.vel.y, S.vel.z)).multiplyScalar(under ? .1 : 1), sp = w.length(); u.uFlap.value = clamp(sp / 18, 0, 1.2); u.uAir.value.lerp(w.multiplyScalar(Math.min(1, sp / 16) / Math.max(sp, .01)), 1 - Math.exp(-dt * 6));
    if (!this.p || this.p.distanceTo(head) > 3) { this.p = head.clone(); this.v = new V3(S.vel.x, S.vel.y, S.vel.z); } const v = head.clone().sub(this.p).multiplyScalar(1 / h); this.p.copy(head); this.lv.lerp(v, 1 - Math.exp(-dt * 9)); const rel = this.lv.clone().sub(v); u.uLag.value.lerp(rel.multiplyScalar(.10).clampLength(0, .9), 1 - Math.exp(-dt * 14));
    u.uDown.value.copy(up).add(new V3(0, -1, 0)).multiplyScalar(.75); u.uHead.value.copy(head); u.uHips.value.copy(hips);
  }
}
const push = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uAir, uLag, uDown, uHead, uHips; uniform float uTime, uFlap, uWet;'); };
export function hairMaterial(tex, breeze, wet) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .52, side: THREE.DoubleSide, alphaTest: .42, alphaToCoverage: true, specularIntensity: .35, envMapIntensity: .75 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, breeze.u, { uWet: wet, uHair: { value: tex }, uSunC: SKY.uSunC }); push(s);
    s.vertexShader = s.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\nvarying vec3 vHair; varying vec3 vOut;').replace('#include <skinning_vertex>', `#include <skinning_vertex>
      { float along = 1. - uv.y, soft = max(uv1.x, 0.) * .25, sd = uv1.y * 61.; vHair = vec3(uv.x, along, uv1.x < 0. ? -1. : uv1.y); vec3 o = normalize(transformed - uHead - vec3(0., .02, 0.)); vOut = o;
        float a = sin(uTime * 9. + sd + along * 3.) * .5 + sin(uTime * 15.7 + sd * 1.7 + along * 5.) * .32, b = sin(uTime * 11.3 + sd * 2.3 + along * 4.); vec3 side = normalize(cross(uAir + vec3(.001, .002, 0.), vec3(0., 1., 0.)));
        vec3 d = (uAir * (.95 + .30 * a) + side * b * .22 * uFlap + vec3(0., a * .18, 0.) * uFlap) * (1. - .45 * uWet) + uLag + uDown; float in_ = dot(d, o); if (in_ < 0.) d -= o * in_ * .92; transformed += d * soft;
        vNormal = normalize(normalMatrix * normalize(o * .8 + objectNormal * .35)); }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHair; varying vec3 vOut; uniform sampler2D uHair; uniform float uWet; uniform vec3 uSunC;').replace('#include <map_fragment>', `
      vec3 hx = texture2D(uHair, vec2(vHair.x, vHair.y)).rgb; float solid = step(vHair.z, -.5), al = solid > .5 ? .1 : vHair.y; diffuseColor.a = max(solid, hx.r);
      vec3 hc = mix(vec3(.13, .062, .026), vec3(.42, .245, .115), smoothstep(.0, .32, al)); hc = mix(hc, vec3(.90, .64, .36), smoothstep(.22, .95, al + (hx.b - .5) * .55 + (fract(vHair.z * 7.31) - .5) * .4)); hc *= .42 + .95 * hx.g; hc *= mix(1., .75, solid);
      diffuseColor.rgb = hc * mix(1., .46, uWet);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness + (hx.g - .5) * .25, .30, uWet * .7);')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n normal = normalize(vNormal); { vec3 n2 = normal; n2 += normalize(cross(n2, vec3(0., 1., 0.)) + 1e-4) * (hx.g - .5) * .9; normal = normalize(n2); }`)
      // sun coming through from behind
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n reflectedLight.indirectDiffuse *= vec3(1.22, 1.0, .80); reflectedLight.indirectSpecular *= vec3(.9, .72, .5);
 { vec3 L = normalize((viewMatrix * vec4(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)}, 0.)).xyz); float back = pow(saturate(dot(-normalize(vViewPosition), L)), 3.); reflectedLight.directDiffuse += diffuseColor.rgb * uSunC * back * (1. - solid) * 2.4 * (.3 + .7 * al); }`);
  }; m.customProgramCacheKey = () => 'hair'; return m;
}
// shorts: they billow and flutter at the hem. Runs on top of the wet surface
export function flutter(mat, breeze) {
  const base = mat.onBeforeCompile; mat.onBeforeCompile = (s, r) => { base(s, r); Object.assign(s.uniforms, breeze.u); push(s);
    s.vertexShader = s.vertexShader.replace('#include <skinning_vertex>', `float hem = smoothstep(.05, -.20, position.y);
#include <skinning_vertex>
      { vec3 o = normalize(objectNormal + 1e-4); float w = dot(normalize(uAir + 1e-4), o), f = sin(dot(transformed, vec3(31., 23., 37.)) - uTime * 21.) + .6 * sin(dot(transformed, vec3(-47., 39., 29.)) - uTime * 33.); transformed += o * hem * (1. - .5 * uWet) * uFlap * (.0045 * f + .012 * max(w, 0.) - .003 * max(-w, 0.)) + uLag * hem * .02; }`); };
  const key = mat.customProgramCacheKey(); mat.customProgramCacheKey = () => key + 'flutter'; return mat;
}
