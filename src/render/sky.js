// Sky dome from the baked panorama, plus the sun itself and image-based light for the rider and kite.
import * as THREE from '../../vendor/three.module.js';
import { SKY, skyGLSL } from './common.js';
export class Sky {
  constructor(r, tex) {
    const mk = env => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...SKY, uEnv: { value: env } }, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'out vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `precision highp float; in vec3 vD; layout(location=0) out vec4 o; ${skyGLSL} uniform float uEnv; void main(){ vec3 d = normalize(vD); vec3 c; if (uEnv > .5) c = skyLod(d, 0.); else { vec2 uv = vec2(atan(d.z, abs(d.x) + abs(d.z) < 1e-6 ? 1e-6 : d.x) * .15915494 + .5, sqrt(asin(clamp(d.y, 0., 1.)) * .63661977)); c = textureLod(uSky, uv, 0.).rgb; vec3 s = textureLod(uSky, uv, 3.2).rgb; c = c * c * 4.; s = s * s * 4.; vec3 e = abs(c - s) / (s + .02); float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5, k = smoothstep(.05, .16, max(e.r, max(e.g, e.b))); c = max(mix(s, c, k) + sqrt(max(s, 0.)) * n * .016, 0.); }   /* plain sky is taken from a softer copy: the picture is packed in squares and they would show. Clouds stay sharp */
        float m = max(dot(d, SUN), 0.);
        if (uEnv > .5) { if (d.y < 0.) { float f = pow(max(1. + d.y, 0.), 4.); c = mix(vec3(.010, .060, .075), hazeColor(d) * .8, f); } c += SUNC * (.9 * pow(m, 60.) + .3 * pow(m, 8.)); }
        else { c = mix(vec3(dot(c, vec3(.25, .55, .20))), c, 1. + .32 * smoothstep(.02, .22, d.y) * smoothstep(.02, .22, (c.b - c.r) / max(c.b, .01)) * smoothstep(.7, .9, uDay));      // clear air: a little more blue than the dusty light gives
        c += SUNC * (70. * pow(uDay, 6.) * smoothstep(.99985, .99993, m) + 5. * pow(m, 3500.) + .9 * pow(m, 300.) + .08 * pow(m, 30.)); c = mix(c, hazeColor(d) * 1.02, smoothstep(.010, -.004, d.y) * .5); c = mix(c, vec3(.012, .075, .095) * uDay, smoothstep(.05, .16, -d.y)); /* a lens that dips into a wave sees water, not sky */ } o = vec4(c, 1.); }` });
    const geo = new THREE.SphereGeometry(10, 48, 32);
    this.mesh = new THREE.Mesh(geo, mk(0)); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
    this.r = r; const sc = this.sc = new THREE.Scene(); sc.add(new THREE.Mesh(geo, mk(1)));
    this.light();
  }
  // image-based light from whatever sky is up now
  light() { const pm = this.pm ||= new THREE.PMREMGenerator(this.r), t = pm.fromScene(this.sc, 0, .1, 100); this.rt?.dispose(); this.rt = t; this.env = t.texture; }
}
