// Runs in Europe/Berlin time, like the server container.
process.env.TZ = 'Europe/Berlin';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseShifts, remindersFor, dueNow, dayKey, at, messageFor, liveStreak } from '../server/schedule.mjs';

const ev = (day, start, end, endDay = day) => `BEGIN:VEVENT
UID:x
DTSTART;TZID=Europe/Berlin:${day.replaceAll('-', '')}T${start.replace(':', '')}00
DTEND;TZID=Europe/Berlin:${endDay.replaceAll('-', '')}T${end.replace(':', '')}00
SUMMARY:shift
END:VEVENT
`;
const cal = (...events) => parseShifts(`BEGIN:VCALENDAR\n${events.join('')}END:VCALENDAR\n`);
const hm = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const times = (day, shifts, prefs) => remindersFor(day, shifts, prefs).map((r) => `${r.kind} ${hm(r.at)}`);

test('Ts (on call) is ignored', () => {
  const ics = 'BEGIN:VEVENT\nUID:shift-2026-12-20-Ts@shift-rhythm\nDTSTART;TZID=Europe/Berlin:20261220T060000\nDTEND;TZID=Europe/Berlin:20261220T140000\nSUMMARY:x\nEND:VEVENT\nBEGIN:VEVENT\nUID:shift-2026-12-21-F@shift-rhythm\nDTSTART;TZID=Europe/Berlin:20261221T060000\nDTEND;TZID=Europe/Berlin:20261221T140000\nSUMMARY:y\nEND:VEVENT\n';
  const s = parseShifts(ics);
  assert.deepEqual(s.map((x) => x.code), ['F']);
  assert.deepEqual(times('2026-12-19', s), ['checkin 20:30', 'saver 22:30'], 'early Ts tomorrow does not pull the reminder earlier');
});

test('parses the feed', () => {
  const s = cal(ev('2026-12-14', '06:00', '14:00'));
  assert.equal(s.length, 1);
  assert.equal(hm(s[0].start), '06:00');
  assert.equal(s[0].start.getDate(), 14);
});

test('day off: 20:30, saver 22:30', () => {
  assert.deepEqual(times('2026-12-19', []), ['checkin 20:30', 'saver 22:30']);
});

test('early shift tomorrow: 19:30', () => {
  assert.deepEqual(times('2026-12-19', cal(ev('2026-12-20', '06:00', '14:00'))), ['checkin 19:30', 'saver 21:30']);
});

test('late shift: after it ends', () => {
  assert.deepEqual(times('2026-12-19', cal(ev('2026-12-19', '14:00', '22:00'))), ['checkin 22:30', 'saver 00:30']);
});

test('night shift: before you leave, no saver during work', () => {
  assert.deepEqual(times('2026-12-19', cal(ev('2026-12-19', '22:00', '06:00', '2026-12-20'))), ['checkin 20:30']);
});

test('long night 18-06: two hours before', () => {
  assert.deepEqual(times('2026-12-19', cal(ev('2026-12-19', '18:00', '06:00', '2026-12-20'))), ['checkin 16:00']);
});

test('fixed time, saver off, paused', () => {
  assert.deepEqual(times('2026-12-19', cal(ev('2026-12-19', '14:00', '22:00')), { mode: 'fixed', time: '21:00', saver: false }), ['checkin 21:00']);
  assert.deepEqual(times('2026-12-19', [], { mode: 'off' }), []);
});

test('saver never after 01:30', () => {
  assert.deepEqual(times('2026-12-19', [], { mode: 'fixed', time: '00:30' }), ['checkin 00:30', 'saver 01:30']);
});

test('dueNow sends once, only without a check-in, saver only with a streak', () => {
  const doc = { devices: { a: {} }, prefs: {}, lastCheckin: '2026-12-18', streak: 3 };
  const sent = new Set();
  const now = at('2026-12-19', '20:31');
  assert.equal(dayKey(now), '2026-12-19');
  assert.deepEqual(dueNow(now, doc, [], sent).map((r) => r.kind), ['checkin']);
  sent.add('2026-12-19:checkin');
  assert.deepEqual(dueNow(now, doc, [], sent), []);
  assert.deepEqual(dueNow(at('2026-12-19', '22:31'), doc, [], sent).map((r) => r.kind), ['saver']);
  assert.deepEqual(dueNow(at('2026-12-19', '22:31'), { ...doc, streak: 0 }, [], sent), []);
  assert.deepEqual(dueNow(now, { ...doc, lastCheckin: '2026-12-19' }, [], new Set()), []);
  assert.deepEqual(dueNow(at('2026-12-19', '21:30'), doc, [], new Set()), [], 'more than 45 min late: skip');
  assert.deepEqual(dueNow(now, { ...doc, devices: {} }, [], new Set()), []);
});

