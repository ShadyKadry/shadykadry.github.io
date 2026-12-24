// Daily: the check-in, the streak, your mood over time, and reminders.

import { esc, onAction, onForm, toast } from '../ui.js';
import { fmtDate } from '../dates.js';
import { readApp } from '../apps.js';
import { moodByShift } from '../daylio.js';
import {
  MOODS, DEFAULT_TAGS, moodOf, streakInfo, nextMilestone, lastDays, tagInsights, dailyGoals, appStreaks, FREEZE_EVERY, MAX_FREEZES, missedDays, streakIfFilled, FILL_DAYS,
} from '../daily.js';
import { reminderCard, bindReminders } from '../remind.js';

export const tagsOf = (state) => state.tags ?? DEFAULT_TAGS;

/** The check-in form: faces first; tags, note and Save show once a face is picked. */
export function checkinForm(state, existing = null) {
  return `<form class="checkin" data-form="checkin">
    <div class="moods" role="radiogroup" aria-label="How was today?">
      ${MOODS.map((m) => `<label class="mood mood-${m.value}"><input type="radio" name="mood" value="${m.value}"${existing?.mood === m.value ? ' checked' : ''} required>
        <span class="face" aria-hidden="true">${m.face}</span><span class="mood-label">${m.label}</span></label>`).join('')}
    </div>
    <div class="checkin-more">
      <div class="tags">${tagsOf(state).map((t) => `<label class="tag-chip"><input type="checkbox" name="tag" value="${esc(t)}"${existing?.tags.includes(t) ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}</div>
      <label class="note">Note (optional)<input name="note" maxlength="500" value="${esc(existing?.note ?? '')}" placeholder="One line about today"></label>
      <div class="buttons"><button class="btn btn-primary">${existing ? 'Save changes' : 'Check in'}</button></div>
    </div>
  </form>`;
}

/** Reads the check-in form (tags are many checkboxes with one name). */
export const checkinValues = (v, form) => ({ mood: v.mood, note: v.note, tags: [...form.querySelectorAll('input[name="tag"]:checked')].map((i) => i.value) });

const flame = (s) => `<span class="flame${s.doneToday ? '' : ' flame-off'}" aria-hidden="true">🔥</span>`;

function goalsList(goals) {
  return `<ul class="goals">${goals.map((g) => `<li class="${g.done ? 'done' : ''}"><a href="${g.href}">
    <span aria-hidden="true">${g.done ? '✅' : '⬜'}</span> ${esc(g.label)}${g.progress && !g.done ? ` <span class="muted">${g.progress}</span>` : ''}</a></li>`).join('')}</ul>`;
}

export function todaysGoals(ctx, s) {
  return dailyGoals({ checkedIn: s.doneToday, shift: readApp('shift'), study: readApp('study'), reading: readApp('reading'), workout: readApp('workout') }, ctx.today());
}

/** "3 missed days" with what filling them in does to the streak. */
function missedText(ctx, s) {
  const day = ctx.checkinDay();
  const n = missedDays(ctx.state.checkins, day).length;
  if (!n) return '';
  const would = streakIfFilled(ctx.state.checkins, day);
  return `${n} missed day${n === 1 ? '' : 's'} you can still fill in${would > s.current ? `: ${s.current ? 'makes it' : 'brings back'} a ${would}-day streak` : ''}`;
}

/** One row per missed day; tapping a face fills it in. */
function missedCard(ctx, s) {
  const days = missedDays(ctx.state.checkins, ctx.checkinDay());
  if (!days.length) return '';
  return `<section class="card" id="missed">
      <h2>Missed days</h2>
      <p class="small muted">${missedText(ctx, s)}. Tap how the day was. You can go back ${FILL_DAYS} days.</p>
      ${days.map((iso) => {
        const name = fmtDate(iso, { weekday: 'short', day: 'numeric', month: 'short' });
        return `<div class="missed-row"><strong class="small">${name}</strong><span class="missed-faces">${MOODS.map((m) => `<button type="button" class="missed-face" data-action="fill-day" data-day="${iso}" data-mood="${m.value}" aria-label="${name}: ${m.label}" title="${m.label}">${m.face}</button>`).join('')}</span></div>`;
      }).join('')}
    </section>`;
}

/** The card at the top of Today. */
export function dailyCard(ctx) {
  const day = ctx.checkinDay();
  const s = streakInfo(ctx.state.checkins, day);
  const goals = todaysGoals(ctx, s);
  const done = goals.filter((g) => g.done).length;
  const today = ctx.state.checkins[day];
  const missed = missedText(ctx, s);
  const missedLine = missed ? `<p class="small"><a href="#/daily">${missed} →</a></p>` : '';
  const head = `<div class="row"><h2>${flame(s)} ${s.current ? `${s.current}-day streak` : 'Daily check-in'}</h2>
    <a class="card-link" href="#/daily">${s.freezes ? `❄️ ${s.freezes} · ` : ''}Your days →</a></div>`;
  if (!today) {
    return `${head}
      <p class="small ${s.atRisk ? 'risk' : 'muted'}">${s.atRisk
        ? `Check in today to keep your ${s.current}-day streak${s.freezes ? ` (or a freeze covers it, you have ${s.freezes})` : ''}.`
        : s.best ? `Start a new streak today. Your best: ${s.best} days.` : 'How was today? Ten seconds, once a day. Do it daily and watch the streak grow.'}</p>
      ${missedLine}
      ${checkinForm(ctx.state)}
      ${goals.length > 1 ? `<p class="small muted goals-head">Today: ${done}/${goals.length}</p>${goalsList(goals)}` : ''}`;
  }
  const m = moodOf(today.mood);
  const next = nextMilestone(s.current);
  return `${head}
    <p><span class="face-sm">${m.face}</span> <strong>${m.label}</strong>${today.tags.length ? ` <span class="small muted">· ${today.tags.map(esc).join(', ')}</span>` : ''}
      <a class="small" href="#/daily">Edit</a></p>
    ${missedLine}
    ${next ? `<p class="small muted">${next - s.current} more day${next - s.current === 1 ? '' : 's'} to ${next} 🔥</p><div class="bar"><span style="width:${Math.round((s.current / next) * 100)}%"></span></div>` : ''}
    ${goals.length > 1 ? `<p class="small muted goals-head">Today: ${done}/${goals.length}${done === goals.length ? ' · all done, nice 🎉' : ''}</p>${goalsList(goals)}` : ''}`;
}

const moodClass = (c) => (c ? `m${c.mood}` : '');

/** All your streaks side by side: check-in, reading, studying. */
function streaksCard(ctx, s) {
  const apps = appStreaks({ study: readApp('study'), reading: readApp('reading') }, ctx.today());
  const row = (label, href, x, unit) => `<a class="streak-row" href="${href}">
    <span class="flame${x.doneToday ? '' : ' flame-off'}" aria-hidden="true">🔥</span><strong>${x.current}</strong>
    <span>${esc(label)}</span><span class="small ${x.atRisk ? 'risk' : 'muted'}">${x.doneToday ? `done today` : x.atRisk ? `${unit} today to keep it` : x.current ? '' : 'start today'}${x.freezes ? ` · ❄️ ${x.freezes}` : ''}</span></a>`;
  const rows = [
    row('Check-in', '#/daily', s, 'check in'),
    apps.reading && row('Reading', '/reading-log/', apps.reading, 'read a page'),
    apps.study && row('Studying', '/cloud-study/#/cards', apps.study, 'do a card'),
  ].filter(Boolean);
  return rows.length > 1 ? `<section class="card"><h2>Your streaks</h2><div class="streak-rows">${rows.join('')}</div></section>` : '';
}

export function render(root, ctx) {
  const { state } = ctx;
  const day = ctx.checkinDay();
  const s = streakInfo(state.checkins, day);
  const today = state.checkins[day];
  const next = nextMilestone(s.current);
  const weeks = lastDays(state.checkins, day, 35);
  const insights = tagInsights(state.checkins).slice(0, 6);
  const byShift = moodByShift(state.checkins, readApp('shift'));
  const history = Object.entries(state.checkins).sort(([a], [b]) => b.localeCompare(a)).slice(0, 30);
  const goals = todaysGoals(ctx, s);

  root.innerHTML = `
    <h1>Daily</h1>
    <section class="card streak-hero">
      <div class="streak-big">${flame(s)}<strong>${s.current}</strong><span>day${s.current === 1 ? '' : 's'} in a row</span></div>
      <p class="small muted">Best ${s.best} · ${s.total} check-in${s.total === 1 ? '' : 's'} ·
        <span title="Every ${FREEZE_EVERY} days in a row earns a freeze (hold up to ${MAX_FREEZES}). A missed day uses one, so a rough shift week doesn't break the streak.">❄️ ${s.freezes} freeze${s.freezes === 1 ? '' : 's'}</span></p>
      ${next ? `<div class="bar"><span style="width:${Math.round((s.current / next) * 100)}%"></span></div><p class="small muted">${next - s.current} to go until ${next}.</p>` : ''}
    </section>

    <section class="card">
      <h2>${today ? 'Today’s check-in' : 'How was today?'}</h2>
      ${checkinForm(state, today)}
      ${today ? '<div class="buttons"><button class="btn btn-small btn-ghost btn-danger" data-action="delete-today">Remove today’s check-in</button></div>' : ''}
    </section>

    ${missedCard(ctx, s)}

    ${streaksCard(ctx, s)}

    ${goals.length > 1 ? `<section class="card"><h2>Today’s goals</h2>${goalsList(goals)}
      <p class="small muted">Only the check-in keeps the streak. The rest come from your apps when you use them today.</p></section>` : ''}

    <section class="card">
      <h2>Last 5 weeks</h2>
      <div class="days" role="list">${weeks.map((d) => `<div role="listitem" class="dcell ${moodClass(d.checkin)}${s.frozen.has(d.iso) ? ' frozen' : ''}${d.iso === day ? ' today' : ''}"
        title="${esc(`${fmtDate(d.iso, { weekday: 'short', day: 'numeric', month: 'short' })}: ${d.checkin ? moodOf(d.checkin.mood).label : s.frozen.has(d.iso) ? 'freeze used' : 'no check-in'}`)}">
        <span class="muted">${Number(d.iso.slice(8))}</span>${d.checkin ? moodOf(d.checkin.mood).face : s.frozen.has(d.iso) ? '❄️' : ''}</div>`).join('')}</div>
      <p class="small muted">${MOODS.map((m) => `${m.face} ${m.label}`).join(' · ')} · ❄️ freeze</p>
    </section>

    <section class="card">
      <h2>What makes a good day</h2>
      ${insights.length ? `<ul class="list compact">${insights.map((i) => `<li class="row"><span>${esc(i.tag)} <span class="small muted">(${i.days} days)</span></span>
        <span class="${i.diff >= 0 ? 'up' : 'down'}">${i.diff >= 0 ? '▲' : '▼'} ${Math.abs(i.diff).toFixed(1)} mood</span></li>`).join('')}</ul>
        <p class="small muted">Average mood on days with that tag, compared with days without it.</p>`
      : `<p class="small muted">After ${Math.max(0, 8 - s.total)} more check-in${8 - s.total === 1 ? '' : 's'} with tags, this shows which things go with your better days (exercise? sleep? friends?).</p>`}
    </section>

    ${byShift.length ? `<section class="card">
      <h2>Mood and your shifts</h2>
      <ul class="list compact">${byShift.map((k) => `<li class="row"><span>${esc(k.label)} <span class="small muted">(${k.days} days)</span></span>
        <span>${moodOf(Math.round(k.avg)).face} ${k.avg.toFixed(1)} <span class="${k.diff >= 0 ? 'up' : 'down'} small">${k.diff >= 0 ? '▲' : '▼'} ${Math.abs(k.diff).toFixed(1)}</span></span></li>`).join('')}</ul>
      <p class="small muted">Average mood by kind of day, from your Shift Rhythm roster, compared with all your days.</p>
    </section>` : ''}

    ${reminderCard(ctx)}

    <section class="card">
      <h2>Your tags</h2>
      <div class="tags">${tagsOf(state).map((t) => `<span class="tag-chip static">${esc(t)} <button class="x" data-action="remove-tag" data-tag="${esc(t)}" aria-label="Remove ${esc(t)}">×</button></span>`).join('')}</div>
      <form class="form inline" data-form="add-tag"><label>New tag<input name="tag" maxlength="24" required placeholder="e.g. gym, meditation"></label><button class="btn">Add</button></form>
    </section>

    <section class="card">
      <h2>History</h2>
      ${history.length ? `<ul class="list compact">${history.map(([iso, c]) => `<li class="row"><span>${moodOf(c.mood).face} <strong>${fmtDate(iso, { weekday: 'short', day: 'numeric', month: 'short' })}</strong>
        ${c.tags.length ? `<span class="small muted">${c.tags.map(esc).join(', ')}</span>` : ''}${c.note ? `<br><span class="small">${esc(c.note)}</span>` : ''}</span>
        <button class="btn btn-small btn-ghost" data-action="delete-checkin" data-day="${iso}" aria-label="Delete">×</button></li>`).join('')}</ul>`
      : '<p class="small muted">Your check-ins show up here.</p>'}
    </section>`;

  onForm(root, {
    checkin: (v, form) => ctx.checkin(checkinValues(v, form)),
    'add-tag'(v) {
      const tag = v.tag.trim();
      if (!tag) return;
      if (tagsOf(state).includes(tag)) { toast('You already have that tag'); return; }
      ctx.update((st) => { st.tags = [...tagsOf(st), tag]; }, 'Tag added');
    },
  });
  onAction(root, {
    'fill-day': (el) => ctx.fillDay(el.dataset.day, el.dataset.mood),
    'remove-tag': (el) => ctx.update((st) => { st.tags = tagsOf(st).filter((t) => t !== el.dataset.tag); }, 'Tag removed (old check-ins keep it)'),
    'delete-today'() {
      if (confirm('Remove today’s check-in?')) ctx.update((st) => { delete st.checkins[day]; }, 'Removed');
    },
    'delete-checkin'(el) {
      if (confirm(`Delete the check-in for ${fmtDate(el.dataset.day)}?`)) ctx.update((st) => { delete st.checkins[el.dataset.day]; }, 'Deleted');
    },
  });
  bindReminders(root, ctx);
}
