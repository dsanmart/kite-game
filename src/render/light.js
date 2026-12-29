// How sunlight behaves on skin and hair. Both replace the plain "bright towards the sun" rule of the standard material.
import * as THREE from '../../vendor/three.module.js';
const START = 'void RE_Direct_Physical( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ) {';
// skin: light enters, scatters and comes out a little further on. Red travels furthest, so the edge of a shadow is soft and warm, and thin parts glow
const SKIN = `
  if (gSkin > .01) { float n0 = dot(geometryNormal, directLight.direction); vec3 w = vec3(.46, .17, .08) * gSkin, s = clamp((n0 + w) / (1. + w), 0., 1.); s *= s; float hard = clamp(n0, 0., 1.);
    reflectedLight.directDiffuse += max(s - hard * hard, 0.) * vec3(1., .62, .50) * directLight.color * BRDF_Lambert(material.diffuseColor) * .85;
    float thru = pow(clamp(dot(-geometryViewDir, directLight.direction) * .5 + .5, 0., 1.), 5.) * gThin; reflectedLight.directDiffuse += directLight.color * vec3(.55, .10, .04) * thru * material.diffuseColor; }`;
// hair: every strand is a tiny glass cylinder. One pale highlight off the surface, a wider one tinted by the hair, and soft light round the lock
const HAIR = `
  { vec3 L = directLight.direction, V = geometryViewDir, N = geometryNormal, H = normalize(L + V); float nl = dot(N, L), TL = dot(gT, L), sTL = sqrt(max(0., 1. - TL * TL)), wrap = clamp(nl * .74 + .26, 0., 1.);
    reflectedLight.directDiffuse += directLight.color * BRDF_Lambert(material.diffuseColor) * wrap * (.45 + .55 * sTL) * gRoot;
    vec3 T1 = normalize(gT - N * (.10 + gShift)), T2 = normalize(gT + N * (.16 - gShift)); float a = dot(T1, H), b = dot(T2, H), s1 = pow(sqrt(max(0., 1. - a * a)), gGloss.x), s2 = pow(sqrt(max(0., 1. - b * b)), gGloss.y), vis = clamp(nl * .75 + .35, 0., 1.) * gRoot;
    reflectedLight.directSpecular += directLight.color * vis * (vec3(1., .93, .82) * s1 * gGloss.z + sqrt(max(material.diffuseColor, vec3(0.))) * s2 * .20); return; }`;
export function sunOn(s, kind) {
  const chunk = THREE.ShaderChunk.lights_physical_pars_fragment; if (!chunk.includes(START)) throw new Error('The lighting code of three.js has changed'); const vars = kind === 'hair' ? 'vec3 gT = vec3(0., 1., 0.), gGloss = vec3(90., 16., .07); float gShift = 0., gRoot = 1.;' : 'float gSkin = 0., gThin = 0.;';
  s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_pars_fragment>', vars + '\n' + chunk.replace(START, START + (kind === 'hair' ? HAIR : SKIN)));
}
// the face: four expressions stored as offsets, mixed by uFace (grin, effort, surprise, blink)
export function moveFace(s, face) { s.uniforms.uFace = face; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 _grin, _effort, _wow, _blink; uniform vec4 uFace;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += (_grin * uFace.x + _effort * uFace.y + _wow * uFace.z + _blink * uFace.w) * .04;'); }
