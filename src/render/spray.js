// Spray: clumps of torn water made of hundreds of grains, curtains that tear into strings, fine mist, and single droplets that sparkle.
// It is drawn after the motion blur, on top of the finished picture, and looks at the scene's depth by itself: that way it stays
// sharp, and a cloud sinks softly into the sea instead of being cut off along a line.
import * as THREE from '../../vendor/three.module.js';
import { SKY, skyGLSL, Pass, RT } from './common.js';
// daylight on white water. N: which way this bit of the cloud faces, so a splash has a bright side and a blue-grey one. thin: how much
// light comes through it when you look into the sun
const light = /* glsl */`flat in vec3 vUp; uniform highp sampler2D uDep; uniform vec2 uNF; float sceneZ(){ float z = texelFetch(uDep, ivec2(gl_FragCoord.xy), 0).r; return uNF.x * uNF.y / max(uNF.y - z * (uNF.y - uNF.x), 1e-4); }
  vec3 lit(vec3 V, vec3 N, float body, float thin){ float fwd = clamp(dot(V, SUN), 0., 1.), f2 = fwd * fwd, f4 = f2 * f2, f8 = f4 * f4, d = smoothstep(-.40, .80, dot(N, SUN)), day = uDay * uDay * mix(.30, 1., smoothstep(.10, .60, uSunC.x)); vec3 up = vUp;
    vec3 amb = (up * mix(.50, 1.12, smoothstep(-.8, .9, N.y)) + vec3(.03, .05, .065) + vec3(.10, .12, .13) * max(0., 1. - uDay)) * mix(vec3(.46, .56, .62), vec3(1.22), body), sun = mix(vec3(.62, .70, .74), vec3(1., .91, .79), smoothstep(.6, 1., uDay)) * day * (mix(.10, 1.70, d) + .60 * thin * (1. - d) * (.35 + .65 * fwd)) * mix(.45, 1.22, body); return amb + sun + SUNC * (2.4 * f4 * fwd + 6. * f8 * f8 * f8 * f2) * thin; }`;
