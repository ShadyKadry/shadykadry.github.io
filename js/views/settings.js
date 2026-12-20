// Settings: theme, sync status, the apps, backup.

import { download, esc, onAction, onForm, toast } from '../ui.js';
import { defaultState, exportJSON, importJSON } from '../store.js';
import { APPS, readApp } from '../apps.js';
import { makeLink } from '../links.js';
import { allForAI, collect } from '../export-all.js';
import { mergeDaylio, parseDaylio } from '../daylio.js';
import { uid } from '../store.js';

export function render(root, ctx) {
  const { state } = ctx;
  const s = ctx.syncStatus();
  const when = s.lastOk ? new Date(s.lastOk).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : null;

  root.innerHTML = `
    <h1>Settings</h1>
    <section class="card">
      <h2>Your apps</h2>
      <p class="small">Home shows today from each app on this page. It only reads their data; open an app to change anything there.</p>
      <ul class="list compact">${Object.entries(APPS).map(([id, a]) => `<li class="row">
        <a href="${a.url}">${esc(a.name)}</a>
        <span class="small muted">${readApp(id) ? 'used in this browser ✓' : 'not used in this browser yet'}</span></li>`).join('')}</ul>
    </section>

    <section class="card">
      <h2>Import from Daylio</h2>
      <p class="small">In Daylio: More → Backup &amp; Restore → Export → CSV. Then open the file here. Your moods, activities (as tags) and notes become check-ins, so your history and “Mood and your shifts” start full. Days you already checked in here are kept as they are.</p>
      <div class="buttons"><label class="btn">Open Daylio CSV<input type="file" data-daylio hidden></label></div>
    </section>

    <section class="card">
      <h2>Everything, for AI</h2>
      <p class="small">One file with the data of every app in this browser (check-ins, shifts and sleep, workouts, reading, studying), to give to Claude and ask for patterns. Sync settings, tokens and passphrases are left out.</p>
      <div class="buttons"><button class="btn" data-action="export-ai">Download for AI (.md)</button></div>
    </section>

    <section class="card${s.error ? ' card-warn' : ''}">
      <h2>Sync and backup</h2>
      ${s.on ? `<p class="small">On, through Shift Rhythm's sync on this device: your to-dos go into the same secret gist (encrypted with the same passphrase, if you set one), sync to your other devices, and are copied to your home server every night. ${when ? `Last synced ${when}.` : ''}</p>
        ${s.error ? `<p class="small"><strong>Problem:</strong> ${esc(s.error)}</p>` : ''}
        <div class="buttons"><button class="btn" data-action="sync-now"${s.busy ? ' disabled' : ''}>Sync now</button></div>`
      : `<p class="small">Off. Home syncs through Shift Rhythm: set up sync in <a href="/shift-rhythm/#/settings">Shift Rhythm → Settings → Sync</a> in this browser. Nothing to enter here.</p>`}
    </section>

    <section class="card" id="links">
      <h2>Your links</h2>
      <p class="small">Tiles on Today for any website or tool you use: a reader, a work portal, a booking page. They're saved in your own data (synced like your to-dos), not in Home's public code.</p>
      ${(state.links ?? []).length ? `<ul class="list compact">${state.links.map((l) => `<li class="row">
        <span><a href="${esc(l.url)}" rel="noopener">${esc(l.name)}</a>${l.hint ? ` <span class="small muted">· ${esc(l.hint)}</span>` : ''}</span>
        <button class="btn btn-small btn-ghost btn-danger" data-action="delete-link" data-id="${l.id}">Remove</button></li>`).join('')}</ul>` : ''}
      <form class="form" data-form="add-link">
        <div class="form-row">
          <label>Name<input name="name" required maxlength="40" placeholder="Bookwise"></label>
          <label>Address<input name="url" type="url" required placeholder="https://…"></label>
          <label>Hint (optional)<input name="hint" maxlength="40" placeholder="Read and listen"></label>
        </div>
        <div class="buttons"><button class="btn btn-primary">Add link</button></div>
      </form>
    </section>

    <section class="card">
      <h2>Look</h2>
      <form class="form" data-form="look">
        <label>Theme<select name="theme">
          ${['auto', 'dark', 'light'].map((t) => `<option value="${t}"${state.settings.theme === t ? ' selected' : ''}>${t === 'auto' ? 'Same as device' : t[0].toUpperCase() + t.slice(1)}</option>`).join('')}
        </select></label>
        <div class="buttons"><button class="btn btn-primary">Save</button></div>
      </form>
    </section>

    <section class="card">
      <h2>Your to-dos</h2>
      <div class="buttons">
        <button class="btn" data-action="export">Export backup</button>
        <label class="btn">Import backup<input type="file" data-import hidden></label>
        <button class="btn btn-danger" data-action="reset">Delete all to-dos</button>
      </div>
    </section>

    <section class="card">
      <h2>About</h2>
      <p class="small">Home v1.7.2: one page for today across your apps, plus to-dos.
        <a href="https://github.com/ShadyKadry/shadykadry.github.io">Source on GitHub</a> (MIT).</p>
    </section>`;

  onAction(root, {
    'sync-now': () => ctx.syncNow(),
    'delete-link'(el) {
      ctx.update((st) => { st.links = (st.links ?? []).filter((l) => l.id !== el.dataset.id); }, 'Link removed');
    },
    export: () => download(`home-${ctx.today()}.json`, exportJSON(state)),
    'export-ai': () => download(`all-my-data-for-ai-${ctx.today()}.md`, allForAI(collect(), ctx.today()), 'text/markdown'),
    reset() {
      if (confirm('Delete all to-dos on this device? (Synced copies follow on the next sync.)')) ctx.replace(defaultState(), 'All to-dos deleted');
    },
  });
  onForm(root, {
    'add-link'(v) {
      try {
        const link = makeLink(v, uid());
        ctx.update((st) => { (st.links ||= []).push(link); }, `${link.name} added to Today`);
      } catch (err) {
        toast(err.message);
      }
    },
  });
  onForm(root, { look: (v) => ctx.update((st) => { st.settings.theme = v.theme; }, 'Saved') });
  root.querySelector('[data-daylio]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const { days, entries, unknownMoods } = parseDaylio(await file.text());
      const dates = Object.keys(days).sort();
      if (!dates.length) { toast('No entries found in that file.'); return; }
      const fresh = dates.filter((d) => !state.checkins?.[d]).length;
      const skipped = unknownMoods.length ? `\n\nSkipped moods with names it doesn't know: ${unknownMoods.slice(0, 5).join(', ')}.` : '';
      if (!confirm(`Found ${entries} Daylio entries on ${dates.length} days (${dates[0]} to ${dates.at(-1)}). Add the ${fresh} days you haven't checked in here?${skipped}`)) return;
      ctx.update((st) => { st.checkins ||= {}; mergeDaylio(st.checkins, days); }, `Imported ${fresh} days from Daylio`);
    } catch (err) {
      toast(`Daylio import failed: ${err.message}`);
    }
  });
  root.querySelector('[data-import]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const next = importJSON(await file.text());
      if (confirm(`Replace what's here with the backup (${next.todos.length} to-dos, ${Object.keys(next.checkins).length} check-ins)?`)) ctx.replace(next, 'Backup imported');
    } catch (err) {
      toast(`Import failed: ${err.message}`);
    }
  });
}
