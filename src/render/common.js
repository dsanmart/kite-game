// GLSL shared by everything that needs the sky, the sun or the big waves.
import * as THREE from '../../vendor/three.module.js';
import { SPOT, BAR } from '../sim/spot.js';
export const SUN = new THREE.Vector3(...SPOT.sun).normalize();
// a number the way GLSL wants it
export const fl = x => { const s = String(+(+x).toFixed(8)); return /[.e]/.test(s) ? s : s + '.'; }, v3 = a => `vec3(${a.map(fl).join(', ')})`;
export const SUN_COLOR = new THREE.Color(1.0, .80, .56);
// shared by every material the sky lights: change these and the whole scene follows
export const SKY = { uSky: { value: null }, uSunC: { value: new THREE.Vector3(1, .80, .56) }, uDay: { value: 1 } };
// photos of the ground, shared by the hills, the beach and the wood. Until they arrive: plain grey, which changes nothing
const grey = (() => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1); t.needsUpdate = true; return t; })();
export const PHOTO = { uHillH: { value: grey }, uHillN: { value: grey }, uHillC: { value: grey }, uSand: { value: grey }, uGrass: { value: grey }, uWood: { value: grey }, uThatch: { value: grey } };
export function setPhotos(T) { for (const [u, n, wrap] of [['uHillH', 'hills', 0], ['uHillN', 'hills_normal', 1], ['uHillC', 'hills_low', 1], ['uHillC', 'hills_color', 1], ['uSand', 'sand', 2], ['uGrass', 'grass', 2], ['uWood', 'wood', 2], ['uThatch', 'thatch', 2]]) { const t = T[n]; if (!t) continue; if (!t.userData.set) { t.userData.set = 1; t.wrapS = THREE.RepeatWrapping; t.wrapT = wrap === 2 ? THREE.RepeatWrapping : THREE.MirroredRepeatWrapping; if (!wrap) { t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; } t.needsUpdate = true; } PHOTO[u].value = t; } }
// shader text for the spot you are at. aim() writes it again after setSpot; whoever builds a material reads it then
export let skyGLSL, shoreGLSL; export function aim() { SUN.set(...SPOT.sun).normalize(); skyGLSL = skyText(); shoreGLSL = shoreText(); }
const skyText = () => /* glsl */`
uniform sampler2D uSky; uniform vec3 uSunC; uniform float uDay;
#define SUNC uSunC
const vec3 SUN = vec3(${SUN.x.toFixed(5)}, ${SUN.y.toFixed(5)}, ${SUN.z.toFixed(5)});
vec3 skyLod(vec3 d, float lod){ float el = asin(clamp(d.y, 0., 1.)); vec2 uv = vec2(atan(d.z, d.x) * .15915494 + .5, sqrt(el * .63661977)); vec3 c = textureLod(uSky, uv, lod).rgb; return c * c * 4.; }
vec3 hazeColor(vec3 d){ vec3 h = normalize(vec3(d.x, .035, d.z)); return skyLod(h, 5.5); }
vec3 applyHaze(vec3 c, vec3 d, float dist, float dens){ float f = 1. - exp(-dist * dens); return mix(c, hazeColor(d), f); }`;
// waves: 12 vec4 (dx*k, dz*k, amplitude, phase speed) + (q, phase)
export const NW = 12;
export const waveGLSL = /* glsl */`
uniform vec4 uWa[${NW}]; uniform vec2 uWb[${NW}]; uniform float uTime;
// displaced position of grid point g; cut = shortest wavelength the mesh can carry here
vec3 waveDisp(vec2 g, float cut){ vec3 p = vec3(g.x, 0., g.y); for (int i = 0; i < ${NW}; i++){ vec4 w = uWa[i]; float k = length(w.xy); float f = dot(w.xy, g) - w.w * uTime + uWb[i].y; float a = w.z * smoothstep(cut * .7, cut * 1.6, 6.2832 / k); vec2 d = w.xy / k; float s = sin(f), c = cos(f); p.xz -= uWb[i].x * a * d * s; p.y += a * c; } return p; }
// slope (dh/dx, dh/dz), Jacobian and height at grid point g
vec4 waveSurf(vec2 g){ vec2 n = vec2(0.); float ny = 1., h = 0., jx = 1., jz = 1., jxz = 0.; for (int i = 0; i < ${NW}; i++){ vec4 w = uWa[i]; float k = length(w.xy); float f = dot(w.xy, g) - w.w * uTime + uWb[i].y; vec2 d = w.xy / k; float s = sin(f), c = cos(f), wa = k * w.z, q = uWb[i].x * wa * c; n += d * wa * s; ny -= q; h += w.z * c; jx -= q * d.x * d.x; jz -= q * d.y * d.y; jxz -= q * d.x * d.y; } return vec4(-n / max(ny, .15), jx * jz - jxz * jxz, h); }`;
export function waveUniforms() { return { uWa: { value: Array.from({ length: NW }, () => new THREE.Vector4()) }, uWb: { value: Array.from({ length: NW }, () => new THREE.Vector2()) }, uTime: { value: 0 } }; }
export function setWaves(u, waves) { waves.list.forEach((w, i) => { u.uWa.value[i].set(w.dx * w.k, w.dz * w.k, w.a, w.w); u.uWb.value[i].set(w.q, w.p); }); }
// what the board does to the surface. uWk: tail (x, z) and direction of travel, uWs: strength and side. a = metres behind, l = metres out to the side
export const wakeGLSL = /* glsl */`
uniform vec4 uWk; uniform vec2 uWs;
float wake(vec2 g){ vec2 d = g - uWk.xy; float a = -dot(d, uWk.zw), l = dot(d, vec2(-uWk.w, uWk.z)) * uWs.y; if (a < -.75 || a > 11. || abs(l) > 4.) return 0.; float b = smoothstep(-.75, .15, a) * exp(-max(a, 0.) / 2.4) * smoothstep(11., 7., a); a = max(a, 0.); float w = l - .34 - .10 * a; return uWs.x * b * (.17 * exp(-w * w / (.030 + .02 * a)) - .13 * exp(-l * l / .055) + .05 * exp(-(l + .42 + .08 * a) * (l + .42 + .08 * a) / .03)); }`;
// seabed / beach profile along +X (the shore is downwind). Used by water, terrain and game rules.
export { shoreLine, PERIOD } from '../sim/spot.js';
const shoreText = () => /* glsl */`
float shoreLine(float z){ return ${SPOT.shore.base.toFixed(1)}${SPOT.shore.bends.map(([a, k, p]) => ` + ${fl(a)} * sin(z * ${fl(k)}${p ? ' + ' + fl(p) : ''})`).join('')}; }
${SPOT.isle ? (I => `float isleAt(vec2 p){ float c = 170. + ${fl(I.o)} + 1024. * floor((p.y - 170. - ${fl(I.o)}) / 1024. + .5), u = (p.y - c) / ${fl(I.long)}, v = (shoreLine(c) - ${fl(I.d)} - p.x) / ${fl(I.wide)}, a = atan(v, u), q = length(vec2(u, v)) * (1. + .10 * sin(a * 3. + 1.) + .07 * sin(a * 5. + 2.)); return q > 2. ? -99. : 3.2 * exp(-q * q * q * q) - 2.4 * smoothstep(.6, 1.5, q); }`)(SPOT.isle) : ''}
float ${SPOT.isle ? 'bedAt' : 'depthAt'}(vec2 p){ float d = shoreLine(p.y) - p.x; if (d < 0.) return d * .06; float h = ${fl(SPOT.bed.deep)} * (1. - exp(-d * ${fl(SPOT.bed.fall)})) + d * ${fl(SPOT.bed.slope)}; if (d < ${fl(BAR.d - 58)} || d > ${fl(BAR.d + 52)}) return h; float u = (mod(p.y - 170. + 512., 1024.) - 512. - (${BAR.o.toFixed(1)})) / ${BAR.long.toFixed(1)}, v = (d - ${BAR.d.toFixed(1)}) / ${BAR.wide.toFixed(1)}; return mix(h, ${BAR.top < 0 ? '' : '-'}${Math.abs(BAR.top).toFixed(2)}, min(1., exp(-u * u * u * u - v * v) * 1.04)); }
${SPOT.isle ? 'float depthAt(vec2 p){ return min(bedAt(p), -isleAt(p)); }\n' : ''}float lagoon(vec2 p){ float d = shoreLine(p.y) - p.x; if (d < 4. || d > ${fl(BAR.d + 32)}) return 0.; float u = (mod(p.y - 170. + 512., 1024.) - 512. - (${BAR.o.toFixed(1)})) / ${BAR.long.toFixed(1)}; return smoothstep(${(BAR.d+4).toFixed(1)}, ${(BAR.d-14).toFixed(1)}, d) * smoothstep(4., 26., d) * smoothstep(1.25, .72, abs(u))${SPOT.calm === 1 ? '' : ' * ' + fl(SPOT.calm)}; }
// small waves that come in, steepen and break: phase, height and how far they lean towards the beach. line = metres from the water's edge
float surfPh(float line, float z, float t){ return line * .19 + t * .75 + sin(z * .035) * 2.2; }
vec3 surfAt(float line, float z, float t){ float e = smoothstep(66., 38., line) * smoothstep(5., 19., line); if (e < .001) return vec3(0.); float ph = surfPh(line, z, t) - 1.5708, k = floor(ph / 6.28318 + .5), s = ph - k * 6.28318, steep = smoothstep(62., 24., line); float w = s < 0. ? mix(.9, .30, steep) : 1.05; float a = .34 + .30 * sin(z * .023 + k * 2.4) + .16 * sin(z * .081 + k * 4.1), h = e * max(a, .06) * exp(-s * s / (w * w)); return vec3(h, h * steep * .95 * smoothstep(-.7, .1, s), s); }
// how far up the sand the last wave has run at this moment, in metres: quick up, slow back, never twice the same
float sw1(float x){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(fract(sin(i * 91.7) * 4375.5), fract(sin((i + 1.) * 91.7) * 4375.5), f); }
float swash(float z, float t){ float ph = surfPh(0., z, t), k = floor((ph + 1.5708) / 6.28318), f = .5 + .5 * sin(ph + .75 * sin(ph + .6)); return -1.3 + .8 * sw1(z / 3.1) + f * (2.0 + 4.6 * sw1(z / 9.5 + k * 17.3) + 1.9 * sw1(z / 2.7 + k * 5.1) + .7 * sw1(z / .8 + k * 3.)); }
${SPOT.reef ? (R => `float reefAt(vec2 p){ float d = (shoreLine(p.y) - p.x - ${fl(BAR.d + R.off)}) / ${fl(R.wide)}; if (abs(d) > 2.6) return 0.; float u = abs((mod(p.y - 170. + 512., 1024.) - 512. - (${fl(BAR.o)})) / ${fl(BAR.long)}); return ${fl(R.grow)} * exp(-d * d) * smoothstep(1.15, .7, u); }`)(SPOT.reef) : ''}${SPOT.barge ? (B => `uniform vec2 uShip;
float ship(vec2 g){ float s = uShip.y + ${fl(B.long)} - g.y, l = abs(g.x - uShip.x); if (s < 0. || s > 420. || l > 190.) return 0.; float p = l - ${fl(B.wide)} - .34 * s, fade = smoothstep(0., 16., s) * exp(-s / 190.), q = s - ${fl(2 * B.long)}; return fade * (1.25 * exp(-p * p / 26.) * cos(p * .75) + (q > 0. ? .55 * sin(q * .42) * exp(-q / 70.) * smoothstep(14., 5., l) : 0.)); }`)(SPOT.barge) : ''}
float fadeAt(vec2 p, float depth){ return smoothstep(0., 3.2, depth) * (1. - .90 * lagoon(p))${SPOT.reef ? ' * (1. + reefAt(p))' : ''}; }`;
aim();
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
export class Pass {                                               // one full-screen shader pass
  constructor(frag, uniforms = {}, defines = {}) {
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o;\n' + frag });
    this.u = uniforms; this.scene = new THREE.Scene(); const m = new THREE.Mesh(tri, this.mat); m.frustumCulled = false; this.scene.add(m);
  }
  render(r, target) { r.setRenderTarget(target); r.render(this.scene, cam); }
}
export const RT = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, ...o });
