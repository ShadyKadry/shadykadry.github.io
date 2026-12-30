// Weekly review: the last 7 days across all apps, a short look back, up to 3
// goals for next week, and an AI coach (a ready question to paste into ChatGPT
// or Claude; you paste the answer back and it's kept with the review).

import { esc, onAction, onForm, toast } from '../ui.js';
import { addDays, fmtDate } from '../dates.js';
import { uid } from '../store.js';
import { readApp } from '../apps.js';
import { mondayOf, periodStats, statLines, weekPrompt } from '../review.js';
import { freeLines, reviewInfo } from '../weekly.js';

/** "Ask the AI" block: the question, copy + open buttons, and a box for the answer. */
export function aiBlock({ prompt, answer = '', form, title = 'Ask the AI coach', intro }) {
  return `<section class="card wide ai-card">
    <h2>🤖 ${esc(title)}</h2>
    <p class="small">${intro}</p>
    <div class="buttons">
      <button class="btn btn-primary" data-action="ai-ask" data-to="https://chatgpt.com/">Copy question, open ChatGPT</button>
      <button class="btn" data-action="ai-ask" data-to="https://claude.ai/new">…or Claude</button>
    </div>
    <details><summary>See the question</summary><textarea class="ai-prompt" rows="10" readonly>${esc(prompt)}</textarea></details>
    <form class="form" data-form="${form}">
      <label>Paste the answer here to keep it <textarea name="answer" rows="${answer ? 8 : 3}" placeholder="The AI's answer">${esc(answer)}</textarea></label>
      <div class="buttons"><button class="btn">Save answer</button></div>
    </form>
    <p class="small muted">Nothing is sent anywhere by this page: you copy the question yourself. It contains only the numbers shown above, your own words from this page and your shift days, never names of people.</p>
  </section>`;
}

/** Copies the question and opens the chat in a new tab. */
export async function askAI(root, el) {
  const text = root.querySelector('.ai-prompt').value;
  try {
    await navigator.clipboard.writeText(text);
    toast('Question copied: paste it into the chat');
  } catch {
    root.querySelector('.ai-card details').open = true;
    root.querySelector('.ai-prompt').select();
    toast('Copy the question from the box, then paste it into the chat');
  }
  window.open(el.dataset.to, '_blank', 'noopener');
}

/** Habit results (Shift Rhythm's own rules) for the 7 days ending on `to`. */
async function habitResults(shift, to) {
  if (!shift?.habits?.length) return [];
  const { completion } = await import('/shift-rhythm/js/habits.js');
  return shift.habits.map((h) => ({ name: h.name, ...completion(h, shift.habitLog, shift.roster || {}, to, 7) }));
}

/** New personal records set in workouts between from and to (Workout Log's own rules). */
export async function recordTexts(workout, from, to) {
  const list = (workout?.workouts || []).filter((w) => w.date >= from && w.date <= to);
  if (!list.length) return [];
  const { recordsIn } = await import('/workout-log/js/workouts.js');
  return list.flatMap((w) => recordsIn(workout.workouts, w).map((r) => r.text));
}

function shiftLines(shift, from, days) {
  const names = new Map((shift?.templates || []).map((t) => [t.code, t]));
  const out = [];
  for (let k = 0; k < days; k++) {
    const iso = addDays(from, k);
    const code = shift?.roster?.[iso];
    if (!code) continue;
    const t = names.get(code);
    out.push(`${fmtDate(iso)}: ${t?.start ? `${code} ${t.start}–${t.end}` : code === 'U' ? 'vacation' : code === '/' || code === 'off' ? 'day off' : code}`);
  }
  return out;
}

