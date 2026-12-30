// Tarifa: the long beach, the big dune, green hills with wind turbines, and other kiters out on the water.
import * as THREE from '../../vendor/three.module.js';
import { SKY, skyGLSL, shoreGLSL, shoreLine, PERIOD, PHOTO, SUN, fl, v3 } from './common.js';
import { plants, PLANTS } from './plants.js';
import { ground, SPOT, DUNE, bargeAt, pierAt, toBridge } from '../sim/spot.js';
import { CREW, Kiter, act, state } from './kiters.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const noiseText = () => /* glsl */`
float hh(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.y * 7.13); }
float vz(vec2 p, float n){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); vec2 a = vec2(i.x, mod(i.y, n)), b = vec2(i.x, mod(i.y + 1., n)); return mix(mix(hh(a), hh(a + vec2(1,0)), f.x), mix(hh(b), hh(b + vec2(1,0)), f.x), f.y); }
float fb(vec2 p, float s){ float v = 0., a = .5, n = ${PERIOD.toFixed(1)} / s; p /= s; for (int i = 0; i < 5; i++){ v += a * vz(p, n); p *= 2.; n *= 2.; a *= .5; } return v; }
// the hills made by blender/land.py: 512 x 400 heights over 2048 m of coast and 2600 m inland
uniform highp sampler2D uHillH; float hillT(int x, int y){ vec2 q = floor(texelFetch(uHillH, ivec2(x & 511, clamp(y, 0, 399)), 0).rg * 255. + .5); return (q.x * 256. + q.y) * ${(SPOT.hills.high / 65535).toFixed(8)}; }
float hillAt(float d, float z){ vec2 q = vec2(z / 4., (d - 150.) / 6.5); ivec2 i = ivec2(floor(q)); vec2 f = q - floor(q); return mix(mix(hillT(i.x, i.y), hillT(i.x + 1, i.y), f.x), mix(hillT(i.x, i.y + 1), hillT(i.x + 1, i.y + 1), f.x), f.y); }
float fb3(vec2 p, float s){ float n = ${PERIOD.toFixed(1)} / s; p /= s; return .53 * vz(p, n) + .28 * vz(p * 2., n * 2.) + .16 * vz(p * 4., n * 4.); }   // the finer grain comes from the photos
float land(float d, float z){ float zz = mod(z, ${PERIOD.toFixed(1)}); float h = d < 0. ? d * .06 : min(d * ${fl(SPOT.beach.rise)}, ${fl(SPOT.beach.flat)}) + smoothstep(38., 75., d) * ${fl(SPOT.rough)} * vz(vec2(d, z) / 32., 128.);
  float dz = (zz - ${fl(SPOT.big.z)}) / ${fl(SPOT.big.wide)}, du = exp(-dz * dz) ; h += du * ${fl(SPOT.big.high)} * smoothstep(20., 210., d) * smoothstep(620., 240., d) * (.85 + .25 * vz(vec2(d, z) / 64., 64.));
  float po = mod(zz - 170. + 512., 1024.) - 512. - 62.; h += exp(-po * po / 289.) * ${fl(DUNE.high)} * smoothstep(82., 56., d) * smoothstep(42., 52., d) * step(0., d);
  float hill = 0.; if (d > 120.) hill = smoothstep(120., 600., d) * ${fl(SPOT.inland)} * fb(vec2(d, z) + 77., 256.); if (d > 190.) hill += smoothstep(190., 460., d) * smoothstep(3300., 2750., d) * hillAt(d, z) * (.86 + .24 * sin(z * ${(2 * Math.PI / PERIOD).toFixed(8)})); return h + hill; }`;
const landFrag = (near, noise) => /* glsl */`${near ? '#define NEAR' : ''}
precision highp float; in vec3 vP; in float vD; layout(location=0) out vec4 o; uniform float uTime; uniform highp sampler2DShadow uShadow; uniform mat4 uShadowM; uniform sampler2D uHillN, uHillC, uSand, uGrass; ${skyGLSL} ${noise}
        void main(){ float z = mod(vP.z, ${PERIOD.toFixed(1)}), e = 1.5 + max(vD, 0.) * .006; float hb = smoothstep(200., 460., vD); vec3 N = vec3(0., 1., 0.); if (hb < 1.) { float h0 = land(vD, z), hx = land(vD + e, z), hz = land(vD, z + e); N = normalize(vec3(h0 - hx, e, h0 - hz)); }
          vec2 hu = vec2(vP.z / 2048., (vD - 150.) / 2600.); vec3 hn = vD > 200. ? texture(uHillN, hu).rgb : vec3(.5, .5, .8); vec2 hs = hn.rg * 2. - 1.; float ao = mix(1., clamp(hn.b * 1.25, .4, 1.15), hb); N = normalize(mix(N, vec3(hs.x, sqrt(max(.05, 1. - dot(hs, hs))), hs.y), hb));
          float grain = 1., sh = 1.;
          #ifdef NEAR
          // up close: wind ripples, grain, old footprints and the rider's shadow
          float far = length(vP - cameraPosition), k = exp(-far / 26.) - .02, dry = smoothstep(2., 11., vD); if (k > 0.) { vec2 q = vec2(vD, z); float w = vz(q / 1.7, 2409.) * 2.2 + vz(q / 5.3, 772.) * 3.; float rip = sin(vD * 21. + w * 3.2), dents = vz(q * 2.6, 10649.);
          N = normalize(N + vec3(cos(vD * 21. + w * 3.2) * .16 * dry, 0., (vz(q * 9. + 3., 36864.) - .5) * .22) * k + vec3(dents - .5, 0., vz(q * 2.6 + 40., 10649.) - .5) * .34 * dry * k);
          grain = 1. + ((vz(q * 60., 245760.) - .5) * .34 + rip * .035 * dry + (dents - .5) * .16) * k; }
          if (far < 60.) { vec4 s = uShadowM * vec4(vP, 1.); vec3 c = s.xyz * .5 + .5; if (c.x > .01 && c.y > .01 && c.x < .99 && c.y < .99 && far < 60.) { float a = 0.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) a += texture(uShadow, vec3(c.xy + vec2(x, y) * .0014, c.z - .0008)); sh = a / 9.; } }
          #endif
         
          float dist0 = length(vP - cameraPosition), n1 = .5, n2 = .5; if (vD < 480.) { n1 = fb3(vec2(vD, z), 64.); n2 = dist0 < 260. ? fb3(vec2(vD, z) + 31., 16.) : vz((vec2(vD, z) + 31.) / 16., 256.) * .7 + .15; } float dune = ${SPOT.big.high > 9 ? '1.' : '0.'} * exp(-pow((z - ${fl(SPOT.big.z)}) / ${fl(SPOT.big.wide + 50)}, 2.)) * smoothstep(700., 380., vD);
          // sand from a photo at two sizes, so the repeat does not show; wet and dark near the water
          vec2 sq = vP.xz; float s1 = .5, s2 = .5; vec3 V = vP - cameraPosition; float dist = length(V); if (dist < 420. && vD < 480.) { s2 = texture(uSand, sq.yx / 7.1 + .37).r; if (dist < 34.) s1 = mix(texture(uSand, sq / 2.3).r, .5, smoothstep(16., 34., dist)); } vec3 sand = mix(${v3(SPOT.sand[0])}, ${v3(SPOT.sand[1])}, n1); float damp = 1. - smoothstep(1., 13. + 6. * n1, vD); sand *= mix(1., .42, damp) * (.9 + .2 * n2) * (.30 + .85 * s1 + .55 * s2);
          // what the last tides left: two broken lines of seaweed, and shells
          if (vD > 4. && vD < 19. && dist < 420.) for (int t = 0; t < 2; t++) { float at = (t == 0 ? 8.5 : 15.) + 1.9 * sin(vP.z * .071 + float(t) * 2.) + 1.1 * sin(vP.z * .23), w = (vD - at) / (.12 + .5 * n2); if (abs(w) > 1.8) continue; float weed = exp(-w * w) * smoothstep(.42, .62, vz(vec2(vD * 9., z * 4.), 16384.) * .6 + vz(vec2(vD * 2.6, z * 1.), 4096.) * .5) * smoothstep(.42, .62, vz(vec2(vD, z) / 4. + float(t) * 9., 1024.)); sand = mix(sand, vec3(.075, .058, .032) * (.4 + 1.3 * s1), weed * .8); }
          vec2 sc = floor(sq * 3.1), sf = fract(sq * 3.1) - .5; if (vD > 3. && vD < 24. && dist < 40. && hh(sc + 7.) > .965) { vec2 c = sf - (vec2(hh(sc + 1.), hh(sc + 2.)) - .5) * .6; float sz = .05 + .07 * hh(sc + 3.); sand = mix(sand, mix(vec3(.80, .72, .62), vec3(.62, .42, .34), hh(sc + 4.)), (1. - smoothstep(sz * .8, sz, length(c * vec2(1., 1.5)))) * smoothstep(40., 14., length(vP - cameraPosition))); }
          // the hills in full colour, with blades of grass up close
          float gd = dist < 1400. && vD > 40. ? texture(uGrass, sq / 3.1).r * .6 + texture(uGrass, sq.yx / 13.7).r * .4 : .5; vec3 hc = vD > 40. ? texture(uHillC, hu).rgb * 1.55 : vec3(.1); hc = mix(vec3(dot(hc, vec3(.33, .5, .17))), hc, .80); vec3 grass = hc * mix(1., .35 + 1.3 * gd, .35 + .65 * exp(-dist / 260.));
          float veg = smoothstep(.0, .22, smoothstep(55., 130., vD + (n1 - .5) * 120.) * (1. - dune * .93) - .30 + (gd - .5) * .5 + (n2 - .5) * .35) * ${fl(SPOT.green)}; vec3 alb = mix(sand, grass, veg) * mix(grain, 1., veg * .6); float nl = max(dot(N, SUN), 0.) * mix(1., ao, .5); vec3 amb = skyLod(vec3(0., 1., 0.), 7.) * (.55 + .45 * N.y); vec3 c = alb * (amb * .72 * ao + SUNC * nl * 3.6 * sh);
          // the strip the waves have just left is a mirror
          float wet = smoothstep(5.5 + 2.5 * n2, .6, vD) * smoothstep(-5., -4., vD); if (wet > .01) { vec3 M = normalize(vec3(N.x * .5, 1., N.z * .5) + vec3(0., 0., (s1 - .5) * .10)), R = reflect(V / dist, M); R.y = abs(R.y); float fr = .03 + .97 * pow(1. - max(dot(-V / dist, M), 0.), 5.); c = mix(c, skyLod(R, 2.5), min(.85, fr * 1.15) * wet) + SUNC * pow(max(dot(R, SUN), 0.), 260.) * 7. * wet * sh; }
          c = applyHaze(c, V / dist, dist, .00013); o = vec4(c, 1.); }`;
export class Shore {
  constructor(sky, q) {
    const noise = noiseText(); this.group = new THREE.Group(); const NX = 96, NZ = q.shoreZ, pos = [], idx = [];
    for (let i = 0; i <= NX; i++) { const f = i / NX, d = -40 + 75 * f + 3300 * Math.pow(f, 2.6); for (let k = 0; k <= NZ; k++) pos.push(d, 0, k / NZ * PERIOD); }
    for (let i = 0; i < NX; i++) for (let k = 0; k < NZ; k++) { const a = i * (NZ + 1) + k, b = a + NZ + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.instanceCount = 3; g.setAttribute('off', new THREE.InstancedBufferAttribute(new Float32Array([-1, 0, 1]), 1));
    this.u = { ...SKY, ...PHOTO, uBase: { value: 0 }, uCam: { value: new THREE.Vector2() }, uNear: { value: 0 }, uTime: { value: 0 }, uShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() } };
    this.land = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, side: THREE.DoubleSide,
      vertexShader: /* glsl */`in float off; uniform float uBase, uNear; uniform vec2 uCam; out vec3 vP; out float vD; ${shoreGLSL} ${noise} void main(){ float z = position.z + (off + uBase) * ${PERIOD.toFixed(1)}; vD = position.x; float near = uNear * smoothstep(540., 480., abs(z - uCam.y)) * smoothstep(248., 212., vD); vP = vec3(shoreLine(position.z) + position.x, land(position.x, position.z) - near * 4., z); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
      fragmentShader: landFrag(false, noise) })); this.land.frustumCulled = false; this.group.add(this.land);
    // a finer strip near you, smooth enough to walk on: 128 m pieces laid out around the camera
    { const ND = 184, NC = 32, p = [], ix = []; for (let i = 0; i <= ND; i++) for (let k = 0; k <= NC; k++) p.push(-40 + i / ND * 290, 0, k / NC * 128); for (let i = 0; i < ND; i++) for (let k = 0; k < NC; k++) { const a = i * (NC + 1) + k, b = a + NC + 1; ix.push(a, a + 1, b, a + 1, b + 1, b); }
      const f = new THREE.InstancedBufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); f.setIndex(ix); f.instanceCount = 9; f.setAttribute('off', new THREE.InstancedBufferAttribute(new Float32Array([-4, -3, -2, -1, 0, 1, 2, 3, 4]), 1));
      this.near = new THREE.Mesh(f, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, side: THREE.DoubleSide, fragmentShader: landFrag(true, noise),
        vertexShader: /* glsl */`in float off; uniform vec2 uCam; out vec3 vP; out float vD; ${shoreGLSL} ${noise} void main(){ float z = position.z + (off + floor(uCam.y / 128.)) * 128.; vD = position.x; vP = vec3(shoreLine(z) + position.x, land(position.x, mod(z, ${PERIOD.toFixed(1)})), z); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }` })); this.near.frustumCulled = false; this.group.add(this.near); }
    this.group.add(this.plants = plants(this.u, noise, PLANTS[q.shoreZ < 200 ? 'low' : q.shoreZ < 400 ? 'medium' : 'high']));
    if (!SPOT.mills) return;
    // turbines on the ridge, turning in the vertex shader
    const tv = [], ti = [], bl = []; const quad = (a, b, w0, w1, k) => { const i = tv.length / 3; tv.push(a[0] - w0, a[1], a[2], a[0] + w0, a[1], a[2], b[0] + w1, b[1], b[2], b[0] - w1, b[1], b[2]); bl.push(k, k, k, k); ti.push(i, i + 1, i + 2, i, i + 2, i + 3); };
    quad([0, 0, 0], [0, 62, 0], 2.0, 1.1, 0); for (let k = 0; k < 3; k++) quad([0, 0, 0], [0, 31, 0], 1.4, .25, k + 1);
    const tg = new THREE.InstancedBufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tv, 3)); tg.setAttribute('bl', new THREE.Float32BufferAttribute(bl, 1)); tg.setIndex(ti); const io = []; for (let i = 0; i < 16; i++) for (let k = -1; k < 2; k++) io.push(1500 + 260 * Math.sin(i * 2.1), i * 256 + 40 * Math.sin(i * 5), k, i * 1.7); tg.setAttribute('io', new THREE.InstancedBufferAttribute(new Float32Array(io), 4)); tg.instanceCount = 48;
    const tm = new THREE.Mesh(tg, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, side: THREE.DoubleSide, vertexShader: `in float bl; in vec4 io; uniform float uBase, uTime; out vec3 vP; ${shoreGLSL} ${noise} void main(){ vec3 p = position; if (bl > .5){ float a = uTime * 1.5 + io.w + bl * 2.0944, s = sin(a), c = cos(a); p = vec3(p.x * c - p.y * s, p.x * s + p.y * c + 62., 0.); } p = vec3(0., p.y, p.x); vP = vec3(shoreLine(io.y) + io.x, land(io.x, io.y) - 2., io.y + (io.z + uBase) * ${PERIOD.toFixed(1)}) + p; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`,
      fragmentShader: `precision highp float; in vec3 vP; layout(location=0) out vec4 o; ${skyGLSL} void main(){ vec3 V = vP - cameraPosition; float d = length(V); vec3 c = vec3(.85) * (skyLod(vec3(0.,1.,0.), 7.) + SUNC * 1.5); o = vec4(applyHaze(c, V / d, d, .000105), 1.); }` })); tm.frustumCulled = false; this.group.add(tm);
  }
  update(t, cam) { const off = shoreLine(cam.z) - cam.x; this.near.visible = off < 700; this.plants.children[1].visible = off < 260; this.u.uCam.value.set(cam.x, cam.z); this.u.uNear.value = this.near.visible ? 1 : 0; this.u.uTime.value = t; this.u.uBase.value = Math.floor(cam.z / PERIOD); }
}
// Other riders: they tack up and down, and jump now and then
export class Others {
  constructor(n, rider, gear, tex) {
    this.n = n; this.group = new THREE.Group(); this.k = Array.from({ length: n }, (_, i) => ({ x: -30 + (i * 97 % 310), z: -260 + i * 520 / n + (i % 2) * 40, s: i % 2 ? 1 : -1, v: 8 + (i * 1.7 % 3), next: 4 + i * 3.1, air: 0, T: 1, h: 0, turn: 40 + i * 13, ck: .8 }));
    const tint = CREW.map(c => new THREE.Color(c.kite));
    const inst = (geo, mat, col) => { const m = new THREE.InstancedMesh(geo, mat, n); m.frustumCulled = false; if (col) for (let i = 0; i < n; i++) m.setColorAt(i, tint[i % 8]); this.group.add(m); return m; };
    const canopy = new THREE.MeshStandardMaterial({ map: tex.kite_color, roughness: .6, side: THREE.DoubleSide, emissiveMap: tex.kite_color, emissive: 0x4a3a28 });
    // every kiter has a kite of their own colour: only the strong colours of the cloth change, black and white stay
    canopy.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#ifdef USE_COLOR\n{ vec3 q = diffuseColor.rgb; float hi = max(q.r, max(q.g, q.b)), sat = (hi - min(q.r, min(q.g, q.b))) / max(hi, .01); diffuseColor.rgb = mix(q, vColor.rgb * (hi * 1.05 + .06), smoothstep(.25, .6, sat) * step(.08, hi)); }\n#endif'); };
    this.body = rider.map(p => inst(p.geo, p.mat)); this.can = inst(gear.canopy, canopy, true); this.fr = inst(gear.frame, canopy, false); this.lineP = new Float32Array(n * 4 * 3); this.lg = new THREE.BufferGeometry(); this.lg.setAttribute('position', new THREE.BufferAttribute(this.lineP, 3)); const l = new THREE.LineSegments(this.lg, new THREE.LineBasicMaterial({ color: 0x223038, transparent: true, opacity: .35 })); l.frustumCulled = false; this.group.add(l);
  }
  // the people have arrived: the nearest kiters become real ones
  meet(crowd, gear, tex, n, splash, stamp, wake) { this.wake = wake; this.real = [0, 1].map(m => Array.from({ length: n }, () => { const x = new Kiter(crowd[m ? 'leo' : 'ana'], gear, tex); x.group.visible = false; this.group.add(x.group); return x; })); this.splash = splash; this.stamp = stamp; this.near = n; }
  // they know the spot: round the island, never under the bridge, out of the way of the barge
  clearOf(k, dt) {
    if (SPOT.bridge) { const b = toBridge(k.z); if (Math.abs(b) < 55 && Math.sign(b) === Math.sign(k.s)) { k.s = -k.s; k.turn = 25; } if (Math.abs(b) < 26) k.z -= Math.sign(b) * dt * 9; }
    if (SPOT.barge) { const b = bargeAt(k.z), q = k.x - b.x; if (Math.abs(q) < 22 && Math.abs(k.z - b.z) < 75) k.x += dt * 7 * Math.sign(q || 1); }
    if (SPOT.isle) { const c = pierAt(k.z - SPOT.isle.o) + SPOT.isle.o, u = (k.z - c) / (SPOT.isle.long * 2.1), v = (k.x - shoreLine(c) + SPOT.isle.d) / (SPOT.isle.wide * 2.1); if (u * u + v * v < 1) { k.x += dt * 9 * (v >= 0 ? 1 : -1); if (u * u + v * v < .5 && !k.air) k.x += dt * 14 * (v >= 0 ? 1 : -1); } }
  }
  update(dt, t, waves, me, foot) {
    const eye = me, order = this.real ? [...this.k.keys()].sort((a, b) => Math.hypot(this.k[a].x - eye.x, this.k[a].z - eye.z) - Math.hypot(this.k[b].x - eye.x, this.k[b].z - eye.z)) : [], live = new Set(), used = [new Set(), new Set()]; for (const i of order) { const k = this.k[i], c = CREW[i % CREW.length]; if (live.size >= this.near || Math.hypot(k.x - eye.x, k.z - eye.z) > (foot ? 75 : live.size ? 100 : 170)) break; const pool = this.real[c.m]; let x = pool.findIndex(q => q.of === i); if (x < 0) x = pool.findIndex((q, j) => !used[c.m].has(j) && !order.slice(0, this.near).includes(q.of)); if (x < 0) x = pool.findIndex((q, j) => !used[c.m].has(j)); if (x < 0) continue; used[c.m].add(x); live.add(i); if (pool[x].of !== i) { pool[x].of = i; pool[x].dressAs(c, i); } k.body = pool[x]; }
    if (this.real) for (const p of this.real) for (const x of p) x.group.visible = live.has(x.of); const gone = new THREE.Matrix4().makeScale(0, 0, 0);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), s = {}; const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
    for (const [i, k] of this.k.entries()) {
      // now and then they carve round and ride back the other way: hd goes from one side to the other through downwind
      k.turn -= dt; if (k.turn < 0 && k.a?.mode === 'ride') { k.turn = 26 + 34 * Math.random(); k.s = -k.s; k.next = Math.max(k.next, 5); } k.hd ??= k.s; const h0 = k.hd; k.hd += clamp(k.s - k.hd, -dt * .85, dt * .85); k.carve = Math.abs(k.hd - h0) / Math.max(dt, .001); k.x += Math.sqrt(Math.max(0, 1 - k.hd * k.hd)) * k.v * .7 * (k.pace ?? 1) * dt;
      k.z += k.hd * k.v * (k.pace ?? 1) * dt; k.x += dt * (.4 * Math.sin(t * .05 + i)); if (k.z - me.z > 420) { k.s = -1; } if (k.z - me.z < -420) { k.s = 1; } if (k.z - me.z > 900) k.z -= 1300; if (k.z - me.z < -900) k.z += 1300;
      if (Math.abs(k.x - me.x) < 22 && Math.abs(k.z - me.z) < 60) k.x += dt * 4 * (1 - Math.abs(k.x - me.x) / 22) * Math.sign(k.x - me.x || 1); if (k.x - me.x > 340) k.x -= 520; if (k.x - me.x < -260) k.x += 520; k.x = Math.min(k.x, shoreLine(k.z) - 60); if (SPOT.bridge || SPOT.barge || SPOT.isle) this.clearOf(k, dt);
      k.next -= dt; waves.at(k.x, k.z, t, s); const a = act(k, i, t, dt, s), h = a.h; const ck = k.air ? .15 : .82 + .05 * Math.sin(t + i); k.ck += (ck - k.ck) * (1 - Math.exp(-dt * 2));
      const y = s.y + .06 + h; e.set(k.x, y, k.z); q.setFromAxisAngle(Y.set(0, 1, 0), k.s > 0 ? 0 : 0); m.compose(e, q, X.set(1, 1, k.s)); for (const b of this.body) b.setMatrixAt(i, live.has(i) ? gone : m);
      const n = Y.set(.36, Math.cos(k.ck), k.hd * Math.sin(k.ck)).normalize(); const px = k.x + .3, py = y + .95, pz = k.z; e.set(px + n.x * 24, py + n.y * 24, pz + n.z * 24); Z.set(k.air ? 1 : .55, k.air ? 0 : -.2, k.air ? 0 : -k.hd * .5).addScaledVector(n, -Z.dot(n)).normalize(); X.crossVectors(n, Z); m.makeBasis(X, n, Z).setPosition(e); this.can.setMatrixAt(i, m); this.fr.setMatrixAt(i, m);
      let bx = px, by = py, bz = pz; if (live.has(i)) { const S = state(k, a, t, s, { x: e.x, y: e.y, z: e.z }), b = k.body; b.wind = 30; { const d = Math.hypot(k.x - eye.x, k.z - eye.z); b.detail(d < 26, d < 26); } b.update(S, dt); b.group.updateMatrixWorld(true); bx = b.barC.x; by = b.barC.y; bz = b.barC.z;
        if (a.mode === 'ride' && dt > 0) this.wake(k, b.board.position, new THREE.Vector3(Math.sqrt(Math.max(0, 1 - k.hd * k.hd)), 0, k.hd), k.v * (k.pace ?? 1), s.y, clamp(.28 + .5 * a.load + .5 * k.carve + .4 * a.absorb + .12 * Math.sin(t * 1.3 + i), 0, 1.2), t, dt); }
      if (a.splash) { if (Math.hypot(k.x - eye.x, k.z - eye.z) < 170) { this.splash?.(new THREE.Vector3(k.x, s.y + .1, k.z), new THREE.Vector3(0, 2.5 + 2.5 * a.splash, k.s * k.v * .4), a.splash); this.stamp?.(k.x, k.z, 1.4 + a.splash, .9, t); } a.splash = 0; }
      for (let j = 0; j < 2; j++) { const w = j ? 1 : -1; this.lineP.set([bx, by, bz, e.x + X.x * 1.9 * w - n.x * 1.2, e.y + X.y * 1.9 * w - n.y * 1.2, e.z + X.z * 1.9 * w - n.z * 1.2], (i * 4 + j * 2) * 3); }
    }
    for (const o of [...this.body, this.can, this.fr]) o.instanceMatrix.needsUpdate = true; this.lg.attributes.position.needsUpdate = true;
  }
}
