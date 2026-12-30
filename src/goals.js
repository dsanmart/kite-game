// Challenges on the beach and in the air. Each one listens to what just happened. Done ones are remembered in your browser.
import { spotId, SPOT, BAR, isleAt, shoreLine, shipWake, pierAt } from './sim/spot.js';
export const GOALS = [
  ['first', 'Five metres up', 'Land a jump of five metres'],
  ['butter', 'Like butter', 'Jump over two metres and land it clean'],
  ['grab', 'Get a grip', 'Hold Q or E in a jump until you have grabbed the board, and land it'],
  ['turnup', 'Both ways', 'Turn round and lose less than 25 metres of ground'],
  ['minute', 'A minute up', 'Ride for a minute without falling'],
  ['flips', 'Three different flips', 'Land three different flips into the water from the jetty or the platform'],
  ['platform', 'Off the top', 'Dive head first from the five metre platform. Hold F in the air'],
  ['tramp', 'Four metres up', 'Climb four metres on the trampoline. Hold Space each time you land on it'],
  ['parasol', 'Over the parasol', 'Jump clean over a parasol. The one by the trampoline is a good start'],
  ['rocks', 'Rock star', 'Run up the rocks at the end of the beach and spin off the highest one'],
  ['dune', 'Dune runner', 'Run off the steep side of the dune and land a flip'],
  ['ball', 'Keep it up', 'Join the beach ball circle and return it five times in a row'],
  ['fives', 'Everyone’s friend', 'High five five different people'],
  ['jetty', 'Clear the jetty', 'Jump over the jetty with the kite and land it'],
  ['boat', 'Ahoy', 'Jump over the anchored boat and land it'],
  ['loop', 'Send it', 'Land a megaloop'],
  ['fifteen', 'Above the masts', 'Land a jump of fifteen metres'],
  ['dragon', 'Dragon Island', 'Ride all the way downwind to the island and walk onto it', 'dakhla'],
  ['glass', 'Like glass', 'Land three jumps in a row clean, each over two metres', 'dakhla'],
  ['doctor', 'Doctor’s orders', 'Land a megaloop from more than twelve metres', 'capetown'],
  ['swell', 'Off the swell', 'Land a jump of eighteen metres', 'capetown'],
  ['eye', 'One Eye', 'Take off from the wave on the reef, go over four metres and land it', 'lemorne'],
  ['inout', 'Out and back', 'Cross the reef to the open sea and come back into the lagoon without falling', 'lemorne'],
  ['barge', 'Right of way', 'Jump over the barge, or off its wake over four metres, and land it', 'hoodriver'],
  ['under', 'Mind the bridge', 'Ride under the bridge between two pillars, with the kite low', 'hoodriver'],
];
// the ones you can do where you are
export const here = () => GOALS.filter(g => !g[3] || g[3] === spotId);
export class Goals {
  constructor(best, done) { this.best = best; best.goals ||= {}; this.done = done; this.flips = new Set(); this.met = new Set(); }
  has(id) { return !!this.best.goals[id]; }
  get count() { return here().filter(g => this.has(g[0])).length; }
  get next() { return here().find(g => !this.has(g[0])); }
  win(id) { if (this.has(id)) return; this.best.goals[id] = 1; this.done(GOALS.find(g => g[0] === id)); }
  // e: a jump on foot that just ended, r: its name, w: where it started: { d: metres from the waterline, o: along from the jetty, y: height above the sea }
  leap(e, r, w) {
    const flip = Math.abs(e.roll) > 5, spin = Math.abs(e.yaw) > 5, jetty = w.o > -2.5 && w.o < 5 && w.d < 4; if (e.water && flip && jetty && !r.flop) { this.flips.add(r.name.replace(' into the water', '')); if (this.flips.size >= 3) this.win('flips'); }
    if (e.water && e.dive > .25 && !flip && w.y > 4.4 && jetty) this.win('platform'); if (e.tramp && e.drop > 4) this.win('tramp'); if (w.o < -80 && w.y > 4.2 && (spin || flip)) this.win('rocks'); if (w.d > 42 && flip && !e.water && e.air > .7) this.win('dune');
  }
  jump(r) {
    this.clean = !r.crash && r.height > 2 && r.quality > .7 && !r.stumble ? (this.clean || 0) + 1 : 0; const mega = /mega ?loop/i.test(r.name || ''), W = this.where || {}; if (!r.crash) { if (spotId === 'dakhla' && this.clean >= 3) this.win('glass'); if (spotId === 'capetown') { if (mega && r.height > 12) this.win('doctor'); if (r.height >= 18) this.win('swell'); } if (spotId === 'lemorne' && W.reef && r.height > 4) this.win('eye'); if (spotId === 'hoodriver' && (r.over?.barge || W.wake && r.height > 4)) this.win('barge'); }
    if (r.crash) return; if (r.height >= 5) this.win('first'); if (r.height > 2 && r.quality > .7 && !r.stumble) this.win('butter'); if (r.tags?.some(t => /mute|melon|indy|grab|stalefish/.test(t))) this.win('grab'); if (/mega ?loop/i.test(r.name)) this.win('loop'); if (r.height >= 15) this.win('fifteen'); if (r.over?.jetty || r.over?.platform) this.win('jetty'); if (r.over?.boat) this.win('boat'); }
  turn(down) { if (down < 25) this.win('turnup'); }
  // seconds on the board since the last fall
  ride(S, dt) {
    if (S.mode === 'ride') this.where = this.at(S); if (spotId === 'dakhla' && S.mode === 'walk' && isleAt(S.pos.x, S.pos.z) > .3) this.win('dragon');
    if (spotId === 'lemorne') { const d = shoreLine(S.pos.z) - S.pos.x - BAR.d; if (S.mode !== 'ride' && S.mode !== 'air') this.out = 0; else if (!this.out && d < -30) this.out = 1; else if (this.out === 1 && d > 60) this.out = 2; else if (this.out === 2 && d < -30) this.win('inout'); }
    if (SPOT.bridge && S.mode === 'ride') { const q = S.pos.z - pierAt(S.pos.z) - SPOT.bridge.o, s = Math.sign(q); if (Math.abs(q) < 12 && this.side && s !== this.side && !S.down) this.win('under'); this.side = Math.abs(q) < 12 ? s : 0; }
    this.up = S.mode === 'ride' || S.mode === 'air' ? (this.up || 0) + dt : 0; if (this.up > 60) this.win('minute'); }
  // where you take off from: a wave on the reef, the wake of the barge
  at(S) { const d = shoreLine(S.pos.z) - S.pos.x - BAR.d; return { reef: !!SPOT.reef && Math.abs(d - SPOT.reef.off) < 34 && S.sy > .25, wake: !!SPOT.barge && shipWake(S.pos.x, S.pos.z, S.t) > .3 }; }
  five(key) { this.met.add(key); if (this.met.size >= 5) this.win('fives'); }
}
