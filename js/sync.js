// Sync through Shift Rhythm's connection.
//
// All the apps live on the same site (shadykadry.github.io), so they share
// localStorage. When Shift Rhythm's sync is set up in this browser, this app
// uses the same secret gist, GitHub token and passphrase, and keeps its data
// in its own file next to shift-rhythm.json. There is nothing to set up here.
//
// - Changes from two devices are merged (see merge.js), using state.updatedAt
//   (set on every change) to see who changed something. The exception is the
//   first time after this browser joins existing sync: then the synced copy
//   always wins, so a nearly empty device can't overwrite the real data.
// - Encrypted with the same passphrase when Shift Rhythm uses one
//   (AES-GCM envelope, see crypto.js).
// - Nothing is uploaded after a failed or locked read, so a device with the
//   wrong passphrase can never overwrite the synced copy.
// - The home server copies the gist's files every night (see project-ideas).
//
// This file is the same in every app that syncs this way; only FILE differs.
// Network functions take `fetchImpl` so tests run without GitHub.

import { encryptJSON, decryptJSON, isEncrypted } from './crypto.js';
import { syncPlan, mergeStates } from './merge.js';

const API = 'https://api.github.com';
/** Where Shift Rhythm keeps its sync settings (token, gistId, passphrase). */
export const SHARED_CONFIG_KEY = 'shift-rhythm:sync';

/** Shift Rhythm's sync settings in this browser, or null if sync isn't set up there. */
export function sharedConfig(storage = globalThis.localStorage) {
  try {
    const c = JSON.parse(storage.getItem(SHARED_CONFIG_KEY));
    return c?.token && c?.gistId ? c : null;
  } catch {
    return null;
  }
}

const headers = (token) => ({
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  Authorization: `Bearer ${token}`,
});

async function call(fetchImpl, url, init) {
  const res = await fetchImpl(url, init);
  if (!res.ok) {
    const hint = {
      401: 'GitHub rejected Shift Rhythm’s token. Reconnect sync in Shift Rhythm.',
      403: 'GitHub refused the request (rate limit). Try again later.',
      404: 'The sync gist wasn’t found. Check sync in Shift Rhythm.',
    }[res.status];
    throw Object.assign(new Error(hint || `GitHub error ${res.status}`), { status: res.status });
  }
  return res.json();
}

/** This app's data from the gist, or null if it has never been uploaded. */
export async function pull(file, config, fetchImpl = fetch) {
  const gist = await call(fetchImpl, `${API}/gists/${encodeURIComponent(config.gistId)}`, { headers: headers(config.token), cache: 'no-store' });
  const f = gist.files?.[file];
  if (!f) return null;
  const text = f.truncated ? await (await fetchImpl(f.raw_url)).text() : f.content;
  const data = JSON.parse(text);
  return isEncrypted(data) ? decryptJSON(data, config.passphrase || '') : data;
}

/** Uploads this app's file only; other files in the gist are left alone. */
export async function push(file, config, state, fetchImpl = fetch) {
  const content = JSON.stringify(config.passphrase ? await encryptJSON(state, config.passphrase) : state);
  await call(fetchImpl, `${API}/gists/${encodeURIComponent(config.gistId)}`, {
    method: 'PATCH',
    headers: { ...headers(config.token), 'Content-Type': 'application/json' },
    body: JSON.stringify({ files: { [file]: { content } } }),
  });
}

/**
 * Remembers whether this app has synced since the browser joined existing sync
 * (Shift Rhythm sets config.joinedAt then). Create it when the page loads: a tab
 * that was already open when another one joined still holds the old data, so it
 * has to join too.
 */
export function joinTracker(file, storage = globalThis.localStorage) {
  const key = `${file}:joined`;
  let joined = storage?.getItem(key) ?? null;
  return {
    needed: (config) => Boolean(config.joinedAt) && String(config.joinedAt) !== joined,
    /** Call before replacing the data: keeps a copy of what this device had. */
    done(config, replaced = null) {
      if (replaced?.updatedAt) storage.setItem(`${file}:before-join`, JSON.stringify(replaced));
      joined = String(config.joinedAt);
      storage.setItem(key, joined);
    },
  };
}

/**
 * One sync round. With `join`, an existing synced copy wins whatever its age.
 * `base` is the copy this device last had in common with the gist (merge.js).
 * Returns { action, remote, base }: remote is the state to take over when the
 * action is 'pull' or 'merge' (a merge is uploaded by the next round), and base
 * the new copy in common. Throws on network errors and on a locked or wrong
 * passphrase (err.code 'locked' / 'wrong-passphrase'), before uploading anything.
 */
export async function syncOnce(file, config, local, fetchImpl = fetch, { join = false, base = null } = {}) {
  const remote = await pull(file, config, fetchImpl);
  const action = join && remote ? 'pull' : syncPlan(base, local, remote);
  if (action === 'merge') return { action, remote: mergeStates(base, local, remote), base: remote };
  if (action === 'pull') return { action, remote, base: remote };
  // 'same' can also mean GitHub sent an old answer: then the base stays.
  if (action === 'same') return { action, remote: null, base: remote.updatedAt === local.updatedAt ? structuredClone(remote) : base };
  // A copy: the state can change again while it uploads.
  const sent = structuredClone(local);
  await push(file, config, sent, fetchImpl);
  return { action, remote: null, base: sent };
}
