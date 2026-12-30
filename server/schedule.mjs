// When to send today's reminders, from the shift calendar (pure, tested).
//
// All times are local wall-clock times: the container runs with
// TZ=Europe/Berlin, the same zone as the calendar feed.
//
// Rules ("smart" mode; Ts days count as normal days):
// - Usual time: prefs.time (default 20:30).
// - Early shift tomorrow (starts before 08:00): 19:30 at the latest, you go to bed early.
// - Working (or commuting) at that time:
//   - a shift starting in the afternoon/evening (from 15:00): 2 hours before it starts;
//   - otherwise: 30 minutes after it ends.
// - Streak saver: 2 hours after the first one, not after 01:30, and never
//   while you're at work.
// "fixed" mode: prefs.time every day, saver 2 hours later. "off": nothing.

export const DAY_STARTS_AT = 4;
const COMMUTE_MIN = 60; // before a shift: getting ready + travel
const AFTER_MIN = 45;   // after a shift: travel home
/** Shift codes that don't move reminders: Ts is on call (a normal day unless called in). */
export const IGNORED_CODES = ['Ts'];

const pad = (n) => String(n).padStart(2, '0');
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** The check-in day for a moment: before 04:00 counts as the day before. */
export const dayKey = (now) => isoOf(new Date(now.getTime() - DAY_STARTS_AT * 3600_000));

/** Local Date for ISO day + "HH:MM" (+ extra minutes). */
export function at(iso, hhmm, plusMin = 0) {
  const [y, m, d] = iso.split('-').map(Number);
  const [h, mi] = hhmm.split(':').map(Number);
  return new Date(y, m - 1, d, h, mi + plusMin);
}

const addMin = (date, min) => new Date(date.getTime() + min * 60_000);

/** Shifts from the Shift Rhythm .ics feed: [{ start, end, summary }]. */
export function parseShifts(ics) {
  const shifts = [];
  const text = String(ics || '').replace(/\r?\n[ \t]/g, ''); // unfold lines
  for (const block of text.split('BEGIN:VEVENT').slice(1)) {
    const get = (name) => block.match(new RegExp(`^${name}(?:;[^:\\n]*)?:(.*)$`, 'm'))?.[1]?.trim();
    const parse = (v) => {
      const m = v?.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d))?/);
      return m ? new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)) : null;
    };
    const start = parse(get('DTSTART'));
    const end = parse(get('DTEND'));
    // UID looks like shift-2026-12-14-F@shift-rhythm: the code is after the date.
    const code = get('UID')?.match(/^shift-\d{4}-\d\d-\d\d-([^@]+)@/)?.[1] ?? null;
    if (start && end && get('DTSTART')?.includes('T') && !IGNORED_CODES.includes(code)) shifts.push({ start, end, code, summary: get('SUMMARY') || '' });
  }
  return shifts.sort((a, b) => a.start - b.start);
}

/** The shift you're at (or travelling to/from) at this moment, if any. */
export function busyAt(shifts, moment) {
  return shifts.find((s) => moment >= addMin(s.start, -COMMUTE_MIN) && moment < addMin(s.end, AFTER_MIN)) ?? null;
}

/**
 * Today's reminders: [{ kind: 'checkin' | 'saver', at: Date }].
 * day is the check-in day (ISO), prefs = { mode, time, saver }.
 */
export function remindersFor(day, shifts, prefs = {}) {
  const mode = prefs.mode || 'smart';
  if (mode === 'off') return [];
  const time = /^\d\d:\d\d$/.test(prefs.time || '') ? prefs.time : '20:30';
  // A time before 04:00 means the night after (the day runs until 04:00).
  let first = at(day, time, Number(time.slice(0, 2)) < DAY_STARTS_AT ? 24 * 60 : 0);
  if (mode === 'smart') {
    const tomorrow = isoOf(addMin(at(day, '12:00'), 24 * 60));
    const earlyTomorrow = shifts.some((s) => isoOf(s.start) === tomorrow && s.start.getHours() < 8);
    const cap = at(day, '19:30');
    if (earlyTomorrow && first > cap) first = cap;
    const shift = busyAt(shifts, first);
    if (shift) {
      first = shift.start.getHours() >= 15 && isoOf(shift.start) === day ? addMin(shift.start, -120) : addMin(shift.end, 30);
    }
  }
  const out = [{ kind: 'checkin', at: first }];
  if (prefs.saver !== false) {
    let saver = addMin(first, 120);
    const latest = at(day, '01:30', 24 * 60);
    if (saver > latest) saver = latest;
    if (saver > first && !busyAt(shifts, saver)) out.push({ kind: 'saver', at: saver });
  }
  // A check-in day ends at 04:00 the next morning.
  const dayEnd = at(day, '04:00', 24 * 60);
  return out.filter((r) => r.at < dayEnd);
}

/** Same rule as FILL_DAYS in js/daily.js: how far back Home lets you fill in days. */
const FILL_DAYS = 7;
const daysBetween = (a, b) => Math.round((at(b, '12:00') - at(a, '12:00')) / 86_400_000);

/**
 * The streak as it stands on `day`. reminders.json only changes when Home is
 * opened, so days missed since then still have to use up freezes here.
 * Returns { streak, freezes, lost, missed }: lost = the streak that just broke
 * but comes back if the `missed` days are filled in (0 = nothing to save);
 * last = today is the last day for that.
 */
