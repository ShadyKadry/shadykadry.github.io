// The daily check-in and its streak (Daylio meets Duolingo).
//
// A check-in is a mood (1–5), a few tags and an optional note: ten seconds.
// One check-in a day keeps the streak going. Shift work makes some days hard,
// so streak freezes cover a missed day: you earn one for every 7 days in a
// row (you can hold 2), and a missed day uses one up automatically.
//
// A "day" ends at 04:00, not midnight, so checking in after a late shift or
// during a night shift still counts for the day you lived.
//
// Data: state.checkins = { "2026-12-19": { mood, tags: [], note, at } }.

import { todayPlan } from './workout-plan.js';
import { addDays } from './dates.js';

export const DAY_STARTS_AT = 4; // hour
export const FREEZE_EVERY = 7;
export const MAX_FREEZES = 2;
export const MILESTONES = [3, 7, 14, 30, 50, 100, 150, 200, 365, 500, 1000];

export const MOODS = [
  { value: 5, face: '😄', label: 'Great' },
  { value: 4, face: '🙂', label: 'Good' },
  { value: 3, face: '😐', label: 'Okay' },
  { value: 2, face: '😕', label: 'Meh' },
  { value: 1, face: '😣', label: 'Bad' },
];
export const moodOf = (value) => MOODS.find((m) => m.value === value);

/** Default tags; your own tags are added under Settings-like "Edit tags" on the Daily page. */
export const DEFAULT_TAGS = [
  'slept well', 'tired', 'exercise', 'stretching', 'reading', 'study', 'guitar', 'Spanish',
  'friends', 'family', 'outside', 'work stress', 'good shift', 'healthy food', 'screens late',
];

