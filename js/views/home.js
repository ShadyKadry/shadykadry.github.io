// The dashboard: today at a glance, across all apps.

import { esc, onAction, onForm } from '../ui.js';
import { fmtDate } from '../dates.js';
import { groupTodos } from '../todos.js';
import { todoItem, addTodoForm } from '../components.js';
import { initials } from '../links.js';
import { dailyCard, checkinValues } from './daily.js';
import { appStreaks, dailyGoals } from '../daily.js';
import { APPS, readApp, workoutWeek, workSummary, habitSummary, peopleSummary, studySummary, readingSummary } from '../apps.js';

/** The app launcher: one tile per app, with a live hint filled in once each summary loads. */
function launcher(links) {
  const tile = (href, icon, name, hint, attrs = '') => `<a class="tile" href="${href}"${attrs}>
      <img src="${icon}" alt="" width="44" height="44"><span class="tile-name">${esc(name)}</span>
      <span class="tile-hint" data-hint="${hint}">${esc(hint === 'todos' || hint === 'calendar' ? '' : APPS[hint].about)}</span></a>`;
  return `<nav class="launcher" aria-label="Apps">
    ${Object.entries(APPS).map(([id, a]) => tile(a.url, `${a.url}icons/icon.svg`, a.name, id)).join('')}
    ${tile('#/todos', '/icons/todos.svg', 'To-dos', 'todos')}
    ${tile('https://calendar.google.com/', '/icons/calendar.svg', 'Calendar', 'calendar', ' rel="noopener"')}
    ${links.map((l) => `<a class="tile" href="${esc(l.url)}" rel="noopener">
      <span class="tile-letter" aria-hidden="true">${esc(initials(l.name))}</span><span class="tile-name">${esc(l.name)}</span>
      <span class="tile-hint">${esc(l.hint)}</span></a>`).join('')}
    <a class="tile tile-add" href="#/settings" title="Add your own link"><span class="tile-letter" aria-hidden="true">+</span><span class="tile-name">Add link</span><span class="tile-hint"></span></a>
  </nav>`;
}
const setHint = (root, id, text) => { const el = root.querySelector(`[data-hint="${id}"]`); if (el && text) el.textContent = text; };

const open = (app, label = `Open ${APPS[app].name}`) => `<a class="card-link" href="${APPS[app].url}">${esc(label)} →</a>`;
const notUsed = (app, what) => `<p class="small muted">${what} <a href="${APPS[app].url}">Open ${APPS[app].name}</a> in this browser once (or turn on its sync) and it shows up here.</p>`;
const h = (n) => `${Math.round(n / 6) / 10}`; // minutes -> hours, 1 decimal

function workCard(w) {
  if (!w) return `<h2>Work</h2>${notUsed('shift', 'No roster here yet.')}`;
  const s = w.shift;
  const head = s
    ? `<p class="big">${esc(s.name)} <span class="muted">${s.start}–${s.end}</span></p>
       <p>${w.alarm ? `Alarm <strong>${w.alarm}</strong>` : ''}${w.leave ? ` · leave <strong>${w.leave}</strong>` : ''}</p>`
    : `<p class="big">${w.code === 'U' ? 'Vacation 🌴' : 'Day off'}</p>${w.alarm ? `<p>Alarm ${w.alarm}</p>` : ''}`;
  return `<div class="row"><h2>Work today</h2>${open('shift', 'Shift Rhythm')}</div>
    ${head}
    ${w.tips.slice(0, 2).map((t) => `<p class="small muted">${esc(t)}</p>`).join('')}
    <div class="week">${w.week.map((d, i) => `<div class="wk${d.work ? ' wk-work' : ''}${i === 0 ? ' wk-today' : ''}" title="${esc(`${fmtDate(d.iso)}: ${d.name ?? 'not in roster'}`)}">
      <span class="muted">${fmtDate(d.iso, { weekday: 'narrow' })}</span><strong>${esc(d.code ?? (d.name ? '/' : '·'))}</strong></div>`).join('')}</div>
    <p class="small muted">This month: ${w.hours.shifts} shifts, ${h(w.hours.total)} h scheduled
      (night ${h(w.hours.night)} h, Sunday ${h(w.hours.sunday)} h, holiday ${h(w.hours.holiday)} h).</p>`;
}

