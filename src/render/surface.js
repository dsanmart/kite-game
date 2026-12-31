// What the things on the beach and in the water are made of. Every vertex carries a number: 0 wood, 1 palm thatch, 2 paint, 3 concrete, 4 painted steel that rusts, 6 a heap of gravel. Rock has its own way, below.
// The grain comes from the photos of sand and wood that are loaded anyway; stains, runs, rust and the line the tide leaves are worked out where they belong.
import * as THREE from '../../vendor/three.module.js';
import { PHOTO, SKY } from './common.js';
// fine: relief in the light. Low quality does without
export const DETAIL = { fine: true };
const HEAD = `
varying float vKd, vBd; varying vec3 vG, vGn; uniform sampler2D uWood, uThatch, uSand, uNoise; uniform float uWet, uBump; uniform float uDay; float sfH = 0., sfR = -1.;
float ng(vec2 p){ return texture2D(uNoise, p / 64.).r; }
vec2 flatOn(vec3 p, vec3 n){ n = abs(n); return n.y > .62 ? p.xz : n.x > n.z ? p.zy : p.xy; }`;
const WOOD = ` float along = q.z + q.y * 1.02, across = an.x > .7 ? q.y * .2 : q.x, gr = ng(vec2(q.x * 34., (q.z + q.y) * 2.2)) * .6 + ng(vec2(q.x * 90., (q.z + q.y) * 6.)) * .4, wd = texture2D(uWood, vec2(along * .42 + vBd * 7., across * 2.6 + vBd * 3.)).r, old = .35 + .45 * smoothstep(.2, .9, vGn.y) + .25 * (vBd - .5);
    vec3 c = diffuseColor.rgb; float l = dot(c, vec3(.34)); c = mix(c, l * vec3(1.06, 1.02, .95), clamp(old, 0., .8)); sfH = wd * .5; diffuseColor.rgb = c * (.86 + .3 * gr) * max(.10, 1. + 2.7 * (wd - .5));`;
// the jetty is all wood. Further off its boards are smaller than a pixel: seen like that they and the dark gaps between them become one even colour, and the light no longer finds their edges
const DECK = `float sfCalm = 0.; { vec3 q = vG, an = abs(vGn); float dist = length(vViewPosition), near = 1.;${WOOD}
  if (vKd > .2) { float up = dot(viewMatrix[1].xyz, vViewPosition); sfCalm = smoothstep(.14, .42, dist * dist * .0073 / max(abs(up), .04 * dist)); diffuseColor.rgb = mix(diffuseColor.rgb, (up > 0. ? vec3(.232, .208, .178) : vec3(.27, .22, .16)) * (.88 + .24 * ng(q.xz * 1.3)), sfCalm); sfH *= 1. - sfCalm; } }`;
