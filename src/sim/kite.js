// A tethered wing. n = unit vector from the rider to the kite, h = the way the leading edge points (always
// perpendicular to n). Forces come from apparent wind, so a kite that moves pulls far harder than one that is parked.
import { V, add, sub, mul, mad, dot, cross, len, norm, perp, clamp, smooth, rotate } from './vec.js';
const RHO = 1.225;
export class Kite {
  constructor(size = 9) { this.resize(size); this.reset(V(0, 1, 0), -.75); }
  resize(size) {
    this.size = size; this.area = size * .80;                       // projected area
    this.mass = 2.0 + size * .16; this.inertia = this.mass + size * .32;   // plus the air it carries along
    this.turn = .212 * Math.pow(9 / size, .55);                     // small kites turn faster
  }
  reset(rider, clock, L = 24) {
    this.L = L; this.n = norm(V(.34, Math.cos(clock), Math.sin(clock)));
    this.pos = mad(rider, this.n, L); this.vel = V(); this.h = norm(perp(V(-1, .25, 0), this.n));
    this.down = false; this.downT = 0; this.tension = 0; this.airspeed = 0; this.alpha = .1; this.cl = 0; this.yawRate = 0; this.steer = 0; this.stall = 0; this.slack = 0; this.nose = 0;
  }
  // clock angle in radians: 0 = twelve o'clock, + = towards three, seen by the rider facing downwind
  get clock() { return Math.atan2(this.n.z, this.n.y); }
  get elevation() { return Math.asin(clamp(this.n.y, -1, 1)); }
  // aerodynamic force on the wing in newtons, and steering of the heading
  aero(wind, steer, sheet, dt, hands = sheet) {                    // hands: how much steering is left when the rider spills power
    const n = this.n, h = this.h, va = sub(wind, this.vel), s = cross(n, h);
    const u = -dot(va, h), w = dot(va, n), side = dot(va, s);
    const v2 = u * u + w * w, v = Math.sqrt(v2) + 1e-6, flow = Math.atan2(w, u);
    // bar in = trailing edge pulled = more angle of attack
    const alpha = flow + (-.17 + .235 * sheet);
    // stalled: let the bar out and the back lines go slack, the nose drops into the wind and the wing flies again. Bar in, it only frees itself slowly
    this.nose = clamp((this.nose || 0) + (alpha > .6 ? dt * (sheet < .55 ? 3.2 : .12) : -dt * 2.5), 0, 1);
    const a = clamp(alpha > .25 ? alpha + (.2 - alpha) * smooth(0, 1, this.nose) : alpha, -.6, 1.7);
    let cl = a < .27 ? 4.1 * a : 1.107 - 1.15 * (a - .27); cl = clamp(cl, -.25, 1.107);
    if (a > 1.0) cl *= clamp(1 - (a - 1) * 1.2, .1, 1);
    let cd = .062 + .105 * cl * cl + 1.25 * Math.pow(Math.max(0, a - .27), 1.5);
    this.stall = smooth(.34, .62, a);
    const q = .5 * RHO * this.area, L = q * v2 * cl, D = q * v2 * Math.min(cd, 1.5);
    let F = V();
    F = mad(F, n, (L * u + D * w) / v); F = mad(F, h, (L * w - D * u) / v);
    F = mad(F, s, .5 * RHO * this.area * 2.4 * Math.hypot(v, side) * side); // the curved tips resist sliding sideways
    // fully stalled for a moment: the nose falls through, points back up the window and the wing starts flying again
    this.stallT = a > .85 ? (this.stallT || 0) + dt : Math.max(0, (this.stallT || 0) - dt * 3);
    if (this.nose > .15) this.h = norm(perp(mad(this.h, norm(perp(V(-.35, 1, 0), n)), dt * 6 * this.nose), n));   // and it comes out of it pointing up, not at the water
    if (this.stallT > .45) { const up = norm(perp(V(-.35, 1, 0), n)); this.h = norm(perp(mad(h, up, dt * 5), n)); F = mad(F, this.h, this.inertia * 24 * clamp(this.stallT - .45, 0, .5) * 2); }
    const slackLoss = 1 - this.slack;
    const eff = clamp(u, 0, 60) * (.45 + .55 * hands) * (1 - .6 * this.stall) * slackLoss;
    const target = this.turn * steer * eff - .02 * side * slackLoss;       // bar input, plus the nose swinging into the airflow
    this.yawRate += (target - this.yawRate) * (1 - Math.exp(-dt * 11));
    this.alpha = alpha; this.airspeed = v; this.cl = cl; this.steer = steer; this.flowU = u;
    return F;
  }
  updateFrame(harness, dt) {
    const d = sub(this.pos, harness); this.dist = len(d); this.n = norm(d, this.n);
    this.h = norm(perp(rotate(this.h, this.n, this.yawRate * dt), this.n), this.h);
  }
}
export { add, mul };
