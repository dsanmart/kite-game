// Spray: clumps of torn water made of hundreds of grains, a curtain off the edge of the board, and single droplets that sparkle.
import * as THREE from '../../vendor/three.module.js';
import { SKY, skyGLSL, Pass, RT } from './common.js';
// daylight on white water: bright and nearly neutral, warmer only when you look into the sun
const light = /* glsl */`vec3 lit(vec3 V, float body, float thin){ float fwd = max(dot(V, SUN), 0.); vec3 up = skyLod(vec3(0., 1., 0.), 7.); up = mix(up, vec3(dot(up, vec3(.33))), .45); return up * mix(.75, 1.30, body) + (vec3(.05, .07, .08) + mix(vec3(.62, .70, .74), vec3(1., .91, .79), smoothstep(.6, 1., uDay)) * mix(.55, 1.75, body) * uDay * uDay) + SUNC * (2.4 * pow(fwd, 5.) + 6. * pow(fwd, 26.)) * thin; }`;
class Pool {
  constructor(n, frag, vert, u) {
    this.n = n; this.i = 0; this.live = 0; this.p = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); this.life = new Float32Array(n).fill(9); this.max = new Float32Array(n).fill(1); this.size = new Float32Array(n); this.grow = new Float32Array(n); this.al = new Float32Array(n); this.seed = new Float32Array(n); this.drag = new Float32Array(n); this.floor = new Float32Array(n);
    const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); for (const x of [this.a, this.b]) x.setUsage(THREE.DynamicDrawUsage); g.setAttribute('A', this.a); g.setAttribute('B', this.b); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: vert, fragmentShader: frag })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }
  add(x, y, z, vx, vy, vz, size, life, al, grow = 1, drag = 1, floor = 99) { const i = this.i; this.i = (i + 1) % this.n; const k = i * 3; this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z; this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz; this.life[i] = 0; this.max[i] = life; this.size[i] = size; this.al[i] = al; this.grow[i] = grow; this.seed[i] = Math.random(); this.drag[i] = drag; this.floor[i] = floor; }
  step(dt, wind, sea, G) {
    let m = 0; const { p, vel: w } = this;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] >= this.max[i]) continue; this.life[i] += dt; const k = i * 3, d = 1 - Math.exp(-dt * this.drag[i]);
      w[k] += (wind - w[k]) * d; w[k + 1] += -G * dt - w[k + 1] * d * .6; w[k + 2] -= w[k + 2] * d; p[k] += w[k] * dt; p[k + 1] += w[k + 1] * dt; p[k + 2] += w[k + 2] * dt;
      if (p[k + 1] < Math.min(sea, this.floor[i]) - .25) { this.life[i] = 9; continue; }
      const f = this.life[i] / this.max[i], A = this.a.array, B = this.b.array, o = m * 4; A[o] = p[k]; A[o + 1] = p[k + 1]; A[o + 2] = p[k + 2]; A[o + 3] = this.size[i] * (1 + this.grow[i] * f); B[o] = this.age ? this.al[i] : this.al[i] * Math.min(1, f * 9) * (1 - f) * (1 - f * .4); B[o + 1] = this.seed[i]; B[o + 2] = w[k + 1]; B[o + 3] = this.age ? f : w[k + 2]; m++;
    }
    this.live = m; this.g.instanceCount = m; this.a.needsUpdate = this.b.needsUpdate = true;
  }
}
// The curtain of water peeling off the edge. Each moment the rail throws a line of water outwards; joined up, those lines
// make a thin fan that tears into strands and drops as it falls.
const LN = 44, LM = 10, LIFE = .62;
class Sheet {
  constructor(u) {
    this.L = []; const n = LN * LM; this.pos = new Float32Array(n * 3); this.dat = new Float32Array(n * 4); const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('D', new THREE.BufferAttribute(this.dat, 4).setUsage(THREE.DynamicDrawUsage)); const ix = []; for (let i = 0; i < LN - 1; i++) for (let j = 0; j < LM - 1; j++) { const a = i * LM + j, b = a + LM; ix.push(a, b, a + 1, b, b + 1, a + 1); } g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'in vec4 D; out vec4 vD; out vec3 vP; void main(){ vD = D; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: `precision highp float; in vec4 vD; in vec3 vP; layout(location=0) out vec4 o; uniform sampler2D uSplat; ${skyGLSL} ${light}
        // f: 0 at the board, 1 at the lip. The curtain is whole where it leaves the board and tears into fingers and grains on the way out
        void main(){ float f = vD.x, age = vD.y, s = vD.z; vec2 a1 = vec2(s * .62 + f * .10, f * .55), a2 = vec2(s * 1.55 + 3.7 - f * .15, f * 1.05 + .3); vec4 A = texture(uSplat, a1), B = texture(uSplat, a2), C = texture(uSplat, vec2(s * .23, f * .12 + .6));
          float body = A.b * .55 + B.b * .30 + C.b * .35, tear = mix(.16, .90, smoothstep(.0, 1., f * .70 + age * .85)); float whole = smoothstep(tear - .12, tear + .16, body + .30 * (1. - f)), grain = smoothstep(.35, .75, max(A.r, B.r * .9)) * smoothstep(tear - .42, tear + .02, body + .2 * (1. - f)); float al = max(whole * mix(.90, .66, f) * mix(.45, 1., smoothstep(.12, .55, A.r * .5 + body * .75)), grain * .9) * smoothstep(1., .72, age) * smoothstep(1., .82, f) * smoothstep(-.02, .20, f + .30 * (1. - smoothstep(.0, .35, age))) * vD.w; if (al < .02) discard;
          vec3 V = normalize(vP - cameraPosition); vec3 c = lit(V, clamp(-.15 + .85 * A.g + .35 * B.g + .25 * A.r, 0., 1.), 1. - .6 * whole) * mix(vec3(.80, .95, .98), vec3(1.), smoothstep(.0, .5, f + A.r * .5)); o = vec4(c * al, al); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.run = 0; this.t = 0;
  }
  // out: the side the base of the board faces. That is where the water goes
  feed(mid, tail, out, T, sp, s, vel, dt) { this.t += dt; if (this.t < .013) return; this.run += sp * this.t; this.t = 0; const j = this.j = (this.j || 0) * .8 + (Math.random() - .5) * .5, w = (.9 + 2.3 * s) * (1 + .5 * j), up = (1.2 + 2.7 * s) * (1 + .6 * j); this.L.unshift({ p: mid.clone().lerp(tail, .80), v: new THREE.Vector3(out.x * w + T.x * sp * .34, up, out.z * w + T.z * sp * .34), age: 0, s: this.run, a: Math.min(1, .15 + s * 1.5) }); if (this.L.length > LN) this.L.length = LN; }
  step(dt) {
    const life = LIFE; let n = 0; for (const l of this.L) { l.age += dt; if (l.age < life) n++; } this.L.length = Math.min(this.L.length, n); const { pos, dat } = this;
    for (let i = 0; i < LN; i++) { const l = this.L[Math.min(i, n - 1)]; for (let j = 0; j < LM; j++) { const k = i * LM + j, f = j / (LM - 1); if (!l) { dat[k * 4 + 3] = 0; continue; } const t = l.age, m = .10 + .90 * f, sd = l.v; pos[k * 3] = l.p.x + sd.x * m * t; pos[k * 3 + 1] = Math.max(l.p.y - .10, l.p.y + sd.y * (.08 + .92 * Math.pow(f, .8)) * t - 4.9 * t * t); pos[k * 3 + 2] = l.p.z + sd.z * m * t; dat[k * 4] = f; dat[k * 4 + 1] = Math.min(1, t / life); dat[k * 4 + 2] = l.s; dat[k * 4 + 3] = i >= n - 1 ? 0 : l.a; } }
    this.g.attributes.position.needsUpdate = this.g.attributes.D.needsUpdate = true; this.mesh.visible = n > 2;
  }
}
// a tiling sheet of torn water, drawn once: r = single grains, g = how much light each bit catches, b = thickness
let splat; const splatter = r => { if (splat && splat.r === r) return splat.t.texture; const t = RT(1024, 1024, { type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); t.texture.anisotropy = 4;
  new Pass(/* glsl */`vec3 h3(vec2 p){ vec3 a = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); a += dot(a, a.yxz + 33.33); return fract((a.xxy + a.yzz) * a.zyx); }
    float vn(vec2 p, float n){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h3(mod(i,n)).x, h3(mod(i+vec2(1,0),n)).x, f.x), mix(h3(mod(i+vec2(0,1),n)).x, h3(mod(i+vec2(1,1),n)).x, f.x), f.y); }
    // round beads on a jittered grid; dens decides how many and how big
    vec2 beads(vec2 u, float n, float dens){ vec2 p = u * n, i = floor(p), f = fract(p); vec2 o = vec2(0.); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++){ vec2 g = vec2(x, y); vec3 k = h3(mod(i + g, n) + n * 1.7); if (k.z > dens) continue; float R = mix(.16, .52, k.z / max(dens, .01) * fract(k.x * 17.)) ; float d = length(g + k.xy - f) / R; if (d < 1.) { float z = sqrt(1. - d * d); if (z > o.x) o = vec2(z, .35 + .65 * clamp(dot(vec3((f - g - k.xy) / R, z), vec3(-.35, .62, .70)), 0., 1.)); } } return o; }
    void main(){ vec2 w = vUv + .020 * vec2(vn(vUv * 12., 12.) - .5, vn(vUv * 12. + 5., 12.) - .5); vec2 c = fract(vUv * 4.) * 2. - 1.; float n = vn(w * 16., 16.) * .42 + vn(w * 32., 32.) * .28 + vn(w * 64., 64.) * .18 + vn(w * 128., 128.) * .12; float str = 1. - abs(2. * vn(w * vec2(40., 14.), 0. + 1e4) - 1.); float th = clamp((n - .28) * 1.9, 0., 1.) * .8 + .2 * str * n;
      vec2 a = beads(w, 84., .02 + th * .30), b = beads(vUv + .13, 176., .16 + th * .55), d = beads(vUv + .37, 330., .30 + th * .65); float g = max(a.x * .95, max(b.x * .92, d.x * .88)), l = a.x > .1 ? a.y : b.x > .1 ? b.y : d.y; l = mix(.35 + .5 * vn(w * 90., 90.), max(l, .2), smoothstep(.1, .5, g)); o = vec4(g, l, th, 1.); }`).render(r, t); r.setRenderTarget(null); splat = { r, t }; return t.texture; };
export class Spray {
  constructor(sky, q, r) {
    this.u = { ...SKY, uCam: { value: new THREE.Vector3() }, uRider: { value: new THREE.Vector3() }, uSea: { value: 0 }, uSplat: { value: null } };
    this.u.uSplat.value = splatter(r); const common = `precision highp float; in vec4 vB; in vec2 vQ; in vec3 vP; in float vThin; layout(location=0) out vec4 o; ${skyGLSL}`;
    this.puff = new Pool(q.puffs, common + /* glsl */`uniform sampler2D uSplat; ${light}
      void main(){ float r = length(vQ); if (r > 1.) discard; float age = vB.w; vec2 cell = vec2(floor(fract(vB.y * 7.31) * 4.), floor(fract(vB.y * 23.7) * 4.)) * .25; vec4 T = texture(uSplat, cell + (vQ * .5 + .5) * .25);
        // it falls apart: first a solid clump, then strings, then grains
        float keep = vB.x * vThin * (1. - r * .35), cut = mix(.40, .95, age) + .75 * (1. - keep); float solid = smoothstep(cut, cut + .16, T.b * 1.25 + T.r * .15) , grain = smoothstep(.42, .70, T.r) * smoothstep(cut - .55, cut - .15, T.b * 1.1 + .12); float a = max(solid * .92, grain * .88) * smoothstep(1., .82, r) * smoothstep(0., .04, age) * smoothstep(1., .75, age); if (a < .015) discard;
        vec3 V = normalize(vP - cameraPosition); o = vec4(lit(V, clamp(.2 + .8 * T.g, 0., 1.), 1. - .6 * solid) * a, a); }`,
      /* glsl */`in vec4 A, B; uniform vec3 uRider; uniform float uSea; out vec4 vB; out vec2 vQ; out vec3 vP; out float vThin; void main(){ vB = B; vQ = position.xy; float a = B.y * 6.28 + B.w * 1.2 * (B.y - .5), s = sin(a), c = cos(a); vec4 m = viewMatrix * vec4(A.xyz, 1.); m.xy += mat2(c, s, -s, c) * position.xy * A.w; vP = A.xyz; float d = -m.z; vec3 rv = (viewMatrix * vec4(uRider, 1.)).xyz; float between = smoothstep(-.1, .8, m.z - rv.z); float off = length((m.xy / max(d, .1) - rv.xy / max(-rv.z, .1)) * vec2(1.25, 1.)); vThin = smoothstep(1.3, 4.2, d) * mix(1., mix(.30, 1., smoothstep(.08, .34, off)), between); gl_Position = projectionMatrix * m; }`, this.u);
    this.drop = new Pool(q.drops, common + /* glsl */`void main(){ float r = dot(vQ, vQ); if (r > 1.) discard; vec3 V = normalize(vP - cameraPosition); float fwd = max(dot(V, SUN), 0.); vec3 c = skyLod(vec3(0., 1., 0.), 6.) * 1.1 + vec3(1., .92, .80) * 1.25 * uDay * uDay + SUNC * 8. * pow(fwd, 9.); float a = smoothstep(1., .45, r) * vB.x * vThin; o = vec4(c * a, a); }`,
      /* glsl */`in vec4 A, B; uniform vec3 uRider; out vec4 vB; out vec2 vQ; out vec3 vP; out float vThin; void main(){ vB = B; vQ = position.xy; vec4 m = viewMatrix * vec4(A.xyz, 1.); vec3 w = (viewMatrix * vec4(0., B.z, B.w, 0.)).xyz; float sp = length(w.xy) + .001; vec2 t = w.xy / sp, nn = vec2(-t.y, t.x); float sz = max(A.w, -m.z * .0011); m.xy += t * position.y * sz * (1. + sp * .22) + nn * position.x * sz; vP = A.xyz; vThin = smoothstep(.5, 2., -m.z) * min(1., A.w / sz * 1.3); gl_Position = projectionMatrix * m; }`, this.u);
    this.sheet = new Sheet(this.u);
    this.puff.age = true; this.group = new THREE.Group(); this.group.add(this.puff.mesh, this.drop.mesh, this.sheet.mesh); this.acc = 0; this.k = q.sprayRate;
  }
  // a burst of water: position, main direction, how wide, how much
  burst(p, dir, spread, n, size, life, al = .5, drops = 1) {
    n = Math.round(n * this.k); const r = () => Math.random() * 2 - 1, m = Math.round(n * .62);
    // a crown: water leaves in a ragged ring, the outside low and fast, the middle tall
    for (let i = 0; i < m; i++) { const a = Math.random() * 6.283, q = Math.sqrt(Math.random()), s = .3 + Math.random() * .9, w = spread * q * (.6 + Math.random() * .7), up = dir.y * (.25 + Math.random() * 1.15) * (1.15 - .55 * q); this.puff.add(p.x + Math.cos(a) * .3 * q, p.y + .03, p.z + Math.sin(a) * .3 * q, dir.x * s + Math.cos(a) * w, up, dir.z * s + Math.sin(a) * w, size * (.35 + Math.random() * .75), life * (.45 + Math.random() * .8), al * (.7 + Math.random() * .6), 2.2, 1.7); }
    for (let i = 0; i < n * 4 * drops; i++) { const a = Math.random() * 6.283, q = Math.sqrt(Math.random()), s = .4 + Math.random(), w = spread * q * (.7 + Math.random() * 1.1); this.drop.add(p.x + r() * .25, p.y + .03, p.z + r() * .25, dir.x * s + Math.cos(a) * w, dir.y * (.3 + Math.random() * 1.35), dir.z * s + Math.sin(a) * w, .004 + Math.random() * Math.random() * .016, .5 + Math.random() * 1.0, 1, 0, .5); }
  }
  update(dt, wind, sea, cam, rider) { this.u.uCam.value.copy(cam); this.u.uRider.value.copy(rider); this.puff.step(dt, wind * .8, sea, 5.5); this.drop.step(dt, wind * .8, sea, 9.8); this.sheet.step(dt); }
}
