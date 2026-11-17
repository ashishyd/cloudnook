'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const hr = (hh, o = {}) => ({ t: `2026-10-05T${String(hh).padStart(2, '0')}:00`, temp: 12, hum: 50, pop: 5, precip: 0, code: 0, wind: 10, vis: 24000, day: hh >= 7 && hh < 19, ...o });
const wx = (hourly, units = 'c|kmh|mm') => ({ units, current: { time: '2026-10-05T09:20' }, hourly });
const by = (r, id) => r.find((a) => a.id === id);

test('good day: running scores high, stars are 0 in daylight, laundry is high', async () => {
  const { scoreActivities } = await import('../src/renderer/js/activityscore.js');
  const r = scoreActivities(wx([hr(9), hr(10), hr(11)]));
  assert.ok(by(r, 'run').now >= 9);
  assert.equal(by(r, 'stars').now, 0);
  assert.ok(by(r, 'laundry').now >= 8);
  assert.deepEqual(by(r, 'run').best, { start: '2026-10-05T09:00', end: '2026-10-05T11:00', score: by(r, 'run').now });
});

test('rain and thunder crush outdoor scores; clear nights favour stars', async () => {
  const { scoreActivities } = await import('../src/renderer/js/activityscore.js');
  const wet = scoreActivities(wx([hr(9, { precip: 2, pop: 90, code: 63 }), hr(10, { code: 95, precip: 3, pop: 90 })]));
  assert.ok(by(wet, 'run').now <= 5);
  assert.equal(by(wet, 'cycle').hours[1].score, 0);
  assert.ok(by(wet, 'laundry').now <= 3);
  assert.equal(by(wet, 'run').best, null);
  const night = scoreActivities(wx([hr(22), hr(23, { code: 3 })]));
  assert.ok(by(night, 'stars').hours[0].score >= 9);
  assert.ok(by(night, 'stars').hours[1].score <= 3);
});

test('imperial units are converted before scoring; no forecast gives null', async () => {
  const { scoreActivities } = await import('../src/renderer/js/activityscore.js');
  const c = scoreActivities(wx([hr(9, { temp: 12 })]));
  const f = scoreActivities(wx([hr(9, { temp: 53.6, wind: 10 / 1.609 })], 'f|mph|inch'));
  assert.equal(by(f, 'run').now, by(c, 'run').now);
  assert.equal(scoreActivities(null), null);
});
