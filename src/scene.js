// Builds the world and draws one frame of it from a state snapshot.
import * as THREE from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { SUN, SUN_COLOR, SKY, skyGLSL, setPhotos } from './render/common.js';
import { dayAt } from './days.js';
import { inShop } from './sim/spot.js';
import { loadMotion } from './render/motion.js';
import { Marks, buoyGeo } from './render/marks.js';
import { Place } from './render/place.js';
import { GhostKiter } from './render/ghost.js';
import { SeaLife } from './render/sealife.js';
import { Ocean } from './render/ocean.js';
import { Sky } from './render/sky.js';
import { Shore, Others } from './render/shore.js';
import { Beach } from './render/life.js';
import { RiderModel } from './render/riderModel.js';
import { KiteModel } from './render/kiteModel.js';
import { Spray } from './render/spray.js';
import { Post } from './render/post.js';
import { CameraRig } from './camera.js';
import { ShopModel, MAKER } from './render/shop.js';
import { KITES, BOARDS, HARNESSES, BRANDS, look } from './gear.js';
import { kiteShape, paintKite, boardShape, paintBoard } from './render/gearShape.js';
const V3 = THREE.Vector3, from = o => new V3(o.x, o.y, o.z), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const LAMPS = new V3(-.52, .78, .34).normalize();
export const QUALITY = {
  low: { people: 8, fft: 128, foam: 512, rings: 150, sectors: 180, puffs: 260, drops: 1200, sprayRate: .55, msaa: 2, shoreZ: 160, others: 3, scale: .8, shadow: 1024 },
  medium: { people: 14, fft: 256, foam: 1024, rings: 220, sectors: 300, puffs: 520, drops: 3200, sprayRate: 1, msaa: 4, shoreZ: 320, others: 5, scale: 1, shadow: 1536 },
  high: { people: 20, fft: 256, foam: 1024, rings: 300, sectors: 420, puffs: 900, drops: 6000, sprayRate: 1.5, msaa: 4, shoreZ: 512, others: 8, scale: 1.5, shadow: 2048 },
};
const picture = (tl, url) => tl.loadAsync(url + '.webp').catch(() => tl.loadAsync(url + '.jpg'));   // the .jpg originals are the fallback
// models are stored with 16-bit positions and texture coordinates (tools/pack-models.mjs): back to real sizes
function unpack(g) {
  const J = g.parser.json, done = new Set(); g.scene.traverse(o => { if (!o.isMesh) return; const ref = g.parser.associations.get(o), pr = J.meshes[ref.meshes].primitives[ref.primitives || 0].attributes; if (done.has(o.geometry)) return; done.add(o.geometry);
    for (const [n, k] of [['position', 'POSITION'], ['uv', 'TEXCOORD_0'], ['uv1', 'TEXCOORD_1']]) { const a = o.geometry.attributes[n], s = pr[k] != null && J.accessors[pr[k]].extras?.scale; if (!a || !s) continue; const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c) * s; o.geometry.setAttribute(n, new THREE.BufferAttribute(f, a.itemSize)); }
    o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); }); return g;
}
// the three outfits: which skin and which colours
export const STYLES = { sunset: ['body', 'gear'], acid: ['body', 'acid'], classic: ['wet', 'classic'] };
export async function loadAssets(onProgress = () => {}, style = 'sunset') {
  const base = new URL('../assets/', import.meta.url).href, jobs = [], T = {}; let done = 0; const tick = p => { jobs.push(p.then(x => { onProgress(++done / jobs.length); return x; })); };
  const tl = new THREE.TextureLoader(), tex = (n, srgb, flip) => tick(picture(tl, base + n).then(t => { t.flipY = flip; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; T[n] = t; }));
  const [skin, cloth] = STYLES[style] || STYLES.sunset, dress = (s, c) => [[s + '_color', true], [s + '_orm', false], [s + '_normal', false], [c + '_color', true], ...(s === 'wet' ? [['body_wrinkle', false]] : [])]; for (const [n, c] of dress(skin, cloth)) tex(n, c, false);
  tex('gear_orm', false, false); tex('gear_normal', false, false); tex('hair', false, false); tex('kite_color', true, false); tex('board_color', true, false); tex('sky', false, true); tex('hills', false, false); tex('hills_normal', false, false); tex('hills_low', true, false);
  let rider, gear, anchors; const gl = new GLTFLoader(); const model = n => import(`../assets/${n}.glb.js`).then(m => { const t = atob(m.default.replace(/\s+/g, '')), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return gl.parseAsync(b.buffer, ''); }).then(unpack);
  tick(model('rider').then(g => rider = g)); tick(model('gear').then(g => gear = g)); tick(fetch(base + 'kite_anchors.json').then(r => r.json()).then(a => anchors = a));
  await Promise.all(jobs); const G = {}; gear.scene.traverse(o => { if (o.isMesh) G[o.name === 'deck' ? 'board' : o.name] = o.geometry; }); T.sky.wrapS = THREE.RepeatWrapping; T.sky.wrapT = THREE.ClampToEdgeWrapping; T.sky.needsUpdate = true;
  // what only the beach needs comes later: the people and all recorded movement. rest() starts it and resolves when it is there
  const A = { T, rider, gear: G, anchors, crowd: null }; let more; A.rest = () => more ||= Promise.all([Promise.all([loadMotion(), ...['hills_color', 'sand', 'grass', 'wood', 'thatch'].map(n => picture(tl, base + n).then(t => { t.flipY = false; t.colorSpace = n === 'hills_color' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 2; T[n] = t; }))]), ...['ana', 'mara', 'leo', 'tom'].map(n => Promise.all([model(n), picture(tl, base + 'skin_' + n)]).then(([g, t]) => { t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; g.skin = t; g.hair = T.hair; return [n, g]; }))]).then(([, ...p]) => { A.crowd = Object.fromEntries(p); return A.crowd; });
  // another spot: its hills and its sky. The ones from Tarifa stay in memory, the others are fetched when you go there
  const home = {}; A.place = async (id, S) => {
    const f = S.hills.file, own = f === 'hills', L = [['hills', f, 0], ['hills_normal', f + '_normal', 0], ['hills_low', f + '_low', 1], ['hills_color', f + '_color', 1]]; await Promise.all([...L, ...(own ? [] : [['sky_' + id, 'sky_' + id, 0, 1], ['sky_storm_' + id, 'sky_storm_' + id, 0, 1]])].map(async ([n, file, c, sky]) => {
      const k = own ? n : file; if (!home[k]) { if (own && T[n] && !T[n].userData.away) home[k] = T[n]; else { const t = await picture(tl, base + file); t.flipY = !!sky; t.colorSpace = c ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = sky ? 8 : 2; if (sky) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; } t.userData.away = !own; home[k] = t; } } }));
    return () => { for (const [n, file] of L) { if (!home[n] && T[n]) home[n] = T[n]; T[n] = home[own ? n : file] || T[n]; } if (!own) for (const k of ['sky_', 'sky_storm_']) T[k + id] = home[k + id]; };
  };
  // another outfit is fetched when it is first chosen
  A.wear = async s => { const [a, b] = STYLES[s]; await Promise.all(dress(a, b).filter(([n]) => !T[n]).map(([n, c]) => picture(tl, base + n).then(t => { t.flipY = false; t.colorSpace = c ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; T[n] = t; }))); return [a, b]; };
  return A;
}
export class World {
  constructor(canvas, assets, qName) {
    this.qName = qName; const q = this.q = QUALITY[qName], r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false }); this.assets = assets;
    r.autoClear = true; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.setClearColor(0, 0); r.info.autoReset = false;
    const s = this.scene = new THREE.Scene(), { T, gear } = assets; this.cam = new THREE.PerspectiveCamera(60, 1, .12, 16000); this.rig = new CameraRig(this.cam);
    setPhotos(T); SKY.uSky.value = T.sky; this.sky = new Sky(r, T.sky); s.environment = this.sky.env; s.environmentIntensity = .72; s.add(this.sky.mesh);
    const sun = this.sun = new THREE.DirectionalLight(SUN_COLOR, 6.2); sun.castShadow = true; sun.shadow.mapSize.set(q.shadow, q.shadow); Object.assign(sun.shadow.camera, { left: -3.6, right: 3.6, top: 3.6, bottom: -3.6, near: 1, far: 125 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .012; sun.shadow.radius = 1.6; s.add(sun, sun.target);
    // light bouncing up off the bright water in front of the rider
    this.fill = new THREE.HemisphereLight(0x8fc4d8, 0x2f7f86, .34); s.add(this.fill);
    this.ocean = new Ocean(r, T.sky, q); s.add(this.ocean.mesh); this.shore = new Shore(T.sky, q); s.add(this.shore.group); this.shore.u.uShadow = this.ocean.u.uShadow; this.shore.u.uShadowM = this.ocean.u.uShadowM; this.shore.near.material.uniforms = this.shore.land.material.uniforms = this.shore.u; this.beach = new Beach(assets, q); s.add(this.beach.group); this.marks = new Marks(); this.place = new Place(); s.add(this.marks.group, this.place.group);
    this.rider = new RiderModel(assets.rider, gear, T); this.rider.dress(...(STYLES[assets.worn] || STYLES.sunset), T); s.add(this.rider.group); this.kite = new KiteModel(gear, T, assets.anchors); s.add(this.kite.group, this.kite.lines.mesh);
    this.spray = new Spray(T.sky, q, r); s.add(this.spray.group); this.life = new SeaLife(this.spray, q.sprayRate < 1 ? .6 : 1); this.life.stamp = (x, z, r, a) => { const g = this.ocean.toGrid(this.waves, x, z, this.life.t); this.ocean.stamp(g[0], g[1], r, a); }; s.add(this.life.group); this.post = new Post(r, q); this.post.exposure = .80; this.scale = q.scale; this.wake = 0; if (assets.crowd) this.addShop();
  }
  // change the weather: the sky picture is fetched the first time it is needed
  async setDay(id) {
    const d = dayAt(id), T = this.assets.T; this.dayId = id; if (!T[d.sky]) { const t = await picture(new THREE.TextureLoader(), new URL('../assets/', import.meta.url).href + d.sky); t.flipY = true; t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8; t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; T[d.sky] = t; } if (this.dayId !== id) return;
    this.day0 = d; SKY.uSky.value = T[d.sky]; SKY.uSunC.value.set(...d.sunC); SKY.uDay.value = d.day; this.sun.intensity = d.sun; this.sun.color.setRGB(...d.colour); this.post.exposure = d.exposure; this.scene.environmentIntensity = d.env; this.sky.light(); this.scene.environment = this.sky.env; this.fill.intensity = .34 * d.day; this.rainOn = d.rain; if (d.rain && !this.rain) this.rain = this.makeRain(); if (this.rain) this.rain.visible = !!d.rain; this.post.first = true;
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
    const mine = this.rider.onHead; this.rider.head('helmet'); for (let i = 0; i < 40; i++) this.rider.update(S, .05); this.rider.group.updateMatrixWorld(true); const parts = [], o = from(S.pos); o.y = this.rider.board.position.y; const p = new V3();
    for (const m of this.rider.meshes) { if (!m.visible || /hair|eyes|shades/.test(m.name)) continue; m.skeleton.update(); const g = m.geometry.clone(), a = g.attributes.position; for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(m.geometry.attributes.position, i); m.applyBoneTransform(i, p); m.localToWorld(p); p.sub(o); a.setXYZ(i, p.x, p.y, p.z); } g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); g.deleteAttribute('normal'); g.computeVertexNormals(); const mt = m.material.clone(); mt.side = THREE.DoubleSide; mt.normalMap = null; if (/hair/.test(m.name)) { mt.color.set(0x7d5a34); mt.alphaTest = 0; mt.alphaToCoverage = false; mt.onBeforeCompile = () => {}; mt.customProgramCacheKey = () => 'far hair'; } parts.push({ geo: g, mat: mt }); }
    { const g = this.rider.board.geometry.clone(); g.applyMatrix4(this.rider.board.matrixWorld); g.translate(-o.x, -o.y, -o.z); const mt = this.rider.board.material.clone(); mt.side = THREE.DoubleSide; parts.push({ geo: g, mat: mt }); }
    this.others = new Others(this.q.others, parts, this.assets.gear, this.assets.T); this.scene.add(this.others.group); this.rider.reset(); this.rider.head(mine); if (this.assets.crowd) this.meet();
  }
  // compile every effect before it is needed, hidden things included, so the first big splash does not stall the game
  warm() { const r = this.r; r.setRenderTarget(this.post.main); const p = r.extensions.has('KHR_parallel_shader_compile') ? r.compileAsync(this.scene, this.cam) : (r.compile(this.scene, this.cam), Promise.resolve()); r.setRenderTarget(null); return p; }
  // the ghost of your best heat, made the first time there is one
  ghosted(g, t, dt, eye) { if (!g && !this.ghost) return; if (!this.ghost) { if (!this.assets.crowd) return; this.ghost = new GhostKiter(this.assets.crowd, this.assets.gear, this.assets.T); this.scene.add(this.ghost.group); } this.ghost.update(g, t, dt, this.waves, eye); }
  meet() { this.others?.meet(this.assets.crowd, this.assets.gear, this.assets.T, { low: 1, medium: 2, high: 3 }[this.qName] || 2, (p, v, k) => this.spray.burst(p, v, .5 + k, 6 + 40 * k | 0, .09 + .1 * k, .6 + .5 * k, .45), (x, z, r, a, t) => { const g = this.ocean.toGrid(this.waves, x, z, t); this.ocean.stamp(g[0], g[1], r, a); }, (...a) => this.otherWake(...a)); }
  // another kiter's board: the same water as yours, with fewer drops. b: board, T: where it goes, hard: how much the edge bites
  otherWake(k, b, T, sp, y, hard, t, dt) {
    const side = new V3(b.x > k.x ? 1 : -1, 0, 0), r = () => Math.random() * 2 - 1, tail = b.clone().addScaledVector(T, -.5).addScaledVector(side, .12), f = sm(3, 9, sp); tail.y = y + .02; side.addScaledVector(T, -side.dot(T)).normalize();
    k.wk = (k.wk || 0) + dt * f * (60 + 170 * hard) * this.spray.k; while (k.wk > 1) { k.wk--; const o = (.6 + 2.4 * hard) * (.4 + .8 * Math.random()), up = (.8 + 3.2 * hard) * (.3 + .8 * Math.random()), c = sp * (.2 + .25 * Math.random()), q = Math.random() * 1.0; if (Math.random() < .42) this.spray.puff.add(tail.x + T.x * q, tail.y, tail.z + T.z * q, side.x * o + T.x * c + r() * .3, up, side.z * o + T.z * c + r() * .3, .07 + .16 * hard * Math.random(), .35 + .4 * Math.random(), .75, 1.5, .5); else this.spray.drop.add(tail.x + T.x * q, tail.y, tail.z + T.z * q, side.x * o * 1.25 + T.x * c + r() * .6, up * 1.15, side.z * o * 1.25 + T.z * c + r() * .6, .004 + Math.random() * .010, .4 + Math.random() * .6, 1, 0, .4); }
    k.wd = (k.wd || 0) + sp * dt; while (k.wd > .2) { k.wd -= .2; const q = Math.random; for (const [a, l, w, v] of [[.10, .15, .10, .8], [-.55, .14 + .1 * r(), .16, .75], [-.8, .30 + .5 * hard * q(), .08 + .14 * q(), .7]]) { const x = b.x + T.x * (a - k.wd) + side.x * l, z = b.z + T.z * (a - k.wd) + side.z * l, g = this.ocean.toGrid(this.waves, x, z, t); this.ocean.stamp(g[0], g[1], w, v); } }
  }
  // what you ride: a kite with its colours and words, a board and a harness. The ones the game starts with are already here
  wearGear(g, hide) {
    const l = look(g), text = hide ? '' : l.text, k = g.kite === 'round' && !g.look && !hide ? '' : JSON.stringify([g.kite, l, text]); if (k !== (this.worn?.k ?? '')) { const s = k && kiteShape(KITES[g.kite].shape); this.kite.wear(k ? { ...s, map: paintKite({ ...l, text }, s.struts) } : null); }
    if (g.board !== this.worn?.b) { const B = BOARDS[g.board]; const b = BRANDS[B.brand]; this.rider.ride({ geo: boardShape(B.shape, B.feet), map: paintBoard(b.c, B.name, g.board, b.name, KITES[MAKER[B.brand]].art, `${Math.round((B.shape.L || 1.38) * 100)} x ${Math.round((B.shape.W || .41) * 100)}`) }); } if (g.harness !== (this.worn?.h ?? 'soft')) this.rider.dye(g.harness === 'soft' ? null : HARNESSES[g.harness].c); this.worn = { k, b: g.board, h: g.harness };
  }
  addShop() { this.shop = new ShopModel(this.assets); this.scene.add(this.shop.group); }
  async addPeople(crowd) { setPhotos(this.assets.T); this.beach.addCrowd(crowd); this.addShop(); this.meet(); await this.warm(); }
  // for a computer that struggles: 0 everything, 1 less spray and slower shadows, 2 no other kiters and fewer people, 3 as little as possible
  ease(n) { this.easy = n; this.spray.k = this.q.sprayRate * [1, .6, .45, .3][n]; if (this.others) this.others.group.visible = n < 2; this.beach.most = [99, 99, 8, 5][n]; }
  // floating marks: the one you started from and, in the lesson, the one to reach
  setBuoys(list) {
    this.buoys?.forEach(b => { this.scene.remove(b.m); b.m.geometry.dispose(); b.m.material.dispose(); }); 
    this.buoys = list.map(o => { const m = new THREE.Mesh(buoyGeo(o.color), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .38, clearcoat: .4 })); m.scale.setScalar(o.size || 1); this.scene.add(m); return { ...o, m }; });
  }
  setSize(w, h, dpr, more) { const k = more ? dpr : Math.min(dpr, this.scale); this.r.setPixelRatio(1); this.r.setSize(Math.round(w * k), Math.round(h * k), false); this.post.setSize(Math.round(w * k), Math.round(h * k)); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.kite.lines.u.uPx.value = 2 * Math.tan(this.cam.fov * Math.PI / 360) / (h * k); }
  event(e, S) {
    const p = from(S.pos); p.y = S.sy; const v = from(S.vel); if (S.dry && e.type !== 'splash') { if (e.type === 'land' || e.type === 'crash') this.rig.hit(e.type === 'crash' ? 1 : .3, new V3(0, -.8, 0)); return; }
    if (e.type === 'land') { if (e.air < .55) { this.spray.burst(p, new V3(v.x * .6, 1.2, v.z * .6), .7, 9, .11, .45, .4); this.stampAt(S, .7, .7); return; } const k = clamp(e.impact / 9, .15, 1); this.spray.burst(p, new V3(v.x * .55, 2.6 + 3.2 * k, v.z * .55), 1.5 + 2.2 * k, 34 + 70 * k, .26 + .20 * k, 1.25, .55); this.rig.hit(.35 * k, new V3(0, -.9, 0)); if (e.air > 1.5 && this.rig.view === 'chase') this.post.splash(2 + 7 * k | 0); this.stampAt(S, 1.6 + 1.4 * k, 1); }
    if (e.type === 'crash') { this.spray.burst(p, new V3(v.x * .5, 5.5, v.z * .5), 3.4, 110, .42, 1.6, .55); this.rig.hit(1, new V3(0, -.6, 0)); this.post.splash(10); this.stampAt(S, 3.2, 1); }
    if (e.type === 'splash') { const k = clamp(e.drop / 4, .25, 1) * (e.dive > .15 ? .55 : e.tuck > .25 ? 1.3 : 1); this.spray.burst(p, new V3(v.x * .3, 3.2 + 3.4 * k, v.z * .3), 1.6 + 1.8 * k, 60 + 70 * k, .26 + .14 * k, 1.35, .55); this.stampAt(S, 1.5 + 1.4 * k, 1); this.rig.hit(.2 * k, new V3(0, -.5, 0)); }
    if (e.type === 'takeoff' && e.pop > .8) this.spray.burst(p, new V3(v.x * .5, 2.4 + .5 * Math.min(e.pop, 4), v.z * .5), 1.3, 30 + 16 * Math.min(e.pop, 4), .20, .75, .45);
    if (e.type === 'loop') this.rig.hit(.5, from(S.kn));
  }
  stampAt(S, r, a) { const g = this.ocean.toGrid(this.waves, S.pos.x, S.pos.z, S.t); this.ocean.stamp(g[0], g[1], r, a); }
  // water thrown by the board: a sheet off the edge, plus foam in the wake
  boardWater(S, dt) {
    { const d = this.rider.dip; if (d && d.w > .6 && S.mode === 'ride' && this.rider.lay > .6) { if (Math.random() < dt * 60) this.spray.burst(this.rider.w['hand_' + (this.rider.fl ? 'r' : 'l')].p.clone().add(this.rider.pel).add(new V3(0, -.06, 0)), new V3(S.vel.x * .55, .9 + .08 * S.speed, S.vel.z * .55), .45, 3, .07, .5, .4); } }
    if (S.mode === 'leap') return; if (S.mode === 'walk') { if (S.gy < -.03 && Math.abs(S.walkV) > .5 && Math.random() < dt * 7) { this.stampAt(S, .45, .5); this.spray.burst(from(S.pos).setY(S.sy), new V3(S.vel.x * .3, 1.1, S.vel.z * .3), .35, 5, .05, .5, .3); } return; } if (S.dry) return;
    if (S.mode === 'swim' && S.board && S.speed > .8) { const sp = Math.min(4, S.speed); if (Math.random() < dt * 40 * this.spray.k) this.spray.burst(this.rider.chest.clone().setY(S.sy + .02).add(new V3((Math.random() - .5) * .5, 0, (Math.random() - .5) * .5)), new V3(S.vel.x * .7, .5 + .45 * sp, S.vel.z * .7), .6, 3, .06, .5, .35); if (Math.random() < dt * 16) this.stampAt(S, .45, .4); return; }
    if (S.mode === 'swim' || S.mode === 'crash') { if (S.modeT > .15 && Math.random() < dt * 9) this.stampAt(S, .9, .55); return; }
    const b = this.rider.board, touching = S.mode === 'ride' || S.clear < .12;
    if (S.mode === 'air' && S.modeT < 1.1 && S.speed > 4) { for (let n = Math.random() + dt * 150 * (1.1 - S.modeT) * this.spray.k; n > 1; n--) { const r = () => Math.random() - .5; this.spray.drop.add(b.position.x + r() * .9, b.position.y - .04, b.position.z + r() * .9, S.vel.x * .72 + r(), S.vel.y * .5 + r(), S.vel.z * .72 + r(), .004 + Math.random() * .007, .5 + Math.random() * .5, .9, 0, .5); } }   // water still running off the board
    if (!touching || S.speed < 2.5) return;
    const T = new V3(Math.cos(S.heading), 0, Math.sin(S.heading)), up = from(S.up), heel = new V3(-Math.sign(up.x || 1) * -1, 0, 0), sp = S.speed, load = clamp(Math.abs(S.latForce) / 1500, 0, 1.4) * (.3 + .9 * S.edge);
    // which side digs in: the board's lower edge, on the side the body leans to
    const lean = new V3(-T.z, 0, T.x); if (lean.dot(up) < 0) lean.negate(); const side = lean.clone().negate(); const s = .10 + load * .9 + Math.abs(S.carve) * .35 + S.absorb * .5;
    const at = b.position, tail = at.clone().addScaledVector(T, -.56).addScaledVector(side, .12); tail.y = S.sy + .01; const mid = at.clone().addScaledVector(T, .05).addScaledVector(side, .17); mid.y = S.sy + .02; const k = sm(3, 9, sp), r = () => Math.random() * 2 - 1; this.push = s * k;
    this.wake += dt * k * (90 + 520 * s) * this.spray.k; while (this.wake > 1) { this.wake--; const f = Math.random(), p = tail.clone().lerp(mid, f * f * .8).addScaledVector(T, -sp * dt * Math.random()), up = (.7 + 3.6 * s) * (.35 + .75 * Math.random()), o = (.5 + 2.6 * s) * (.45 + .8 * Math.random()), c = sp * (.22 + .22 * Math.random());
      if (Math.random() < .30) this.spray.puff.add(p.x, p.y, p.z, side.x * o + T.x * c + r() * .3, up, side.z * o + T.z * c + r() * .3, .07 + .15 * s * Math.random() + .03, .30 + .40 * Math.random() * (.5 + s), .55 + .45 * Math.min(1, s), 1.5, .5); else this.spray.drop.add(p.x, p.y, p.z, side.x * o * 1.25 + T.x * c + r() * .6, up * 1.15, side.z * o * 1.25 + T.z * c + r() * .6, .003 + Math.random() * Math.random() * .010, .4 + Math.random() * .6, 1, 0, .4); }
    this.spray.sheet.feed(mid, tail, side, T, sp, s * k, S.vel, dt);
    { const g = this.ocean.toGrid(this.waves, tail.x, tail.z, S.t); this.ocean.u.uWk.value.set(g[0], g[1], T.x, T.z); this.ocean.u.uWs.value.y = side.dot(new V3(-T.z, 0, T.x)) > 0 ? 1 : -1; }
    this.wakeD = (this.wakeD || 0) + sp * dt; while (this.wakeD > .12) { this.wakeD -= .12; const q = Math.random; for (const [a, l, r, w] of [[.18, .15, .07, .75], [-.45, .17, .10, .95], [-.60, .13 + .10 * (q() - .5), .13 + .10 * q(), .45 + .5 * q()], [-.85, .02 + .34 * (q() - .5), .10 + .10 * q() * q(), .35 + .6 * q()], [-.80, .30 + (.10 + .5 * s) * q(), .06 + .12 * q() * (1 + s), .4 + .5 * q()], [-.75, -.24 - .10 * q(), .06 + .05 * q(), .3 + .3 * q()]]) { const p = from(S.pos).addScaledVector(T, a - this.wakeD).addScaledVector(side, l), g = this.ocean.toGrid(this.waves, p.x, p.z, S.t); this.ocean.stamp(g[0], g[1], r + Math.random() * .05, w * (.8 + Math.random() * .2)); } }
  }
  frame(S, dt, o = {}) {
    this.beach.waves = this.waves;
    const r = this.r; r.info.reset(); const waves = this.waves, tmp = this.tmp || (this.tmp = {}), waveAt = (x, z) => waves.at(x, z, S.t, tmp).y;
    if (o.wind) this.rider.wind = o.wind / .514; this.rider.update(S, dt); this.rider.group.updateMatrixWorld(true); this.kite.update(S, this.rider, dt); this.rig.update(S, this.rider, dt, waveAt, o.view, o.shot); { const k = this.indoor = (this.indoor || 0) + ((inShop(this.cam.position.x, this.cam.position.z) ? 1 : 0) - (this.indoor || 0)) * (1 - Math.exp(-dt * 3)), d = this.day0 ||= dayAt(this.dayId); this.scene.environmentIntensity = d.env * (1 - .42 * k); this.post.exposure = d.exposure * (1 + .34 * k); this.fill.intensity = .34 * d.day + 1.5 * k; this.fill.color.setRGB(.27 + .73 * k, .58 + .26 * k, .66 + .0 * k); this.fill.groundColor.setRGB(.03 + .55 * k, .21 + .16 * k, .24 + .0 * k);
      // indoors the one light that casts shadows becomes the lamps: the sun fades out as you come in, the lamps fade up
      const key = this.key = k > .5; this.sun.intensity = key ? 3.4 * (2 * k - 1) : d.sun * (1 - 2 * k); if (key) this.sun.color.setRGB(1, .80, .58); else this.sun.color.setRGB(...d.colour); if (this.shop) { this.shop.u.uKey.value = key ? 1 : 0; if (this.shop.hut && key) this.shop.hut.castShadow = false; } } if (this.shop) { const q = this.shop, w = this.beach.folk?.find(f => f.keeper && Math.abs(f.z - S.pos.z) < 60), y = S.gy ?? 0; q.u.uShadow.value = this.sun.shadow.map?.depthTexture || null; q.u.uShadowM.value.copy(this.ocean.u.uShadowM.value); q.u.uGust.value = .35 + .75 * (o.wind || 15) / 15; q.u.uSunK.value = dayAt(this.dayId).rain ? 0 : 1; q.update(S.pos, S.t, dt, this.cam.position, o.sel, o.hover, [S.mode === 'walk' ? { x: S.pos.x, y, z: S.pos.z } : null, w && { x: w.x, y: w.y, z: w.z }]); }
    if (o.shift) { const c = this.cam; c.projectionMatrix.elements[8] -= o.shift; c.projectionMatrixInverse.copy(c.projectionMatrix).invert(); }
    { const e = this.cam.matrixWorld.elements; this.az = Math.atan2(-e[10], -e[8]); }
    const cam = this.cam, pel = this.rider.pel; this.kite.lines.u.uPx.value = 2 * Math.tan(cam.fov * Math.PI / 360) / this.post.h;
    this.sun.target.position.copy(pel); this.sun.position.copy(pel).addScaledVector(this.key ? LAMPS : SUN, 40); this.sun.target.updateMatrixWorld(); this.sun.updateMatrixWorld();
    if (this.rain?.visible) { this.rainU.uT.value = S.t % 1000; if (dt > 0 && this.lastCam) this.rainU.uRel.value.lerp(cam.position.clone().sub(this.lastCam).multiplyScalar(1 / dt).clampLength(0, 25), .2); (this.lastCam ||= new V3()).copy(cam.position); if (dt > 0 && Math.random() < dt * 1.6) this.post.splash(1); }
    if (dt > 0) { this.push = 0; this.boardWater(S, dt); const w = this.ocean.u.uWs.value; w.x += (Math.min(1.25, this.push ? .45 + .9 * this.push : 0) - w.x) * (1 - Math.exp(-dt * (this.push ? 12 : 4))); } this.spray.update(dt, o.wind ?? 14, S.sy, cam.position, pel); this.others?.update(dt, S.t, waves, S.pos, S.mode === 'walk'); for (const b of this.buoys || []) { const s = waves.at(b.x, b.z, S.t, {}), n = new V3(s.n.x * 1.6 + .10, s.n.y, s.n.z * 1.6).normalize(); b.m.position.set(b.x, s.y, b.z); b.m.quaternion.setFromUnitVectors(new V3(0, 1, 0), n); }
    this.ocean.update(S.t, dt, pel, cam.position); this.shore.update(S.t, cam.position); this.beach.update(S, dt, cam.position); this.marks.update(S, waves, S.t); this.place.update(S, S.t); this.life.update(S, waves, this.cam, Math.min(dt, .05));
    const sh = this.r.shadowMap; sh.autoUpdate = !this.easy; if (this.easy && (this.fr = (this.fr || 0) + 1) % (this.easy + 1) === 0) sh.needsUpdate = true; this.sun.shadow.updateMatrices(this.sun); const sc = this.sun.shadow.camera; this.ocean.u.uShadowM.value.multiplyMatrices(sc.projectionMatrix, sc.matrixWorldInverse); this.ocean.u.uShadow.value = this.sun.shadow.map?.depthTexture || null;
    this.post.rad = (S.mode === 'ride' ? .004 : S.mode === 'air' ? .005 : .0015) * sm(6, 15, Math.hypot(S.speed, S.vel.y)) * this.post.blur; this.post.render(this.scene, cam, Math.max(dt, .001), pel, from(S.kp), S.t);
  }
}
