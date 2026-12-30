// Merges changes made on two devices since they last synced, so neither
// overwrites the other. This file is the same in every app.
//
// Each device remembers the copy it last had in common with the gist (the
// "base"). Comparing both sides with it shows who changed what:
// - changed on one side only: that change is kept, including deletions;
// - changed on both sides: the newer copy wins, for that one field only;
// - deleted on one side but edited on the other: the edited one is kept.
// Without a base (first sync after this was added) the newer copy wins.

const isObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const idOf = (x) => (isObject(x) ? x.id ?? x.code : undefined);

/** Same content, whatever the order of the keys (undefined = missing). */
export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
}

/** Items by id, or null if they don't all have a different one. */
function byId(list) {
  const map = new Map(list.map((x) => [idOf(x), x]));
  return map.size === list.length && !map.has(undefined) ? map : null;
}

/** Two objects that are different things (another workout, another mock exam) are never mixed. */
const sameThing = (a, b) => a.id === b.id && a.startedAt === b.startedAt;

/** win and lose are the newer and the older side. */
function merge(base, win, lose) {
  if (same(win, lose) || same(lose, base)) return win;
  if (same(win, base)) return lose;
  if (win === undefined) return lose;
  if (lose === undefined) return win;
  if (isObject(win) && isObject(lose) && sameThing(win, lose)) {
    const b = isObject(base) ? base : {};
    const out = {};
    for (const k of new Set([...Object.keys(win), ...Object.keys(lose)])) {
      const v = merge(b[k], win[k], lose[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(win) && Array.isArray(lose)) {
    const w = byId(win);
    const l = byId(lose);
    const b = byId(Array.isArray(base) ? base : []);
    if (w && l && b) {
      const out = [];
      for (const [id, x] of w) {
        const v = merge(b.get(id), x, l.get(id));
        if (v !== undefined) out.push(v);
      }
      // Items only the older side has: behind the item they followed there.
      let after = -1;
      for (const [id, x] of l) {
        const at = out.findIndex((y) => idOf(y) === id);
        if (at >= 0) { after = at; continue; }
        if (!w.has(id) && merge(b.get(id), undefined, x) !== undefined) out.splice(++after, 0, x);
      }
      return out;
    }
  }
  return win;
}

/** Both devices' changes in one document, newer than either. */
export function mergeStates(base, local, remote, now = Date.now()) {
  const localWins = (local.updatedAt || 0) >= (remote.updatedAt || 0);
  const out = localWins ? merge(base, local, remote) : merge(base, remote, local);
  return structuredClone({ ...out, updatedAt: Math.max(now, (local.updatedAt || 0) + 1, (remote.updatedAt || 0) + 1) });
}

/** What to do: 'push', 'pull', 'same' or 'merge'. */
export function syncPlan(base, local, remote) {
  if (!remote) return 'push';
  const l = local.updatedAt || 0;
  const r = remote.updatedAt || 0;
  if (l === r) return 'same';
  const newer = r > l ? 'pull' : 'push';
  // Exam Study swaps its lists when you switch exams: those can't be mixed.
  if (!base || local.settings?.examId !== remote.settings?.examId) return newer;
  const b = base.updatedAt || 0;
  // Another tab synced since this one loaded its data: that base isn't this tab's.
  if (l < b) return newer;
  // r < b is an old answer from GitHub, not a change.
  if (r > b) return l === b ? 'pull' : 'merge';
  return l === b ? 'same' : 'push';
}

/** A small key-value store in IndexedDB, which has far more room than localStorage. */
function idbStore() {
  const open = new Promise((resolve, reject) => {
    const req = indexedDB.open('app-sync', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('base');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  open.catch(() => {}); // reported by whoever awaits run()
  const run = async (mode, use) => {
    const db = await open;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('base', mode);
      const req = use(tx.objectStore('base'));
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () => reject(tx.error);
    });
  };
  return { get: (key) => run('readonly', (s) => s.get(key)), set: (key, doc) => run('readwrite', (s) => s.put(doc, key)) };
}

/**
 * The last copy this page had in common with the gist. Create it when the page
 * loads and await `ready` before using it: another open tab may sync later, but
 * this one still holds older data. It is kept in IndexedDB, not next to the
 * app's data: all the apps share localStorage's 5 MB, and that room is for data.
 * If it can't be read or written, syncing goes on without a base.
 */
export function baseStore(file, store = idbStore(), legacy = globalThis.localStorage) {
  let base = null;
  const load = async () => {
    // The first version kept it in localStorage: take it over and free the room.
    const key = `${file}:base`;
    const old = legacy?.getItem(key);
    try {
      base = (await store.get(file)) ?? (old ? JSON.parse(old) : null);
      if (old && base) await store.set(file, base);
    } catch (err) {
      console.warn('Sync base not available', err);
    }
    if (old) legacy.removeItem(key);
  };
  return {
    ready: load(),
    get: () => base,
    /**
     * Resolves when it's stored; there is no need to wait for that. If the app's
     * own data couldn't be saved (keep = false), the stored base has to stay the
     * old one too: after a reload it would claim changes this device doesn't have.
     */
    async set(doc, keep = true) {
      if (base && base.updatedAt === doc.updatedAt) return;
      base = structuredClone(doc);
      if (!keep) return;
      try { await store.set(file, base); } catch (err) { console.warn('Sync base not saved', err); }
    },
  };
}
