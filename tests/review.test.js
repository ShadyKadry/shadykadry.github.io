import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mondayOf, reviewDay, periodStats, statLines, weekPrompt, yearStats, yearPrompt } from '../js/review.js';

// Made-up data only.
const apps = {
  home: { checkins: { '2026-12-14': { mood: 4, tags: ['gym', 'friends'] }, '2026-12-15': { mood: 2, tags: ['tired'] }, '2026-11-02': { mood: 5, tags: [] } },
    todos: [{ done: true, doneAt: '2026-12-16' }, { done: false }] },
  shift: { templates: [{ code: 'F', start: '06:00', end: '14:00' }, { code: 'Ts', start: '09:00', end: '17:00' }, { code: 'U' }],
    roster: { '2026-12-14': 'F', '2026-12-15': 'F', '2026-12-16': 'U', '2026-12-17': '/' },
    checkins: { '2026-12-15': { quality: 3, hours: 6.5 }, '2026-12-16': { quality: 5, hours: 8.5 } },
    people: [{ name: 'Sam', contacts: ['2026-12-18'] }, { name: 'Alex', contacts: ['2026-11-01'] }] },
  reading: { sessions: [{ date: '2026-12-14', pages: 12 }, { date: '2026-12-15', pages: 8 }], books: [{ title: 'A Book', finishedAt: '2026-12-15T10:00:00Z' }] },
  study: { studyLog: { '2026-12-14': 15, '2026-12-20': 5 }, sessions: [{ date: '2026-12-16', minutes: 30 }] },
  workout: { workouts: [{ date: '2026-12-16', title: 'Push', minutes: 60 }, { date: '2026-11-03', type: 'legs' }] },
};

test('mondayOf and reviewDay', () => {
  assert.equal(mondayOf('2026-12-20'), '2026-12-14');
  assert.equal(mondayOf('2026-12-14'), '2026-12-14');
  const off = (iso) => ({ '2026-12-16': true }[iso] ?? false);
  assert.equal(reviewDay('2026-12-14', off), '2026-12-16');
  assert.equal(reviewDay('2026-12-14', () => false), '2026-12-20');
  assert.equal(reviewDay('2026-12-14', null), '2026-12-20');
});

test('periodStats: one week across all apps', () => {
  const s = periodStats(apps, '2026-12-14', '2026-12-20', { habits: [{ name: 'Guitar', done: 3, required: 4 }], hours: 16 });
  assert.equal(s.checkins, 2);
  assert.equal(s.mood, 3);
  assert.deepEqual(s.shifts, { F: 2 });
  assert.equal(s.sleep.quality, 4);
  assert.equal(s.sleep.hours, 7.5);
  assert.deepEqual(s.seen, ['Sam']);
  assert.equal(s.pages, 20);
  assert.deepEqual(s.finished, ['A Book']);
  assert.equal(s.cards, 20);
  assert.equal(s.studyMin, 30);
  assert.equal(s.workouts.length, 1);
  assert.equal(s.todosDone, 1);
  const lines = statLines(s);
  assert.ok(lines.some((l) => l.startsWith('Shifts: 2 (F ×2), 16 h')));
  assert.ok(lines.some((l) => l === 'Guitar: 3/4 days on target'));
});

test('weekPrompt includes goals, reflections and next week', () => {
  const s = periodStats(apps, '2026-12-14', '2026-12-20');
  const p = weekPrompt(s, { wins: 'trained twice', goals: [{ text: 'Two workouts' }] }, [{ text: 'Read 50 pages', done: false }], { free: ['Tue 22 Dec: all day'] });
  assert.match(p, /- Two workouts/);
  assert.match(p, /\[ \] Read 50 pages/);
  assert.match(p, /trained twice/);
  assert.match(p, /Tue 22 Dec: all day/);
  assert.match(p, /3 small, concrete goals/);
});

test('yearStats: months, best month and totals', () => {
  const y = yearStats(apps, 2026, { hoursByMonth: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100, 16], topExercises: [{ name: 'Bench', n: 2 }] });
  assert.equal(y.months[10].mood, 5);
  assert.equal(y.months[11].workouts, 1);
  assert.equal(y.bestMonth, 'Nov');
  assert.equal(y.worstMonth, 'Dec');
  assert.equal(y.total.hours, 116);
  assert.equal(y.total.workouts.length, 2);
  assert.match(yearPrompt(y), /Bench \(2×\)/);
});

test('AI questions never contain names of people', () => {
  const s = periodStats(apps, '2026-12-14', '2026-12-20');
  assert.ok(statLines(s).some((l) => l.includes('Sam')));
  const p = weekPrompt(s);
  assert.doesNotMatch(p, /Sam/);
  assert.match(p, /Saw or talked to 1 friend/);
  assert.doesNotMatch(yearPrompt(yearStats(apps, 2026)), /Sam|Alex/);
});

test('many workouts are summed up by kind', () => {
  const many = { workout: { workouts: Array.from({ length: 9 }, (_, i) => ({ date: `2026-03-0${i + 1}`, title: i % 3 ? 'Push' : 'Legs' })) } };
  const l = statLines(periodStats(many, '2026-03-01', '2026-03-31')).find((x) => x.startsWith('Workouts'));
  assert.equal(l, 'Workouts: 9 (Push ×6, Legs ×3)');
});
