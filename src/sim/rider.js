// The whole simulation: rider, board and kite joined by a line that can only pull.
import { V, add, sub, mul, mad, dot, len, norm, lerpV, clamp, lerp, smooth, wrapPi, approach } from './vec.js';
import { Waves } from './waves.js';
import { Wind } from './wind.js';
import { Kite, KITE0 } from './kite.js';
import { assistSteer } from './assist.js';
import { TurnWatch } from './turns.js';
import { ground, shoreLine, WALK, deck, pierAt, PIER, inTramp, solid, below, lagoon, walls, shopAt, inShop, SHOP, SPOT, nearLand, tickSpot, steel, toBridge } from './spot.js';
const G = 9.81, TAU = Math.PI * 2, M = 84, SUB = 1 / 240, STAND = .96, LONG = 2 * Math.PI / 16, KNEE = .26, BIG = 1.3, DRIFT = 2.4, DRIFT0 = .55, KEEP = .12, WIND = 3.4, SET = .35, TRIM = .5, HULL = 55, ARM = 1800, ARM0 = 110;
// a board: drag, sideways grip, ploughing through slow water, pop, how fast it turns, how well the edge holds, what it does over chop, how hard you may land, how high it points, how slow it still floats, how it spins, and how well it stays on your feet
export const BOARD0 = { drag: 46, drag2: 1.35, grip: 1, plough: 90, pop: 1, turn: 1, hold: 1, chop: 480, land: 0, point: .54, sink: 1, spin: 1, keep: 1.2 };
// a harness: how hard you may land, how well you can lean on it, how freely you turn in it, whether you can pass the bar, and how long it takes to find the hook again
export const HARN0 = { land: 0, edge: 0, rot: 1, pass: true, rehook: 0 };
export const emptyInput = () => ({ steer: 0, sheet: .5, turn: 0, edge: 0, load: false, grabF: false, grabB: false, off: false, pass: false });