// the light from straight above is the same for every pixel: looked up once per corner
const above = () => `flat out vec3 vUp; ${skyGLSL} vec3 upLight(){ vec3 u = skyLod(vec3(0., 1., 0.), 7.); return mix(u, vec3(dot(u, vec3(.33))), .45); }`;
// a direction in one number: 128 steps round, the height in the fraction
const pack = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return Math.floor((Math.atan2(z, x) / 6.28319 + .5) * 127.99) + Math.min(.99, y / l * .5 + .5); };
const unpackN = 'vec3 unN(float p){ float a = (floor(p) / 128. - .5) * 6.28319, y = fract(p) * 2. - 1.; return vec3(vec2(cos(a), sin(a)) * sqrt(max(0., 1. - y * y)), y).xzy; }';
class Pool {
  constructor(n, frag, vert, u) {
    this.n = n; this.i = 0; this.live = 0; this.on = new Int32Array(n); this.p = new Float32Array(n * 3); this.vel = new Float32Array(n * 3); for (const k of ['life', 'max', 'size', 'grow', 'al', 'seed', 'drag', 'floor', 'nrm', 'fall']) this[k] = new Float32Array(n); this.had = new Uint8Array(n); this.life.fill(9); this.max.fill(1);
    const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = ['A', 'B', 'C'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: vert, fragmentShader: frag })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 6;
  }
  // al: how solid, above 1 for mist. fall: gravity, 0 takes the usual one. nrm: the side of the cloud it is on, by default the way it flies
  add(x, y, z, vx, vy, vz, size, life, al, grow = 1, drag = 1, floor = 99, nrm = 0, fall = 0) { const i = this.i; this.i = (i + 1) % this.n; const k = i * 3; if (this.life[i] >= this.max[i] && !this.had[i]) { this.on[this.live++] = i; this.had[i] = 1; } this.p[k] = x; this.p[k + 1] = y; this.p[k + 2] = z; this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz; this.life[i] = 0; this.max[i] = life; this.size[i] = size; this.al[i] = al; this.grow[i] = grow; this.seed[i] = Math.random(); this.drag[i] = drag; this.floor[i] = floor; this.nrm[i] = nrm || pack(vx, Math.abs(vy) * .7 + .4, vz); this.fall[i] = fall; }
  step(dt, wind, sea, G) {
    const on = this.on, was = this.live; if (!was) { this.g.instanceCount = 0; return; }   // on: which ones are in the air. Only those are looked at
    let m = 0; const { p, vel: w } = this, A = this.a[0].array, B = this.a[1].array, C = this.a[2].array;
    for (let j = 0; j < was; j++) { const i = on[j];
      if (this.life[i] >= this.max[i]) { this.had[i] = 0; continue; } this.life[i] += dt; const k = i * 3, d = 1 - Math.exp(-dt * this.drag[i]);
      w[k] += (wind - w[k]) * d; w[k + 1] += -(this.fall[i] || G) * dt - w[k + 1] * d * .6; w[k + 2] -= w[k + 2] * d; p[k] += w[k] * dt; p[k + 1] += w[k + 1] * dt; p[k + 2] += w[k + 2] * dt;
      if (p[k + 1] < Math.min(sea, this.floor[i]) - .25) { this.life[i] = 9; this.had[i] = 0; continue; }
      const f = this.life[i] / this.max[i], o = m * 4; A[o] = p[k]; A[o + 1] = p[k + 1]; A[o + 2] = p[k + 2]; A[o + 3] = this.size[i] * (1 + this.grow[i] * f); B[o] = this.al[i]; B[o + 1] = this.seed[i]; B[o + 2] = f; B[o + 3] = this.nrm[i]; C[o] = w[k]; C[o + 1] = w[k + 1]; C[o + 2] = w[k + 2]; C[o + 3] = 0; on[m++] = i;
    }
    this.live = m; this.g.instanceCount = m; for (const a of this.a) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, m) * 4); a.needsUpdate = true; }
  }
}
// A curtain of water. Each moment something fast throws a line of water outwards; joined up, those lines make a thin fan that
// tears into strands and drops as it falls. k: how fine the tearing is, 1 for the board, more for something small like a hand
const LN = 44, LM = 10, LIFE = .62;
const curtain = (k) => /* glsl */`precision highp float; in vec4 vD; in vec3 vP; in float vZ, vH; layout(location=0) out vec4 o; uniform sampler2D uSplat; ${skyGLSL} ${light}
        // f: 0 where it leaves the water, 1 at the lip. The curtain is whole at the foot and tears into fingers and grains on the way out
        void main(){ float zs = sceneZ() - vZ; if (zs < 0.) discard; float f = vD.x, age = vD.y, h = f * vH; vec2 bend = texture(uSplat, vec2(vD.z * .31, h * .45 + vD.z * .13)).rb - vec2(.3, .45); float s = (vD.z + bend.y * .42 * smoothstep(0., .7, f)) * ${k}; h += bend.x * .16; vec2 a1 = vec2(s * .62 + h * .34, h * .85), a2 = vec2(s * 1.55 + 3.7 - h * .5, h * 1.7 + .3); vec4 A = texture(uSplat, a1), B = texture(uSplat, a2), C = texture(uSplat, vec2(s * .23, h * .45 + .6));
          // white and dense at the root, lumps in the middle, single grains at the lip
          if (vZ < 3.) { vec4 Z = texture(uSplat, a2 * 2.9 + .4); float near = smoothstep(3., 1.2, vZ); A.rg = mix(A.rg, max(A.rg * .5, Z.rg), near * .8); B.b = mix(B.b, Z.b, near * .6); }   // finer grains when you are this close
${k === '1.' ? `          // the big ones: strings that run the way the water flies, with holes between them that eat the sheet from the lip down
          vec4 Q = texture(uSplat, vec2(s * 1.7 + h * .30, h * .26 + .17)); float body = Q.b * .46 + A.b * .32 + B.b * .22, tear = mix(.02, .92, smoothstep(.0, 1., f * .60 + age * 1.10)); float whole = smoothstep(tear - .03, tear + .09, body + .26 * (1. - f) * (1. - age)), grain = smoothstep(.34, .66, max(A.r, B.r * .95)) * smoothstep(tear - .22, tear + .03, body + .10 * (1. - f));` : `          float body = A.b * .50 + B.b * .34 + C.b * .36, tear = mix(.10, 1.05, smoothstep(.0, 1., f * .80 + age * .95)); float whole = smoothstep(tear - .20, tear + .14, body + .34 * (1. - f)), grain = smoothstep(.30, .66, max(A.r, B.r * .95)) * smoothstep(tear - .52, tear - .02, body + .2 * (1. - f));`} float al = max(whole * mix(1., .72, f) * mix(.62, 1., smoothstep(.10, .50, A.r * .5 + body * .75)), grain * .92) * smoothstep(1., .30, age) * smoothstep(1., .62, f + (A.b - .42) * .95 + (B.b - .42) * .5) * smoothstep(-.02, .24, f + .34 * (1. - smoothstep(.0, .30, age)) - .30 * (B.b - .30)) * vD.w * smoothstep(0., .07, zs); if (al < .02) discard;
          vec3 V = normalize(vP - cameraPosition), N = cross(dFdx(vP), dFdy(vP)); N /= max(length(N), 1e-7); al *= ${k === '1.' ? 'smoothstep(.04, .50, abs(dot(N, V)))' : 'mix(.40, 1., smoothstep(.0, .35, abs(dot(N, V))))'};   // edge-on it would be a plank
           if (dot(N, V) > 0.) N = -N; float back = max(0., -dot(N, SUN)); N += vec3(0., .35, 0.) + (vec3(A.g, B.g, A.r) - .5) * .9; N /= max(length(N), 1e-4);
          vec3 c = lit(V, N, clamp(-.42 + .75 * A.g + .45 * B.g + .20 * A.r + .75 * A.b, 0., 1.), 1. - .6 * whole) + SUNC * back * .28 * (1. - .5 * whole) * uDay * uDay; c *= mix(vec3(.90, .98, 1.), vec3(1.), smoothstep(.0, .4, f + A.r * .5)); o = vec4(c * al, al); }`;
