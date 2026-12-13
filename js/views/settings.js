// Settings: theme, sync status, the apps, backup.

import { download, esc, onAction, onForm, toast } from '../ui.js';
import { defaultState, exportJSON, importJSON } from '../store.js';
import { APPS, readApp } from '../apps.js';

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

    <section class="card${s.error ? ' card-warn' : ''}">
      <h2>Sync and backup</h2>
      ${s.on ? `<p class="small">On, through Shift Rhythm's sync on this device: your to-dos go into the same secret gist (encrypted with the same passphrase, if you set one), sync to your other devices, and are copied to your home server every night. ${when ? `Last synced ${when}.` : ''}</p>
        ${s.error ? `<p class="small"><strong>Problem:</strong> ${esc(s.error)}</p>` : ''}
        <div class="buttons"><button class="btn" data-action="sync-now"${s.busy ? ' disabled' : ''}>Sync now</button></div>`
      : `<p class="small">Off. Home syncs through Shift Rhythm: set up sync in <a href="/shift-rhythm/#/settings">Shift Rhythm → Settings → Sync</a> in this browser. Nothing to enter here.</p>`}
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
        <label class="btn">Import backup<input type="file" accept="application/json,.json" data-import hidden></label>
        <button class="btn btn-danger" data-action="reset">Delete all to-dos</button>
      </div>
    </section>

    <section class="card">
      <h2>About</h2>
      <p class="small">Home v1.0: one page for today across your apps, plus to-dos.
        <a href="https://github.com/ShadyKadry/shadykadry.github.io">Source on GitHub</a> (MIT).</p>
    </section>`;

  onAction(root, {
    'sync-now': () => ctx.syncNow(),
    export: () => download(`home-${ctx.today()}.json`, exportJSON(state)),
    reset() {
      if (confirm('Delete all to-dos on this device? (Synced copies follow on the next sync.)')) ctx.replace(defaultState(), 'All to-dos deleted');
    },
  });
  onForm(root, { look: (v) => ctx.update((st) => { st.settings.theme = v.theme; }, 'Saved') });
  root.querySelector('[data-import]').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      ctx.replace(importJSON(await file.text()), 'Backup imported');
    } catch (err) {
      toast(`Import failed: ${err.message}`);
    }
  });
}
