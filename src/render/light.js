// How sunlight behaves on skin and hair. Both replace the plain "bright towards the sun" rule of the standard material.
import * as THREE from '../../vendor/three.module.js';
const START = 'void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {';
// skin: light enters, scatters and comes out a little further on. Red travels furthest, so the edge of a shadow is soft and warm, and thin parts glow
const SKIN = `
  gShy = mix(1., smoothstep(-.98, -.25, dot(directLight.direction, geometryViewDir)), gSkin * .9);      // no glints on lips and nose with the sun behind the head
  if (gSkin > .01) { float n0 = dot(geometryNormal, directLight.direction); vec3 w = vec3(.40, .25, .17) * gSkin, s = clamp((n0 + w) / (1. + w), 0., 1.); s *= s; float hard = clamp(n0, 0., 1.);
    reflectedLight.directDiffuse += max(s - hard * hard, 0.) * vec3(1., .70, .60) * directLight.color * BRDF_Lambert(material.diffuseColor) * .85;
    float thru = pow(clamp(dot(-geometryViewDir, directLight.direction) * .5 + .5, 0., 1.), 5.) * gThin; reflectedLight.directDiffuse += directLight.color * vec3(.55, .10, .04) * thru * material.diffuseColor; }`;
// hair: every strand is a tiny glass cylinder. One pale highlight off the surface, a wider one tinted by the hair, and soft light round the lock
const HAIR = `
  { vec3 L = directLight.direction, V = geometryViewDir, N = geometryNormal, H = normalize(L + V); float nl = dot(N, L), TL = dot(gT, L), sTL = sqrt(max(0., 1. - TL * TL)), wrap = clamp(nl * (1. - gWrap) + gWrap, 0., 1.) * mix(1., mix(.45, 1., smoothstep(-.9, .15, dot(L, V))), gCalm);
    reflectedLight.directDiffuse += directLight.color * BRDF_Lambert(material.diffuseColor) * wrap * mix(1., sTL, gAxis) * gRoot;
    vec3 T1 = normalize(gT - N * (.10 + gShift)), T2 = normalize(gT + N * (.16 - gShift)); float a = dot(T1, H), b = dot(T2, H), s1 = pow(sqrt(max(0., 1. - a * a)), gGloss.x), s2 = pow(sqrt(max(0., 1. - b * b)), gGloss.y), vis = clamp(nl * .75 + .35, 0., 1.) * gRoot * mix(1., smoothstep(-.95, .05, dot(L, V)), gCalm);   // gCalm: no glitter with the sun behind the head
   
    reflectedLight.directSpecular += directLight.color * vis * (vec3(1., .93, .82) * s1 * gGloss.z + sqrt(max(material.diffuseColor, vec3(0.))) * s2 * mix(.20, .07, gCalm)); return; }`;
