// Offline support and updates. The service worker (sw.js) opens the app from
// the files on this device, so it starts at once even without a signal. A new
// version downloads in the background: a page nobody has touched yet reloads by
// itself, one in use shows a button. This file is the same in every app.

const CHECK_EVERY = 60 * 60_000;

export function keepUpdated() {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') return;
  const workers = navigator.serviceWorker;
  const before = workers.controller?.scriptURL;
  let touched = false;
  for (const type of ['pointerdown', 'keydown']) {
    addEventListener(type, () => { touched = true; }, { once: true, capture: true });
  }
  workers.addEventListener('controllerchange', () => {
    // On the first visit the page is already the newest version. (Home's worker
    // covers the whole site, so it can be in charge before this app's own.)
    if (!before || workers.controller?.scriptURL !== before) return;
    if (touched) offerReload();
    else location.reload();
  });

  workers.register('./sw.js').then((registration) => {
    let checked = Date.now();
    // An installed app can stay open for days without loading its page again.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - checked < CHECK_EVERY) return;
      checked = Date.now();
      registration.update().catch(() => {}); // no signal: next time
    });
  }).catch((err) => console.warn('Service worker not registered', err));
}

function offerReload() {
  if (document.getElementById('update-ready')) return;
  const el = document.createElement('div');
  el.id = 'update-ready';
  el.className = 'sync-alert update-ready';
  el.setAttribute('role', 'status');
  const button = document.createElement('button');
  button.className = 'btn btn-small';
  button.textContent = 'Reload';
  button.addEventListener('click', () => location.reload());
  el.append('A new version is ready.', button);
  document.getElementById('app').before(el);
}
