// All to-dos: filter by list, add with date/repeat/notes, edit, delete.

import { esc, onAction, onForm } from '../ui.js';
import { groupTodos, LISTS, REPEATS } from '../todos.js';
import { todoItem, addTodoForm } from '../components.js';

let filter = '';

function editor(t) {
  return `<details class="todo-edit"><summary>Edit</summary>
    <form class="form" data-form="edit-todo" data-id="${t.id}">
      <label>Title<input name="title" value="${esc(t.title)}" required maxlength="200"></label>
      <div class="form-row">
        <label>List<select name="list">${Object.entries(LISTS).map(([k, v]) => `<option value="${k}"${k === t.list ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
        <label>Due<input type="date" name="due" value="${t.due}"></label>
        <label>Repeat<select name="repeat">${Object.entries(REPEATS).map(([k, v]) => `<option value="${k}"${k === t.repeat ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
      </div>
      <label>Notes<textarea name="notes" rows="2" maxlength="1000">${esc(t.notes)}</textarea></label>
      <div class="buttons"><button class="btn btn-primary">Save</button>
        <button class="btn btn-ghost btn-danger" type="button" data-action="delete" data-id="${t.id}">Delete</button></div>
    </form></details>`;
}

const section = (title, items, today, { cls = '' } = {}) => (items.length ? `
  <section class="card ${cls}"><h2>${title} <span class="muted small">${items.length}</span></h2>
    <ul class="list todos">${items.map((t) => todoItem(t, today).replace('</li>', `${editor(t)}</li>`)).join('')}</ul></section>` : '');

export function render(root, ctx) {
  const today = ctx.today();
  const g = groupTodos(ctx.state.todos, today, { list: filter || null });
  const counts = Object.fromEntries(Object.keys(LISTS).map((k) => [k, ctx.state.todos.filter((t) => !t.done && t.list === k).length]));
  const openCount = g.overdue.length + g.today.length + g.upcoming.length + g.someday.length;

  root.innerHTML = `
    <h1>To-dos</h1>
    <section class="card">${addTodoForm(ctx.dueChoices(), { list: filter || 'personal', full: true })}</section>
    <div class="chips filters" role="group" aria-label="Show list">
      <button class="chip${filter ? '' : ' chip-on'}" data-action="filter" data-list="" aria-pressed="${!filter}">All</button>
      ${Object.entries(LISTS).map(([k, v]) => `<button class="chip${filter === k ? ' chip-on' : ''}" data-action="filter" data-list="${k}" aria-pressed="${filter === k}">${v}${counts[k] ? ` ${counts[k]}` : ''}</button>`).join('')}
    </div>
    ${section('Overdue', g.overdue, today, { cls: 'card-warn' })}
    ${section('Today', g.today, today)}
    ${section('Coming up', g.upcoming, today)}
    ${section('Someday', g.someday, today)}
    ${openCount ? '' : '<section class="card"><p class="empty">Nothing open here. 🎉</p></section>'}
    ${section('Done in the last 7 days', g.done, today, { cls: 'done-section' })}
  `;

  onAction(root, {
    toggle: (el) => ctx.toggleTodo(el.dataset.id),
    filter(el) { filter = el.dataset.list; ctx.render(); },
    delete(el) {
      if (confirm('Delete this to-do?')) ctx.update((s) => { s.todos = s.todos.filter((t) => t.id !== el.dataset.id); }, 'Deleted');
    },
  });
  onForm(root, {
    'add-todo': (v, form) => ctx.addTodo(v, form),
    'edit-todo'(v, form) {
      ctx.update((s) => {
        const t = s.todos.find((x) => x.id === form.dataset.id);
        if (!t) return;
        Object.assign(t, { title: v.title.trim() || t.title, list: v.list, due: v.due || '', repeat: v.repeat || '', notes: (v.notes || '').trim() });
      }, 'Saved');
    },
  });
}
