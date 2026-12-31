// One shader for everything simple: kites on the beach and in the sky, boards, towels, parasols, buoys, and kiters too far away to be more than a figure.
// A laptop needs a moment to translate every shader, so they all wear the same one. What differs are numbers: colour, roughness, picture and `kind`.
// kind: 0 as it is, 1 cloth or suit whose strong colours take the colour of its owner, 2 bare skin without your tattoos
import * as THREE from '../../vendor/three.module.js';
import { NOINK } from './riderModel.js';
const white = (() => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; })();
const hook = function (s) {
  s.uniforms.uKind = { value: this.userData.kind }; s.uniforms.uFar = { value: this.userData.far };
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn;').replace('#include <color_vertex>', '#include <color_vertex>\nvOwn = instanceColor;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vOwn; uniform float uKind, uFar;').replace('#include <color_fragment>', `
    if (uKind > 1.5) ${NOINK}
    if (uKind > .5 && uKind < 1.5) { vec3 q = diffuseColor.rgb; float hi = max(q.r, max(q.g, q.b)), sat = (hi - min(q.r, min(q.g, q.b))) / max(hi, .01); diffuseColor.rgb = mix(q, vOwn * (hi * 1.05 + .06), smoothstep(.25, .6, sat) * step(.08, hi)); }
    else diffuseColor.rgb *= vColor.rgb;`)
    .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (uFar > .5) { normal = normalize(vNormal); nonPerturbedNormal = normal; }')      // those who ride the other way are mirrored: without this they would be lit from the inside
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= texture2D(map, vMapUv).rgb;');
};
export function stuff({ kind = 0, far = 0, map, ...o } = {}) { const m = new THREE.MeshStandardMaterial({ roughness: .6, ...o, map: map || white, vertexColors: true, side: THREE.DoubleSide }); m.userData = { kind, far }; m.onBeforeCompile = hook; m.customProgramCacheKey = () => 'stuff'; return m; }
// n of the same thing. The shader wants a colour for every point and every piece, so what has none gets white. A single thing is a row of one
const I = new THREE.Matrix4(), W = new THREE.Color(1, 1, 1);
export function many(g, m, n = 1) {
  if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(g.attributes.position.count * 3).fill(255), 3, true)); const o = new THREE.InstancedMesh(g, m, n); for (let i = 0; i < n; i++) { o.setColorAt(i, W); if (n === 1) o.setMatrixAt(i, I); } o.receiveShadow = true; o.frustumCulled = false; return o;
}
