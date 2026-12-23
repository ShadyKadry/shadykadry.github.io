// Home's own state: one versioned JSON document in localStorage.
// The other apps' data is only ever read (see apps.js), never written here.

const KEY = 'home:v1';
export const SCHEMA_VERSION = 1;

export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function defaultState() {
  return {
    version: SCHEMA_VERSION,
    updatedAt: 0,                 // ms timestamp of the last change, for sync
    settings: { theme: 'auto' },
    todos: [],                    // see todos.js
    links: [],                    // your own launcher tiles, see links.js
    checkins: {},                 // daily check-ins by day, see daily.js
    tags: null,                   // your check-in tags (null = the defaults)
    reviews: [],                  // weekly reviews, newest first: { id, week (Monday), date, from, to, wins, slipped, goals: [{ text, done }], ai }
    yearReviews: {},              // { 2026: { ai, at } }: the AI's year in review you pasted back
  };
}

export function migrate(doc) {
  if (!doc || typeof doc !== 'object' || doc.version !== SCHEMA_VERSION) {
    throw new Error('Not a Home backup (unknown version).');
  }
  const base = defaultState();
  const merged = { ...base, ...doc, settings: { ...base.settings, ...doc.settings } };
  if (!Array.isArray(merged.todos)) throw new Error('Backup field "todos" is not a list.');
  if (!Array.isArray(merged.links)) merged.links = [];
  if (!merged.checkins || typeof merged.checkins !== 'object' || Array.isArray(merged.checkins)) merged.checkins = {};
  if (merged.tags !== null && !Array.isArray(merged.tags)) merged.tags = null;
  if (!Array.isArray(merged.reviews)) merged.reviews = [];
  if (!merged.yearReviews || typeof merged.yearReviews !== 'object' || Array.isArray(merged.yearReviews)) merged.yearReviews = {};
  return merged;
}

/**
 * The data after this device joins existing sync: the synced copy, plus the
 * to-dos, link tiles, check-in days and reviews only this device has.
 */
export function joinStates(remote, local, now = Date.now()) {
  const missing = (key, by) => {
    const have = new Set(remote[key].map((x) => x[by]));
    return local[key].filter((x) => !have.has(x[by]));
  };
  const todos = missing('todos', 'id');
  const links = missing('links', 'url');
  const reviews = missing('reviews', 'week');
  const days = Object.keys(local.checkins).filter((d) => !remote.checkins[d]);
  const years = Object.keys(local.yearReviews).filter((y) => !remote.yearReviews[y]);
  if (!todos.length && !links.length && !reviews.length && !days.length && !years.length) return remote;
  return {
    ...remote,
    todos: [...remote.todos, ...todos],
    links: [...remote.links, ...links],
    reviews: [...remote.reviews, ...reviews].sort((a, b) => String(b.week).localeCompare(String(a.week))),
    checkins: { ...remote.checkins, ...Object.fromEntries(days.map((d) => [d, local.checkins[d]])) },
    yearReviews: { ...remote.yearReviews, ...Object.fromEntries(years.map((y) => [y, local.yearReviews[y]])) },
    updatedAt: now,
  };
}

export function load(storage = globalThis.localStorage) {
  const raw = storage.getItem(KEY);
  if (!raw) return defaultState();
  try {
    return migrate(JSON.parse(raw));
  } catch (err) {
    storage.setItem(`${KEY}:corrupt-${Date.now()}`, raw);
    console.error('Could not read saved data, starting fresh', err);
    return defaultState();
  }
}

export function save(state, storage = globalThis.localStorage) {
  storage.setItem(KEY, JSON.stringify(state));
}

export const exportJSON = (state) => JSON.stringify({ ...state, exportedAt: new Date().toISOString() }, null, 2);

export function importJSON(text) {
  const doc = JSON.parse(text);
  delete doc.exportedAt;
  return migrate(doc);
}
