// Everything after the scene is drawn: motion blur that spares the rider, bloom, lens water, filmic tone and grade.
import * as THREE from '../../vendor/three.module.js';
import { Pass, RT, SUN } from './common.js';
export class Post {
  constructor(r, q) {
    this.r = r; this.q = q; this.prev = new THREE.Matrix4(); this.first = true; this.blur = 1; this.exposure = 1; this.wet = 0; this.drops = Array.from({ length: 14 }, () => new THREE.Vector4(0, 0, 0, 0));
    this.mb = new Pass(/* glsl */`uniform sampler2D tC, tD; uniform mat4 uInv, uPrev; uniform vec3 uR, uK; uniform float uAmt, uRad; 
      vec3 wp(vec2 u, float z){ vec4 p = uInv * vec4(u * 2. - 1., z * 2. - 1., 1.); return p.xyz / p.w; }
      float keep(vec3 p){ return smoothstep(1.3, 2.6, distance(p, uR)) * smoothstep(3.2, 5.5, distance(p, uK)); }
      void main(){ vec3 c0 = min(texture(tC, vUv).rgb, 60.); float z = texture(tD, vUv).r; vec3 p = wp(vUv, z); vec4 q = uPrev * vec4(p, 1.); vec2 pv = q.xy / q.w * .5 + .5; vec2 vel = (vUv - pv) * uAmt; vec2 c = vUv - vec2(.5, .52); float edge = smoothstep(.12, .62, length(c * vec2(1.15, 1.)));
        vel = vel * mix(.35, 1., edge) + c * uRad * edge * edge; float l = length(vel); vel *= min(1., .014 / max(l, 1e-5)); float k0 = keep(p); vel *= k0; if (l < .0008 || k0 < .02){ o = vec4(c0, 1.); return; }
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; vec3 s = c0; float w = 1.; for (int i = 0; i < 9; i++){ vec2 u = vUv + vel * ((float(i) + .5 + j) / 9. - .5); float zz = texture(tD, u).r; float k = keep(wp(u, zz)); s += min(texture(tC, u).rgb, 60.) * k; w += k; } o = vec4(s / w, 1.); }`,
      { tC: { value: null }, tD: { value: null }, uInv: { value: new THREE.Matrix4() }, uPrev: { value: new THREE.Matrix4() }, uR: { value: new THREE.Vector3() }, uK: { value: new THREE.Vector3() }, uAmt: { value: 1 }, uRad: { value: 0 } });
    this.down = new Pass(/* glsl */`uniform sampler2D tC; uniform vec2 px; uniform float first; vec3 s(vec2 a){ vec3 c = min(texture(tC, vUv + a * px).rgb, 40.); if (first > .5){ float l = max(c.r, max(c.g, c.b)); c *= smoothstep(.85, 2.6, l) ; } return c; } void main(){ vec3 c = s(vec2(0.)) * .25 + (s(vec2(-1.)) + s(vec2(1.)) + s(vec2(1.,-1.)) + s(vec2(-1.,1.))) * .125 + (s(vec2(2.,0.)) + s(vec2(-2.,0.)) + s(vec2(0.,2.)) + s(vec2(0.,-2.))) * .0625; o = vec4(c, 1.); }`, { tC: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.upP = new Pass(/* glsl */`uniform sampler2D tC, tB; uniform vec2 px; uniform float k; vec3 s(vec2 a){ return texture(tC, vUv + a * px).rgb; } void main(){ vec3 c = s(vec2(0.)) * .25 + (s(vec2(1.,0.)) + s(vec2(-1.,0.)) + s(vec2(0.,1.)) + s(vec2(0.,-1.))) * .125 + (s(vec2(-1.)) + s(vec2(1.)) + s(vec2(1.,-1.)) + s(vec2(-1.,1.))) * .0625; o = vec4(texture(tB, vUv).rgb + c * k, 1.); }`, { tC: { value: null }, tB: { value: null }, px: { value: new THREE.Vector2() }, k: { value: .9 } });
    this.fin = new Pass(/* glsl */`uniform sampler2D tC, tB; uniform float uExp, uT, uAsp, uFade; uniform vec4 uDrop[14]; uniform vec3 uSunS; 
      vec3 agx(vec3 v){ const mat3 a = mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104); v = a * v; v = clamp(log2(max(v, 1e-10)), -12.47393, 4.026069); v = (v + 12.47393) / 16.5; vec3 x2 = v * v, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + .4298 * x2 + .1191 * v - .00232; }
      vec3 agxOut(vec3 v){ const mat3 b = mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116); return b * v; }
      void main(){ vec2 u = vUv; float spec = 0.; for (int i = 0; i < 14; i++){ vec4 d = uDrop[i]; if (d.w <= .01) continue; vec2 q = (vUv - d.xy) * vec2(uAsp, 1.) / d.z; q.y *= .82; float r = length(q); if (r < 1.){ float k = (1. - r * r); u -= q * vec2(1. / uAsp, 1.) * d.z * 1.5 * k * d.w; spec += smoothstep(.55, .95, r) * .05 * d.w * k; } }
        vec3 c = texture(tC, clamp(u, .001, .999)).rgb; { vec2 px = 1. / vec2(textureSize(tC, 0)); vec3 n = texture(tC, u + vec2(0., px.y)).rgb, s = texture(tC, u - vec2(0., px.y)).rgb, e = texture(tC, u + vec2(px.x, 0.)).rgb, w = texture(tC, u - vec2(px.x, 0.)).rgb; vec3 lo = min(c, min(min(n, s), min(e, w))), hi = max(c, max(max(n, s), max(e, w))); vec3 k = c + (c * 4. - n - s - e - w) * .30; c = clamp(k, lo * .88, hi * 1.10); }
        vec3 b = texture(tB, vUv).rgb; c += b * .040; 
        c += spec * vec3(1., .95, .85); c *= uExp; vec2 q = vUv - .5; c *= 1. - .95 * dot(q, q); c = agx(c);
        // punchy filmic look: warm highlights, teal shadows, a little extra saturation
        c = pow(max(c, 0.), vec3(1.27)); float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, 1.40); c += vec3(-.006, .004, .010) * (1. - l) + vec3(.018, .006, -.014) * l; c = agxOut(c);
        c = mix(c, c * c * (3. - 2. * c), .30); float g = fract(sin(dot(gl_FragCoord.xy + fract(uT) * 61., vec2(12.9898, 78.233))) * 43758.5453) - .5; c += g * .014; o = vec4(clamp(c, 0., 1.) * uFade, 1.); }`, { tC: { value: null }, tB: { value: null }, uExp: { value: 1 }, uT: { value: 0 }, uAsp: { value: 1.7 }, uFade: { value: 1 }, uDrop: { value: this.drops }, uSunS: { value: new THREE.Vector3() } });
  }
  setSize(w, h) {
    if (this.w === w && this.h === h) return; this.w = w; this.h = h; for (const t of [this.main, this.a, ...(this.mips || []), ...(this.ups || [])]) t?.dispose();
    const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.main = RT(w, h, { depthBuffer: true, depthTexture: d, samples: this.q.msaa }); this.a = RT(w, h); this.mips = []; this.ups = [];
    let x = w, y = h; for (let i = 0; i < 6; i++) { x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); this.mips.push(RT(x, y)); if (i < 5) this.ups.push(RT(x, y)); }
  }
  splash(n = 6) { for (let i = 0; i < n; i++) { const d = this.drops[Math.random() * 14 | 0]; d.set(Math.random(), Math.random(), .012 + Math.random() ** 2 * .045, 1); } }
  render(scene, cam, dt, rider, kite, t) {
    const r = this.r; r.setRenderTarget(this.main); r.clear(); r.render(scene, cam);
    const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); let src = this.main;
    if (this.blur > 0 && !this.first) { const u = this.mb.u; u.tC.value = src.texture; u.tD.value = this.main.depthTexture; u.uInv.value.copy(vp).invert(); u.uPrev.value.copy(this.prev); u.uR.value.copy(rider); u.uK.value.copy(kite); u.uAmt.value = this.blur * Math.min(2, .020 / Math.max(dt, .004)); u.uRad.value = this.rad || 0; this.mb.render(r, this.a); src = this.a; }
    this.prev.copy(vp); this.first = false;
    let s = src; for (const [i, m] of this.mips.entries()) { this.down.u.tC.value = s.texture; this.down.u.px.value.set(1 / s.width, 1 / s.height); this.down.u.first.value = i === 0 ? 1 : 0; this.down.render(r, m); s = m; }
    for (let i = this.ups.length - 1; i >= 0; i--) { this.upP.u.tC.value = s.texture; this.upP.u.tB.value = this.mips[i].texture; this.upP.u.px.value.set(1 / s.width, 1 / s.height); this.upP.render(r, this.ups[i]); s = this.ups[i]; }
    for (const d of this.drops) { d.w *= Math.exp(-dt * 1.1); d.y -= dt * d.z * (.5 + d.z * 14); }
    const f = this.fin.u; f.tC.value = src.texture; f.tB.value = s.texture; f.uExp.value = this.exposure; f.uT.value = t; f.uAsp.value = this.w / this.h; this.fin.render(r, null);
  }
}
