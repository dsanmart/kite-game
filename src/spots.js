// The places you can ride. Each one is numbers and a few pictures; the code that draws and moves everything is the same.
// shore: where the waterline runs. bed: how fast it gets deep. bar: a shallow, o along from the jetty and d out from the shore (top < 0: always under water). calm: how flat it leaves the water behind it.
// big, dune, inland, hills: the land. air: how hazy it is, airY: how high the sky is looked up for the colour of the haze. water: its colour. swell: the big waves [length, height, angle], null for the ones from Tarifa. days: what each kind of wind is called here and how hard it blows.
// isle, reef, bridge, barge, current: only where they exist.
const DEG = Math.PI / 180, sun = (az, el) => [Math.cos(az * DEG) * Math.cos(el * DEG), Math.sin(el * DEG), Math.sin(az * DEG) * Math.cos(el * DEG)];
const base = {
  shore: { base: 430, bends: [[46, .00153398, 1], [22, .00460194, .4], [7, .0122718, 0]] }, bed: { deep: 7.5, fall: .011, slope: .004 }, bar: { o: -230, d: 118, long: 46, wide: 9, top: .34 }, calm: 1,
  beach: { rise: .055, flat: 2.1 }, rough: 2.6, big: { z: 900, wide: 330, high: 34 }, dune: 5.6, inland: 16, hills: { file: 'hills', high: 420 }, sand: [[.60, .52, .405], [.72, .635, .51]], air: 1, green: 1, mills: true, tree: 'pine',
  water: { deep: [.0025, .028, .046], crest: [.012, .155, .150], clear: [.95, .23, .19], floor: [.50, .42, .29], glow: [.02, .20, .20] }, swell: null, chop: 1, gusty: 1, start: 0, whales: true, salt: true, days: {}, light: null,
};
const spot = o => ({ ...base, ...o });
export const SPOTS = {
  tarifa: spot({ name: 'Tarifa', land: 'Spain', line: 'Whitecaps, green hills and Morocco across the strait', sun: [-.60, .285, .75], keeper: 'Paco', hello: 'Hola!' }),
  // a shallow lagoon in the desert: flat, warm, steady. The island is a long way downwind
  dakhla: spot({ name: 'Dakhla', land: 'Sahara', line: 'A flat lagoon in the desert. The best place to learn', sun: sun(110, 42), keeper: 'Brahim', hello: 'Salam! Labas?', easy: true,
    shore: { base: 430, bends: [[60, .00153398, 2.2], [18, .00460194, 1.1], [5, .0122718, 2]] }, bed: { deep: 2.1, fall: .030, slope: .0007 }, bar: { o: -230, d: 100, long: 70, wide: 11, top: .30 }, isle: { o: 40, d: 520, long: 78, wide: 50, high: 12 },
    beach: { rise: .040, flat: 1.7 }, rough: 1.6, big: { z: 900, wide: 360, high: 20 }, inland: 5, hills: { file: 'hills_dakhla', high: 100 }, sand: [[.61, .50, .365], [.74, .625, .475]], air: 1.25, green: .55, mills: false, tree: 'none',
    water: { deep: [.006, .060, .070], crest: [.02, .22, .20], clear: [.55, .10, .075], floor: [.74, .62, .42], glow: [.03, .30, .28] }, chop: .62, gusty: .65, start: -700, whales: false, dust: true,
    swell: [[9, .050, .1], [7, .045, -.3], [5.5, .040, .5], [4.4, .035, -.6], [3.6, .030, .2], [3, .026, -.2], [2.5, .020, .7], [2.1, .017, -.8], [1.8, .014, .1], [1.5, .011, -.4], [1.3, .009, .9], [1.1, .007, -1]],
    days: { light: ['Morning', 15, 12, 1], levante: ['Trade wind', 25, 9, 1], storm: ['Desert wind', 35, 7, 1.4] }, light: { sunC: [1, .955, .885], sun: 6.6, exposure: .65, env: .78 } }),
  // long clean swell and a wind they call the Doctor
  capetown: spot({ name: 'Cape Town', land: 'South Africa', line: 'Big swell, hard gusts and Table Mountain over the bay', sun: sun(122, 16), keeper: 'Sipho', hello: 'Howzit!',
    shore: { base: 430, bends: [[34, .00153398, .2], [12, .00460194, 2.4], [4, .0122718, 1]] }, bed: { deep: 9, fall: .0085, slope: .006 }, bar: { o: -230, d: 118, long: 46, wide: 9, top: -3.2 }, calm: 0,
    beach: { rise: .050, flat: 2.0 }, rough: 3.4, big: { z: 900, wide: 420, high: 9 }, dune: 6.4, inland: 7, hills: { file: 'hills_capetown', high: 100 }, sand: [[.61, .565, .485], [.75, .705, .62]], air: .8, green: 1, mills: false, tree: 'bush',
    water: { deep: [.003, .022, .034], crest: [.012, .120, .125], clear: [1.1, .32, .24], floor: [.55, .49, .38], glow: [.02, .15, .16] }, gusty: 1.3,
    swell: [[105, .74, .10], [82, .54, -.12], [60, .34, .20], [38, .22, .35], [24, .16, -.30], [15, .11, .50], [10, .085, -.5], [7.5, .065, .7], [5.8, .050, -.2], [4.5, .036, .9], [3.5, .026, -1], [2.8, .019, .3]],
    days: { light: ['Light', 18, 12, .6], levante: ['Cape Doctor', 32, 9, 1], storm: ['Black southeaster', 42, 7, 1.35] } }),
  // turquoise inside the reef, a wave outside it
  lemorne: spot({ name: 'Le Morne', land: 'Mauritius', line: 'A turquoise lagoon, and One Eye breaking on the reef', sun: sun(120, 38), keeper: 'Jean-Marc', hello: 'Bonzour!',
    shore: { base: 430, bends: [[30, .00153398, 3.1], [14, .00460194, .9], [6, .0122718, 2.6]] }, bed: { deep: 9, fall: .0075, slope: .008 }, bar: { o: -60, d: 235, long: 330, wide: 24, top: -.55 }, reef: { grow: .95, off: 36, wide: 30 },
    beach: { rise: .062, flat: 1.9 }, rough: 1.4, big: { z: 900, wide: 330, high: 5 }, dune: 4.2, inland: 9, hills: { file: 'hills_lemorne', high: 420 }, sand: [[.64, .59, .505], [.76, .715, .625]], green: 1, mills: false, tree: 'palm',
    water: { deep: [.002, .034, .062], crest: [.012, .170, .180], clear: [.50, .085, .055], floor: [.80, .74, .62], glow: [.03, .33, .34] }, chop: .85, gusty: .85, start: 255,
    swell: [[88, .60, .06], [66, .40, -.15], [44, .25, .2], [28, .18, -.3], [18, .135, .45], [12, .10, -.5], [8.8, .075, .3], [6.8, .055, -.8], [5.3, .042, .7], [4.2, .031, -.2], [3.4, .023, 1], [2.7, .016, -.9]],
    days: { light: ['Light', 15, 12, .7], levante: ['Trade wind', 25, 9, 1], storm: ['Winter trades', 35, 7, 1.35] }, light: { sunC: [1, .955, .885], sun: 6.6, exposure: .65, env: .78 } }),
  // a wide river between walls of basalt. The wind blows up it and the water runs down it, so the waves stand up
  hoodriver: spot({ name: 'Hood River', land: 'Oregon', line: 'A gusty river, a barge to jump and a bridge to dodge', sun: sun(140, 31), keeper: 'Walt', hello: 'Hey there!',
    shore: { base: 430, bends: [[26, .00153398, 1.4], [20, .00460194, 3], [9, .0122718, .6]] }, bed: { deep: 8, fall: .016, slope: .002 }, bar: { o: -230, d: 112, long: 52, wide: 10, top: .32 }, bridge: { o: 330, from: 34, step: 54, n: 14, leg: [2.6, 5.4], high: 16.5 }, barge: { d: 330, long: 31, wide: 5.6, high: 2.7, v: 3.4 }, current: -.35,
    beach: { rise: .058, flat: 2.0 }, rough: 1.8, big: { z: 900, wide: 330, high: 12 }, dune: 4.6, inland: 12, hills: { file: 'hills_hoodriver', high: 700 }, sand: [[.33, .295, .245], [.44, .395, .335]], air: .8, airY: .30, green: 1, mills: false, tree: 'fir',
    water: { deep: [.010, .024, .022], crest: [.035, .078, .056], clear: [1.9, 1.05, 1.25], floor: [.30, .25, .18], glow: [.03, .06, .045] }, gusty: 1.5, whales: false, salt: false,
    swell: [[26, .30, .05], [21, .26, -.12], [17, .22, .18], [13.5, .18, -.25], [11, .14, .3], [8.8, .10, -.4], [7, .075, .6], [5.6, .055, -.3], [4.5, .040, .9], [3.6, .030, -.9], [2.9, .021, .2], [2.3, .015, -.6]],
    days: { light: ['Light', 16, 12, .5], levante: ['Westerly', 27, 9, 1], storm: ['Nuclear', 38, 7, 1.4] }, light: { sunC: [1, .94, .86], sun: 6.4, exposure: .74, env: .74 } }),
};
export const SPOT0 = 'tarifa';
