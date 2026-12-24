// Surface of the rider: neoprene and skin on one mesh, folds that appear where a joint bends, and water that beads and dries.
// The body's third surface channel says what is neoprene (1) and what is skin (0). The gear is all fabric and plastic.
import * as THREE from '../../vendor/three.module.js';
const water = /* glsl */`
float hB(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// round drops on a jittered grid: xy = slope, z = inside a drop
vec3 beads(vec2 uv, float n, float much){ vec2 p = uv * n, i = floor(p), f = fract(p) - .5; float r0 = hB(i), r = mix(.16, .44, hB(i + 7.7)) * step(1. - much, r0); vec2 d = f - (vec2(hB(i + 3.1), hB(i + 9.2)) - .5) * .5; float k = length(d) / max(r, .001); return k < 1. ? vec3(d / max(r, .001) * sqrt(max(0., 1. - k * k * .8)), 1. - k) : vec3(0.); }`;
// under: 1 while shorts are worn. The skin they cover is not drawn, so it can never show through
export function wetSurface(mat, { wrinkles = null, wet, suit = false, beadsPer = 150, under = null }) {
  mat.onBeforeCompile = s => {
    s.uniforms.uWet = wet; if (under) s.uniforms.uUnder = under; if (wrinkles) s.uniforms.uWrinkle = wrinkles;
    // where a vertex hangs between two bones at an angle, the blended matrix shrinks: that is exactly where cloth bunches up
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vBend; varying vec3 vRest;').replace('#include <skinning_vertex>', `#include <skinning_vertex>
      vRest = position;
      vBend = 0.;
      #ifdef USE_SKINNING
      { mat3 b = mat3(boneMatX) * skinWeight.x + mat3(boneMatY) * skinWeight.y + mat3(boneMatZ) * skinWeight.z + mat3(boneMatW) * skinWeight.w; vBend = smoothstep(.012, .20, 1. - min(length(b[0]), min(length(b[1]), length(b[2])))); }
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vBend; varying vec3 vRest; uniform float uWet; ${under ? 'uniform float uUnder;' : ''} ${wrinkles ? 'uniform sampler2D uWrinkle;' : ''} float gSuit = 1., gFold = 0.; vec3 gBead = vec3(0.); ${water}`)
      .replace('#include <map_fragment>', `${under ? 'if (uUnder > .5 && vRest.y > -.180 && vRest.y < .135 && abs(vRest.x) < .27) discard;' : ''}
      #include <map_fragment>
      ${suit ? 'gSuit = texture2D(aoMap, vMapUv).b;' : ''} gBead = (beads(vMapUv, ${beadsPer.toFixed(1)}, uWet * .40) + beads(vMapUv + .37, ${(beadsPer * 2.1).toFixed(1)}, uWet * .45) * .7) * mix(.45, 1., gSuit);
      ${wrinkles ? 'vec3 wr = texture2D(uWrinkle, vMapUv).xyz; gFold = vBend * gSuit; diffuseColor.rgb *= 1. - (1. - wr.b) * .55 * gFold;' : ''}
      diffuseColor.rgb *= mix(1., ${suit ? 'mix(.94, .74, gSuit)' : '.80'}, uWet);                    // wet cloth is darker`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = clamp(mix(roughnessFactor * mix(1., 1.18, gSuit), roughnessFactor * mix(.92, .66, gSuit), uWet) - gBead.z * .25, .06, 1.);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      #ifdef USE_NORMALMAP_TANGENTSPACE
      { ${wrinkles ? 'mapN.xy += (wr.xy * 2. - 1.) * 2.3 * gFold;' : ''} mapN.xy += gBead.xy * .42; normal = normalize(tbn * mapN); }
      #endif`)
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\nclearcoatNormal = normalize(mix(nonPerturbedNormal, normal, .85));')   // the film of water follows every fold
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
      material.clearcoat *= mix(.10, 1., uWet) * mix(.20, 1., gSuit); material.clearcoat = saturate(material.clearcoat + gBead.z * .6 * uWet);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      ${suit ? '{ float th = (1. - gSuit) * .22; reflectedLight.directDiffuse += reflectedLight.directDiffuse * vec3(.10, .03, .01) * th; reflectedLight.indirectDiffuse *= mix(vec3(1.), vec3(1.03, .99, .97), 1. - gSuit); }   // light that comes back out of skin is a little redder' : ''}`);
  }; mat.customProgramCacheKey = () => `wet${wrinkles ? 1 : 0}${suit ? 1 : 0}${beadsPer}${under ? 'u' : ''}`; return mat;
}
