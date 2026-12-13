// Date and time helpers. Pure functions, no DOM.
//
// Conventions used across the app:
//  - A date is an ISO string "YYYY-MM-DD" (local calendar day).
//  - A time is "absolute minutes": dayIndex * 1440 + minutes since local midnight.
//    This is wall-clock time, so DST changes are ignored (a sleep across the
//    DST switch is off by an hour, which is fine for planning).

export const MIN_PER_DAY = 1440;
const MS_PER_DAY = 86_400_000;

const pad = (n) => String(n).padStart(2, '0');

/** Days since 1970-01-01 for an ISO date. */
export function dayIndex(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

export function isoFromIndex(index) {
  return new Date(index * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(iso, n) {
  return isoFromIndex(dayIndex(iso) + n);
}

export function daysBetween(fromIso, toIso) {
  return dayIndex(toIso) - dayIndex(fromIso);
}

/** "06:30" -> 390 */
export function parseHM(hm) {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
}

/** Absolute minutes for a date and "HH:MM". */
export function absAt(iso, hm) {
  return dayIndex(iso) * MIN_PER_DAY + parseHM(hm);
}

export function isoOfAbs(abs) {
  return isoFromIndex(Math.floor(abs / MIN_PER_DAY));
}

/** Absolute minutes -> "HH:MM". */
export function fmtTime(abs) {
  const m = ((abs % MIN_PER_DAY) + MIN_PER_DAY) % MIN_PER_DAY;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

/** 450 -> "7h 30m" */
export function fmtDuration(minutes) {
  const sign = minutes < 0 ? '-' : '';
  const t = Math.abs(Math.round(minutes));
  const h = Math.floor(t / 60);
  const m = t % 60;
  if (!h) return `${sign}${m}m`;
  return m ? `${sign}${h}h ${m}m` : `${sign}${h}h`;
}

export function localTodayISO(now = new Date()) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function nowAbs(now = new Date()) {
  return dayIndex(localTodayISO(now)) * MIN_PER_DAY + now.getHours() * 60 + now.getMinutes();
}

/** Formats an ISO date without timezone surprises. */
export function fmtDate(iso, options = { weekday: 'short', day: 'numeric', month: 'short' }) {
  return new Date(dayIndex(iso) * MS_PER_DAY).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
}

/** 0 = Monday ... 6 = Sunday */
export function weekdayMon0(iso) {
  return (new Date(dayIndex(iso) * MS_PER_DAY).getUTCDay() + 6) % 7;
}
