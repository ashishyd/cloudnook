'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const hr = (t, o = {}) => ({ t, day: true, precip: 0, pop: 10, temp: 18, ...o });
const wx = (hourly) => ({ current: { time: '2026-10-05T09:20' }, hourly });

test('bestWindow picks the longest dry daylight run from the current hour', async () => {
  const { bestWindow } = await import('../src/renderer/js/bestwindow.js');
  const w = bestWindow(wx([
    hr('2026-10-05T08:00'), hr('2026-10-05T09:00', { precip: 1 }), hr('2026-10-05T10:00'), hr('2026-10-05T11:00', { temp: 20 }),
    hr('2026-10-05T12:00', { pop: 80 }), hr('2026-10-05T13:00'), hr('2026-10-05T14:00'), hr('2026-10-05T15:00', { temp: 22 }),
    hr('2026-10-05T16:00', { day: false }),
  ]));
  assert.deepEqual(w, { start: '2026-10-05T13:00', end: '2026-10-05T15:00', hours: 3, temp: 19 });
});

test('bestWindow respects the due date and returns null with no 2 h window', async () => {
  const { bestWindow } = await import('../src/renderer/js/bestwindow.js');
  const h = [hr('2026-10-05T09:00', { precip: 2 }), hr('2026-10-05T10:00'), hr('2026-10-05T11:00', { pop: 90 }), hr('2026-10-06T10:00'), hr('2026-10-06T11:00')];
  assert.equal(bestWindow(wx(h), '2026-10-05'), null);
  assert.equal(bestWindow(wx(h), '2026-10-06').start, '2026-10-06T10:00');
  assert.equal(bestWindow(null), null);
});
