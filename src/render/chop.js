// Wind chop: two FFT cascades simulated on the GPU every frame. Output texture: slope x, slope z, height, squeeze (for foam).
import * as THREE from '../../vendor/three.module.js';
import { Pass, RT } from './common.js';
class Cascade {
  constructor(r, N, L, kMin, kMax, wind, amp, seed) {
    this.N = N; this.L = L; const f = { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, type: THREE.FloatType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping };
    // random spectrum: h0(k) and conj(h0(-k)), built once on the CPU
    let s = seed; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(6.28318 * rnd());
    const h = new Float32Array(N * N * 2), data = new Float32Array(N * N * 4), dk = 2 * Math.PI / L;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const kx = (i < N / 2 ? i : i - N) * dk, kz = (j < N / 2 ? j : j - N) * dk, k = Math.hypot(kx, kz), id = (j * N + i) * 2; if (k < kMin || k > kMax) continue;
      const c = kx / k, lw = wind * wind / 9.81; const P = Math.exp(-1 / ((k * lw) ** 2)) / k ** 4 * (.12 + .88 * c * c * (c > 0 ? 1 : .25)) * Math.exp(-((k * .006) ** 2));
      const a = Math.sqrt(P * .5) * dk * amp; h[id] = gauss() * a; h[id + 1] = gauss() * a;
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = (j * N + i), b = (((N - j) % N) * N + (N - i) % N); data[a * 4] = h[a * 2]; data[a * 4 + 1] = h[a * 2 + 1]; data[a * 4 + 2] = h[b * 2]; data[a * 4 + 3] = -h[b * 2 + 1]; }
    this.h0 = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.FloatType); this.h0.needsUpdate = true;
    this.a = RT(N, N, f); this.b = RT(N, N, f); this.out = RT(N, N, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.out.texture.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
  }
}
export class Chop {
  constructor(r, N = 256) {
    const T = 2 * Math.PI; this.r = r; this.N = N; this.amp = 1;
    this.c = [new Cascade(r, N, 41, T / 4.2, T / .33, 13, .055, 11), new Cascade(r, N, 6.3, T / .36, T / .045, 13, .055, 77)];
    this.spec = new Pass(/* glsl */`uniform sampler2D h0; uniform float t, dk, amp; uniform int N;
      vec2 cm(vec2 a, vec2 b){ return vec2(a.x*b.x-a.y*b.y, a.x*b.y+a.y*b.x); }
      void main(){ ivec2 p = ivec2(gl_FragCoord.xy); vec2 n = vec2(p); n -= step(float(N) * .5, n) * float(N); vec2 k = n * dk; float kl = max(length(k), 1e-4); vec4 h = texelFetch(h0, p, 0) * amp;
        float w = sqrt(9.81 * kl * (1. + kl * kl * 7.4e-6)) * t; vec2 e = vec2(cos(w), -sin(w)); vec2 H = cm(h.xy, e) + cm(h.zw, vec2(e.x, -e.y)); vec2 iH = vec2(-H.y, H.x);
        vec2 sx = iH * k.x, sz = iH * k.y, sq = -H * kl;           // slope x, slope z, squeeze; real pairs are packed as a + i b
        o = vec4(sx + vec2(-sz.y, sz.x), H + vec2(-sq.y, sq.x)); }`, { h0: { value: null }, t: { value: 0 }, dk: { value: 1 }, amp: { value: 1 }, N: { value: N } });
    this.fft = new Pass(/* glsl */`uniform sampler2D src; uniform int N, sub; uniform bool horiz;
      vec2 cm(vec2 a, vec2 b){ return vec2(a.x*b.x-a.y*b.y, a.x*b.y+a.y*b.x); }
      void main(){ ivec2 p = ivec2(gl_FragCoord.xy); int i = horiz ? p.x : p.y; int half_ = N / 2; int base = (i / sub) * (sub / 2) + i % (sub / 2); int m = i % sub;
        ivec2 a = horiz ? ivec2(base, p.y) : ivec2(p.x, base), b = horiz ? ivec2(base + half_, p.y) : ivec2(p.x, base + half_); vec4 A = texelFetch(src, a, 0), B = texelFetch(src, b, 0);
        float an = 6.28318531 * float(m) / float(sub); vec2 w = vec2(cos(an), sin(an)); o = A + vec4(cm(w, B.xy), cm(w, B.zw)); }`, { src: { value: null }, N: { value: N }, sub: { value: 2 }, horiz: { value: true } });
    this.copy = new Pass('uniform sampler2D src; void main(){ o = texelFetch(src, ivec2(gl_FragCoord.xy), 0); }', { src: { value: null } });
  }
  update(t) {
    const r = this.r;
    for (const c of this.c) {
      Object.assign(this.spec.u.h0, { value: c.h0 }); this.spec.u.t.value = t; this.spec.u.dk.value = 2 * Math.PI / c.L; this.spec.u.amp.value = this.amp; this.spec.render(r, c.a);
      let a = c.a, b = c.b;
      for (const h of [true, false]) for (let s = 2; s <= this.N; s *= 2) { this.fft.u.src.value = a.texture; this.fft.u.sub.value = s; this.fft.u.horiz.value = h; this.fft.render(r, b); [a, b] = [b, a]; }
      this.copy.u.src.value = a.texture; this.copy.render(r, c.out);
    }
    r.setRenderTarget(null);
  }
}
