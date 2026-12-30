// The strip at the top that says when sync has stopped working. Without it a
// broken sync (expired GitHub token, changed passphrase) only showed in Settings.
//
// - Something you have to fix: shown at once.
// - Offline or GitHub having a bad day: only after 3 days without a sync.
//
// This file is the same in every app.

const QUIET_DAYS = 3;
const DAY = 86_400_000;

/** What to tell the user about a failed sync, or null if it can wait. Pure, for tests. */
export function syncProblem(err, lastOk, now = Date.now()) {
  if (err.status === 401) return 'Sync has stopped: GitHub no longer accepts your token (it may have expired).';
  if (err.status === 404) return 'Sync has stopped: the synced data wasn’t found on GitHub.';
  if (err.code === 'locked' || err.code === 'wrong-passphrase') return 'Sync has stopped: this device needs the current passphrase.';
  const days = lastOk ? Math.floor((now - lastOk) / DAY) : 0;
  return days >= QUIET_DAYS ? `Not synced for ${days} days. Check the internet connection.` : null;
}

/** Call after every sync round: with the error, or null when it worked. */
export function reportSync(file, err) {
  const key = `${file}:last-sync`;
  if (!err) localStorage.setItem(key, String(Date.now()));
  const text = err ? syncProblem(err, Number(localStorage.getItem(key)) || 0) : null;
  let el = document.getElementById('sync-alert');
  if (!text) { el?.remove(); return; }
  if (!el) {
    el = document.createElement('div');
    el.id = 'sync-alert';
    el.className = 'sync-alert';
    el.setAttribute('role', 'status');
    document.getElementById('app').before(el);
  }
  el.innerHTML = '<span></span> <a href="/shift-rhythm/#/settings">Fix it in Shift Rhythm →</a>';
  el.firstElementChild.textContent = `${text} Your data is safe on this device.`;
}
