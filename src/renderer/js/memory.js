import { describe, icon } from './icons.js';
import { esc, UNIT_SYM } from './util.js';

const FRESH_MS = 3 * 3600e3;

/** Compact record of the weather right now, kept with a note or a finished task; null if the forecast is stale or missing. */
export function stamp(weather, settings, now = Date.now()) {
  const c = weather?.current;
  if (!c || !Number.isFinite(c.temp) || !(weather.fetchedAt > now - FRESH_MS)) return null;
  return { at: now, temp: Math.round(c.temp), code: c.code, day: !!c.day, u: String(weather.units || '').startsWith('f') ? 'f' : 'c' };
}

export function stampHtml(wx, prefix = '') {
  if (!wx || !Number.isFinite(wx.temp)) return '';
  return `<span class="wxstamp" title="Weather when this happened">${icon(wx.code, wx.day, 'wxi')}${prefix ? `${esc(prefix)} ` : ''}${esc(describe(wx.code).toLowerCase())}, ${wx.temp}${UNIT_SYM.temp[wx.u] || '°'}</span>`;
}
