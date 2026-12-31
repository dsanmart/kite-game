// Builds the world and draws one frame of it from a state snapshot.
import { unpackGlb } from './render/unpack.js';
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { SUN, SUN_COLOR, SKY, Pass, skyGLSL, setPhotos } from './render/common.js';
import { dayAt } from './days.js';
import { inShop, depthAt, PIER, TOWER, BUOYS, BOAT, SPOT, pierAt, shoreLine, bargeAt } from './sim/spot.js';
import { loadMotion } from './render/motion.js';
import { openFolk } from './render/folk.js';
import { Marks, buoyGeo } from './render/marks.js';
import { Place } from './render/place.js';
import { GhostKiter } from './render/ghost.js';
import { SeaLife } from './render/sealife.js';
import { Ocean, sunk } from './render/ocean.js';
import { Sky } from './render/sky.js';
import { Shore, Others } from './render/shore.js';
import { Beach } from './render/life.js';
import { RiderModel } from './render/riderModel.js';
import { KiteModel } from './render/kiteModel.js';
import { Spray } from './render/spray.js';
import { Contact, wetArms } from './render/contact.js';
import { Post } from './render/post.js';
import { DETAIL } from './render/surface.js';
import { stuff, many } from './render/stuff.js';
import { CameraRig } from './camera.js';
import { ShopModel, MAKER } from './render/shop.js';
import { KITES, BOARDS, HARNESSES, BRANDS, look } from './gear.js';
import { kiteShape, paintKite, boardShape, paintBoard } from './render/gearShape.js';
const V3 = THREE.Vector3, from = o => new V3(o.x, o.y, o.z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
// a skeleton is placed by hand each frame. Switched off as far as drawing goes, three no longer walks through all its bones to look for something to draw
const bonesOut = g => { g.placed = true; g.traverse(o => { if (!o.isBone || o.parent?.isBone) return; let n = 0; o.traverse(q => { if (!q.isBone) n++; }); if (!n) o.visible = false; }); };
const LAMPS = new V3(-.52, .78, .34).normalize();
export const QUALITY = {
  low: { lazy: 1, taps: 5, sand: 512, blur: 0, people: 8, fft: 128, foam: 512, rings: 150, sectors: 180, puffs: 260, drops: 1200, sprayRate: .55, msaa: 2, shoreZ: 160, others: 3, scale: .8, shadow: 1024 },
  medium: { taps: 7, sand: 1024, blur: 4, people: 14, fft: 256, foam: 1024, rings: 220, sectors: 300, puffs: 520, drops: 3200, sprayRate: 1, msaa: 4, shoreZ: 320, others: 5, scale: 1, shadow: 1536 },
  high: { taps: 9, sand: 1024, blur: 5, people: 20, fft: 256, foam: 1024, rings: 300, sectors: 420, puffs: 900, drops: 6000, sprayRate: 1.5, msaa: 4, shoreZ: 512, others: 8, scale: 1.5, shadow: 2048 },
};
const fine = n => /^(body|gear)_(orm|normal|wrinkle)/.test(n) ? 2 : 8;   // only colours need to stay sharp at a slant
const picture = (tl, url) => tl.loadAsync(url + '.webp').catch(() => tl.loadAsync(url + '.jpg'));   // the .jpg originals are the fallback
// models are stored with 16-bit positions and texture coordinates (tools/pack-models.mjs): back to real sizes
function unpack(g) {
  const J = g.parser.json, done = new Set(); g.scene.traverse(o => { if (!o.isMesh) return; const ref = g.parser.associations.get(o), pr = J.meshes[ref.meshes].primitives[ref.primitives || 0].attributes; if (done.has(o.geometry)) return; done.add(o.geometry);
    for (const [n, k] of [['position', 'POSITION'], ['uv', 'TEXCOORD_0'], ['uv1', 'TEXCOORD_1']]) { const a = o.geometry.attributes[n], s = pr[k] != null && J.accessors[pr[k]].extras?.scale; if (!a || !s) continue; const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c) * s; o.geometry.setAttribute(n, new THREE.BufferAttribute(f, a.itemSize)); }
    o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); }); return g;
}
// the two outfits: which skin and which colours
export const STYLES = { sunset: ['body', 'gear'], acid: ['body', 'acid'] };
export async function loadAssets(onProgress = () => {}, style = 'sunset') {
  const base = new URL('../assets/', import.meta.url).href, jobs = [], T = {}; let done = 0; const tick = p => { jobs.push(p.then(x => { onProgress(++done / jobs.length); return x; })); };
  const tl = new THREE.TextureLoader(), tex = (n, srgb, flip) => tick(picture(tl, base + n).then(t => { t.flipY = flip; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = fine(n); T[n] = t; }));
  const [skin, cloth] = STYLES[style] || STYLES.sunset, dress = (s, c) => [[s + '_color', true], [s + '_orm', false], [s + '_normal', false], [c + '_color', true], ['body_wrinkle', false]]; for (const [n, c] of dress(skin, cloth)) tex(n, c, false);
  tex('gear_orm', false, false); tex('gear_normal', false, false); tex('hair', false, false); tex('kite_color', true, false); tex('board_color', true, false); tex('sky', false, true); tex('hills', false, false); tex('hills_normal', false, false); tex('hills_color', true, false);
  let rider, gear, anchors; const gl = new GLTFLoader(); const model = n => import(`../assets/${n}.glb.js`).then(m => gl.parseAsync(unpackGlb(m.default), '')).then(unpack);
  tick(model('rider').then(g => rider = g)); tick(model('gear').then(g => gear = g)); tick(fetch(base + 'kite_anchors.json').then(r => r.json()).then(a => anchors = a));
  await Promise.all(jobs); const G = {}; gear.scene.traverse(o => { if (o.isMesh) G[o.name === 'deck' ? 'board' : o.name] = o.geometry; }); T.sky.wrapS = THREE.RepeatWrapping; T.sky.wrapT = THREE.ClampToEdgeWrapping; T.sky.needsUpdate = true;
  // what only the beach needs comes later: the people and all recorded movement. rest() starts it and resolves when it is there
  const folkTex = (n, c, a) => picture(tl, base + n).then(t => { t.flipY = true; t.colorSpace = c ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = a; t.needsUpdate = true; return t; });
  const A = { T, rider, gear: G, anchors, crowd: null }; let more; A.rest = () => more ||= Promise.all([Promise.all([loadMotion(), ...['sand', 'grass', 'wood', 'thatch'].map(n => picture(tl, base + n).then(t => { t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.format = THREE.RedFormat; t.anisotropy = 2; T[n] = t; }).catch(() => console.warn('No photo of ' + n)))]), import('../assets/folk.js').then(m => openFolk(m.default)), folkTex('folk_skin', 0, 2), folkTex('prints', 0, 8), ...['ana', 'mara', 'leo', 'tom'].flatMap(n => [folkTex('skin_' + n, 1, 4), folkTex('cloth_' + n, 0, 4)])]).then(([, { crowd, props }, relief, prints, ...t]) => { ['ana', 'mara', 'leo', 'tom'].forEach((n, i) => Object.assign(crowd[n], { skin: t[i * 2], folds: t[i * 2 + 1], hair: T.hair, relief, prints, props })); A.crowd = crowd; return A.crowd; }).catch(e => { more = null; throw e; });   // a photo of the ground may fail alone; anything else can be asked for again

  // another spot: its hills and its sky. The ones from Tarifa stay in memory, the others are fetched when you go there
  const home = {}; A.place = async (id, S) => {
    const f = S.hills.file, own = f === 'hills', L = [['hills', f, 0], ['hills_normal', f + '_normal', 0], ['hills_color', f + '_color', 1]]; await Promise.all([...L, ...(own ? [] : [['sky_' + id, 'sky_' + id, 0, 1], ['sky_storm_' + id, 'sky_storm_' + id, 0, 1]])].map(async ([n, file, c, sky]) => {
      const k = own ? n : file; if (!home[k]) { if (own && T[n] && !T[n].userData.away) home[k] = T[n]; else { const t = await picture(tl, base + file); t.flipY = !!sky; t.colorSpace = c ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = sky ? 8 : 2; if (sky) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; } t.userData.away = !own; home[k] = t; } } }));
    return () => { for (const [n, file] of L) { if (!home[n] && T[n]) home[n] = T[n]; T[n] = home[own ? n : file] || T[n]; } if (!own) for (const k of ['sky_', 'sky_storm_']) T[k + id] = home[k + id]; };
  };
  // another outfit is fetched when it is first chosen
  A.wear = async s => { const [a, b] = STYLES[s]; await Promise.all(dress(a, b).filter(([n]) => !T[n]).map(([n, c]) => picture(tl, base + n).then(t => { t.flipY = false; t.colorSpace = c ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = fine(n); T[n] = t; }))); return [a, b]; };
  return A;
}
export class World {
  constructor(canvas, assets, qName) {
    Pass.made.length = 0; this.qName = qName; DETAIL.fine = qName !== 'low'; const q = this.q = QUALITY[qName], r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false }); this.assets = assets;
    r.autoClear = true; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.setClearColor(0, 0); r.info.autoReset = false;
    const s = this.scene = new THREE.Scene(), { T, gear } = assets; this.cam = new THREE.PerspectiveCamera(60, 1, .12, 16000); this.rig = new CameraRig(this.cam);
    setPhotos(T); SKY.uSky.value = T.sky; this.sky = new Sky(r, T.sky); s.environment = this.sky.env; s.environmentIntensity = .72; s.add(this.sky.mesh);
    const sun = this.sun = new THREE.DirectionalLight(SUN_COLOR, 6.2); sun.castShadow = true; sun.shadow.mapSize.set(q.shadow, q.shadow); Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 3.6, bottom: -3.6, near: 1, far: 125 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .012; sun.shadow.radius = 1.6; s.add(sun, sun.target);
    // light bouncing up off the bright water in front of the rider
    this.fill = new THREE.HemisphereLight(0x8fc4d8, 0x2f7f86, .34); s.add(this.fill);
    this.ocean = new Ocean(r, T.sky, q); s.add(this.ocean.mesh); this.shore = new Shore(T.sky, q, r); s.add(this.shore.group); for (const m of [this.shore.near, this.shore.land]) { m.material.uniforms.uShadow = this.ocean.u.uShadow; m.material.uniforms.uShadowM = this.ocean.u.uShadowM; } this.beach = new Beach(assets, q); s.add(this.beach.group); this.marks = new Marks(); this.place = new Place(); s.add(this.marks.group, this.place.group);
    this.rider = new RiderModel(assets.rider, gear, T); this.rider.dress(...(STYLES[assets.worn] || STYLES.sunset), T); s.add(this.rider.group); this.kite = new KiteModel(gear, T, assets.anchors); s.add(this.kite.group, this.kite.lines.mesh);
    this.spray = new Spray(T.sky, q, r); this.contact = new Contact(this.spray, (x, z) => { const d = depthAt(x, z), y = this.seaAt(x, z); return d < 0 ? -9 : d < .5 ? Math.max(y, .022) : y; }, (x, z, r, a) => { const g = this.ocean.toGrid(this.waves, x, z, this.now); this.ocean.stamp(g[0], g[1], r, a); }); this.rider.sea = (x, z) => this.seaAt(x, z); this.arm = wetArms([this.rider.mat.body], this.rider.rest); this.dip(this.rider); this.life = new SeaLife(this.spray, q.sprayRate < 1 ? .6 : 1); this.life.stamp = (x, z, r, a) => { const g = this.ocean.toGrid(this.waves, x, z, this.life.t); this.ocean.stamp(g[0], g[1], r, a); }; s.add(this.life.group); this.post = new Post(r, q); this.post.exposure = .80; this.passes = [...Pass.made]; this.scale = q.scale; this.wake = 0; if (assets.crowd) { this.dips(this.beach.free.flat()); this.addShop(); }
  }
  // what of this body is under water will show through it. It has to be drawn before the sea for that
  dip(b, u) { for (const m of [b.topM, b.lowM]) if (m) sunk(m, u);   // clothes change hands when somebody dresses. Miss them and the sea hides the shorts but not the skin
    for (const o of [...b.meshes, b.board, b.hat, b.shade]) if (o?.isMesh) { for (const m of [o.material].flat()) sunk(m, u); if (o.renderOrder >= 2) o.renderOrder -= 1.5; } b.seaU = u; }
  dips(L) { for (const b of L) this.dip(b, { uSkAt: { value: new THREE.Vector4(-99, 0, 0, 0) }, uSkLean: { value: new V3() }, uSkOff: { value: new V3() } }); }
  // is some of you under water? On the board only when it is pushed down: a landing, a hard edge, sitting back in the sea
  dipped(S, dt) { const b = this.rider.board.position, m = S.mode, on = m === 'walk' ? S.gy < -.02 && !S.deck : S.dry ? 0 : m === 'ride' || m === 'air' ? S.clear < .3 && this.seaAt(b.x, b.z) - b.y > .10 : this.rider.pel.y - this.seaAt(this.rider.pel.x, this.rider.pel.z) < 1.2; return this.dipK = clamp((this.dipK || 0) + (on ? dt * 9 : -dt * 3), 0, 1); }
  // the sea over somebody else, for this frame only
  sea1(b, on) { if (!b.seaU) return; if (on) this.ocean.sink(b.pel, this.waves.at(b.pel.x, b.pel.z, this.now, this.sk1 ||= {}), this.now, 1, b.seaU); else b.seaU.uSkAt.value.x = -99; }
  // change the weather: the sky picture is fetched the first time it is needed
  async setDay(id) {
    const d = dayAt(id), T = this.assets.T; this.dayId = id; if (!T[d.sky]) { const t = await picture(new THREE.TextureLoader(), new URL('../assets/', import.meta.url).href + d.sky); t.flipY = true; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; T[d.sky] = t; } if (this.dayId !== id) return;
    this.day0 = d; SKY.uSky.value = T[d.sky]; SKY.uSunC.value.set(...d.sunC); SKY.uDay.value = d.day; SKY.uAir.value = d.air ?? .0003; this.sun.intensity = d.sun; this.sun.color.setRGB(...d.colour); this.post.exposure = d.exposure; this.scene.environmentIntensity = d.env; this.sky.light(); this.scene.environment = this.sky.env; this.fill.intensity = .34 * d.day; this.rainOn = d.rain; if (d.rain && !this.rain) this.rain = this.makeRain(); if (this.rain) this.rain.visible = !!d.rain; this.post.first = true;
  }
  // rain: streaks in a box that travels with the camera, moved entirely on the graphics card
  makeRain() {
    const n = Math.round(1500 * this.spray.k), g = new THREE.InstancedBufferGeometry(), a = new Float32Array(n * 3); for (let i = 0; i < a.length; i++) a[i] = Math.random(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('s', new THREE.InstancedBufferAttribute(a, 3)); g.instanceCount = n;
    const u = this.rainU = { ...SKY, uT: { value: 0 }, uV: { value: new V3(11, -8.5, 0) }, uRel: { value: new V3() } }, m = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: 'in vec3 s; uniform float uT; uniform vec3 uV, uRel; out float vA; void main(){ vec3 B = vec3(18., 11., 18.); vec3 p = (fract(s + uV * uT / B - cameraPosition / B) - .5) * B; vec3 rel = uV - uRel, up = normalize(rel); vec3 c = p + up * (position.y - .5) * min(1.1, length(rel) * .022); vec3 side = normalize(cross(up, normalize(p + 1e-4))); float d = length(p); c += side * position.x * max(.0011, d * .00042); vA = smoothstep(.5, 2., d) * smoothstep(9., 5., d); gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + c, 1.); }',
      fragmentShader: `precision highp float; in float vA; layout(location=0) out vec4 o; ${skyGLSL} void main(){ o = vec4(skyLod(vec3(0., 1., 0.), 6.) * 1.5 + .10, vA * .30); }` })); m.frustumCulled = false; m.renderOrder = 8; this.scene.add(m); return m;
  }
  // copy the rider in a riding pose once, for the other people out on the water
  makeOthers(S) {
    if (!this.assets.T.gear_color) { this.assets.wear('sunset').then(() => this.makeOthers(S)).catch(() => {}); return; }   // they wear vest and shorts in the colours of their kite, whatever you chose
    const mine = this.rider.onHead, dressed = this.rider.outfit; this.rider.head('helmet'); this.rider.dress('body', 'gear', this.assets.T); for (let i = 0; i < 40; i++) this.rider.update(S, .05); this.rider.group.updateMatrixWorld(true); const parts = [], o = from(S.pos); o.y = this.rider.board.position.y; const p = new V3();
    for (const m of this.rider.meshes) { if (!m.visible || /hair|fuzz|eyes|shades/.test(m.name)) continue; m.skeleton.update(); const g = m.geometry.clone(), a = g.attributes.position; for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(m.geometry.attributes.position, i); m.applyBoneTransform(i, p); m.localToWorld(p); p.sub(o); a.setXYZ(i, p.x, p.y, p.z); } for (const n in g.attributes) if (/^(_|skin|normal|waist)/.test(n)) g.deleteAttribute(n); g.computeVertexNormals(); const mt = m.material.clone(); mt.side = THREE.DoubleSide; mt.normalMap = null; parts.push({ geo: g, mat: mt, own: /shorts|vest|gear|helmet/.test(m.name) ? 'kite' : m.name === 'body' ? 'skin' : null }); }
    { const g = this.rider.board.geometry.clone(); g.applyMatrix4(this.rider.board.matrixWorld); g.translate(-o.x, -o.y, -o.z); const mt = this.rider.board.material.clone(); mt.side = THREE.DoubleSide; parts.push({ geo: g, mat: mt, own: 'board' }); }
    this.others = new Others(this.q.others, parts, this.assets.gear, this.assets.T); this.scene.add(this.others.group); this.rider.reset(); this.rider.dress(...dressed, this.assets.T); this.rider.head(mine); if (this.assets.crowd) this.meet();
  }
  // translate the shaders of what you see now before the first frame needs them, and those of the spray, because a splash can come at any moment.
  // What only turns up later (whale, fish, jellyfish) waits its turn in `later`
  warm() { const r = this.r, L = [this.life.group]; this.wt = 0; for (const o of L) this.scene.remove(o); const p = Promise.all([this.ready(this.scene), this.ready(this.spray.scene, this.post.a, this.spray.scene), ...this.passes.map(q => this.ready(q.scene, q === this.post.fin ? null : this.post.a, q.scene)), this.ready(this.ocean.sscene, this.post.a, this.ocean.sscene)]); this.scene.add(...L); const seen = new Set(); this.later = []; for (const g of L) g.traverse(o => { if (o.material && !seen.has(o.material)) { seen.add(o.material); this.later.push(o); } }); return p; }
  // resolves when everything in o can be drawn without a wait. Browsers that can do it work on it beside the game
  ready(o, to = this.post.main, lit = this.scene) { const r = this.r, was = r.getRenderTarget(); r.setRenderTarget(to); const p = r.extensions.has('KHR_parallel_shader_compile') ? r.compileAsync(o, this.cam, lit) : (r.compile(o, this.cam, lit), Promise.resolve()); r.setRenderTarget(was); return p; }
  // a few seconds in, one at a time: the next one starts when the last one is done
  trickle(dt) { if (!this.later?.length || this.busy || (this.wt += dt) < 4) return; this.wt = 3.6; this.busy = true; this.ready(this.later.shift()).finally(() => { this.busy = false; }); }
  // the ghost of your best heat, made the first time there is one
  ghosted(g, t, dt, eye) { if (!g && !this.ghost) return; if (!this.ghost) { if (!this.assets.crowd) return; this.ghost = new GhostKiter(this.assets.crowd, this.assets.gear, this.assets.T); this.scene.add(this.ghost.group); } this.ghost.update(g, t, dt, this.waves, eye); }
  meet() { const o = this.others; if (!o) return; this.assets.wear('sunset').then(() => { if (o.real) return; o.meet(this.assets.rider, this.assets.gear, this.assets.T, { low: 1, medium: 2, high: 3 }[this.qName] || 2, (p, v, k) => this.spray.burst(p, v, .5 + k, 6 + 40 * k | 0, .09 + .1 * k, .6 + .5 * k, .45), (x, z, r, a, t) => { const g = this.ocean.toGrid(this.waves, x, z, t); this.ocean.stamp(g[0], g[1], r, a); }, (...a) => this.otherWake(...a), (...a) => this.someone(...a), (x, z) => this.seaAt(x, z)); this.dips(o.real.flat()); this.warm(); }).catch(e => console.warn('No kiters up close: ' + e.message)); }
  // another kiter's board: the same water as yours, with fewer drops. b: board, T: where it goes, hard: how much the edge bites
  otherWake(k, b, T, sp, y, hard, t, dt) {
    const side = new V3(b.x > k.x ? 1 : -1, 0, 0), r = () => Math.random() * 2 - 1, tail = b.clone().addScaledVector(T, -.5).addScaledVector(side, .12), f = sm(3, 9, sp); tail.y = y + .02; side.addScaledVector(T, -side.dot(T)).normalize();
    k.wk = (k.wk || 0) + dt * f * (60 + 170 * hard) * this.spray.k; while (k.wk > 1) { k.wk--; const o = (.6 + 2.4 * hard) * (.4 + .8 * Math.random()), up = (.8 + 3.2 * hard) * (.3 + .8 * Math.random()), c = sp * (.2 + .25 * Math.random()), q = Math.random() * 1.0; if (Math.random() < .42) this.spray.puff.add(tail.x + T.x * q, tail.y, tail.z + T.z * q, side.x * o + T.x * c + r() * .3, up, side.z * o + T.z * c + r() * .3, .07 + .16 * hard * Math.random(), .35 + .4 * Math.random(), .75, 1.5, .5); else this.spray.drop.add(tail.x + T.x * q, tail.y, tail.z + T.z * q, side.x * o * 1.25 + T.x * c + r() * .6, up * 1.15, side.z * o * 1.25 + T.z * c + r() * .6, .002 + Math.random() ** 2 * .006, .4 + Math.random() * .6, 1, 0, .4); }
    k.wd = (k.wd || 0) + sp * dt; while (k.wd > .2) { k.wd -= .2; const q = Math.random; for (const [a, l, w, v] of [[.10, .15, .10, .8], [-.55, .14 + .1 * r(), .16, .75], [-.8, .30 + .5 * hard * q(), .08 + .14 * q(), .7]]) { const x = b.x + T.x * (a - k.wd) + side.x * l, z = b.z + T.z * (a - k.wd) + side.z * l, g = this.ocean.toGrid(this.waves, x, z, t); this.ocean.stamp(g[0], g[1], w, v); } }
  }
  // what you ride: a kite with its colours and words, a board and a harness. The ones the game starts with are already here
  wearGear(g, hide) {
    const l = look(g), text = hide ? '' : l.text, k = g.kite === 'round' && !g.look && !hide ? '' : JSON.stringify([g.kite, l, text]); if (k !== (this.worn?.k ?? '')) { const s = k && kiteShape(KITES[g.kite].shape); this.kite.wear(k ? { ...s, map: paintKite({ ...l, text }, s.struts) } : null); }
    if (g.board !== this.worn?.b) { const B = BOARDS[g.board]; const b = BRANDS[B.brand]; this.rider.ride({ geo: boardShape(B.shape, B.feet), map: paintBoard(b.c, B.name, g.board, b.name, KITES[MAKER[B.brand]].art, `${Math.round((B.shape.L || 1.38) * 100)} x ${Math.round((B.shape.W || .41) * 100)}`) }); } if (g.harness !== (this.worn?.h ?? 'soft')) this.rider.dye(g.harness === 'soft' ? null : HARNESSES[g.harness].c); this.worn = { k, b: g.board, h: g.harness };
  }
  addShop() { this.shop = new ShopModel(this.assets, o => this.ready(o)); this.scene.add(this.shop.group); }
  async addPeople(crowd) { setPhotos(this.assets.T); this.beach.addCrowd(crowd); this.dips(this.beach.free.flat()); this.addShop(); this.meet(); await this.warm(); }
  // for a computer that struggles: 0 everything, 1 less spray and slower shadows, 2 no other kiters and fewer people, 3 as little as possible
  ease(n) { this.easy = n; this.spray.k = this.q.sprayRate * [1, .6, .45, .3][n]; if (this.others) this.others.group.visible = n < 2; this.beach.most = [99, 99, 8, 5][n]; }
  // floating marks: the one you started from and, in the lesson, the one to reach
  setBuoys(list) {
    this.buoys?.forEach(b => { this.scene.remove(b.m); b.m.geometry.dispose(); b.m.material.dispose(); }); 
    this.buoys = list.map(o => { const m = many(buoyGeo(o.color), stuff({ roughness: .33 })); m.scale.setScalar(o.size || 1); this.scene.add(m); return { ...o, m }; });
  }
  setSize(w, h, dpr, more) { const k = more ? dpr : Math.min(dpr, this.scale); this.r.setPixelRatio(1); this.r.setSize(Math.round(w * k), Math.round(h * k), false); this.post.setSize(Math.round(w * k), Math.round(h * k)); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.kite.lines.u.uPx.value = 2 * Math.tan(this.cam.fov * Math.PI / 360) / (h * k); }
  event(e, S) {
    this.now = S.t;    const p = from(S.pos); p.y = S.sy; const v = from(S.vel); if (S.dry && e.type !== 'splash' && e.type !== 'kitedown' && !(e.type === 'hopland' && S.gy < -.03)) { if (e.type === 'land' || e.type === 'crash') this.rig.hit(e.type === 'crash' ? 1 : .3, new V3(0, -.8, 0)); return; }
    if (e.type === 'land') { if (e.air < .55) { this.spray.burst(p, new V3(v.x * .6, 1.2, v.z * .6), .7, 9, .11, .45, .4); this.stampAt(S, .7, .7); return; } const k = clamp(Math.max(e.impact / 9, .10 + .055 * e.air), .15, 1); this.spray.burst(p, new V3(v.x * .55, 2.6 + 3.2 * k, v.z * .55), 1.5 + 2.2 * k, 40 + 74 * k, .20 + .16 * k, 1.1, .75); this.rig.hit(.35 * k, new V3(0, -.9, 0)); if (e.air > 1.5 && this.rig.view === 'chase') this.post.splash(2 + 7 * k | 0); this.stampAt(S, 1.6 + 1.4 * k, 1); }
    if (e.type === 'crash') { this.spray.burst(p, new V3(v.x * .5, 5.5, v.z * .5), 3.2, 116, .34, 1.4, .80); this.rig.hit(1, new V3(0, -.6, 0)); this.post.splash(10); this.stampAt(S, 3.2, 1); }
    if (e.type === 'splash') { const k = clamp(e.drop / 4, .25, 1) * (e.dive > .15 ? .55 : e.tuck > .25 ? 1.3 : 1); this.spray.burst(p, new V3(v.x * .3, 3.2 + 3.4 * k, v.z * .3), 1.6 + 1.8 * k, 60 + 70 * k, .22 + .12 * k, 1.25, .80); this.stampAt(S, 1.5 + 1.4 * k, 1, e.dive > .15 ? .16 : .05); this.rig.hit(.2 * k, new V3(0, -.5, 0)); }
    if (e.type === 'takeoff' && e.pop > .8) this.spray.burst(p, new V3(v.x * .5, 2.4 + .5 * Math.min(e.pop, 4), v.z * .5), 1.3, 34 + 18 * Math.min(e.pop, 4), .16, .70, .75, 1.6, 0);
    if (e.type === 'loop') this.rig.hit(.5, from(S.kn));
    // up on the board: a surge off its underside, and all the water you were sitting in comes along
    if (e.type === 'waterstart') { this.spray.burst(p, new V3(v.x * .5, 2.6, v.z * .5), 1.5, 34, .20, .8, .7); this.stampAt(S, 1.1, .9); this.soak = 1; }
    if (e.type === 'sink' || e.type === 'wade') { this.contact.plop(p, v, e.type === 'sink' ? .55 : .3, .3); this.stampAt(S, .8, .7); this.spray.over(.9, (q, u) => { if (Math.random() < q * 9) this.contact.foam(p.x + (Math.random() - .5) * .9, p.z + (Math.random() - .5) * .9, .2, .6 * (1 - u)); }); }
    if (e.type === 'hopland' && !S.dry || e.type === 'hopland' && S.gy < -.03) { this.contact.plop(p, v, .22 + .25 * clamp(-S.gy, 0, 1), .16); }
    if (e.type === 'kitedown' && !S.gear) this.spray.over(.45, (q, u) => { for (const p of this.edgeOfKite()) { const y = this.seaAt(p.x, p.z); if (p.y < y + 1 && depthAt(p.x, p.z) > .05 && Math.random() < q * 5) this.contact.plop(new V3(p.x, y, p.z), { x: S.vel.x + 2, z: S.vel.z }, (.45 + .6 * Math.random()) * (1 - .6 * u), .28, 'kite'); } });
  }
  // a patch of foam. A big one is a heap of ragged smaller ones, never a round disc, and it spreads out from where the thing went in: the splash has to come down first
  stampAt(S, r, a, wait = 0) {
    const x0 = S.pos.x, z0 = S.pos.z, q = Math.random, put = (x, z, r, a) => { const g = this.ocean.toGrid(this.waves, x, z, this.now); this.ocean.stamp(g[0], g[1], r, a); }; if (r < 1) return put(x0, z0, r, a); const T = .28 + .11 * r, L = Array.from({ length: 34 }, (_, i) => { const d = Math.pow((i + .5) / 34, .7) * r * 1.25; return { c: i * 2.4 + q(), d, t: (wait + T * Math.min(1, d / (r * 1.1))) / (wait + T), w: r * (.07 + .20 * q() * q()), a: a * (.45 + .55 * q()) }; }); let i = 0;
    const go = u => { for (; i < L.length && L[i].t <= u + 1e-6; i++) { const e = L[i]; put(x0 + Math.cos(e.c) * e.d, z0 + Math.sin(e.c) * e.d, e.w, e.a); } if (u * (wait + T) > wait) { const k = (u * (wait + T) - wait) / T; put(x0, z0, r * (.10 + .45 * k), a * .85); } }; this.spray.over(wait + T, (s, u) => go(u));
  }
  seaAt(x, z) { return this.waves.at(x, z, this.now, this.sa ||= {}).y; }
  // the tip of the longest finger and the sole under the ball of the foot, for you and for everybody else who has the same skeleton
  tip(m, s) { const a = m.w['hand_' + s].p, b = m.w['middle_03_' + s].p; return b.clone().addScaledVector(b.clone().sub(a).normalize(), .024).add(m.pel); }
  sole(m, s) { const p = m.w['ball_' + s].p.clone().add(m.pel); p.y -= .03; return p; }
  // the parts of the rider that touch the sea
  touches(S, dt) {
    const C = this.contact, m = this.rider, at = (n, y = 0) => { const p = m.w[n].p.clone().add(m.pel); p.y -= y; return p; }; C.begin(S.t); const mode = S.mode, s = m.fl ? 'r' : 'l', H = C.hand, ride = mode === 'ride', low = (ride || mode === 'air') && !S.dry && S.clear < 1;
    if (ride || mode === 'air') { const on = ride && m.lay > .3, p = this.tip(m, s); H.c = C.touch('hand', p, .05, dt, { curtain: 1, thr: on ? 1 : 0, v: on ? S.vel : null }); H.u = S.speed; H.p.copy(p); } else H.c = 0;
    { const a = this.arm, q = C.at.get('hand'), on = q?.in && H.c > .05; for (const [k, n] of [['x', 'l'], ['y', 'r']]) { const to = n === s && on || mode === 'swim' ? 1 : 0; a[k] += (to - a[k]) * (1 - Math.exp(-dt * (to ? 5 : .06))); } this.ocean.cut(H, S.vel, dt, (x, z) => this.ocean.toGrid(this.waves, x, z, S.t)); }
    // deep in the edge, or squashed low by a landing: hips, knees and the elbow plough through
    if (low && m.pel.y - S.sy < .60) { const v = S.vel; const near = (key, p, size, o) => { if (p.y < S.sy + .40) C.touch(key, p, size, dt, o); }; near('hip', at('pelvis', .11), .10, { thr: .75, top: 1.8, v }); for (const n of ['l', 'r']) { near('knee' + n, at('calf_' + n, .055), .06, { thr: .6, top: 1.6, v }); near('elbow' + n, at('lowerarm_' + n, .045), .05, { thr: .7, top: 1.9, v }); } }
    // wading: each foot by itself. It plops in, pushes water ahead while it swings, and leaves a ring where it stands
    const wade = mode === 'walk' && S.gy < -.02 && !S.deck; if (wade || mode === 'swim' || mode === 'crash' && !S.dry) { const run = sm(1.2, 3.6, S.speed), o = { lift: .5, thr: wade ? 1 + .6 * run : .75, punch: 1.2, top: 1.7 + .9 * run, drip: wade ? .5 : 0, curtain: wade ? 1 : 0 }; for (const n of ['l', 'r']) { C.touch('foot' + n, this.sole(m, n), wade ? .06 : .05, dt, o); if (!wade || S.gy < -.45) C.touch('shin' + n, at('calf_' + n, .06), .07, dt, { ...o, thr: wade ? .8 + .5 * run : .6, curtain: 0 }); } if (wade) for (const n of ['l', 'r']) { const q = Math.random, a = at('foot_' + n), b = at('calf_' + n), y = this.seaAt(a.x, a.z), f = clamp((y - a.y) / Math.max(.05, b.y - a.y), 0, 1); if (f > 0 && q() < dt * 26) { const c = q() * 6.283, o = a.lerp(b, f); C.foam(o.x + Math.cos(c) * .08, o.z + Math.sin(c) * .08, .07 + .06 * q(), .55 + .4 * q()); } }   // foam gathers where each leg breaks the surface
      if (S.gy < -.7) C.touch('waist', at('pelvis', .1), .15, dt, { lift: .8, thr: .5 }); }
    // swimming: the arms reach over and pull through, the body pushes a small wave
    if (mode === 'swim' || mode === 'crash' && !S.dry) { for (const n of ['l', 'r']) C.touch('arm' + n, this.tip(m, n), .055, dt, { lift: .8, thr: 1.3, punch: 1.35 }); if (S.board) C.touch('chest', at('spine_03', .14), .15, dt, { curtain: 1, lift: .7, thr: 1, top: 2, v: S.vel }); this.lapD = (this.lapD || 0) + dt * (2 + S.speed); while (this.lapD > .35) { this.lapD -= .35; const p = at(Math.random() < .5 ? 'spine_02' : 'thigh_l'); C.foam(p.x + (Math.random() - .5) * .4, p.z + (Math.random() - .5) * .4, .16 + .2 * Math.random(), .25 + .3 * Math.random()); } }
    // hardly moving: the water still closes round you. Four times a second a little foam and a ripple at the waterline
    if (wade || mode === 'swim') { const p = m.pel; this.still(p.x, p.z, wade ? .16 : .24, dt); }
    // going under after a fall: the board made the first splash, the body makes its own
    { const p = m.pel, y = this.seaAt(p.x, p.z), under = p.y < y - .04 && !S.dry && !wade; this.dryT = (this.dryT || 0) + (under ? 0 : dt); if (under && this.dryT > .3 && (mode === 'crash' || mode === 'swim')) { const q = new V3(p.x, y, p.z), v = S.vel, k = clamp(.5 + .06 * S.speed, .5, 1); this.spray.burst(q, new V3(v.x * .4, 2.4 + 1.8 * k, v.z * .4), 1.3 + .8 * k, 44 + 26 * k, .19, 1.0, .85); this.stampAt({ pos: q, t: S.t }, 1.1 + .4 * k, .95); } if (under) this.dryT = 0; }
    // the head comes up again after a dive: a gasp of water and it runs off your hair
    { const p = at('head', -.10), y = this.seaAt(p.x, p.z), deep = p.y < y && !S.dry; if (deep) this.headT = (this.headT || 0) + dt; else { if ((this.headT || 0) > .3) { C.plop(new V3(p.x, y, p.z), S.vel, .16, .12, 'head'); this.soak = 1; } this.headT = 0; } }
    this.pour(S, dt); this.lostBoard(S, dt); this.kiteWater(S, dt);
  }
  still(x, z, r, dt) { const q = Math.random; if (q() > dt * 4) return; const a = q() * 6.283, c = Math.cos(a) * r, s = Math.sin(a) * r; this.contact.foam(x + c, z + s, .22 + .12 * q(), .30 + .25 * q()); this.contact.foam(x, z, .55, -.45); }
  // just out of the water: it runs off you, first in strings and then in drops, wherever you are by then
  pour(S, dt) {
    const m = this.rider, inn = S.mode === 'swim' || S.mode === 'crash' && !S.dry, w = this.soak = inn ? Math.min(1, (this.soak || 0) + dt * 2.5) : (this.soak || 0) * Math.exp(-dt * (S.mode === 'climb' ? .16 : .62)); if (inn || w < .03) return; const B = ['hand_l', 'hand_r', 'lowerarm_l', 'lowerarm_r', 'thigh_l', 'calf_l', 'calf_r', 'pelvis', 'pelvis', 'head', 'spine_02', 'foot_l', 'foot_r'];
    for (let n = dt * w * w * (S.mode === 'climb' ? 420 : 170) * this.spray.k + Math.random(); n > 1; n--) { const p = m.w[B[Math.random() * B.length | 0]].p, r = () => Math.random() - .5; this.spray.drop.add(p.x + m.pel.x + r() * .20, p.y + m.pel.y - .05 + r() * .08, p.z + m.pel.z + r() * .20, S.vel.x * .85 + r() * .4, S.vel.y * .5 + r() * .3, S.vel.z * .85 + r() * .4, .002 + Math.random() * .0028, .7, .95, 0, .3, S.dry ? S.gy + .2 : 99); }
  }
  // your board, floating somewhere: foam gathers round it, chop slaps against it
  lostBoard(S, dt) {
    const b = S.board; if (!b) return; const C = this.contact, m = this.rider.board.matrixWorld, r = Math.random; this.bD = (this.bD || 0) + dt * 24; while (this.bD > 1) { this.bD--; const p = new V3((r() - .5) * 1.5, 0, (r() < .5 ? -1 : 1) * .22).applyMatrix4(m); C.foam(p.x, p.z, .08 + .13 * r(), .40 + .45 * r()); C.foam(p.x, p.z, .35, -.4); }
    const s = this.waves.at(b.x, b.z, S.t, this.sb ||= {}); this.slap = (this.slap || 0) - dt; if (s.vy > .35 && this.slap < 0) { this.slap = .5 + r() * .9; const p = new V3((r() < .5 ? -1 : 1) * (.3 + .4 * r()), 0, .2).applyMatrix4(m); p.y = s.y + .01; C.plop(p, { x: s.vx, z: s.vz }, .06 + .10 * Math.min(1.2, s.vy), .08, 'board'); }
  }
  // the front edge of the kite, nine points from tip to tip, taken from whatever shape it has now
  edgeOfKite() { const g = this.kite.canopy.geometry; if (this.kg !== g) { this.kg = g; const p = g.attributes.position, L = Array(9).fill(null); g.computeBoundingBox(); const X = g.boundingBox.max.x; for (let i = 0; i < p.count; i++) { const k = Math.min(8, Math.floor((p.getX(i) / X * .5 + .5) * 9)); if (!L[k] || p.getZ(i) < L[k].z) L[k] = new V3().fromBufferAttribute(p, i); } this.ke = L.filter(Boolean); } const m = this.kite.group.matrixWorld; return this.ke.map(p => p.clone().applyMatrix4(m)); }
  // a kite in the sea: foam along what lies in it, and water streaming out of it when it lifts off again
  kiteWater(S, dt) {
    // flown too low: whatever part of its front edge meets a wave rips it open, long before the kite is down
    if (!S.down && !S.gear && S.kp && S.kp.y - this.seaAt(S.kp.x, S.kp.z) < 5) { const L = this.edgeOfKite(); let low = null; for (const [i, p] of L.entries()) { if (depthAt(p.x, p.z) < .05) continue; const y = this.seaAt(p.x, p.z); if (p.y > y + 1.5) continue; if (!low || p.y - y < low) { low = p.y - y; this.kLow = i; } if (p.y < y) this.kiteWet = Math.min(1, (this.kiteWet || 0) + dt * 5); p.y = Math.max(p.y, y - .22); this.contact.touch('kite' + i, p, .13, dt, { lift: 1.2, thr: 1.2, top: 4.6, punch: 1.2, curtain: i === this.kLow || i === 0 || i === 8 ? 1 : 0, drip: 0 }); } }
    const k = this.kiteWet = S.down && !S.gear ? 1 : (this.kiteWet || 0) * Math.exp(-dt * 1.1), C = this.contact; if (k < .04 || S.gear) return; const L = this.edgeOfKite(), r = Math.random;
    if (S.down) { for (let i = 0; i < L.length; i += 2) if (depthAt(L[i].x, L[i].z) > .05) { L[i].y = Math.max(L[i].y, this.seaAt(L[i].x, L[i].z) - .2); C.touch('kite' + i, L[i], .12, dt, { lift: 1.2, thr: 1.2, top: 2.4, curtain: i === 0 || i === 8 ? 1 : 0, drip: 0 }); } this.kD = (this.kD || 0) + dt * 26; while (this.kD > 1) { this.kD--; const p = L[r() * L.length | 0], y = this.seaAt(p.x, p.z); if (p.y > y + 1.3 || depthAt(p.x, p.z) < .05) continue; C.foam(p.x + (r() - .5) * .9, p.z + (r() - .5) * .9, .16 + .22 * r(), .35 + .4 * r()); if (r() < .08) C.plop(new V3(p.x, y, p.z), { x: 1, z: 0 }, .05 + .1 * r(), .12); } return; }
    for (let n = dt * 620 * k * this.spray.k + r(); n > 1; n--) { const i = r() * (L.length - 1), a = L[i | 0], b = L[(i | 0) + 1] || a, f = i % 1; this.spray.drop.add(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, a.z + (b.z - a.z) * f, (r() - .5) * .8 + 2, -.5 - r(), (r() - .5) * .8, .005 + .008 * r() * r(), 1.6, 1, 0, .35, 99); if (r() < .10 * k) this.spray.puff.add(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f - .05, a.z + (b.z - a.z) * f, 1.5 + r(), -1.2 - r(), r() - .5, .05 + .07 * r(), .5 + .5 * r(), .95, 1.6, .6, 99, 0, 9); }
  }
  // somebody else in the water near you. near: what is worth the drops
  someone(key, b, o, dt) {
    const C = this.contact; if (o.drag > .3) C.touch(key + 'h', this.tip(b, b.fl ? 'r' : 'l'), .05, dt, { curtain: o.d < 40 ? 1 : 0, v: o.v, thr: o.d < 60 ? 1 : .6 }); this.sea1(b, o.swim && o.d < 60); if (!o.swim) return; for (const n of ['l', 'r']) { C.touch(key + 'a' + n, this.tip(b, n), .06, dt, { lift: .8, thr: 1.3, punch: 1.35, drip: o.d < 30 ? 1 : 0 }); C.touch(key + 'f' + n, this.sole(b, n), .06, dt, { lift: .6, thr: .9, drip: 0 }); }
  }
  // waves slapping against what stands in the sea near the camera: the higher the water climbs the post, the more comes off it
  slaps(t, dt, cam) {
    const c = pierAt(cam.z), B = SPOT.bridge; if (this.stC !== c) { this.stC = c; const L = this.stands = [], sx = shoreLine(c), add = (x, z, r) => L.push({ x, z, r, w: Math.random() }); for (let d = PIER.sea + .5; d < -3; d += 4.1) for (const s of [-1, 1]) add(sx + d, c + s * (PIER.half + .06), .13); for (const x of [TOWER.from + .25, TOWER.to - .25]) for (const z of [PIER.half + .17, TOWER.side - .15]) add(sx + x, c + z, .13); for (let i = 0; i < BUOYS.n; i++) add(shoreLine(c + BUOYS.o) - BUOYS.from - i * BUOYS.step, c + BUOYS.o, .5); for (let k = -2; k < 3; k++) add(shoreLine(c + BOAT.o) - BOAT.d - 3.6 + k * 1.3, c + BOAT.o + (k & 1 ? 1 : -1) * 1.25, .3); if (B) for (let k = 0; k < B.n; k++) for (const q of [-4, 0, 4]) add(shoreLine(c + B.o) - B.from - k * B.step - B.leg[0] - .9, c + B.o + q, 1); }
    for (const q of this.stands) { if ((q.w -= dt) > 0) continue; const d = Math.hypot(q.x - cam.x, q.z - cam.z); if (d > 26 + q.r * 45) { q.w = .5; continue; } const s = this.waves.at(q.x - q.r, q.z, t, this.sq ||= {}); if (s.vy < .28) { q.w = .06; continue; } const k = clamp((s.vy - .1) * (.10 + .45 * q.r), .03, .9); q.w = .7 + Math.random() * 1.1; this.contact.plop(new V3(q.x - q.r - .04, s.y + .06, q.z + (Math.random() - .5) * q.r), { x: -1.2, z: (Math.random() - .5) * 1.5 }, k, .08 + .22 * q.r, 'post'); }
    if (SPOT.barge) this.bow(bargeAt(cam.z, t), dt, cam);
  }
  // the barge pushes a roll of white water in front of its blunt bow
  bow(b, dt, cam) {
    const z = b.z + b.long, d = Math.hypot(b.x - cam.x, z - cam.z); if (d > 170) return; const r = Math.random, L = this.spray; for (let n = dt * 120 * L.k * Math.min(1, 90 / d) + r(); n > 1; n--) { const u = r() * 2 - 1, x = b.x + u * (b.wide + .2), y = this.seaAt(x, z + .3), up = 1 + 1.8 * r(), s = Math.sign(u) * u * u * 2.6; L.puff.add(x, y + .05, z + .15 + r() * .3, s, up, b.v * (.9 + .35 * r()), .18 + .34 * r(), .5 + .5 * r(), .95, 1.4, .9, y); if (r() < .12) L.mist(x, y + .3, z + .3, s, up * .6, b.v, .5 + .5 * r(), 1.2 + r(), .10); if (d < 60) for (let i = 0; i < 4; i++) L.drop.add(x, y + .1, z + .2, s * 1.4 + r() - .5, up * (.8 + r()), b.v * (.9 + .5 * r()), .003 + .006 * r(), .8, 1, 0, .3, y); }
  }
  crowdWater(dt, cam) { const f = this.beach.folk; if (!f || !this.beach.group.visible) return; for (const q of f) { const x = this.beach.live.get(q.key); if (!x) continue; const d = Math.hypot(q.x - cam.x, q.z - cam.z), wet = d < 60 && depthAt(q.x, q.z) > .12; this.sea1(x, wet); if (wet) this.still(q.x, q.z, q.kind === 'swim' ? .3 : .15, dt); if (q.kind === 'swim' && d < 70) this.someone('b' + q.key, x, { swim: true, drag: 0, d }, dt); } }
  // what the board leaves on the sea, laid down every 12 cm. Churned white right behind it, then strands that wander, swell and break off. Further
  // back, along the way it really went, the edges creep outwards, so the trail widens and bends with every turn. The foam map lets it fade into holes
  trail(S, T, side, s, way) {
    const Q = this.track ||= [], q = Math.random, put = (x, z, r, a) => { const g = this.ocean.toGrid(this.waves, x, z, S.t); this.ocean.stamp(g[0], g[1], r, a); }; this.wakeD = (this.wakeD || 0) + way; if (Q.length && Math.hypot(Q[0].x - S.pos.x, Q[0].z - S.pos.z) > way + 1.5) Q.length = 0;
    while (this.wakeD > .12) {
      this.wakeD -= .12; const D = this.wakeAt = ((this.wakeAt || 0) + .12) % 1e4, X = S.pos.x - T.x * this.wakeD, Z = S.pos.z - T.z * this.wakeD, on = (a, l, r, w) => put(X + T.x * a + side.x * l, Z + T.z * a + side.z * l, r, w); Q.unshift({ x: X, z: Z, sx: side.x, sz: side.z }); if (Q.length > 64) Q.pop();
      on(.18, .15, .08, .75); on(-.45, .17 + .10 * Math.sin(D * 2.1), .12, .95); for (let k = 0; k < 4; k++) on(-.55 - .5 * q(), -.32 + .92 * q() * (1 + .3 * s), .06 + .09 * q(), .45 + .5 * q());
      for (let k = 0; k < 6; k++) { const go = Math.sin(D * (.62 + .13 * k) + k * 4.1) + .5 * Math.sin(D * 2.3 + k * 1.7) + .70 + .5 * s; if (go > 0) on(-.85 - .1 * k, (-.27 + .165 * k) * (1 + .35 * s) + .13 * Math.sin(D * (.8 + .11 * k) + k * 2.1) + .07 * Math.sin(D * 2.9 + k) + .12 * (q() - .5), .075 + .065 * q() * q() + .02 * s, .60 + .38 * Math.min(1, go)); }
      for (const e of [-1, 1]) { const b = 12 + q() * 48 | 0, P = Q[b]; if (!P || Math.sin(D * .9 + e * 2 + b * .11) < -.35) continue; const m = b * .12, l = e * (.30 + (.10 + .05 * s) * m * (.6 + .6 * q())); put(P.x + P.sx * l, P.z + P.sz * l, .06 + .06 * q(), .66 - .062 * m); }
    }
  }
  // water thrown by the board: a sheet off the edge, plus foam in the wake
  boardWater(S, dt) {
this.now = S.t; this.touches(S, dt);
    if (S.mode === 'leap') return; if (S.mode === 'walk' || S.dry || S.mode === 'swim' || S.mode === 'crash' || S.mode === 'climb') return;
    const b = this.rider.board, touching = S.mode === 'ride' || S.clear < .12;
    if (S.mode === 'air' && S.modeT < 1.1 && S.speed > 4) { for (let n = Math.random() + dt * 150 * (1.1 - S.modeT) * this.spray.k; n > 1; n--) { const r = () => Math.random() - .5; this.spray.drop.add(b.position.x + r() * .9, b.position.y - .04, b.position.z + r() * .9, S.vel.x * .72 + r(), S.vel.y * .5 + r(), S.vel.z * .72 + r(), .002 + Math.random() ** 2 * .005, .5 + Math.random() * .5, .9, 0, .5); } }   // water still running off the board
    if (!touching || S.speed < 2.5) return;
    const T = new V3(Math.cos(S.heading), 0, Math.sin(S.heading)), up = from(S.up), heel = new V3(-Math.sign(up.x || 1) * -1, 0, 0), sp = S.speed, load = clamp(Math.abs(S.latForce) / 1500, 0, 1.4) * (.3 + .9 * S.edge);
    // which side digs in: the board's lower edge, on the side the body leans to
    const lean = new V3(-T.z, 0, T.x); if (lean.dot(up) < 0) lean.negate(); const side = lean.clone().negate(); const s = .10 + load * .9 + Math.abs(S.carve) * .35 + S.absorb * .5;
    const at = b.position, tail = at.clone().addScaledVector(T, -.56).addScaledVector(side, .12); tail.y = S.sy + .01; const mid = at.clone().addScaledVector(T, .05).addScaledVector(side, .17); mid.y = S.sy + .02; const k = sm(3, 9, sp), r = () => Math.random() * 2 - 1; this.push = s * k;
    this.wake += dt * k * (90 + 520 * s) * this.spray.k; while (this.wake > 1) { this.wake--; const f = Math.random(), p = tail.clone().lerp(mid, f * f * .8).addScaledVector(T, -sp * dt * Math.random()), up = (.7 + 3.6 * s) * (.35 + .75 * Math.random()), o = (.5 + 2.6 * s) * (.45 + .8 * Math.random()), c = sp * (.22 + .22 * Math.random());
      if (Math.random() < .22) this.spray.puff.add(p.x, p.y, p.z, side.x * o + T.x * c + r() * .3, up, side.z * o + T.z * c + r() * .3, .07 + .15 * s * Math.random() + .03, .30 + .40 * Math.random() * (.5 + s), .55 + .45 * Math.min(1, s), 1.5, .5); else this.spray.drop.add(p.x, p.y, p.z, side.x * o * 1.25 + T.x * c + r() * .6, up * 1.15, side.z * o * 1.25 + T.z * c + r() * .6, .002 + Math.random() ** 2 * .006, .4 + Math.random() * .6, 1, 0, .4); }
    this.spray.sheet.feed(mid, tail, side, T, sp, s * k, S.vel, dt);
    { const g = this.ocean.toGrid(this.waves, tail.x, tail.z, S.t); this.ocean.u.uWk.value.set(g[0], g[1], T.x, T.z); this.ocean.u.uWs.value.y = side.dot(new V3(-T.z, 0, T.x)) > 0 ? 1 : -1; }
    this.trail(S, T, side, s, sp * dt);
  }
  frame(S, dt, o = {}) {
    this.now = S.t; this.trickle(dt);    this.beach.waves = this.waves;
    const r = this.r; r.info.reset(); const waves = this.waves, tmp = this.tmp || (this.tmp = {}), waveAt = (x, z) => waves.at(x, z, S.t, tmp).y;
    if (o.wind) this.rider.wind = o.wind / .514; this.rider.update(S, dt); this.rider.group.updateMatrixWorld(true); if (!this.rider.group.placed) bonesOut(this.rider.group); this.kite.update(S, this.rider, dt); this.rig.update(S, this.rider, dt, waveAt, o.view, o.shot); this.rider.detail(this.qName === 'low', this.cam.position.distanceTo(this.rider.headP)); if (this.rig.cut) { this.rig.cut = false; this.post.first = true; } { const k = this.indoor = (this.indoor || 0) + ((inShop(this.cam.position.x, this.cam.position.z) ? 1 : 0) - (this.indoor || 0)) * (1 - Math.exp(-dt * 3)), d = this.day0 ||= dayAt(this.dayId); this.scene.environmentIntensity = d.env * (1 - .42 * k); this.post.exposure = d.exposure * (1 + .30 * k); this.post.tint.set(1 - .11 * k, 1, 1 + .24 * k);   // indoors the eye gets used to the yellow lamps
       this.fill.intensity = .34 * d.day + 1.5 * k + (.45 + 1.5 * (this.rig.sc?.glare || 0)) * (this.rig.twoU || 0) * d.day; { const l = this.land = (this.land || 0) + (((S.mode === 'walk' || S.mode === 'leap') && S.gy > 0 && !S.deck ? 1 : 0) - (this.land || 0)) * (1 - Math.exp(-dt * 2)), c = (a, b, i) => a + (b - a) * l * (1 - k) + i * k;      // what bounces up: blue-green from the sea, warm from the sand
        this.fill.color.setRGB(c(.27, .56, .73), c(.58, .54, .26), c(.66, .50, 0)); this.fill.groundColor.setRGB(c(.03, .50, .55), c(.21, .35, .16), c(.24, .21, 0)); }
      // indoors the one light that casts shadows becomes the lamps: the sun fades out as you come in, the lamps fade up
      const key = this.key = k > .5; this.sun.intensity = key ? 3.4 * (2 * k - 1) : d.sun * (1 - 2 * k); if (key) this.sun.color.setRGB(1, .80, .58); else this.sun.color.setRGB(...d.colour); if (this.shop) { this.shop.u.uKey.value = key ? 1 : 0; if (this.shop.hut && key) this.shop.hut.castShadow = false; } } if (this.shop) { const q = this.shop, w = this.beach.folk?.find(f => f.keeper && Math.abs(f.z - S.pos.z) < 60), y = S.gy ?? 0; q.u.uShadow.value = this.sun.shadow.map?.depthTexture || null; q.u.uShadowM.value.copy(this.ocean.u.uShadowM.value); q.u.uGust.value = .35 + .75 * (o.wind || 15) / 15; q.u.uSunK.value = dayAt(this.dayId).rain ? 0 : 1; q.update(S.pos, S.t, dt, this.cam.position, o.sel, o.hover, [S.mode === 'walk' ? { x: S.pos.x, y, z: S.pos.z } : null, w && { x: w.x, y: w.y, z: w.z }]); }
    if (o.shift) { const c = this.cam; c.projectionMatrix.elements[8] -= o.shift; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); }
    { const e = this.cam.matrixWorld.elements; this.az = Math.atan2(-e[10], -e[8]); }
    const cam = this.cam, pel = this.rider.pel; this.kite.lines.u.uPx.value = 2 * Math.tan(cam.fov * Math.PI / 360) / this.post.h;
    this.sun.target.position.copy(pel); this.sun.position.copy(pel).addScaledVector(this.key ? LAMPS : SUN, 40); this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
    if (this.rain?.visible) { this.rainU.uT.value = S.t % 1000; if (dt > 0 && this.lastCam) this.rainU.uRel.value.lerp(cam.position.clone().sub(this.lastCam).multiplyScalar(1 / dt).clampLength(0, 25), .2); (this.lastCam ||= new V3()).copy(cam.position); if (dt > 0 && Math.random() < dt * 1.6) this.post.splash(1); }
    if (dt > 0) { this.crowdWater(dt, this.cam.position); this.slaps(S.t, dt, this.cam.position); this.push = 0; this.boardWater(S, dt); const w = this.ocean.u.uWs.value; w.x += (Math.min(1.25, this.push ? .45 + .9 * this.push : 0) - w.x) * (1 - Math.exp(-dt * (this.push ? 12 : 4))); } this.spray.update(dt, o.wind ?? 14, S.sy, cam.position, pel); this.others?.update(dt, S.t, waves, S.pos, S.mode === 'walk'); for (const b of this.buoys || []) { const s = waves.at(b.x, b.z, S.t, {}), n = new V3(s.n.x * 1.6 + .10, s.n.y, s.n.z * 1.6).normalize(); b.m.position.set(b.x, s.y, b.z); b.m.quaternion.setFromUnitVectors(new V3(0, 1, 0), n); }
    this.ocean.update(S.t, dt, pel, cam.position); this.ocean.sink(pel, waves.at(pel.x, pel.z, S.t, this.sk ||= {}), S.t, this.dipped(S, dt), undefined, this.rider.mat.hair, this.rider.headP, this.ocean.toGrid(waves, pel.x, pel.z, S.t)); this.ocean.aim(cam, S.sy); this.shore.update(S.t, cam.position, cam); this.beach.eye = this.rider.motion ? this.rider.motion.eyes(this.beach.eye) : this.rider.headP; this.beach.me = this.rider; this.beach.update(S, dt, cam.position, cam); this.marks.update(S, waves, S.t); this.place.update(S, S.t); this.life.update(S, waves, this.cam, Math.min(dt, .05));
    const sh = this.r.shadowMap, lazy = Math.max(this.easy || 0, this.q.lazy || (dt < .025 ? 1 : 0)); sh.autoUpdate = !lazy; if (lazy && (this.fr = (this.fr || 0) + 1) % (lazy + 1) === 0) sh.needsUpdate = true; this.sun.shadow.updateMatrices(this.sun); const sc = this.sun.shadow.camera; this.ocean.u.uShadowM.value.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse); this.ocean.u.uShadow.value = this.sun.shadow.map?.depthTexture || null;
    this.post.rad = (S.mode === 'ride' ? .0016 : S.mode === 'air' ? .0024 : .0006) * sm(6, 15, Math.hypot(S.speed, S.vel.y)) * this.post.blur; this.post.render(this.scene, cam, Math.max(dt, .001), pel, from(S.kp), S.t, this.spray, this.rider.board.position);
  }
}