test('messages', () => {
  assert.match(messageFor('checkin', { streak: 5 }).body, /5-day/);
  assert.match(messageFor('saver', { streak: 5, freezes: 1 }).title, /5-day streak ends/);
  const doc = { streak: 2, open: { day: '2026-12-19', goals: [{ id: 'read' }, { id: 'study' }] } };
  assert.match(messageFor('checkin', doc, '2026-12-19').body, /Still open today: 📖 read and 🧠 cards\./);
  assert.doesNotMatch(messageFor('checkin', doc, '2026-12-20').body, /Still open/);
});

test('open workout goal in the reminder text', () => {
  const m = messageFor('checkin', { streak: 2, open: { day: '2026-12-24', goals: [{ id: 'read' }, { id: 'workout', label: 'Workout' }] } }, '2026-12-24');
  assert.match(m.body, /Still open today: 📖 read and 💪 workout\./);
});

test('weekly: free time on Sunday 18:00, review nudge at 11:00 on its day, each once', async () => {
  const { weeklyDue, weeklyMessage } = await import('../server/schedule.mjs');
  const devices = { a: {} };
  const doc = { devices, free: { week: '2026-12-21', lines: ['Tue 22 Dec: 15:00–23:00'] }, review: { week: '2026-12-14', day: '2026-12-16', done: false } };
  const sun = new Date(2026, 11, 20, 18, 5);
  assert.deepEqual(weeklyDue(sun, doc, [], new Set()).map((r) => r.key), ['2026-12-21:free']);
  assert.deepEqual(weeklyDue(sun, doc, [], new Set(['2026-12-21:free'])), []);
  assert.deepEqual(weeklyDue(new Date(2026, 11, 20, 17, 59), doc, [], new Set()), []);
  assert.match(weeklyMessage('free', doc, sun).body, /Tue 22 Dec/);
  assert.match(weeklyMessage('free', { ...doc, free: { week: '2026-12-14', lines: [] } }, sun).body, /Open Home/);
  const wed = new Date(2026, 11, 16, 11, 10);
  assert.deepEqual(weeklyDue(wed, doc, [], new Set()).map((r) => r.kind), ['review']);
  assert.deepEqual(weeklyDue(wed, { ...doc, review: { ...doc.review, done: true } }, [], new Set()), []);
  // Working at 18:00 on Sunday: sent 30 minutes after the shift.
  const shift = { start: new Date(2026, 11, 20, 14, 0), end: new Date(2026, 11, 20, 22, 0), code: 'S' };
  assert.deepEqual(weeklyDue(sun, doc, [shift], new Set()), []);
  assert.equal(weeklyDue(new Date(2026, 11, 20, 22, 31), doc, [shift], new Set())[0].kind, 'free');
  assert.deepEqual(weeklyDue(sun, { ...doc, prefs: { mode: 'off' } }, [], new Set()), []);
});

test('liveStreak: days missed since Home was last opened use freezes, then break the streak', () => {
  const doc = { devices: { a: {} }, streak: 40, freezes: 2, lastCheckin: '2026-12-20', updatedAt: at('2026-12-20', '21:00').getTime() };
  const live = (day, d = doc) => { const { streak, freezes, lost, missed } = liveStreak(d, day); return [streak, freezes, lost, missed]; };
  assert.deepEqual(live('2026-12-21'), [40, 2, 0, 0]);
  assert.deepEqual(live('2026-12-23'), [40, 0, 0, 2]);
  assert.deepEqual(live('2026-12-24'), [0, 0, 40, 3]);
  assert.deepEqual(live('2026-12-30'), [0, 0, 40, 9], 'two freezes cover the days that are too old');
  assert.match(messageFor('checkin', doc, '2026-12-30').body, /Last chance today/);
  assert.doesNotMatch(messageFor('checkin', doc, '2026-12-29').body, /Last chance/);
  assert.deepEqual(live('2026-12-31'), [0, 0, 0, 10], 'too late to fill in');
  // Home was opened on the 23rd without a check-in: both freezes are already used in the file.
  const opened = { ...doc, freezes: 0, updatedAt: at('2026-12-23', '15:00').getTime() };
  assert.deepEqual(live('2026-12-23', opened), [40, 0, 0, 2]);
  assert.deepEqual(live('2026-12-24', opened), [0, 0, 40, 3]);
  assert.deepEqual(live('2026-12-30', opened), [0, 0, 40, 9]);
  assert.deepEqual(live('2026-12-31', opened), [0, 0, 0, 10]);
  const m = messageFor('checkin', opened, '2026-12-24');
  assert.match(m.title, /Save your 40-day streak/);
  assert.match(m.body, /missed 3 days/);
  assert.match(messageFor('saver', doc, '2026-12-22').body, /you have 1\)/);
  assert.deepEqual(dueNow(at('2026-12-24', '22:31'), opened, [], new Set()), [], 'no saver for a broken streak');
});
