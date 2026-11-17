'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { briefStatus, buildBrief } = require('../src/shared/brief.cjs');

const at = (h, m = 0) => new Date(2026, 9, 5, h, m).getTime();
const hr = (t, o = {}) => ({ t, precip: 0, pop: 10, ...o });
const base = (extra = {}) => ({
  settings: { brief: true, briefTime: '08:00', clock24: false, ...extra.settings },
  tasks: [], reminders: [],
  weather: {
    fetchedAt: at(8, 0), units: 'c|kmh|mm', current: { time: '2026-10-05T08:20' },
    daily: [{ max: 21.4, min: 12.2, pop: 70 }],
    hourly: [hr('2026-10-05T08:00'), hr('2026-10-05T09:00'), hr('2026-10-05T17:00', { pop: 80 })],
  },
  ...extra.rest,
});

test('briefStatus: off, too early, sent today, missed, wait for forecast, send', () => {
  assert.equal(briefStatus(base({ settings: { brief: false } }), at(8, 5)), 'skip');
  assert.equal(briefStatus(base(), at(7, 59)), 'skip');
  assert.equal(briefStatus(base({ settings: { briefLast: '2026-10-05' } }), at(8, 5)), 'skip');
  assert.equal(briefStatus(base(), at(10, 30)), 'skip');
  const stale = base(); stale.weather.fetchedAt = at(1);
  assert.equal(briefStatus(stale, at(8, 1), at(8, 0)), 'wait');
  assert.equal(briefStatus(stale, at(8, 12), at(8, 0)), 'send');
  assert.equal(briefStatus(base(), at(8, 1), at(8, 0)), 'send');
});

test('buildBrief joins weather, tasks, reminders and flags an outdoor clash', () => {
  const s = base({ rest: {
    tasks: [
      { id: 'a', title: 'Go for a run', due: '2026-10-05', done: false, outdoor: true },
      { id: 'b', title: 'Report', due: '2026-10-04', done: false },
      { id: 'c', title: 'Done', due: '2026-10-05', done: true },
    ],
    reminders: [{ id: 'r', title: 'Call Sam', due: at(14, 30), fired: false, done: false }],
  } });
  const { body } = buildBrief(s, at(8, 5));
  assert.match(body, /21°C high, 12°C low · rain chance 70%/);
  assert.match(body, /Rain likely from 5 PM/);
  assert.match(body, /2 tasks due or overdue/);
  assert.match(body, /“Go for a run” is outdoors/);
  assert.match(body, /1 reminder today, next: Call Sam at 2:30 PM/);
});

test('buildBrief with nothing planned and no forecast still says something', () => {
  const s = base(); s.weather = null;
  assert.match(buildBrief(s, at(8, 5)).body, /Nothing planned/);
});