export function render(root, ctx) {
  const today = ctx.today();
  const from = addDays(today, -6);
  const week = mondayOf(today);
  const reviews = ctx.state.reviews || [];
  const current = reviews.find((r) => r.week === week) || null;
  const previous = reviews.find((r) => r.week < week && r.goals?.length) || null;
  const info = reviewInfo(ctx.state, today);
  const apps = { home: ctx.state, shift: readApp('shift'), reading: readApp('reading'), study: readApp('study'), workout: readApp('workout') };

  root.innerHTML = `
    <h1>Weekly review</h1>
    <p class="muted">${fmtDate(from)} – ${fmtDate(today)}. ${current ? 'Done for this week ✓ (you can still change it).' : `Best on your first day off: this week ${info.day === today ? 'that’s today' : info.day < today ? `that was ${fmtDate(info.day)}, so any time now` : `that’s ${fmtDate(info.day)}`}.`}</p>
    <section class="card wide" data-review-stats><h2>Your week</h2><p class="muted">Loading…</p></section>
    ${previous ? `<section class="card wide">
      <h2>Last week’s goals</h2>
      <ul class="list">${previous.goals.map((g, i) => `<li><label class="check"><input type="checkbox" data-action="goal" data-review="${esc(previous.id)}" data-i="${i}"${g.done ? ' checked' : ''}> ${esc(g.text)}</label></li>`).join('')}</ul>
    </section>` : ''}
    <section class="card wide">
      <h2>Look back</h2>
      <form class="form" data-form="review">
        <label>What went well? <textarea name="wins" rows="2">${esc(current?.wins || '')}</textarea></label>
        <label>What slipped, and why? <textarea name="slipped" rows="2">${esc(current?.slipped || '')}</textarea></label>
        <p class="small"><strong>Up to 3 goals for next week</strong> <span class="muted">(small and concrete; the AI can suggest some, see below)</span></p>
        ${[0, 1, 2].map((i) => `<input name="goal${i}" aria-label="Goal ${i + 1}" value="${esc(current?.goals?.[i]?.text || '')}" placeholder="${['e.g. 2 workouts on free days', 'e.g. read 15 pages on night breaks', 'e.g. call Sam on Saturday'][i]}">`).join('')}
        <div class="buttons"><button class="btn btn-primary">${current ? 'Update review' : 'Save review'}</button></div>
      </form>
    </section>
    <div data-ai><section class="card wide"><h2>🤖 Ask the AI coach</h2><p class="muted">Loading…</p></section></div>
    ${reviews.length ? `<section class="card wide"><details><summary>Past reviews (${reviews.length})</summary><ul class="list">
      ${reviews.map((r) => `<li><strong>Week of ${esc(fmtDate(r.week))}</strong>
        ${r.wins ? `<p class="small"><span class="muted">Went well:</span> ${esc(r.wins)}</p>` : ''}
        ${r.slipped ? `<p class="small"><span class="muted">Slipped:</span> ${esc(r.slipped)}</p>` : ''}
        ${r.goals?.length ? `<p class="small"><span class="muted">Goals:</span> ${r.goals.map((g) => `${g.done ? '✅' : '⬜'} ${esc(g.text)}`).join(' · ')}</p>` : ''}
        ${r.ai ? `<details><summary class="small">AI coach</summary><p class="small pre">${esc(r.ai)}</p></details>` : ''}</li>`).join('')}
    </ul></details></section>` : ''}
    <p class="center"><a href="#/year">🎆 Your year in review →</a></p>`;

  (async () => {
    const [habits, records, free] = await Promise.all([
      habitResults(apps.shift, today).catch(() => []),
      recordTexts(apps.workout, from, today).catch(() => []),
      freeLines(apps.shift, addDays(week, 7), 7).catch(() => null),
    ]);
    const stats = periodStats(apps, from, today, { habits, records });
    const lines = statLines(stats);
    const statsEl = root.querySelector('[data-review-stats]');
    if (statsEl) {
      statsEl.innerHTML = `<h2>Your week</h2>${lines.length ? `<ul class="list compact">${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`
        : '<p class="small muted">Nothing tracked in the last 7 days yet.</p>'}`;
    }
    const prompt = weekPrompt(stats, current || {}, previous?.goals || [], { shifts: shiftLines(apps.shift, addDays(week, 7), 7), free: free || [] });
    const aiEl = root.querySelector('[data-ai]');
    if (aiEl) {
      aiEl.innerHTML = aiBlock({
        prompt, answer: current?.ai, form: 'review-ai',
        intro: 'It reads your week like a coach who knows shift work: what went well, one pattern, and 3 goals that fit next week’s shifts. Save your look back first, so your own words are part of the question.',
      });
    }
  })();

  const upsert = (patch) => ctx.update((s) => {
    s.reviews ||= [];
    let r = s.reviews.find((x) => x.week === week);
    if (!r) {
      r = { id: uid(), week, date: today, from, to: today, wins: '', slipped: '', goals: [], ai: '' };
      s.reviews.unshift(r);
    }
    Object.assign(r, patch, { date: today, to: today });
  }, patch.ai !== undefined ? 'Answer saved with this week’s review' : 'Review saved. See you next week.');

  onForm(root, {
    review: (v) => {
      const goals = [v.goal0, v.goal1, v.goal2].map((t) => String(t || '').trim()).filter(Boolean)
        .map((text) => ({ text, done: current?.goals?.find((g) => g.text === text)?.done || false }));
      upsert({ wins: v.wins || '', slipped: v.slipped || '', goals });
    },
    'review-ai': (v) => upsert({ ai: String(v.answer || '').trim() }),
  });
  onAction(root, {
    'ai-ask': (el) => askAI(root, el),
    goal: (el) => ctx.update((s) => {
      const g = s.reviews.find((r) => r.id === el.dataset.review)?.goals?.[Number(el.dataset.i)];
      if (g) g.done = !g.done;
    }),
  });
}

/** Today page: this week's goals (from last week's review) and the review status. */
export function weekCard(state, today) {
  const week = mondayOf(today);
  const reviews = state.reviews || [];
  const goalsFrom = reviews.find((r) => r.week < week && r.goals?.length);
  const done = reviews.some((r) => r.week === week);
  const info = reviewInfo(state, today);
  const status = done ? 'Review done ✓' : info.day === today ? '<strong>Review due today</strong>' : info.day < today ? `<strong>Review due</strong> (since ${esc(fmtDate(info.day))})` : `Review on ${esc(fmtDate(info.day))}`;
  return `<div class="row"><h2>This week</h2><a class="card-link" href="#/review">Weekly review →</a></div>
    ${goalsFrom ? `<ul class="list compact">${goalsFrom.goals.map((g, i) => `<li><label class="check"><input type="checkbox" data-action="week-goal" data-review="${esc(goalsFrom.id)}" data-i="${i}"${g.done ? ' checked' : ''}> ${esc(g.text)}</label></li>`).join('')}</ul>`
      : '<p class="small muted">No goals yet: set up to 3 in your weekly review.</p>'}
    <p class="small">${status}</p>`;
}
