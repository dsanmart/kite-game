// The little map: upwind is always at the top and the beach at the bottom, so up is always the hard way.
// Also the arrow that shows where the wind goes as the camera turns, and the list of tricks behind the map.
import { SPOT, shoreLine, pierAt, PIER, BOAT, BUOYS, BAR, SHOP, bargeAt } from './sim/spot.js';
import { ground } from './sim/tricks.js';
const $ = id => document.getElementById(id), C = { sea: '#17475ce0', shoal: '#2f8794d0', sand: '#d9bd88', ink: '#fff', coral: '#ea5a2d', sun: '#f6b73c' };
const FONT = '"Avenir Next Condensed","Roboto Condensed","Barlow Condensed","Arial Narrow",ui-sans-serif,system-ui,sans-serif';
// world to map: x (downwind) runs down the screen, z (along the beach) runs right to left
export function drawMap(c, w, h, o) {
  const { cx, cz, mpp, cy = .5, track, start, buoy, me, gear, others = [], ghost, marks = [], pick = -1, big } = o, X = z => w / 2 - (z - cz) / mpp, Y = x => h * cy + (x - cx) / mpp, clampE = (x, y, m) => [Math.min(w - m, Math.max(m, x)), Math.min(h - m, Math.max(m, y))];
  c.clearRect(0, 0, w, h); c.fillStyle = C.sea; c.fillRect(0, 0, w, h);
  const band = (off, col) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, h + 2); for (let x = 0; x <= w + 7; x += 8) c.lineTo(x, Math.min(h + 2, Y(shoreLine(cz - (x - w / 2) * mpp) + off))); c.lineTo(w, h + 2); c.fill(); }; band(-60, C.shoal); band(0, C.sand);
  for (const k of [-1, 0, 1]) { const z = pierAt(cz) + k * PIER.every, s = shoreLine(z); c.strokeStyle = '#7a5f45'; c.lineWidth = Math.max(2.5, 3.2 / mpp); c.beginPath(); c.moveTo(X(z), Y(s + PIER.land)); c.lineTo(X(z), Y(s + PIER.sea)); c.stroke(); }   // jetties
  // things to jump over: the sandbar with its flat water, the buoys and the boat
  for (const k of [-1, 0, 1]) { const p = pierAt(cz) + k * PIER.every, at = (o, d) => [X(p + o), Y(shoreLine(p + o) - d)], s = 1 / mpp;
    if (SPOT.isle) { const I = SPOT.isle, [x, y] = at(I.o, I.d); c.fillStyle = C.shoal; c.beginPath(); c.ellipse(x, y, I.long * 1.35 * s, I.wide * 1.35 * s, 0, 0, 7); c.fill(); c.fillStyle = C.sand; c.beginPath(); c.ellipse(x, y, I.long * s, I.wide * s, 0, 0, 7); c.fill(); c.fillStyle = '#a5794f'; c.beginPath(); c.ellipse(x, y, I.long * .5 * s, I.wide * .55 * s, 0, 0, 7); c.fill(); }
    if (SPOT.reef) { const [x, y] = at(BAR.o, BAR.d + SPOT.reef.off), [, y2] = at(BAR.o, 20), w2 = BAR.long * .95 * s; c.fillStyle = '#7fd0cf40'; c.fillRect(x - w2, y, w2 * 2, y2 - y); c.strokeStyle = '#ffffffc0'; c.lineWidth = Math.max(2, 9 * s); c.setLineDash([7, 4]); c.beginPath(); c.moveTo(x - w2, y); c.lineTo(x + w2, y); c.stroke(); c.setLineDash([]); }
    if (SPOT.bridge) { const B = SPOT.bridge, [x, y] = at(B.o, -30), [, y2] = at(B.o, B.from + B.step * (B.n - 1) + 28); c.strokeStyle = '#c4cbc6'; c.lineWidth = Math.max(2, 8 * s); c.beginPath(); c.moveTo(x, y); c.lineTo(x, y2); c.stroke(); }
    if (BAR.top > -1 && !SPOT.reef) { const [x, y] = at(BAR.o, BAR.d), [, y2] = at(BAR.o, 40); c.fillStyle = '#7fd0cf55'; c.fillRect(x - BAR.long * s, y, BAR.long * 2 * s, y2 - y); c.fillStyle = C.sand; c.beginPath(); c.ellipse(x, y, BAR.long * .85 * s, Math.max(1.6, 7 * s), 0, 0, 7); c.fill(); } c.fillStyle = '#f0a21e'; for (let i = 0; i < BUOYS.n; i++) { const [x, y] = at(BUOYS.o, BUOYS.from + i * BUOYS.step); c.beginPath(); c.arc(x, y, big ? 2.4 : 1.5, 0, 7); c.fill(); } { const [x, y] = at(BOAT.o, BOAT.d), h = Math.max(big ? 9 : 6, 9 * s), w = h * .42; c.fillStyle = '#f5f1e6'; c.beginPath(); c.moveTo(x, y - h / 2); c.quadraticCurveTo(x + w, y - h * .1, x + w * .8, y + h / 2); c.lineTo(x - w * .8, y + h / 2); c.quadraticCurveTo(x - w, y - h * .1, x, y - h / 2); c.fill(); } }
  for (const k of [-1, 0, 1]) { const p = pierAt(cz) + k * PIER.every + SHOP.o, x = X(p), y = Y(shoreLine(p) + SHOP.d), q = big ? 7 : 4.5; if (x < 0 || x > w || y > h) continue; c.fillStyle = '#2f7f86'; c.strokeStyle = '#fff'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x - q, y + q * .8); c.lineTo(x - q, y - q * .2); c.lineTo(x, y - q); c.lineTo(x + q, y - q * .2); c.lineTo(x + q, y + q * .8); c.closePath(); c.fill(); c.stroke(); if (big) { c.fillStyle = '#14202c'; c.font = `600 15px ${FONT}`; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('Kite shop', x + q + 6, y); } }   // the kite shop
  if (SPOT.barge) for (const k of [-1, 0, 1]) { const b = bargeAt(cz + k * PIER.every), s = 1 / mpp; c.fillStyle = '#e8653a'; c.strokeStyle = '#fff'; c.lineWidth = 1.2; c.beginPath(); c.rect(X(b.z) - Math.max(5, b.long * s), Y(b.x) - Math.max(2, b.wide * s), Math.max(10, b.long * 2 * s), Math.max(4, b.wide * 2 * s)); c.fill(); c.stroke(); }
  // the height you started from: above it you have gained ground, below it you have lost some
  const sy = Y(start.x); c.strokeStyle = '#ffffff90'; c.lineWidth = 1; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(0, sy); c.lineTo(w, sy); c.stroke(); c.setLineDash([]);
  if (track.length > 1) { c.lineJoin = 'round'; c.lineCap = 'round'; for (const [col, lw] of [['#0b203080', big ? 5 : 4], ['#ffffffd8', big ? 2.4 : 1.8]]) { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); let pen = 0; for (const p of track) { if (p.cut) pen = 0; c[pen ? 'lineTo' : 'moveTo'](X(p.z), Y(p.x)); pen = 1; } c.stroke(); } }
  for (const k of others) { c.fillStyle = '#ffffff90'; c.beginPath(); c.arc(X(k.z), Y(k.x), 1.8, 0, 7); c.fill(); }
  if (ghost) { c.fillStyle = '#9fe6ff'; c.strokeStyle = '#ffffffb0'; c.lineWidth = 1; c.beginPath(); c.arc(X(ghost.z), Y(ghost.x), 3.4, 0, 7); c.fill(); c.stroke(); }
  const flag = (b, col, r) => { const [x, y] = clampE(X(b.z), Y(b.x), r + 3); c.fillStyle = col; c.strokeStyle = '#fff'; c.lineWidth = 1.6; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.stroke(); }; flag(start, C.coral, big ? 6 : 4.5); if (buoy) flag(buoy, C.sun, big ? 7 : 5.5); if (gear) flag(gear, '#2f8f96', big ? 7 : 5.5);
  marks.forEach((m, i) => { const x = X(m.z), y = Y(m.x), on = i === pick; if (!big) { c.fillStyle = C.sun; c.beginPath(); c.arc(x, y, 2.4, 0, 7); c.fill(); return; } c.fillStyle = on ? '#fff' : C.sun; c.beginPath(); c.arc(x, y, on ? 13 : 10, 0, 7); c.fill(); c.fillStyle = '#14202c'; c.font = `600 ${on ? 15 : 13}px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(i + 1), x, y + .5); });
  if (me) { const x = X(me.z), y = Y(me.x), dx = -Math.sin(me.a), dy = Math.cos(me.a), s = big ? 9 : 7; if (!big) { c.strokeStyle = '#ffffff70'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, y); c.lineTo(x + dx * 34, y + dy * 34); c.stroke(); } c.fillStyle = '#fff'; c.strokeStyle = '#14202c'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x + dx * s * 1.3, y + dy * s * 1.3); c.lineTo(x - dx * s * .8 - dy * s * .75, y - dy * s * .8 + dx * s * .75); c.lineTo(x - dx * s * .35, y - dy * s * .35); c.lineTo(x - dx * s * .8 + dy * s * .75, y - dy * s * .8 - dx * s * .75); c.closePath(); c.fill(); c.stroke(); }
  // wind comes from the top
  c.strokeStyle = c.fillStyle = '#fff'; c.lineWidth = 2; const ax = w / 2, a0 = 7, a1 = big ? 30 : 23; c.beginPath(); c.moveTo(ax, a0); c.lineTo(ax, a1 - 5); c.stroke(); c.beginPath(); c.moveTo(ax - 5, a1 - 7); c.lineTo(ax + 5, a1 - 7); c.lineTo(ax, a1); c.fill();
}
export const metres = m => m >= 995 ? (m / 1000).toFixed(1) + ' km' : Math.round(m / (m < 100 ? 5 : 10)) * (m < 100 ? 5 : 10) + ' m';
export class MiniMap {
  constructor() { this.cv = $('mapc'); this.c = this.cv.getContext('2d'); this.on = true; this.reset({ x: 0, z: 0 }); }
  reset(start) { this.start = { ...start }; this.track = []; this.tt = -9; this.dt = 9; this.buoy = null; }
  toggle() { this.on = !this.on; $('map').classList.toggle('off', !this.on); }
  text(id, s) { const e = $(id); if (e.textContent !== s) e.textContent = s; }
  frame(S, o, dt) {
    if (S.t - this.tt > .4 || S.t < this.tt) { this.tt = S.t; const p = { x: S.pos.x, z: S.pos.z }, l = this.track.at(-1); if (l && Math.hypot(l.x - p.x, l.z - p.z) > 60) p.cut = 1; this.track.push(p); if (this.track.length > 1500) this.track.shift(); }
    { const a = Math.round(-o.az * 57.2958); if (a !== this.wa) { this.wa = a; $('windg').setAttribute('transform', `rotate(${a})`); } } this.text('windv', Math.round(o.wind) + ' kn');
    this.dt += dt; if (this.dt < .10) return; this.dt = 0;
    const up = this.start.x - S.pos.x, sp = Math.hypot(S.vel.x, S.vel.z), d = shoreLine(S.pos.z) - S.pos.x, a = Math.round(Math.atan2(-S.vel.x, Math.abs(S.vel.z)) * 57.2958);
    this.up = up; this.angle = a; this.beach = d; $('mapup').classList.toggle('low', up < -5);
    this.text('mapup', `${metres(Math.abs(up))} ${up > -3 ? 'upwind' : 'downwind'}`);
    this.text('mapang', S.mode === 'walk' || S.mode === 'leap' ? 'On foot' : S.mode === 'swim' || S.mode === 'crash' || sp < 2 ? 'Stopped' : Math.abs(a) < 4 ? 'Straight across' : `${Math.abs(a)}° ${a > 0 ? 'upwind' : 'downwind'}`);
    this.text('mapsea', d > 0 ? `Beach ${metres(d)}` : 'On the beach');
    if (!this.on) return; const r = Math.min(2, devicePixelRatio || 1), w = this.cv.clientWidth, h = this.cv.clientHeight; if (!w) return; if (this.cv.width !== Math.round(w * r)) { this.cv.width = Math.round(w * r); this.cv.height = Math.round(h * r); } this.c.setTransform(r, 0, 0, r, 0, 0);
    drawMap(this.c, w, h, { cx: S.pos.x, cz: S.pos.z, cy: .40, mpp: 800 / h, track: this.track, start: this.start, buoy: this.buoy, me: { x: S.pos.x, z: S.pos.z, a: S.speed > 2 ? Math.atan2(S.vel.z, S.vel.x) : S.heading }, gear: o.gear, others: o.others, ghost: o.ghost, marks: o.marks });
  }
  // the big version, with every trick numbered where it was landed
  sheet(S, list, pick) {
    const cv = $('logc'), r = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (!w) return; cv.width = w * r; cv.height = h * r; const c = cv.getContext('2d'); c.setTransform(r, 0, 0, r, 0, 0);
    const P = [...this.track, ...list, this.start, S.pos], x0 = Math.min(...P.map(p => p.x)), x1 = Math.max(...P.map(p => p.x)), z0 = Math.min(...P.map(p => p.z)), z1 = Math.max(...P.map(p => p.z)), mpp = Math.max((x1 - x0 + 90) / (h - 60), (z1 - z0 + 90) / (w - 40), .9);
    drawMap(c, w, h, { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, cy: .53, mpp, track: this.track, start: this.start, buoy: this.buoy, me: { x: S.pos.x, z: S.pos.z, a: S.heading }, marks: list, pick, big: true });
  }
}
// everything you landed (or did not) since you opened the game
export class TrickLog {
  constructor(map) { this.map = map; this.all = []; this.pick = -1; }
  add(r, S, where, t = S.t) { this.all.push({ ...r, t, x: S.pos.x, z: S.pos.z, where, n: this.all.length + 1 }); if (this.all.length > 60) this.all.shift(); }
  since(t, where) { const r = this.all.at(-1); return r && !r.kind && !r.turn && r.where === where && r.t >= t ? r : null; }   // the jump that was part of the turn that just ended
  get landed() { return this.all.filter(r => !r.crash && !r.kind); }
  show(S) {
    this.S = S; const L = this.all, ok = this.landed, jumps = L.filter(r => !r.kind), feet = L.filter(r => r.kind === 'foot'), turns = L.filter(r => r.turn), made = turns.filter(r => r.turn.ok), av = made.length ? Math.round(made.reduce((s, r) => s + r.turn.down, 0) / made.length) : 0, top = new Set([...ok].sort((a, b) => b.score - a.score).slice(0, 3)); this.here = L.filter(r => r.where === this.map.start);
    $('logsum').textContent = ok.length ? `${ok.length} landed${jumps.length > ok.length ? `, ${jumps.length - ok.length} not` : ''}. Highest ${Math.max(...ok.map(r => r.height)).toFixed(1)} m, best ${Math.max(...ok.map(r => r.score)).toLocaleString('en-GB')} points.` : ''; $('logturn').textContent = turns.length ? `Transitions: ${made.length} of ${turns.length} made${made.length ? `, ${ground(av)}${made.length > 1 && av ? ' on average' : ''}` : ''}.` : ''; if (feet.length) $('logturn').textContent += ` ${feet.length} on foot, best ${Math.max(...feet.map(r => r.score)).toLocaleString('en-GB')} points.`;
    $('lognone').hidden = L.length > 0; $('loglist').replaceChildren(...[...L].reverse().map(r => { const li = document.createElement('li'), i = this.here.indexOf(r), mk = (t, c, s) => { const e = document.createElement(t); e.className = c; e.textContent = s; return e; };
      li.append(mk('span', 'no', i < 0 ? '' : String(i + 1)), mk('span', 'nm', r.name), mk('b', 'pt', r.crash ? r.why : r.score.toLocaleString('en-GB')), mk('span', 'in', r.kind === 'foot' ? `On foot, ${r.water ? `${r.drop.toFixed(1)} m drop, ` : ''}${r.air.toFixed(1)} s${r.flop ? ', belly flop' : ''}` : r.kind === 'turn' ? `${ground(r.turn.down)}, ${r.turn.secs.toFixed(1)} s` : `${r.height.toFixed(1)} m, ${r.air.toFixed(1)} s${r.crash ? '' : r.stumble ? ', stumbled' : `, ${r.land.toLowerCase()} landing`}${top.has(r) && ok.length > 3 ? '. One of your best three' : ''}${!r.turn ? '' : r.turn.ok ? `. Transition made, ${ground(r.turn.down)}` : r.crash ? `. Transition failed, ${ground(r.turn.down)}` : `. Transition failed: ${r.turn.why.toLowerCase()}, ${ground(r.turn.down)}`}`)); if (r.crash) li.classList.add('bad'); if (i >= 0) { li.addEventListener('pointerenter', () => this.point(i)); li.addEventListener('pointerleave', () => this.point(-1)); } return li; }));
    this.pick = -1; this.draw();
  }
  point(i) { this.pick = i; this.draw(); }
  draw() { this.map.sheet(this.S, this.here, this.pick); }
}
