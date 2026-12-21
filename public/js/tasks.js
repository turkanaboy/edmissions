import { api, el, mount, notify, restoreFocus } from './app.js';

const root = document.getElementById('tasks-root');
let tasks = [];
let error = null;

let revision = 0;
let draft = '';
let adding = false;
async function load(focusKey) {
  const request = ++revision;
  try {
    const data = await api('/api/tasks');
    if (request !== revision) return;
    tasks = data.tasks;
    error = null;
  } catch (err) {
    if (request !== revision) return;
    error = `Could not load tasks: ${err.message}`;
  }
  render(focusKey);
}

async function add(text) {
  try {
    await api('/api/tasks', { method: 'POST', body: JSON.stringify({ text }) });
    if (draft.trim() === text) draft = '';
    await load('task-entry');
    return true;
  } catch (err) {
    error = `Could not add task: ${err.message}`;
    render('task-entry');
    return false;
  }
}

async function toggle(t) {
  try {
    await api(`/api/tasks/${t.id}`, { method: 'PUT', body: JSON.stringify({ done: !t.done }) });
    await load(`task-${t.id}`);
  } catch (err) {
    error = `Could not update task: ${err.message}`;
    render(`task-${t.id}`);
  }
}

async function remove(t) {
  const index = tasks.indexOf(t);
  const neighbor = tasks[index + 1] || tasks[index - 1];
  try {
    await api(`/api/tasks/${t.id}`, { method: 'DELETE' });
    await load(neighbor ? `task-${neighbor.id}` : 'task-entry');
  } catch (err) {
    error = `Could not delete task: ${err.message}`;
    render(`task-${t.id}`);
  }
}

function render(focusKey) {
  document.getElementById('task-count').textContent = `${tasks.filter(t => !t.done).length} open`;
  mount(
    root,
    el(
      'form',
      {
        class: 'row',
        onsubmit: async (e) => {
          e.preventDefault();
          const text = e.target.t.value.trim();
          if (adding) return;
          adding = true;
          try {
            if (text && await add(text)) e.target.t.value = '';
          } finally { adding = false; }
        },
      },
      el('input', { name: 't', value: draft, oninput: e => { draft = e.target.value; }, 'aria-label': 'New task', 'data-focus': 'task-entry', placeholder: 'add a task…' }),
      el('button', { class: 'btn', text: '+', 'aria-label': 'Add task' })
    ),
    error ? el('p', { class: 'error', role: 'alert', text: error }) : null,
    !tasks.length ? el('p', { class: 'muted', role: 'status', text: 'No tasks yet.' }) : null,
    ...tasks.map((t) =>
      el(
        'div',
        { class: 'list-item row' },
        el('label', { class: 'task-check' }, el('input', {
          type: 'checkbox',
          'aria-label': `Mark ${t.text} as ${t.done ? 'not done' : 'done'}`,
          'data-focus': `task-${t.id}`,
          ...(t.done ? { checked: '' } : {}),
          onchange: () => toggle(t),
        })),
        el('div', { class: 'task-body' },
          el('span', { text: t.text, style: t.done ? 'text-decoration:line-through; color:var(--dim)' : undefined }),
          t.source_context?.decision && el('details', {},
            el('summary', { text: 'Research decision' }),
            el('p', { text: t.source_context.decision }))
        ),
        t.source_context?.url ? el('a', { href: t.source_context.url, target: '_blank', rel: 'noopener noreferrer', text: 'Source ↗' }) : null,
        el('button', { class: 'btn-icon', text: '×', title: 'Delete', 'aria-label': `Delete ${t.text}`, onclick: () => remove(t) })
      )
    )
  );
  restoreFocus(root, focusKey, 'task-entry');
}

export function init() {
  document.addEventListener('edm:task-created', async ({ detail }) => {
    await load();
    root.querySelector(`[data-focus="task-${detail.id}"]`)?.closest('.list-item')?.classList.add('changed');
    notify('Task added', 'View tasks', () => {
      document.getElementById('panel-tasks').scrollIntoView({ block: 'center' });
      restoreFocus(root, `task-${detail.id}`, 'task-entry');
    });
  });
  load();
}
