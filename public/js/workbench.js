import { announce, api, capabilities, el, mount, selectWorkspace } from './app.js';
import { sourceBody } from './source-context.js';

const dialog = document.getElementById('use-this-dialog');
const root = document.getElementById('workbench-root');
const state = { source: null, selections: [], invoker: null, busy: null, error: null };

let loading;

function writeError(err) {
  return err.name === 'TimeoutError'
    ? 'No confirmation received. Check the destination before trying again.'
    : err.message;
}

const close = () => dialog.close();

async function save(destination, path, payload) {
  if (state.busy) return;
  state.busy = destination;
  state.error = null;
  render();
  try {
    const saved = await api(path, { method: 'POST', body: JSON.stringify(payload), signal: AbortSignal.timeout(30000) });
    state.busy = null;
    if (destination === 'brief') {
      if (!state.selections.some(item => item.id === saved.id)) state.selections.push(saved);
      render();
      root.querySelector('.workbench-actions button:last-child')?.focus();
      announce('Added to the AVP Brief queue.');
      return;
    }
    close();
    document.dispatchEvent(new CustomEvent(`edm:${destination}-created`, { detail: saved }));
  } catch (err) {
    state.busy = null;
    state.error = writeError(err);
    render();
  }
}

function handoff(destination) {
  const accepted = document.dispatchEvent(new CustomEvent(`edm:prefill-${destination}`, { detail: state.source, cancelable: true }));
  if (!accepted) {
    state.error = 'Finish the current campaign operation or close its settings before starting another campaign.';
    render();
    return;
  }
  selectWorkspace(destination === 'campaign' ? 'campaigns' : 'research');
  state.invoker = null;
  close();
  queueMicrotask(() => document.querySelector(
    destination === 'campaign' ? '[data-focus="campaign-purpose"]' : '[data-focus="research-question"]'
  )?.focus());
}

async function removeSelection(selection) {
  state.busy = `remove-${selection.id}`;
  render();
  try {
    await api(`/api/brief-selections/${selection.id}`, { method: 'DELETE', signal: AbortSignal.timeout(30000) });
    state.selections = state.selections.filter((item) => item.id !== selection.id);
    state.busy = null;
    state.error = null;
    render();
    announce('Removed from the AVP Brief queue.');
  } catch (err) {
    state.busy = null;
    state.error = writeError(err);
    render();
  }
}

function render() {
  if (!state.source) return;
  const source = state.source;
  const body = state.memo || sourceBody(source);
  const queued = state.selections.find(item => item.body === body && item.source_context.url === source.url);
  const disabled = state.busy ? '' : undefined;
  mount(
    root,
    el('div', { class: 'workbench-heading' },
      el('div', {},
        el('span', { class: 'eyebrow', text: 'Source workbench' }),
        el('h2', { id: 'use-this-title', text: 'Use this signal' })
      ),
      el('button', { class: 'btn-icon', text: '×', 'aria-label': 'Close Use This workbench',
        disabled: state.busy !== 'loading' && disabled, onclick: close })
    ),
    el('div', { class: 'workbench-source' },
      el('strong', { text: source.title || 'Untitled source' }),
      el('span', { class: 'meta', text: [source.publisher, source.lane, source.published_at].filter(Boolean).join(' · ') }),
      source.excerpt ? el('p', { text: source.excerpt }) : null,
      source.url ? el('a', { href: source.url, target: '_blank', rel: 'noopener noreferrer', text: 'Open source ↗' }) : null
    ),
    el('div', { class: 'workbench-actions' },
      !state.usedSlate && el('button', { class: 'btn btn-neon', disabled, text: 'Start campaign', onclick: () => handoff('campaign') }),
      capabilities.ai && !state.usedSlate && el('button', { class: 'btn', disabled, text: 'Ask research', onclick: () => handoff('research') }),
      el('button', {
        class: 'btn',
        disabled,
        text: state.busy === 'note' ? 'Saving…' : 'Save to notes',
        onclick: () => save('note', '/api/notes', { body, tags: [], source_context: source }),
      }),
      el('button', {
        class: 'btn',
        disabled,
        text: state.busy === 'task' ? 'Creating…' : 'Create task',
        onclick: () => save('task', '/api/tasks', {
          text: source.moment_date
            ? `Prepare ${source.title || 'enrollment moment'} for ${source.moment_date}`
            : `Review: ${source.title || source.excerpt}`,
          source_context: source,
        }),
      }),
      el('button', {
        class: 'btn',
        disabled,
        text: queued ? 'View AVP Brief →' : state.busy === 'brief' ? 'Adding…' : 'Add to AVP Brief',
        onclick: () => {
          if (!queued) return save('brief', '/api/brief-selections', { body, source_context: source });
          state.invoker = null;
          close();
          selectWorkspace('brief');
          document.getElementById('panel-brief').focus();
        },
      })
    ),
    state.error ? el('p', { class: 'error', role: 'alert', text: state.error }) : null,
    el('section', { class: 'brief-queue', 'aria-labelledby': 'brief-queue-title' },
      el('h3', { id: 'brief-queue-title', text: `AVP Brief queue · ${state.selections.length}` }),
      !state.selections.length ? el('p', { class: 'muted', text: state.busy === 'loading' ? 'Loading selections…' : 'Nothing queued yet.' }) : null,
      ...state.selections.map((selection) =>
        el('div', { class: 'brief-queue-row' },
          el('span', { text: selection.source_context.title || selection.body.slice(0, 80) }),
          el('button', {
            class: 'btn-icon',
            disabled: state.busy ? '' : undefined,
            text: '×',
            'aria-label': `Remove ${selection.source_context.title || 'selection'} from AVP Brief`,
            onclick: () => removeSelection(selection),
          })
        )
      )
    )
  );
}

export async function openWorkbench(source, invoker = document.activeElement, { memo = '', usedSlate = false } = {}) {
  if (state.busy) return;
  state.memo = memo;
  state.usedSlate = usedSlate;
  state.selections = [];
  state.source = source;
  state.invoker = invoker;
  state.error = null;
  state.busy = 'loading';
  const controller = new AbortController();
  loading = controller;
  render();
  if (!dialog.open) dialog.showModal();
  try {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]);
    const data = await api('/api/brief-selections', { signal });
    if (controller.signal.aborted) return;
    state.selections = data.selections;
  } catch (err) {
    if (controller.signal.aborted) return;
    state.error = `Could not load the AVP Brief queue: ${err.message}`;
  }
  loading = null;
  state.busy = null;
  render();
  if (!dialog.open) return;
  root.querySelector('.workbench-actions button')?.focus();
}

export function init() {
  dialog.addEventListener('cancel', event => { if (state.busy && !loading) event.preventDefault(); });
  dialog.setAttribute('aria-labelledby', 'use-this-title');
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    if (loading) {
      loading.abort();
      loading = null;
      state.busy = null;
    }
    state.invoker?.focus();
  });
}
