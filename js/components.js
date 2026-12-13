// Small HTML builders shared by the views.

import { esc } from './ui.js';
import { fmtDate, addDays } from './dates.js';
import { LISTS, REPEATS } from './todos.js';

export function dueLabel(due, today) {
  if (!due) return '';
  if (due < today) return `overdue · ${fmtDate(due)}`;
  if (due === today) return 'today';
  if (due === addDays(today, 1)) return 'tomorrow';
  return fmtDate(due);
}

export function todoItem(t, today) {
  const late = t.due && t.due < today && !t.done;
  return `<li class="todo${t.done ? ' todo-done' : ''}">
    <label class="todo-check"><input type="checkbox" data-action="toggle" data-id="${t.id}"${t.done ? ' checked' : ''}>
      <span class="todo-title">${esc(t.title)}</span></label>
    <span class="todo-meta">
      <span class="tag tag-${t.list}">${esc(LISTS[t.list] ?? t.list)}</span>
      ${t.due ? `<span class="${late ? 'late' : 'muted'}">${esc(dueLabel(t.due, today))}</span>` : ''}
      ${t.repeat ? `<span class="muted" title="${esc(REPEATS[t.repeat])}">↻</span>` : ''}
    </span>
    ${t.notes ? `<p class="small muted todo-notes">${esc(t.notes)}</p>` : ''}
  </li>`;
}

/**
 * The quick-add form. dueChoices: [{ value, label }] for the date buttons
 * (Today, Tomorrow, Next day off, ...), shown as radio chips.
 */
export function addTodoForm(dueChoices, { list = 'personal', full = false } = {}) {
  return `<form class="form add-todo" data-form="add-todo">
    <div class="inline-form">
      <label class="grow">To-do<input name="title" required maxlength="200" placeholder="What needs doing?" autocomplete="off"></label>
      <label>List<select name="list">${Object.entries(LISTS).map(([k, v]) => `<option value="${k}"${k === list ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      <button class="btn btn-primary">Add</button>
    </div>
    <div class="chips" role="radiogroup" aria-label="Due">
      ${dueChoices.map((c, i) => `<label class="chip"><input type="radio" name="due" value="${c.value}"${i === 0 ? ' checked' : ''}><span>${esc(c.label)}</span></label>`).join('')}
    </div>
    ${full ? `<details><summary>More: date, repeat, notes</summary>
      <div class="form-row">
        <label>Exact date<input type="date" name="dueExact"></label>
        <label>Repeat<select name="repeat">${Object.entries(REPEATS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      </div>
      <label>Notes<textarea name="notes" rows="2" maxlength="1000"></textarea></label>
    </details>` : ''}
  </form>`;
}