export class Sim {
  constructor(o = {}) {
    this.opt = { knots: 30, kite: 9, waves: 1, gust: 1, pro: false, school: false, board: 'off', help: 0, ...o };   // board: does it come off in a crash (off | some | always); help: after how many seconds it starts to come back by itself, 0 = never
    this.waves = new Waves(this.opt.waves); this.wind = new Wind(this.opt.knots, this.opt.gust); this.kite = new Kite(this.opt.kite, this.opt.kiteSpec); this.fit(this.opt);
    this.t = 0; this.acc = 0; this.events = []; this.reset();
  }
  fit(o) { this.bd = { ...BOARD0, ...o.boardSpec }; this.hn = { ...HARN0, ...o.harness }; }
  configure(o) {
    Object.assign(this.opt, o); if (o.kiteSpec) { this.kite.spec = { ...KITE0, ...o.kiteSpec }; this.kite.resize(this.opt.kite); } if (o.boardSpec || o.harness) this.fit(this.opt);
    if (o.waves != null) this.waves.set(o.waves);
    if (o.knots != null) this.wind.knots = o.knots; if (o.gust != null) this.wind.gust = o.gust;
    if (o.kite != null) this.kite.resize(o.kite);
  }
  reset(x = 0, z = 0) {
    this.heading = Math.PI / 2 + .1;                               // riding south (+Z), wind from the right
    const s = this.waves.at(x, z, this.t); this.swell = { ...s }; this.course = this.heading; this.why = ''; this.hopT = this.t; this.lift = 0; this.depth = 9; this.gy = -9; this.gn = V(0, 1, 0); this.walkD = this.walkV = 0;
    this.pos = V(x, s.y + STAND, z); this.vel = V(0, 0, 7);
    this.mode = 'ride';                                            // ride | air | crash | swim | walk
    this.modeT = 0; this.roll = 0; this.rollV = 0; this.yaw = 0; this.yawV = 0; this.load = 0; this.edge = .5; this.grip = 1;
    this.up = V(0, 1, 0); this.surf = s; this.clear = 0; this.height = 0; this.slip = 0; this.carve = 0; this.g = 1; this.absorb = 0;
    this.park = .75; this.steer = 0; this.sheet = .5; this.stance = 1; this.stanceT = 1; this.boardOff = 0; this.grab = null; this.grabT = 0; this.oneFoot = false; this.slide = 0;
    this.board = null; this.boardWas = -99; this.landed = 0; this.unhooked = false; this.arms = 1; this.flag = false; this.lastForce = V(); this.downwind = 0; this.tuck = this.star = this.dive = 0; this.pass = 0; this.onDeck = false; this.leapLeft = 0; this.gear = null; this.push = null; this.act = null; this.kite.reset(this.pos, this.park); this.kite.vel = V(0, 0, 7);
    this.turns = new TurnWatch(); this.emit('reset');
  }
  emit(type, data = {}) { this.events.push({ type, t: this.t, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }
  step(dt, inp) {
    this.acc += Math.min(dt, .1);
    while (this.acc >= SUB) { this.tick(SUB, inp); this.acc -= SUB; }
  }
  get fwd() { return V(Math.cos(this.heading), 0, Math.sin(this.heading)); }
  get speed() { return Math.hypot(this.vel.x, this.vel.z); }

  tick(dt, inp) {
    if (this.gear) return this.tickFree(dt, inp);
    this.t += dt; this.modeT += dt;
    const k = this.kite, pro = this.opt.pro, air = this.mode === 'air'; if (this.board) this.floating(inp, dt); const drag = this.mode === 'swim' && !!this.board;
    // ---- the bar: hands move fast but not instantly
    const leap = this.mode === 'leap', walk = this.mode === 'walk' || leap; let raw = this.pass ? 0 : clamp(inp.steer, -1, 1) * (walk ? .45 : 1); const side = Math.sign(this.fwd.z) || -1; if (Math.abs(raw) > .62) this.moveT = this.t; if (Math.abs(raw) > .1) this.steerT = this.t;
    // Rookie, on the water: look half a second ahead, and level the kite at the edge of the window instead of letting it be steered into the sea
    const low = !pro && (!inp.load || drag) && !k.down && (this.mode === 'ride' || drag || (air && this.why !== 'pop' && this.clear < 2)), soon = k.clock + clamp(dot(k.vel, V(0, -k.n.z, k.n.y)) / k.L, -3, 3) * .5, caught = low && Math.abs(soon) > 1.0 && raw * soon >= 0,
      drift = !pro && air && !k.down && Math.abs(raw) < .55 && Math.abs(soon) > .95 && Math.abs(this.wound || 0) < 1.6;   // in the air with the bar a little off the middle: nobody means to fly it into the sea
    // a gentle turn round: stop the kite fairly high on the new side, so the lines stay tight, and only then dive it for power
    const crossed = low && this.mode === 'ride' && this.t - (this.moveT ?? -9) > .8 && this.t - (this.turnT ?? -9) > 5 && k.clock * side < .1 && soon * side < -.45 && raw * side < 0;
    if (caught || drift) { raw = 0; this.park = Math.sign(soon) * (drift ? .7 : .92); } else if (crossed) { raw = 0; this.park = -side * .45; }
    // Rookie, just turned round and short of speed: the kite dives and climbs for power on the new side, unless you clearly steer it back
    const fresh = !pro && this.mode === 'ride' && !inp.load && this.t - (this.turnT ?? -9) < 5 && this.speed < 6.5; if (fresh && raw * side > -.35) raw = 0;
    // cruising or moving the kite gently: a rider lets the bar out in a gust instead of being plucked off the water. A hard send still lifts
    const cruise = this.mode === 'ride' && !pro && !inp.load && (this.opt.school || this.t - (this.moveT ?? -9) > .8); this.hooking(inp, dt); this.spill = approach(this.spill || 0, cruise && !this.unhooked ? Math.max(clamp((this.lift + 260) / 700, 0, 1), Math.abs(raw) > .08 ? .85 * smooth(1.1, .5, Math.abs(k.clock)) * smooth(3.5, 7, this.speed) : 0) : 0, cruise ? 9 : 9, dt);
    this.sheet = approach(this.sheet, this.unhooked ? TRIM : clamp(inp.sheet, 0, 1) * (1 - .85 * this.spill) * (walk ? .2 : 1), 14, dt);
    const sent = air && this.t - (this.sentT ?? -9) < this.t - this.airStart.t + 1.6;   // did the rider send the kite for this jump?
    if (Math.abs(raw) > .1) { this.park = clamp(k.clock + clamp(dot(k.vel, V(0, -k.n.z, k.n.y)) / k.L, -1.5, 1.5) * .18, -1.22, 1.22); if (Math.abs(raw) > .3) this.sentT = this.t; }
    else if (sent && (this.height > 1.6 || this.t - this.airStart.t > .9)) { const as = this.airStart.side, on = this.vel.z * as, ld = on < (this.why === 'kite' ? 2 : -7) ? -as : as, dive = !pro && this.vel.y < -1 && this.timeToWater() < 1.15; this.park = approach(this.park, dive ? .62 * ld : ld * clamp(.08 + (6 - on * as * ld) * KEEP, .08, .5), dive ? 7 : pro ? 2.5 : 5, dt); }
    else if (drag && !pro) { const b = this.board; this.park = approach(this.park, (Math.sign(b.z - this.pos.z) || 1) * clamp(.35 + Math.abs(b.z - this.pos.z) * .12, .4, .85), 2.5, dt); }   // Rookie: with the bar in the middle the kite takes you towards the board
    else if (this.mode === 'ride' || air || drag) {
      // the kite stays where you leave it; help only comes when it is about to drop out of the sky or you are about to sink
      const ks = !pro && this.t - (this.turnT ?? -9) < 5 ? side : !pro && this.mode === 'ride' && k.clock * side < -.12 ? -side : Math.abs(this.park) > .3 ? Math.sign(this.park) : Math.abs(this.fwd.z) < .8 && Math.abs(k.n.z) > .1 ? Math.sign(k.n.z) : side;
      const slowK = this.mode === 'ride' ? smooth(8, 4.5, this.speed) : 0;          // short of speed: dive the kite lower and work it up and down, as you would
      if (!pro && this.mode === 'ride' && this.t - (this.turnT ?? -9) < 5) this.park = approach(this.park, side * Math.max(.8, side * this.park), 4, dt);   // just turned round: the kite stays on the new side
      if (!pro && this.mode === 'ride' && k.clock * side < -.12) this.park = approach(this.park, -side * Math.max(.45, -side * this.park), 6, dt);   // over the top: it stays over and brings you round
      this.park = approach(this.park, this.park * (1 - slowK) + ks * slowK * (.98 + .20 * Math.sin(this.t * 2.6)), 1.2 + 2 * slowK, dt); this.park = clamp(this.park, -1.22, 1.22);
    } else this.park = approach(this.park, 0, 2, dt);
    const app = norm(sub(this.wind.at(k.pos, this.t), this.vel), V(1, 0, 0));   // wind felt while moving
    const help = this.mode === 'crash' || this.mode === 'swim' || walk ? 1 : pro ? .25 : 1;
    if (Math.abs(raw) > .3) { const y = Math.sign(k.yawRate); this.wound = Math.sign(this.wound || 0) === y || !this.wound ? (this.wound || 0) + k.yawRate * dt : k.yawRate * dt; this.windT = this.t; } else if (this.wound && (this.t - this.windT > .9)) this.wound = 0;   // how far this send has turned the kite
    const back = this.wound && Math.abs(this.wound) < WIND ? Math.sign(this.wound) : 0;
    this.steer = approach(this.steer, assistSteer(k, raw, this.park, help, app, back), 18, dt);

    // ---- the kite
    k.unhooked = this.unhooked;
    const wind = this.wind.at(k.pos, this.t), Fk = k.down ? V() : k.aero(wind, this.steer, this.sheet, dt, Math.max(this.sheet, .8 * this.spill)), limp = walk ? .3 : this.mode === 'crash' ? .45 : this.mode === 'swim' ? drag ? .5 : .8 : 1;
    if (this.flag) { Fk.x *= .1; Fk.y = Fk.y * .1 - 70; Fk.z *= .1; if (k.down) this.flag = false; }   // you let go: only the leash holds it and it drops
    if (limp < 1) { const lift = dot(Fk, k.n); if (lift > 0) { Fk.x -= k.n.x * lift * (1 - limp); Fk.y -= k.n.y * lift * (1 - limp); Fk.z -= k.n.z * lift * (1 - limp); } }   // bar let go
    Fk.y -= k.mass * G;

    // ---- the rider, everything except the line
    if (SPOT.barge) tickSpot(this.t); if (SPOT.current && (this.mode === 'ride' || this.mode === 'swim')) this.pos.x += SPOT.current * dt;   // the river carries you
    this.waves.at(this.pos.x, this.pos.z, this.t, this.surf); this.waves.at(this.pos.x, this.pos.z, this.t, this.swell, LONG);
    const s = this.surf; let F = V(0, -M * G, 0);
    // in the shallows the bottom comes up through the water; past the waterline it is sand all the way
    this.gy = nearLand(this.pos.x, this.pos.z) ? ground(this.pos.x, this.pos.z) : -9; { const dk = deck(this.pos.x, this.pos.z); this.onDeck = dk > -9 && this.pos.y - STAND > dk - .55; if (this.onDeck) this.gy = dk; } this.depth = s.y - this.gy;
    if (this.depth < 0) for (const w of [s, this.swell]) { w.y = this.gy; w.vx = w.vy = w.vz = 0; w.n = V(0, 1, 0); }
    const airW = this.wind.at(this.pos, this.t), rel = sub(airW, this.vel);
    F = mad(F, rel, .5 * 1.225 * .55 * len(rel));
    // tuned body drag: without it a loop drags the rider up to wind speed and the kite has nothing left to climb with
    if (air) { const fall = smooth(.5, -2.5, this.vel.y); F.x -= M * lerp(1.5, DRIFT, fall) * Math.max(0, this.vel.x - lerp(.62, DRIFT0, fall) * airW.x); }   // coming down, the body has to stay slower than the wind or the kite goes slack and drops you
    this.clear = this.pos.y - STAND - s.y; this.height = this.clear;
    if (this.mode === 'ride') F = this.rideForces(F, s, inp, dt); else if (air) this.airControl(inp, dt);
    else if (drag) F = this.dragForces(F, s, inp, dt); else if (!walk) F = this.waterForces(F, s, dt);

    // ---- line tension from the length constraint: it pulls, never pushes
    const d = sub(k.pos, this.pos), dist = len(d), n = norm(d, k.n), rv = sub(k.vel, this.vel), out = dot(rv, n);
    let T = 0; const over = dist - k.L;
    if (over > -.05 && !k.down) {
      const vt2 = dot(rv, rv) - out * out;
      T = ((dot(Fk, n) / k.inertia - dot(F, n) / M) + vt2 / dist + 45 * out + 420 * over) / (1 / k.inertia + 1 / M);
      T = clamp(T, 0, 7500);
    }
    k.slack = smooth(.25, 1.6, -over); k.tension = T;
    const aR = mul(mad(F, n, T), 1 / M), aK = mul(mad(Fk, n, -T), 1 / k.inertia);
    const was = this.pos; this.vel = mad(this.vel, aR, dt); this.pos = mad(this.pos, this.vel, dt);
    if (!k.down) { k.vel = mad(k.vel, aK, dt); k.pos = mad(k.pos, k.vel, dt);
      const dd = sub(k.pos, this.pos), dl = len(dd); if (dl > k.L + .5) k.pos = mad(this.pos, dd, (k.L + .5) / dl);   // Dyneema barely stretches
      if ((leap || (this.mode === 'swim' && this.t - (this.leapT ?? -9) < 1.4)) && !k.down) {   // jumping on foot: the kite hovers above you and stays out of it
        const c = clamp(k.clock, -.5, .5), g = norm(V(.26, Math.cos(c), Math.sin(c))), q = 1 - Math.exp(-dt * 7); k.pos = lerpV(k.pos, mad(this.pos, g, k.L * .998), q); k.vel = lerpV(k.vel, this.vel, q); }
      k.updateFrame(this.pos, dt); }
    if (walk) this.pos = was;                                      // on your own feet the legs decide, not the forces
    if (leap) this.inLeap(inp, dt); else if (walk) this.onFoot(inp, dt);
    this.g = approach(this.g, len(mad(aR, V(0, 1, 0), G)) / G, 10, dt);
    this.kiteOnWater(dt, inp);

    // ---- body attitude: lean so feet push against pull + weight
    const pull = mad(V(0, -M * G, 0), n, T);
    let want = air ? norm(lerpV(V(0, 1, 0), n, .55)) : norm(mul(pull, -1));
    if (!air && want.y < .58) { const h = norm(V(want.x, 0, want.z), V(-1, 0, 0)); want = V(h.x * .815, .58, h.z * .815); }
    if (this.mode === 'crash' || walk) want = V(0, 1, 0);
    this.up = norm(lerpV(this.up, want, 1 - Math.exp(-dt * (air ? 4 : 7))));
    // style, nothing more: lay out and trail a hand, throw a shaka. Not unhooked: then both hands are needed on the bar
    { const r = this.mode === 'ride' && this.modeT > .7 && !inp.load && !this.unhooked; this.drag = approach(this.drag || 0, r && inp.grabF && this.speed > 3 ? 1 : 0, 7, dt); this.shaka = Math.max(0, r && inp.grabB && !inp.grabF ? 1 : (this.shaka || 0) - dt * (r ? 1.1 : 6)); }
    this.absorb = approach(this.absorb, 0, 4, dt); this.stumbleT = Math.max(0, (this.stumbleT || 0) - dt * 1.1); this.stanceT = Math.min(1, this.stanceT + dt * 2.2);
    this.contacts(inp, dt); this.turns.step(this, dt);
  }

  rideForces(F, s, inp, dt) {
    const f = this.fwd, r = V(-f.z, 0, f.x), pro = this.opt.pro;    // r = the rider's right-hand side of travel
    const vf = dot(this.vel, f), vr = dot(this.vel, r), sp = Math.max(0, vf), side = Math.sign(f.z) || -1;
    const dig = clamp(inp.edge, 0, 1) * (pro || inp.load ? 1 : smooth(4, 6.5, sp)), flat = clamp(-inp.edge, 0, 1), loading = inp.load ? 1 : 0;
    this.edge = approach(this.edge, clamp(.5 + .5 * Math.max(dig, loading * .8) - .42 * flat + .2 * Math.abs(inp.turn), .06, 1), 7, dt);
    // carving. Right turn = +heading; "upwind" is the turn away from +X
    let turn = clamp(inp.turn, -1, 1) * (1.15 + .5 * smooth(2, 9, sp)) * this.bd.turn;
    // you choose the course and the board keeps it. Digging in climbs towards the wind, a flat board bears away
    const beam = side * Math.PI / 2, upw = a => wrapPi(a - beam) * side;      // angle above straight across the wind
    if (inp.turn) this.course = this.heading + this.carve * .12;
    else {
      const u = upw(this.course); let v = u;
      if (dig) v = approach(u, Math.max(u, this.bd.point), 1.6 * dig, dt); else if (flat) v = approach(u, Math.min(u, -.45), .8 * flat, dt);
      if (!pro) { v = clamp(v, -1.05, .72); if (sp < 6.2 && v > .06 && !inp.load) v -= dt * .30 * smooth(6.2, 4.2, sp); }   // too slow to point this high: ease off to keep moving
      this.course = beam + side * v; turn += clamp(wrapPi(this.course - this.heading) * 3, -.9, .9);
    }
    this.carve = approach(this.carve, turn, 9, dt); this.heading = wrapPi(this.heading + this.carve * dt);
    // sideways grip of the edge
    const cap = (70 + 110 * smooth(2, 5.5, sp) + 12 * sp * sp + 11 * Math.max(0, Math.abs(vr) - 2) ** 2) * (.25 + .95 * this.edge) * this.bd.grip * (1 + this.hn.edge), latWant = -M * vr * 28, lat = clamp(latWant, -cap, cap);
    this.slip = approach(this.slip, Math.abs(vr), 8, dt); this.latForce = lat;
    F = mad(F, r, lat);
    // planing drag, plus a big penalty for ploughing below planing speed
    const B = this.bd, plough = B.plough * smooth(5, 1.5, sp) * smooth(0, 1, Math.abs(vf));
    const drag = B.drag + B.drag2 * vf * vf + .025 * Math.max(0, vf - 10) ** 3 + .1 * Math.abs(lat) + plough + 22 * dig + 22 * Math.abs(this.carve) * sp;
    F = mad(F, f, -Math.sign(vf) * Math.min(drag, Math.abs(vf) * M * 8));
    // water holds the board up; a dug-in edge also holds it down, which is what lets tension build before a jump
    const hold = this.edge > .35 && sp > 4 ? (120 + 62 * sp) * B.hold * (1 + this.hn.edge) * smooth(.2, .95, this.edge) : 60;
    const b = this.swell, tgt = b.y + STAND, w = 9;                 // the body rides the long waves; the knees take the short ones
    const legs = B.chop * smooth(3, 8, sp);                         // knees soak up chop
    let N = M * (w * w * (tgt - this.pos.y) - 1.6 * w * (this.vel.y - this.surfRise(b))) + M * G * .9;
    const past = this.kite.tension > 1200 ? -this.kite.clock * side : 0, slipOut = smooth(pro ? .5 : -.25, pro ? 1 : .10, past);   // hold on too long after 12 and the edge breaks free; much sooner on Rookie
    const dugIn = loading * smooth(2, 6, sp) * (420 + 1550 * smooth(.08, .5, this.load) * (1 - slipOut)) * B.hold;   // a loaded edge stays in the water over chop, so the pull builds until you let go
    const grip = Math.max(hold, legs) + dugIn;
    // the board leaves the water for three reasons only: a pop, a kite that lifts more than you weigh, or a really big wave
    this.lift = approach(this.lift, this.kite.tension * this.kite.n.y - M * G * 1.04, 14, dt); const calm = !pro && !inp.load && (this.opt.school || this.t - (this.moveT ?? -9) > .8) ? (this.opt.school ? 9000 : 1700) : 0;   // moved gently, the kite does not take you with it. In the first steps of the lesson it never does
    this.free = this.lift > grip * .9 + calm;
    N = clamp(N, this.free ? -grip : -9000, 5200); this.support = N; F.y += N;
    // load and pop
    const tense = clamp(this.kite.tension / (this.unhooked ? 400 : 1500), 0, this.unhooked ? 1.6 : 1.4);
    if (inp.load) this.load = Math.min(1, this.load + dt * (.55 + .75 * tense));
    else if (this.load > .08) {
      const slope = clamp(this.surfRise(s), -1.2, 2);                // popping off the face of a wave helps
      const late = (this.kite.clock * side - .36) / .2, timing = pro && !this.unhooked ? lerp(.42, 1.06, Math.exp(-late * late)) : 1;   // Pro: the best moment is short, just before the kite reaches 12
      const pop = B.pop * this.load * (1.4 + 2.0 * tense + .06 * sp) * timing + Math.max(0, slope) * .5;
      this.vel.y = Math.max(this.vel.y, this.surfRise(s)) + pop; this.pos.y = Math.max(this.pos.y, s.y + STAND) + .06; this.why = 'pop'; this.takeoff(pop);
    } else this.load = 0;
    return F;
  }
  // hooked in, the harness carries the kite. Unhooked your arms do, the bar cannot be let out, and they tire
  hooking(inp, dt) {
    const T = this.kite.tension; if (inp.pass && !this.hookHeld && (this.mode === 'ride' || this.height < 1.5)) this.hookT = this.t; this.hookHeld = !!inp.pass; const want = this.mode === 'ride' && this.t - (this.hookT ?? -9) < 1.2; if (want) this.hookT = -9;   // pressed in a hop off a wave: it still counts when you are back down
    if (!this.unhooked) { this.arms = Math.min(1, this.arms + dt / 6); if (want && this.opt.pro && !inp.load && !this.kite.down) { const why = this.arms < .3 ? 'arms' : T > 950 ? 'pull' : ''; if (why) this.emit('hookfail', { why }); else { this.unhooked = true; this.hookIn = 0; this.emit('unhooked'); } } return; }
    this.arms = clamp(this.arms - dt * (.02 + Math.max(0, T - 350) / 6000 + Math.max(0, T - 1600) / 900), 0, 1);
    if (want) { if (T < 950) this.hookIn ||= this.t + this.hn.rehook; else this.emit('hookfail', { why: 'pull' }); }
    if (this.hookIn && this.t > this.hookIn) { this.hookIn = 0; this.unhooked = false; this.emit('hooked'); return; }
    if (this.arms <= 0) { this.unhooked = false; this.arms = .2; this.flag = true; this.emit('letgo'); if (this.mode === 'ride' || this.mode === 'air') this.crash('Arms gave out', this.mode === 'air' ? { jump: this.jump, air: this.t - this.airStart.t, dist: 0, impact: 0, tilt: 0, yawE: 0, quality: 0, side: 1, startSide: 1, roll: this.roll, yaw: this.yaw } : {}); }
  }
  surfRise(s) {                                                    // how fast the surface under a moving board rises
    return s.vy + clamp(-(s.n.x * (this.vel.x - s.vx) + s.n.z * (this.vel.z - s.vz)) / Math.max(.5, s.n.y), -5, 5);
  }
  takeoff(pop = 0) {
    this.mode = 'air'; this.modeT = 0; this.rollOk = this.yawOk = false; this.roll = this.yaw = this.rollV = this.yawV = 0; this.rollIn = this.yawIn = 0;
    this.airStart = { pos: this.pos, t: this.t, side: Math.sign(this.vel.z) || -1, y: this.pos.y };
    this.jump = { peak: 0, acc: 0, rev: 0, minEl: 9, loopT: 0, loopH: 0, loopClock: 0, loops: [], grabs: {}, passes: 0, passYaw: 0, offYaw: 0, off: 0, foot: 0, dark: 0 };
    this.emit('takeoff', { why: this.why, pop, load: this.load, tension: this.kite.tension, speed: this.speed }); this.airLoad = pop ? 0 : this.load; this.load = 0; this.popped = pop > .8; this.jump.unhooked = this.unhooked;
  }

  // Rotation in the air. Roll = front/back roll, yaw = flat spin; both are what the rider's body does under the lines.
  airControl(inp, dt) {
    // a small hop off chop while loading does not spoil the pop
    const airT = this.t - this.airStart.t;
    if (inp.load && this.height < .9 && (airT < .8 || this.vel.y < 0)) this.load = Math.min(1, Math.max(this.load, this.airLoad || 0) + dt * .7);
    else if (this.load > .08 && this.height < .9) { this.vel.y += this.load * 2.2; this.popped = true; this.emit('takeoff', { pop: this.load * 2.2, load: this.load, tension: this.kite.tension, speed: this.speed }); this.load = this.airLoad = 0; }
    else this.load = this.airLoad = 0;
    this.track(dt);
    const pro = this.opt.pro, tta = this.timeToWater(), grabbing = inp.grabF || inp.grabB || inp.off;
    // keys held since before takeoff belong to the edge, not to a trick: rotations need a fresh press
    if (Math.abs(inp.edge) < .15) this.rollOk = true; if (Math.abs(inp.turn) < .15) this.yawOk = true;
    const up = this.jump.peak > 1.5 || (this.popped && this.height > .7);   // a hop over chop is not a jump: there S still means edge
    const rollIn = grabbing || !this.rollOk || !up ? 0 : clamp(-inp.edge, -1, 1), yawIn = (grabbing && (inp.grabF || inp.grabB || this.boardOff < .5)) || !this.yawOk || !up || this.pass ? 0 : clamp(inp.turn, -1, 1);
    const dark = inp.grabF && inp.grabB; this.rollIn = rollIn; this.yawIn = yawIn;
    this.slide = approach(this.slide, dark ? 1 : 0, 5, dt);
    if (dark) this.rollV = approach(this.rollV, clamp(wrapPi(Math.PI * .8 * Math.sign(this.roll || 1) - this.roll) * 5, -5, 5), 8, dt);
    else if (rollIn) this.rollV = approach(this.rollV, rollIn * (this.unhooked ? 8 : 5) * this.hn.rot * this.bd.spin, this.unhooked ? 9 : 5, dt);   // unhooked you are up for a second at most
    else {
      // let go of the key and the body finishes the turn it is in; Pro leaves far more of that to you
      const ahead = this.roll + this.rollV * .22, goal = Math.round(ahead / TAU) * TAU;
      const off = goal - this.roll, want = clamp(off * (tta < 1.3 ? 11 : 6), -6.5, 6.5);
      // Pro: what you have thrown keeps turning. Legs out (Space) brakes it, and once you are nearly straight and slow you hold yourself there
      if (!pro) this.rollV = approach(this.rollV, want, 7, dt); else if (Math.abs(off) < SET && Math.abs(this.rollV) < 1.8) this.rollV = approach(this.rollV, clamp(off * 4, -4, 4), 6, dt); else this.rollV *= Math.exp(-dt * (inp.load ? 3.2 : .2));
    }
    this.roll += this.rollV * dt;
    if (yawIn) this.yawV = approach(this.yawV, yawIn * 5.2 * this.hn.rot * this.bd.spin, 5, dt);
    else {
      const off = Math.round((this.yaw + this.yawV * .15) / Math.PI) * Math.PI - this.yaw;
      if (!pro) this.yawV = approach(this.yawV, clamp(off * 6, -6, 6), 7, dt); else if (Math.abs(off) < .5 && Math.abs(this.yawV) < 2.2) this.yawV = approach(this.yawV, clamp(off * 4, -4, 4), 6, dt); else this.yawV *= Math.exp(-dt * (inp.load ? 3.2 : .3));
    }
    // unhooked, Pro only: a full turn under the bar while it goes round behind your back
    if (pro && this.hn.pass && inp.pass && !this.pass && !this.passHeld && !grabbing && this.jump.peak > 2.5) { this.pass = 1e-4; this.passDir = inp.turn ? Math.sign(inp.turn) : this.airStart.side; } this.passHeld = !!inp.pass;
    if (this.pass) { const p = this.pass, q = Math.min(1, p + dt / 1.0), e = x => x * x * (3 - 2 * x), dy = (e(q) - e(p)) * TAU * this.passDir; this.pass = q; this.yaw += dy - this.yawV * dt; this.jump.passYaw += dy; this.yawV = 0; if (q >= 1) { this.pass = 0; this.jump.passes++; this.emit('passed'); } }
    if (Math.abs(this.rollV) > 1.4 && this.jump.rollVy == null && Math.abs(this.roll) > .25) { this.jump.rollVy = this.vel.y; this.jump.rollH = this.height; } if (this.boardOff > .85) this.jump.offYaw += Math.abs(this.yawV) * dt;
    this.yaw += this.yawV * dt;
    // the board slowly lines up with where you are going
    if (this.speed > 2) this.heading = wrapPi(this.heading + clamp(wrapPi(Math.atan2(this.vel.z, this.vel.x) - this.heading), -1, 1) * (pro ? .9 : 2.2) * dt);
    // hands and feet
    const only = inp.off && !(inp.grabF || inp.grabB);
    this.boardOff = clamp(this.boardOff + (only ? 2.8 : -2.8) * dt, 0, 1);
    this.oneFoot = inp.off && (inp.grabF || inp.grabB) && !dark;
    let g = null;
    if (!dark && !this.oneFoot && this.boardOff < .1) {
      if (inp.grabB) g = inp.edge > .3 ? 'Tail grab' : inp.edge < -.3 ? 'Stalefish' : 'Indy';
      else if (inp.grabF) g = inp.edge > .3 ? 'Melon' : inp.edge < -.3 ? 'Nose grab' : 'Mute';
    }
    if (g !== this.grab) { this.grab = g; this.grabT = 0; } else if (g) this.grabT += dt;
    this.legs = approach(this.legs || 0, inp.load ? 1 : 0, 8, dt);
  }
  // running notes about this jump, read by tricks.js
  track(dt) {
    const j = this.jump, k = this.kite, d = k.yawRate * dt;
    j.peak = Math.max(j.peak, this.height); if (this.vel.y < -1.2) j.fell = true;
    if (d * j.acc < 0) { j.rev += d; if (Math.abs(j.rev) > 1.0) { j.acc = j.rev; j.rev = 0; this.loopStart(j); } } else { if (Math.abs(j.acc) < .1) this.loopStart(j); j.acc += d + j.rev; j.rev = 0; }
    j.minEl = Math.min(j.minEl, k.elevation); j.loopT = Math.max(j.loopT, k.tension); j.loopH = Math.max(j.loopH, this.height);
    if (!j.mid && Math.abs(j.acc) > 1.4) { j.mid = true; j.loopClock = k.clock || .01; } if (!j.half && Math.abs(j.acc) > 2.8) { j.half = true; j.loopUp = !j.fell; }   // which side it turned on tells a downloop from a heliloop
    if (Math.abs(j.acc) > 5.3) {
      const dir = Math.sign(j.acc);
      j.loops.push({ dir, minEl: j.minEl, h: j.loopH, heli: dir === -Math.sign(j.loopClock), t: this.t, pull: j.loopT, up: j.loopUp });   // up: it started before you began to fall this.emit('loop', { n: j.loops.length });
      j.acc = -.98 * dir; j.rev = 0; const keep = j.acc; this.loopStart(j); j.acc = keep;
    }
    const u = below(this.pos.x, this.pos.z); if (u && this.pos.y - STAND > .4) { (j.over ||= {})[u] = 1; }
    if (this.unhooked && this.height > .5) j.free = (j.free || 0) + dt; if (this.grab) j.grabs[this.grab] = (j.grabs[this.grab] || 0) + dt;
    if (this.boardOff > .9) j.off += dt; if (this.oneFoot) j.foot += dt;
    if (this.slide > .8 && this.height < 5) j.dark += dt;
  }
  loopStart(j) { j.mid = j.half = false; j.minEl = 9; j.loopT = 0; j.loopH = this.height; j.loopClock = this.kite.clock || .01; }
  // which way to dive the kite for a soft landing: -1 left, 1 right, 0 nothing to do yet
  landingCue() {
    if (this.mode !== 'air' || this.jump.peak < 2.5 || this.vel.y > -1.5 || this.timeToWater() > 1.7) return 0;
    const last = this.jump.loops.at(-1); if (last && last.dir === this.airStart.side && this.t - last.t < 2.5) return 0;   // after a contraloop the kite has to come up by itself first
    const as = this.airStart.side, ld = this.vel.z * as < -5 ? -as : as; return this.kite.clock * ld < .5 ? ld : 0;
  }
  timeToWater() {
    const h = Math.max(0, this.clear), a = 4, v = -this.vel.y;       // assumes the kite carries part of the weight
    return (-v + Math.sqrt(v * v + 2 * a * h)) / a;
  }
  // out of the water: the kite stays overhead and you walk. A and D turn, W and S go forward and back, Space runs
  // a = { clip, dur, loop, x, z, h, walk, what, at }: do something for a while. With walk you first go to x, z on your own feet and turn to h;
  // the clock t0 starts when you are there (on). hold: seconds in which nothing stops it. After that, moving off ends it
  startAct(a) { if (this.mode !== 'walk' || this.act && !a.force) return false; this.act = { ...a, t0: this.t, was: this.t, on: !a.walk, v: { x: this.vel.x, z: this.vel.z } }; if (a.walk) this.walkV = 0; return true; }
  acting(inp, dt) {
    const a = this.act, t = this.t - a.t0, stir = inp.edge || inp.turn || inp.load; if (!stir) a.clear = true; const fresh = stir && a.clear && this.t - a.was > .10; if (fresh) { this.act = null; return inp; }   // a key pressed afresh always lets go at once. One that was still down does not count
    const stay = a.kind === 'hello' && !a.clear;   // W still down from walking up to somebody does not end the greeting you asked for
    if (a.walk) this.toMark(a, dt); if (!a.on) { if (stir && !stay && this.t - a.was > .6 || this.t - a.was > 4) { this.act = null; return inp; } return emptyInput(); }
    if (a.what && !a.done && t >= a.at) { a.done = true; if (a.what === 'gear') this.toggleGear(); }
    if (!a.loop && t > a.dur || t > (a.hold ?? a.free ?? a.dur * .7) && stir && !stay) { this.act = null; return inp; }
    if (!a.walk) { const k = 1 - Math.exp(-dt * 6); if (a.x != null) { this.pos.x += (a.x - this.pos.x) * k; this.pos.z += (a.z - this.pos.z) * k; } if (a.h != null) this.heading = wrapPi(this.heading + wrapPi(a.h - this.heading) * k); } return emptyInput();
  }
  // about to run into somebody: both heels in, whatever the keys say
  brace(secs = .62) { if (!this.knock) this.knock = { t: this.t, v: this.walkV, end: this.t + secs }; }
  // the last steps to a mark: speed up, slow down in time, turn on the way. The feet follow by themselves (render/motion.js)
  toMark(a, dt) {
    if (a.script) {   // from here the choreography says where you stand, step for step (render/greet.js)
      const X = a.x - this.pos.x, Z = a.z - this.pos.z, k = 1 - Math.exp(-dt * 38), V = a.v; V.x = clamp(X * k / dt, -5, 5); V.z = clamp(Z * k / dt, -5, 5); this.pos.x += V.x * dt; this.pos.z += V.z * dt; this.walkD += Math.hypot(V.x, V.z) * dt; const off = wrapPi(a.h - this.heading); this.heading = wrapPi(this.heading + clamp(off * 7, -2.6, 2.6) * dt); this.course = this.heading; this.walkV = 0; this.vel.x = V.x; this.vel.z = V.z; return;
    }
    const dx = a.x - this.pos.x, dz = a.z - this.pos.z, d = Math.hypot(dx, dz), w = Math.min(a.pace || 1.0, Math.sqrt(2 * 1.9 * d)), V = a.v, k = Math.max(3.6, 3 * Math.hypot(V.x, V.z)) * dt, gx = d > .004 ? dx / d * w : 0, gz = d > .004 ? dz / d * w : 0, ex = gx - V.x, ez = gz - V.z, e = Math.hypot(ex, ez), q = e > k ? k / e : 1; V.x += ex * q; V.z += ez * q; this.pos.x += V.x * dt; this.pos.z += V.z * dt; this.walkD += Math.hypot(V.x, V.z) * dt;
    const far = d > 1.1, h = far ? Math.atan2(dz, dx) : a.h ?? this.heading, off = wrapPi(h - this.heading); this.spinV = approach(this.spinV || 0, clamp(off * 6, -3.4, 3.4), 9, dt); this.heading = wrapPi(this.heading + this.spinV * dt); this.walkV = 0; this.vel.x = V.x; this.vel.z = V.z; this.course = this.heading; if (!a.on && d < .05 && Math.abs(off) < .16) { a.on = true; a.t0 = this.t; }
  }
  onFoot(inp, dt) {
    if (this.act) inp = this.acting(inp, dt); if (this.mode !== 'walk') return;
    const wade = smooth(.1, .8, this.depth), go = inp.edge < -.2; this.runT = go ? (this.runT || 0) + dt : 0; const top = lerp(2.4, 5.6, smooth(.4, 1.5, this.runT)) * (1 - .55 * wade), aim = this.round && this.t - this.round.t < .06 && go && !inp.turn ? wrapPi(this.round.h - this.heading) : 0; if (this.knock && (this.t > this.knock.end || this.t < this.knock.t)) this.knock = null; if (this.knock) this.runT = 0; const w = this.knock ? 0 : go ? Math.min(top, Math.abs(aim) > .35 && !this.round?.go ? .9 : 9) : inp.edge > .2 ? -1.3 : 0;
    if (inp.load && !this.held && this.modeT > .25 && this.depth < .6) { this.held = true; return this.startLeap(3.9 + .16 * Math.abs(this.walkV), inp); } this.held = !!inp.load && (this.held || this.modeT > .25);   // a press just before or after landing is remembered
    this.walkV += clamp(w - this.walkV, -(this.knock ? 10.5 : Math.abs(w) < .1 ? 8.5 : 6) * dt, 5.2 * dt); this.carve = approach(this.carve, aim ? clamp(aim * 7, -3.6, 3.6) : inp.turn * 2.3, 10, dt); this.heading = wrapPi(this.heading + this.carve * dt); this.course = this.heading;
    const f = this.fwd; this.vel.x = f.x * this.walkV; this.vel.z = f.z * this.walkV;
    let x = this.pos.x + this.vel.x * dt, z = this.pos.z + this.vel.z * dt; x = Math.min(x, shoreLine(z) + WALK); { const q = walls(x, z, !!this.gear); if (q) { const k = Math.hypot(q.x - this.pos.x, q.z - this.pos.z) / Math.max(1e-6, Math.abs(this.walkV) * dt); x = q.x; z = q.z; if (k < .5) this.walkV *= Math.exp(-dt * 14 * (1 - k)); } }
    const on = (a, b) => { const dk = deck(a, b); return dk > -9 && this.pos.y - STAND > dk - .55 ? dk : ground(a, b); }, gy = on(x, z); if (this.pos.y - STAND - gy > .45) return this.startLeap(0, inp); if (!this.onDeck && this.walkV > 3.6 && this.modeT > .3 && this.gyWas != null && (this.gyWas - gy) / dt > 3.1 && this.gyWas - gy < .06) { this.gyWas = null; return this.startLeap(.6, inp); } this.gyWas = gy; const gx = this.onDeck ? 0 : (ground(x + .5, z) - ground(x - .5, z)), gz = this.onDeck ? 0 : ground(x, z + .5) - ground(x, z - .5), gl = Math.hypot(gx, 1, gz); this.gn = V(-gx / gl, 1 / gl, -gz / gl); const y = approach(this.pos.y, gy + STAND, 16, dt); this.vel.y = clamp((y - this.pos.y) / dt, -4, 4); this.pos = V(x, y, z); this.walkD += this.walkV * dt; this.clear = this.height = 0; this.load = 0;
  }
  // ---- jumping on foot: your own legs only, the kite just hovers. Every fresh tap adds a full turn, and you finish it before you land
  startLeap(vy, inp, keep) {
    this.act = null;
    if (!keep && vy > 1 && inTramp(this.pos.x, this.pos.z)) vy += 1.6;
    const f = this.fwd, w = this.walkV; this.mode = 'leap'; this.modeT = 0; this.roll = this.yaw = this.rollV = this.yawV = 0; this.carve = 0; this.lv = V(f.x * w, vy, f.z * w); this.pos.y += .02;
    this.leap = { from: this.pos.y, peak: 0, rollGoal: 0, yawGoal: 0, e: inp.edge, a: inp.turn, tuck: 0, star: 0, dive: 0, jumped: vy > 1 }; this.tuck = this.star = this.dive = 0; if (vy > 1) this.emit('hop', { speed: Math.abs(w) });
  }
  inLeap(inp, dt) {
    if (!inp.load) this.held = false;
    this.leapT = this.t; const L = this.leap, v = this.lv; v.y -= G * dt; let z = this.pos.z + v.z * dt, x = Math.min(this.pos.x + v.x * dt, shoreLine(z) + WALK); { const q = walls(x, z, !!this.gear); if (q && this.pos.y - STAND < shopAt(z).y + 1.2) { x = q.x; z = q.z; } } this.pos = V(x, this.pos.y + v.y * dt, z); this.vel = V(v.x, v.y, v.z); this.walkV = Math.hypot(v.x, v.z) * Math.sign(dot(v, this.fwd) || 1); L.peak = Math.max(L.peak, this.pos.y);
    const wet = this.depth > .55, floor = wet ? this.surf.y + .30 : this.gy + STAND, h = Math.max(0, this.pos.y - floor), left = this.leapLeft = (v.y + Math.sqrt(v.y * v.y + 2 * G * h)) / G; this.height = Math.max(0, this.pos.y - STAND - Math.max(this.gy, this.surf.y));
    const e = Math.abs(inp.edge) > .5 ? Math.sign(inp.edge) : 0, a = Math.abs(inp.turn) > .5 ? Math.sign(inp.turn) : 0;
    if (e && e !== L.e && left > .22) L.rollGoal -= e * TAU; if (a && a !== L.a && left > .22) L.yawGoal += a * TAU; L.e = e; L.a = a;
    const dive = inp.off && !L.rollGoal ? 1 : 0, goal = L.rollGoal + (this.dive > .3 && wet ? 2.3 : 0), T = Math.max(left - .06, .10), most = this.opt.pro ? 10.5 : 13;
    this.rollV = approach(this.rollV, clamp((goal - this.roll) / T, -most, most), 16, dt); this.yawV = approach(this.yawV, clamp((L.yawGoal - this.yaw) / T, -most, most), 16, dt); this.roll += this.rollV * dt; this.yaw += this.yawV * dt;
    this.tuck = approach(this.tuck, inp.grabF || (L.rollGoal && Math.abs(L.rollGoal - this.roll) > 1.2) ? 1 : 0, 12, dt); this.star = approach(this.star, inp.grabB ? 1 : 0, 11, dt); this.dive = approach(this.dive, dive, 9, dt); if (inp.grabF) L.tuck += dt; if (inp.grabB) L.star += dt; if (dive) L.dive += dt;
    if (this.pos.y > floor || (v.y > 0 && this.modeT < .2)) return;
    const tilt = Math.abs(wrapPi(this.roll)), off = Math.abs(wrapPi(this.yaw)), data = { water: wet, air: this.modeT, drop: Math.max(0, L.peak - this.pos.y), roll: this.roll, yaw: this.yaw, tuck: L.tuck, star: L.star, dive: L.dive, tilt, jumped: L.jumped, impact: -v.y, depth: this.depth };
    this.tuck = this.star = this.dive = 0; this.stumbleT = 0;
    if (wet) { this.mode = 'swim'; this.modeT = 0; this.startSide = 0; this.vel = V(v.x * .35, v.y * .45, v.z * .35); this.roll = this.yaw = this.rollV = this.yawV = 0; return this.emit('splash', data); }
    if (inTramp(this.pos.x, this.pos.z) && tilt < 1.0 && off < 1.2) {                 // the trampoline gives it back, more if you jump with it
      const up = Math.min(9, -v.y * (inp.load ? .98 : .70) + (inp.load ? 1.6 : 0)); data.tramp = true; this.emit('hopland', data); if (up > 2.4) { this.emit('boing', { up }); this.held = !!inp.load; return this.startLeap(up, inp, true); }
      this.mode = 'walk'; this.modeT = 0; this.roll = this.yaw = this.rollV = this.yawV = 0; this.pos.y = this.gy + STAND; return; }
    if (tilt > 1.0 || off > 1.2) { this.emit('tumble', data); this.roll = wrapPi(this.roll); return this.crash('Fell over'); }
    this.mode = 'walk'; this.modeT = 0; this.roll = this.yaw = this.rollV = this.yawV = 0; this.pos.y = this.gy + STAND; this.emit('hopland', data);
  }
  // ---- without the gear: kite landed and board on the sand. You run, jump, swim and climb with your hands free
  // straight into the kite shop, with the kite landed outside
  visit() {
    const s = shopAt(this.pos.z), x = s.x - SHOP.deep - 9, z = s.z - 1; this.act = this.push = this.board = null; this.unhooked = false; this.mode = 'walk'; this.modeT = this.walkV = 0; this.vel = V(); this.roll = this.yaw = this.rollV = this.yawV = 0; this.gear = { x, z, y: ground(x, z), h: 1.9, kx: x + 2, kz: z + 9, ky: ground(x + 2, z + 9) };
    this.pos = V(s.x + .55, s.y + STAND, s.z + 1.05); this.heading = this.course = 0;
  }
  toggleGear() {
    if (this.mode !== 'walk') return null; if (this.gear) { if (Math.hypot(this.gear.x - this.pos.x, this.gear.z - this.pos.z) > 3.4) return 'far'; this.gear = null; this.kite.reset(this.pos, 0, this.kite.L); this.park = 0; this.sheet = .1; this.emit('gear', { down: false }); return 'up'; }
    if (this.onDeck || this.depth > -.12) return 'sand'; const f = this.fwd, q = this.act?.spot, x = q ? q.x : this.pos.x + f.x * .35 - f.z * -.75, z = q ? q.z : this.pos.z + f.z * .35 - f.x * .75, s = shopAt(z); let kz = this.pos.z + (f.z >= 0 ? -1 : 1) * 1.5; const kx = this.pos.x + 7.5; if (inShop(kx, kz, 3.6)) kz = s.z + SHOP.wide + 4.4; this.gear = { x, z, y: ground(x, z), h: q ? q.h : this.heading + .4, kx, kz, ky: ground(kx, kz) }; this.emit('gear', { down: true }); return 'down';
  }
  tickFree(dt, inp) {
    this.t += dt; this.modeT += dt; const k = this.kite, m = this.mode; k.tension = 0; k.vel = V(); k.down = false; k.yawRate = 0; k.n = V(.2, .98, 0); k.pos = mad(this.pos, k.n, k.L); this.steer = this.load = this.stumbleT = 0; this.sheet = 0; this.up = V(0, 1, 0); this.absorb = 0; this.g = 1; this.edge = .3;
    this.waves.at(this.pos.x, this.pos.z, this.t, this.surf); const s = this.surf; this.gy = nearLand(this.pos.x, this.pos.z) ? ground(this.pos.x, this.pos.z) : -9; const dk = deck(this.pos.x, this.pos.z); this.onDeck = dk > -9 && this.pos.y - STAND > dk - .55; if (this.onDeck) this.gy = dk; this.depth = s.y - this.gy; if (this.depth < 0) { s.y = this.gy; s.vx = s.vy = s.vz = 0; s.n = V(0, 1, 0); }
    if (this.push) { this.pos.x += this.push.x * dt; this.pos.z += this.push.z * dt; this.push = mul(this.push, Math.exp(-dt * 7)); if (len(this.push) < .1) this.push = null; }
    if (m === 'leap') this.inLeap(inp, dt); else if (m === 'walk') { this.onFoot(inp, dt); if (this.mode === 'walk' && this.depth > .95) { this.mode = 'swim'; this.modeT = 0; } }
    else if (m === 'swim') this.swimFree(inp, dt); else if (m === 'climb') this.climbing(dt);
    else if (m === 'crash') { this.vel = mul(this.vel, Math.exp(-dt * 4)); this.pos = V(this.pos.x + this.vel.x * dt, approach(this.pos.y, this.gy + STAND, 8, dt), this.pos.z + this.vel.z * dt); this.walkV = 0; if (this.modeT > 2.6) { this.mode = this.depth > .6 ? 'swim' : 'walk'; this.modeT = 0; } }
    else { this.mode = 'walk'; this.modeT = 0; }
  }
  swimFree(inp, dt) {
    const go = inp.edge < -.2 ? 1.55 : inp.edge > .2 ? -.5 : 0; this.walkV = approach(this.walkV > 2 ? 2 : this.walkV, go, 2.2, dt); this.carve = approach(this.carve, inp.turn * 1.7, 6, dt); this.heading = wrapPi(this.heading + this.carve * dt); const f = this.fwd, x = this.pos.x + (f.x * this.walkV + this.vel.x * .35 * Math.exp(-this.modeT * 3)) * dt, z = this.pos.z + (f.z * this.walkV + this.vel.z * .35 * Math.exp(-this.modeT * 3)) * dt, dk = deck(x, z), rocks = dk > -9 && z - pierAt(z) < -80;
    const y = this.surf.y - .10 - .75 * Math.exp(-this.modeT * 2.2) * Math.sin(Math.min(Math.PI, this.modeT * 3)); this.vel = V(f.x * this.walkV, (y - this.pos.y) * 6, f.z * this.walkV); this.pos.y = approach(this.pos.y, y, 7, dt); this.clear = this.height = 0;
    if (rocks) { if (dk < 1.3 && this.modeT > .8) { this.pos = V(x, dk + STAND, z); this.mode = 'walk'; this.modeT = 0; } } else { this.pos.x = x; this.pos.z = z; } if (this.depth < .7 && this.modeT > .3) { this.mode = 'walk'; this.modeT = 0; }
  }
  // the ladder at the end of the jetty
  get ladder() { const c = pierAt(this.pos.z), x = shoreLine(c) - 29, z = c - PIER.half - .60; return this.mode === 'swim' && this.gear && Math.hypot(x - this.pos.x, z - this.pos.z) < 3.2 ? { x, z, c } : null; }
  startClimb() { const l = this.ladder; if (!l) return false; this.mode = 'climb'; this.modeT = 0; this.at = l; this.overT = 0; this.walkV = 0; return true; }
// up hand over hand with a pull and a rest in every step, and at the top one leg after the other onto the deck
  climbing(dt) {
    const l = this.at, top = PIER.high + STAND, edge = PIER.high + .10; this.heading = wrapPi(this.heading + wrapPi(Math.PI / 2 - this.heading) * (1 - Math.exp(-dt * 6))); this.walkV = 0; if (this.overT) { const u = this.overT = Math.min(1, this.overT + dt / 1.5); this.pos = V(l.x, lerp(edge, top, smooth(.02, .78, u)), lerp(l.z, l.c - PIER.half + .45, smooth(.12, .98, u))); this.vel = V(); if (u >= 1) { this.mode = 'walk'; this.modeT = 0; this.overT = 0; this.emit('climbed'); } return; }
    this.pos.x = approach(this.pos.x, l.x, 7, dt); this.pos.z = approach(this.pos.z, l.z, 7, dt); const v = this.modeT < .35 ? 0 : .80 + .42 * Math.sin(this.pos.y / .33 * TAU); this.pos.y += v * dt; this.vel = V(0, v, 0); if (this.pos.y > edge) this.overT = 1e-6;
  }
  stepOff() {
    if (this.board) { this.board = null; this.emit('boardback', { beach: true }); } this.unhooked = false;
    this.walkV = Math.min(5, this.speed * .5); this.mode = 'walk'; this.modeT = 0; this.roll = this.yaw = this.rollV = this.yawV = 0; this.load = this.boardOff = 0; this.grab = null; this.edge = .3; this.stumbleT = 0; this.emit('beach');
  }
  // ---- the board has come off. It floats, the wind and the waves push it, and you drag yourself to it behind the kite
  loseBoard(v) {
    const sp = Math.hypot(v.x, v.z) || 1, kick = this.opt.pro ? 3.5 + .35 * Math.min(10, sp) : 3.2; this.board = { x: this.pos.x - .8, z: this.pos.z, y: this.pos.y, vx: -Math.abs(v.x) / sp * kick - 1.6, vz: -v.z / sp * kick * .7, d: 0, spin: 1.5 }; this.boardT = this.boardWas = this.t; this.emit('boardlost');
  }
  floating(inp, dt) {
    const b = this.board, w = this.wind.at(V(b.x, 1, b.z), this.t), s = this.waves.at(b.x, b.z, this.t), q = 1 - Math.exp(-dt * 1.2), t = this.t - this.boardT, help = this.opt.help; let ux = .030 * w.x + .25 * s.vx, uz = .030 * w.z + .25 * s.vz; b.d = Math.hypot(b.x - this.pos.x, b.z - this.pos.z);
    // after a while it starts to come to you, and Space brings it back at once
    if (help && t > help) { const k = Math.min(1, (t - help) / 3) * 4.2 / Math.max(b.d, .5); ux += (this.pos.x - b.x) * k + this.vel.x; uz += (this.pos.z - b.z) * k + this.vel.z; }
    b.vx += (ux - b.vx) * q; b.vz += (uz - b.vz) * q; b.x += b.vx * dt; b.z += b.vz * dt; b.y = s.y; b.spin *= Math.exp(-dt * .5); b.a = (b.a || 0) + b.spin * dt;
    if (inp.load && !this.callHeld && t > (this.opt.pro ? 20 : .8)) return this.gotBoard('called'); this.callHeld = !!inp.load;
    if (this.mode === 'swim' && t > 1 && (b.d < 1.3 || b.d < 3 && (inp.grabF || inp.grabB)) || help && t > help + 6) this.gotBoard('reached');
  }
  gotBoard(how) { this.board = null; if (this.mode === 'swim') this.modeT = Math.min(this.modeT, .3); this.startSide = 0; this.emit('boardback', { how, secs: this.t - this.boardT }); }
  // your body is the hull and the arm in the water is the fin: easy to slide along, hard to push sideways
  dragForces(F, s, inp, dt) {
    const depth = s.y + .1 - this.pos.y, wet = clamp(depth * 2 + 1, 0, 1), b = this.board; F.y += M * clamp(depth * 45 + 9.81, 0, 40) - M * 5 * (this.vel.y - s.vy) * (depth > -.6 ? 1 : 0);
    const side = Math.abs(this.kite.clock) > .12 ? Math.sign(this.kite.clock) : this.dragSide || 1, go = dot(this.vel, this.fwd); this.dragSide = side;
    const e = inp.edge || (this.opt.pro ? 0 : clamp((this.pos.x - b.x) * .5, -1, 1)); this.fin = approach(this.fin || 0, e > .2 ? 1 : 0, 5, dt);   // Rookie: you reach for the board by yourself
    // S puts the arm down and climbs, W lets it run, A and D fine-tune. Sliding backwards you bear off first
    const up = lerp(-.7, e > .2 ? .78 : e < -.2 ? -1.2 : .2, smooth(-.1, .7, go)) + inp.turn * side * .35; this.heading = wrapPi(this.heading + clamp(wrapPi(side * (Math.PI / 2 + up) - this.heading) * 3, -2.2, 2.2) * dt);
    const f = this.fwd, r = V(-f.z, 0, f.x), vf = dot(this.vel, f), vr = dot(this.vel, r), fin = e < -.2 ? ARM0 : ARM; F = mad(F, f, -wet * (HULL * Math.abs(vf) + 30) * vf); return mad(F, r, -wet * (fin * Math.abs(vr) + 60) * vr);
  }
  // does the board stay on your feet in this fall?
  comesOff(why, d) {
    const o = this.opt; if (o.board === 'off' || this.depth < 1.2 || why === 'Fell over') return false; if (o.board === 'some' && ((d.jump?.peak || 0) < 2 || this.landed < 3 || this.t - this.boardWas < 90)) return false;
    const k = this.bd.keep / 1.2; return this.boardOff > .35 || /^Hit/.test(why) || (d.impact || 0) > (o.pro ? 8.8 : 11) * 1.35 * k || (d.tilt || 0) > 1.7 * k || (d.yawE || 0) > 1.1 * k && this.speed > 9;
  }
  waterForces(F, s, dt) {
    const depth = s.y + .1 - this.pos.y;
    F.y += M * clamp(depth * 45 + 9.81, 0, 40) - M * 5 * (this.vel.y - s.vy) * (depth > -.6 ? 1 : 0);
    if (depth > -.6) { const c = this.mode === 'crash' ? 2.6 : .9; F.x -= M * c * this.vel.x; F.z -= M * c * this.vel.z; }
    return F;
  }

  contacts(inp, dt) {
    let hit = (this.mode === 'ride' || this.mode === 'air') && !this.onDeck && solid(this.pos.x, this.pos.z); if (!hit && this.mode === 'air' && steel(this.pos.x, this.pos.y + .8, this.pos.z)) hit = { h: 99, name: 'bridge' };
    if (hit && (this.mode === 'ride' || this.pos.y - STAND < hit.h - .15)) { const s = this.safe || this.pos, fly = this.mode === 'air'; this.pos.x = s.x - (fly ? 0 : .8); this.pos.z = s.z; this.vel.x = -1; this.vel.z *= -.3; this.crash('Hit the ' + hit.name, fly ? { jump: this.jump, air: this.t - this.airStart.t, dist: 0, impact: 0, tilt: 0, yawE: 0, quality: 0, side: this.airStart.side, startSide: this.airStart.side, roll: this.roll, yaw: this.yaw } : {}); } else if (this.mode === 'ride' || this.mode === 'air') this.safe = { x: this.pos.x, z: this.pos.z };
    if (this.mode === 'crash' && this.modeT === 0) return;
    if (this.mode === 'ride' && this.depth < .2) this.stepOff();
    else if (this.mode === 'walk') { if (this.depth > .9) { this.mode = 'swim'; this.modeT = 0; this.startSide = 0; this.emit('wade'); } }
    else if (this.mode === 'ride') {
      const rise = this.surfRise(this.swell), big = this.swell.y > .62 * this.waves.size && rise < this.riseWas - .02 && this.riseMax > BIG && this.t - this.hopT > 9 && this.speed > 7 && !inp.load;
      this.riseMax = Math.max(rise, (this.riseMax || 0) - dt * 4); this.riseWas = rise;
      if (this.free && this.clear > KNEE + .06) { this.why = 'kite'; this.takeoff(0); }
      else if (big) { this.why = 'wave'; this.hopT = this.t; this.vel.y = Math.min(2.0, .9 + this.riseMax * .4); this.pos.y = Math.max(this.pos.y, this.surf.y + STAND + .05); this.takeoff(0); }
      else if (!this.free) {                                        // knees at full stretch or fully bent: the body goes where the board goes
        const lo = this.surf.y + STAND - KNEE, hi = this.surf.y + STAND + KNEE, vy = this.surfRise(this.surf);
        if (this.pos.y > hi) { this.pos.y = hi; this.vel.y = Math.min(this.vel.y, vy); } else if (this.pos.y < lo) { this.pos.y = lo; this.vel.y = Math.max(this.vel.y, vy * .6); }
        this.clear = this.height = 0;
      }
      const k = this.kite.n.z, fz = this.fwd.z;
      // slide to a stop with the kite on the other side and the board heads off the other way
      if (dot(this.vel, this.fwd) < 2.6 && k * fz < -.12 && Math.abs(k) > .2 && (this.opt.pro || this.t - (this.turnT ?? -9) > 5 || this.t - (this.steerT ?? -9) < .3)) {
        this.heading = wrapPi(-this.heading); this.course = Math.sign(this.heading) * (Math.PI / 2 + .12); this.stance *= -1; this.stanceT = 0; this.vel.z *= .3; this.turnT = this.t; this.emit('transition');
      }
      // too slow to plane and not enough kite to hold you up: the board goes under
      const held = this.kite.tension * this.kite.n.y / (M * G), f = this.fwd, along = Math.abs(dot(this.vel, f)), across = Math.abs(this.vel.x * f.z - this.vel.z * f.x), under = smooth(3 * this.bd.sink, 1.4 * this.bd.sink, Math.max(along, across * .55)) * smooth(.75, .3, held);
      this.stallT = clamp((this.stallT || 0) + (under > .02 ? under : -2) * dt, 0, 9); if (this.modeT < .3) this.stallT = 0;
      if (this.stallT > (this.opt.pro ? 1.6 : 2.4)) { this.stallT = 0; this.mode = 'swim'; this.modeT = 0; this.emit('sink'); }
    } else if (this.mode === 'air') { if (this.clear <= 0 && this.modeT > .08) this.land(inp); }
    else if (this.mode === 'crash') { if (this.modeT > 1.7) { this.mode = 'swim'; this.modeT = 0; } }
    else if (this.mode === 'swim' && this.depth < .55) this.stepOff();
    else if (this.mode === 'swim' && !this.kite.down && this.modeT > .6 && !this.board) {
      // water start: dive the kite to one side and it pulls you up onto the board
      if (!this.startSide || this.modeT < .7) this.startSide = inp.turn ? Math.sign(inp.turn) * -1 : this.openSide(this.kite.clock > 0 ? 1 : -1);
      this.park = this.startSide * .95;
      if (this.modeT > 1.5 && Math.abs(this.kite.clock) > .5 && this.room(Math.sign(this.kite.clock)) > 7) {   // until the way is clear the kite just drags you along
        const sd = Math.sign(this.kite.clock); this.heading = sd * (Math.PI / 2 - .25); this.mode = 'ride'; this.modeT = 0; this.roll = this.yaw = 0; this.boardOff = 0; this.course = sd * (Math.PI / 2 + .08);
        this.vel = V(3.4, .5, sd * 5); if (this.depth < 4) { this.heading = sd * (Math.PI / 2 + .3); this.course = sd * (Math.PI / 2 + .42); this.vel = V(-1, .5, sd * 6); }   // off the beach you have to go upwind from the first metre
        this.pos.y = this.surf.y + STAND - .15; this.absorb = .8; this.startSide = 0; this.emit('waterstart');
      }
    }
  }
  land(inp) {
    const pro = this.opt.pro, vh = this.speed, impact = Math.max(0, this.surfRise(this.surf) - this.vel.y);
    const tilt = Math.abs(wrapPi(this.roll)), dir = Math.atan2(this.vel.z, this.vel.x);
    let yawE = Math.abs(wrapPi(this.heading + this.yaw - dir)); yawE = Math.min(yawE, Math.PI - yawE); if (vh < 3) yawE *= vh / 3;
    const soft = inp.load ? 1.5 : 0, lim = (pro ? 8.8 : 11) + soft + this.bd.land + this.hn.land;
    const tiny = this.t - this.airStart.t < .5 || this.jump.peak < 1.3;
    let why = null;
    if (this.pass) { why = 'Dropped the bar'; if (this.unhooked) this.flag = true; } else if (this.boardOff > .35) why = 'Board still off';
    else if (!tiny && tilt > (pro ? .72 : 1.15)) why = this.roll * Math.sign(this.roll) % TAU < Math.PI ? 'Over-rotated' : 'Under-rotated';
    else if (yawE > (pro ? .7 : 1.0) && !tiny) why = 'Landed sideways';
    else if (impact > lim) why = 'Landed too hard';
    const q = clamp(1 - .5 * smooth(3.5, lim, impact) - .3 * tilt / 1.1 - .2 * yawE, 0, 1);
    const flips = Math.abs(Math.round(this.yaw / Math.PI)) % 2;
    const data = { impact, tilt, yawE, quality: q, air: this.t - this.airStart.t, dist: Math.hypot(this.pos.x - this.airStart.pos.x, this.pos.z - this.airStart.pos.z), side: Math.abs(this.vel.z) > 4.5 && this.vel.z * this.kite.clock > 0 ? Math.sign(this.vel.z) : this.airStart.side, why, jump: this.jump, startSide: this.airStart.side, roll: this.roll, yaw: this.yaw, loopLeft: Math.abs(this.jump.acc) > 3.6 ? Math.sign(this.jump.acc) : 0 };
    this.grab = null; this.oneFoot = false; this.slide = 0;
    // a near miss is a stumble, not a swim: you lose speed and points but stay on the board
    const miss = Math.max(tilt / (pro ? .72 : 1.15), yawE / (pro ? .7 : 1.0), impact / lim), stumble = !!why && !this.pass && this.boardOff <= .35 && miss < (pro ? 1.15 : 1.4);
    if (why && !stumble) return this.crash(why, data);
    if (stumble) { data.why = null; data.stumble = why; data.quality = .05; this.vel.x *= .62; this.vel.z *= .62; this.stumbleT = 1; }
    this.mode = 'ride'; this.modeT = 0; this.heading = vh > 1.5 ? dir : this.heading; if (this.vel.z * this.airStart.side < -2) this.turnT = this.t; { const sd = Math.sign(this.heading) || 1; this.course = pro ? this.heading : sd * (Math.PI / 2 + .1); }
    if (flips) { this.stance *= -1; }
    this.roll = this.yaw = this.rollV = this.yawV = 0; this.load = 0; this.boardOff = 0;
    this.absorb = clamp(impact / 8, .1, 1); const keep = 1 - .035 * impact; this.vel.x *= keep; this.vel.z *= keep;
    data.flat = lagoon(this.pos.x, this.pos.z) > .6; this.vel.y *= .45; this.edge = .3; this.landed++; this.emit('land', data);
  }
  // starting next to the jetty or the rocks: go the way that is free
  room(side) { for (let k = 0; k <= 40; k++) for (const x of [-6, 0, 5]) if (solid(this.pos.x + x, this.pos.z + side * k)) return k; return 99; }
  openSide(side) { const a = this.room(side); return a < 40 && this.room(-side) > a ? -side : side; }
  crash(why, data = {}) {
    if (!this.board && this.comesOff(why, data)) this.loseBoard(this.vel); this.unhooked = false;
    this.pass = 0; this.mode = 'crash'; this.modeT = 0; this.vel = mul(this.vel, .45); this.load = 0; this.boardOff = 0; this.emit('crash', { ...data, why }); }

  // the kite or its lines against the bridge: they catch and it comes down on the side you are on
  snag() {
    const k = this.kite, a = -toBridge(this.pos.z), b = a + k.pos.z - this.pos.z; let p = null; if (a * b < 0) { const u = a / (a - b); p = lerpV(this.pos, k.pos, u); } else if (Math.abs(b) < 4.4) p = k.pos; if (!p || !steel(p.x, p.y, p.z)) return;
    k.down = true; k.downT = 0; k.downSide = Math.sign(a) || 1; k.vel = V(); this.emit('kitedown'); const air = this.mode === 'air'; if (air || this.mode === 'ride') { this.vel.z *= -.2; this.crash('Kite caught the bridge', air ? { jump: this.jump, air: this.t - this.airStart.t, dist: 0, impact: 0, tilt: 0, yawE: 0, quality: 0, side: this.airStart.side, startSide: this.airStart.side, roll: this.roll, yaw: this.yaw } : {}); }
  }
  under(p) { return p.x < 330 ? 0 : Math.max(0, ground(p.x, p.z)); }   // what the kite would land on: water or sand
  kiteOnWater(dt, inp) {
    const k = this.kite;
    if (SPOT.bridge && !k.down) this.snag();
    if (!k.down) {
      const wy = k.pos.y - this.under(k.pos); if (wy < .7) { k.down = true; k.downT = 0; k.downSide = Math.sign(k.clock) || 1; k.vel = V(); this.emit('kitedown'); if (this.mode === 'ride') { this.mode = 'swim'; this.modeT = 0; } }
      return;
    }
    k.downT += dt; k.tension = 0; const wy = this.under(k.pos); if (this.mode === 'ride' && k.downT > .2) { this.mode = 'swim'; this.modeT = 0; }
    // it drifts to the edge of the window; hold the bar over (or wait, on Rookie) and it lifts off again
    const goal = add(this.pos, mul(norm(V(.55, 0, k.downSide)), k.L * .97)); k.pos = lerpV(k.pos, V(goal.x, wy + .6, goal.z), 1 - Math.exp(-dt * .9));
    k.n = norm(sub(k.pos, this.pos)); k.h = norm(lerpV(k.h, V(-.4, .75, 0), dt * 2)); k.pull = (k.pull || 0) + (Math.abs(inp.steer) > .5 || !this.opt.pro ? dt : -dt * .5);
    if (k.downT > k.spec.wake && k.pull > k.spec.pullT) { const sd = k.downSide; k.pull = 0; k.reset(this.pos, sd * 1.32, k.L); k.vel = V(this.vel.x, 4, this.vel.z); this.park = sd * .9; this.emit('relaunch'); }
  }
}
