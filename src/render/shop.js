// The kite shop on the beach: a wooden room open to the sea, with everything you can ride on its walls.
// u: inland from the middle of the room, y: up from the floor, w: along the beach
import * as THREE from '../../vendor/three.module.js';
import { SUN, SKY, skyGLSL } from './common.js';
import { SHOP, shopAt, inShop } from '../sim/spot.js';
import { BRANDS, KITES, BOARDS, HARNESSES, look } from '../gear.js';
import { kiteShape, paintKite, boardShape, paintBoard, bagShape, paintBag, harnessShape, paintHarness } from './gearShape.js';
// which kite's pattern a maker puts on everything
export const MAKER = Object.fromEntries(Object.entries(KITES).map(([k, x]) => [x.brand, k]));
const V3 = THREE.Vector3, v = (x = 0, y = 0, z = 0) => new V3(x, y, z), D = SHOP.deep, W = SHOP.wide, TOP = 4.35, ease = (a, b, r, dt) => a + (b - a) * (1 - Math.exp(-r * dt)), LAMPS = [[-.75, 2.15, -1.55], [-.75, 2.15, 1.55]];
// light in the room: the sun only where it can get in through the open front, less sky the further in you are, and two warm lamps
const KEY = { value: 0 };   // 1: you are inside, and the shadow map belongs to the lamps
export function indoors(m, at, own = true) {
  const before = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { before?.call(m, s, r); s.uniforms.uShop = at; s.uniforms.uSunD = { value: SUN }; s.uniforms.uDay = SKY.uDay; s.uniforms.uKey = KEY; s.uniforms.uSunC = SKY.uSunC;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vShop; uniform vec3 uShop;').replace('#include <project_vertex>', '#include <project_vertex>\nvShop = (modelMatrix * vec4(transformed, 1.)).xyz - uShop;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vShop; uniform vec3 uSunD, uSunC; uniform float uDay, uKey;
      float roomIn(vec3 n){ vec3 p = vShop; float under = 0.; return step(abs(p.z), ${(W + .05).toFixed(2)}) * step(abs(p.x), ${(D + .05).toFixed(2)}) * step(p.y, ${(TOP - .04).toFixed(2)} + under); }
      float roomSun(){ vec3 p = vShop; float t = (-${D.toFixed(2)} - p.x) / uSunD.x, y = p.y + uSunD.y * t, w = p.z + uSunD.z * t, f = .03 + .030 * t; return smoothstep(${SHOP.door.toFixed(2)} + f, ${SHOP.door.toFixed(2)} - f, abs(w)) * smoothstep(2.42 + f, 2.42 - f, y); }`)
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= mix(1., uKey > .5 ? 1. : roomSun(), roomIn(normal));'))
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
      { float q = roomIn(normal); vec3 p = vShop; float deep = smoothstep(${(-D).toFixed(2)}, ${D.toFixed(2)}, p.x), a = mix(.70, .42, deep) * (.72 + .28 * smoothstep(0., .5, p.y)); reflectedLight.indirectDiffuse *= mix(vec3(1.), a * vec3(1.16, 1., .84), q); reflectedLight.indirectSpecular *= mix(1., a * .8, q);
        vec3 wn = inverseTransformDirection(normal, viewMatrix); vec3 lampSum = vec3(0.); ${LAMPS.map(l => `{ vec3 l = vec3(${l.map(x => x.toFixed(2)).join()}) - p; float d2 = dot(l, l); lampSum += (max(0., dot(wn, l) / sqrt(d2)) * .75 + .25) / (.55 + d2); }`).join(' ')} reflectedLight.directDiffuse += q * uKey * diffuseColor.rgb * uSunC * roomSun() * max(0., dot(wn, uSunD)) * 2.0; reflectedLight.directDiffuse += q * diffuseColor.rgb * vec3(1., .74, .46) * lampSum * 1.9;
        { float wl = smoothstep(2.2, 3.4, abs(p.z)), bk = smoothstep(1.6, 2.6, p.x) * (1. - wl); vec3 dl = normalize(vec3(-.9 * bk - .1, 1.15, -sign(p.z) * wl)); reflectedLight.directDiffuse += q * diffuseColor.rgb * vec3(1., .80, .58) * (max(0., dot(wn, dl)) * 1.05 * max(wl, bk) + .16 * uDay * (1. - .5 * deep)); } }`); };
  const k = m.customProgramCacheKey?.() ?? ''; m.customProgramCacheKey = () => 'shop' + own + k; return m;
}
// the kite as you see it from the sand: from below and behind, leading edge up, so that you can read it
const POSE = (() => { const z = v(.12, -.72, .60).normalize(), x = v().crossVectors(v(0, 0, -1), z).normalize(), y = v().crossVectors(z, x); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)).invert(); })();
// ---------- the building: one mesh with its light baked in by blender/shop.py. day: sun and sky, lamp: everything that is plugged in
const TILES = 11, COLS = 4, ROWS = 5, LAYERS = 18;
async function inflate(s) { const t = atob(s.replace(/\s+/g, '')), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()); }
function unpack(d) {
  const [n, f] = new Uint32Array(d.buffer.slice(d.byteOffset, d.byteOffset + 8)); let o = 8; const wide = () => { const a = new Int16Array(n); let v = 0; for (let i = 0; i < n; i++) { const z = d[o + i] | d[o + n + i] << 8; v += z >>> 1 ^ -(z & 1); a[i] = v; } o += 2 * n; return a; }, byte = () => { const a = new Uint8Array(n); let v = 0; for (let i = 0; i < n; i++) a[i] = v = v + d[o + i] & 255; o += n; return a; };
  const c = Array.from({ length: 7 }, wide), b = Array.from({ length: 8 }, byte), pos = new Float32Array(n * 3), nor = new Int8Array(n * 4), uv = new Int16Array(n * 2), lm = new Uint16Array(n * 2), tint = new Uint8Array(n * 4); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { pos[i * 3 + k] = c[k][i] / 2000; nor[i * 4 + k] = b[k][i]; } nor[i * 4 + 3] = b[3][i]; uv[i * 2] = c[3][i]; uv[i * 2 + 1] = c[4][i]; lm[i * 2] = c[5][i]; lm[i * 2 + 1] = c[6][i]; for (let k = 0; k < 4; k++) tint[i * 4 + k] = b[4 + k][i]; }
  // the flask on the counter stands next to the till, not in front of the shopkeeper: its pink cup and green belly looked like a bare waist and jeans
  for (let i = 0; i < n; i++) { const q = i * 3; if (Math.abs(pos[q] - 1.82) < .10 && Math.abs(pos[q + 2] - .52) < .12 && pos[q + 1] > 1.01 && pos[q + 1] < 1.5) pos[q + 2] += 1.40; }
  const m = f * 3, ix = new Uint32Array(m); let hi = -1; for (let i = 0; i < m; i++) { const v = hi + 1 - (d[o + i] | d[o + m + i] << 8 | d[o + 2 * m + i] << 16); ix[i] = v; if (v > hi) hi = v; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('nl', new THREE.BufferAttribute(nor, 4)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('lm', new THREE.BufferAttribute(lm, 2, true)); g.setAttribute('tint', new THREE.BufferAttribute(tint, 4, true)); g.setIndex(new THREE.BufferAttribute(ix, 1)); return g;
}
const base = new URL('../../assets/', import.meta.url).href;
let store0; const store = () => store0 ||= (async () => {
  const tl = new THREE.TextureLoader(), pic = async n => { const t = await tl.loadAsync(base + n + '.webp'); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; return t; }, [mesh, sheet, art, light] = await Promise.all([import('../../assets/shop.js').then(m => inflate(m.default)).then(unpack), pic('shop_tex'), pic('shop_art'), pic('shop_light')]); light.generateMipmaps = false; light.minFilter = THREE.LinearFilter; light.anisotropy = 1;
  // the sheet of materials becomes a stack, so that every one of them can repeat
  const s = 512, c = document.createElement('canvas'); c.width = s; c.height = s; const x = c.getContext('2d', { willReadFrequently: true }), data = new Uint8Array(s * s * 4 * LAYERS); for (let i = 0; i < LAYERS; i++) { x.setTransform(1, 0, 0, -1, 0, s); x.drawImage(sheet.image, i % COLS * s, Math.floor(i / COLS) * s, s, s, 0, 0, s, s); data.set(x.getImageData(0, 0, s, s).data, i * s * s * 4); } sheet.dispose();
  const tex = new THREE.DataArrayTexture(data, s, s, LAYERS); tex.format = THREE.RGBAFormat; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true; return { mesh, tex, art, light };
})();
const buildingMaterial = (q, u) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...SKY, ...u, uTex: { value: q.tex }, uArt: { value: q.art }, uLight: { value: q.light } },
  vertexShader: `in vec4 nl, tint; in vec2 lm; out vec3 vP, vN, vT; out vec2 vU, vL; flat out float vK, vE; uniform float uT, uGust; void main(){ vP = position; vN = nl.xyz / 127.; vK = nl.w < 0. ? nl.w + 256. : nl.w; vT = tint.rgb * tint.rgb * (vK == 110. ? 1. : 3.2); vE = tint.a * 25.5; vU = uv / 4096.; vL = lm; if (vK < 109. && tint.a > .004) { float k = tint.a * uGust, ph = uT * 7. - position.x * 5. + position.z * 1.3; vP += vec3(.16 * k + .05 * k * sin(ph), .03 * k * sin(ph * 1.3 + 1.), .13 * k * sin(ph + position.y * 2.) + .06 * k * sin(uT * 13. + position.y * 7.)); } gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.); }`,
  fragmentShader: `precision highp float; precision highp sampler2DArray; in vec3 vP, vN, vT; in vec2 vU, vL; flat in float vK, vE; layout(location=0) out vec4 o; uniform sampler2DArray uTex; uniform sampler2D uArt, uLight; uniform highp sampler2DShadow uShadow; uniform mat4 uShadowM; uniform vec3 uShop, uFeet[2]; uniform float uSunK, uLampK, uKey; ${skyGLSL}
    void main(){ vec2 dx = dFdx(vU), dy = dFdy(vU); if (vK > 109.) { o = vec4(vT * vE * uLampK, 1.); return; }
      vec3 a = vec3(1.); float gloss = .25, bump = 0.; if (vK < 40.) { a = textureGrad(uTex, vec3(vU, vK), dx, dy).rgb; if (vK < ${TILES}.) { gloss = vK == 0. ? .85 : vK == 5. ? 1. : vK == 7. ? .5 : vK > 7. && vK < 10. ? 0. : .22; bump = vK > 7. && vK < 10. ? 0. : 1.; } } else if (vK < 102.) { a = textureGrad(uArt, vU, dx, dy).rgb; if (vK > 100.) { if (a.r < .5) discard; a = vec3(1.); } gloss = .3; } else gloss = .7;
      float h = dot(a, vec3(.34)); a = pow(a, vec3(2.2)) * vT; if (vK == 0.) { vec2 q = vP.xz; float n = fract(sin(dot(floor(q * 90.), vec2(12.9, 78.2))) * 43758.5), s = sin(q.y * 2.3 + 1.) * .25 + sin(q.y * 5.1 + q.x * 3.) * .12, d = smoothstep(-1.55 + s, -2.9, q.x) * (1. - smoothstep(1.7, 2.6, abs(q.y))); a = mix(a, vec3(.50, .38, .22) * (.75 + .5 * n), d * (.35 + .6 * step(1. - d * .9, n))); gloss *= 1. - d; }   // sand that blows in at the door
      vec3 V = vP + uShop - cameraPosition; float dist = length(V); V /= dist; vec3 N = normalize(vN); if (dot(N, V) > 0.) N = -N;
      vec3 day = texture(uLight, vec2(vL.x * .5, vL.y)).rgb, lamp = texture(uLight, vec2(vL.x * .5 + .5, vL.y)).rgb; day *= day * 4.; lamp *= lamp * 4.; float lum = dot(day, vec3(.34));
      if (dist < 30.) { vec4 s = uShadowM * vec4(vP + uShop + N * .02, 1.); vec3 c = s.xyz * .5 + .5; if (c.x > .01 && c.y > .01 && c.x < .99 && c.y < .99) { float q = 0.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) q += texture(uShadow, vec3(c.xy + vec2(x, y) * .0014, c.z - .0012)); q = 1. - q / 9.; if (uKey > .5) lamp *= 1. - .62 * q * smoothstep(0., .3, abs(N.y) + .2); else day *= 1. - .82 * smoothstep(.28, .60, lum) * q; } }
      day = mix(min(day, vec3(.30, .34, .40)) * 1.1, day, uSunK) * uDay; vec3 L = day * 1.25 + lamp * uLampK * 1.7 + .035; for (int i = 0; i < 2; i++) { vec3 q = vP + uShop - uFeet[i]; L *= 1. - .50 * exp(-dot(q.xz, q.xz) / .055) * smoothstep(.30, .02, abs(q.y)) * smoothstep(.5, .9, N.y); }   // feet stand on the floor
      vec3 c = a * L;
      // polish: the sky in the open front lies on the floor and the counter, and lamps glint
      if (gloss > 0.) { vec3 M = N; if (bump > 0. && dist < 9.) { vec3 sx = dFdx(vP), sy = dFdy(vP), r1 = cross(sy, N), r2 = cross(N, sx); float det = dot(sx, r1); M = normalize(abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2) * .012 * smoothstep(9., 3., dist)); } vec3 R = reflect(V, M); float nv = max(0., -dot(V, M)), F = .035 + .965 * pow(1. - nv, 5.); bool room = abs(vP.z) < ${(W + .03).toFixed(2)} && abs(vP.x) < ${(D + .03).toFixed(2)}; vec3 e;
        if (room) { float t = (-${D.toFixed(2)} - vP.x) / min(R.x, -1e-4), y = vP.y + R.y * t, w = vP.z + R.z * t, f = .05 + .10 * t; e = L * .30; if (R.x < 0.) e += skyLod(normalize(vec3(R.x, max(R.y, .02), R.z)), 5.) * .8 * uDay * smoothstep(${SHOP.door.toFixed(2)} + f, ${SHOP.door.toFixed(2)} - f, abs(w)) * smoothstep(2.42 + f, 2.42 - f, y) * smoothstep(-f, f, y); }
        else e = skyLod(normalize(vec3(R.x, abs(R.y), R.z)), 5.5) * min(1., .25 + lum); c += e * F * gloss; }
      o = vec4(applyHaze(c, V, dist, .00011), 1.); }` });
