// The places you can ride. Each one is numbers and a few pictures; the code that draws and moves everything is the same.
// shore: where the waterline runs. bed: how fast it gets deep. bar: a shallow, o along from the jetty and d out from the shore (top < 0: always under water).
// big, dune, inland, hills: the land. water: its colour. swell: the big waves [length, height, angle], null for the ones from Tarifa. isle, bridge, barge, reef: only here.
const DEG = Math.PI / 180, sun = (az, el) => [Math.cos(az * DEG) * Math.cos(el * DEG), Math.sin(el * DEG), Math.sin(az * DEG) * Math.cos(el * DEG)];
const base = {
  shore: { base: 430, bends: [[46, .00153398, 1], [22, .00460194, .4], [7, .0122718, 0]] }, bed: { deep: 7.5, fall: .011, slope: .004 }, bar: { o: -230, d: 118, long: 46, wide: 9, top: .34 },
  beach: { rise: .055, flat: 2.1 }, rough: 2.6, big: { z: 900, wide: 330, high: 34 }, dune: 5.6, inland: 16, hills: { file: 'hills', high: 420 }, sand: [[.60, .47, .30], [.74, .61, .42]], green: 1, mills: true, grow: 'pines',
  water: { deep: [.0025, .028, .046], crest: [.012, .155, .150], clear: [.95, .23, .19], floor: [.50, .42, .29], glow: [.02, .20, .20] }, swell: null, chop: 1, start: 0, sea: { whales: true, fish: true, jelly: true },
};
const spot = o => ({ ...base, ...o });
export const SPOTS = {
  tarifa: spot({ name: 'Tarifa', land: 'Spain', line: 'Whitecaps, green hills and Morocco across the strait.', sun: [-.60, .285, .75], keeper: 'Paco', hello: 'Hola!' }),
};
export const SPOT0 = 'tarifa';