function habitsCard(list) {
  if (!list) return `<h2>Habits</h2>${notUsed('shift', 'No habits yet.')}`;
  const due = list.filter((x) => x.done === false);
  return `<div class="row"><h2>Habits today</h2>${open('shift', 'Log')}</div>
    <ul class="list compact">${list.map((x) => `<li class="row">
      <span>${x.done ? '✅' : x.done === null ? '💤' : '⬜'} ${esc(x.name)}</span>
      <span class="small muted">${x.done === null ? 'rest day' : `${x.amount}/${x.target} ${esc(x.unit)}`}${x.streak ? ` · 🔥${x.streak}` : ''}</span></li>`).join('')}</ul>
    ${due.length ? '' : '<p class="small muted">All done for today.</p>'}`;
}

function studyCard(s) {
  if (!s) return `<h2>Study</h2>${notUsed('study', 'Not studying yet.')}`;
  const items = [
    s.reviewsDue ? `${s.reviewsDue} topic review${s.reviewsDue === 1 ? '' : 's'} due` : null,
    s.cardsDue ? `${s.cardsDue} card${s.cardsDue === 1 ? '' : 's'} due` : null,
    !s.cardsDue && s.cardsNew ? `${s.cardsNew} new cards` : null,
  ].filter(Boolean);
  return `<div class="row"><h2>Study</h2>${open('study', 'Study')}</div>
    <p><strong>${esc(s.exam)}</strong>${s.daysLeft !== null ? ` · ${s.daysLeft >= 0 ? `${s.daysLeft} days to go` : 'date passed'}` : ' · no date yet'}</p>
    <p class="small">${items.length ? items.join(' · ') : 'Nothing due today.'}</p>`;
}

function readingCard(books) {
  if (!books) return `<h2>Reading</h2>${notUsed('reading', 'No books yet.')}`;
  if (!books.length) return `<div class="row"><h2>Reading</h2>${open('reading', 'Books')}</div><p class="small muted">No book in progress.</p>`;
  return `<div class="row"><h2>Reading</h2>${open('reading', 'Log pages')}</div>
    ${books.map((b) => `<p><strong>${esc(b.title)}</strong> <span class="muted small">p. ${b.page}${b.pages ? ` of ${b.pages}` : ''}</span></p>
      ${b.pct !== null ? `<div class="bar"><span style="width:${b.pct}%"></span></div>` : ''}
      ${b.finish?.date ? `<p class="small muted">At this pace: done ${fmtDate(b.finish.date)}</p>` : ''}`).join('')}`;
}

function peopleCard(list) {
  if (!list) return `<h2>People</h2>${notUsed('shift', 'No one added yet.')}`;
  return `<div class="row"><h2>People</h2>${open('shift', 'People')}</div>
    ${list.length ? `<p class="small">Time to reach out: ${list.slice(0, 4).map((p) => `<strong>${esc(p.name)}</strong>${p.since !== null ? ` (${p.since} days)` : ''}`).join(', ')}${list.length > 4 ? ` and ${list.length - 4} more` : ''}.</p>`
      : '<p class="small muted">Nobody overdue.</p>'}`;
}

