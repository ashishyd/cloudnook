import { SKY } from './scene.js';
import { kindOf } from './icons.js';

const ACCENT = { clear: '#ffd166', partly: '#ffd166', cloudy: '#9fc5ff', fog: '#b8c4d0', drizzle: '#7cc4ff', rain: '#7cc4ff', snow: '#cfe6ff', thunder: '#c4b5fd' };

// Darken toward black so light text stays readable on every sky.
const dim = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  return `#${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * (1 - k)).toString(16).padStart(2, '0')).join('')}`;
};
const mins = (s) => +s.slice(11, 13) * 60 + +s.slice(14, 16);

/** A dark theme painted from the real sky at the location; null until there is a forecast. */
export function skyTheme(weather) {
  const c = weather?.current;
  if (!c?.time) return null;
  const kind = kindOf(c.code);
  const [top, bot] = SKY[kind][c.day ? 'day' : 'night'];
  const d = weather.daily?.[0];
  const near = (ev) => d?.date === c.time.slice(0, 10) && ev && Math.abs(mins(c.time) - mins(ev)) <= 45;
  const golden = ['clear', 'partly', 'cloudy'].includes(kind) && (near(d?.sunrise) || near(d?.sunset));
  return golden
    ? { name: 'Sky', tone: 'dark', bg: [dim(top, 0.6), '#5e2a4a', '#a84a2e'], accent: '#ffb36b' }
    : { name: 'Sky', tone: 'dark', bg: [dim(top, 0.6), dim(top, 0.35), dim(bot, 0.5)], accent: ACCENT[kind] };
}
