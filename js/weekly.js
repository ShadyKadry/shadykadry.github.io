// Free time and the weekly review, using Shift Rhythm's own planner (shifts,
// commute and sleep after nights), and what the home server needs to send the
// weekly notifications (see remind.js and server/schedule.mjs).

import { addDays } from './dates.js';
import { readApp, daysOffFrom } from './apps.js';
import { mondayOf, reviewDay } from './review.js';

/** Free blocks of 2h+ between 09:00 and 23:00, as lines like "Tue 22 Dec: 15:00–23:00". */
export async function freeLines(shift, fromIso, days, notBefore = -Infinity) {
  if (!shift?.roster || !Object.keys(shift.roster).length) return null;
  const [{ buildPlan }, { availabilityLines }] = await Promise.all([
    import('/shift-rhythm/js/planner.js'), import('/shift-rhythm/js/availability.js'),
  ]);
  const plan = buildPlan({ roster: shift.roster, templates: shift.templates, sleep: shift.settings }, addDays(fromIso, -1), addDays(fromIso, days + 1));
  return availabilityLines(plan, fromIso, days, { minMinutes: 120, notBefore });
}

/** The text to send yourself (WhatsApp "message yourself", or anywhere). */
export const freeMessage = (lines, title = 'My free time') =>
  (lines?.length ? `${title}:\n${lines.map((l) => `• ${l}`).join('\n')}` : `${title}: no free blocks of 2h+.`);

/** This week's review: { week (Monday), day (when it's due), done }. */
export function reviewInfo(state, today, shift = readApp('shift')) {
  const week = mondayOf(today);
  return { week, day: reviewDay(week, daysOffFrom(shift)), done: (state.reviews || []).some((r) => r.week === week) };
}

/** What reminders.json carries for the weekly notifications. */
export async function weeklyDoc(state, today) {
  const shift = readApp('shift');
  const nextMonday = addDays(mondayOf(today), 7);
  const lines = await freeLines(shift, nextMonday, 7).catch(() => null);
  return {
    free: lines ? { week: nextMonday, lines } : null,
    review: reviewInfo(state, today, shift),
  };
}
