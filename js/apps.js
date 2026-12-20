// Read-only views of the other apps' data.
//
// All apps live on the same site (shadykadry.github.io/<app>/), so they share
// localStorage. Home reads their saved data and uses their own code (loaded
// from /<app>/js/...) for the numbers, so wake-up times or reviews due are
// exactly what each app shows. Nothing here ever writes to another app.
//
// Each summary returns null when that app hasn't been used in this browser,
// and throws only on real errors (the card then says so).

import { addDays } from './dates.js';

export const APPS = {
  shift: { name: 'Shift Rhythm', url: '/shift-rhythm/', key: 'shift-rhythm:v1', about: 'Sleep, roster, habits, people' },
  study: { name: 'Exam Study', url: '/cloud-study/', key: 'cloud-study:v1', about: 'ITIL 5 and Google Cloud' },
  reading: { name: 'Reading Log', url: '/reading-log/', key: 'reading-log:v1', about: 'Books and pages' },
  workout: { name: 'Workout Log', url: '/workout-log/', key: 'workout-log:v1', about: 'Sets, records, progress' },
};

/** The other apps' modules this page imports (the service worker caches them for offline use). */
export const FOREIGN_MODULES = [
  '/shift-rhythm/js/planner.js', '/shift-rhythm/js/dates.js', '/shift-rhythm/js/hours.js',
  '/shift-rhythm/js/habits.js', '/shift-rhythm/js/people.js',
  '/cloud-study/js/study.js', '/cloud-study/js/dates.js', '/cloud-study/js/terms.js',
  '/reading-log/js/reading.js', '/reading-log/js/dates.js',
  '/shift-rhythm/js/availability.js',
  '/workout-log/js/workouts.js', '/workout-log/js/dates.js', '/workout-log/js/parse.js', '/workout-log/js/exercises.js',
];

export function readApp(id, storage = globalThis.localStorage) {
  try {
    return JSON.parse(storage.getItem(APPS[id].key)) || null;
  } catch {
    return null;
  }
}

/**
 * isOff(iso) from Shift Rhythm's roster: true (day off), false (shift), or
 * null (past the end of the roster). isOff.code(iso) gives the shift code.
 */
export function daysOffFrom(doc) {
  if (!doc?.roster || !Object.keys(doc.roster).length) return null;
  const working = new Set((doc.templates || []).filter((t) => t.start && t.end).map((t) => t.code));
  const lastKnown = Object.keys(doc.roster).sort().at(-1);
  const isOff = (iso) => (iso > lastKnown ? null : !working.has(doc.roster[iso]));
  isOff.code = (iso) => doc.roster[iso] || null;
  return isOff;
}

const fmtClock = (abs) => {
  const m = ((abs % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Work: today's shift, its times, alarm and leave time, the next 7 days, this month's hours. */
export async function workSummary(doc, today) {
  if (!doc) return null;
  const [{ buildPlan }, { dayIndex }, { monthHours }] = await Promise.all([
    import('/shift-rhythm/js/planner.js'), import('/shift-rhythm/js/dates.js'), import('/shift-rhythm/js/hours.js'),
  ]);
  const plan = buildPlan({ roster: doc.roster, templates: doc.templates, sleep: doc.settings }, addDays(today, -1), addDays(today, 8));
  const dayStart = dayIndex(today) * 1440;
  const inToday = (e) => e.at >= dayStart && e.at < dayStart + 1440;
  const byCode = new Map(doc.templates.map((t) => [t.code, t]));
  const known = Object.keys(doc.roster).sort();
  const inRoster = (iso) => known.length && iso >= known[0] && iso <= known.at(-1);
  const shift = plan.days.get(today)?.shift ?? null;
  const alarm = plan.events.find((e) => e.kind === 'wake' && inToday(e));
  const leave = plan.events.find((e) => e.kind === 'leave' && inToday(e));
  const week = Array.from({ length: 7 }, (_, k) => {
    const iso = addDays(today, k);
    const code = doc.roster[iso] ?? null;
    const t = byCode.get(code);
    const name = t?.name ?? (code === 'U' ? 'Vacation' : code && code !== 'off' ? code : inRoster(iso) ? 'Day off' : null);
    return { iso, code: code === 'off' ? null : code, name, work: Boolean(t?.start) };
  });
  const [y, m] = today.split('-').map(Number);
  const hours = monthHours(doc.roster, doc.templates, y, m);
  return {
    shift: shift && { code: shift.code, name: shift.name, start: fmtClock(shift.start), end: fmtClock(shift.end) },
    code: doc.roster[today] ?? null,
    alarm: alarm ? fmtClock(alarm.at) : null,
    leave: leave ? fmtClock(leave.at) : null,
    tips: plan.days.get(today)?.tips ?? [],
    week,
    hours,
  };
}

/** Habits for today: target by today's shift, amount logged, done or rest day. */
export async function habitSummary(doc, today) {
  if (!doc?.habits?.length) return null;
  const { statusOn, streak } = await import('/shift-rhythm/js/habits.js');
  return doc.habits.map((h) => ({ name: h.name, unit: h.unit, ...statusOn(h, doc.habitLog, doc.roster || {}, today), streak: streak(h, doc.habitLog, doc.roster || {}, today) }));
}

/** People you're overdue to contact (never-contacted ones count too). */
export async function peopleSummary(doc, today) {
  if (!doc?.people?.length) return null;
  const { dueInfo, sortByDue } = await import('/shift-rhythm/js/people.js');
  return sortByDue(doc.people, today)
    .map((p) => ({ name: p.name, ...dueInfo(p, today) }))
    .filter((p) => p.status === 'overdue' || p.status === 'never');
}

/** Study: exam, days left, topic reviews and flashcards due today. */
export async function studySummary(doc, today) {
  if (!doc) return null;
  const [{ dueTopics, examOf }, { daysBetween }, terms] = await Promise.all([
    import('/cloud-study/js/study.js'), import('/cloud-study/js/dates.js'), import('/cloud-study/js/terms.js').catch(() => null),
  ]);
  const { due, fresh } = dueTopics(doc.topics || [], today);
  const cards = terms ? terms.dueCards(doc, today) : null;
  return {
    exam: doc.settings?.examName || examOf(doc.settings).name,
    daysLeft: doc.settings?.examDate ? daysBetween(today, doc.settings.examDate) : null,
    reviewsDue: due.length,
    notStarted: fresh.length,
    cardsDue: cards ? cards.seen.length : 0,
    cardsNew: cards ? cards.fresh.length : 0,
  };
}

/** Reading: books in progress with page and finish estimate. */
export async function readingSummary(doc, today) {
  if (!doc?.books?.length) return null;
  const { currentPage, progress, finishEstimate } = await import('/reading-log/js/reading.js');
  return doc.books.filter((b) => b.status === 'reading').map((b) => ({
    title: b.title, author: b.author, page: currentPage(b, doc.sessions || []), pages: b.pages,
    pct: progress(b, doc.sessions || []), finish: finishEstimate(b, doc.sessions || [], today),
  }));
}

/** Workouts this week (Monday to Sunday) against the weekly goal: { done, goal, training } or null. */
export function workoutWeek(doc, today) {
  if (!doc?.workouts) return null;
  const d = new Date(`${today}T12:00:00Z`);
  const monday = addDays(today, -((d.getUTCDay() + 6) % 7));
  const done = doc.workouts.filter((w) => w.date >= monday && w.date <= today).length;
  return { done, goal: doc.settings?.weeklyGoal || 3, training: Boolean(doc.active) };
}
