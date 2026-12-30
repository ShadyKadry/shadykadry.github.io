// Offline support for Home: it opens from the files stored on this device, so it
// starts at once with a weak signal or none. Bump VERSION whenever any file below
// changes: the new version then downloads in the background and js/updates.js
// switches to it.
//
// This worker sits at the site root, so its scope covers every path on
// shadykadry.github.io. It only answers for Home's own files and the other
// apps' modules Home imports; every other request (each app's own pages and
// files) is left alone, so each app keeps working with its own worker.
const VERSION = 'v1.11.0';
const CACHE = `home-${VERSION}`;
const OWN = [
  '/', '/index.html', '/manifest.webmanifest', '/css/styles.css',
  '/icons/icon.svg', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/calendar.svg', '/icons/todos.svg',
  '/js/app.js', '/js/store.js', '/js/dates.js', '/js/ui.js', '/js/todos.js', '/js/apps.js', '/js/components.js',
  '/js/sync.js', '/js/merge.js', '/js/safe-save.js', '/js/shell.js', '/js/updates.js', '/js/sync-alert.js', '/js/crypto.js', '/js/links.js', '/js/export-all.js', '/js/workout-plan.js', '/js/daylio.js', '/js/daily.js', '/js/remind.js',
  '/js/review.js', '/js/weekly.js', '/js/views/review.js', '/js/views/year.js',
  '/js/views/home.js', '/js/views/daily.js', '/js/views/todos.js', '/js/views/settings.js',
];
// FOREIGN_MODULES from js/apps.js (a worker can't import it), plus the apps' icons for the launcher.
const FOREIGN = [
  '/shift-rhythm/js/planner.js', '/shift-rhythm/js/dates.js', '/shift-rhythm/js/hours.js',
  '/shift-rhythm/js/habits.js', '/shift-rhythm/js/people.js', '/shift-rhythm/js/availability.js',
  '/cloud-study/js/study.js', '/cloud-study/js/dates.js', '/cloud-study/js/terms.js',
  '/reading-log/js/reading.js', '/reading-log/js/dates.js',
  '/workout-log/js/workouts.js', '/workout-log/js/dates.js', '/workout-log/js/parse.js', '/workout-log/js/exercises.js',
  '/shift-rhythm/icons/icon.svg', '/cloud-study/icons/icon.svg', '/reading-log/icons/icon.svg', '/workout-log/icons/icon.svg',
];
const own = new Set(OWN);
const foreign = new Set(FOREIGN);

self.addEventListener('install', (event) => {
  // 'reload' skips the browser's own cache, which may still have the last version.
  const fresh = (f) => new Request(f, { cache: 'reload' });
  event.waitUntil(caches.open(CACHE).then(async (c) => {
    await c.addAll(OWN.map(fresh));
    // One by one: a file missing in another app can't break Home's install.
    await Promise.allSettled(FOREIGN.map((f) => c.add(fresh(f))));
    await self.skipWaiting();
  }));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('home-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin) return;
  if (own.has(url.pathname)) event.respondWith(ownFile(url.pathname));
  else if (foreign.has(url.pathname)) event.respondWith(foreignFile(url.pathname, event));
});

async function ownFile(path) {
  const cache = await caches.open(CACHE);
  return (await cache.match(path)) ?? fetch(path);
}

/** Another app's file changes without a new version here: answer from the cache, refresh it for next time. */
async function foreignFile(path, event) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(path);
  const fresh = fetch(path, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await cache.put(path, res.clone());
    return res;
  });
  if (!hit) return fresh;
  event.waitUntil(fresh.catch(() => {})); // offline: the stored copy stays
  return hit;
}

// Daily reminders from the home server (see js/remind.js and server/).
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data?.text() };
  }
  event.waitUntil(self.registration.showNotification(data.title || 'How was today?', {
    body: data.body || 'Ten seconds: tap a face and keep the habit going.',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
    tag: data.tag || 'daily',
    renotify: true,
    data: { url: data.url || '/#/daily' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/#/daily', self.location.origin).href;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const home = wins.find((w) => new URL(w.url).pathname === '/');
    if (home) {
      await home.focus();
      return home.navigate(url).catch(() => null);
    }
    return self.clients.openWindow(url);
  })());
});
