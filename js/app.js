// App shell: state, routing, theme, sync, rendering.

import { load, save, migrate, joinStates, uid } from './store.js';
import { localTodayISO, addDays, fmtDate } from './dates.js';
import { toast } from './ui.js';
import * as sync from './sync.js';
import { reportSync } from './sync-alert.js';
import { safeSave } from './safe-save.js';
import { baseStore } from './merge.js';
import { makeTodo, toggleTodo, nextDayOff, nextWorkDay } from './todos.js';
import { readApp, daysOffFrom } from './apps.js';
import { makeLink, parseAddLink } from './links.js';
import { dayKey, makeCheckin, streakInfo, milestone, missedDays } from './daily.js';
import * as reminders from './remind.js';
import * as daily from './views/daily.js';
import * as home from './views/home.js';
import * as todos from './views/todos.js';
import * as settings from './views/settings.js';
import * as review from './views/review.js';
import * as year from './views/year.js';

const views = { home, daily, todos, settings, review, year };
const SYNC_FILE = 'home.json';
const state = load();
const main = document.getElementById('app');

const currentRoute = () => {
  const route = location.hash.replace(/^#\/?/, '');
  return views[route] ? route : 'home';
};

const isOff = () => daysOffFrom(readApp('shift'));

const ctx = {
  state,
  today: () => localTodayISO(),
  render: () => render(),
  update(mutator, message) {
    mutator(state);
    state.updatedAt = Math.max(Date.now(), (state.updatedAt || 0) + 1);
    safeSave(() => save(state));
    scheduleSync();
    applyTheme();
    render();
    if (message) toast(message);
  },
  replace(next, message) {
    for (const key of Object.keys(state)) delete state[key];
    Object.assign(state, next);
    ctx.update(() => {}, message);
  },
  /** Date buttons for adding a to-do, using the roster where there is one. */
  dueChoices() {
    const today = localTodayISO();
    const off = isOff();
    const choices = [{ value: today, label: 'Today' }, { value: addDays(today, 1), label: 'Tomorrow' }];
    const dayOff = nextDayOff(off, addDays(today, 1));
    if (dayOff && dayOff !== addDays(today, 1)) choices.push({ value: dayOff, label: `Next day off (${fmtDate(dayOff, { weekday: 'short' })})` });
    const work = nextWorkDay(off, addDays(today, 1));
    if (work && work !== addDays(today, 1)) choices.push({ value: work, label: `Next shift (${fmtDate(work, { weekday: 'short' })})` });
    choices.push({ value: '', label: 'Someday' });
    return choices;
  },
  addTodo(v, form) {
    try {
      const todo = makeTodo({ ...v, due: v.dueExact || v.due }, uid(), localTodayISO());
      ctx.update((s) => { s.todos.push(todo); }, 'Added');
      // Keep typing: focus the new form's title field.
      main.querySelector('[data-form="add-todo"] input[name="title"]')?.focus();
    } catch (err) {
      toast(err.message);
    }
    return form;
  },
  toggleTodo(id) {
    const today = localTodayISO();
    const wasDone = state.todos.find((t) => t.id === id)?.done;
    ctx.update((s) => { s.todos = toggleTodo(s.todos, id, today, uid, isOff()); }, wasDone ? 'Back on the list' : 'Done ✓');
  },
  /** The check-in day: before 04:00 still counts as yesterday. */
  checkinDay: () => dayKey(new Date()),
  checkin(values) {
    const day = ctx.checkinDay();
    let entry;
    try {
      entry = makeCheckin(values);
    } catch (err) {
      toast(err.message);
      return;
    }
    const isNew = !state.checkins[day];
    ctx.update((s) => { s.checkins[day] = entry; }, isNew ? null : 'Check-in updated');
    if (isNew) celebrate(streakInfo(state.checkins, day).current);
    reminders.publish(ctx).catch((err) => console.warn('Reminders not updated', err));
  },
  /** One tap for a day you missed (only days that can still be filled in). */
  fillDay(day, mood) {
    if (!missedDays(state.checkins, ctx.checkinDay()).includes(day)) return;
    const entry = makeCheckin({ mood });
    ctx.update((s) => { s.checkins[day] = entry; });
    const left = missedDays(state.checkins, ctx.checkinDay()).length;
    const { current } = streakInfo(state.checkins, ctx.checkinDay());
    toast(left ? `Filled in. ${left} more to go` : `All filled in. 🔥 ${current}-day streak`);
    reminders.publish(ctx).catch((err) => console.warn('Reminders not updated', err));
  },
  syncStatus: () => ({ on: Boolean(sync.sharedConfig()), ...syncState }),
  syncNow: () => syncNow(),
};

function applyTheme() {
  document.documentElement.dataset.theme = state.settings.theme || 'auto';
}

/** A short full-screen "🔥 12" after a check-in, bigger on milestones. */
function celebrate(n) {
  const el = document.getElementById('celebrate');
  const m = milestone(n);
  el.innerHTML = `<div class="celebrate-box${m ? ' milestone' : ''}"><div class="celebrate-flame">🔥</div><div class="celebrate-n">${n}</div>
    <div>${m ? `${m}-day milestone!` : n === 1 ? 'Day one. See you tomorrow.' : `${n} days in a row`}</div></div>`;
  el.hidden = false;
  el.onclick = () => { el.hidden = true; };
  clearTimeout(celebrate.t);
  celebrate.t = setTimeout(() => { el.hidden = true; }, m ? 3500 : 2400);
}

function renderStreakBadge() {
  const el = document.getElementById('streak');
  if (!el) return;
  const s = streakInfo(state.checkins, ctx.checkinDay());
  el.hidden = !s.total;
  el.classList.toggle('pending', !s.doneToday);
  el.title = s.doneToday ? `${s.current}-day streak` : s.atRisk ? `Check in today to keep your ${s.current}-day streak` : 'Check in today';
  el.querySelector('span:last-child').textContent = s.current;
}

function render() {
  renderStreakBadge();
  const route = currentRoute();
  for (const link of document.querySelectorAll('.nav a')) {
    link.toggleAttribute('aria-current', link.getAttribute('href') === `#/${route}`);
  }
  const section = document.createElement('section');
  section.className = `view view-${route}`;
  views[route].render(section, ctx);
  main.replaceChildren(section);
}

// Sync through Shift Rhythm's connection (see sync.js): on start, when the
// page comes back to the front, and a few seconds after each change.
const syncState = { busy: false, lastOk: null, error: null };
const joinSync = sync.joinTracker(SYNC_FILE);
const syncBase = baseStore(SYNC_FILE);
let syncTimer = null;
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncNow({ quiet: true }), 4000);
}
async function syncNow({ quiet = false } = {}) {
  const config = sync.sharedConfig();
  if (!config || syncState.busy) return;
  syncState.busy = true;
  let changed = false;
  try {
    await syncBase.ready;
    const join = joinSync.needed(config);
    const { action, remote, base } = await sync.syncOnce(SYNC_FILE, config, state, fetch, { join, base: syncBase.get() });
    if (action === 'pull' || action === 'merge') {
      const next = join ? joinStates(migrate(remote), state) : migrate(remote);
      if (join) joinSync.done(config, state);
      for (const key of Object.keys(state)) delete state[key];
      Object.assign(state, next);
      safeSave(() => save(state));
      applyTheme();
      changed = true;
      if (!quiet) toast(action === 'merge' ? 'Synced: combined the changes from both devices' : 'Synced: loaded newer data from your other device');
    } else if (!quiet) {
      toast(action === 'push' ? 'Synced: uploaded this device’s changes' : 'Already in sync');
    }
    if (join && action !== 'pull') joinSync.done(config);
    if (join && action === 'pull' && state.updatedAt !== remote.updatedAt) scheduleSync();
    syncBase.set(base);
    if (action === 'merge') scheduleSync();
    syncState.lastOk = Date.now();
    reportSync(SYNC_FILE, null);
    syncState.error = null;
  } catch (err) {
    syncState.error = err.code === 'locked' || err.code === 'wrong-passphrase'
      ? 'The synced data needs Shift Rhythm’s passphrase. Enter it in Shift Rhythm → Settings → Sync on this device.'
      : err.message;
    if (!quiet) toast(`Sync failed: ${syncState.error}`);
    reportSync(SYNC_FILE, err);
    console.warn('Sync failed', err);
  } finally {
    syncState.busy = false;
    const typing = document.activeElement?.matches('input, textarea, select');
    if ((changed || currentRoute() === 'settings' || !quiet) && !typing) render();
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    // Other apps may have changed (a logged habit, a new shift): show that too.
    if (!document.activeElement?.matches('input, textarea, select')) render();
    syncNow({ quiet: true }).then(() => reminders.publish(ctx)).catch((err) => console.warn('Reminders not updated', err));
  }
});

