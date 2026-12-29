// The lesson, in the order a kite school teaches it: kite, power, course, upwind, turn, pop, jump, roll, loop.
// Each step watches what you actually do and moves on when you have done it.
const soft = S => S.cue ? `Coming down. Kite ${S.cue < 0 ? 'left' : 'right'}, and hold [Space] to land soft.` : S.vel.y < -1.5 && S.clear < 4 ? 'Hold [Space] to land soft.' : '';
const send = S => S.clock > 0 ? 'left' : 'right', land = (h, t) => (e, r) => e.type === 'land' && r && r.height > h && (!t || r.tags.some(x => t.test(x)));
export class Tutorial {
  constructor(hud, sound, target, from = 0) { this.i0 = from; this.hud = hud; this.sound = sound; this.target = target; this.i = 0; this.t = 0; this.a = {}; this.done = false; this.dir = 'left';
    const aim = S => { if (S.mode === 'ride' && S.load < .05) this.dir = send(S); return S.mode === 'air'; };
    this.steps = [
      { text: () => 'You are riding. Your mouse is the bar: move it left and right and watch the kite follow.', test: (S, i, dt) => { const a = this.a; if (i.steer < -.25) a.l = (a.l || 0) + dt; if (i.steer > .25) a.r = (a.r || 0) + dt; return a.l > .15 && a.r > .15; } },
      { text: () => 'Pull the mouse towards you for power. Push it away to let the power out.', test: (S, i) => { if (i.sheet > .82) this.a.in = 1; if (i.sheet < .2) this.a.out = 1; return this.a.in && this.a.out; } },
      { text: () => 'Turn the board with [A] and [D]. Let go and it stays on that course.', test: (S, i, dt) => { const a = this.a; if (S.mode === 'ride' && Math.abs(i.turn) > .5) a.t = (a.t || 0) + dt; if (a.t > .3 && !i.turn && S.mode === 'ride') a.h = (a.h || 0) + dt; return a.h > 1.6; } },
      { start: S => { const d = Math.sign(S.vel.z) || 1; this.b = { x: S.pos.x - 25, z: S.pos.z + d * 110 }; this.target(this.b); }, text: S => `The wind comes from the top of your map. Hold [S] to edge upwind until you are level with the yellow buoy${S.pos.x - this.b.x > 5 ? `: ${Math.ceil((S.pos.x - this.b.x) / 5) * 5} m to go` : ''}.`, test: S => S.pos.x < this.b.x + 2, end: () => this.target(null) },
      { start: S => { this.a.s = Math.sign(S.vel.z) || 1; this.dir = send(S); }, text: S => S.vel.z * this.a.s < 2 ? 'Good. Keep the kite on that side and you ride back the other way.' : `Now turn round. Move the mouse a little to the ${this.dir}: the kite goes over 12, the board stops, and you head back.`, test: (S, i, dt) => { if (S.mode === 'ride' && S.vel.z * this.a.s < -4) this.a.g = (this.a.g || 0) + dt; return this.a.g > .8; } },
      { text: () => 'Your first pop. Hold [Space], then let go: the board springs off the water.', ev: (e, r) => { if (e.type === 'land' && r && e.jump.peak > .5) return true; } },
      { text: S => aim(S) ? soft(S) || 'You are flying. Mouse back to the middle and float.' : `Now with the kite. Hold [Space] and [S], swing the mouse hard ${this.dir}, and let go of both just before the kite reaches 12.`, ev: land(4) },
      { text: S => aim(S) ? soft(S) || 'Tap and hold [S] now for a back roll. Let go and you finish the turn.' : 'Jump like that again, then hold [S] in the air for a back roll.', ev: land(1, /roll/i) },
      { text: S => aim(S) ? soft(S) || 'Hold the mouse hard over and keep it there until the kite has gone all the way round.' : 'Last one, a kiteloop. Jump high, then hold the mouse hard to one side.', ev: land(1, /loop/i) },
    ]; this.i = Math.min(this.i0, this.steps.length - 1); }
  // until the first pop the kite cannot pluck you off the water by surprise
  get school() { return !this.done && this.i < 5; }
  next() { this.steps[this.i].end?.(); this.i++; this.t = 0; this.a = {}; this.b0 = false; this.sound.tone(660, .35, .05); this.sound.tone(880, .5, .05, .09); if (this.i >= this.steps.length) { this.done = true; this.hud.hint('That is all you need. You are free to ride. Your next goal is up on the right.', ''); setTimeout(() => this.hud.hint(''), 8000); this.over?.(); } }
  frame(S, inp, dt) {
    if (this.done) return; const s = this.steps[this.i]; if (!this.b0) { if (s.start && S.mode !== 'ride') return; this.b0 = true; s.start?.(S); } this.t += dt;
    this.hud.hint(S.mode === 'walk' ? 'You reached the beach. Turn with [A] and [D], walk with [W], and go back into the water to carry on.' : s.text(S), `${this.i + 1} of ${this.steps.length}${this.t > 40 ? '. [N] skips this step' : ''}`); if (s.test && s.test(S, inp, dt) && this.t > 1) this.next();
  }
  event(e, r) { if (!this.done && this.b0 && this.steps[this.i].ev?.(e, r)) this.next(); }
}
// Free ride on Rookie: one short tip, only when something goes wrong, and not the same one again for a while.
export class Tips {
  constructor(hud) { this.hud = hud; this.seen = {}; this.until = 0; this.low = 0; this.slow = 0; this.ref = null; }
  say(S, id, t, secs = 6, again = 45) { if (S.t < (this.seen[id] || -1)) return; this.seen[id] = S.t + again; this.until = S.t + secs; this.hud.hint(t); }
  frame(S, m, dt) {
    if (this.until && S.t > this.until) { this.until = 0; this.hud.hint(''); } if (this.until) return;
    if (S.mode === 'walk') return this.say(S, 'walk', 'On the sand. Run with [W], turn with [A] and [D], jump with [Space]. [G] puts your gear down, [E] talks to people.', 8, 90);
    if (S.mode !== 'ride') return;
    const dir = send(S), near = m.beach < 130 && S.vel.x > .5;
    if (near) return this.say(S, 'beach', 'Beach ahead. Hold [S] to climb away from it, or ride onto the sand and have a look round.', 6, 60);
    this.slow = S.speed < 5 && S.modeT > 2 && !S.turning ? this.slow + dt : 0; if (this.slow > 1.5) return this.say(S, 'slow', S.heading && m.angle > 15 ? 'Too close to the wind to go fast. Hold [W] for a moment to pick up speed.' : `Short of speed. Work the kite up and down on your side, and pull the mouse towards you.`);
    if (!this.ref || S.t - this.ref.t > 40) this.ref = { t: S.t, up: m.up }; if (m.up < -60 && m.up - this.ref.up < -90) { this.ref = null; return this.say(S, 'drift', `You are drifting downwind. Hold [S] to edge back up. To turn round, move the mouse gently ${dir}.`, 7); }
  }
}
