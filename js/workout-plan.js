// Which days this week suit a workout, from your Shift Rhythm roster.
//
// A copy of Workout Log's js/plan.js (Home can't import it safely: if that
// app isn't cached offline, Home would break). Keep the two copies the same.
//
//   day off, Ts (on call), vacation  → free day             (best)
//   shift over by 17:00 (F, T)       → after work
//   shift from 13:00 (S)             → before work, in the morning
//   long day (LT), nights (Na, NL)   → skip
//   the day after a night            → skip: sleep first

const MS = 86_400_000;
const idx = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / MS);
const isoOf = (i) => new Date(i * MS).toISOString().slice(0, 10);
const add = (iso, n) => isoOf(idx(iso) + n);
const mins = (hm) => (hm ? Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5)) : null);
const hm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Codes that are days off for training even though they have times. */
export const FREE_CODES = ['Ts'];

/** Monday of the week an ISO date is in. */
export const mondayOf = (iso) => add(iso, -((new Date(idx(iso) * MS).getUTCDay() + 6) % 7));

/**
 * How good a day is for training: { score 0–3, kind, why, code }.
 * `shift` is Shift Rhythm's saved document (roster + templates), or null.
 */
export function dayFit(shift, iso) {
  const roster = shift?.roster || {};
  const templates = Object.fromEntries((shift?.templates || []).map((t) => [t.code, t]));
  const code = roster[iso] || null;
  const t = code ? templates[code] : null;
  const prev = templates[roster[add(iso, -1)]];
  const prevNight = prev && mins(prev.end) != null && mins(prev.end) < mins(prev.start);
  const known = Object.keys(roster).length > 0 && iso <= Object.keys(roster).sort().at(-1);
  if (prevNight) return { score: 0, kind: 'skip', why: 'after a night: sleep first', code };
  if (!t || !t.start || !t.end || FREE_CODES.includes(code)) {
    if (!known) return { score: 2, kind: 'unknown', why: 'no roster yet', code };
    const next = templates[roster[add(iso, 1)]];
    const early = next && mins(next.start) < 7 * 60 && !FREE_CODES.includes(roster[add(iso, 1)]);
    return { score: early ? 2.8 : 3, kind: 'free', why: code === 'Ts' ? 'on call, else free' : code === 'U' ? 'vacation' : early ? 'day off · early start tomorrow, train early' : 'day off', code };
  }
  const start = mins(t.start);
  const end = mins(t.end);
  if (end < start) return { score: 0, kind: 'skip', why: 'night shift', code };
  if (end - start > 10 * 60) return { score: 0, kind: 'skip', why: 'long day', code };
  const home = end + (t.commute ?? shift?.settings?.commute ?? 45);
  if (end <= 17 * 60) return { score: 2, kind: 'after', why: `after work, from ${hm(home)}`, code };
  if (start >= 13 * 60) return { score: 1.5, kind: 'before', why: 'in the morning, before work', code };
  return { score: 0.5, kind: 'tight', why: 'work most of the day', code };
}

/**
 * This week, Monday to Sunday: [{ date, fit, done, planned, suggested, past }].
 * `done` = days with a workout. `overrides` = { iso: true | false } you set by hand.
 * Suggests the best remaining days to reach the goal, not two days in a row if it can.
 */
export function weekPlan({ shift, workoutDates = [], goal = 3, overrides = {} }, today) {
  const monday = mondayOf(today);
  const doneDays = new Set(workoutDates);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = add(monday, i);
    return { date, fit: dayFit(shift, date), done: doneDays.has(date), past: date < today, planned: overrides[date] === true, off: overrides[date] === false, suggested: false };
  });
  const doneCount = days.filter((d) => d.done).length;
  let need = goal - doneCount - days.filter((d) => d.planned && !d.done && !d.past).length;
  const open = days.filter((d) => !d.past && !d.done && !d.planned && !d.off && d.fit.score > 0);
  const taken = new Set(days.filter((d) => d.done || (d.planned && !d.past)).map((d) => d.date));
  const nextTo = (d) => taken.has(add(d.date, -1)) || taken.has(add(d.date, 1));
  while (need > 0) {
    const pick = [...open].filter((d) => !d.suggested)
      .sort((a, b) => (b.fit.score - (nextTo(b) ? 1.2 : 0)) - (a.fit.score - (nextTo(a) ? 1.2 : 0)) || a.date.localeCompare(b.date))[0];
    if (!pick) break;
    pick.suggested = true;
    taken.add(pick.date);
    need -= 1;
  }
  return days;
}

/** Today's entry from weekPlan: is a workout planned or suggested, and is it done? */
export function todayPlan(args, today) {
  const d = weekPlan(args, today).find((x) => x.date === today);
  return { ...d, due: Boolean(d && !d.done && (d.planned || d.suggested)) };
}
