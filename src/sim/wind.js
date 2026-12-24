// Wind blows towards +X. Stronger with height, with travelling gusts and small direction shifts.
import { V } from './vec.js';
export const KNOT = 0.5144;
export class Wind {
  constructor(knots = 30, gust = 1) { this.knots = knots; this.gust = gust; }
  factor(x, z, t) {
    const u = x * .012 - t * .16, v = z * .009;
    const g = Math.sin(u + 1.3 * Math.sin(v)) * .5 + Math.sin(u * 2.3 + v * 1.7 + 1.1) * .3 + Math.sin(u * 5.1 - v * 3.1 + t * .11) * .2;
    return 1 + .11 * this.gust * g;
  }
  at(p, t, out = V()) {
    const h = Math.max(p.y, 1), s = this.knots * KNOT * Math.pow(h / 10, .14) * this.factor(p.x, p.z, t);
    const a = .05 * this.gust * Math.sin(t * .13 + p.z * .003);
    out.x = s * Math.cos(a); out.y = 0; out.z = s * Math.sin(a);
    return out;
  }
}
