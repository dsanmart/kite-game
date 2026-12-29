// The gear you can ride: what it looks like, what it is good for and how it changes the ride. The brands are made up.
// sim values: see KITE0 in sim/kite.js and BOARD0, HARN0 in sim/rider.js. bars come from tools/gear-bars.mjs, 1 to 10
export const BRANDS = {
  levante: { name: 'Levante', says: 'Whatever blows.', c: ['#ea5a2d', '#f3ece0', '#14202c'] },
  skarv: { name: 'Skarv', says: 'Higher. Then higher.', c: ['#111519', '#e6f23c', '#e6f23c'] },
  buleria: { name: 'Bulería', says: 'Land it ugly, call it style.', c: ['#f0468a', '#ffe04a', '#1c1244'] },
  marejada: { name: 'Marejada', says: 'Wait for the set.', c: ['#e6f1ec', '#2a9d8f', '#14463f'] },
  bruma: { name: 'Bruma', says: 'Twelve knots is plenty.', c: ['#f6f2e6', '#c5d3e6', '#f0a07c'] },
};
export const KITES = {
  round: { brand: 'levante', name: 'Rumbo', kind: 'All-round', bars: [7, 7, 9, 6, 6], line: 'Does everything well and forgives a lot. Start here.', best: [16, 35], sim: {}, shape: {}, art: 'panel', free: .08 },
  air: { brand: 'skarv', name: 'Apex', kind: 'Big air', bars: [9, 4, 9, 7, 2], line: 'Jumps the highest and floats down slowly. Its loops are big and late.', best: [22, 40], sim: { area: .84, slope: 4.55, stallA: .255, ind: .086, cd0: .062, turn: .176, quick: 9, range: .25, trim: -.180, massK: .19, wake: 1.8, side: 2.2, free: .14 }, shape: { span: 7.95, chord: 1.50, tip: .66 }, art: 'rays' },
  open: { brand: 'buleria', name: 'Quiebro', kind: 'Open C', bars: [6, 9, 5, 5, 10], line: 'Pulls hard, turns fast and stays put when you unhook. It does not forgive.', best: [16, 30], sim: { area: .745, slope: 4.2, stallA: .30, ind: .115, cd0: .066, turn: .262, quick: 14, range: .17, trim: -.125, hold: .75, side: 3.2, massK: .17, wake: 2.6, pullT: 2.4, free: .02 }, shape: { span: 7.3, chord: 1.55, tip: .40, tipP: 3.4, half: 1.50, flat: .98 }, art: 'scribble' },
  wave: { brand: 'marejada', name: 'Resaca', kind: 'Wave', bars: [4, 9, 6, 5, 5], line: 'Loops the tightest and lets nearly all the power go when you push the bar out.', best: [16, 38], sim: { area: .765, slope: 3.9, stallA: .29, ind: .112, cd0: .066, turn: .262, quick: 15, range: .27, trim: -.205, hold: .7, side: 2.8, massK: .14, mass0: 1.8, swing: .03, wake: .8, pullT: .8, free: .10 }, shape: { span: 7.05, chord: 1.72, tip: .52, struts: [-.55, 0, .55] }, art: 'fade' },
  light: { brand: 'bruma', name: 'Calma', kind: 'Light wind', bars: [7, 7, 7, 9, 2], line: 'No struts and almost no weight. Flies when the others stay on the beach, and flaps in a storm.', best: [10, 22], sim: { area: .93, slope: 4.3, stallA: .28, ind: .098, cd0: .060, turn: .205, quick: 10, range: .195, trim: -.122, massK: .095, mass0: .9, swing: .028, wake: .7, pullT: .8, flutter: .0055, vmax: 14.5, free: .12 }, shape: { span: 7.1, chord: 1.66, tip: .50, struts: [], tube: .085 }, art: 'mist' },
};
export const BOARDS = {
  round: { brand: 'levante', name: 'Tabla', kind: 'All-round', bars: [8, 6, 7, 7, 7], line: 'A bit of everything. You will not notice it, and that is the point.', sim: {}, shape: {}, feet: 'straps' },
  first: { brand: 'levante', name: 'Primera', kind: 'First board', bars: [3, 3, 4, 10, 7], line: 'Wide and soft. It gets going early and forgives a bad landing.', sim: { drag: 41, drag2: 1.70, grip: 1.02, pop: .80, turn: .80, hold: .95, chop: 600, land: 1.5, plough: 55, point: .50, sink: .8, spin: .92, keep: 1.2 }, shape: { L: 1.46, W: .45, rocker: .036 }, feet: 'straps' },
  air: { brand: 'skarv', name: 'Plank', kind: 'Big air', bars: [7, 6, 6, 9, 7], line: 'Holds a hard edge and soaks up a heavy landing.', sim: { drag: 49, drag2: 1.48, grip: 1.12, pop: 1.12, turn: .92, hold: 1.15, chop: 560, land: 1.2, plough: 104, sink: 1.06, point: .55, keep: 1.25 }, shape: { L: 1.37, W: .41, rocker: .054, square: .9 }, feet: 'straps' },
  free: { brand: 'buleria', name: 'Tacón', kind: 'Freestyle', bars: [9, 4, 5, 6, 10], line: 'Stiff, with boots bolted on. The most pop, and it hardly ever comes off your feet.', sim: { drag: 52, drag2: 1.45, grip: .90, pop: 1.24, turn: .86, hold: .90, chop: 360, land: -.4, plough: 98, point: .50, spin: .94, keep: 1.7 }, shape: { L: 1.40, W: .43, rocker: .058, square: 1.05 }, feet: 'boots' },
  door: { brand: 'bruma', name: 'Puerta', kind: 'Light wind', bars: [5, 9, 3, 5, 5], line: 'As big as a door. Rides in a breeze and points high upwind, but turns like a bus.', sim: { drag: 32, drag2: 1.62, grip: 1.15, pop: .86, turn: .70, hold: .9, chop: 380, land: -.8, plough: 42, point: .62, sink: .70, spin: .88, keep: 1.0 }, shape: { L: 1.62, W: .47, rocker: .022, square: 1.2 }, feet: 'straps' },
  wave: { brand: 'marejada', name: 'Espuma', kind: 'Strapless', bars: [3, 8, 9, 2, 2], line: 'Nothing holds it to your feet. Turns the quickest, and swims off the first time you fall.', sim: { drag: 39, drag2: 1.45, grip: .90, pop: .72, turn: 1.32, hold: .85, chop: 560, land: -1.8, plough: 60, point: .60, sink: .82, keep: .45 }, shape: { L: 1.72, W: .47, rocker: .05, surf: 1 }, feet: 'none' },
};
export const HARNESSES = {
  soft: { brand: 'levante', name: 'Boya', kind: 'Soft waist', bars: [5, 5, 10, 9], line: 'Moves with you. The quickest to roll and spin in.', sim: {}, c: ['#14181d', '#ea5a2d'] },
  hard: { brand: 'skarv', name: 'Spine', kind: 'Hard shell', bars: [9, 7, 8, 9], line: 'Spreads the pull over your whole back, so harder landings are fine.', sim: { land: 1.2, edge: .05, rot: .95, rehook: 0 }, c: ['#0d1013', '#e6f23c'] },
  seat: { brand: 'marejada', name: 'Silla', kind: 'Seat', bars: [7, 10, 4, 4], line: 'Sits low, so you can lean against the pull all day. Slow to turn in, and no handle passes.', sim: { land: .5, edge: .13, rot: .80, pass: false, rehook: .9 }, c: ['#2a625d', '#58d8c6'] },
};
// one click and you are off
export const SETS = [
  { id: 'easy', name: 'Easy', line: 'Forgives the most', kite: 'round', board: 'first', harness: 'seat' },
  { id: 'air', name: 'Big air', line: 'For height and hang time', kite: 'air', board: 'air', harness: 'hard' },
  { id: 'free', name: 'Freestyle', line: 'For unhooking', kite: 'open', board: 'free', harness: 'soft' },
];
export const ARTS = ['panel', 'rays', 'scribble', 'fade', 'mist'], DEFAULT = { kite: 'round', board: 'round', harness: 'soft', look: null };
export const BARS = { kite: ['Height', 'Turning', 'Forgiving', 'Light wind', 'Unhooked'], board: ['Pop', 'Upwind', 'Turning', 'Hard landings', 'Stays on'], harness: ['Hard landings', 'Holding the edge', 'Spinning', 'Hooking in'] };
export const PARTS = { kite: KITES, board: BOARDS, harness: HARNESSES };
// anything saved long ago, or typed by hand into the browser, becomes something that exists
export function tidy(g) {
  const o = { ...DEFAULT, ...(g && typeof g === 'object' ? g : {}) }; for (const k in PARTS) if (!Object.hasOwn(PARTS[k], o[k])) o[k] = DEFAULT[k];
  const l = o.look; o.look = l && typeof l === 'object' && Array.isArray(l.c) && l.c.length === 3 && l.c.every(c => /^#[0-9a-f]{6}$/i.test(c)) ? { c: [...l.c], art: ARTS.includes(l.art) ? l.art : 'panel', text: String(l.text ?? '').slice(0, 14) } : null; return { kite: o.kite, board: o.board, harness: o.harness, look: o.look };
}
export const look = g => { const k = KITES[g.kite]; return g.look || { c: BRANDS[k.brand].c, art: k.art, text: BRANDS[k.brand].name.toUpperCase() }; };
export const specs = g => ({ kiteSpec: KITES[g.kite].sim, boardSpec: { ...BOARDS[g.board].sim }, harness: HARNESSES[g.harness].sim });
