// Everything after the scene is drawn: a short motion blur that spares the rider, the board and the kite, the spray on top of it,
// then bloom, lens water, filmic tone and grade.
import * as THREE from '../../vendor/three.module.js';
import { Pass, RT, SKY, skyGLSL } from './common.js';
export class Post {
  constructor(r, q) {
    this.r = r; this.q = q; this.prev = new THREE.Matrix4(); this.first = true; this.blur = 1; this.exposure = 1; this.wet = 0; this.drops = Array.from({ length: 14 }, () => new THREE.Vector4(0, 0, 0, 0));
    this.mb = new Pass(/* glsl */`uniform sampler2D tC, tD; uniform mat4 uInv, uPrev; uniform vec3 uR, uK, uB; uniform float uAmt, uRad, uAir; uniform vec3 uEye; ${skyGLSL}
      // dusty air: far things lose their contrast and take the colour of the sky behind them. Less of it high up
      vec3 air(vec3 c, vec3 p, float z){ if (z >= 1.) return c; vec3 V = p - uEye; float d = length(V), f = 1. - exp(-max(d - 12., 0.) * uAir * mix(1., .62, clamp(p.y / 420., 0., 1.))); return f < .003 ? c : mix(c, hazeColor(V / d), f); }
      vec3 wp(vec2 u, float z){ vec4 p = uInv * vec4(u * 2. - 1., z * 2. - 1., 1.); return p.xyz / p.w; }
      float keep(vec3 p){ return smoothstep(1.3, 2.6, distance(p, uR)) * smoothstep(1., 1.9, distance(p, uB)) * smoothstep(3.2, 5.5, distance(p, uK)); }
      void main(){ vec3 c0 = min(texture(tC, vUv).rgb, 60.); float z = texture(tD, vUv).r; vec3 p = wp(vUv, z); ${q.blur ? '' : 'o = vec4(air(c0, p, z), 1.); return;'} vec4 q = uPrev * vec4(p, 1.); vec2 pv = q.xy / q.w * .5 + .5; vec2 vel = (vUv - pv) * uAmt; vec2 c = vUv - vec2(.5, .52); float edge = smoothstep(.12, .62, length(c * vec2(1.15, 1.)));
        vel = vel * mix(.35, 1., edge) + c * uRad * edge * edge; float l = length(vel); vel *= min(1., .005 / max(l, 1e-5)); float k0 = keep(p); vel *= k0; if (l < .0008 || k0 < .02){ o = vec4(air(c0, p, z), 1.); return; }
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; vec3 s = c0; float w = 1.; for (int i = 0; i < ${q.blur}; i++){ vec2 u = vUv + vel * ((float(i) + .5 + j) / ${q.blur}. - .5); float zz = texture(tD, u).r; float k = keep(wp(u, zz)); s += min(texture(tC, u).rgb, 60.) * k; w += k; } o = vec4(air(s / w, p, z), 1.); }`,
      { tC: { value: null }, tD: { value: null }, uInv: { value: new THREE.Matrix4() }, uPrev: { value: new THREE.Matrix4() }, uR: { value: new THREE.Vector3() }, uK: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uAmt: { value: 1 }, uRad: { value: 0 }, uEye: { value: new THREE.Vector3() }, ...SKY });
    this.down = new Pass(/* glsl */`uniform sampler2D tC; uniform vec2 px; uniform float first; vec3 s(vec2 a){ vec3 c = min(texture(tC, vUv + a * px).rgb, 40.); if (first > .5){ float l = max(c.r, max(c.g, c.b)); c *= smoothstep(1.9, 7., l); } return c; } void main(){ vec3 c = (s(vec2(-1.)) + s(vec2(1.)) + s(vec2(1., -1.)) + s(vec2(-1., 1.))) * .25; o = vec4(c, 1.); }`, { tC: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.upP = new Pass(/* glsl */`uniform sampler2D tC, tB; uniform vec2 px; uniform float k; vec3 s(vec2 a){ return texture(tC, vUv + a * px).rgb; } void main(){ vec3 c = (s(vec2(-.5)) + s(vec2(.5)) + s(vec2(.5, -.5)) + s(vec2(-.5, .5))) * .25; o = vec4(texture(tB, vUv).rgb + c * k, 1.); }`, { tC: { value: null }, tB: { value: null }, px: { value: new THREE.Vector2() }, k: { value: .9 } });
    this.fin = new Pass(/* glsl */`uniform sampler2D tC, tB; uniform float uExp, uAsp, uFade, uWet; uniform vec3 uTint; uniform vec4 uDrop[14]; uniform vec3 uSunS; 
      vec3 agx(vec3 v){ const mat3 a = mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104); v = a * v; v = clamp(log2(max(v, 1e-10)), -12.47393, 4.026069); v = (v + 12.47393) / 16.5; vec3 x2 = v * v, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + .4298 * x2 + .1191 * v - .00232; }
      vec3 agxOut(vec3 v){ const mat3 b = mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116); return b * v; }
      void main(){ vec2 u = vUv; float spec = 0.; if (uWet > .5) for (int i = 0; i < 14; i++){ vec4 d = uDrop[i]; if (d.w <= .01) continue; vec2 q = (vUv - d.xy) * vec2(uAsp, 1.) / d.z; q.y *= .82; float r = length(q); if (r < 1.4){ float an = atan(q.y, q.x); r *= 1. + .16 * sin(an * 2. + d.x * 91.) + .13 * sin(an * 3. + d.x * 57.) + .07 * sin(an * 5. + d.x * 33.); } if (r < 1.){ float k = (1. - r * r); u -= q * vec2(1. / uAsp, 1.) * d.z * 1.5 * k * d.w; spec += smoothstep(.55, .95, r) * .05 * d.w * k; } }
        vec3 c = texture(tC, clamp(u, .001, .999)).rgb;
        vec3 b = texture(tB, vUv).rgb; c += b * .045;
        c += spec * vec3(1., .95, .85); vec2 q = vUv - .5; c *= uTint * uExp * (3.05 - 1.1 * dot(q, q)); c = agx(c);
        // the look of a print: open shadows, whites that never quite reach white, and strong colours that give way before they shout. Sea green and teal most of all
        c = pow(max(c, 0.), vec3(2.4)); float l = dot(c, vec3(.2126, .7152, .0722)), hi = max(max(c.r, max(c.g, c.b)), 1e-4), s = 1. - min(c.r, min(c.g, c.b)) / hi, sea = max(min(c.g, c.b) - c.r, 0.) / hi;
        c = mix(vec3(l), c, 1.20 * (1. - .40 * smoothstep(.45, 1., s)) * (1. - .30 * smoothstep(.15, .6, sea))); c += vec3(-.008, .004, .014) * (1. - l) + vec3(.020, .003, -.014) * l; c = agxOut(c);
        c = mix(c, c * c * (3. - 2. * c), .10); c = .045 + .925 * c; 
        // and the sun back in it: more contrast in brightness only, warm lights, skin and sand a little richer, sky towards azure
        c = clamp(c, 0., 1.); l = max(dot(c, vec3(.2126, .7152, .0722)), 1e-3); c *= 1. + .30 * (l * (3. - 2. * l) - 1.); float lit = smoothstep(.25, .85, l), wr = clamp((c.r - c.b) * 4., 0., 1.), bl = clamp((c.b - c.r) * 4., 0., 1.);
        c += vec3(.020, .004, -.023) * lit; float m = (c.r + c.g + c.b) / 3.; c = m + (c - m) * (1. + .24 * wr * lit + .50 * bl) + vec3(-.012, .004, 0.) * bl * smoothstep(.3, .7, l);
        float g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5; c += g / 255.; o = vec4(clamp(c, 0., 1.) * uFade, 1.); }`, { tC: { value: null }, tB: { value: null }, uExp: { value: 1 }, uAsp: { value: 1.7 }, uFade: { value: 1 }, uWet: { value: 0 }, uTint: { value: this.tint = new THREE.Vector3(1, 1, 1) }, uDrop: { value: this.drops }, uSunS: { value: new THREE.Vector3() } });
  }
  setSize(w, h) {
    if (this.w === w && this.h === h) return; this.w = w; this.h = h; for (const t of [this.main, this.a, ...(this.mips || []), ...(this.ups || [])]) t?.dispose();
    const d = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); this.main = RT(w, h, { depthBuffer: true, depthTexture: d, samples: this.q.msaa }); this.a = RT(w, h); this.mips = []; this.ups = [];
    const slim = this.r.extensions.has('EXT_color_buffer_float') ? { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat } : {};   // the glow needs no alpha and half the memory
    // from a quarter of the size on: four reads between pixels see all sixteen of them
    let x = w >> 1, y = h >> 1; for (let i = 0; i < 5; i++) { x = Math.max(2, x >> 1); y = Math.max(2, y >> 1); this.mips.push(RT(x, y, slim)); if (i < 4) this.ups.push(RT(x, y, slim)); }
  }
  splash(n = 6) { for (let i = 0; i < n; i++) { const d = this.drops[Math.random() * 14 | 0]; d.set(Math.random(), Math.random(), .005 + Math.random() ** 3 * .015, 1); } }
  // over: a scene that is drawn sharp on top of the blurred picture. It gets the depth of the main one to look at
  render(scene, cam, dt, rider, kite, t, over = null, board = rider) {
    const r = this.r; r.setRenderTarget(this.main); r.setClearAlpha(1); r.render(scene, cam); r.setClearAlpha(0);   /* alpha 1: the sea covers this. See sunk() in ocean.js */
    const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); let src = this.main;
    { const u = this.mb.u; u.tC.value = src.texture; u.tD.value = this.main.depthTexture; u.uInv.value.copy(vp).invert(); u.uPrev.value.copy(this.prev); u.uR.value.copy(rider); u.uK.value.copy(kite); u.uB.value.copy(board); u.uAmt.value = this.first ? 0 : this.blur * Math.min(2, .008 / Math.max(dt, .004)); u.uRad.value = this.first ? 0 : this.rad || 0; u.uEye.value.copy(cam.position); this.mb.render(r, this.a); src = this.a; }
    if (over) { const u = over.u; u.uDep.value = this.main.depthTexture; u.uNF.value.set(cam.near, cam.far); const ac = r.autoClear; r.autoClear = false; r.setRenderTarget(this.a); r.render(over.scene, cam); r.autoClear = ac; }
    this.prev.copy(vp); this.first = false;
    let s = src; for (const [i, m] of this.mips.entries()) { this.down.u.tC.value = s.texture; this.down.u.px.value.set(1 / s.width, 1 / s.height); this.down.u.first.value = i === 0 ? 1 : 0; this.down.render(r, m); s = m; }
    for (let i = this.ups.length - 1; i >= 0; i--) { this.upP.u.tC.value = s.texture; this.upP.u.tB.value = this.mips[i].texture; this.upP.u.px.value.set(1 / s.width, 1 / s.height); this.upP.render(r, this.ups[i]); s = this.ups[i]; }
    for (const d of this.drops) { d.w *= Math.exp(-dt * 2.2); d.y -= dt * d.z * (.5 + d.z * 14); }
    const f = this.fin.u; f.uWet.value = this.drops.some(d => d.w > .01) ? 1 : 0; f.tC.value = src.texture; f.tB.value = s.texture; f.uExp.value = this.exposure; f.uAsp.value = this.w / this.h; this.fin.render(r, null);
  }
}
