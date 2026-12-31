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
// bleached by the sun: a darker root, then two end colours. The same blond on the beach, on the water and in the air
const BLOND = { value: [new V3(.088, .060, .035), new V3(.184, .130, .082), new V3(.286, .214, .146), new V3(.458, .372, .268)] };
const push = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uAir, uLag, uDown, uHead, uHips; uniform float uTime, uFlap, uWet;'); };
// drawn from the outside in, the short hair under the locks last: what lies underneath is then hidden before it is worked out. A lock is 14 triangles
export function sortHair(g) {
  if (g.userData.sorted) return g.userData.sorted; const a = g.index.array, u = g.attributes.uv1, cap = [], locks = []; for (let i = 0; i < a.length;) if (u.getX(a[i]) < 0) { cap.push(a[i], a[i + 1], a[i + 2]); i += 3; } else { let h = 0; for (let k = 0; k < 42; k++) h += u.getX(a[i + k]) * 32767 % 256; locks.push([h, i]); i += 42; }
  locks.sort((p, q) => q[0] - p[0]); const set = L => { const o = []; for (const [, i] of L) for (let k = 0; k < 42; k++) o.push(a[i + k]); const n = o.length; for (const i of cap) o.push(i); return [new THREE.BufferAttribute(new a.constructor(o), 1), n, cap.length]; }; return g.userData.sorted = { all: set(locks), thin: set(locks.filter((_, i) => i % 5 < 3)) };
}
// how far a point on the head lies above the edge of the cap or the helmet
const RIM = `(uHat < 1.5 ? position.y - HC.y - .013 + .035 * (-position.z - HC.x) : position.y - HC.y + .006 - mix(mix(-.073, .012, smoothstep(.25, .55, (HC.x + position.z) / HC.z)), -.053, smoothstep(-.35, -.9, (HC.x + position.z) / HC.z)))`;
export function hairMaterial(tex, breeze, wet, tone = null, hat = null) {      // tone: root, middle and two end colours. hat: 0 nothing, 1 cap, 2 helmet
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, alphaTest: .36, alphaToCoverage: true, envMapIntensity: .8 });
  m.userData.shell = { value: new V3(-.056, .832, .121) };   // the helmet: how far back its middle lies, its height, half its length
  m.userData.crown = { value: new V3() };   // top of the head in the model, where the hair grows out from
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, breeze.u, { uWet: wet, uHair: { value: tex }, uSunC: SKY.uSunC }); push(s); sunOn(s, 'hair'); s.uniforms.uTone = tone || BLOND; if (hat) { s.uniforms.uHat = hat; s.uniforms.HC = m.userData.shell; } s.uniforms.uCrown = m.userData.crown;
    s.vertexShader = s.vertexShader.replace('#include <uv_pars_vertex>', `#include <uv_pars_vertex>\n#ifndef USE_UV1\nattribute vec2 uv1;\n#endif\nvarying vec3 vHair, vTan, vScalp; varying float vIn; uniform vec3 uCrown;${hat ? ' varying float vRim; uniform float uHat; uniform vec3 HC;' : ''}`).replace('#include <skinning_vertex>', `${hat ? '// under a hat the locks come out close to the head\n{ vec2 q = (transformed.xz + vec2(0., HC.x)) / vec2(.081, HC.z - .014); float r = length(q), y = ' + RIM + '; if (uHat > .5 && r > 1.) transformed.xz = q / r * (1. + (r - 1.) * mix(.55, .04, smoothstep(-.10, -.004, y))) * vec2(.081, HC.z - .014) - vec2(0., HC.x); }' : ''}
#include <skinning_vertex>
      { float along = 1. - uv.y, ${tone ? 'soft = max(uv1.x, 0.) * .25' : 'pk = max(uv1.x, 0.) * 32767., high = (mod(pk, 256.) - 5.) / 244. * .080 * step(0., uv1.x), soft = floor(pk / 256.) / 600.'}, sd = uv1.y * 61.; vScalp = position - uCrown; vHair = vec3(uv.x, along, uv1.x < 0. ? -1. : uv1.y); vec3 rel = transformed - uHead - vec3(0., .02, 0.); { vec3 hu = uDown / .75 + vec3(0., 1., 0.); rel -= hu * min(0., dot(rel, hu)) * .8; } vec3 o = normalize(rel); vIn = ${!tone ? 'mix(.12, 1., max(smoothstep(.001, .022, high), .85 * along))' : 'smoothstep(.092, .124, length(rel * vec3(1.12, .92, 1.)))'};
        ${hat ? 'vRim = uHat < .5 ? -1. : ' + RIM + '; soft *= 1. - step(.5, uHat) * (.45 + .50 * smoothstep(-.12, -.01, vRim));' : ''}
        // locks that hang together move together; the finest ones shiver on their own
        float g = floor(uv1.y * 40.) * .7, a = sin(uTime * 7.3 + g + along * 2.6) * .42 + sin(uTime * 13.1 + sd * .35 + along * 5.) * .22 + sin(uTime * 23. + sd + along * 9.) * .10, b = sin(uTime * 9.1 + g * 1.7 + along * 3.4) * .8 + sin(uTime * 17. + sd) * .2; vec3 side = normalize(cross(uAir + vec3(.001, .002, 0.), vec3(0., 1., 0.)));
        vec3 d = (uAir * (${tone ? '.92 + .34' : '.48 + .28'} * a) + side * b * .24 * uFlap + vec3(0., a * .20${tone ? '' : ' - .22'}, 0.) * uFlap) * (1. - ${tone ? '.5' : '.85'} * uWet) + uLag + uDown; float in_ = dot(d, o); if (in_ < 0.) d -= o * in_ * ${tone ? '.92' : '1.25'}; transformed += d * soft;
        ${tone ? '' : '{ float id = floor(uv1.y * 40.), n1 = fract(sin(id * 12.9898) * 43758.5), n2 = fract(sin(id * 78.233 + 4.) * 24634.6); transformed -= o * high * smoothstep(.15, 1., uWet) * (.14 + .26 * n1 - .12 * n2 * along); vec3 up_ = normalize(mat3(boneMatX) * vec3(0., 1., -.4)); up_ -= o * dot(up_, o) * 1.15; transformed += up_ * along * along * .085 * smoothstep(.25, 1., uWet) * smoothstep(.02, .07, vScalp.z) * smoothstep(.05, -.02, abs(vScalp.x) - .03) * step(0., uv1.x); transformed += side * (n2 - .5) * .020 * uWet * along * step(0., uv1.x); transformed += (o * (n1 - .35) * .013 + side * (n2 - .5) * .014) * smoothstep(.0, .3, uWet) * along * along * step(0., uv1.x); }'}      // wet hair lies down, goes back from the face and sticks together in strands
        ${tone ? '' : '{ vec3 to = cameraPosition - uHead; if (dot(transformed - uHead, normalize(to)) < -.050 && length(cross(transformed - uHead, normalize(to))) < .045) transformed = uHead; }      // hidden behind the head: folded away'}
        vTan = normalMatrix * normalize(objectNormal + 1e-4); vNormal = normalize(normalMatrix * o); }`);   // the model keeps the strand direction where the normal would be
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vHair, vTan, vScalp; varying float vIn;${hat ? ' varying float vRim;' : ''} uniform sampler2D uHair; uniform vec3 uTone[4]; uniform float uWet; uniform vec3 uSunC;`).replace('#include <map_fragment>', `${hat ? 'if (vRim > 0.) discard;' : ''}
      float cl = .5, veil = 0.; vec2 uv0 = vHair.xy; vec3 hx = texture2D(uHair, uv0).rgb; float solid = step(vHair.z, -.5); 
      // under the locks: short combed hair, growing out from the crown
      if (solid > .5) { float r = length(vScalp.xz) + max(0., -vScalp.y) * .8, an = atan(vScalp.x, vScalp.z + .02) + r * 3.; vec2 q = vec2(an * 1.1, r * 3.5); vec3 a = textureGrad(uHair, vec2(fract(q.x), .30 + .4 * fract(r * 6. + sin(an * 9.) * .3)), vec2(dFdx(vScalp.x) * 9., 0.), vec2(0., dFdy(vScalp.y) * 3.)).rgb, b2 = textureGrad(uHair, vec2(fract(q.x * 2.3 + .4), .5), vec2(dFdx(vScalp.z) * 20., 0.), vec2(0.)).rgb; hx = vec3(1., clamp(.16 + .62 * a.r * a.g + .42 * b2.r * b2.g, 0., 1.), a.b); } float al = solid > .5 ? .06 : vHair.y${tone ? '' : ' * 1.25'}, own = fract(vHair.z * 7.31); { vec2 tx = vec2(dFdx(uv0.x), dFdy(uv0.x)) * 1024.; float far = log2(max(length(tx), 1e-3)); veil = (1. - solid) * smoothstep(.2, 2.2, far); hx.r *= 1. + .17 * clamp(far, 0., 3.); } ${tone ? '' : 'hx.r *= 1. - .38 * uWet * smoothstep(.45, 1., vHair.y) * smoothstep(.40, .70, abs(fract(vHair.x * 12.) - .5) * 2.);'} diffuseColor.a = max(solid, min(hx.r, 1.));   // far away the strands of a lock blur into each other: keep it as full as it is up close
      // dark at the root, sun-bleached at the ends, and no two locks alike
      vec3 hc = mix(uTone[0], uTone[1], smoothstep(.0, .22, al)); hc = mix(hc, mix(uTone[2], uTone[3], ${tone ? 'own' : '.36 + .50 * own'}), smoothstep(${tone ? '.12, .90' : '.16, .82'}, al + (hx.b - .5) * ${tone ? '.75' : '.45'} + (own - .5) * ${tone ? '.28' : '.26'})); hc *= ${tone ? '.48 + .84' : '.56 + .72'} * hx.g;${tone ? '' : ' hc *= .88 + .24 * fract(vHair.z * 331.);'} if (solid < .5) diffuseColor.a *= smoothstep(.0, ${tone ? '.06' : '.09'}, al - hx.b * .20); if (solid > .5) hc = mix(uTone[0], mix(uTone[1], uTone[2], .75), clamp(hx.g * 1.5 - .1, 0., 1.)) * ${tone ? '1.15' : 'mix(.74, .86, uWet)'};
      ${tone ? '' : 'cl = fract(sin(floor(vHair.z * 40.) * 12.9898) * 43758.5); hc *= mix(.90, 1.06, smoothstep(-.105, -.015, vScalp.y)) * mix(.88, 1.03, vIn); if (solid < .5) hc *= mix(.80 + .40 * cl, .66 + .52 * cl, smoothstep(.0, .8, uWet)) * (1. - .26 * smoothstep(.05, .7, uWet) * smoothstep(.60, .95, abs(fract(vHair.x * 4.) - .5) * 2.));'}       // the sun bleaches the top, not the nape and the sides
       diffuseColor.rgb = hc * mix(1., ${tone ? '.55' : '.86'}, uWet);`)
      .replace('#include <alphatest_fragment>', `#ifdef ALPHA_TO_COVERAGE
      // close by every strand has a clear edge. Further away a lock is a soft veil: as much of a pixel is covered as there is hair in it, so its end thins out instead of breaking into pieces
      { float a = diffuseColor.a, sharp = smoothstep(alphaTest, alphaTest + max(fwidth(a), .001), a); diffuseColor.a = mix(sharp, saturate(a * 1.18 - .04), veil); if (diffuseColor.a < .04) discard; }
      #else
      if (diffuseColor.a < alphaTest) discard;
      #endif`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);')
      .replace('#include <lights_lambert_fragment>', `#include <lights_lambert_fragment>
      gT = normalize(vTan); normal = normalize(normal - gT * dot(normal, gT) * .8);
      vec3 across = normalize(cross(gT, normal)); normal = normalize(normal + across * ((hx.g - .55) * 1.5 + (own - .5) * ${tone ? '.9' : '.22'}) * (1. - solid) * smoothstep(.02, .30, al)); ${tone ? '' : 'gWrap = .56; gAxis = .20; gCalm = 1.; '}gShift = (hx.b - .5) * .22 + (own - .5) * ${tone ? '.12' : '.05'}; gRoot = solid > .5 ? 1. : mix(${tone ? '.40' : '.74'}, 1., vIn) * mix(${tone ? '.62' : '.80'}, 1., smoothstep(.0, .30, al)); gGloss = mix(vec3(80., 13., ${tone ? '.105' : '.045'}), vec3(170., 30., ${tone ? '.24' : '.34 * smoothstep(.35, .9, cl)'}), uWet); gGloss.z *= mix(.22, 1., smoothstep(.02, .30, max(hc.r, hc.g)));`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n reflectedLight.indirectDiffuse *= ${tone ? 'vec3(1.55, 1.04, .66)' : 'vec3(2.75, 2.24, 1.82)'} * mix(${tone ? '.55' : '.72'}, 1.15, gRoot);${tone ? '' : '      // light goes right through fair hair: its shaded side stays blond'}
        { vec3 U = (viewMatrix * vec4(0., 1., 0., 0.)).xyz, Hs = normalize(U + normalize(vViewPosition)); float ts = dot(gT, Hs), sky = pow(max(0., 1. - ts * ts), mix(9., 20., uWet)); reflectedLight.indirectSpecular += vec3(.50, .54, .58) * sqrt(diffuseColor.rgb) * sky * gRoot * ${'(.10 + ' + (tone ? '.16' : '.75 * smoothstep(.4, .9, cl)') + ' * uWet)'} * hx.g * 2. * smoothstep(.10, .42, al) * (1. - solid); }
        { vec3 L = normalize((viewMatrix * vec4(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)}, 0.)).xyz); float back = pow(saturate(dot(-normalize(vViewPosition), L)), 5.); reflectedLight.directDiffuse += sqrt(diffuseColor.rgb) * diffuseColor.rgb * uSunC * back * (1. - solid) * ${tone ? '3.2' : '.06'} * (.2 + .8 * al) * vIn; }`)
      .replace('#include <opaque_fragment>', 'outgoingLight += reflectedLight.directSpecular + reflectedLight.indirectSpecular;\n#include <opaque_fragment>');
  }; m.customProgramCacheKey = () => 'hair' + (tone ? 'tone' : '') + (hat ? 'hat' : ''); return m;
}
// the short dark hair under the locks. It only shows in the gaps, so it is drawn last and plainly. Under a hat it is folded away
export function shellMaterial(hat, shell) {
  const m = new THREE.MeshLambertMaterial({ color: new THREE.Color(.125, .088, .052) }); m.onBeforeCompile = s => { s.uniforms.uHat = hat; s.uniforms.HC = shell;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uHat; uniform vec3 HC;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(position - vec3(0., HC.y, -HC.x));').replace('#include <begin_vertex>', `#include <begin_vertex>\nif (uHat > .5 && ${RIM} > -.004) transformed = vec3(0., HC.y, -HC.x);`); };
  m.customProgramCacheKey = () => 'shell'; return m;
}
// eyebrows, lashes and beard: thousands of hairs thinner than a pixel, so they get the plainest light there is. They move with the expression
export function bristleMaterial(face, wet) {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }); m.onBeforeCompile = s => { moveFace(s, face); s.uniforms.uWet = wet;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint; uniform float uWet;').replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(position - vec3(0., .80, .02));').replace('#include <begin_vertex>', `#include <begin_vertex>
      vTint = (uv.x > .5 ? vec3(.056, .038, .025) : uv.x > .3 ? vec3(.010, .007, .006) : mix(vec3(.040, .028, .019), uv.x > .15 ? vec3(.270, .176, .102) : vec3(.092, .064, .041), 1. - uv.y)) * mix(1., .78, uWet);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTint;').replace('#include <map_fragment>', 'diffuseColor.rgb = vTint;').replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;'); };
  m.customProgramCacheKey = () => 'bristle'; return m;
}
// the fine hair on arms and chest: bleached, and bright where the sun comes from the side
export function fuzzMaterial(wet) {
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(.62, .43, .26), roughness: .5, side: THREE.DoubleSide }); m.onBeforeCompile = s => { s.uniforms.uWet = wet;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTan;').replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\nvTan = transformedNormal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTan; uniform float uWet;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nvec3 T = normalize(vTan), Vw = normalize(vViewPosition); normal = normalize(Vw - T * dot(T, Vw));').replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS > 0\n{ vec3 Hh = normalize(directionalLights[0].direction + Vw); float q = dot(T, Hh), g = pow(max(0., 1. - q * q), 22.), rim = pow(saturate(1. - dot(Vw, directionalLights[0].direction)), 2.); reflectedLight.directSpecular += reflectedLight.directDiffuse * (g * 1.6 + rim * .9); }\n#endif\nreflectedLight.directDiffuse *= 1. - .4 * uWet;`); };
  m.customProgramCacheKey = () => 'fuzz'; return m;
}
// shorts: they billow and flutter at the hem. Runs on top of the wet surface
export function flutter(mat, breeze) {
  const base = mat.onBeforeCompile; mat.onBeforeCompile = (s, r) => { base(s, r); Object.assign(s.uniforms, breeze.u); push(s);
    s.vertexShader = s.vertexShader.replace('#include <skinning_vertex>', `float hem = smoothstep(.05, -.20, position.y);
#include <skinning_vertex>
      { vec3 o = normalize(objectNormal + 1e-4); float w = dot(normalize(uAir + 1e-4), o), f = sin(dot(transformed, vec3(31., 23., 37.)) - uTime * 21.) + .6 * sin(dot(transformed, vec3(-47., 39., 29.)) - uTime * 33.); transformed += o * hem * (1. - .5 * uWet) * uFlap * (.0045 * f + .012 * max(w, 0.) - .003 * max(-w, 0.)) + uLag * hem * .02; }`); };
  const key = mat.customProgramCacheKey(); mat.customProgramCacheKey = () => key + 'flutter'; return mat;
}
