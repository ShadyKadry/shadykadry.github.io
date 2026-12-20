// The weekly review and the year in review: numbers from every app, plus a
// ready-made question for an AI chat. Pure functions (no DOM, no other apps'
// code), so they can be tested. Anything that needs another app's own logic
// (habit targets, hours worked, records) is worked out by the view and passed in.

import { addDays } from './dates.js';
import { moodOf } from './daily.js';

const between = (iso, from, to) => iso >= from && iso <= to;
const round1 = (n) => Math.round(n * 10) / 10;
const avg = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Monday of the week an ISO date is in. */
export function mondayOf(iso) {
  const day = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return addDays(iso, -((day + 6) % 7));
}

/**
 * The day this week's review is due: the first day off from Monday on, or
 * Sunday if the whole week is shifts. isOff(iso) → true / false / null.
 */
export function reviewDay(monday, isOff) {
  for (let k = 0; k < 7; k++) if (isOff?.(addDays(monday, k)) === true) return addDays(monday, k);
  return addDays(monday, 6);
}

/** Mood, tags and count from Home check-ins between from and to (inclusive). */
function moodStats(checkins, from, to) {
  const days = Object.entries(checkins || {}).filter(([d]) => between(d, from, to));
  const tags = new Map();
  for (const [, c] of days) for (const t of c.tags || []) tags.set(t, (tags.get(t) || 0) + 1);
  const mood = avg(days.map(([, c]) => c.mood).filter(Number.isFinite));
  return {
    checkins: days.length,
    mood: mood == null ? null : round1(mood),
    tags: [...tags].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([t, n]) => ({ tag: t, n })),
    best: days.filter(([, c]) => c.mood >= 4).map(([d]) => d),
    worst: days.filter(([, c]) => c.mood <= 2).map(([d]) => d),
  };
}

/**
 * Everything worth looking back on for the days from..to.
 * apps = { home, shift, reading, study, workout } (each app's saved data or null);
 * extra = { habits: [{ name, done, required }], hours: number|null, records: [text] }.
 */
export function periodStats(apps, from, to, extra = {}) {
  const { home, shift, reading, study, workout } = apps;
  const working = new Set((shift?.templates || []).filter((t) => t.start && t.end).map((t) => t.code));
  const shifts = {};
  for (const [d, code] of Object.entries(shift?.roster || {})) {
    if (between(d, from, to) && working.has(code)) shifts[code] = (shifts[code] || 0) + 1;
  }
  const sleepDays = Object.entries(shift?.checkins || {}).filter(([d]) => between(d, from, to)).map(([, c]) => c);
  const seen = (shift?.people || []).filter((p) => (p.contacts || []).some((d) => between(d, from, to))).map((p) => p.name);
  const sessions = (reading?.sessions || []).filter((s) => between(s.date, from, to));
  const finished = (reading?.books || []).filter((b) => b.finishedAt && between(b.finishedAt.slice(0, 10), from, to)).map((b) => b.title);
  const cards = Object.entries(study?.studyLog || {}).filter(([d]) => between(d, from, to)).reduce((a, [, n]) => a + (Number(n) || 0), 0);
  const studyMin = (study?.sessions || []).filter((s) => between(s.date, from, to)).reduce((a, s) => a + (Number(s.minutes) || 0), 0);
  const workouts = (workout?.workouts || []).filter((w) => between(w.date, from, to)).sort((a, b) => a.date.localeCompare(b.date));
  const todosDone = (home?.todos || []).filter((t) => t.done && t.doneAt && between(t.doneAt, from, to)).length;
  return {
    from, to,
    ...moodStats(home?.checkins, from, to),
    shifts,
    shiftCount: Object.values(shifts).reduce((a, b) => a + b, 0),
    hours: extra.hours ?? null,
    sleep: {
      nights: sleepDays.length,
      quality: sleepDays.length ? round1(avg(sleepDays.map((c) => c.quality).filter(Number.isFinite)) ?? 0) : null,
      hours: avg(sleepDays.map((c) => c.hours).filter(Number.isFinite)) == null ? null : round1(avg(sleepDays.map((c) => c.hours).filter(Number.isFinite))),
    },
    habits: extra.habits || [],
    seen,
    pages: sessions.reduce((a, s) => a + (Number(s.pages) || 0), 0),
    readingDays: new Set(sessions.map((s) => s.date)).size,
    finished,
    cards,
    studyMin,
    workouts: workouts.map((w) => ({ date: w.date, title: w.title || w.type || 'Workout', minutes: w.minutes || null })),
    records: extra.records || [],
    todosDone,
  };
}

