// Import a Daylio export (Settings → Backup → Export to CSV in Daylio) into
// your check-ins, and mood by kind of shift. Pure functions, tested.

const MOOD_WORDS = [
  [5, /^(rad|great|super|fantastic|awesome|sehr gut|toll|5)$/],
  [4, /^(good|gut|fine|4)$/],
  [3, /^(meh|okay|ok|neutral|so lala|mittel|3)$/],
  [2, /^(bad|schlecht|not good|2)$/],
  [1, /^(awful|terrible|schrecklich|furchtbar|sehr schlecht|horrible|1)$/],
];

/** Daylio's mood name -> 1–5, or null for a custom name it can't place. */
export function moodValue(name) {
  const n = String(name || '').trim().toLowerCase();
  return MOOD_WORDS.find(([, re]) => re.test(n))?.[0] ?? null;
}

/** RFC 4180 CSV -> rows of cells (quoted fields, "" escapes, newlines in quotes). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const s = String(text || '').replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim()));
}

/**
 * Daylio CSV -> { days: { 'YYYY-MM-DD': { mood, tags, note, at, from: 'daylio' } }, entries, unknownMoods }.
 * Several entries on one day become one: average mood, all activities, notes joined.
 */
export function parseDaylio(text) {
  const [head, ...rows] = parseCsv(text);
  if (!head) throw new Error('The file is empty.');
  const col = (name) => head.findIndex((h) => h.trim().toLowerCase() === name);
  const iDate = col('full_date');
  const iMood = col('mood');
  if (iDate < 0 || iMood < 0) throw new Error('This doesn’t look like a Daylio CSV export (no full_date and mood columns).');
  const iAct = col('activities');
  const iTitle = col('note_title');
  const iNote = col('note');
  const byDay = new Map();
  const unknown = new Set();
  let entries = 0;
  for (const r of rows) {
    const date = (r[iDate] || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const mood = moodValue(r[iMood]);
    if (mood == null) { unknown.add(r[iMood]); continue; }
    entries += 1;
    const d = byDay.get(date) || { moods: [], tags: new Set(), notes: [] };
    d.moods.push(mood);
    for (const a of String(r[iAct] || '').split('|')) if (a.trim()) d.tags.add(a.trim().toLowerCase());
    const note = [r[iTitle], r[iNote]].map((x) => String(x || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean).join(': ');
    if (note) d.notes.push(note);
    byDay.set(date, d);
  }
  const days = {};
  for (const [date, d] of byDay) {
    days[date] = {
      mood: Math.round(d.moods.reduce((a, b) => a + b, 0) / d.moods.length),
      tags: [...d.tags].slice(0, 20), note: d.notes.join(' · ').slice(0, 500),
      at: Date.parse(`${date}T20:00:00`), from: 'daylio',
    };
  }
  return { days, entries, unknownMoods: [...unknown] };
}

/** Adds imported days that have no check-in yet (yours always win). Returns how many were added. */
export function mergeDaylio(checkins, days) {
  let added = 0;
  for (const [date, c] of Object.entries(days)) {
    if (checkins[date] && checkins[date].from !== 'daylio') continue;
    if (!checkins[date]) added += 1;
    checkins[date] = c;
  }
  return added;
}

const mins = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const prevDay = (iso) => new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10) - 1)).toISOString().slice(0, 10);

/** What kind of day it was for you, from Shift Rhythm's roster. */
export function dayKind(shift, iso) {
  const roster = shift?.roster || {};
  const t = (code) => (shift?.templates || []).find((x) => x.code === code && x.start && x.end);
  const prev = t(roster[prevDay(iso)]);
  const cur = t(roster[iso]);
  if (prev && mins(prev.end) <= mins(prev.start) && (!cur || mins(cur.end) <= mins(cur.start))) {
    if (!cur) return 'after-night';
  }
  if (!cur || roster[iso] === 'Ts') return roster[iso] === 'U' ? 'vacation' : 'off';
  const s = mins(cur.start);
  const e = mins(cur.end);
  if (e <= s) return 'night';
  if (e - s > 10 * 60) return 'long';
  if (s < 8 * 60) return 'early';
  if (s >= 13 * 60) return 'late';
  return 'day';
}

export const KIND_LABELS = {
  off: 'Days off', vacation: 'Urlaub', 'after-night': 'Day after a night', early: 'Early shift', late: 'Late shift',
  night: 'Night shift', long: 'Long day', day: 'Day shift',
};

/** Average mood per kind of day (at least 3 days each), best first. Needs a roster. */
export function moodByShift(checkins, shift) {
  if (!shift?.roster || !Object.keys(shift.roster).length) return [];
  const first = Object.keys(shift.roster).sort()[0];
  const groups = {};
  for (const [iso, c] of Object.entries(checkins || {})) {
    if (iso < first) continue;
    const k = dayKind(shift, iso);
    (groups[k] ||= []).push(c.mood);
  }
  const all = Object.values(groups).flat();
  const overall = all.reduce((a, b) => a + b, 0) / (all.length || 1);
  return Object.entries(groups).filter(([, v]) => v.length >= 3)
    .map(([kind, v]) => ({ kind, label: KIND_LABELS[kind], days: v.length, avg: v.reduce((a, b) => a + b, 0) / v.length, diff: v.reduce((a, b) => a + b, 0) / v.length - overall }))
    .sort((a, b) => b.avg - a.avg);
}
