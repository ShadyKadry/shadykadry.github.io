// To-dos: pure functions, no DOM.
//
// A to-do: { id, title, list, due ("YYYY-MM-DD" or ""), repeat, notes,
//            done (bool), doneAt (ISO date or null), createdAt }
// list: one of LISTS. repeat: '' | 'daily' | 'weekly' | 'monthly' | 'offdays'.
// Finishing a repeating to-do ticks it off and adds the next one.

import { addDays } from './dates.js';

export const LISTS = { work: 'Work', personal: 'Personal', study: 'Study', home: 'Home' };
export const REPEATS = { '': 'Doesn’t repeat', daily: 'Every day', weekly: 'Every week', monthly: 'Every month', offdays: 'Every day off' };

/**
 * The next date after `iso` for a repeat rule. 'offdays' needs isOff(iso) ->
 * true/false/null (null = not in the roster; those days count as off).
 */
export function nextDue(iso, repeat, isOff = null) {
  if (repeat === 'daily') return addDays(iso, 1);
  if (repeat === 'weekly') return addDays(iso, 7);
  if (repeat === 'monthly') {
    const [y, m, d] = iso.split('-').map(Number);
    const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); // days in next month
    const next = new Date(Date.UTC(y, m, Math.min(d, last)));
    return next.toISOString().slice(0, 10);
  }
  if (repeat === 'offdays') {
    for (let k = 1; k <= 60; k++) {
      const day = addDays(iso, k);
      if (!isOff || isOff(day) !== false) return day;
    }
    return addDays(iso, 1);
  }
  return null;
}

/** The first day from `fromIso` (inclusive) that is off in the roster, or null. */
export function nextDayOff(isOff, fromIso, maxDays = 60) {
  if (!isOff) return null;
  for (let k = 0; k < maxDays; k++) {
    const day = addDays(fromIso, k);
    if (isOff(day) === true) return day;
  }
  return null;
}

/** The first day from `fromIso` (inclusive) with a shift, or null. */
export function nextWorkDay(isOff, fromIso, maxDays = 60) {
  if (!isOff) return null;
  for (let k = 0; k < maxDays; k++) {
    const day = addDays(fromIso, k);
    if (isOff(day) === false) return day;
  }
  return null;
}

export function makeTodo({ title, list = 'personal', due = '', repeat = '', notes = '' }, id, today) {
  const t = String(title || '').trim();
  if (!t) throw new Error('A to-do needs a title.');
  return {
    id, title: t, list: LISTS[list] ? list : 'personal', due: due || '', repeat: REPEATS[repeat] !== undefined ? repeat : '',
    notes: String(notes || '').trim(), done: false, doneAt: null, createdAt: today,
  };
}

/**
 * Ticks a to-do off (or back on). Returns the new list of to-dos: a repeating
 * one also gets its next occurrence (with no due date, it repeats from today).
 */
export function toggleTodo(todos, id, today, makeId, isOff = null) {
  const out = todos.map((t) => ({ ...t }));
  const t = out.find((x) => x.id === id);
  if (!t) return out;
  t.done = !t.done;
  t.doneAt = t.done ? today : null;
  if (t.done && t.repeat) {
    // Done early: repeat from the due date. Done on time or late: from today.
    const from = t.due && t.due > today ? t.due : today;
    out.push({ ...t, id: makeId(), done: false, doneAt: null, due: nextDue(from, t.repeat, isOff), createdAt: today });
    t.repeat = ''; // the ticked copy no longer repeats; the new one carries the rule
  }
  return out;
}

/**
 * Groups open to-dos for display, optionally for one list:
 * overdue, today, upcoming (sorted by date), someday (no date); plus done
 * (finished in the last `doneDays` days, newest first).
 */
export function groupTodos(todos, today, { list = null, doneDays = 7 } = {}) {
  const mine = todos.filter((t) => !list || t.list === list);
  const open = mine.filter((t) => !t.done);
  const byDue = (a, b) => a.due.localeCompare(b.due) || a.createdAt.localeCompare(b.createdAt);
  return {
    overdue: open.filter((t) => t.due && t.due < today).sort(byDue),
    today: open.filter((t) => t.due === today),
    upcoming: open.filter((t) => t.due && t.due > today).sort(byDue),
    someday: open.filter((t) => !t.due),
    done: mine.filter((t) => t.done && t.doneAt && t.doneAt >= addDays(today, -doneDays))
      .sort((a, b) => b.doneAt.localeCompare(a.doneAt)),
  };
}

/** Open to-dos due today or earlier, by list: { work: 2, ... }. */
export function dueCounts(todos, today) {
  const out = {};
  for (const t of todos) if (!t.done && t.due && t.due <= today) out[t.list] = (out[t.list] || 0) + 1;
  return out;
}
