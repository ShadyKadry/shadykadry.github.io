// Daily check-in reminders: runs on the home server, sends Web Push
// notifications to the devices listed in reminders.json (see js/remind.js).
//
// Every minute it checks whether a reminder is due (see schedule.mjs). Every
// few minutes it re-reads reminders.json and the shift calendar from the sync
// gist (read-only, no token needed for a secret gist's raw files).
//
// Settings come from the environment (.env, never committed):
//   GIST_OWNER, GIST_ID        where the sync gist is
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT
//   STATE_DIR                  where it remembers what it already sent (default /data)
//
// It also sends two weekly notifications: next week's free time on Sunday
// evening, and a nudge on the day this week's review is due.
//
// `node reminders.mjs --test` sends a test notification to every device and exits.

import fs from 'node:fs/promises';
import path from 'node:path';
import webpush from 'web-push';
import { parseShifts, dueNow, messageFor, remindersFor, dayKey, weeklyDue, weeklyMessage } from './schedule.mjs';

const env = (name, fallback) => {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`Missing setting ${name} (see .env.example)`);
  return v;
};
const GIST = process.env.GIST_BASE ?? `https://gist.githubusercontent.com/${env('GIST_OWNER')}/${env('GIST_ID')}/raw`;
const STATE_FILE = path.join(env('STATE_DIR', '/data'), 'sent.json');
const REFRESH_MS = 4 * 60_000;

webpush.setVapidDetails(env('VAPID_SUBJECT', 'mailto:noreply@example.com'), env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));

const log = (...args) => console.log(new Date().toISOString(), ...args);

async function fetchText(file) {
  const res = await fetch(`${GIST}/${file}?t=${Date.now()}`, { headers: { 'Cache-Control': 'no-cache' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  return res.text();
}

let doc = null;
let shifts = [];
let lastFetch = 0;
async function refresh() {
  const [r, ics] = await Promise.all([fetchText('reminders.json'), fetchText('shift-rhythm.ics')]);
  doc = r ? JSON.parse(r) : null;
  shifts = ics ? parseShifts(ics) : [];
  lastFetch = Date.now();
}

async function loadSent() {
  try {
    return new Set(JSON.parse(await fs.readFile(STATE_FILE, 'utf8')));
  } catch {
    return new Set();
  }
}
async function saveSent(sent) {
  const keep = [...sent].sort().slice(-60); // a month of history is plenty
  await fs.mkdir(path.dirname(STATE_FILE), { recursive: true });
  await fs.writeFile(STATE_FILE, JSON.stringify(keep));
}

/** Sends one message to every device; returns how many got it. */
async function sendAll(message) {
  let ok = 0;
  for (const [id, device] of Object.entries(doc?.devices || {})) {
    try {
      await webpush.sendNotification(device.sub, JSON.stringify(message), { TTL: 3 * 3600, urgency: 'high' });
      ok += 1;
    } catch (err) {
      // 404/410: that browser dropped the subscription. Home removes it when
      // reminders are turned on again there; nothing to do here.
      log(`push to ${device.label || id} failed: ${err.statusCode || ''} ${err.body || err.message}`);
    }
  }
  return ok;
}

async function tick(sent) {
  await fs.writeFile(path.join(path.dirname(STATE_FILE), 'heartbeat'), new Date().toISOString()).catch(() => {});
  if (Date.now() - lastFetch > REFRESH_MS) {
    try {
      await refresh();
    } catch (err) {
      log('could not read the gist:', err.message);
    }
  }
  for (const r of dueNow(new Date(), doc, shifts, sent)) {
    // Re-read right before sending, so a check-in made a minute ago counts.
    try {
      await refresh();
    } catch { /* use what we have */ }
    if (doc?.lastCheckin === r.day) continue;
    const n = await sendAll(messageFor(r.kind, doc, r.day));
    sent.add(`${r.day}:${r.kind}`);
    await saveSent(sent);
    log(`sent ${r.kind} for ${r.day} to ${n} device(s)`);
  }
  for (const r of weeklyDue(new Date(), doc, shifts, sent)) {
    try {
      await refresh();
    } catch { /* use what we have */ }
    if (r.kind === 'review' && doc?.review?.done) continue;
    const n = await sendAll(weeklyMessage(r.kind, doc));
    sent.add(r.key);
    await saveSent(sent);
    log(`sent ${r.kind} (${r.key}) to ${n} device(s)`);
  }
}

async function main() {
  await refresh();
  if (process.argv.includes('--test')) {
    const n = await sendAll({ title: 'Test from your home server', body: `Reminders work. 🔥 Sent ${new Date().toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' })}`, url: '/#/daily', tag: 'test' });
    log(`test sent to ${n} of ${Object.keys(doc?.devices || {}).length} device(s)`);
    return;
  }
  const sent = await loadSent();
  const day = dayKey(new Date());
  const plan = remindersFor(day, shifts, doc?.prefs).map((r) => `${r.kind} ${r.at.toTimeString().slice(0, 5)}`).join(', ');
  log(`started: ${Object.keys(doc?.devices || {}).length} device(s), ${shifts.length} shifts, today ${day}: ${plan || 'no reminders'}`);
  for (;;) {
    await tick(sent).catch((err) => log('tick failed:', err.message));
    await new Promise((r) => setTimeout(r, 60_000));
  }
}

main().catch((err) => {
  log(err.message);
  process.exit(1);
});
