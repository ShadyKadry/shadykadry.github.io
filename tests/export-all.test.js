import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allForAI, collect, scrub } from '../js/export-all.js';
import { workoutWeek } from '../js/apps.js';

const mem = (data) => ({ getItem: (k) => (k in data ? data[k] : null) });

test('secrets are removed at any depth', () => {
  assert.deepEqual(scrub({ a: 1, token: 'x', nested: [{ passphrase: 'p', gistId: 'g', keep: 2 }], devices: { d1: { sub: {}, label: 'phone' } } }),
    { a: 1, nested: [{ keep: 2 }], devices: { d1: { label: 'phone' } } });
});

test('collects every app, never the sync settings', () => {
  const apps = collect(mem({
    'home:v1': JSON.stringify({ checkins: { '2026-12-19': { mood: 4 } } }),
    'workout-log:v1': JSON.stringify({ workouts: [{ date: '2026-12-17' }] }),
    'shift-rhythm:sync': JSON.stringify({ token: 'secret', gistId: 'abc' }),
  }));
  const md = allForAI(apps, '2026-12-19');
  assert.ok(!md.includes('secret') && !md.includes('abc'));
  assert.match(md, /## Workout Log/);
  assert.match(md, /Not used in this browser: .*Reading Log/);
});

test('workouts this week for the launcher', () => {
  const doc = { settings: { weeklyGoal: 3 }, workouts: [{ date: '2026-12-13' }, { date: '2026-12-14' }, { date: '2026-12-17' }] };
  assert.deepEqual(workoutWeek(doc, '2026-12-19'), { done: 2, goal: 3, training: false });
  assert.equal(workoutWeek(null, '2026-12-19'), null);
});
