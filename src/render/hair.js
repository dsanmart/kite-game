// Hair and loose cloth: both are bent by the wind you ride into, by your own movement and by gravity when you are upside down.
import * as THREE from '../../vendor/three.module.js';
import { SUN, SKY } from './common.js';
import { sunOn, moveFace } from './light.js';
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
const BLOND = { value: [new V3(.19, .105, .055), new V3(.42, .235, .115), new V3(.78, .50, .25), new V3(1., .74, .45)] };
const push = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uAir, uLag, uDown, uHead, uHips; uniform float uTime, uFlap, uWet;'); };
export function hairMaterial(tex, breeze, wet, face = null, tone = null) {      // face: eyebrows and beard, which move with the expression. tone: root, middle and two end colours
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .55, side: THREE.DoubleSide, alphaTest: .36, alphaToCoverage: true, specularIntensity: .22, envMapIntensity: .8 });
  m.userData.crown = { value: new V3() };   // top of the head in the model, where the hair grows out from
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, breeze.u, { uWet: wet, uHair: { value: tex }, uSunC: SKY.uSunC }); push(s); sunOn(s, 'hair'); if (face) moveFace(s, face); s.uniforms.uTone = tone || BLOND; s.uniforms.uCrown = m.userData.crown;
    s.vertexShader = s.vertexShader.replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\nvarying vec3 vHair, vTan, vScalp; varying float vIn; uniform vec3 uCrown;').replace('#include <skinning_vertex>', `#include <skinning_vertex>
      { float along = 1. - uv.y, soft = max(uv1.x, 0.) * .25, sd = uv1.y * 61.; vScalp = position - uCrown; vHair = vec3(uv.x, along, uv1.x < 0. ? -1. : uv1.y); vec3 rel = transformed - uHead - vec3(0., .02, 0.), o = normalize(rel); vIn = ${face ? '1.' : 'smoothstep(.092, .124, length(rel * vec3(1.12, .92, 1.)))'};
        // locks that hang together move together; the finest ones shiver on their own
        float g = floor(uv1.y * 40.) * .7, a = sin(uTime * 7.3 + g + along * 2.6) * .42 + sin(uTime * 13.1 + sd * .35 + along * 5.) * .22 + sin(uTime * 23. + sd + along * 9.) * .10, b = sin(uTime * 9.1 + g * 1.7 + along * 3.4) * .8 + sin(uTime * 17. + sd) * .2; vec3 side = normalize(cross(uAir + vec3(.001, .002, 0.), vec3(0., 1., 0.)));
        vec3 d = (uAir * (.92 + .34 * a) + side * b * .24 * uFlap + vec3(0., a * .20, 0.) * uFlap) * (1. - .5 * uWet) + uLag + uDown; float in_ = dot(d, o); if (in_ < 0.) d -= o * in_ * .92; transformed += d * soft;
        vTan = normalMatrix * normalize(objectNormal + 1e-4); vNormal = normalize(normalMatrix * o); }`);   // the model keeps the strand direction where the normal would be
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHair, vTan, vScalp; varying float vIn; uniform sampler2D uHair; uniform vec3 uTone[4]; uniform float uWet; uniform vec3 uSunC;').replace('#include <map_fragment>', `
      vec3 hx = texture2D(uHair, vec2(vHair.x, vHair.y)).rgb; float solid = step(vHair.z, -.5); 
      // under the locks: short combed hair, growing out from the crown
      if (solid > .5) { float r = length(vScalp.xz) + max(0., -vScalp.y) * .8, an = atan(vScalp.x, vScalp.z + .02) + r * 3.; vec2 q = vec2(an * 1.1, r * 3.5); vec3 a = textureGrad(uHair, vec2(fract(q.x), .30 + .4 * fract(r * 6. + sin(an * 9.) * .3)), vec2(dFdx(vScalp.x) * 9., 0.), vec2(0., dFdy(vScalp.y) * 3.)).rgb, b2 = textureGrad(uHair, vec2(fract(q.x * 2.3 + .4), .5), vec2(dFdx(vScalp.z) * 20., 0.), vec2(0.)).rgb; hx = vec3(1., clamp(.16 + .62 * a.r * a.g + .42 * b2.r * b2.g, 0., 1.), a.b); } float al = solid > .5 ? .06 : vHair.y, own = fract(vHair.z * 7.31); diffuseColor.a = max(solid, hx.r);
      // dark at the root, sun-bleached at the ends, and no two locks alike
      vec3 hc = mix(uTone[0], uTone[1], smoothstep(.0, .22, al)); hc = mix(hc, mix(uTone[2], uTone[3], own), smoothstep(.12, .90, al + (hx.b - .5) * .75 + (own - .5) * .28)); hc *= .48 + .84 * hx.g; if (solid < .5) diffuseColor.a *= smoothstep(.0, .06, al - hx.b * .20); if (solid > .5) hc = mix(uTone[0], mix(uTone[1], uTone[2], .75), clamp(hx.g * 1.5 - .1, 0., 1.)) * 1.15;
      ${face ? 'hc = vec3(.13, .075, .040);' : ''} diffuseColor.rgb = hc * mix(1., .42, uWet);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .30, uWet * .7) + .3 * (1. - smoothstep(.05, .35, al));')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
      gT = normalize(vTan); normal = normalize(normal - gT * dot(normal, gT) * .8);
      vec3 across = normalize(cross(gT, normal)); normal = normalize(normal + across * ((hx.g - .55) * 1.5 + (own - .5) * .9) * (1. - solid) * smoothstep(.02, .30, al)); gShift = (hx.b - .5) * .22 + (own - .5) * .12; gRoot = solid > .5 ? 1. : mix(.40, 1., vIn) * mix(.62, 1., smoothstep(.0, .30, al)); gGloss = mix(vec3(80., 13., .105), vec3(170., 30., .24), uWet); gGloss.z *= mix(.22, 1., smoothstep(.02, .30, max(hc.r, hc.g)));`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n reflectedLight.indirectDiffuse *= vec3(1.55, 1.04, .66) * mix(.55, 1.15, gRoot); reflectedLight.indirectSpecular *= vec3(.9, .76, .58) * gRoot;
        { vec3 U = (viewMatrix * vec4(0., 1., 0., 0.)).xyz, Hs = normalize(U + normalize(vViewPosition)); float ts = dot(gT, Hs), sky = pow(max(0., 1. - ts * ts), mix(9., 20., uWet)); reflectedLight.indirectSpecular += vec3(.50, .54, .58) * sqrt(diffuseColor.rgb) * sky * gRoot * (.10 + .16 * uWet) * hx.g * 2. * smoothstep(.10, .42, al) * (1. - solid); }
        { vec3 L = normalize((viewMatrix * vec4(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)}, 0.)).xyz); float back = pow(saturate(dot(-normalize(vViewPosition), L)), 5.); reflectedLight.directDiffuse += sqrt(diffuseColor.rgb) * diffuseColor.rgb * uSunC * back * (1. - solid) * 3.2 * (.2 + .8 * al) * vIn; }`);
  }; m.customProgramCacheKey = () => 'hair' + (face ? 'face' : ''); return m;
}
// shorts: they billow and flutter at the hem. Runs on top of the wet surface
export function flutter(mat, breeze) {
  const base = mat.onBeforeCompile; mat.onBeforeCompile = (s, r) => { base(s, r); Object.assign(s.uniforms, breeze.u); push(s);
    s.vertexShader = s.vertexShader.replace('#include <skinning_vertex>', `float hem = smoothstep(.05, -.20, position.y);
#include <skinning_vertex>
      { vec3 o = normalize(objectNormal + 1e-4); float w = dot(normalize(uAir + 1e-4), o), f = sin(dot(transformed, vec3(31., 23., 37.)) - uTime * 21.) + .6 * sin(dot(transformed, vec3(-47., 39., 29.)) - uTime * 33.); transformed += o * hem * (1. - .5 * uWet) * uFlap * (.0045 * f + .012 * max(w, 0.) - .003 * max(-w, 0.)) + uLag * hem * .02; }`); };
  const key = mat.customProgramCacheKey(); mat.customProgramCacheKey = () => key + 'flutter'; return mat;
}
