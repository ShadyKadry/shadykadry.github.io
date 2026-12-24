import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, streakInfo, makeCheckin, tagInsights, dailyGoals, appStreaks, milestone, nextMilestone, lastDays, missedDays, streakIfFilled } from '../js/daily.js';
import { addDays } from '../js/dates.js';

const c = (mood = 4, tags = []) => ({ mood, tags, note: '', at: 0 });
const run = (start, n, skip = []) => {
  const out = {};
  for (let k = 0; k < n; k++) { const d = addDays(start, k); if (!skip.includes(k)) out[d] = c(); }
  return out;
};

test('dayKey: before 04:00 counts as the day before', () => {
  assert.equal(dayKey(new Date(2026, 11, 19, 3, 59)), '2026-12-18');
  assert.equal(dayKey(new Date(2026, 11, 19, 4, 0)), '2026-12-19');
  assert.equal(dayKey(new Date(2026, 11, 19, 23, 30)), '2026-12-19');
});

test('streak counts days in a row; today not done yet keeps it', () => {
  const ci = run('2026-12-10', 5); // 10..14
  assert.equal(streakInfo(ci, '2026-12-14').current, 5);
  const s = streakInfo(ci, '2026-12-15');
  assert.equal(s.current, 5);
  assert.equal(s.atRisk, true);
  assert.equal(s.doneToday, false);
});

test('a missed day without a freeze resets the streak', () => {
  const ci = run('2026-12-10', 5);
  const s = streakInfo(ci, '2026-12-16');
  assert.equal(s.current, 0);
  assert.equal(s.best, 5);
});

test('7 days in a row earn a freeze that covers a missed day', () => {
  const ci = run('2026-12-01', 10, [7]); // 1..7 done, 8 missed, 9..10 done
  const s = streakInfo(ci, '2026-12-10');
  assert.equal(s.current, 9);
  assert.equal(s.freezes, 0);
  assert.ok(s.frozen.has('2026-12-08'));
});

test('freezes cap at 2', () => {
  const s = streakInfo(run('2026-11-01', 30), '2026-11-30');
  assert.equal(s.freezes, 2);
  assert.equal(s.current, 30);
});

test('empty and future data', () => {
  assert.equal(streakInfo({}, '2026-12-19').current, 0);
  assert.equal(streakInfo({ '2026-12-25': c() }, '2026-12-19').current, 0);
});

test('makeCheckin validates and cleans', () => {
  assert.throws(() => makeCheckin({ mood: 0 }), /Pick/);
  const x = makeCheckin({ mood: '4', tags: ['a', 'a', ' b ', ''], note: ' hi ' }, 1);
  assert.deepEqual(x, { mood: 4, tags: ['a', 'b'], note: 'hi', at: 1 });
});

test('milestones', () => {
  assert.equal(milestone(7), 7);
  assert.equal(milestone(8), null);
  assert.equal(nextMilestone(8), 14);
});

test('lastDays and insights', () => {
  const ci = {};
  for (let k = 0; k < 10; k++) ci[addDays('2026-12-01', k)] = c(k % 2 ? 5 : 2, k % 2 ? ['exercise'] : ['tired']);
  assert.equal(lastDays(ci, '2026-12-10', 7).length, 7);
  assert.equal(lastDays(ci, '2026-12-10', 7).at(-1).iso, '2026-12-10');
  const ins = tagInsights(ci);
  assert.equal(ins.find((i) => i.tag === 'exercise').diff, 3);
  assert.equal(ins.find((i) => i.tag === 'tired').diff, -3);
});

test('dailyGoals only lists apps in use, with each app target', () => {
  const t = '2026-12-19';
  assert.deepEqual(dailyGoals({ checkedIn: false }, t).map((g) => g.id), ['checkin']);
  const g = dailyGoals({
    checkedIn: true,
    reading: { books: [{}], settings: { dailyGoal: 10 }, sessions: [{ date: t, pages: 4 }, { date: t, pages: 7 }] },
    study: { settings: { dailyCards: 15 }, studyLog: { [t]: 3 }, sessions: [] },
    shift: { habits: [{}], habitLog: { [t]: { h1: 1 } } },
  }, t);
  assert.deepEqual(g.map((x) => [x.id, x.done, x.progress ?? null]), [['checkin', true, null], ['read', true, '10/10'], ['study', false, '3/15'], ['habit', true, null]]);
});

test('appStreaks use the same freeze rules', () => {
  const sessions = [];
  for (let k = 0; k < 10; k++) if (k !== 7) sessions.push({ date: addDays('2026-12-01', k), pages: 5 });
  const s = appStreaks({ reading: { books: [{}], sessions }, study: { studyLog: { '2026-12-09': 2 }, sessions: [{ date: '2026-12-10' }] } }, '2026-12-10');
  assert.equal(s.reading.current, 9);
  assert.equal(s.study.current, 2);
  assert.equal(appStreaks({}, '2026-12-10').reading, null);
});

test('workout goal on planned days, from the shift roster', async () => {
  const { dailyGoals } = await import('../js/daily.js');
  const shift = { templates: [{ code: 'LT', start: '06:00', end: '18:00' }], roster: { '2026-12-21': 'LT', '2026-12-22': 'LT', '2026-12-23': 'LT', '2026-12-24': '', '2026-12-27': 'LT' } };
  const workout = { settings: { weeklyGoal: 2 }, workouts: [], planDays: {} };
  const ids = (today, w = workout) => dailyGoals({ checkedIn: false, shift, workout: w }, today).map((g) => g.id);
  assert.ok(!ids('2026-12-21').includes('workout'), 'long day: no workout goal');
  assert.ok(ids('2026-12-24').includes('workout'), 'day off: workout goal');
  const done = dailyGoals({ checkedIn: false, shift, workout: { ...workout, workouts: [{ date: '2026-12-21' }] } }, '2026-12-21').find((g) => g.id === 'workout');
  assert.equal(done.done, true, 'a workout on any day shows as done');
  assert.ok(!ids('2026-12-24', { ...workout, planDays: { '2026-12-24': false } }).includes('workout'), 'ruled out by hand');
});

test('missed days can be filled in for a week, and bring the streak back', () => {
  const ci = run('2026-12-01', 20); // 1..20 Dec
  assert.deepEqual(missedDays(ci, '2026-12-21'), []);
  assert.deepEqual(missedDays(ci, '2026-12-24'), ['2026-12-21', '2026-12-22', '2026-12-23']);
  assert.equal(streakInfo(ci, '2026-12-24').current, 0);
  assert.equal(streakIfFilled(ci, '2026-12-24'), 23);
  assert.equal(missedDays(ci, '2026-12-31').length, 7, 'only the last 7 days');
  assert.equal(streakIfFilled(ci, '2026-12-31'), 7, 'older gaps stay');
  assert.deepEqual(missedDays({ '2026-12-23': c() }, '2026-12-24'), [], 'never before the first check-in');
  assert.deepEqual(missedDays({}, '2026-12-24'), []);
});