const BODY = `
{ vec3 q = vG, an = abs(vGn); float dist = length(vViewPosition), near = smoothstep(70., 15., dist);
  if (vKd < .5) {${WOOD}}
  else if (vKd < 1.5) { float th = texture2D(uThatch, vec2(q.z * .55, q.y * .9 + q.x * .3)).r; vec3 c = diffuseColor.rgb; diffuseColor.rgb = mix(c, dot(c, vec3(.34)) * vec3(1.05, 1., .90), .45) * (.24 + 1.45 * th); sfH = th; }
  else if (vKd < 2.5) { float g = texture2D(uSand, flatOn(q, vGn) / 1.7).r; diffuseColor.rgb *= .90 + .34 * (g - .5) + .14 * ng(flatOn(q, vGn) * vec2(5., 1.3)); }
  else { vec2 u = flatOn(q, vGn); float side = q.x * .83 + q.z, g1 = texture2D(uSand, u / 1.9).r, g2 = texture2D(uSand, u.yx / 8.3 + .31).r, wall = 1. - smoothstep(.45, .7, an.y), lo = ng(u * .37 + 3.), mi = ng(u * 1.9), wet = smoothstep(.95, .35, q.y + .35 * ng(vec2(side * 1.1, 2.)) + .10 * mi);
    if (vKd < 3.5) {        // concrete: cast in lifts between boards, streaked by rain, pale where lime has run out of it
      float lift = abs(fract(q.y / 1.35 + .07) - .5), run = ng(vec2(side * 2.3, q.y * .10)) * .6 + ng(vec2(side * 7., q.y * .23 + 5.)) * .4, joint = smoothstep(.487, .497, lift) * wall * (.4 + .6 * near); vec3 c = diffuseColor.rgb; c = mix(c, dot(c, vec3(.34)) * vec3(1.04, 1., .93), .5);
      c *= .74 + .55 * (g1 - .5) + .70 * (g2 - .5) + .40 * lo; c *= 1. - .42 * wall * smoothstep(.46, .74, run); c = mix(c, vec3(.46, .45, .42), .30 * wall * smoothstep(.66, .82, ng(vec2(side * 3.1 + 9., q.y * .07)))); c *= 1. - .45 * joint; c = mix(c, vec3(.17, .085, .040), .55 * wall * smoothstep(.70, .86, ng(vec2(side * 1.3 + 31., q.y * .06 + 2.))) * smoothstep(.35, .7, mi));
      float hole = smoothstep(.13, .10, length(vec2(fract(side / 1.2) - .5, (fract(q.y / 1.35 + .57) - .5) * 1.12) * 1.2)) * wall * near; c *= 1. - .30 * hole; diffuseColor.rgb = c; sfH = g1 * .35 - joint * .6 - hole * .8; sfR = .92; }
    else if (vKd < 4.5) {   // steel: chalky paint, rust that starts in blooms and runs down from them
      float bloom = ng(u * 1.1 + 7.) * .42 + ng(u * 4.7) * .26 + g1 * .34 + .16 * ng(vec2(side * 6., q.y * .35)), r = smoothstep(.50, .64, bloom), halo = smoothstep(.42, .56, bloom); vec3 c = diffuseColor.rgb, rust = mix(vec3(.105, .040, .018), vec3(.27, .115, .045), smoothstep(.3, .8, g1 * .6 + mi * .4)); c = mix(c, vec3(dot(c, vec3(.34))), .30) * (.80 + .26 * lo + .5 * (g2 - .5)); c = mix(c, c * vec3(.86, .66, .50), halo * .7); diffuseColor.rgb = mix(c, rust, r); sfH = g1 * .25 * r - r * .3; sfR = mix(.52, .95, r); }
    else { float ch = texture2D(uSand, u / .62).r, c2 = ng(u * 13.), c3 = ng(u.yx * 5.3 + 11.), run = ng(vec2(u.x * 1.1 + 5., u.y * .6)); vec3 c = diffuseColor.rgb * mix(vec3(1.05, 1.0, .93), vec3(.93, .96, 1.0), smoothstep(.35, .65, c3)); diffuseColor.rgb = c * (.30 + .55 * ch + .60 * c2 * mix(.6, 1., near) + .30 * c3) * (.72 + .5 * run); sfH = (ch + c2 * 1.6 + c3) * 1.8; sfR = 1.; }
    if (vKd < 5.) { vec3 weed = mix(vec3(.040, .045, .022), vec3(.075, .062, .040), mi); diffuseColor.rgb = mix(diffuseColor.rgb, weed * (.5 + g1), wet * .86); diffuseColor.rgb *= 1. - .30 * smoothstep(1.5, .9, q.y) * (1. - wet); if (sfR > 0.) sfR = mix(sfR, .55, wet * .8); }
  } }`;
// rock has a shader of its own: the baked stone laid on from the side and from above, at two sizes so that the repeat does not show. Its slopes come out of the picture, which goes soft by itself where it is smaller than a pixel: nothing left to sparkle
const ROCK = `
vec3 skN;
void stone(inout vec3 c, inout float rough) {
  vec3 q = vG, n = normalize(vGn), w = abs(n); w = pow(w, vec3(4.)); w /= w.x + w.y + w.z; float lean = q.y - .10 * q.x + .06 * q.z; vec2 a = vec2(q.z + .37 * q.x, lean), b = vec2(q.x - .31 * q.z, lean), t = q.xz * vec2(1., .9) + 1.7;
  vec4 A = texture2D(uStone, a / 3.7), B = texture2D(uStone, b / 3.7 + .43), T = texture2D(uStone, t / 4.3), S = A * w.x + B * w.z + T * w.y; vec2 u = w.y > .5 ? t : w.x > w.z ? a : b; float lo = ng(vec2(q.x + q.z, q.z - q.x) * .45 + 3.), mi = ng(vec2(a.x, q.y) * 1.9);
  #ifdef FINE
  vec4 A2 = texture2D(uStone, a.yx / 1.05 + .2), B2 = texture2D(uStone, b.yx / 1.05 + .6), T2 = texture2D(uStone, t.yx / 1.15), S2 = A2 * w.x + B2 * w.z + T2 * w.y; S.b = mix(S.b, S2.b, .38); S.a *= mix(1., S2.a, .45);
  vec2 d = A.rg - .5, e = B.rg - .5, f = T.rg - .5, d2 = A2.gr - .5, e2 = B2.gr - .5, f2 = T2.gr - .5; vec3 g = (vec3(-.10 * d.y, d.y, d.x + .06 * d.y) + .45 * vec3(0., d2.y, d2.x)) * w.x + (vec3(e.x, e.y, 0.) + .45 * vec3(e2.x, e2.y, 0.)) * w.z + (vec3(f.x, 0., f.y) + .45 * vec3(f2.x, 0., f2.y)) * w.y; g *= 2.5; g -= n * dot(g, n); skN = normalize(n - g);
  #else
  skN = n;
  #endif
  c *= mix(vec3(1.06, 1., .90), vec3(.94, .97, 1.), lo) * (.34 + 1.28 * S.b) * mix(.34, 1., S.a);
  float up = smoothstep(.55, .9, n.y), lich = smoothstep(.56, .74, ng(a * 1.3 + 60.) * .5 + ng(t * 3.1) * .35 + S.b * .3) * smoothstep(1.1, 2.0, q.y); c = mix(c, vec3(.36, .33, .22) * (.5 + S.b), .30 * lich); c = mix(c, c * vec3(1.12, 1.08, .98), up);
  // the sea keeps the foot dark; weed grows as high as it is wet most of the day, and pale barnacles just above
  float tide = q.y - .5 * smoothstep(4., 14., -q.x) + .34 * (mi - .5) + .22 * (S.b - .5), wet = 1. - smoothstep(.55, 1.05, tide), weed = 1. - smoothstep(.22, .62, tide + .30 * (ng(vec2(a.x, b.x) * 1.3 + 20.) - .5)), barn = smoothstep(.80, .95, tide) * (1. - smoothstep(1.05, 1.32, tide)) * smoothstep(.45, .75, S.b);
  c = mix(c, vec3(.42, .39, .33) * (.4 + S.b), .30 * barn); c *= mix(1., .46, wet); c = mix(c, mix(vec3(.030, .036, .014), vec3(.066, .062, .026), mi) * (.35 + 1.3 * S.b), .85 * weed); rough = mix(.96, .62, wet); }`;
