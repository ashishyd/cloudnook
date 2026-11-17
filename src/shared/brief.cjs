'use strict';

const { todayStr } = require('./schedule.cjs');

const FRESH_MS = 3 * 3600e3;
const GRACE_MS = 10 * 60e3;
const MISSED_MS = 2 * 3600e3;

const clock = (h, c24) => (c24 ? `${String(h).padStart(2, '0')}:00` : `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`);
const clockAt = (d, c24) => {
  const mm = String(d.getMinutes()).padStart(2, '0');
  return c24 ? `${String(d.getHours()).padStart(2, '0')}:${mm}` : `${d.getHours() % 12 || 12}:${mm} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
};
const short = (s) => (s.length > 40 ? `${s.slice(0, 39)}…` : s);

function briefTarget(settings, d) {
  const [h, m] = /^\d{2}:\d{2}$/.test(settings?.briefTime || '') ? settings.briefTime.split(':').map(Number) : [8, 0];
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
}

const freshWeather = (state, now) => (state.weather?.fetchedAt > now - FRESH_MS ? state.weather : null);

/** 'skip' | 'wait' | 'send'. Waits briefly after launch/brief time so a fresh forecast can arrive. */
function briefStatus(state, now = Date.now(), startedAt = 0) {
  const s = state.settings || {};
  if (!s.brief || s.briefLast === todayStr(new Date(now))) return 'skip';
  const target = briefTarget(s, new Date(now));
  if (now < target || now - target > MISSED_MS) return 'skip';
  if (!freshWeather(state, now) && now < Math.max(startedAt, target) + GRACE_MS) return 'wait';
  return 'send';
}

function buildBrief(state, now = Date.now()) {
  const s = state.settings || {};
  const c24 = !!s.clock24;
  const today = todayStr(new Date(now));
  const lines = [];
  let rainFrom = null;

  const w = freshWeather(state, now);
  if (w?.daily?.[0] && w.current?.time) {
    const d = w.daily[0];
    const sym = String(w.units || '').startsWith('f') ? '°F' : '°C';
    lines.push(`${Math.round(d.max)}${sym} high, ${Math.round(d.min)}${sym} low · rain chance ${Math.round(d.pop ?? 0)}%`);
    const from = `${w.current.time.slice(0, 13)}:00`;
    const hit = (w.hourly || []).find((h) => h.t >= from && h.t.slice(0, 10) === w.current.time.slice(0, 10) && (h.precip > 0 || h.pop >= 60));
    if (hit) {
      rainFrom = +hit.t.slice(11, 13);
      lines.push(hit.t.slice(0, 13) === from.slice(0, 13) ? 'Rain around now.' : `Rain likely from ${clock(rainFrom, c24)}.`);
    }
  }

  const due = (state.tasks || []).filter((t) => !t.done && t.due && t.due <= today);
  if (due.length) lines.push(`${due.length} ${due.length === 1 ? 'task' : 'tasks'} due or overdue.`);
  const clash = due.filter((t) => t.outdoor);
  if (rainFrom != null) for (const t of clash.slice(0, 2)) lines.push(`“${short(t.title)}” is outdoors, and rain is on the way.`);

  const end = new Date(now); end.setHours(23, 59, 59, 999);
  const rems = (state.reminders || []).filter((r) => !r.done && !r.fired && r.due >= now && r.due <= end.getTime()).sort((a, b) => a.due - b.due);
  if (rems.length) {
    lines.push(`${rems.length} ${rems.length === 1 ? 'reminder' : 'reminders'} today, next: ${short(rems[0].title)} at ${clockAt(new Date(rems[0].due), c24)}.`);
  }

  return { title: 'Cloudnook morning brief', body: lines.length ? lines.join('\n') : 'Nothing planned today. Enjoy the day.' };
}

module.exports = { briefStatus, buildBrief };
