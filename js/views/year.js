// Your year in review: totals and month-by-month across all apps, plus an AI
// question that writes the story of the year (you paste the answer back).

import { esc, onAction, onForm } from '../ui.js';
import { readApp } from '../apps.js';
import { yearStats, yearLines, yearPrompt } from '../review.js';
import { aiBlock, askAI, recordTexts } from './review.js';

/** Scheduled hours per month from Shift Rhythm's own rules (logged times where you have them). */
async function hoursByMonth(shift, year) {
  if (!shift?.roster || !Object.keys(shift.roster).length) return null;
  const { monthHours } = await import('/shift-rhythm/js/hours.js');
  return Array.from({ length: 12 }, (_, i) => Math.round(monthHours(shift.roster, shift.templates, year, i + 1, shift.worked || {}).total / 60));
}

function topExercises(workout, year) {
  const counts = new Map();
  for (const w of workout?.workouts || []) {
    if (!w.date.startsWith(String(year))) continue;
    for (const e of w.exercises || []) if (e.kind !== 'cardio' && e.name) counts.set(e.name, (counts.get(e.name) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, n]) => ({ name, n }));
}

/** One small bar chart: 12 months of one measure (no legend: the heading names it). */
function monthBars(title, months, key, fmt = (v) => v) {
  const values = months.map((m) => m[key]);
  const max = Math.max(...values.filter((v) => v != null), 0);
  if (!max) return '';
  return `<figure class="months"><figcaption>${esc(title)}</figcaption><div class="month-bars">
    ${months.map((m) => {
      const v = m[key];
      const pct = !v ? 0 : Math.max(3, Math.round((v / max) * 100));
      return `<div class="mb" title="${esc(`${m.name}: ${v == null ? 'no data' : fmt(v)}`)}"><span class="mb-bar${!v ? ' mb-none' : ''}" style="height:${pct}%"></span><span class="mb-label">${m.name[0]}</span></div>`;
    }).join('')}
  </div></figure>`;
}

export function render(root, ctx) {
  const thisYear = Number(ctx.today().slice(0, 4));
  const year = Number(sessionStorage.getItem('home:year')) || thisYear;
  const saved = ctx.state.yearReviews?.[year] || null;
  const apps = { home: ctx.state, shift: readApp('shift'), reading: readApp('reading'), study: readApp('study'), workout: readApp('workout') };
  const years = [...new Set([thisYear, thisYear - 1, ...Object.keys(ctx.state.checkins || {}).map((d) => Number(d.slice(0, 4)))])].sort((a, b) => b - a);

  root.innerHTML = `
    <h1>🎆 Your ${year}</h1>
    <p><label class="small muted">Year <select data-year>${years.map((y) => `<option${y === year ? ' selected' : ''}>${y}</option>`).join('')}</select></label></p>
    <div data-year-body><section class="card wide"><p class="muted">Adding up your year…</p></section></div>`;

  (async () => {
    const [hours, records] = await Promise.all([
      hoursByMonth(apps.shift, year).catch(() => null),
      recordTexts(apps.workout, `${year}-01-01`, `${year}-12-31`).catch(() => []),
    ]);
    const y = yearStats(apps, year, { hoursByMonth: hours, records, topExercises: topExercises(apps.workout, year) });
    const lines = yearLines(y);
    const body = root.querySelector('[data-year-body]');
    if (!body) return;
    body.innerHTML = `
      <section class="card wide">
        <h2>The year in numbers</h2>
        ${lines.length ? `<ul class="list compact">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : '<p class="small muted">Nothing tracked this year yet.</p>'}
      </section>
      <section class="card wide">
        <h2>Month by month</h2>
        <div class="months-grid">
          ${monthBars('Average mood (1–5)', y.months, 'mood', (v) => `${v}/5`)}
          ${monthBars('Workouts', y.months, 'workouts')}
          ${monthBars('Pages read', y.months, 'pages')}
          ${monthBars('Hours scheduled', y.months, 'hours', (v) => `${v} h`)}
        </div>
        <p class="small muted">Hover or tap a bar for the number. Months with no data are flat.</p>
      </section>
      ${aiBlock({
        prompt: yearPrompt(y), answer: saved?.ai, form: 'year-ai', title: `Ask the AI to write your ${year}`,
        intro: 'It writes the story of your year from these numbers: what you can be proud of, the patterns, and 3 realistic goals for next year.',
      })}`;
  })();

  root.querySelector('[data-year]').addEventListener('change', (e) => {
    sessionStorage.setItem('home:year', e.target.value);
    ctx.render();
  });
  onAction(root, { 'ai-ask': (el) => askAI(root, el) });
  onForm(root, {
    'year-ai': (v) => ctx.update((s) => {
      s.yearReviews ||= {};
      s.yearReviews[year] = { ai: String(v.answer || '').trim(), at: Date.now() };
    }, `Saved with your ${year}`),
  });
}
