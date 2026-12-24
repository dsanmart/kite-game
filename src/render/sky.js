// Sky dome from the baked panorama, plus the sun itself and image-based light for the rider and kite.
import * as THREE from '../../vendor/three.module.js';
import { SKY, skyGLSL } from './common.js';
export class Sky {
  constructor(r, tex) {
    const mk = (extra) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...SKY }, side: THREE.BackSide, depthWrite: false,
      vertexShader: 'out vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `precision highp float; in vec3 vD; layout(location=0) out vec4 o; ${skyGLSL} void main(){ vec3 d = normalize(vD); vec3 c = skyLod(d, 0.); float m = max(dot(d, SUN), 0.); ${extra} o = vec4(c, 1.); }` });
    const geo = new THREE.SphereGeometry(10, 48, 32);
    this.mesh = new THREE.Mesh(geo, mk('c += SUNC * (70. * pow(uDay, 6.) * smoothstep(.99985, .99993, m) + 5. * pow(m, 3500.) + .9 * pow(m, 300.) + .08 * pow(m, 30.)); c = mix(c, hazeColor(d) * 1.02, smoothstep(.010, -.004, d.y) * .5);')); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
    this.r = r; const sc = this.sc = new THREE.Scene(); sc.add(new THREE.Mesh(geo, mk('if (d.y < 0.) { float f = pow(1. + d.y, 4.); c = mix(vec3(.010, .060, .075), hazeColor(d) * .8, f); } c += SUNC * (.9 * pow(m, 60.) + .3 * pow(m, 8.));')));
    this.light();
  }
  // image-based light from whatever sky is up now
  light() { this.env?.dispose(); const pm = new THREE.PMREMGenerator(this.r), t = pm.fromScene(this.sc, 0, .1, 100); this.env = t.texture; pm.dispose(); }
}