/**
 * "Add this link" addresses (#/add-link?name=…&url=…): ask, add the tile,
 * then go to Today. Returns true if it handled the address.
 */
function handleAddLink() {
  const fields = parseAddLink(location.hash);
  if (!fields) return false;
  history.replaceState(null, '', '#/home');
  try {
    const link = makeLink(fields, uid());
    const known = state.links.some((l) => l.url === link.url);
    if (!known && confirm(`Add a "${link.name}" tile to Home?\n${link.url}`)) {
      ctx.update((s) => { s.links.push(link); }, `${link.name} added to Today`);
      return true;
    }
    if (known) toast(`${link.name} is already on Home`);
  } catch (err) {
    toast(err.message);
  }
  render();
  return true;
}

window.addEventListener('hashchange', () => { if (!handleAddLink()) render(); window.scrollTo(0, 0); });
let lastDay = localTodayISO();
setInterval(() => {
  const typing = document.activeElement?.matches('input, textarea, select');
  if (localTodayISO() !== lastDay && !typing) { lastDay = localTodayISO(); render(); }
}, 60_000);

applyTheme();
if (!handleAddLink()) render();
syncNow({ quiet: true }).then(() => reminders.publish(ctx)).catch((err) => console.warn('Reminders not updated', err));

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch((err) => console.warn('Service worker not registered', err));
}