const paper = () => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
export class ShopModel {
  // ready(object): a promise that its shaders are translated
  constructor(assets, ready = () => Promise.resolve()) {
    this.A = assets; this.warm = ready; this.group = new THREE.Group(); this.at = { value: v() }; this.items = []; const mat = (o, t) => indoors(new THREE.MeshStandardMaterial({ roughness: .6, side: THREE.DoubleSide, ...o }), this.at, t); this.u = { uShop: this.at, uShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() }, uFeet: { value: [v(0, -99), v(0, -99)] }, uSunK: { value: 1 }, uLampK: { value: 1 }, uKey: KEY, uT: { value: 0 }, uGust: { value: 1 } };
    this.bag = bagShape(); this.bag0 = bagShape(0); this.mat = mat; const put = (part, id, pos, turn, n) => this.items.push({ part, id, home: v(...pos), turn, n: v(...n), out: 0, spin: 0, g: null });
    Object.keys(KITES).forEach((id, i) => put('kite', id, [-1.80 + i * .90, 1.18, -W + .27], 0, [0, 0, 1])); Object.keys(BOARDS).forEach((id, i) => put('board', id, [-2.22 + i * .62, .15 + (BOARDS[id].shape.L || 1.38) / 2, W - .15], 0, [0, 0, -1])); Object.keys(HARNESSES).forEach((id, i) => put('harness', id, [D - .285, 1.02, -2.95 + i * .9], 0, [-1, 0, 0]));
    this.kite = null; this.open = 0; this.group.visible = false;
  }
  // fetched when you come near, or open the shop from the menu
  load() { return this.loading ||= store().then(q => { const m = this.hut = new THREE.Mesh(q.mesh, buildingMaterial(q, this.u)); m.frustumCulled = false; m.castShadow = true;
    // the room, one thing for sale and one kite blown up: with these three shaders ready, nothing in here stalls
    const g = new THREE.Group(), thing = new THREE.Mesh(this.bag, this.mat({ map: paper(), roughness: .6 }, 'm')); thing.receiveShadow = true; g.add(m, thing, new THREE.Mesh(this.bag, this.cloth(paper(), .5, { uOpen: { value: 0 }, uT: { value: 0 } }))); return this.warm(g).then(() => { this.group.add(m); this.ready = true; }); }).catch(e => { this.loading = null; throw e; }); }
  // everything is made one at a time while you walk up, so nothing stalls
  make(it) {
    const B = it.part === 'kite' ? KITES[it.id] : it.part === 'board' ? BOARDS[it.id] : HARNESSES[it.id], b = BRANDS[B.brand], g = it.g = new THREE.Group(); let m;
    if (it.part === 'kite') { const map = paintBag(b.c, B.name, b.name, B.art); m = new THREE.Mesh(this.bag, this.mat({ map, roughness: .78 }, 'm')); for (const [k, y] of [[0, .64], [1, .20]]) { const q = new THREE.Mesh(this.bag0, m.material); q.scale.setScalar(k ? .78 : .62); q.rotation.z = Math.PI / 2; q.position.set(it.home.x, y, it.home.z); q.receiveShadow = true; this.group.add(q); } }
    if (it.part === 'board') { m = new THREE.Mesh(boardShape(B.shape, B.feet), this.mat({ map: paintBoard(b.c, B.name, it.id, b.name, KITES[MAKER[B.brand]].art, `${Math.round((B.shape.L || 1.38) * 100)} x ${Math.round((B.shape.W || .41) * 100)}`, .5), roughness: .35 }, 'm')); m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(v(0, 1, 0), v(0, 0, -1), v(-1, 0, 0))); }
    if (it.part === 'harness') { m = new THREE.Mesh(harnessShape(it.id === 'seat'), this.mat({ map: paintHarness(B.c, B.name, b.name, it.id), roughness: it.id === 'hard' ? .38 : .72 }, 'm')); m.rotation.y = Math.PI / 2; }
    m.receiveShadow = true; m.castShadow = true; g.add(m); g.position.copy(it.home); g.userData.it = it; this.group.add(g);
  }
  cloth(map, r, u) { const m = this.mat({ map, roughness: r, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: .16 }, 'k'), was = m.onBeforeCompile; m.onBeforeCompile = (h, R) => { was(h, R); Object.assign(h.uniforms, u); h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nuniform float uOpen, uT;').replace('#include <begin_vertex>', `vec3 transformed = position; { float a = abs(position.x) / 2.8, o = smoothstep(a * .62, a * .62 + .38, uOpen), air = smoothstep(.45, 1., uOpen);
        transformed.x *= mix(.05, 1., o); transformed.y = mix(-.75 + position.y * .10 + .05 * sin(position.x * 9.), position.y, o * .6 + .4 * air); transformed.z = mix(.35 + position.z * .22 + .07 * sin(position.x * 13. + position.y * 8.), position.z, o * .5 + .5 * air); transformed.y += sin(uT * 9. + position.x * 4. + position.z * 3.) * .05 * (1. - air) * o + sin(uT * 3.1 + position.x * 3.) * .012; }`); }; return m; }
  // the kite of the bag you are looking at, unrolled and pumped up in front of the shelf
  preview(id, l) {
    const k = id && id + JSON.stringify(l); if (this.kiteKey === k) return; const same = this.kiteId === id; this.kiteKey = k; this.kiteId = id; if (this.kite) { this.kite.map.dispose(); if (!same) { this.group.remove(this.kite.g); this.kite.geos.forEach(g => g.dispose()); this.kite = null; } } if (!id) return;
    const K = KITES[id]; if (this.kite) { const map = paintKite(l, K.shape.struts); this.kite.map = map; for (const m of this.kite.g.children) { m.material.map = map; m.material.emissiveMap = map; } return; } const s = kiteShape(K.shape), map = paintKite(l, s.struts), g = new THREE.Group(); this.open = 0; const u = { uOpen: { value: 0 }, uT: { value: 0 } };
    for (const [q, r] of [[s.canopy, .62], [s.frame, .45]]) { const m = this.cloth(map, r, u); const o = new THREE.Mesh(q, m); o.frustumCulled = false; g.add(o); }
    this.kite = { g, map, u, geos: [s.canopy, s.frame] }; g.scale.setScalar(.235); this.group.add(g);
  }
  // sel: { part, id } or a set of ids; S: where you are
  update(pos, t, dt, cam, sel, hover, feet) {
    const s = shopAt(pos.z), far = Math.hypot(cam.x - s.x, cam.z - s.z); if (far < 330) this.load().catch(() => {}); this.group.visible = far < 900 && !!this.ready; if (!this.ready) return; if (!this.group.visible) return; this.u.uT.value = t % 1000; { const f = this.u.uFeet.value, p = feet || []; for (const i of [0, 1]) if (p[i]) f[i].set(p[i].x, p[i].y, p[i].z); else f[i].y = -99; } this.group.position.set(s.x, s.y, s.z); this.at.value.set(s.x, s.y, s.z); const inside = !!inShop(pos.x, pos.z, 1.2); this.hut.castShadow = !KEY.value && (inside || far < 9); if (far < 70) { const n = this.items.find(i => !i.g); if (n) this.make(n); }
    for (const i of this.items) { if (!i.g) continue; i.g.visible = far < 90; const on = sel && (sel.set ? sel.set[i.part] === i.id : sel.part === i.part && sel.id === i.id), hot = hover === i; i.out = ease(i.out, on ? 1 : hot ? .22 : 0, 6, dt); i.spin = on && !sel.set ? i.spin + dt : ease(i.spin % (Math.PI * 2 / .6), 0, 5, dt); const o = i.out, sw = Math.sin(i.spin * .6), g = i.g; g.position.copy(i.home).addScaledVector(i.n, (i.part === 'board' ? .62 : .46) * o); if (i.part === 'kite') g.rotation.set(0, .55 * sw * o, 0); if (i.part === 'board') g.rotation.set(0, (sel?.set ? 0 : i.spin * .8 * Math.min(1, o * 2)), 0); if (i.part === 'harness') g.rotation.set(0, (sel?.set ? Math.PI * o : Math.PI * o + .9 * sw * o), 0); g.position.y += (i.part === 'kite' ? .02 : .04) * o; }
    const k = this.kite; if (k) { const it = this.items.find(i => i.part === 'kite' && i.id === this.kiteId); this.open = Math.min(1, this.open + dt / 1.5); k.u.uOpen.value = this.open * this.open * (3 - 2 * this.open); k.u.uT.value = t; k.g.position.set(it.home.x + .02, 1.97 + .02 * Math.sin(t * 1.3), -W + 1.3); k.g.quaternion.setFromEuler(new THREE.Euler(.06 * Math.sin(t * .7), .45 * Math.sin(t * .45), .04 * Math.sin(t * .9), 'YXZ')).multiply(POSE); }
  }
  // what the pointer is on
  pick(ray) { let b = null, d = 1e9; for (const i of this.items) { if (!i.g) continue; const h = ray.intersectObject(i.g, true)[0]; if (h && h.distance < d) { d = h.distance; b = i; } } return b; }
  world(p) { return p.clone().add(this.group.position); }
}
// where the camera stands, in the room
export const SHOTS = {
  talk: { p: [-.42, 1.70, 1.92], to: [2.28, 1.44, 1.22], fov: 38 }, pitch: { p: [-.34, 1.68, 1.86], to: [2.28, 1.46, 1.46], fov: 40 }, you: ([u, w]) => ({ p: [u + 1.42, 1.64, w + .92], to: [u, 1.52, w - .10], fov: 32 }), room: { p: [-3.4, 1.72, .5], to: [2.4, 1.15, .35], fov: 60 },
  kite: i => ({ p: [i.home.x + .42, 1.80, -W + 3.25], to: [i.home.x + .55, 1.66, -W], fov: 46 }), board: i => ({ p: [i.home.x - .32, 1.18, W - 3.1], to: [i.home.x - .42, .96, W], fov: 42 }), harness: i => ({ p: [D - 2.05, 1.38, i.home.z + .10], to: [D, 1.10, i.home.z + .30], fov: 38 }),
};