const sheet = (u, k, vert, extra = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...u, ...extra }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: above() + vert.replace('void main(){', 'void main(){ vUp = upLight();'), fragmentShader: curtain(k) });
// two neighbouring lines of a curtain that were not thrown by the same movement
export const apart = (a, b) => a.p.distanceTo(b.p) > .6 || b.age - a.age > .08;
class Sheet {
  constructor(u, k = '1.', life = LIFE, len = 2.1) {
    this.LIFE = life; this.len = len;   // len: metres behind whatever throws it, after which it is all drops. From behind you look right along it: any longer and it is a white wall down the picture
    this.L = []; const n = LN * LM; this.pos = new Float32Array(n * 3); this.dat = new Float32Array(n * 4); const g = this.g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('D', new THREE.BufferAttribute(this.dat, 4).setUsage(THREE.DynamicDrawUsage)); const ix = []; for (let i = 0; i < LN - 1; i++) for (let j = 0; j < LM - 1; j++) { const a = i * LM + j, b = a + LM; ix.push(a, b, a + 1, b, b + 1, a + 1); } g.setIndex(ix);
    this.mesh = new THREE.Mesh(g, sheet(u, k, 'in vec4 D; out vec4 vD; out vec3 vP; out float vZ, vH; void main(){ vD = D; vH = 1.; vP = position; vec4 m = viewMatrix * vec4(position, 1.); vZ = -m.z; gl_Position = projectionMatrix * m; }')); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.visible = false; this.run = 0; this.t = 0;
  }
  // one line of water, never quite straight: where it leaves, how fast its lip goes, how solid, how long ago
  line(p, v, a, s, age = 0) { const r = Math.random; this.wx = (this.wx || 0) * .6 + (r() - .5) * .9; this.wz = (this.wz || 0) * .6 + (r() - .5) * .9; const k = Math.hypot(v.x, v.y, v.z) * .42; this.L.unshift({ p, v, age, s, a, bx: this.wx * k, bz: this.wz * k }); if (this.L.length > LN) this.L.length = LN; }
  // the board. out: the side its base faces. That is where the water goes
  feed(mid, tail, out, T, sp, s, vel, dt) { this.t += dt; if (this.t < .013) return; this.run += sp * this.t; this.t = 0; const j = this.j = (this.j || 0) * .8 + (Math.random() - .5) * .5, w = (1.3 + 2.7 * s) * (1 + .5 * j), up = (.8 + 1.9 * s) * (1 + .8 * j); this.line(mid.clone().lerp(tail, .80), new THREE.Vector3(out.x * w + T.x * sp * .34, up, out.z * w + T.z * sp * .34), Math.min(1, .15 + s * 1.5), this.run); }
  step(dt) {
    const life = this.LIFE, now = this.run; this.idle = now === this.was ? (this.idle || 0) + dt : 0; this.was = now; let n = 0; for (const l of this.L) { l.age += dt * (this.idle > .04 && this.LIFE === LIFE ? 1.9 : 1);   // nothing feeds it any more: it comes apart quickly
      if (l.age < life && this.L[0].s - l.s < this.len) n++; } this.L.length = Math.min(this.L.length, n); this.mesh.visible = n > 2; if (n < 3) return; const { pos, dat, L } = this;
    // lines that do not belong together are never joined: the water between them would be a sheet through thin air. The far end thins out
    const near = this.near ||= new Float32Array(LN + 1); near.fill(9); near[n - 1] = 0; for (let i = 1; i < n; i++) if (apart(L[i - 1], L[i])) near[i - 1] = near[i] = 0; for (let i = 1; i < n; i++) near[i] = Math.min(near[i], near[i - 1] + 1); for (let i = n - 2; i >= 0; i--) near[i] = Math.min(near[i], near[i + 1] + 1);   // lines to the nearest loose end
    this.g.setDrawRange(0, (n - 1) * (LM - 1) * 6); for (let i = 0; i < n; i++) { const l = L[i], end = Math.min(1, near[i] / 7), old = Math.max(l.age / life, (L[0].s - l.s) / this.len); for (let j = 0; j < LM; j++) { const k = i * LM + j, f = j / (LM - 1), t = l.age, m = .10 + .90 * f, sd = l.v, w = f * f * t * (1 + Math.sin(f * 7 + l.s * 3)); pos[k * 3] = l.p.x + sd.x * m * t + l.bx * w; pos[k * 3 + 1] = l.p.y + sd.y * (.08 + .92 * Math.pow(f, .8)) * t - 4.9 * t * t; pos[k * 3 + 2] = l.p.z + sd.z * m * t + l.bz * w; dat[k * 4] = Math.min(1, f + .35 * (1 - end)); dat[k * 4 + 1] = Math.min(1, old + .4 * (1 - end)); dat[k * 4 + 2] = l.s; dat[k * 4 + 3] = l.a * end; } }
    const P = this.g.attributes.position, D = this.g.attributes.D; P.clearUpdateRanges(); P.addUpdateRange(0, n * LM * 3); D.clearUpdateRanges(); D.addUpdateRange(0, n * LM * 4); P.needsUpdate = D.needsUpdate = true;
  }
}
// The crown of a big splash: a ring of the same curtain, thrown up and out at once with a ragged lip. It moves by itself on the graphics card
const CN = 72;
class Crown {
  constructor(u) {
    const n = CN + 1, p = new Float32Array(n * LM * 3), ix = []; for (let i = 0; i < n; i++) for (let j = 0; j < LM; j++) p.set([i / CN, j / (LM - 1), 0], (i * LM + j) * 3); for (let i = 0; i < CN; i++) for (let j = 0; j < LM - 1; j++) { const a = i * LM + j, b = a + LM; ix.push(a, b, a + 1, b, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setIndex(ix); this.u = { uP: { value: new THREE.Vector4() }, uV: { value: new THREE.Vector3() }, uW: { value: new THREE.Vector4() }, uX: { value: new THREE.Vector3(1, 0, 1) }, uK: { value: new THREE.Vector4() } }; this.life = 0; this.t = 1;
    // uP: where, and the size of the hole. uV: how the whole thing drifts. uW: out, up, age, life. uX: which way it is long, and how much. uK: seed, solid, texture metres
    this.mesh = new THREE.Mesh(g, sheet(u, '1.', `uniform vec4 uP, uW, uK; uniform vec3 uV, uX; out vec4 vD; out vec3 vP; out float vZ, vH;
      float rag(float a, float s){ return .5 + .22 * sin(a * 2. + s) + .16 * sin(a * 5. + s * 2.3) + .10 * sin(a * 9. + s * 5.1); }
      void main(){ vH = clamp(uW.y * uW.y / 9., 1., 5.); float a = position.x * 6.28319, f = position.y, t = uW.z, r = rag(a, uK.x), q = rag(a + 1.7, uK.x + 4.); vec2 d = vec2(cos(a), sin(a)); float al = dot(d, uX.xy); d += uX.xy * al * uX.z; float w = uW.x * (.62 + .66 * q), up = uW.y * (.40 + 1.05 * r), m = .10 + .90 * f;
        vec3 p = uP.xyz + vec3(d.x, 0., d.y) * (uP.w * (.7 + .6 * q) + w * m * t) + uV * m * t; p.y = max(uP.y - .12, uP.y + up * (.08 + .92 * pow(max(f, 1e-4), .8)) * t - 4.9 * t * t); vD = vec4(f, clamp(.10 + .30 * r + t / clamp(uW.w, .05, .75), 0., 1.), position.x * uK.z, uK.y * smoothstep(-.05, .75, r + .10 * sin(a * 6. + uK.x * 3.)) * smoothstep(-.10, .10, p.y - uP.y + .25 * step(t, .12))); vP = p; vec4 v = viewMatrix * vec4(p, 1.); vZ = -v.z; gl_Position = projectionMatrix * v; }`, this.u)); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.visible = false;
  }
  go(p, v, out, up, hole, al) { const { uP, uV, uW, uX, uK } = this.u, h = Math.hypot(v.x, v.z), T = Math.min(2.4, .30 + up * 1.35 / 4.9); uP.value.set(p.x, p.y, p.z, hole); uV.value.set(v.x, 0, v.z); uW.value.set(out, up, 0, T); uX.value.set(h > .1 ? v.x / h : 1, h > .1 ? v.z / h : 0, Math.min(.9, h * .10)); uK.value.set(Math.random() * 40, al, Math.max(1, Math.round((hole + out * T * .4) * 4.5)) / .62, 0); this.t = 0; this.life = T; this.mesh.visible = true; }   // whole repeats of the texture, or there would be a seam
  step(dt) { if (!this.mesh.visible) return; this.t += dt; this.u.uW.value.z = this.t; if (this.t > this.life) this.mesh.visible = false; }
}
// a tiling sheet of torn water, drawn once: r = single grains, g = how much light each bit catches, b = thickness
let splat; const splatter = r => { if (splat && splat.r === r) return splat.t.texture; const t = RT(1024, 1024, { type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); t.texture.anisotropy = 4;
  new Pass(/* glsl */`vec3 h3(vec2 p){ vec3 a = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); a += dot(a, a.yxz + 33.33); return fract((a.xxy + a.yzz) * a.zyx); }
    float vn(vec2 p, float n){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h3(mod(i,n)).x, h3(mod(i+vec2(1,0),n)).x, f.x), mix(h3(mod(i+vec2(0,1),n)).x, h3(mod(i+vec2(1,1),n)).x, f.x), f.y); }
    // round beads on a jittered grid; dens decides how many and how big
    vec2 beads(vec2 u, float n, float dens){ vec2 p = u * n, i = floor(p), f = fract(p); vec2 o = vec2(0.); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++){ vec2 g = vec2(x, y); vec3 k = h3(mod(i + g, n) + n * 1.7); if (k.z > dens) continue; float R = mix(.16, .52, k.z / max(dens, .01) * fract(k.x * 17.)) ; float d = length(g + k.xy - f) / R; if (d < 1.) { float z = sqrt(max(1. - d * d, 0.)); if (z > o.x) o = vec2(z, .35 + .65 * clamp(dot(vec3((f - g - k.xy) / R, z), vec3(-.35, .62, .70)), 0., 1.)); } } return o; }
    void main(){ vec2 w = vUv + .020 * vec2(vn(vUv * 12., 12.) - .5, vn(vUv * 12. + 5., 12.) - .5); vec2 c = fract(vUv * 4.) * 2. - 1.; float n = vn(w * 16., 16.) * .42 + vn(w * 32., 32.) * .28 + vn(w * 64., 64.) * .18 + vn(w * 128., 128.) * .12; float str = 1. - abs(2. * vn(w * vec2(40., 14.), 0. + 1e4) - 1.); float th = clamp((n - .28) * 1.9, 0., 1.) * .8 + .2 * str * n;
      vec2 a = beads(w, 84., .02 + th * .30), b = beads(vUv + .13, 176., .16 + th * .55), d = beads(vUv + .37, 330., .30 + th * .65); float g = max(a.x * .95, max(b.x * .92, d.x * .88)), l = a.x > .1 ? a.y : b.x > .1 ? b.y : d.y; l = mix(.35 + .5 * vn(w * 90., 90.), max(l, .2), smoothstep(.1, .5, g)); o = vec4(g, l, th, 1.); }`).render(r, t); r.setRenderTarget(null); splat = { r, t }; return t.texture; };
export class Spray {
  constructor(sky, q, r) {
    this.u = { ...SKY, uCam: { value: new THREE.Vector3() }, uCamV: { value: new THREE.Vector3() }, uRider: { value: new THREE.Vector3() }, uSplat: { value: null }, uDep: { value: null }, uNF: { value: new THREE.Vector2(.1, 1000) } };
    this.u.uSplat.value = splatter(r); const common = `precision highp float; in vec4 vB; in vec2 vQ; in vec3 vP; in float vThin, vZ; layout(location=0) out vec4 o; ${skyGLSL} ${light}`;
    this.puff = new Pool(q.puffs, common + /* glsl */`uniform sampler2D uSplat; in vec2 vW, vL; in float vS; in vec3 vN;
      void main(){ float r = length(vQ); if (r > 1.) discard; float zs = sceneZ() - vZ; if (zs <= 0.) discard; float age = vB.z, dip = smoothstep(0., clamp(vS * .55, .02, .8), zs); vec2 cell = vec2(floor(fract(vB.y * 7.31) * 4.), floor(fract(vB.y * 23.7) * 4.)) * .25; vec4 S = texture(uSplat, cell + (vQ * .5 + .5) * .25);
        if (vB.x <= 1. && S.b * 1.3 + S.r * .6 < vB.z * .75 - .02) discard;
        vec3 V = normalize(vP - cameraPosition), ball = (vec4(vW, sqrt(max(0., 1. - r * r)), 0.) * viewMatrix).xyz;
        // mist: too fine to see single drops
        if (vB.x > 1.) { float rr = max(1. - r * r, 0.), a = (vB.x - 1.) * vThin * dip * rr * sqrt(rr) * smoothstep(.12, .80, S.b * 1.1 + .10) * smoothstep(0., .10, age) * (1. - age) * (1. - age * .5); if (a < .004) discard; o = vec4(lit(V, normalize(ball * .5 + vN + vec3(0., .4, 0.)), .92, .80) * a, a); return; }
        // the big shape comes from the clump, the grains are looked up in metres, so they stay a few millimetres whatever the size of the splash
        float big = smoothstep(.10, .40, vS); vec4 T = texture(uSplat, vQ * vS * mix(mix(2., 1.25, big), .80, smoothstep(1.5, 5., vZ)) + vB.y * vec2(3.7, 9.1));   // further off the grains are looked up larger, or they would melt into flat scraps
        float th = mix(S.b * .74 + T.b * .32, S.b * .62 + T.b * .46, big);
        // it falls apart: first a solid clump, then strings, then grains
        float keep = min(1., vB.x) * vThin * (1. - r * .35), cut = mix(.24, 1.10, pow(max(age, 1e-4), .8)) + .62 * (1. - keep) - .22 * big; float solid = smoothstep(cut - .04, cut + .26 + .30 * age, th * 1.18 + (T.r - .2) * .34), grain = smoothstep(.42, .70, T.r) * smoothstep(cut - .62, cut - .18, th * 1.1 + .12); solid *= 1. - .94 * smoothstep(.16, .60, age); float rr = max(1. - r * r, 0.), haze = .13 * th * smoothstep(.10, .40, age) * rr * sqrt(rr); float a = max(max(solid * .92, grain * .88), haze) * smoothstep(1., .82, r) * smoothstep(0., .04, age) * smoothstep(1., .75, age) * dip; if (a < .015) discard;
        vec3 N = normalize(vN * .9 + ball * .8 + vec3(0., 1e-3, 0.)); float slope = ${q.sprayRate > 1 ? 'S.b - texture(uSplat, cell + (vQ * .5 + .5) * .25 + vL * .010).b' : '(S.b - .4) * .12'}; solid *= mix(.55, 1., smoothstep(.14, .62, T.r * .65 + T.b * .6));   // thinner towards the sun means it faces it
        float bd = clamp(.02 + .86 * T.g + slope * 2.6, 0., 1.); bd = mix(bd, clamp(bd * 1.5 - .62 + S.b * .45, 0., 1.), big); bd = mix(bd, .90, clamp(haze / max(a, 1e-3), 0., 1.));   // fine mist has no dark side
        o = vec4(lit(V, N, bd, 1. - .75 * solid) * mix(1., .80, big * solid * (1. - age)) * a, a); }`,
      /* glsl */`in vec4 A, B, C; ${above()} uniform vec3 uRider, uCamV; out vec4 vB; out vec2 vQ, vW, vL; out vec3 vP, vN; out float vThin, vZ, vS; ${unpackN} void main(){ vUp = upLight(); vB = B; vQ = position.xy; vS = A.w; vN = unN(B.w); float a = B.y * 6.28 + B.z * 1.2 * (B.y - .5), s = sin(a), c = cos(a); vec4 m = viewMatrix * vec4(A.xyz, 1.); vW = mat2(c, s, -s, c) * position.xy; vL = (viewMatrix * vec4(SUN, 0.)).xy * mat2(c, s, -s, c); vec2 o = vW * A.w;
        vec2 w = (viewMatrix * vec4(C.xyz - uCamV, 0.)).xy; float sp = length(w); if (sp > .5) { w /= sp; o += w * dot(o, w) * min(1.5, sp * .13) * step(B.x, 1.); }   // drawn out along the way it flies
        vP = A.xyz + (vec4(o, 0., 0.) * viewMatrix).xyz; vZ = -m.z; float d = -m.z, big = smoothstep(.07, .30, A.w); vec2 mc = m.xy; m.xy += o; vec3 rv = (viewMatrix * vec4(uRider, 1.)).xyz; float between = smoothstep(-.1, .8, m.z - rv.z); float off = length((mc / max(d, .1) - rv.xy / max(-rv.z, .1)) * vec2(1.25, 1.)); vThin = smoothstep(mix(.7, 1.3, big), mix(2.2, 4.2, big), d) * mix(1., mix(mix(.55, .30, big), 1., smoothstep(.08, .34, off)), between); gl_Position = projectionMatrix * m; if (vThin < .04) gl_Position = vec4(0., 0., 2., 1.); }`, this.u);
    this.drop = new Pool(q.drops, common + /* glsl */`void main(){ float r = dot(vQ, vQ); if (r > 1. || sceneZ() < vZ - .01) discard; vec3 V = normalize(vP - cameraPosition); float fwd = clamp(dot(V, SUN), 0., 1.), f2 = fwd * fwd, f4 = f2 * f2, day = uDay * uDay; vec3 up = vUp, c = up * mix(.55, 1.45, vQ.x * .5 + .5) + vec3(1., .92, .80) * (.75 + .9 * smoothstep(.55, .1, distance(vQ, vec2(.35, .2)))) * day + SUNC * 8. * f4 * f4 * fwd; float a = smoothstep(1., .45, r) * vB.x * vThin * min(1., (1. - vB.z) * 4.); o = vec4(c * a, a); }`,
      // a drop is drawn as long as it travels while the shutter is open, as the camera sees it
      /* glsl */`in vec4 A, B, C; ${above()} uniform vec3 uCamV; out vec4 vB; out vec2 vQ; out vec3 vP; out float vThin, vZ; void main(){ vUp = upLight(); vB = B; vQ = position.xy; vec4 m = viewMatrix * vec4(A.xyz, 1.); vec2 w = (viewMatrix * vec4(C.xyz - uCamV * .8, 0.)).xy; float sp = length(w) + .001; vec2 t = w / sp, nn = vec2(-t.y, t.x); if (nn.y < 0.) nn = -nn; float sz = max(A.w, -m.z * .0011); m.xy += t * position.y * (sz * (1. + sp * .06) + min(.032, sp * .0030)) + nn * position.x * sz * (1. - .35 * position.y * position.y); vP = A.xyz; vZ = -m.z; vThin = smoothstep(.5, 2., -m.z) * min(1., A.w / sz * 1.3) * smoothstep(.0068, .0030, A.w / max(-m.z, .01)); gl_Position = projectionMatrix * m; if (vThin < .04) gl_Position = vec4(0., 0., 2., 1.); }`, this.u);
    this.sheet = new Sheet(this.u); this.fine = Array.from({ length: 4 }, () => new Sheet(this.u, '3.2', .60, 1.5)); this.crowns = Array.from({ length: 3 }, () => new Crown(this.u)); this.jobs = [];   // fine: small curtains in pairs, one for each side of whatever cuts the water
    this.group = new THREE.Group(); this.group.add(this.puff.mesh, this.drop.mesh, this.sheet.mesh, ...this.fine.map(s => s.mesh), ...this.crowns.map(s => s.mesh)); this.scene = new THREE.Scene(); this.scene.add(this.group); this.acc = 0; this.k = q.sprayRate;
  }
  // something that goes on for a while: f(share of it that belongs to this moment, how far along it is)
  over(T, f) { this.jobs.push({ t: 0, T, f }); if (this.jobs.length > 24) this.jobs.shift(); }
  crown(p, v, out, up, hole = .15, al = 1) { const c = this.crowns.reduce((a, b) => a.life - a.t < b.life - b.t ? a : b); c.go(p, v, out, up, hole, al); }
  mist(x, y, z, vx, vy, vz, size, life, al) { this.puff.add(x, y, z, vx, vy, vz, size, life, 1 + al, 1.6, 2.4, 99, pack(vx, Math.abs(vy) + .6, vz), .7); }
  // a burst of water: position, main direction, how wide, how much. A big one is a curtain first, then clumps thrown for a third of a second while the body ploughs on, and mist that hangs
  burst(p, dir, spread, n, size, life, al = .5, drops = 1, ring = 1) {
    const r = () => Math.random() * 2 - 1, much = n, big = Math.min(1, Math.max(0, (much - 16) / 60)); n *= this.k; size = Math.min(size, .34);
    const o = p.clone(), d = { x: dir.x, y: dir.y, z: dir.z }, some = (q, u) => {
      const X = o.x + d.x * u * .30 * big, Z = o.z + d.z * u * .30 * big, h = 1 - .45 * u * big; let m = Math.floor(n * .62 * q + Math.random());
      // a crown: water leaves in a ragged ring, the outside low and fast, the middle tall
      for (; m > 0; m--) { const a = Math.random() * 6.283, c = Math.cos(a), b = Math.sin(a), e = Math.sqrt(Math.random()), s = .3 + Math.random() * .9, w = spread * e * (.6 + Math.random() * .7), up = d.y * h * (.25 + Math.random() * 1.15) * (1.15 - .55 * e); this.puff.add(X + c * .3 * e, o.y + .03, Z + b * .3 * e, d.x * s + c * w, up, d.z * s + b * w, size * (.35 + Math.random() * .75), life * (.45 + Math.random() * .8), al * (.7 + Math.random() * .6), 2.2, 1.7, 99, pack(c * e, .55, b * e)); }
      for (let i = n * 6 * drops * q; i > Math.random(); i--) { const a = Math.random() * 6.283, e = Math.sqrt(Math.random()), s = .4 + Math.random(), w = spread * e * (.7 + Math.random() * 1.1); this.drop.add(X + r() * .25, o.y + .03, Z + r() * .25, d.x * s + Math.cos(a) * w, d.y * h * (.3 + Math.random() * 1.35), d.z * s + Math.sin(a) * w, .0016 + Math.random() ** 3 * .0062, .4 + Math.random() * .8, 1, 0, .5); }
      if (big > .2) for (let i = n * .22 * q; i > Math.random(); i--) this.mist(X + r() * .3, o.y + .10, Z + r() * .3, d.x * .7 + r() * spread * .8, d.y * (.25 + .55 * Math.random()), d.z * .7 + r() * spread * .8, .16 + .34 * big * Math.random(), .6 + .9 * Math.random(), .15);
    };
    if (big < .1) return some(1, 0); some(.30, 0); this.over(.10 + .24 * big, (q, u) => some(q * .70, u)); if (ring) this.crown(p, { x: dir.x * .62, z: dir.z * .62 }, spread * .95, dir.y * .80, .10 + .22 * big, .55 + .4 * big);
  }
  update(dt, wind, sea, cam, rider) {
    this.u.uRider.value.copy(rider); const v = this.u.uCamV.value; if (dt > .002) { const w = cam.clone().sub(this.u.uCam.value).multiplyScalar(1 / dt); if (w.length() > 60) w.set(0, 0, 0); v.lerp(w, .35); } this.u.uCam.value.copy(cam);
    this.jobs = this.jobs.filter(j => { const a = j.t / j.T; j.t += dt; const b = Math.min(1, j.t / j.T); j.f(b - a, b); return b < 1; }); this.puff.step(dt, wind * .8, sea, 5.5); this.drop.step(dt, wind * .8, sea, 9.8); this.sheet.step(dt); for (const s of this.fine) s.step(dt); for (const s of this.crowns) s.step(dt);
  }
}
export { pack };
