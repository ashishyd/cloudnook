'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const wx = (time, code, day, d = { date: '2026-10-05', sunrise: '2026-10-05T07:30', sunset: '2026-10-05T19:00' }) =>
  ({ current: { time, code, day }, daily: [d] });

test('skyTheme follows conditions, goes warm near sunset, and is null without a forecast', async () => {
  const { skyTheme } = await import('../src/renderer/js/sky.js');
  assert.equal(skyTheme(null), null);
  const clear = skyTheme(wx('2026-10-05T13:00', 0, true));
  const rain = skyTheme(wx('2026-10-05T13:00', 63, true));
  const night = skyTheme(wx('2026-10-05T23:00', 0, false));
  const gold = skyTheme(wx('2026-10-05T18:30', 0, true));
  for (const t of [clear, rain, night, gold]) {
    assert.equal(t.tone, 'dark');
    assert.equal(t.bg.length, 3);
    for (const c of [...t.bg, t.accent]) assert.match(c, /^#[0-9a-f]{6}$/);
  }
  assert.notDeepEqual(clear.bg, rain.bg);
  assert.notDeepEqual(clear.bg, night.bg);
  assert.equal(gold.accent, '#ffb36b');
  assert.notEqual(clear.accent, '#ffb36b');
  assert.equal(skyTheme(wx('2026-10-05T18:30', 63, true)).accent, rain.accent);
});
