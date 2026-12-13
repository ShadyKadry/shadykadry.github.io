import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeTodo, toggleTodo, groupTodos, nextDue, nextDayOff, nextWorkDay, dueCounts } from '../js/todos.js';
import { daysOffFrom } from '../js/apps.js';
import { migrate, defaultState } from '../js/store.js';

let n = 0;
const id = () => `t${n++}`;
const today = '2027-01-13'; // a Wednesday

test('makeTodo trims, defaults and rejects empty titles', () => {
  const t = makeTodo({ title: '  Renew badge ', list: 'work' }, 'a', today);
  assert.deepEqual([t.title, t.list, t.due, t.repeat, t.done, t.createdAt], ['Renew badge', 'work', '', '', false, today]);
  assert.equal(makeTodo({ title: 'x', list: 'nonsense' }, 'b', today).list, 'personal');
  assert.throws(() => makeTodo({ title: '   ' }, 'c', today));
});

test('groups: overdue, today, upcoming by date, someday, recently done', () => {
  const todos = [
    makeTodo({ title: 'late', due: '2027-01-10' }, 'a', today),
    makeTodo({ title: 'now', due: today }, 'b', today),
    makeTodo({ title: 'later', due: '2027-01-20' }, 'c', today),
    makeTodo({ title: 'soon', due: '2027-01-15' }, 'd', today),
    makeTodo({ title: 'whenever' }, 'e', today),
    { ...makeTodo({ title: 'old done' }, 'f', today), done: true, doneAt: '2026-12-01' },
    { ...makeTodo({ title: 'done', list: 'work' }, 'g', today), done: true, doneAt: '2027-01-12' },
  ];
  const g = groupTodos(todos, today);
  assert.deepEqual(g.overdue.map((t) => t.title), ['late']);
  assert.deepEqual(g.today.map((t) => t.title), ['now']);
  assert.deepEqual(g.upcoming.map((t) => t.title), ['soon', 'later']);
  assert.deepEqual(g.someday.map((t) => t.title), ['whenever']);
  assert.deepEqual(g.done.map((t) => t.title), ['done']);
  assert.equal(groupTodos(todos, today, { list: 'work' }).done.length, 1);
  assert.deepEqual(dueCounts(todos, today), { personal: 2 });
});

test('ticking a repeating to-do adds the next one', () => {
  const weekly = makeTodo({ title: 'Timesheet', due: today, repeat: 'weekly' }, 'w', today);
  const after = toggleTodo([weekly], 'w', today, id);
  assert.equal(after.length, 2);
  assert.equal(after[0].done, true);
  assert.equal(after[0].repeat, '', 'the finished copy stops repeating');
  assert.deepEqual([after[1].due, after[1].done, after[1].repeat], ['2027-01-20', false, 'weekly']);
  // Done late: repeats from today, not from the old due date.
  const late = toggleTodo([{ ...weekly, due: '2027-01-01' }], 'w', today, id);
  assert.equal(late[1].due, '2027-01-20');
  // Unticking a plain to-do puts it back.
  const plain = makeTodo({ title: 'x' }, 'p', today);
  assert.equal(toggleTodo(toggleTodo([plain], 'p', today, id), 'p', today, id)[0].done, false);
});

test('repeat rules: monthly keeps the day where it can; every day off uses the roster', () => {
  assert.equal(nextDue('2027-01-31', 'monthly'), '2027-02-28');
  assert.equal(nextDue('2027-01-15', 'monthly'), '2027-02-15');
  assert.equal(nextDue('2027-12-10', 'monthly'), '2028-01-10');
  const roster = { '2027-01-14': 'F', '2027-01-15': 'F', '2027-01-16': '/', '2027-01-17': 'U' };
  const isOff = daysOffFrom({ roster, templates: [{ code: 'F', start: '06:00', end: '14:00' }] });
  assert.equal(nextDue(today, 'offdays', isOff), '2027-01-16');
  assert.equal(nextDayOff(isOff, '2027-01-14'), '2027-01-16');
  assert.equal(nextWorkDay(isOff, today), '2027-01-14');
  assert.equal(isOff('2027-02-01'), null, 'past the roster nobody knows');
  assert.equal(isOff.code('2027-01-17'), 'U');
  assert.equal(nextDayOff(null, today), null);
});

test('store migrates and rejects unknown data', () => {
  assert.deepEqual(migrate({ version: 1, todos: [] }).settings, defaultState().settings);
  assert.throws(() => migrate({ version: 2 }));
  assert.throws(() => migrate({ version: 1, todos: 'x' }));
});
