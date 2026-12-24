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
export function judge(e, recent = []) {
  const j = e.jump, tags = [], out = { height: j.peak, air: e.air, dist: e.dist, quality: e.quality, crash: !!e.why, why: e.why };
  let pts = 0; const add = (name, p) => { tags.push(name); pts += p; };
  const rolls = Math.round(Math.abs(e.roll) / TAU), front = e.roll > 0, loops = j.loops, last = loops[loops.length - 1];
  const both = loops.some(l => l.dir > 0) && loops.some(l => l.dir < 0);
  // a loop is "mega" when you are high and the kite goes low through the power zone
  // a contraloop goes the other way from the send: just as low and powerful, but the pull comes from behind you
  const contra = loops.filter(l => l.dir === e.startSide && l.minEl < .62 && l.h > 4.5).length, mega = loops.filter(l => l.minEl < .62 && l.h > 4.5 && !l.heli && l.dir !== e.startSide).length;
  const heliLanding = last && last.heli && e.t - last.t < 1.6 && !(contra && last.dir === e.startSide && last.h > 4.5);
  const plain = loops.length - (heliLanding ? 1 : 0) - contra;
  let loopName = '';
  if (both && plain && !contra) loopName = 'S-loop'; else if (mega) loopName = count(Math.min(plain, 4)) + 'megaloop'; else if (plain > 0) loopName = count(Math.min(plain, 4)) + 'kiteloop';
  if (rolls === 1 && front && loopName && plain === 1 && !both) add(mega ? 'Mega boogie loop' : 'Boogie loop', 1150 + mega * 500);
  else {
    if (rolls) { const late = j.rollVy < -1.5 && j.rollH > 2.5; add((late ? 'late ' : '') + (late ? count(rolls).toLowerCase() : count(rolls)) + (front ? 'front roll' : 'back roll'), 260 * rolls + 160 * rolls * (rolls - 1) + (late ? 280 : 0)); }
    if (loopName) add(loopName, both ? 1500 : plain * 520 + mega * 480);
  }
  if (contra) add((contra > 1 ? count(contra).toLowerCase() : '') + 'contraloop', 1350 * contra);
  if (j.passes) add((j.passes > 1 ? count(j.passes).toLowerCase() : '') + 'handle pass', 1500 * j.passes);
  const offSpin = j.off > .35 && j.offYaw > 4.6, spin = offSpin ? 0 : Math.round(Math.abs(e.yaw - (j.passYaw || 0)) / Math.PI) * 180;
  if (spin >= 180) add(spin + ' spin', spin * .75);
  if (offSpin) add('board-off 360', 1050 + 160 * j.off); else if (j.off > .35) add('board-off', 520 + 160 * j.off);
  if (j.foot > .35) add('one foot', 280 + 120 * j.foot);
  if (j.dark > .45) add('dark slide', 560 + 200 * j.dark);
  for (const [g, t] of Object.entries(j.grabs)) if (t > .3) add(g.toLowerCase(), 170 + 170 * Math.min(t, 2.5));
  if (e.side !== e.startSide && e.air > 1) { if (loops.length) add('loop transition', 560); else add('transition', 180); }
  if (heliLanding || (e.loopLeft && last == null && e.loopLeft !== 0 && j.peak > 2 && j.loopClock * e.loopLeft < 0)) add('heliloop landing', 260);
  for (const [n, p] of [['jetty', 500], ['platform', 900], ['rocks', 600], ['boat', 700], ['buoy line', 260], ['sandbar', 220]]) if (j.over?.[n] && !(n === 'jetty' && j.over.platform)) add('over the ' + n, p); out.over = j.over || {};
  if (e.flat && !e.why && tags.length) add('flat water', 120);
  const big = j.peak > 2.2 || e.air > 1.8;
  out.counts = tags.length > 0 && (big || pts > 250) || big;
  if (!tags.length) { tags.push(j.peak > 12 ? 'Monster air' : j.peak > 7 ? 'Big air' : 'Air'); }
  const name = tags.map((t, i) => i ? t : t[0].toUpperCase() + t.slice(1)).join(' + ');
  const base = 60 * j.peak + 4 * j.peak * j.peak + 45 * e.air;
  const combo = 1 + .14 * Math.max(0, tags.length - 1), repeats = recent.filter(n => n === name).length, fresh = Math.max(.4, 1 - .2 * repeats);
  out.name = name; out.tags = tags; out.fresh = fresh;
  out.score = e.why ? 0 : Math.round((base + pts) * combo * (.6 + .65 * e.quality) * fresh * (e.stumble ? .55 : 1) / 10) * 10;
  out.stumble = !!e.stumble; out.land = e.why ? e.why : e.stumble ? 'Stumbled' : e.quality > .88 ? 'Butter' : e.quality > .7 ? 'Clean' : e.quality > .5 ? 'OK' : 'Sketchy';
  return out;
}
