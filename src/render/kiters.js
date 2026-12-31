// The other kiters. Far away they are still pictures (Others in shore.js). The nearest few are real people from the beach,
// moved by the same animation as you: they edge, trail a hand, jump, grab, roll, cheer, and now and then get it wrong.
import * as THREE from '../../vendor/three.module.js';
import { clone } from '../../vendor/SkeletonUtils.js';
import { Person, lighter } from './life.js';
import { RiderModel } from './riderModel.js';
const V3 = THREE.Vector3, TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); }, rnd = s => { const x = Math.sin(s * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// who is out there. m: which body (0 ana, 1 leo). kite: colour of the canopy
export const CREW = [
  { m: 0, skin: '#ffffff', top: '#1f8f9e', low: '#14202c', hair: '#c9a05c', kit: '#f0b63f', lid: 0, kite: '#1fb5c4', board: '#bfe6e2' },
  { m: 1, skin: '#ffffff', top: '#ffffff', low: '#d8452f', hair: '#1c120c', kit: '#e9ebe6', lid: 1, kite: '#f2c230', board: '#ffe08a' },
  { m: 0, skin: '#d9b79c', top: '#e8487a', low: '#22262e', hair: '#3a2214', kit: '#1b2026', lid: 1, kite: '#e33d72', board: '#f7b7cb' },
  { m: 1, skin: '#ffd9bd', top: '#ffffff', low: '#2f4f86', hair: '#5a3a20', kit: '#c6e83a', lid: 0, kite: '#7ac943', board: '#d5f0a8' },
  { m: 1, skin: '#d8a98a', top: '#ffffff', low: '#1d2a3a', hair: '#0f0b09', kit: '#e8653a', lid: 1, kite: '#5a6bff', board: '#c0c8ff' },
  { m: 0, skin: '#f3d9c6', top: '#f3ead9', low: '#b5432c', hair: '#8a5a2c', kit: '#2f63c9', lid: 0, kite: '#f3f0e6', board: '#ffffff' },
  { m: 1, skin: '#ffeadb', top: '#ffffff', low: '#0f7f78', hair: '#2a1a10', kit: '#17202a', lid: 0, kite: '#a34fd6', board: '#e2c4f2' },
  { m: 0, skin: '#c79a7c', top: '#7a5cff', low: '#17202a', hair: '#120c08', kit: '#f3ead9', lid: 1, kite: '#ff8a2b', board: '#ffd2a6' }];
export class Kiter extends Person {
  constructor(g, gear, tex) {
    super(g); this.riding = true; this.extra = ['harn'];
    this.board = new THREE.Mesh(gear.board, new THREE.MeshPhysicalMaterial({ map: tex.board_color, roughness: .42, clearcoat: .8, clearcoatRoughness: .15 })); this.bar = new THREE.Mesh(gear.bar, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .7 })); for (const o of [this.board, this.bar]) { o.frustumCulled = false; this.group.add(o); }
    this.hook = new V3(); this.barC = new V3(); this.barX = new V3(1, 0, 0); this.chest = new V3(); this.headP = new V3(); this.reset();
  }
  dressAs(c, i) { this.extra = c.lid ? ['harn', 'lid'] : ['harn']; this.wear({ ...c, key: 'k' + i, seed: i }); this.pal.value[7].set(c.kit); this.kit.value.set(c.kit); this.board.material.color.set(c.board); this.reset(); this.last = null; this.way = null; this.moves?.reset(); }
}
// one of the others up close: your own body, vest and shorts, in their colours, so nothing changes when they come near. Half of them are women
export class Crewmate extends RiderModel {
  constructor(rider, gear, tex, woman) {
    const own = { value: new THREE.Color() }; super({ scene: clone(rider.scene), userData: rider.userData }, gear, tex, { own, woman }); this.own = own.value; this.woman = woman; for (const m of this.meshes) if (m.name === 'body') { const g = m.geometry, f = new THREE.BufferGeometry(); for (const n in g.attributes) f.setAttribute(n, g.attributes[n]); f.setIndex(g.index); f.boundingSphere = g.boundingSphere; m.geometry = f; m.userData = {}; }
    this.dress('body', 'gear', tex); this.head('helmet'); for (const m of this.meshes) { m.castShadow = false; if (/^hair|^eyes|^shades|^fuzz/.test(m.name)) m.visible = false; } this.board.castShadow = false; for (const n in this.mat) if (!/^eyes/.test(n) && this.mat[n].clearcoat) this.mat[n].clearcoat = 0;      // the film of water is only worth its price on you
  }
  dressAs(c) { this.own.set(c.kite); this.mat.body.color.set(c.skin); this.board.material.color.set(c.board); this.reset(); this.last = null; this.way = null; this.moves?.reset(); }
  detail(_, full) { if (this.full === full) return; this.full = full; for (const m of this.meshes) if (m.visible) { m.userData.near ||= m.geometry; m.geometry = full ? m.userData.near : lighter(m.userData.near); } }
}
// what one of them is doing right now, in the same words the game uses for you
export function act(k, i, t, dt, sea) {
  const a = k.a ||= { mode: 'ride', T: 0, seed: i * 7.3, n: 0, load: 0, absorb: 0, cheer: null, cheerT: 9, drag: 0, roll: 0, rollV: 0, h: 0, vy: 0, fall: 0 }, r = q => rnd(a.seed + a.n * 13.7 + q); a.T += dt; a.absorb = Math.max(0, a.absorb - dt * 1.6); a.cheerT += dt;
  if (a.mode === 'ride') { const left = k.next; a.load = left < .8 && left > 0 ? sm(.8, .25, left) : 0; const style = r(1) < .5 && left > 2.4 && a.T > 2.5; a.drag += ((style ? 1 : 0) - a.drag) * (1 - Math.exp(-dt * 2.6));
    if (left <= 0) { a.mode = 'air'; a.T = 0; a.n++; a.big = 2.2 + 7 * rnd(a.seed + a.n * 3.1); a.vy = Math.sqrt(2 * 5.2 * a.big); a.h = .01; a.air = 2 * a.vy / 5.2; a.spin = r(2) < .34 ? (r(3) < .5 ? 1 : -1) : 0; a.grab = !a.spin && a.big > 3 ? ['Indy', 'Melon', 'Tail grab', 'Mute', 'Stalefish', null][Math.floor(r(4) * 6)] : null; a.miss = r(5) < .09; a.load = 0; a.drag = 0; k.air = .001; } }
  else if (a.mode === 'air') { a.h += a.vy * dt; a.vy -= 5.2 * dt; const u = clamp(a.T / a.air, 0, 1), was = a.roll; a.roll = a.spin ? a.spin * TAU * sm(.16, .74, u) * (a.miss ? .72 : 1) : 0; a.rollV = (a.roll - was) / Math.max(dt, .004);
    if (a.h <= 0) { a.h = 0; a.T = 0; k.air = 0; k.next = 7 + 13 * r(6); if (a.miss) { a.mode = 'crash'; a.fall = 5.5; a.splash = 1; } else { a.mode = 'ride'; a.absorb = clamp(.35 + a.big * .07, 0, 1); a.splash = .3 + a.big * .06; if (a.big > 4.5) { a.cheer = ['pump', 'arms', 'claim', 'shaka'][Math.floor(r(7) * 4)]; a.cheerT = -.4; } } a.roll = a.rollV = 0; } }
  else { a.fall -= dt; if (a.fall < 3.4 && a.mode === 'crash') { a.mode = 'swim'; a.T = 0; } if (a.fall < 0) { a.mode = 'ride'; a.T = 0; k.next = 9 + 8 * r(8); } }
  const slow = a.mode === 'crash' ? sm(3.4, 5.5, a.fall) * .5 : a.mode === 'swim' ? .02 : a.mode === 'ride' && k.pace < 1 ? 1 : 1; k.pace = (k.pace ?? 1) + (slow - (k.pace ?? 1)) * (1 - Math.exp(-dt * (a.mode === 'ride' ? .9 : 3))); return a;
}
export const still = { act: null, gear: null, pass: 0, passDir: 1, yaw: 0, yawV: 0, yawIn: 0, tuck: 0, star: 0, dive: 0, leapLeft: 0, stumble: 0, slip: 0, walkV: 0, walkD: 0, gy: -6, gn: { x: 0, y: 1, z: 0 }, dry: 0, deck: 0, oneFoot: false, boardOff: 0, slide: 0, slack: 0, down: false, turning: false, shaka: 0, side: 1, popped: true, carve: 0, legs: 0, stall: 0, yawRate: 0 };
export function state(k, a, t, sea, kp) {
  const hd = k.hd ?? k.s, h = Math.asin(clamp(hd, -1, 1)), v = k.v * (k.pace ?? 1), air = a.mode === 'air', wet = a.mode === 'crash' || a.mode === 'swim', y = air ? sea.y + .80 + a.h : wet ? sea.y - .1 : sea.y + .85, d = new V3(kp.x - k.x, kp.y - y, kp.z - k.z), L = d.length(), n = d.multiplyScalar(1 / L), lean = air || wet ? 0 : (.35 + .65 * Math.abs(hd)) * .52 + .16 * Math.sin(t * .7 + a.seed) + .22 * a.drag;
  return { ...still, t: t + a.seed, mode: a.mode, modeT: a.T, pos: { x: k.x, y, z: k.z }, vel: { x: .4 + Math.sqrt(Math.max(0, 1 - hd * hd)) * v * .7, y: air ? a.vy : 0, z: hd * v }, carve: k.carve || 0, up: { x: -lean, y: Math.sqrt(1 - Math.min(.8, lean * lean)), z: 0 }, heading: h, speed: v, roll: a.roll, rollV: a.rollV, rollIn: air && a.spin && a.T < .5 ? a.spin : 0, edge: .75, load: a.load, absorb: a.absorb, drag: a.drag, cheer: a.cheerT < 2.4 ? a.cheer : null, cheerT: a.cheerT, grab: air && a.grab && a.T > .5 && a.h > 1.1 && !(a.vy < 0 && a.h < 1.8) ? a.grab : null, clear: a.h, sy: sea.y, sn: sea.n || { x: 0, y: 1, z: 0 }, tta: air ? (a.vy + Math.sqrt(Math.max(0, a.vy * a.vy + 10.4 * a.h))) / 5.2 : 0, steer: .1 * Math.sin(t * .9 + a.seed), sheet: .6, kp, kn: { x: n.x, y: n.y, z: n.z }, tension: air ? 700 : 1100, clock: 0, airspeed: 18 };
}
