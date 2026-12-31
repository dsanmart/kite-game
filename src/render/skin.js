// Surface of the rider: skin, fabric and plastic, and water that beads and dries on them.
import * as THREE from '../../vendor/three.module.js';
import { sunOn, moveFace } from './light.js';
const water = /* glsl */`
// drops on a grid of cells, from a picture: which way each point leans, how high it is, and from which wetness on this drop is there
vec3 beads(vec2 uv, float n, float much){ vec4 t = texture2D(uBeads, uv * n / 32.); return vec3((t.xy - .502) * 2., t.z) * smoothstep(1. - much, 1.02 - much, t.w); }`;
// pores: 32 x 32 small pits and how steep the skin is round each, worked out once into a picture that repeats
const R1 = (n, x, y, s) => { const q = Math.sin(((x + n) % n) * 12.98 + ((y + n) % n) * 78.23 + s) * 43758.5; return q - Math.floor(q); }, tile = (N, f) => { const d = new Uint8Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d.set(f(x, y), (y * N + x) * 4); const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; };
const PORES = tile(256, (x, y) => { let e = .3, sx = 0, sy = 0; const px = (x + .5) / 8, py = (y + .5) / 8, ix = Math.floor(px), iy = Math.floor(py); for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const rx = ix + a + R1(32, ix + a, iy + b, 0) - px, ry = iy + b + R1(32, ix + a, iy + b, 5.3) - py, q = rx * rx + ry * ry; if (q < e) { e = q; sx = rx; sy = ry; } } const t = e / .3, g = 6 * t * (1 - t); return [128 + 127 * sx * g, 128 + 127 * sy * g, 255, 255]; });
const BEADS = tile(512, (x, y) => { const px = (x + .5) / 16, py = (y + .5) / 16, ix = Math.floor(px), iy = Math.floor(py), r = .16 + .28 * R1(32, ix, iy, 7.7), dx = px - ix - .5 - (R1(32, ix, iy, 3.1) - .5) * .4, dy = py - iy - .5 - (R1(32, ix, iy, 9.2) - .5) * .4, k = Math.hypot(dx, dy) / r, s = k < 1 ? Math.sqrt(Math.max(0, 1 - k * k * .8)) : 0; return [128 + 127 * dx / r * s, 128 + 127 * dy / r * s, k < 1 ? 255 * (1 - k) : 0, 255 * R1(32, ix, iy, 1.7)]; });
// the sky is looked up twice, not three times: the film of water shows the same one as what is under it, and dry skin and cloth are too rough to mirror anything. Glasses do mirror it sharply
const ONCE = `#if defined(USE_ENVMAP) && defined(RE_IndirectDiffuse) && defined(ENVMAP_TYPE_PMREM)\niblIrradiance += getIBLIrradiance(geometryNormal);\n#endif\n#if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)\nif (uWet > .3 || material.metalness > .5) radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness); else radiance += iblIrradiance * RECIPROCAL_PI;\n#ifdef USE_CLEARCOAT\nclearcoatRadiance += radiance;\n#endif\n#endif`;
// under: the skin the shorts cover is not drawn, so it can never show through
export function wetSurface(mat, { wrinkles = null, wet, skin = false, beadsPer = 150, under = false, face = null, flex = null, lens = false }) {
  mat.onBeforeCompile = s => {
    if (skin) sunOn(s, 'skin'); if (face) moveFace(s, face, true);
    // muscles swell when they work: round soft bumps at fixed places on the resting body
    if (flex) { Object.assign(s.uniforms, flex.u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform vec4 uBulge[${flex.n}]; uniform float uFlex[${flex.n}];`).replace('#include <skinning_vertex>', `for (int i = 0; i < ${flex.n}; i++) { vec3 q = position - uBulge[i].xyz; transformed += objectNormal0 * uFlex[i] * exp(-dot(q, q) / (uBulge[i].w * uBulge[i].w)); }\n#include <skinning_vertex>`).replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 objectNormal0 = objectNormal;'); }
    s.uniforms.uWet = wet; s.uniforms.uBeads = { value: BEADS }; if (skin) s.uniforms.uPores = { value: PORES }; if (wrinkles) s.uniforms.uWrinkle = wrinkles; if (face) s.uniforms.uEyeY = face.eyeY;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <skinning_vertex>', `#include <skinning_vertex>
      vRest = position;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRest; uniform float uWet; uniform sampler2D uBeads; ${wrinkles ? 'uniform sampler2D uWrinkle;' : ''} ${skin ? 'uniform sampler2D uPores;' : ''} ${face ? 'uniform vec4 uFace; uniform float uEyeY; float gLine = 0.;' : ''} const float gCloth = ${skin ? '0.' : '1.'}; vec3 gBead = vec3(0.); ${water}`)
      .replace('#include <map_fragment>', `${under ? 'if (vRest.y > -.198 && vRest.y < .135 && abs(vRest.x) < .27) discard;' : ''}
      #include <map_fragment>
      if (uWet > .08) gBead = (beads(vMapUv, ${beadsPer.toFixed(1)}, uWet * ${lens ? '.20' : '.40'}) ${skin ? '' : `+ beads(vMapUv + .37, ${(beadsPer * 2.1).toFixed(1)}, uWet * ${lens ? '.16' : '.45'}) * .7`}) * mix(.24, 1., gCloth);
      ${lens ? 'gBead *= step(.5, texture2D(metalnessMap, vMapUv).b);' : ''}
      ${wrinkles ? 'vec3 wr = texture2D(uWrinkle, vMapUv).xyz;' : ''}
      // and under the hairs of the brow the skin is darker: without that they look plucked
      // lines that come with an expression: round the eyes and mouth in a smile, between the brows in effort, across the forehead in surprise
      ${face ? 'if (vRest.y > uEyeY - .11 && vRest.z > .04) { float h = vRest.y - uEyeY; gLine = clamp(h < .009 ? uFace.x : h < .034 && abs(vRest.x) < .016 ? uFace.y : h > .034 ? uFace.z : 0., 0., 1.); diffuseColor.rgb *= mix(vec3(1.), vec3(1., .90, .86) * (.35 + .65 * max(wr.b, .62)), gLine * .38 * step(wr.b, .985)); float bx = abs(vRest.x) - .036, by = h - .0226 + 5.5 * bx * bx - .075 * bx, bw = .0042 - .055 * max(bx, 0.); diffuseColor.rgb *= 1. - .46 * smoothstep(bw + .0022, bw - .0022, abs(by)) * smoothstep(.024, .017, abs(bx)); }' : ''}
      diffuseColor.rgb *= mix(1., ${skin ? '.94' : '.80'}, uWet);                    // wet cloth is darker`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = clamp(mix(roughnessFactor * ${skin ? '1.' : '1.18'}, roughnessFactor * ${skin ? '.72' : '.62'}, uWet) - gBead.z * ${skin ? '.10' : '.25'}, ${skin ? '.42' : '.06'}, 1.);${skin || lens ? '' : '\n      if (texelRoughness.b < .5) roughnessFactor = max(roughnessFactor, mix(.84, .60, uWet) - .30 * gBead.z);      // neoprene and cloth are matt, wet or dry: only the drops on them glint'}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      #ifdef USE_NORMALMAP_TANGENTSPACE
      { ${wrinkles ? 'mapN.xy += (wr.xy * 2. - 1.) * ' + (face ? '1.9 * gLine' : '0.') + ';' : ''} ${skin ? 'float nearby = smoothstep(1.3, .45, length(vViewPosition)); if (nearby > .01) { mapN.xy += (texture2D(uPores, vNormalMapUv * 46.875).xy - .502) * .22 * nearby; }' : ''} mapN.xy += gBead.xy * ${skin ? '.26' : '.42'}; normal = normalize(tbn * mapN); }
      #endif`)
      .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>\n#ifdef USE_CLEARCOAT\nclearcoatNormal = normalize(mix(nonPerturbedNormal, normal, ${skin ? '.45' : '.85'}));\n#endif`)   // the film of water follows every fold
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
      ${skin ? 'gSkin = 1.;' : ''}
      // thin lids would glow red all the way round the eye
      ${face ? '{ vec2 e = vec2(abs(vRest.x) - .0300, vRest.y - uEyeY - .0050) / vec2(.029, .0205); float d2 = dot(e, e), rim = exp(-d2 * d2) * step(.05, vRest.z); gSkin *= 1. - .85 * rim; float lum = max(dot(material.diffuseColor, vec3(.30, .55, .15)), .150); material.diffuseColor = mix(material.diffuseColor, lum * vec3(1.29, 1.06, .85), .95 * rim); }' : ''}
      ${skin ? 'gThin = gSkin * smoothstep(.077, .088, abs(vRest.x)) * step(.76, vRest.y) * .15;' : ''}
      ${skin ? 'material.specularColor *= 1.05; material.specularF90 *= .55;' : ''}
      #ifdef USE_CLEARCOAT
      material.clearcoat *= ${skin ? '(.05 + .55 * smoothstep(.52, .38, roughnessFactor)) * mix(.40, 1., uWet)' : 'mix(.10, 1., uWet)'}; material.clearcoat = saturate(material.clearcoat + gBead.z * ${skin ? '.2' : '.6'} * uWet);
      #endif`)
      // shadow, roughness and metal are three channels of one picture: read it once
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness;\n#ifdef USE_METALNESSMAP\nmetalnessFactor *= texelRoughness.b;\n#endif').replace('#include <aomap_fragment>', THREE.ShaderChunk.aomap_fragment.replace('texture2D( aoMap, vAoMapUv )', 'texelRoughness'))
      .replace('#include <lights_fragment_maps>', lens ? '#include <lights_fragment_maps>' : ONCE)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      ${skin ? 'reflectedLight.directSpecular *= gShy;' : ''}
      ${skin || lens ? '' : 'reflectedLight.indirectDiffuse += irradiance * vec3(.045, .046, .050) * pow(1. - saturate(dot(normal, geometryViewDir)), 3.);'}      // the short pile of the cloth catches light where it turns away
      #ifdef USE_CLEARCOAT
      ${skin ? 'clearcoatSpecularDirect *= gShy;' : ''}
      #endif
      ${skin ? '{ float down = .5 - .5 * dot(normal, (viewMatrix * vec4(0., 1., 0., 0.)).xyz); reflectedLight.indirectDiffuse *= vec3(1.14, .985, .88) * (1.22 + .85 * down); }' : ''}      // skin in the shade stays warm: the light that comes out of it has been under the surface`);
  }; mat.customProgramCacheKey = () => `wet${wrinkles ? 1 : 0}${skin ? 1 : 0}${beadsPer}${under ? 'u' : ''}${face ? 'f' : ''}${flex ? 'x' + flex.n : ''}${lens ? 'l' : ''}`; return mat;
}