/** The stats as short lines, for the page and for the AI question. */
export function statLines(s) {
  const lines = [];
  if (s.checkins) {
    const m = s.mood != null ? `average mood ${s.mood}/5 (${moodOf(Math.round(s.mood))?.label ?? ''})` : '';
    lines.push(`Check-ins: ${s.checkins}${m ? `, ${m}` : ''}${s.tags.length ? `; most tagged: ${s.tags.map((t) => `${t.tag} ×${t.n}`).join(', ')}` : ''}`);
  }
  if (s.shiftCount) lines.push(`Shifts: ${s.shiftCount} (${Object.entries(s.shifts).map(([c, n]) => `${c} ×${n}`).join(', ')})${s.hours != null ? `, ${s.hours} h` : ''}`);
  if (s.sleep.nights) lines.push(`Sleep: quality ${s.sleep.quality}/5 over ${s.sleep.nights} nights${s.sleep.hours != null ? `, ${s.sleep.hours} h on average` : ''}`);
  for (const h of s.habits) lines.push(`${h.name}: ${h.required ? `${h.done}/${h.required} days on target` : 'rest days only'}`);
  if (s.workouts.length) {
    const kinds = new Map();
    for (const w of s.workouts) kinds.set(w.title, (kinds.get(w.title) || 0) + 1);
    const top = [...kinds].sort((x, y) => y[1] - x[1]);
    const list = s.workouts.length <= 5 ? s.workouts.map((w) => w.title).join(', ')
      : top.slice(0, 4).map(([t, n]) => `${t} ×${n}`).join(', ') + (top.length > 4 ? ', …' : '');
    lines.push(`Workouts: ${s.workouts.length} (${list})`);
  }
  if (s.records.length) lines.push(s.records.length <= 3 ? `Records: ${s.records.join('; ')}` : `${s.records.length} personal records, latest: ${s.records.slice(-2).join('; ')}`);
  if (s.pages || s.finished.length) lines.push(`Reading: ${s.pages} pages on ${s.readingDays} days${s.finished.length ? `; finished ${s.finished.join(', ')}` : ''}`);
  if (s.cards || s.studyMin) lines.push(`Studying: ${s.cards} flashcards${s.studyMin ? `, ${s.studyMin} min of sessions` : ''}`);
  if (s.seen.length) lines.push(`Saw or talked to: ${s.seen.join(', ')}`);
  if (s.todosDone) lines.push(`To-dos done: ${s.todosDone}`);
  return lines;
}

/** statLines without names of people (those stay on the page, not in an AI question). */
const privateLines = (s) => statLines({ ...s, seen: [] }).concat(s.seen.length ? [`Saw or talked to ${s.seen.length} friend${s.seen.length === 1 ? '' : 's'}`] : []);

const fmt = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/**
 * The question for an AI chat about one week. review = { wins, slipped, goals: [{ text, done }] }
 * from this week's review; lastGoals = last week's goals; next = { shifts: [lines], free: [lines] }.
 */
