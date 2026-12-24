// Watches every turn from one tack to the other: how far downwind it cost, and whether you rode away or sank.
// It starts where the kite begins to come across and ends once you are riding the other way without losing more ground.
export class TurnWatch {
  constructor() { this.reset(); }
  reset() { this.side = 0; this.sure = 0; this.mark = null; this.on = false; this.going = 0; this.jumped = false; this.round = 0; this.lifted = false; }
  step(s, dt) {
    const k = s.kite, m = s.mode;
    if (m === 'walk' || m === 'leap') return this.reset();
    if (!this.on) {
      if (m !== 'ride' && m !== 'air') return this.reset();
      const vz = s.vel.z, sd = Math.sign(vz) || 1;
      if (m === 'ride' && Math.abs(vz) > 3 && k.clock * sd > 0) {                 // riding along with the kite on your side
        if (sd !== this.side) { this.side = sd; this.sure = 0; this.mark = null; } this.sure += dt;
        const rate = (k.clock - (this.was ?? k.clock)) / dt * sd;                  // below zero: the kite is on its way over
        if (this.sure > 1 && (k.clock * sd > .95 || rate > -.25 || !this.mark)) this.mark = { x: s.pos.x, z: s.pos.z, t: s.t };
      }
      this.was = k.clock;
      if (this.mark && (k.clock * this.side < -.12 || vz * this.side < -1.5)) { this.on = true; this.going = this.round = 0; this.jumped = m === 'air'; }
      return;
    }
    this.was = k.clock; if (m === 'air' && s.clear > .8) { this.jumped = true; this.lifted = s.why !== 'pop'; }
    const back = -s.vel.z * this.side, end = (ok, why = '') => { s.emit('turn', { ok, why, down: s.pos.x - this.mark.x, secs: s.t - this.mark.t, jumped: this.jumped, meant: !this.jumped || this.round > .3 || this.lifted, side: -this.side }); this.reset(); };
    if (m === 'swim' || m === 'crash') return end(false, m === 'crash' ? 'Crashed' : k.down ? 'Kite in the water' : 'Sank');
    if (m === 'ride' && back > 2) this.round += dt;
    if (m === 'ride' && back < -3 && k.clock * this.side > .1) { if (this.round > .3) return end(false, 'Swung back'); this.on = false; this.jumped = false; return; }   // back on the old side: a failed turn if you were already round, otherwise you only moved the kite
    this.going = m === 'ride' && back > 4.5 ? this.going + dt : 0;
    if (this.going > .5 && (s.vel.x < .25 * back || this.going > 3)) end(true);
  }
}