export function liveStreak(doc, day) {
  const streak = doc?.streak || 0;
  const freezes = doc?.freezes || 0;
  if (!day || !streak || !doc.lastCheckin) return { streak, freezes, lost: 0, missed: 0 };
  const missed = Math.max(0, daysBetween(doc.lastCheckin, day) - 1);
  // Missed days before the file was written are already counted in it.
  const written = doc.updatedAt ? dayKey(new Date(doc.updatedAt)) : doc.lastCheckin;
  const uncounted = Math.min(missed, Math.max(0, daysBetween(written, day) - (written > doc.lastCheckin ? 0 : 1)));
  if (uncounted <= freezes) return { streak, freezes: freezes - uncounted, lost: 0, missed };
  // Days too old to fill in are fine as long as the freezes held back then cover them.
  const held = freezes + missed - uncounted;
  return { streak: 0, freezes: 0, lost: missed - FILL_DAYS <= held ? streak : 0, missed, last: missed - FILL_DAYS === held };
}

/** The notification for a reminder, given what's in reminders.json. */
export function messageFor(kind, doc, day = null) {
  const { streak: n, freezes, lost, missed, last } = liveStreak(doc, day);
  const open = doc?.open?.day === day ? doc.open.goals || [] : [];
  const extra = open.map((g) => ({ read: '📖 read', study: '🧠 cards', workout: '💪 workout' })[g.id] ?? g.label).join(' and ');
  if (kind === 'saver') {
    return {
      title: `🔥 Your ${n}-day streak ends tonight`,
      body: freezes ? `Check in before 04:00 to keep it (or a freeze covers it, you have ${freezes}).` : 'Check in before 04:00 to keep it. Ten seconds.',
      url: '/#/daily', tag: 'daily',
    };
  }
  if (lost) {
    return {
      title: `🔥 Save your ${lost}-day streak`,
      body: `${last ? 'Last chance today! ' : ''}You missed ${missed} day${missed === 1 ? '' : 's'}. Tap a face for each one Home shows and the streak is back.`,
      url: '/#/daily', tag: 'daily',
    };
  }
  return {
    title: 'How was today?',
    body: `${n ? `🔥 ${n}-day streak. Ten seconds to check in.` : 'Ten seconds: tap a face and keep the habit going.'}${extra ? ` Still open today: ${extra}.` : ''}`,
    url: '/#/daily', tag: 'daily',
  };
}

/**
 * What to send now: the reminders that are due (at most `graceMin` late),
 * not sent yet and still needed (no check-in today; the saver only with a streak).
 */
export function dueNow(now, doc, shifts, sent, graceMin = 45) {
  const day = dayKey(now);
  if (!doc || doc.lastCheckin === day || !Object.keys(doc.devices || {}).length) return [];
  return remindersFor(day, shifts, doc.prefs).filter((r) => now >= r.at && now - r.at < graceMin * 60_000
    && !sent.has(`${day}:${r.kind}`) && (r.kind === 'checkin' || liveStreak(doc, day).streak > 0)).map((r) => ({ ...r, day }));
}

const SUNDAY = 0;
const dayAfter = (iso, n = 1) => isoOf(addMin(at(iso, '12:00'), n * 24 * 60));

/** hhmm on that day, or 30 minutes after a shift if you're working then. */
function freeMoment(shifts, iso, hhmm) {
  const t = at(iso, hhmm);
  const shift = busyAt(shifts, t);
  return shift ? addMin(shift.end, 30) : t;
}

/**
 * Weekly notifications, independent of check-ins:
 * - 'free': Sunday 18:00, next week's free time (Home puts it in reminders.json as free.lines);
 * - 'review': 11:00 on the day this week's review is due (review.day), unless it's done.
 * Returns [{ kind, at, key }] that are due now (at most graceMin late) and not sent yet.
 */
export function weeklyDue(now, doc, shifts, sent, graceMin = 45) {
  if (!doc || !Object.keys(doc.devices || {}).length || doc.prefs?.mode === 'off') return [];
  const today = isoOf(now);
  const out = [];
  if (now.getDay() === SUNDAY) out.push({ kind: 'free', at: freeMoment(shifts, today, '18:00'), key: `${dayAfter(today)}:free` });
  if (doc.review?.day === today && !doc.review.done) out.push({ kind: 'review', at: freeMoment(shifts, today, '11:00'), key: `${doc.review.week}:review` });
  return out.filter((r) => now >= r.at && now - r.at < graceMin * 60_000 && !sent.has(r.key));
}

/** The notification for a weekly kind. */
export function weeklyMessage(kind, doc, now = new Date()) {
  if (kind === 'review') {
    return { title: '📋 Time for your weekly review', body: 'Ten minutes: look back at the week, ask the AI coach, set up to 3 goals.', url: '/#/review', tag: 'review' };
  }
  const week = dayAfter(isoOf(now));
  const lines = doc?.free?.week === week ? doc.free.lines : null;
  return {
    title: '🗓 Your free time this week',
    body: lines ? (lines.length ? lines.slice(0, 7).join('\n') : 'No free blocks of 2h+ this week. Plan rest where you can.') : 'Open Home to see it.',
    url: '/#/home', tag: 'free',
  };
}
