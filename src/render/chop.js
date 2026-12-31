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
    // two steps of the transform in one go: half as many passes. two: whether the second step is there (128 is an odd number of steps)
    this.fft = new Pass(/* glsl */`uniform sampler2D src; uniform int N, sub; uniform bool horiz, two;
      vec4 at(int i){ ivec2 p = ivec2(gl_FragCoord.xy); return texelFetch(src, horiz ? ivec2(i, p.y) : ivec2(p.x, i), 0); }
      vec4 turn(vec4 v, int m, int n){ float an = 6.28318531 * float(m) / float(n); vec2 w = vec2(cos(an), sin(an)); return vec4(w.x*v.x-w.y*v.y, w.x*v.y+w.y*v.x, w.x*v.z-w.y*v.w, w.x*v.w+w.y*v.z); }
      vec4 step1(int i, int s){ int h = s / 2, b = (i / s) * h + i % h; return at(b) + turn(at(b + N / 2), i % s, s); }
      void main(){ int i = horiz ? int(gl_FragCoord.x) : int(gl_FragCoord.y); if (!two) { o = step1(i, sub); return; } int s = sub * 2, b = (i / s) * sub + i % sub; o = step1(b, sub) + turn(step1(b + N / 2, sub), i % s, s); }`, { src: { value: null }, N: { value: N }, sub: { value: 2 }, horiz: { value: true }, two: { value: true } });
    this.copy = new Pass('uniform sampler2D src; void main(){ o = texelFetch(src, ivec2(gl_FragCoord.xy), 0); }', { src: { value: null } });
  }
  // dt: at 40 frames a second or more the two layers take turns, so each still moves at 20 or more
  update(t, dt = 1) {
    const r = this.r, turn = this.turn = ((this.turn || 0) + 1) % 2, both = !(dt > 0 && dt < .025) || !this.made; this.made = true;
    for (const [i, c] of this.c.entries()) { if (!both && i !== turn) continue;
      Object.assign(this.spec.u.h0, { value: c.h0 }); this.spec.u.t.value = t; this.spec.u.dk.value = 2 * Math.PI / c.L; this.spec.u.amp.value = this.amp; this.spec.render(r, c.a);
      let a = c.a, b = c.b;
      for (const h of [true, false]) for (let s = 2; s <= this.N; s *= 4) { this.fft.u.src.value = a.texture; this.fft.u.two.value = s * 2 <= this.N; this.fft.u.sub.value = s; this.fft.u.horiz.value = h; this.fft.render(r, b); [a, b] = [b, a]; }
      this.copy.u.src.value = a.texture; this.copy.render(r, c.out);
    }
    r.setRenderTarget(null);
  }
}