export function render(root, ctx) {
  const today = ctx.today();
  const g = groupTodos(ctx.state.todos, today);
  const now = [...g.overdue, ...g.today];
  root.innerHTML = `
    <h1>${fmtDate(today, { weekday: 'long', day: 'numeric', month: 'long' })}</h1>
    <section class="card wide daily-card">${dailyCard(ctx)}</section>
    ${launcher(ctx.state.links ?? [])}
    <section class="card wide" data-card="work"><h2>Work today</h2><p class="muted">Loading…</p></section>
    <section class="card wide">
      <div class="row"><h2>To-dos</h2><a class="card-link" href="#/todos">All to-dos (${g.upcoming.length + g.someday.length} more) →</a></div>
      ${addTodoForm(ctx.dueChoices())}
      ${now.length ? `<ul class="list todos">${now.map((t) => todoItem(t, today)).join('')}</ul>`
        : `<p class="small muted">Nothing due today.${g.upcoming[0] ? ` Next: ${esc(g.upcoming[0].title)} (${fmtDate(g.upcoming[0].due)}).` : ''}</p>`}
    </section>
    <div class="grid">
      <section class="card" data-card="habits"><h2>Habits</h2><p class="muted">Loading…</p></section>
      <section class="card" data-card="study"><h2>Study</h2><p class="muted">Loading…</p></section>
      <section class="card" data-card="reading"><h2>Reading</h2><p class="muted">Loading…</p></section>
      <section class="card" data-card="people"><h2>People</h2><p class="muted">Loading…</p></section>
    </div>`;

  const shift = readApp('shift');
  const fill = (name, promise, build) => promise.then(build).catch((err) => {
    console.warn(name, err);
    return `<h2>${name[0].toUpperCase() + name.slice(1)}</h2><p class="small muted">Couldn’t read this right now (${esc(err.message)}).</p>`;
  }).then((html) => {
    const el = root.querySelector(`[data-card="${name}"]`);
    if (el) el.innerHTML = html;
  });
  const openTodos = ctx.state.todos.filter((t) => !t.done).length;
  setHint(root, 'todos', now.length ? `${now.length} due today` : openTodos ? `${openTodos} open` : 'All clear');
  setHint(root, 'calendar', 'Google Calendar');
  const work = workSummary(shift, today);
  work.then((w) => w && setHint(root, 'shift', w.shift ? `${w.shift.code} ${w.shift.start}–${w.shift.end}` : w.code === 'U' ? 'Vacation' : 'Day off')).catch(() => {});
  const streaks = appStreaks({ study: readApp('study'), reading: readApp('reading') }, today);
  const goalOf = (id) => dailyGoals({ checkedIn: false, study: readApp('study'), reading: readApp('reading') }, today).find((g) => g.id === id);
  const withStreak = (x, text) => (x?.current ? `🔥${x.current} · ${text}` : text);
  const study = studySummary(readApp('study'), today);
  study.then((s) => s && setHint(root, 'study', withStreak(streaks.study, goalOf('study') ? `${goalOf('study').progress} cards` : s.reviewsDue + s.cardsDue ? `${s.reviewsDue + s.cardsDue} due` : 'Nothing due'))).catch(() => {});
  const reading = readingSummary(readApp('reading'), today);
  reading.then((b) => b && setHint(root, 'reading', withStreak(streaks.reading, goalOf('read') ? `${goalOf('read').progress} pages` : b[0] ? `p. ${b[0].page}` : 'No book yet'))).catch(() => {});
  const wk = workoutWeek(readApp('workout'), today);
  if (wk) setHint(root, 'workout', wk.training ? 'Workout in progress' : `${wk.done}/${wk.goal} this week${wk.done >= wk.goal ? ' ✓' : ''}`);
  fill('work', work, workCard);
  fill('habits', habitSummary(shift, today), habitsCard);
  fill('people', peopleSummary(shift, today), peopleCard);
  fill('study', study, studyCard);
  fill('reading', reading, readingCard);

  onAction(root, { toggle: (el) => ctx.toggleTodo(el.dataset.id) });
  onForm(root, { 'add-todo': (v, form) => ctx.addTodo(v, form), checkin: (v, form) => ctx.checkin(checkinValues(v, form)) });
}
