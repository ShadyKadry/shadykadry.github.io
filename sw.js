// Offline support for Home: network first (always fresh when online), cache
// as fallback. Bump VERSION whenever any file below changes.
//
// This worker sits at the site root, so its scope covers every path on
// shadykadry.github.io. It only answers for Home's own files and the other
// apps' modules Home imports; every other request (each app's own pages and
// files) is left alone, so each app keeps working with its own worker.
const VERSION = 'v1.2.0';
const CACHE = `home-${VERSION}`;
const OWN = [
  '/', '/index.html', '/manifest.webmanifest', '/css/styles.css',
  '/icons/icon.svg', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/calendar.svg', '/icons/todos.svg',
  '/js/app.js', '/js/store.js', '/js/dates.js', '/js/ui.js', '/js/todos.js', '/js/apps.js', '/js/components.js',
  '/js/sync.js', '/js/crypto.js', '/js/links.js',
  '/js/views/home.js', '/js/views/todos.js', '/js/views/settings.js',
];
// FOREIGN_MODULES from js/apps.js (a worker can't import it), plus the apps' icons for the launcher.
const FOREIGN = [
  '/shift-rhythm/js/planner.js', '/shift-rhythm/js/dates.js', '/shift-rhythm/js/hours.js',
  '/shift-rhythm/js/habits.js', '/shift-rhythm/js/people.js',
  '/cloud-study/js/study.js', '/cloud-study/js/dates.js', '/cloud-study/js/terms.js',
  '/reading-log/js/reading.js', '/reading-log/js/dates.js',
  '/shift-rhythm/icons/icon.svg', '/cloud-study/icons/icon.svg', '/reading-log/icons/icon.svg',
];
const HANDLED = new Set([...OWN, ...FOREIGN]);

self.addEventListener('install', (event) => {
  // Foreign modules are cached when first used, so a missing one can't break install.
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(OWN)).then(() => self.skipWaiting()));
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
  if (event.request.method !== 'GET' || url.origin !== location.origin || !HANDLED.has(url.pathname)) return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(url.pathname, copy));
        }
        return res;
      })
      .catch(() => caches.match(url.pathname).then((hit) => hit || (event.request.mode === 'navigate' ? caches.match('/') : Response.error()))),
  );
});