/** The check-in day for a moment: before 04:00 counts as the day before. */
export function dayKey(date = new Date()) {
  const d = new Date(date.getTime() - DAY_STARTS_AT * 3600_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Walks every day from the first check-in to today and returns:
 * - current: the streak (today counts once checked in; not checking in yet
 *   today doesn't break it)
 * - best: the longest streak ever
 * - freezes: freezes held now
 * - frozen: the days a freeze covered (a Set of ISO dates)
 * - doneToday, total, atRisk (streak > 0 and not checked in today)
 */
export function streakInfo(checkins, today) {
  const days = Object.keys(checkins || {}).filter((d) => d <= today).sort();
  const result = { current: 0, best: 0, freezes: 0, frozen: new Set(), doneToday: Boolean(checkins?.[today]), total: days.length, atRisk: false };
  if (!days.length) return result;
  let streak = 0;
  let sinceFreeze = 0;
  let freezes = 0;
  const frozen = new Set();
  for (let d = days[0]; d <= today; d = addDays(d, 1)) {
    if (checkins[d]) {
      streak += 1;
      sinceFreeze += 1;
      if (sinceFreeze >= FREEZE_EVERY) {
        sinceFreeze = 0;
        if (freezes < MAX_FREEZES) freezes += 1;
      }
    } else if (d === today) {
      // Today isn't over yet.
    } else if (streak > 0 && freezes > 0) {
      freezes -= 1;
      frozen.add(d);
    } else {
      streak = 0;
      sinceFreeze = 0;
    }
    result.best = Math.max(result.best, streak);
  }
  return { ...result, current: streak, freezes, frozen, atRisk: streak > 0 && !result.doneToday };
}

/** How many days back you can still fill in. */
export const FILL_DAYS = 7;

/**
 * Days without a check-in that can still be filled in (oldest first): the last
 * FILL_DAYS days before today, but never before your very first check-in.
 */
export function missedDays(checkins, today) {
  const first = Object.keys(checkins || {}).sort()[0];
  if (!first) return [];
  return lastDays(checkins, addDays(today, -1), FILL_DAYS).filter((d) => !d.checkin && d.iso > first).map((d) => d.iso);
}

/** What the streak would be with those missed days filled in. */
export function streakIfFilled(checkins, today) {
  const filled = { ...checkins };
  for (const d of missedDays(checkins, today)) filled[d] = { mood: 3, tags: [], note: '' };
  return streakInfo(filled, today).current;
}

/** The milestone just reached with this streak length, or null. */
export const milestone = (n) => (MILESTONES.includes(n) ? n : null);

/** The next milestone above n. */
export const nextMilestone = (n) => MILESTONES.find((m) => m > n) ?? null;

/** Builds a check-in; throws a message meant for the user. */
export function makeCheckin({ mood, tags = [], note = '' }, at = Date.now()) {
  const m = Number(mood);
  if (!moodOf(m)) throw new Error('Pick how the day was first.');
  return { mood: m, tags: [...new Set(tags.map((t) => String(t).trim()).filter(Boolean))].slice(0, 20), note: String(note || '').trim().slice(0, 500), at };
}

/** The last n days (oldest first) with their check-in, if any. */
export function lastDays(checkins, today, n) {
  return Array.from({ length: n }, (_, k) => {
    const iso = addDays(today, k - n + 1);
    return { iso, checkin: checkins?.[iso] ?? null };
  });
}

/**
 * Daylio-style insight: average mood with and without each tag, for tags
 * used on at least 3 days and with at least 8 check-ins in total.
 * Sorted by the biggest difference; positive = better days.
 */
export function tagInsights(checkins) {
  const all = Object.values(checkins || {});
  if (all.length < 8) return [];
  const avg = (xs) => xs.reduce((s, c) => s + c.mood, 0) / xs.length;
  const tags = new Set(all.flatMap((c) => c.tags));
  return [...tags].map((tag) => {
    const withTag = all.filter((c) => c.tags.includes(tag));
    const without = all.filter((c) => !c.tags.includes(tag));
    if (withTag.length < 3 || !without.length) return null;
    return { tag, days: withTag.length, with: avg(withTag), diff: avg(withTag) - avg(without) };
  }).filter(Boolean).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
}

/** Pages read per day in Reading Log. */
const readingByDay = (reading) => (reading?.sessions || []).reduce((m, x) => ({ ...m, [x.date]: (m[x.date] || 0) + (x.pages || 0) }), {});

/** Study days in Exam Study: cards answered (studyLog) or a session logged. */
function studyByDay(study) {
  const m = { ...(study?.studyLog || {}) };
  const sessions = [...(study?.sessions || []), ...Object.values(study?.shelf || {}).flatMap((x) => x.sessions || [])];
  for (const x of sessions) m[x.date] = Math.max(m[x.date] || 0, 1);
  return m;
}

/**
 * The other apps' streaks, worked out with the same rules (freezes
 * included), from their data in this browser: { reading, study } or null each.
 */
export function appStreaks({ study, reading }, today) {
  const asDays = (m) => Object.fromEntries(Object.entries(m).filter(([, v]) => v > 0));
  return {
    reading: reading?.books?.length ? streakInfo(asDays(readingByDay(reading)), today) : null,
    study: study ? streakInfo(asDays(studyByDay(study)), today) : null,
  };
}

/**
 * Today's goals from all the apps (read-only): the check-in, plus whatever
 * you actually use, with each app's own daily target.
 * Each: { id, label, done, href, progress? }.
 */
export function dailyGoals({ checkedIn, shift, study, reading, workout }, today) {
  const goals = [{ id: 'checkin', label: 'Check in', done: checkedIn, href: '#/daily' }];
  if (reading?.books?.length) {
    const goal = reading.settings?.dailyGoal || 10;
    const pages = readingByDay(reading)[today] || 0;
    goals.push({ id: 'read', label: `Read ${goal} pages`, progress: `${Math.min(pages, goal)}/${goal}`, done: pages >= goal, href: '/reading-log/' });
  }
  if (study) {
    const goal = study.settings?.dailyCards || 15;
    const cards = study.studyLog?.[today] || 0;
    const session = (study.sessions || []).some((x) => x.date === today);
    goals.push({ id: 'study', label: `${goal} cards`, progress: `${Math.min(cards, goal)}/${goal}`, done: cards >= goal || session, href: '/cloud-study/#/cards' });
  }
  if (workout?.workouts) {
    // On days the workout plan picks (from your shifts) or you planned, and on any day you trained.
    const dates = workout.workouts.map((w) => w.date);
    const plan = todayPlan({ shift, workoutDates: dates, goal: workout.settings?.weeklyGoal || 3, overrides: workout.planDays || {} }, today);
    const trained = dates.includes(today) || Boolean(workout.active && workout.active.date === today && !workout.active.editing);
    if (plan.due || dates.includes(today)) goals.push({ id: 'workout', label: 'Workout', done: dates.includes(today), progress: trained && !dates.includes(today) ? 'in progress' : undefined, href: '/workout-log/' });
  }
  if (shift?.habits?.length) {
    const log = shift.habitLog?.[today] || {};
    goals.push({ id: 'habit', label: 'Log a habit', done: Object.values(log).some((v) => v > 0), href: '/shift-rhythm/' });
  }
  return goals;
}
