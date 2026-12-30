// The sea: big waves shared with the physics, GPU wind chop on top, a persistent foam map for wake and whitecaps.
import * as THREE from '../../vendor/three.module.js';
import { Pass, RT, SKY, skyGLSL, wakeGLSL, waveGLSL, waveUniforms, setWaves, shoreGLSL, v3, fl } from './common.js';
import { Chop } from './chop.js';
import { SPOT, bargeAt } from '../sim/spot.js';
const FOAM = 72;                                                 // metres covered by the foam map
export class Ocean {
  constructor(r, sky, q) {
    this.r = r; this.chop = new Chop(r, q.fft); this.wu = waveUniforms();
    // tiling foam texture: r = lacy bubbles, g = fine grain, b = soft clumps
    this.pat = RT(512, 512, { type: THREE.UnsignedByteType, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.pat.texture.anisotropy = SPOT.reef || SPOT.isle ? 2 : 8;   // calm water at a low angle is what costs most, and there it looks the same with 2
    new Pass(/* glsl */`vec2 h2(vec2 p){ vec3 a = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973)); a += dot(a, a.yzx + 33.33); return fract((a.xx + a.yz) * a.zy); }
      vec2 vor(vec2 p, float n){ vec2 i = floor(p), f = fract(p); float a = 9., b = 9.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++){ vec2 g = vec2(x, y), o = h2(mod(i + g, n) + n); float d = length(g + o - f); if (d < a){ b = a; a = d; } else b = min(b, d); } return vec2(a, b - a); }
      float vn(vec2 p, float n){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h2(mod(i,n)).x, h2(mod(i+vec2(1,0),n)).x, f.x), mix(h2(mod(i+vec2(0,1),n)).x, h2(mod(i+vec2(1,1),n)).x, f.x), f.y); }
      void main(){ vec2 w = vUv + .018 * vec2(vn(vUv*8.,8.) - .5, vn(vUv*8.+3.,8.) - .5) + .008 * vec2(vn(vUv*24.,24.) - .5, vn(vUv*24.+5.,24.) - .5); float l = 0.; l += (1. - smoothstep(.0,.16,vor(w*9.,9.).y)) * .55; l += (1. - smoothstep(.0,.22,vor(w*21.,21.).y)) * .42; l += (1. - smoothstep(.0,.30,vor(w*47.,47.).y)) * .30;
        float c = vn(vUv*5.,5.)*.5 + vn(vUv*11.,11.)*.3 + vn(vUv*27.,27.)*.2; o = vec4(clamp(l * .75 * (.45 + c), 0., 1.), vn(vUv*128.,128.)*.5 + vn(vUv*230.,230.)*.5, c, 1.); }`).render(r, this.pat);
    const n = q.foam; this.fa = RT(n, n); this.fb = RT(n, n); this.fc = new THREE.Vector2(); this.fn = n;
    r.setRenderTarget(this.fa); r.clearColor(); r.setRenderTarget(this.fb); r.clearColor();
    this.foamPass = new Pass(/* glsl */`uniform sampler2D prev; uniform vec2 shift, ctr; uniform float dt, whitecap; uniform sampler2D uC0, uPat; ${waveGLSL}
      void main(){ vec2 u = vUv + shift; vec4 p = (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) ? vec4(0.) : texture(prev, u); vec2 g = ctr + (vUv - .5) * ${FOAM.toFixed(1)};
        vec4 c0 = textureLod(uC0, g / 41., 1.); float pk = textureLod(uPat, g / 53. + vec2(-uTime * .021, uTime * .004), 3.).b, J = waveSurf(g).z + c0.w * .7 - (pk - .5) * .9; float cap = smoothstep(.88, .38, J) * whitecap; float br = textureLod(uPat, g / 5.3, 1.).r; p.r = p.r * exp(-dt * mix(.30, 1.15 - .8 * br, smoothstep(.30, .80, p.r))); p.g = p.g * exp(-dt * .26); p.b = p.b * exp(-dt * .55); p.r = max(p.r, cap); p.g = max(p.g, p.r * .75); o = p; }`,
      { prev: { value: null }, shift: { value: new THREE.Vector2() }, ctr: { value: new THREE.Vector2() }, dt: { value: 0 }, whitecap: { value: .8 }, uC0: { value: this.chop.c[0].out.texture }, uPat: { value: this.pat.texture }, ...this.wu });
    // stamps: soft blobs of foam added where the board and body touch the water
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.maxS = 256; this.sa = new THREE.InstancedBufferAttribute(new Float32Array(this.maxS * 4), 4); this.sa.setUsage(THREE.DynamicDrawUsage); g.setAttribute('s', this.sa); g.instanceCount = 0; this.sg = g; this.sn = 0;
    this.sm = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ctr: this.foamPass.u.ctr }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `in vec4 s; uniform vec2 ctr; out vec2 q; out float a; void main(){ q = position.xy; a = s.w; vec2 p = (s.xy + position.xy * s.z - ctr) / ${(FOAM / 2).toFixed(1)}; gl_Position = vec4(p, 0., 1.); }`, fragmentShader: 'precision highp float; in vec2 q; in float a; out vec4 o; void main(){ float d = length(q); float f = a * smoothstep(1., .30, d); o = vec4(f, f, f, f); }' });
    this.sscene = new THREE.Scene(); const sm = new THREE.Mesh(g, this.sm); sm.frustumCulled = false; this.sscene.add(sm); this.scam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    // ring mesh around the camera, fine near, coarse far
    const R = q.rings, A = q.sectors, pos = new Float32Array((R + 1) * A * 3), idx = []; const r0 = .45, gr = Math.pow(9500 / r0, 1 / (R - 1));
    for (let i = 0; i <= R; i++) for (let j = 0; j < A; j++) { const k = (i * A + j) * 3, an = (j + (i & 1) * .5) / A * Math.PI * 2, rr = i ? r0 * Math.pow(gr, i - 1) : 0; pos[k] = Math.cos(an) * rr; pos[k + 1] = rr; pos[k + 2] = Math.sin(an) * rr; }
    for (let i = 0; i < R; i++) for (let j = 0; j < A; j++) { const a = i * A + j, b = i * A + (j + 1) % A, c = a + A, d = b + A; idx.push(a, b, c, b, d, c); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx);
    this.u = { ...this.wu, ...SKY, uC0: { value: this.chop.c[0].out.texture }, uC1: { value: this.chop.c[1].out.texture }, uPat: { value: this.pat.texture }, uFoam: { value: null }, uFoamC: { value: this.foamPass.u.ctr.value }, uCenter: { value: new THREE.Vector2() }, uShadow: { value: null }, uShadowM: { value: new THREE.Matrix4() }, uStep: { value: (gr - 1) }, uRough: { value: 1 }, uCap: { value: .8 }, uCam: { value: new THREE.Vector3() }, uWk: { value: new THREE.Vector4(0, 0, 1, 0) }, uWs: { value: new THREE.Vector2(0, 1) }, uShip: { value: new THREE.Vector2(1e5, 0) } };
    this.mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: this.u, side: THREE.DoubleSide,
      vertexShader: /* glsl */`uniform vec2 uCenter, uFoamC; uniform float uStep; out vec2 vG; out vec3 vP; out float vCut; ${waveGLSL} ${shoreGLSL} ${wakeGLSL}
        void main(){ vec2 g = uCenter + position.xz; float r = position.y; vCut = max(.01, r * uStep * 3.2); float att = fadeAt(g, depthAt(g)); vec3 p = waveDisp(g, vCut); p.xz = mix(g, p.xz, ${SPOT.reef ? 'min(att, 1.)' : 'att'}); p.y *= att;${SPOT.barge ? ' p.y += ship(g);' : ''} if (uWs.x > .01) p.y += wake(g); float inl = g.x - shoreLine(g.y);
          if (inl > -70. && inl < 20.) { float ease = smoothstep(9., 2., vCut) * smoothstep(4., 15., distance(g, uFoamC)); vec3 b = surfAt(-inl, g.y, uTime); p.y += b.x * ease; p.x += b.y * ease; if (inl > -2.) { float reach = swash(g.y, uTime) + .5 + r * uStep * 1.5; p.y = inl < reach ? max(p.y, max(inl, 0.) * .055 + .022 + r * .0006) : -1.; } }
          p.y -= r * r / 12.7e6; float gone = step(40. + r * uStep * 4., inl) * step(inl, 1e5); vG = g; vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); if (gone > .5) gl_Position = vec4(0., 0., 2., 1.); }`,
      fragmentShader: /* glsl */`precision highp float; precision highp sampler2D; in vec2 vG; in vec3 vP; in float vCut; layout(location = 0) out vec4 o;
        uniform sampler2D uC0, uC1, uPat, uFoam; uniform highp sampler2DShadow uShadow; uniform vec2 uFoamC; uniform mat4 uShadowM; uniform float uRough, uCap; uniform vec3 uCam; ${skyGLSL} ${waveGLSL} ${shoreGLSL} ${wakeGLSL}
        float shadow(vec3 p){ vec4 s = uShadowM * vec4(p, 1.); vec3 c = s.xyz * .5 + .5; if (c.x < .01 || c.y < .01 || c.x > .99 || c.y > .99) return 1.; float a = 0.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) a += texture(uShadow, vec3(c.xy + vec2(x, y) * .0014, c.z - .0008)); return a / 9.; }
        void main(){ float inl = vG.x - shoreLine(vG.y), run = -9.; if (inl > -9.) { if (inl > 12.) discard; run = swash(vG.y, uTime); if (inl > run) discard; }
          vec3 toC = uCam - vP; float dist = length(toC); vec3 V = toC / dist; float depth = depthAt(vG), att = fadeAt(vG, depth), lag = lagoon(vG);
          vec4 S = waveSurf(vG); float far = 1. - exp(-dist / 260.); S.xy *= att * mix(1., .55, far); vec3 sf = inl > -66. ? surfAt(-inl, vG.y, uTime) : vec3(0.); if (sf.x > .004) { float q = smoothstep(4., 15., distance(vG, uFoamC)) * (1. - far * .5); sf.x *= q; float w = sf.z < 0. ? mix(.9, .30, smoothstep(62., 24., -inl)) : 1.05, dh = -2. * sf.z / (w * w) * sf.x; S.xy += vec2(dh * .19, -dh * .077 * cos(vG.y * .035)); } float h = S.w * att;${SPOT.barge ? ' float shp = 0.; if (abs(vG.x - uShip.x) < 190. && dist < 900.) { float e = .5; shp = ship(vG); S.xy += vec2(ship(vG + vec2(e, 0.)) - shp, ship(vG + vec2(0., e)) - shp) / e; h += shp; }' : ''}
          float gust = .62 + .75 * texture(uPat, vG / 310. + vec2(-uTime * .012, 0.)).b;
          mat2 rot = mat2(.8, .6, -.6, .8); vec4 c0 = texture(uC0, vG / 41.), c1 = texture(uC1, vG / 6.3), c2 = texture(uC1, rot * vG / 9.7 + .37);
          vec2 fu0 = (vG - uFoamC) / ${FOAM.toFixed(1)} + .5; vec2 wk = vec2(0.); float tb = 0.; if (dist < 45. && max(abs(fu0.x - .5), abs(fu0.y - .5)) < .48) { float e = 1.6 / float(textureSize(uFoam, 0).x), nf = smoothstep(45., 25., dist); tb = texture(uFoam, fu0).b; wk = vec2(texture(uFoam, fu0 + vec2(e, 0.)).b - texture(uFoam, fu0 - vec2(e, 0.)).b, texture(uFoam, fu0 + vec2(0., e)).b - texture(uFoam, fu0 - vec2(0., e)).b) * -.55 * nf; tb *= nf; }
          float push = 0.; if (uWs.x > .01 && distance(vG, uWk.xy) < 9.) { float e = .035, w0 = wake(vG); wk += (vec2(w0) - vec2(wake(vG - vec2(e, 0.)), wake(vG - vec2(0., e)))) / e * -1. * vec2(-1.); push = smoothstep(.02, .11, w0) * uWs.x; }
          vec4 c3 = dist < 30. ? texture(uC1, vG / 2.3 + .11) : vec4(0.); float cl = smoothstep(30., 8., dist);
          vec2 sl = S.xy + wk + c1.yx * tb * .9 + c3.xy * (.30 + .9 * tb) * cl * uRough + (c0.xy + c1.xy * .8 + (c2.xy * rot) * .55) * uRough * gust * mix(.35, 1., att) * (1. - .55 * lag); vec3 N = normalize(vec3(-sl.x, 1., -sl.y));
          vec3 Nb = normalize(vec3(-S.x, 1., -S.y)); float n0 = dot(N, V), seen = smoothstep(-.22, .16, n0); if (n0 < .03) N = normalize(N + V * (.03 - n0));   // slopes turned away from you mirror the next wave, not the sky
          float s2 = mix(.0022, .030, 1. - exp(-dist / 170.)) * mix(.7, 1.3, gust - .3); vec3 dNx = dFdx(N), dNy = dFdy(N); s2 += min(.16 * (dot(dNx, dNx) + dot(dNy, dNy)), .045); float sg = sqrt(s2), nv = max(dot(N, V), .02);
          float F = .02 + .98 * pow(1. - nv, 5.) / (1. + 22.7 * pow(sg, 1.5));
          vec3 R = reflect(-V, N); R.y = abs(R.y) + sg * .55; R = normalize(R); vec3 refl = skyLod(R, clamp(log2(sg * 900.), 1.5, 7.));
          float sh = dist < 60. ? shadow(vP) : 1.;
          vec3 H = normalize(V + SUN); float nh = max(dot(N, H), .01), t2 = (1. - nh * nh) / (nh * nh); float D = exp(-t2 / (2. * s2)) / (6.2832 * s2 * nh * nh * nh * nh); vec3 glint = SUNC * min(D * (.02 + .98 * pow(1. - max(dot(V, H), 0.), 5.)) / (4. * max(nv, .12)) * 5.6, 15.) * sh;
          // the body of the water: dark teal, turquoise where light comes through a crest
          vec3 amb = skyLod(vec3(0., 1., 0.), 7.); float back = pow(clamp(dot(V, -normalize(vec3(SUN.x, -.08, SUN.z))), 0., 1.), 3.); float crest = smoothstep(-.35, 1.7, h + (c0.z) * .6);
          float face = clamp(dot(Nb, -SUN) * 1.6 + .62, 0., 1.); vec3 body = ${v3(SPOT.water.deep)}; body += ${v3(SPOT.water.crest)} * crest * crest * (.35 + 2.3 * back * face) * mix(.35, 1., sh); body += vec3(.004, .055, .060) * max(dot(N, SUN), 0.) * sh;
          vec2 fuv = (vG - uFoamC) / ${FOAM.toFixed(1)} + .5; vec4 fm = texture(uFoam, fuv); float inside = smoothstep(.5, .44, max(abs(fuv.x - .5), abs(fuv.y - .5))); fm *= inside;
          body = mix(body, vec3(.05, .30, .31) * (.35 + .65 * sh), fm.g * .55);
          vec3 tr = exp(-max(depth, 0.) * ${v3(SPOT.water.clear)}); vec3 sand = ${v3(SPOT.water.floor)} * (.55 + .45 * sh) * (1. + .25 * (c0.z + c1.z * 3.)); body = mix(body + ${v3(SPOT.water.glow)} * tr.g * .8, sand, tr * .85);
          if (inl > -5.) body = mix(body, vec3(.215, .160, .095) * (.45 + .55 * sh) * (1. + .5 * c1.z), smoothstep(-5., 1., inl)); body += vec3(.02, .26, .23) * sf.x * (.7 + 1.6 * back) * smoothstep(-1.6, -.2, sf.z) * smoothstep(1.4, .2, sf.z) * mix(.4, 1., sh); body *= uDay * uDay; refl = mix(refl, refl * vec3(.62, .80, .96), .65); refl = mix(body * 1.6 + amb * .05, refl, seen); vec3 c = body * (1. - F) + refl * F * .82 + glint * seen;
          // foam: wake and local whitecaps from the map, distant whitecaps straight from the wave shape
          vec3 pt = mix(texture(uPat, vG / 3.1 + c0.xy * .02).rgb, texture(uPat, vG / 1.15 + c1.xy * .02).rgb, .45 * cl), pt2 = texture(uPat, vG / 11.7).rgb; vec2 st = vec2(vG.x * .16, vG.y) / 13.; float streak = texture(uPat, st).r;
          float pk = texture(uPat, vG / 53. + vec2(-uTime * .021, uTime * .004)).b, cap = smoothstep(.88, .38, S.z + c0.w * .7 - (pk - .5) * .9 + (pt2.b - .5) * .12) * att * uCap * (1. - inside * .9); float slick = smoothstep(.46, .85, streak * (.55 + gust * .65)) * .36 * uCap * smoothstep(420., 40., dist) * smoothstep(8., 45., -inl);
          float line = shoreLine(vG.y) - vG.x; float wsh = sin(line * .19 + uTime * .75 + sin(vG.y * .035) * 2.2 + pt2.b * 2.) * .5 + .5; // white water: starts along the crest where a wave breaks, lies behind it in torn sheets, and is thinnest just before the next one
          float surf = 0.; if (line < 95.) { float brk = smoothstep(.42, .60, texture(uPat, vec2(vG.y / 47. + floor((surfPh(line, vG.y, uTime) + 1.5708) / 6.28318) * .37, line / 160.)).b + smoothstep(40., 12., line) * .32), aft = sf.z < 0. ? smoothstep(-.42, -.12, sf.z) : exp(-sf.z * mix(1.5, .75, brk)); surf = smoothstep(70., 34., line) * smoothstep(3., 12., line) * aft * brk * (.62 + .5 * pt2.b) + smoothstep(95., 30., line) * smoothstep(.72, 1., wsh * (.75 + .5 * pt2.b)) * .5;
          if (line < 14.) { float in_ = max(0., run - inl), age = .5 + .5 * sin(surfPh(0., vG.y, uTime) + 1.2); surf = max(surf, smoothstep(14., 5., line) * (.30 + .34 * pt2.b + .22 * wsh)); if (inl > -9.) surf = max(surf * smoothstep(3., -4., inl), max(exp(-in_ * 3.4) * (.80 - .25 * age), exp(-in_ * .42) * (.56 - .26 * age) * (.55 + .8 * pt2.b))); } }
          float fa = clamp(max(max(fm.r * 1.15, fm.g * .42), max(cap * (1. - lag), max(surf, smoothstep(1.5, .15, depth) * smoothstep(60., 70., line) * (.35 + .65 * pt2.b) * (.6 + .4 * wsh)))) + slick + push * (.35 + .6 * pt2.b)${SPOT.barge ? ' + smoothstep(.45, 1.1, shp) * (.3 + .6 * pt2.b)' : ''}${SPOT.reef ? ' + smoothstep(.35, 1.5, h) * reefAt(vG) * ' + fl(1.1 / SPOT.reef.grow) + ' * (.35 + .8 * pt2.b)' : ''}, 0., 1.); float lace = mix(pt.r, pt2.r, .35) * .8 + pt.g * .25; float f = smoothstep(1. - fa * 1.02, 1.42 - fa * .85, lace + .28 + fa * .22) * smoothstep(0., .10, fa); f = max(f, smoothstep(.80, 1., fa) * .95);
          float nl = max(dot(normalize(vec3(-sl.x * 1.4 + (pt.g - .5) * .5, 1., -sl.y * 1.4)), SUN), 0.); vec3 fc = (mix(amb, vec3(dot(amb, vec3(.3, .5, .2))), .55) * 1.15 + vec3(.10, .12, .13) * uDay + SUNC * (nl * 2.1 + back * .55) * mix(.22, 1., sh)) * mix(.70 + .3 * pt.r + .15 * pt.g, .50 + .42 * pt.r + .34 * pt.g + .16 * pt2.b, cl); c = mix(c, fc, f * mix(1., .80 + .20 * smoothstep(.12, .5, pt.r + pt.g * .3), cl));
          c = applyHaze(c, -V, dist, .00011); o = vec4(max(c, 0.), 1.); }` });
    this.mesh = new THREE.Mesh(geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }
  setWaves(w, knots) { setWaves(this.wu, w); this.u.uRough.value = (.55 + .45 * knots / 30) * SPOT.chop; this.foamPass.u.whitecap.value = this.u.uCap.value = Math.min(1, Math.max(0, (knots - 12) / 16)); }
  // world position -> undisplaced grid position, so foam rides with the moving water
  toGrid(waves, x, z, t) { let gx = x, gz = z; for (let i = 0; i < 2; i++) { const d = waves.displace(gx, gz, t); gx += x - d.x; gz += z - d.z; } return [gx, gz]; }
  stamp(gx, gz, r, a) { if (this.sn >= this.maxS) return; this.sa.setXYZW(this.sn++, gx, gz, r, a); }
  update(t, dt, focus, camPos) {
    if (SPOT.barge) { const b = bargeAt(camPos.z, t); this.u.uShip.value.set(b.x, b.z); }
    this.wu.uTime.value = t; this.chop.update(t); const r = this.r, px = FOAM / this.fn, cx = Math.round(focus.x / px) * px, cz = Math.round(focus.z / px) * px, p = this.foamPass.u;
    p.shift.value.set((cx - this.fc.x) / FOAM, (cz - this.fc.y) / FOAM); this.fc.set(cx, cz); p.ctr.value.copy(this.fc); p.prev.value = this.fa.texture; p.dt.value = dt; this.foamPass.render(r, this.fb);
    this.sg.instanceCount = this.sn; if (this.sn) { this.sa.needsUpdate = true; const ac = r.autoClear; r.autoClear = false; r.render(this.sscene, this.scam); r.autoClear = ac; } this.sn = 0; r.setRenderTarget(null);
    [this.fa, this.fb] = [this.fb, this.fa]; this.u.uFoam.value = this.fa.texture; this.u.uCenter.value.set(camPos.x, camPos.z); this.u.uCam.value.copy(camPos);
  }
}
