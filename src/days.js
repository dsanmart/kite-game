// Three kinds of day. Each has its own wind, kite, sea, sky and light. The sliders in the settings can still change the first three.
export const DAYS = {
  light: { name: 'Light', wind: 16, kite: 12, wave: .4, gust: .7, gustPro: .9, sky: 'sky_light', sunC: [1, .82, .60], sun: 6.0, colour: [1, .82, .60], day: 1.06, exposure: .80, env: .74, rain: 0 },
  levante: { name: 'Levante', wind: 30, kite: 9, wave: 1, gust: 1, gustPro: 1.4, sky: 'sky', sunC: [1, .80, .56], sun: 6.2, colour: [1, .80, .56], day: 1, exposure: .80, env: .72, rain: 0 },
  storm: { name: 'Storm', wind: 40, kite: 7, wave: 1.5, gust: 1.25, gustPro: 2.2, sky: 'sky_storm', sunC: [.12, .125, .125], sun: .95, colour: [.86, .93, 1], day: .60, exposure: .84, env: 1.2, rain: 1 },
};
// the same day at the spot you are at: its own name, wind and light. The sky with the land around it belongs to the spot
import { SPOT, spotId } from './sim/spot.js';
export function dayAt(id) {
  const d = DAYS[id] || DAYS.levante, q = SPOT.days[id], g = SPOT.gusty; if (spotId === 'tarifa') return d;
  const wild = id === 'storm' && SPOT.dust ? { rain: 0, sunC: [.62, .47, .30], sun: 3.4, colour: [1, .80, .55], day: .86, exposure: .78, env: .92 } : d.rain ? {} : { ...SPOT.light, ...(SPOT.light ? { colour: SPOT.light.sunC } : {}) };
  return { ...d, ...(q ? { name: q[0], wind: q[1], kite: q[2], wave: q[3] } : {}), gust: d.gust * g, gustPro: d.gustPro * g, sky: (id === 'storm' ? 'sky_storm_' : 'sky_') + spotId, ...wild };
}
