'use strict';

function pad(n) {
  return String(n).padStart(2, '0');
}

function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function nextDue(r) {
  const step = r.repeat === 'weekly' ? 7 * 864e5 : 864e5;
  let due = r.due;
  const now = Date.now();
  do {
    due += step;
    if (r.repeat === 'weekdays') {
      const day = new Date(due).getDay();
      if (day === 0 || day === 6) continue;
    }
  } while (due <= now || (r.repeat === 'weekdays' && [0, 6].includes(new Date(due).getDay())));
  return due;
}

function snoozeMs(minutes) {
  const m = Number(minutes);
  return (Number.isFinite(m) && m > 0 ? m : 10) * 60000;
}

const WHEN_KINDS = ['dry', 'rain', 'below', 'above'];

/** true/false for a weather condition, null when it cannot be judged (no weather, bad value). */
function whenMet(when, weather) {
  const c = weather?.current;
  if (!when || !c) return null;
  const v = Number(when.value);
  if (when.kind === 'dry') return Number.isFinite(c.precip) ? c.precip <= 0 : null;
  if (when.kind === 'rain') return Number.isFinite(c.precip) ? c.precip > 0 : null;
  if (!Number.isFinite(v) || !Number.isFinite(c.temp)) return null;
  if (when.kind === 'below') return c.temp <= v;
  if (when.kind === 'above') return c.temp >= v;
  return null;
}

/** Returns { reminders?, tasks?, changed } mutations applied in place. */
function processDueItems(state, now = Date.now()) {
  const events = [];
  let changed = false;
  let remindersChanged = false;
  const today = todayStr(new Date(now));
  const snooze = snoozeMs(state.settings?.snoozeMinutes);

  const reminders = state.reminders;
  if (Array.isArray(reminders)) {
    for (const r of reminders) {
      if (r.done || r.fired) continue;
      // A condition fires on the false -> true edge, so one already true when set does not ring at once.
      const met = r.when ? whenMet(r.when, state.weather) : null;
      if (met === false && !r.armed) { r.armed = true; changed = remindersChanged = true; }
      if (r.due > now && !(met === true && r.armed)) continue;
      changed = remindersChanged = true;
      r.armed = false;
      events.push({ kind: 'reminder', item: r, snooze });
      if (r.repeat && r.repeat !== 'none') {
        r.due = nextDue(r);
        r.fired = false;
      } else {
        r.fired = true;
      }
    }
  }

  const tasks = state.tasks;
  if (Array.isArray(tasks)) {
    for (const t of tasks) {
      if (t.done || !t.due || t.due > today) continue;
      if (t.notifiedOn === today) continue;
      t.notifiedOn = today;
      changed = true;
      events.push({ kind: 'task', item: t, snooze });
    }
  }

  return { changed, remindersChanged, events, snooze };
}

module.exports = { WHEN_KINDS, whenMet, nextDue, todayStr, snoozeMs, processDueItems };
