// Flying help. It only ever moves the bar the way a rider's hands would; it never adds forces.
import { V, dot, cross, norm, perp, clamp, smooth, mad } from './vec.js';
// Bar input that flies the kite to a clock angle and holds it there
// back: +1 or -1 when the kite was turning that way and should come back instead of going all the way round
export function holdClock(kite, clock, app, back = 0, gain = 2.6) {
  const n = kite.n, c = kite.clock;
  const along = norm(perp(V(0, -Math.sin(c), Math.cos(c)), n));      // direction of increasing clock angle
  const up = norm(perp(mad(V(0, .1, 0), app, -1), n));                 // the window edge is towards the wind you feel
  const rate = dot(kite.vel, along) / kite.L;
  const want = norm(mad(up, along, clamp((clock - c) * 2.2 - rate * .9, -1.6, 1.6)));
  let ang = Math.atan2(dot(cross(kite.h, want), n), dot(kite.h, want));
  if (back && ang * back > 1.2) ang -= back * Math.PI * 2;
  return clamp(ang * gain * .5, -1, 1);
}
// Blend player's bar with the park helper: a clear bar movement always wins.
export function assistSteer(kite, steer, target, strength, app, back = 0) {
  const w = strength * (1 - smooth(.03, .16, Math.abs(steer)));
  return w > 0 ? steer * (1 - w) + holdClock(kite, target, app, back) * w : steer;
}