export function weekPrompt(stats, review = {}, lastGoals = [], next = {}) {
  const parts = [
    `I work rotating shifts in an IT control room in Berlin (codes: F early, S late, Na night, T day, LT/NL 12-hour weekend day/night, Ts on call, U vacation).`,
    `This is my week from ${fmt(stats.from)} to ${fmt(stats.to)}, from my own tracking apps:`,
    '',
    ...privateLines(stats).map((l) => `- ${l}`),
  ];
  if (lastGoals.length) parts.push('', 'Goals I set for this week:', ...lastGoals.map((g) => `- [${g.done ? 'x' : ' '}] ${g.text}`));
  if (review.wins) parts.push('', `What went well, in my words: ${review.wins}`);
  if (review.slipped) parts.push(`What slipped: ${review.slipped}`);
  if (review.goals?.length) parts.push('', 'Goals I’m thinking of for next week (tell me if they fit):', ...review.goals.map((g) => `- ${g.text}`));
  if (next.shifts?.length) parts.push('', 'My shifts next week:', ...next.shifts.map((l) => `- ${l}`));
  if (next.free?.length) parts.push('', 'My free time next week:', ...next.free.map((l) => `- ${l}`));
  parts.push('',
    'Please review my week like a coach who knows shift work: what went well, one pattern you notice (shifts vs. sleep, mood, training, reading), and 3 small, concrete goals for next week that fit my shifts and free time. Keep it short and direct; no generic advice.');
  return parts.join('\n');
}

/**
 * Year numbers: per month mood, workouts, pages, shifts; plus totals.
 * extra = { hoursByMonth: [12 numbers|null], records: [text], topExercises: [{ name, n }] }.
 */
export function yearStats(apps, year, extra = {}) {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const total = periodStats(apps, from, to, { hours: extra.hoursByMonth?.some((h) => h != null) ? Math.round(extra.hoursByMonth.reduce((a, b) => a + (b || 0), 0)) : null, records: extra.records });
  const months = MONTHS.map((name, i) => {
    const mFrom = `${year}-${String(i + 1).padStart(2, '0')}-01`;
    const mTo = addDays(i === 11 ? `${year + 1}-01-01` : `${year}-${String(i + 2).padStart(2, '0')}-01`, -1);
    const s = periodStats(apps, mFrom, mTo);
    return { name, mood: s.mood, checkins: s.checkins, workouts: s.workouts.length, pages: s.pages, shifts: s.shiftCount, hours: extra.hoursByMonth?.[i] ?? null };
  });
  const withMood = months.filter((m) => m.mood != null);
  const best = withMood.length ? withMood.reduce((a, b) => (b.mood > a.mood ? b : a)) : null;
  const worst = withMood.length ? withMood.reduce((a, b) => (b.mood < a.mood ? b : a)) : null;
  return { year, total, months, bestMonth: best?.name ?? null, worstMonth: worst?.name ?? null, topExercises: extra.topExercises || [] };
}

export function yearLines(y) {
  const t = y.total;
  const lines = statLines({ ...t, seen: [] });
  if (y.bestMonth) lines.push(`Best month by mood: ${y.bestMonth}; hardest: ${y.worstMonth}`);
  if (y.topExercises.length) lines.push(`Most trained: ${y.topExercises.map((e) => `${e.name} (${e.n}×)`).join(', ')}`);
  return lines;
}

export function yearPrompt(y) {
  const month = (m) => `${m.name}: mood ${m.mood ?? '–'}, ${m.workouts} workouts, ${m.pages} pages, ${m.shifts} shifts${m.hours != null ? ` (${m.hours} h)` : ''}`;
  return [
    `I work rotating shifts in an IT control room in Berlin. Here is my ${y.year} from my own tracking apps (mood: 1 awful … 5 great).`,
    '',
    ...yearLines(y).map((l) => `- ${l}`),
    '',
    'Month by month:',
    ...y.months.map((m) => `- ${month(m)}`),
    '',
    `Please write my ${y.year} in review: the story of the year in a few sentences, what I can be proud of, the patterns you see (how shifts, training, reading and mood relate), and 3 goals for ${y.year + 1} that are realistic for a shift worker. Be honest and specific, not generic.`,
  ].join('\n');
}
