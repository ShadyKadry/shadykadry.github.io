// What every app needs around its views: the menu, and drawing a screen again
// without getting in the way of keyboard, screen reader or half-filled forms.
// This file is the same in every app.

const FIELDS = 'input, textarea, select';
const INSTANT = '[type="checkbox"], [type="radio"]';
let edited = null; // the section with a form someone has started filling in

/** True while redrawing by itself (a sync, a new day) would disturb the person. */
export function isBusy() {
  if (edited?.isConnected) return true;
  const el = document.activeElement;
  // A checkbox outside a form is saved at once, so there is nothing to lose.
  return Boolean(el?.matches(FIELDS) && (el.form || !el.matches(INSTANT)));
}

/** Marks the current screen in the menu and names it in the title. */
export function markNav(route) {
  const app = document.title.split(' · ').pop();
  let label = '';
  for (const link of document.querySelectorAll('.nav a')) {
    const here = link.getAttribute('href') === `#/${route}`;
    if (here) {
      link.setAttribute('aria-current', 'page');
      label = link.lastElementChild.textContent;
    } else {
      link.removeAttribute('aria-current');
    }
  }
  document.title = label ? `${label} · ${app}` : app;
}

/** What makes a control the same one after a redraw. */
const keyOf = (el) => JSON.stringify([el.tagName, el.name, el.type === 'radio' ? el.value : '', el.getAttribute('href'), { ...el.dataset }]);

/**
 * Shows a freshly drawn section. A fresh element per draw means event listeners
 * never pile up, but the browser drops the focus with the old one. So focus goes
 * to the same control again or, on a new screen (moved), to its start.
 */
export function showView(main, section, { moved = false } = {}) {
  const el = document.activeElement;
  const had = main.contains(el) && el !== main;
  const key = had && keyOf(el);
  const twins = (root) => [...root.querySelectorAll(el.tagName)].filter((x) => keyOf(x) === key);
  const at = had ? twins(main).indexOf(el) : -1;

  main.replaceChildren(section);
  edited = null;
  section.addEventListener('input', (event) => { if (event.target.form) edited = section; });
  section.addEventListener('reset', () => { edited = null; });

  if (moved) {
    main.focus({ preventScroll: true });
  } else if (had && !section.contains(document.activeElement)) {
    const same = twins(section);
    const next = same[Math.min(at, same.length - 1)];
    // On a phone, focusing a text field would open the keyboard again.
    const opensKeyboard = next?.matches(FIELDS) && !next.matches(INSTANT) && matchMedia('(pointer: coarse)').matches;
    (next && !next.disabled && !opensKeyboard ? next : main).focus({ preventScroll: true });
  }
}
