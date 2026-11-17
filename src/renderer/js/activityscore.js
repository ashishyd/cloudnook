import { kindOf } from './icons.js';

const KMH = { kmh: 1, mph: 1.609, ms: 3.6, kn: 1.852 };
const clamp = (n) => Math.max(0, Math.min(10, n));
const over = (v, lo, hi) => (v < lo ? lo - v : v > hi ? v - hi : 0);

// Each scorer takes metric hour data and returns 0-10. Thresholds are rules of thumb, not science.
const SCORERS = {
  run: (m, k) => (k === 'thunder' ? 0 : clamp(10 - over(m.temp, 6, 16) * 0.45 - rain(m, 6) - (m.wind > 25 ? (m.wind - 25) * 0.15 : 0) - (m.day ? 0 : 3) - (k === 'snow' ? 3 : 0))),
  cycle: (m, k) => (k === 'thunder' ? 0 : clamp(10 - over(m.temp, 12, 25) * 0.4 - rain(m, 6) - (m.wind > 20 ? (m.wind - 20) * 0.2 : 0) - (m.day ? 0 : 3) - (k === 'snow' ? 5 : 0))),
  laundry: (m) => (!m.day ? 0 : clamp(10 - (m.precip > 0.1 || m.pop >= 40 ? 8.5 : m.pop >= 20 ? 2 : 0) - (m.hum > 60 ? (m.hum - 60) * 0.12 : 0) - (m.temp < 8 ? (8 - m.temp) * 0.35 : 0) + Math.min(1.5, m.wind / 12))),
  stars: (m, k) => {
    if (m.day) return 0;
    const base = { clear: 10, partly: 6, cloudy: 2, fog: 1 }[k] ?? 0;
    return clamp(base - (m.vis < 10 ? (10 - m.vis) * 0.3 : 0) - (m.hum > 90 ? 1 : 0));
  },
};
const rain = (m, w) => (m.precip > 0.2 ? w : m.pop >= 50 ? w * 0.6 : m.pop >= 30 ? 1 : 0);

export const ACTIVITIES = [['run', 'Running'], ['cycle', 'Cycling'], ['laundry', 'Drying laundry'], ['stars', 'Stargazing']];

function metric(h, units) {
  const [t, w, p] = String(units || 'c|kmh|mm').split('|');
  return {
    t: h.t, day: !!h.day, code: h.code, pop: h.pop ?? 0, hum: h.hum ?? 50,
    temp: t === 'f' ? ((h.temp - 32) * 5) / 9 : h.temp,
    wind: (h.wind ?? 0) * (KMH[w] || 1),
    precip: (h.precip ?? 0) * (p === 'inch' ? 25.4 : 1),
    vis: (h.vis ?? 24000) / 1000,
  };
}

/** Next 24 hours scored per activity, plus the best run of hours (score within 1 of the peak, peak >= 5). */
export function scoreActivities(weather) {
  const now = weather?.current?.time;
  if (!now || !Array.isArray(weather.hourly)) return null;
  const from = `${now.slice(0, 13)}:00`;
  const next = weather.hourly.filter((h) => h.t >= from).slice(0, 24).map((h) => metric(h, weather.units));
  if (!next.length) return null;
  return ACTIVITIES.map(([id, label]) => {
    const hours = next.map((m) => ({ t: m.t, score: Math.round(SCORERS[id](m, kindOf(m.code))) }));
    const peak = Math.max(...hours.map((h) => h.score));
    let best = null;
    if (peak >= 5) {
      let a = hours.findIndex((h) => h.score === peak), b = a;
      while (a > 0 && hours[a - 1].score >= peak - 1) a--;
      while (b < hours.length - 1 && hours[b + 1].score >= peak - 1) b++;
      best = { start: hours[a].t, end: hours[b].t, score: peak };
    }
    return { id, label, hours, now: hours[0].score, best };
  });
}