// posts of the jetty are dark and shiny as high as the waves reach. bump: how deep the relief is, in metres
export function surface(m, { wet = false, bump = .006, rock = false, wood = false } = {}) {
  if (rock) { const fine = DETAIL.fine; m.customProgramCacheKey = () => `rock${fine}`; m.onBeforeCompile = s => {
    s.uniforms.uStone = PHOTO.uStone; s.uniforms.uNoise = PHOTO.uNoise; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG, vGn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position; vGn = normal;');
    s.fragmentShader = (fine ? '#define FINE\n' : '') + s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vG, vGn; uniform sampler2D uStone, uNoise; float ng(vec2 p){ return texture2D(uNoise, p / 64.).r; }${ROCK}`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nstone(diffuseColor.rgb, roughnessFactor);').replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize((viewMatrix * vec4(skN, 0.)).xyz);'); }; return m; }
  const fine = DETAIL.fine; m.customProgramCacheKey = () => `surface${fine}${wood}`; m.onBeforeCompile = s => {
    s.uniforms.uWood = PHOTO.uWood; s.uniforms.uThatch = PHOTO.uThatch; s.uniforms.uSand = PHOTO.uSand; s.uniforms.uNoise = PHOTO.uNoise; s.uniforms.uDay = SKY.uDay; s.uniforms.uWet = { value: wet ? 1 : 0 }; s.uniforms.uBump = { value: bump };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float kd; varying float vKd, vBd; varying vec3 vG, vGn;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvG = position; vGn = normal; vKd = kd; vBd = fract(floor(dot(color.rgb, vec3(311.7, 127.1, 74.7)) * 8.) * .6180);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + HEAD).replace('#include <color_fragment>', '#include <color_fragment>\n' + (wood ? DECK : BODY)).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + (wood ? '\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(.30, .30, .27) * uDay * uDay * smoothstep(-.1, .9, -dot(normal, viewMatrix[1].xyz));' : ''))   // sun that comes back up from sand and sea
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nif (sfR > 0.) roughnessFactor = sfR;\nif (uWet > .5) { float w = smoothstep(.75, .20, vG.y + .30 * ng(vG.xz * 5. + vG.y * 2.)); diffuseColor.rgb *= mix(vec3(1.), vec3(.34, .37, .33), w); roughnessFactor *= mix(1., .35, w); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${wood ? '\nif (abs(vGn.z) < .5) normal = normalize(mix(normal, viewMatrix[1].xyz * (dot(viewMatrix[1].xyz, vViewPosition) > 0. ? 1. : -1.), sfCalm) + vec3(0., 0., 1e-4));' : ''}` + (!fine ? '' : `
      { float dv = length(vViewPosition), k = uBump * (uBump > .01 ? smoothstep(60., 20., dv) : smoothstep(22., 6., dv)); if (k > 0. && sfH != 0.) { vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1); vec3 g = sign(det) * (dFdx(sfH) * r1 + dFdy(sfH) * r2) * k; float gl = length(g), mx = abs(det) * .9; if (gl > mx) g *= mx / gl; normal = normalize(normal - g / max(abs(det), 1e-12)); } }`)); };
  return m;
}
