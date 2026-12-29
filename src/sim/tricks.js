// A turn from one tack to the other: the less ground you lose downwind, the more it is worth. A failed one scores nothing.
export function judgeTurn(e, recent = []) {
  const fresh = Math.max(.4, 1 - .2 * recent.filter(n => n === 'Transition').length), down = Math.round(e.down);
  return { kind: 'turn', name: 'Transition', crash: !e.ok, why: e.why, height: 0, air: 0, turn: { ok: e.ok, why: e.why, down, secs: e.secs }, score: e.ok ? Math.round((200 + 20 * Math.max(0, 20 - Math.max(0, down))) * fresh / 10) * 10 : 0 };
}
// A jump on foot: off the sand, or off the jetty and into the water
export function judgeLeap(e, recent = []) {
  const tags = []; let pts = 0; const add = (n, p) => { tags.push(n); pts += p; }, rolls = Math.round(Math.abs(e.roll) / TAU), spins = Math.round(Math.abs(e.yaw) / TAU);
  if (rolls) add(count(rolls) + (e.roll > 0 ? 'front flip' : 'back flip'), 320 * rolls + 180 * rolls * (rolls - 1)); if (spins) add(spins * 360 + ' spin', 200 * spins + 80 * spins * (spins - 1));
  if (!rolls && e.dive > .15 && e.water) add('dive', 260); if (!rolls && e.tuck > .25) add(e.water ? 'cannonball' : 'tuck jump', 180); if (e.star > .25) add('star jump', 180);
  const flop = e.water && !(e.dive > .15 && !rolls) && e.tilt > .9, plain = !tags.length; if (plain) tags.push('jump'); if (e.water && e.drop > 1.2) pts += 60 * Math.min(4, e.drop);
  const name = tags.map((t, i) => i ? t : t[0].toUpperCase() + t.slice(1)).join(' + ') + (e.water ? ' into the water' : ''), fresh = Math.max(.4, 1 - .2 * recent.filter(n => n === name).length);
  return { kind: 'foot', name, height: 0, drop: e.drop, air: e.air, water: e.water, flop, crash: false, counts: !plain || (e.water && e.jumped), score: Math.round(pts * (1 + .14 * (tags.length - 1)) * (e.water ? 1.25 : 1) * (flop ? .4 : 1) * fresh / 10) * 10 };
}
export const ground = down => down > 0 ? `${down} m downwind` : down < 0 ? `${-down} m upwind` : 'no ground lost';
// Names and scores a jump from what the body and the kite actually did.
const TAU = Math.PI * 2, times = ['', '', 'Double ', 'Triple ', 'Quad '];
const count = n => times[n] ?? n + 'x ';
const ladder = (n, steps) => steps.slice(0, n).reduce((a, x) => a + x, 0);   // each extra one of the same is worth less, and then nothing
// What sort of trick this is, whatever its size: a double back roll with a grab is still a back roll
const GRAB = /^(mute|nose grab|melon|indy|tail grab|stalefish)$/, SMALL = /^(mute|nose grab|melon|indy|tail grab|stalefish|transition|flat water|heliloop landing|over the .*|downloop|to switch)$/, SIZE = /^(late |double |triple |quad |\d+x )+/;
export function kind(name) {
  const t = name.toLowerCase().replace(' into the water', '').split(' + ').map(x => x.replace(SIZE, '').replace(/^\d+ spin$/, 'spin').replace(/^(mega )?boogie loop$/, 'boogie loop').replace(/^(monster |big )?air$/, 'air')), main = t.filter(x => !SMALL.test(x));
  return main.length ? main.sort().join(' + ') : t.some(x => GRAB.test(x)) ? 'grab' : t[0];
}
// The big picture of a trick, for variety: did you roll, loop, grab, let go of the board?
const FAMILY = [['roll', /roll|flip|boogie/], ['spin', /spin|360/], ['loop', /kiteloop|megaloop|s-loop|boogie|loop transition/], ['contraloop', /contraloop/], ['pass', /pass|raley|s-bend|judge/], ['board', /board-off|one foot|dark/], ['grab', /mute|grab|melon|indy|stalefish/], ['transition', /^transition|\+ transition/]];
export const families = name => FAMILY.filter(f => f[1].test(name.toLowerCase())).map(f => f[0]);
// A heat: your best five tricks, no two of the same kind, and more for showing different sides of riding
export const HEAT = 5;
export function heat(tricks) {
  const by = new Map(); for (const t of tricks) if (t.score > 0) { const k = t.kind === 'turn' ? 'turn' : kind(t.name), o = by.get(k); if (!o || t.score > o.score) by.set(k, t); }
  const top = [...by.values()].sort((a, b) => b.score - a.score).slice(0, HEAT), base = top.reduce((a, t) => a + t.score, 0), seen = new Set(top.flatMap(t => families(t.name))), variety = Math.round(base * .05 * Math.min(6, Math.max(0, seen.size - 1)) / 10) * 10;
  return { top, base, variety, seen: [...seen], total: base + variety };
}
export function judge(e, recent = []) {
  const j = e.jump, tags = [], out = { height: j.peak, air: e.air, dist: e.dist, quality: e.quality, crash: !!e.why, why: e.why };
  let pts = 0; const add = (name, p) => { tags.push(name); pts += p; };
  const rolls = Math.round(Math.abs(e.roll) / TAU), front = e.roll > 0, loops = j.loops, last = loops[loops.length - 1];
  const both = loops.some(l => l.dir > 0) && loops.some(l => l.dir < 0);
  // a loop is "mega" when you are high and the kite goes low through the power zone
  // a contraloop goes the other way from the send: just as low and powerful, but the pull comes from behind you
  // it has to start before you begin to fall: turned on the way down it is a downloop, which catches you softly
  const back = loops.filter(l => l.dir === e.startSide), contras = back[0]?.up ? back.slice(0, 2).filter(l => l.minEl < .62 && l.h > 4.5) : [], megas = loops.filter(l => l.minEl < .62 && l.h > 4.5 && !l.heli && l.dir !== e.startSide), contra = contras.length, mega = megas.length;
  const heliLanding = last && last.heli && e.t - last.t < 1.6 && !contras.includes(last);
  // loops begun on the way down keep you hanging there. Nice, but they are worth little
  const down = loops.filter(l => l.up === false && !contras.includes(l) && !megas.includes(l) && l !== (heliLanding ? last : null)).length, plain = loops.length - (heliLanding ? 1 : 0) - contra - down;
  let loopName = '';
  if (both && plain && !contra) loopName = 'S-loop'; else if (mega) loopName = count(Math.min(plain, 4)) + 'megaloop'; else if (plain > 0) loopName = count(Math.min(plain, 4)) + 'kiteloop';
  if (rolls === 1 && front && loopName && plain === 1 && !both) add(mega ? 'Mega boogie loop' : 'Boogie loop', 1150 + mega * 500);
  else {
    if (rolls) { const late = j.rollVy < -1.5 && j.rollH > 2.5; add((late ? 'late ' : '') + (late ? count(rolls).toLowerCase() : count(rolls)) + (front ? 'front roll' : 'back roll'), ladder(rolls, [260, 580, 700, 250]) + (late ? 280 : 0)); }
    if (loopName) add(loopName, both ? 1500 : ladder(plain, [520, 420, 300, 100]) + ladder(mega, [800, 800, 900]));
  }
  if (down) add((down > 1 ? count(Math.min(down, 4)).toLowerCase() : '') + 'downloop', ladder(down, [240, 120, 60]));
  // unhooked and stretched out behind the bar: a raley, with a front roll in it an S-bend
  if (j.unhooked && j.free > .45) { const s = rolls === 1 && front; if (s) { const i = tags.findIndex(t => /front roll$/.test(t)); tags.splice(i, 1); pts -= 260; } add(s ? 'S-bend' : 'raley', s ? 1700 : 900); out.unhooked = true; }
  if (contra) add((contra > 1 ? count(contra).toLowerCase() : '') + 'contraloop', ladder(contra, [1150, 350]));
  if (j.passes) add((j.passes > 1 ? count(j.passes).toLowerCase() : '') + 'handle pass', ladder(j.passes, [1500, 1500, 500]));
  // how extreme the best loop was: the lower the kite dives and the harder it pulls, the more it is worth
  { const wild = l => 900 * Math.max(0, Math.min(1, (.35 - l.minEl) / .7)) + .15 * Math.max(0, Math.min(3200, l.pull) - 1500), b = Math.max(0, ...[...megas, ...contras].map(wild)); pts += b; out.wild = Math.round(b); }
  const offSpin = j.off > .35 && j.offYaw > 4.6, spin = offSpin ? 0 : Math.round(Math.abs(e.yaw - (j.passYaw || 0)) / Math.PI) * 180;
  if (spin >= 180) add(spin + ' spin', Math.min(spin, 1080) * .75);
  if (offSpin) add('board-off 360', 1050 + 160 * Math.min(j.off, 2)); else if (j.off > .35) add('board-off', 520 + 160 * Math.min(j.off, 2));
  if (j.foot > .35) add('one foot', 280 + 120 * j.foot);
  if (j.dark > .45) add('dark slide', 560 + 200 * j.dark);
  const held = Object.entries(j.grabs).filter(x => x[1] > .3).sort((a, b) => b[1] - a[1]); held.slice(0, 2).forEach(([g, t], i) => add(g.toLowerCase(), (170 + 170 * Math.min(t, 2.5)) * (i ? .5 : 1)));   // one good grab beats six quick ones
  if (e.side !== e.startSide && e.air > 1) { if (loops.length) add('loop transition', 380); else add('transition', 180); }
  if (heliLanding || (e.loopLeft && last == null && e.loopLeft !== 0 && j.peak > 2 && j.loopClock * e.loopLeft < 0)) add('heliloop landing', 260);
  for (const [n, p] of [['jetty', 500], ['platform', 900], ['rocks', 600], ['boat', 700], ['buoy line', 260], ['sandbar', 220]]) if (j.over?.[n] && !(n === 'jetty' && j.over.platform)) add('over the ' + n, p); out.over = j.over || {};
  if (e.flat && !e.why && tags.length) add('flat water', 120);
  const big = j.peak > 2.2 || e.air > 1.8;
  out.counts = tags.length > 0 && (big || pts > 250) || big;
  if (!tags.length) { tags.push(j.peak > 12 ? 'Monster air' : j.peak > 7 ? 'Big air' : 'Air'); }
  const name = tags.map((t, i) => i ? t : t[0].toUpperCase() + t.slice(1)).join(' + ');
  const base = 60 * j.peak + 4 * j.peak * j.peak + 45 * e.air;
  const combo = 1 + .14 * Math.min(3, Math.max(0, tags.length - 1 - (held.length > 1))), same = kind(name), repeats = recent.filter(n => kind(n) === same).length, fresh = Math.max(.4, 1 - .2 * repeats);
  out.name = name; out.tags = tags; out.fresh = fresh;
  out.score = e.why ? 0 : Math.round((base + pts) * combo * (.6 + .65 * e.quality) * fresh * (e.stumble ? .55 : 1) * (j.unhooked ? 1.3 : 1) / 10) * 10;
  out.stumble = !!e.stumble; out.land = e.why ? e.why : e.stumble ? 'Stumbled' : e.quality > .88 ? 'Butter' : e.quality > .7 ? 'Clean' : e.quality > .5 ? 'OK' : 'Sketchy';
  return out;
}
