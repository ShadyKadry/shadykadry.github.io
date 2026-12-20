import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayKind, mergeDaylio, moodByShift, moodValue, parseCsv, parseDaylio } from '../js/daylio.js';

const csv = `full_date,date,weekday,time,mood,activities,note_title,note
2026-12-18,December 18,Friday,21:10,good,"gym | friends",,"Nice ""day"""
2026-12-18,December 18,Friday,08:00,meh,work,,
2026-12-17,December 17,Thursday,22:00,rad,gym,Title,"two
lines"
2026-12-16,December 16,Wednesday,22:00,custom mood,,,
`;

test('csv with quotes and newlines', () => {
  assert.deepEqual(parseCsv('a,"b,c","d ""e"""\n1,2,3'), [['a', 'b,c', 'd "e"'], ['1', '2', '3']]);
});

test('daylio: moods, several entries a day, activities, notes, custom names', () => {
  assert.equal(moodValue('Rad'), 5);
  assert.equal(moodValue('schlecht'), 2);
  const r = parseDaylio(csv);
  assert.equal(r.entries, 3);
  assert.deepEqual(r.unknownMoods, ['custom mood']);
  assert.equal(r.days['2026-12-18'].mood, 4); // (4 + 3) / 2 rounds to 4
  assert.deepEqual(r.days['2026-12-18'].tags, ['gym', 'friends', 'work']);
  assert.equal(r.days['2026-12-18'].note, 'Nice "day"');
  assert.equal(r.days['2026-12-17'].note, 'Title: two lines');
  assert.throws(() => parseDaylio('a,b\n1,2'), /Daylio/);
});

test('merge: your own check-ins win', () => {
  const checkins = { '2026-12-18': { mood: 1, tags: [], note: '', at: 1 } };
  const added = mergeDaylio(checkins, parseDaylio(csv).days);
  assert.equal(added, 1);
  assert.equal(checkins['2026-12-18'].mood, 1);
  assert.equal(checkins['2026-12-17'].from, 'daylio');
});

test('mood by kind of shift', () => {
  const shift = {
    templates: [{ code: 'F', start: '06:00', end: '14:00' }, { code: 'Na', start: '22:00', end: '06:00' }, { code: 'LT', start: '06:00', end: '18:00' }, { code: 'S', start: '14:00', end: '22:00' }],
    roster: { '2026-12-01': 'F', '2026-12-02': 'F', '2026-12-03': 'F', '2026-12-04': 'Na', '2026-12-05': '', '2026-12-06': '', '2026-12-07': '', '2026-12-08': '', '2026-12-09': 'LT', '2026-12-10': 'S' },
  };
  assert.equal(dayKind(shift, '2026-12-05'), 'after-night');
  assert.equal(dayKind(shift, '2026-12-09'), 'long');
  assert.equal(dayKind(shift, '2026-12-10'), 'late');
  const c = (mood) => ({ mood, tags: [] });
  const checkins = { '2026-12-01': c(2), '2026-12-02': c(3), '2026-12-03': c(2), '2026-12-06': c(5), '2026-12-07': c(4), '2026-12-08': c(5) };
  const r = moodByShift(checkins, shift);
  assert.deepEqual(r.map((x) => x.kind), ['off', 'early']);
  assert.ok(r[0].diff > 0 && r[1].diff < 0);
});
