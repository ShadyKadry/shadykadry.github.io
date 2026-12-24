// Daily reminders as phone notifications, sent by the home server.
//
// How it fits together:
// - This device subscribes to Web Push (the browser's own notification
//   service) and the subscription goes into reminders.json in the sync gist,
//   next to home.json. Every device you turn reminders on adds itself.
// - On each check-in, reminders.json gets the day and the streak, so the
//   server knows whether you already checked in.
// - The home server (see server/ in this repo) reads reminders.json and the
//   shift calendar, picks a time that fits today's shift, and sends the
//   notification only if you haven't checked in yet. A second "streak saver"
//   comes later in the evening if needed.
//
// reminders.json is NOT encrypted: the server has no passphrase. It holds
// only the push addresses, the reminder settings, the last check-in day,
// the streak numbers, which daily goals are still open (read / cards), next
// week's free time (for the Sunday notification) and whether this week's
// review is done. No moods, tags, notes or review text ever go in it.

import { esc, onAction, onForm, toast } from './ui.js';
import * as sync from './sync.js';
import { streakInfo, dailyGoals } from './daily.js';
import { readApp } from './apps.js';
import { weeklyDoc } from './weekly.js';

export const FILE = 'reminders.json';
/** Public half of the server's VAPID key pair (the private half lives only on the server). */
export const VAPID_PUBLIC_KEY = 'BN8l5B-CiQQ_6x4SXY2vrHA7ol1KyWJejj9PQSA4SAXWEPx-37xpaEC4_23D9vK1itkiji8OGrlw5AFLiImEgxE';
const DEVICE_KEY = 'home:push-device';

export const DEFAULT_PREFS = { mode: 'smart', time: '20:30', saver: true };

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function deviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

function deviceLabel() {
  const ua = navigator.userAgent;
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Device';
  const browser = /Firefox\//.test(ua) ? 'Firefox' : /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /Chrome\//.test(ua) ? 'Chrome' : 'Browser';
  return `${browser} on ${os}`;
}

