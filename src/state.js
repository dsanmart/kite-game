// One frame of the simulation, flattened to numbers. The renderer only ever sees this, so a replay looks identical to play.
const o3 = v => ({ x: v.x, y: v.y, z: v.z });
export function snap(s) {
  const k = s.kite, u = s.surf, e = Math.min(s.acc, .005), f3 = (p, v) => ({ x: p.x + v.x * e, y: p.y + v.y * e, z: p.z + v.z * e });   // e: the bit of time the fixed step has not covered yet
  return { t: s.t + e, mode: s.mode, rung: s.mode === 'climb' ? { x: s.at.x, z: s.at.c - 1.72, u: s.overT || 0 } : null, modeT: s.modeT, turning: s.turns.on, gear: s.gear, act: s.act, knock: s.knock ? s.knock.t : null, board: s.board ? { ...s.board } : null, boardT: s.board ? s.t - s.boardT : 0, fin: s.board ? s.fin || 0 : 0, unhooked: s.unhooked, arms: s.arms, pass: s.pass || 0, passDir: s.passDir || 1, side: s.airStart?.side || 1, popped: s.popped, rollIn: s.rollIn || 0, yawIn: s.yawIn || 0, tuck: s.tuck, star: s.star, dive: s.dive, leapLeft: s.leapLeft, pos: f3(s.pos, s.vel), vel: o3(s.vel), up: o3(s.up), heading: s.heading, speed: s.speed, roll: s.roll, yaw: s.yaw, rollV: s.rollV, yawV: s.yawV, edge: s.edge, carve: s.carve, load: s.load, absorb: s.absorb, legs: s.legs || 0, slip: s.slip, drag: s.drag || 0, shaka: s.shaka || 0, cheer: s.cheer && s.t - s.cheer.t < 2.4 ? s.cheer.k : null, cheerT: s.cheer ? s.t - s.cheer.t : 9, stumble: s.stumbleT || 0, gy: s.gy, walkD: s.walkD, walkV: s.walkV, dry: s.depth < 0 ? 1 : 0, deck: s.onDeck ? 1 : 0, gn: s.gn, cue: s.landingCue(), latForce: s.latForce || 0,
    grab: s.grab, oneFoot: s.oneFoot, boardOff: s.boardOff, slide: s.slide, clear: Math.max(0, s.clear), sy: u.y, sn: o3(u.n), tta: s.mode === 'air' ? s.timeToWater() : 0, steer: s.steer, sheet: s.sheet,
    kp: k.down ? o3(k.pos) : f3(k.pos, k.vel), kn: o3(k.n), kh: o3(k.h), slack: k.slack || 0, tension: k.tension, yawRate: k.yawRate, down: k.down, clock: k.clock, elevation: k.elevation, airspeed: k.airspeed, stall: k.stall };
}
const L = (a, b, f) => a + (b - a) * f, A = (a, b, f) => { let d = (b - a) % 6.283185307; if (d > Math.PI) d -= 6.283185307; if (d < -Math.PI) d += 6.283185307; return a + d * f; };
export function mix(a, b, f) {
  const r = { ...(f < .5 ? a : b) };
  if (Math.abs(a.pos.z - b.pos.z) > 50 || Math.abs(a.pos.x - b.pos.x) > 50) return r;
  for (const k in a) { const x = a[k], y = b[k]; if (typeof x === 'number') r[k] = k === 'heading' || k === 'clock' ? A(x, y, f) : (k === 'roll' || k === 'yaw' || k === 'modeT') && a.mode !== b.mode ? r[k] : L(x, y, f); else if (k === 'gear' || k === 'act' || k === 'board' || k === 'rung') r[k] = f < .5 ? x : y; else if (x && typeof x === 'object') r[k] = { x: L(x.x, y.x, f), y: L(x.y, y.y, f), z: L(x.z, y.z, f) }; }
  return r;
}
