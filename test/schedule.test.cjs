'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { whenMet, nextDue, todayStr, snoozeMs, processDueItems } = require('../src/shared/schedule.cjs');

test('todayStr formats local date', () => {
  assert.match(todayStr(new Date(2026, 9, 5)), /^2026-10-05$/);
});

test('snoozeMs defaults to 10 minutes', () => {
  assert.equal(snoozeMs(), 10 * 60000);
  assert.equal(snoozeMs(30), 30 * 60000);
});

test('nextDue advances daily past now', () => {
  const now = Date.UTC(2026, 9, 5, 12);
  const r = { due: now - 1000, repeat: 'daily' };
  const due = nextDue(r);
  assert.ok(due > Date.now() - 1000);
});

test('processDueItems fires reminders and tasks once', () => {
  const now = Date.now();
  const today = todayStr(new Date(now));
  const state = {
    settings: { snoozeMinutes: 15 },
    reminders: [
      { id: 'r1', title: 'Call', due: now - 1000, fired: false, done: false, repeat: 'none' },
      { id: 'r2', title: 'Later', due: now + 60000, fired: false, done: false, repeat: 'none' },
    ],
    tasks: [
      { id: 't1', title: 'Pay bills', due: today, done: false },
      { id: 't2', title: 'Future', due: '2099-01-01', done: false },
    ],
  };
  const first = processDueItems(state, now);
  assert.equal(first.changed, true);
  assert.equal(first.events.length, 2);
  assert.equal(first.events[0].kind, 'reminder');
  assert.equal(first.events[1].kind, 'task');
  assert.equal(state.reminders[0].fired, true);
  assert.equal(state.tasks[0].notifiedOn, today);

  const second = processDueItems(state, now);
  assert.equal(second.changed, false);
  assert.equal(second.events.length, 0);
});

test('whenMet judges rain and temperature, null when unknown', () => {
  const w = { current: { precip: 0, temp: 2 } };
  assert.equal(whenMet({ kind: 'dry' }, w), true);
  assert.equal(whenMet({ kind: 'rain' }, w), false);
  assert.equal(whenMet({ kind: 'below', value: 3 }, w), true);
  assert.equal(whenMet({ kind: 'above', value: 3 }, w), false);
  assert.equal(whenMet({ kind: 'below' }, w), null);
  assert.equal(whenMet({ kind: 'dry' }, null), null);
  assert.equal(whenMet({ kind: 'nope' }, w), null);
});

test('condition reminder arms while false, fires on the edge, then re-arms', () => {
  const now = Date.now();
  const r = { id: 'c', title: 'Hang washing', due: now + 3600e3, fired: false, done: false, repeat: 'none', when: { kind: 'dry' } };
  const state = { reminders: [r], weather: { current: { precip: 1.2 } } };
  let out = processDueItems(state, now);
  assert.equal(out.events.length, 0);
  assert.equal(r.armed, true);
  assert.equal(out.remindersChanged, true);
  state.weather = { current: { precip: 0 } };
  out = processDueItems(state, now);
  assert.equal(out.events.length, 1);
  assert.equal(r.fired, true);
  assert.equal(r.armed, false);
});

test('condition already true when set does not fire; deadline still does', () => {
  const now = Date.now();
  const r = { id: 'c', title: 'x', due: now + 1000, fired: false, done: false, repeat: 'none', when: { kind: 'dry' } };
  const state = { reminders: [r], weather: { current: { precip: 0 } } };
  assert.equal(processDueItems(state, now).events.length, 0);
  assert.equal(processDueItems(state, now + 2000).events.length, 1);
});
