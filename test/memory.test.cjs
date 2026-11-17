'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');

const wx = (o = {}) => ({ fetchedAt: 1000, units: 'f|mph|inch', current: { temp: 66.4, code: 61, day: true }, ...o });

test('stamp keeps a compact record, with the unit it was measured in', async () => {
  const { stamp } = await import('../src/renderer/js/memory.js');
  assert.deepEqual(stamp(wx(), {}, 2000), { at: 2000, temp: 66, code: 61, day: true, u: 'f' });
  assert.equal(stamp(wx({ units: 'c|kmh|mm' }), {}, 2000).u, 'c');
});

test('stamp returns null for missing or stale weather', async () => {
  const { stamp } = await import('../src/renderer/js/memory.js');
  assert.equal(stamp(null, {}), null);
  assert.equal(stamp(wx(), {}, 1000 + 4 * 3600e3), null);
  assert.equal(stamp({ fetchedAt: 1000, current: { temp: NaN } }, {}, 2000), null);
});

test('stampHtml escapes and tolerates a missing stamp', async () => {
  const { stampHtml } = await import('../src/renderer/js/memory.js');
  assert.equal(stampHtml(null), '');
  assert.match(stampHtml({ temp: 19, code: 61, day: true, u: 'c' }, 'Done in'), /Done in light rain, 19°C/);
  assert.doesNotMatch(stampHtml({ temp: 19, code: 61, day: true, u: 'c' }, '<b>'), /<b>/);
});