export function sunOn(s, kind) {      // hair is a Lambert material: it needs none of the mirror sums of the standard one
  const hair = kind === 'hair', part = hair ? 'lights_lambert_pars_fragment' : 'lights_physical_pars_fragment', head = hair ? START.replaceAll('Physical', 'Lambert') : START, chunk = THREE.ShaderChunk[part]; if (!chunk.includes(head)) throw new Error('The lighting code of three.js has changed'); const vars = hair ? 'vec3 gT = vec3(0., 1., 0.), gGloss = vec3(90., 16., .07); float gShift = 0., gRoot = 1., gWrap = .26, gAxis = .55, gCalm = 0.;' : 'float gSkin = 0., gThin = 0., gShy = 1.;';
  s.fragmentShader = s.fragmentShader.replace(`#include <${part}>`, vars + '\n' + chunk.replace(head, head + (hair ? HAIR : SKIN)));
}
// the face: expressions stored as offsets, mixed by uFace (smile, effort, surprise, blink), and the jaw for speech. lit: also turn the surface, so folds and cheeks catch the light
export function moveFace(s, face, lit) {
  s.uniforms.uFace = face.mix; s.uniforms.uJaw = face.jaw; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec3 _grin, _effort, _wow, _jaw, _blink${lit ? ', _grinn, _effortn, _wown, _jawn, _blinkn' : ''}; uniform vec4 uFace; uniform float uJaw;`)
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += (_grin * uFace.x + _effort * uFace.y + _wow * uFace.z + _jaw * uJaw + _blink * uFace.w) * .02;');
  if (lit) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = normalize(objectNormal + _grinn * uFace.x + _effortn * uFace.y + _wown * uFace.z + _jawn * uJaw + _blinkn * uFace.w);');
}
// eyes and teeth are one mesh. uv says where on the eyeball a point is (iris about .43 of the radius), and uGaze turns the ball. 20 and up are teeth: which tooth, how far from its edge (2 more for the lower row); 50 is the tongue. The lower row is folded away: behind that lip it only ever showed as a clenched or broken edge
export function eyeSurface(face) {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .30, clearcoat: 1, clearcoatRoughness: .05 }); m.customProgramCacheKey = () => 'eyes5';
  m.onBeforeCompile = s => { moveFace(s, face); s.uniforms.uGaze = face.gaze; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vEye;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEye = vec2(uv.x, 1. - uv.y); if (vEye.x > 40.) transformed -= vec3(0., .0062, .0062); else if (vEye.x > 8. && vEye.y > 1.5) transformed = vec3(0., .742, .100);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vEye; uniform vec4 uFace; uniform float uJaw; uniform vec2 uGaze;').replace('#include <color_fragment>', `#include <color_fragment>
      float mouth = step(8., vEye.x); vec2 q = vEye; if (mouth < .5) { float z0 = sqrt(max(0., 1. - dot(q, q))); vec3 b = vec3(q, z0); float cx = cos(uGaze.x), sx = sin(uGaze.x), cy = cos(uGaze.y), sy = sin(uGaze.y); b = vec3(b.x * cx - b.z * sx, b.y, b.x * sx + b.z * cx); b = vec3(b.x, b.y * cy - b.z * sy, b.y * sy + b.z * cy); q = b.z > 0. ? b.xy : vec2(1.); }
      float er = length(q), ea = atan(q.y, q.x);
      if (mouth < .5) { float fib = .5 + .28 * sin(ea * 23. + sin(ea * 7.) * 2.) + .22 * sin(ea * 41. + er * 9.); vec3 ir = mix(vec3(.10, .062, .030), vec3(.060, .085, .075), smoothstep(.20, .34, er)) * (.6 + .8 * fib); ir *= 1. - .75 * smoothstep(.35, .43, er); ir = mix(vec3(.004), ir, smoothstep(.155, .185, er));
        vec3 white = mix(vec3(.43, .385, .345), vec3(.32, .20, .165), smoothstep(.62, 1.05, abs(vEye.x))); diffuseColor.rgb = mix(ir, white, smoothstep(.41, .46, er)) * mix(.34, 1., smoothstep(.36, .02, vEye.y)); }
      else if (vEye.x < 40.) { float low = step(1.5, vEye.y), ht = vEye.y - 2. * low, f = fract(vEye.x), gap = smoothstep(.0, .13, min(f, 1. - f)), gum = smoothstep(-.03, .06, ht - .80 + .10 * pow(abs(f * 2. - 1.), 2.)), back = smoothstep(1.2, 4.2, abs(vEye.x - 20.)); vec3 enamel = mix(vec3(.92, .79, .665), vec3(.62, .50, .40), smoothstep(.25, .95, ht)) * mix(.80, 1., gap) * mix(1., .52, smoothstep(.30, .85, ht)) * mix(1., .38, back); diffuseColor.rgb = mix(enamel, vec3(.20, .062, .052), gum) * vColor.r * (.42 + .30 * clamp(uJaw + uFace.z + .6 * uFace.x, 0., 1.)); }
      else diffuseColor.rgb *= .45;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .62, mouth);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1. - mouth; material.specularColor *= 1. - .7 * mouth;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectDiffuse *= mix(vec3(.75), vec3(1.45, 1.10, .86), mouth); reflectedLight.indirectSpecular *= mix(.45, .10, mouth);'); }; return m;
}