const b64urlToBytes = (s) => {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** reminders.json with this state's streak, after applying change(doc). Pure, for tests. */
export function nextRemindersDoc(remote, state, day, change = (d) => d, weekly = null) {
  const base = { version: 1, prefs: { ...DEFAULT_PREFS }, devices: {}, lastCheckin: null, streak: 0, freezes: 0 };
  const doc = change({ ...base, ...remote, prefs: { ...base.prefs, ...remote?.prefs }, devices: { ...remote?.devices } });
  const s = streakInfo(state.checkins, day);
  const days = Object.keys(state.checkins || {}).sort();
  // What's still open in the other apps, for the reminder text ("📖 6 pages to go").
  const open = dailyGoals({ checkedIn: true, shift: readApp('shift'), study: readApp('study'), reading: readApp('reading'), workout: readApp('workout') }, localDay())
    .filter((g) => g.id !== 'checkin' && g.id !== 'habit' && !g.done).map((g) => ({ id: g.id, label: g.label, progress: g.progress ?? null }));
  return { ...doc, lastCheckin: days.at(-1) ?? null, streak: s.current, freezes: s.freezes, open: { day: localDay(), goals: open }, ...(weekly || {}), updatedAt: Date.now() };
}

const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

let busy = false;
let again = false; // a refresh was asked for while one was running
/**
 * Updates reminders.json in the gist. With no change, it only refreshes the
 * check-in fields, and only if the file exists (reminders were set up).
 */
export async function publish(ctx, change = null) {
  const config = sync.sharedConfig();
  if (busy && !change) again = true;
  if (!config || busy) return false;
  busy = true;
  try {
    const plain = { ...config, passphrase: '' };
    const remote = await sync.pull(FILE, plain);
    if (!remote && !change) return false;
    const weekly = await weeklyDoc(ctx.state, localDay()).catch(() => null);
    const next = nextRemindersDoc(remote, ctx.state, ctx.checkinDay(), change ?? undefined, weekly);
    if (!change && remote && remote.lastCheckin === next.lastCheckin && remote.streak === next.streak && remote.freezes === next.freezes
      && JSON.stringify(remote.open?.goals) === JSON.stringify(next.open.goals) && remote.open?.day === next.open.day
      && JSON.stringify(remote.free ?? null) === JSON.stringify(next.free ?? null) && JSON.stringify(remote.review ?? null) === JSON.stringify(next.review ?? null)) return true;
    await sync.push(FILE, plain, next);
    localStorage.setItem('home:reminders-cache', JSON.stringify({ prefs: next.prefs, devices: Object.keys(next.devices) }));
    return true;
  } finally {
    busy = false;
    if (again) {
      again = false;
      publish(ctx).catch((err) => console.warn('Reminders not updated', err));
    }
  }
}

const cached = () => {
  try {
    return JSON.parse(localStorage.getItem('home:reminders-cache')) || null;
  } catch {
    return null;
  }
};

/** The Reminders card on the Daily page. */
export function reminderCard(ctx) {
  const head = '<h2>🔔 Reminders</h2>';
  if (!supported()) {
    return `<section class="card">${head}<p class="small muted">This browser can’t show notifications from a web page. On your phone, install Home from Chrome (menu → Install app) and turn reminders on there.</p></section>`;
  }
  if (!ctx.syncStatus().on) {
    return `<section class="card">${head}<p class="small muted">Reminders come from your home server through the sync gist, so turn on sync first: <a href="/shift-rhythm/#/settings">Shift Rhythm → Settings → Sync</a> on this device.</p></section>`;
  }
  const c = cached();
  const prefs = { ...DEFAULT_PREFS, ...c?.prefs };
  const here = Boolean(c?.devices?.includes(deviceId())) && Notification.permission === 'granted';
  const denied = Notification.permission === 'denied';
  return `<section class="card" data-reminders>${head}
    <p class="small">A nudge once a day, at a time that fits your shift, only if you haven’t checked in yet. And a “streak saver” later in the evening when your streak is at risk.</p>
    ${denied ? '<p class="small risk">Notifications are blocked for this site. Allow them in the browser’s site settings (lock icon → Notifications), then come back.</p>' : ''}
    <p class="small"><strong>This device (${esc(deviceLabel())}):</strong> ${here ? 'on ✓' : 'off'}${c?.devices?.length ? ` · ${c.devices.length} device${c.devices.length === 1 ? '' : 's'} in total` : ''}</p>
    <div class="buttons">
      ${here ? '<button class="btn" data-action="remind-off">Turn off on this device</button><button class="btn btn-ghost" data-action="remind-preview">Show a sample</button>'
        : `<button class="btn btn-primary" data-action="remind-on"${denied ? ' disabled' : ''}>Remind me on this device</button>`}
    </div>
    <form class="form" data-form="remind-prefs">
      <label>When<select name="mode">
        <option value="smart"${prefs.mode === 'smart' ? ' selected' : ''}>Around my shift (20:30, earlier before an early shift, after a late one)</option>
        <option value="fixed"${prefs.mode === 'fixed' ? ' selected' : ''}>Same time every day</option>
        <option value="off"${prefs.mode === 'off' ? ' selected' : ''}>Pause all reminders</option>
      </select></label>
      <label>Time (for “same time”, and the usual time on a day off)<input type="time" name="time" value="${esc(prefs.time)}"></label>
      <label class="check"><input type="checkbox" name="saver"${prefs.saver ? ' checked' : ''}> Streak saver: a second nudge about 2 hours later if I still haven’t checked in</label>
      <div class="buttons"><button class="btn">Save</button></div>
    </form>
    <p class="small muted">Sent by your home server. Only the push address, these settings, the last check-in day, the streak, which daily goals are still open (read, cards, workout), next week’s free time and whether this week’s review is done are shared with it, unencrypted. Moods, tags and notes never leave your synced (encrypted) data.</p>
  </section>`;
}

export function bindReminders(root, ctx) {
  if (!root.querySelector('[data-reminders]')) return;
  onAction(root, {
    async 'remind-on'() {
      try {
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') { toast('Notifications weren’t allowed'); ctx.render(); return; }
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64urlToBytes(VAPID_PUBLIC_KEY) });
        await publish(ctx, (d) => ({ ...d, devices: { ...d.devices, [deviceId()]: { sub: sub.toJSON(), label: deviceLabel(), at: new Date().toISOString() } } }));
        toast('Reminders on for this device');
      } catch (err) {
        console.warn(err);
        toast(`Couldn’t turn reminders on: ${err.message}`);
      }
      ctx.render();
    },
    async 'remind-off'() {
      try {
        const reg = await navigator.serviceWorker.ready;
        await (await reg.pushManager.getSubscription())?.unsubscribe();
        await publish(ctx, (d) => { const devices = { ...d.devices }; delete devices[deviceId()]; return { ...d, devices }; });
        toast('Reminders off for this device');
      } catch (err) {
        toast(`Couldn’t turn reminders off: ${err.message}`);
      }
      ctx.render();
    },
    async 'remind-preview'() {
      const reg = await navigator.serviceWorker.ready;
      const s = streakInfo(ctx.state.checkins, ctx.checkinDay());
      reg.showNotification('How was today?', sampleOptions(s.current));
    },
  });
  onForm(root, {
    async 'remind-prefs'(v, form) {
      const prefs = { mode: v.mode, time: /^\d\d:\d\d$/.test(v.time) ? v.time : DEFAULT_PREFS.time, saver: form.saver.checked };
      try {
        await publish(ctx, (d) => ({ ...d, prefs }));
        toast('Reminder settings saved');
      } catch (err) {
        toast(`Couldn’t save: ${err.message}`);
      }
      ctx.render();
    },
  });
}

export const sampleOptions = (streak) => ({
  body: streak ? `🔥 ${streak}-day streak. Ten seconds to check in.` : 'Ten seconds: tap a face and keep the habit going.',
  icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: 'daily', data: { url: '/#/daily' },
});
