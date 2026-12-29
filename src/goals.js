// Challenges on the beach and in the air. Each one listens to what just happened. Done ones are remembered in your browser.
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
];
export class Goals {
  constructor(best, done) { this.best = best; best.goals ||= {}; this.done = done; this.flips = new Set(); this.met = new Set(); }
  has(id) { return !!this.best.goals[id]; }
  get count() { return GOALS.filter(g => this.has(g[0])).length; }
  get next() { return GOALS.find(g => !this.has(g[0])); }
  win(id) { if (this.has(id)) return; this.best.goals[id] = 1; this.done(GOALS.find(g => g[0] === id)); }
  // e: a jump on foot that just ended, r: its name, w: where it started: { d: metres from the waterline, o: along from the jetty, y: height above the sea }
  leap(e, r, w) {
    const flip = Math.abs(e.roll) > 5, spin = Math.abs(e.yaw) > 5, jetty = w.o > -2.5 && w.o < 5 && w.d < 4; if (e.water && flip && jetty && !r.flop) { this.flips.add(r.name.replace(' into the water', '')); if (this.flips.size >= 3) this.win('flips'); }
    if (e.water && e.dive > .25 && !flip && w.y > 4.4 && jetty) this.win('platform'); if (e.tramp && e.drop > 4) this.win('tramp'); if (w.o < -80 && w.y > 4.2 && (spin || flip)) this.win('rocks'); if (w.d > 42 && flip && !e.water && e.air > .7) this.win('dune');
  }
  jump(r) { if (r.crash) return; if (r.height >= 5) this.win('first'); if (r.height > 2 && r.quality > .7 && !r.stumble) this.win('butter'); if (r.tags?.some(t => /mute|melon|indy|grab|stalefish/.test(t))) this.win('grab'); if (/mega ?loop/i.test(r.name)) this.win('loop'); if (r.height >= 15) this.win('fifteen'); if (r.over?.jetty || r.over?.platform) this.win('jetty'); if (r.over?.boat) this.win('boat'); }
  turn(down) { if (down < 25) this.win('turnup'); }
  // seconds on the board since the last fall
  ride(S, dt) { this.up = S.mode === 'ride' || S.mode === 'air' ? (this.up || 0) + dt : 0; if (this.up > 60) this.win('minute'); }
  five(key) { this.met.add(key); if (this.met.size >= 5) this.win('fives'); }
}
