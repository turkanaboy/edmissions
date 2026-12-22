import { announce, api, el, mount, restoreFocus, capabilities, notify, selectWorkspace, stored } from './app.js';
import {
  addResponse,
  buildResearchHandoff,
  clearResponse,
  hasSlateData,
  markResponseSaved,
  recentResearchHistory,
} from './research-chat-state.js';
import { openWorkbench } from './workbench.js';
import { normalizeResearchSource, questionContext, researchMemo, decisionSections, researchWarnings } from './source-context.js';
import { currentSlateTable } from './data.js';

const root = document.getElementById('notes-root');
const library = el('section', { class: 'library' });
const thread = el('div', { class: 'thread' });
const questionBox = el('textarea', {
  rows: '2', 'aria-label': 'Research question', 'data-focus': 'research-question',
  placeholder: 'Ask about an audience, a campaign or a budget decision…',
  onkeydown: e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      askResearch();
    }
  },
});
const ask = el('button', { class: 'btn btn-neon', 'data-focus': 'research-ask', text: 'Ask', onclick: () => askResearch() });
const attachment = el('div');
const progress = el('div');
let pending = null; // the question in flight
let loadId = 0;
// The research route rejects longer questions, and "Use this" excerpts can be 4,000 characters.
const MAX_PREFILL_CONTEXT = 1200;
const state = { notes: [], filterTag: null, editing: null, busy: false, error: null, chat: [], failed: [], attachSlate: false };
// read at render time, not module-eval time — capabilities is filled during app init
const subjects = () => capabilities.subjects || [];

async function load(focusKey) {
  const request = ++loadId;
  const qs = state.filterTag ? `?tag=${encodeURIComponent(state.filterTag)}` : '';
  try {
    const data = await api('/api/notes' + qs);
    if (request !== loadId) return;
    state.notes = data.notes;
    state.error = null;
  } catch (err) {
    if (request !== loadId) return;
    state.error = `Could not load notes: ${err.message}`;
  }
  if (state.editing && !focusKey && library.lastElementChild) {
    library.lastElementChild.replaceWith(listView());
  } else render(focusKey);
}

async function saveEditing() {
  const n = state.editing;
  if (!n || !n.body.trim()) return;
  state.busy = true;
  render('note-save');
  try {
    const payload = { body: n.body, tags: n.tags, article_id: n.article_id || null, source_context: n.source_context || {} };
    const saved = n.id ? await api(`/api/notes/${n.id}`, { method: 'PUT', body: JSON.stringify(payload) }) : await api('/api/notes', { method: 'POST', body: JSON.stringify(payload) });
    if (state.editing === n) state.editing = null;
    state.busy = false;
    await load('new-note');
    announce('Note saved.');
    return saved;
  } catch (err) {
    state.busy = false;
    state.error = err.message;
    render('note-save');
  }
}

async function removeNote(id) {
  try {
    await api(`/api/notes/${id}`, { method: 'DELETE' });
    if (state.editing?.id === id) state.editing = null;
    await load('new-note');
    announce('Note deleted.');
  } catch (err) {
    state.error = `Could not delete note: ${err.message}`;
    render('note-save');
  }
}

async function summarize(note) {
  state.busy = true;
  state.error = null;
  render('note-summarize');
  try {
    const updated = await api(`/api/notes/${note.id}/summarize`, { method: 'POST' });
    if (state.editing === note) note.summary = updated.summary;
    state.busy = false;
    await load('note-summarize');
    announce('Summary ready.');
  } catch (err) {
    state.busy = false;
    state.error = `Summary failed: ${err.message}`;
    render('note-summarize');
  }
}

const attachableSlate = () => (capabilities.slateAi ? currentSlateTable() : null);

function responseProvenance(item) {
  return [
    item.evidence.length
      ? el('details', { class: 'research-sources', open: item.sourcesOpen,
          ontoggle: event => { if (event.target.isConnected) item.sourcesOpen = event.target.open; } },
          el('summary', { text: `Sources (${item.evidence.length})` }),
          el('ul', {}, ...item.evidence.map((source) => el('li', {},
            el('span', { text: `${source.label}: ${source.value}` }),
            el('span', { class: 'muted', text: ` ${[source.geography, source.period].filter(Boolean).join(', ')}. Retrieved ${String(source.retrieved_at).slice(0, 10)}. ` }),
            el('a', { href: source.url, target: '_blank', rel: 'noopener noreferrer', text: `${source.publisher} ↗` }),
            source.stale
              ? el('span', { class: 'research-stale', text: ' Stale: the latest refresh failed.' })
              : null
          )))
        )
      : null,
    researchWarnings(item) ? el('p', { class: 'research-unsourced', text: researchWarnings(item) }) : null,
  ];
}

function renderAttachment() {
  const table = attachableSlate();
  mount(attachment, table && el('label', { class: 'research-attach' },
    el('input', { type: 'checkbox', checked: state.attachSlate,
      onchange: e => { state.attachSlate = e.target.checked; } }),
    el('span', { text: `Attach Slate (${table.row_count} rows) to this question only. OpenAI receives the table with small counts hidden. Answers and saved notes can repeat figures.` })
  ));
}

// Slate-derived answers stay out of browser storage. Leaving warns about them instead.
function persist() {
  if (!capabilities.user) return;
  stored('sessionStorage', `edm-research:${capabilities.user}`, {
    draft: questionBox.value, pending, failed: state.failed, chat: state.chat.filter(item => !item.usedSlate),
  });
}

function restoreChat() {
  const saved = stored('sessionStorage', `edm-research:${capabilities.user}`);
  if (!saved) return;
  questionBox.value = saved.draft;
  state.failed = saved.failed;
  if (saved.pending) state.failed.push({ question: saved.pending, error: 'The page closed before this answer arrived.' });
  state.chat = saved.chat.map(item => ({ ...item, saving: false, creating: false, queuing: false }));
  renderProgress();
  renderThread();
}

const elapsed = el('span', { class: 'meta' });
function renderProgress() {
  mount(progress,
    pending && el('div', { class: 'pending' }, el('strong', { text: pending }), elapsed),
    ...state.failed.map(item => {
      const drop = () => { state.failed = state.failed.filter(other => other !== item); renderProgress(); };
      return el('div', { class: 'pending' },
        el('strong', { text: item.question }),
        el('p', { class: 'error', role: 'alert', text: item.error }),
        el('div', { class: 'row' },
          el('button', { class: 'btn', text: 'Retry', disabled: Boolean(pending), onclick: () => { drop(); askResearch(item.question); } }),
          el('button', { class: 'btn btn-ghost', text: 'Edit question', onclick: () => {
            questionBox.value = [item.question, questionBox.value].filter(Boolean).join('\n\n');
            drop();
            questionBox.focus();
          } }),
          el('button', { class: 'btn btn-ghost', text: 'Dismiss', onclick: () => { drop(); questionBox.focus(); } })));
    }));
}

async function askResearch(retry) {
  const question = retry || questionBox.value.trim();
  if (!question || pending) return;
  if (question.length > 2000) return notify('Shorten the question to 2,000 characters.');
  const history = state.chat.slice();
  const slate = state.attachSlate ? attachableSlate() : null;
  pending = question;
  ask.disabled = true;
  if (!retry) questionBox.value = '';
  state.attachSlate = false;
  renderAttachment();
  questionBox.focus();
  const start = Date.now();
  elapsed.textContent = 'Researching…';
  renderProgress();
  const timer = setInterval(() => {
    elapsed.textContent = `Researching · ${Math.floor((Date.now() - start) / 1000)}s · Data requests can take a couple of minutes.`;
  }, 1000);
  try {
    const { answer, ...provenance } = await api('/api/research/chat', {
      method: 'POST',
      body: JSON.stringify({ question, history: recentResearchHistory(history),
        ...(slate ? { slate: { columns: slate.columns, rows: slate.rows } } : {}) }),
    });
    const item = addResponse(history, question, answer, { ...provenance, usedSlate: Boolean(slate) }).at(-1);
    state.chat.push(item);
    renderThread(item);
    if (root.closest('[hidden]')) notify('Research ready', 'View answer', () => selectWorkspace('research'));
    else announce('Research response ready.');
  } catch (err) {
    state.failed.unshift({ question, error: `${err.message}${slate ? ' Select Slate again to include it on retry.' : ''}` });
  } finally {
    clearInterval(timer);
    pending = null;
    ask.disabled = false;
    renderProgress();
    persist();
  }
}

async function saveAnswer(item) {
  if (item.saved || item.saving) return;
  item.saving = true;
  state.error = null;
  renderThread();
  try {
    const saved = await api('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ body: `${item.question}\n\n${researchMemo(item)}`, tags: ['admissions'] }),
    });
    state.chat = markResponseSaved(state.chat, item);
    noteCreated(saved);
  } catch (error) {
    item.saving = false;
    notify(`Could not save response. ${error.message}`);
  }
  renderThread();
}

async function continueInChatGpt() {
  if (hasSlateData(state.chat)) return;
  window.open('https://chatgpt.com/', '_blank', 'noopener,noreferrer');
  try {
    await navigator.clipboard.writeText(buildResearchHandoff(state.chat, questionBox.value));
    announce('Conversation copied. Paste it into the new ChatGPT chat.');
  } catch {
    state.error = 'ChatGPT opened, but the conversation could not be copied. Check clipboard permission and try again.';
    notify(state.error);
  }
}

// Feed panel dispatches this when the user hits "+" on an article
document.addEventListener('edm:add-to-note', async (e) => {
  const a = e.detail;
  const prefill = `${a.title}\n${a.link}\n\n> ${a.excerpt || '(no excerpt)'}\n\nMy notes:\n`;
  try {
    const saved = await api('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ body: prefill, tags: [], article_id: a.id }),
    });
    // don't stomp an open unsaved draft — the note is saved regardless; only
    // steal the editor when it's free
    if (!state.editing) state.editing = { ...saved };
    if (state.editing?.id === saved.id) {
      selectWorkspace('research');
      render('note-body');
    }
    noteCreated(saved);
  } catch (err) {
    state.error = `Could not add article to notes: ${err.message}`;
    render('new-note');
    announce(state.error);
  }
});

document.addEventListener('edm:prefill-research', (event) => {
  const source = event.detail;
  const prompt = [
    `What are the enrollment implications of "${source.title || 'this source'}"?`,
    source.publisher ? `Publisher: ${source.publisher}` : '',
    source.published_at ? `Published: ${source.published_at}` : '',
    source.lane ? `Source lane: ${source.lane}` : '',
    source.excerpt ? `Context: ${questionContext(source.excerpt, MAX_PREFILL_CONTEXT)}` : '',
    source.url ? `Source: ${source.url}` : '',
  ].filter(Boolean).join('\n');
  questionBox.value = [questionBox.value, prompt].filter(Boolean).join('\n\n');
});

document.addEventListener('edm:slate-updated', () => {
  state.attachSlate = false;
  renderAttachment();
});

function editorView() {
  const n = state.editing;
  return el(
    'div',
    { class: 'stack' },
    n.article_title
      ? el('a', { class: 'meta', href: n.article_link, target: '_blank', rel: 'noopener noreferrer', text: `↗ ${n.article_title}` })
      : null,
    n.summary
      ? el(
          'div',
          { class: 'list-item', style: 'border:1px solid var(--line); border-radius:8px; padding:.5rem .6rem' },
          el('div', { class: 'meta', text: 'AI summary' }),
          el('div', { text: n.summary })
        )
      : null,
    el('textarea', {
      rows: '9',
      'aria-label': 'Note body', 'data-focus': 'note-body', disabled: state.busy,
      text: n.body,
      oninput: (e) => {
        n.body = e.target.value;
      },
    }),
    el(
      'div',
      { class: 'row', style: 'flex-wrap:wrap' },
      ...subjects().map((s) =>
        el('button', {
          type: 'button',
          class: `pill${n.tags.includes(s) ? ' active' : ''}`,
          'aria-pressed': String(n.tags.includes(s)),
          'data-focus': `tag-${s}`, disabled: state.busy,
          text: s,
          onclick: () => {
            n.tags = n.tags.includes(s) ? n.tags.filter((t) => t !== s) : [...n.tags, s];
            render(`tag-${s}`);
          },
        })
      )
    ),
    state.error ? el('p', { class: 'error', role: 'alert', text: state.error }) : null,
    el(
      'div',
      { class: 'row' },
      el('button', { class: 'btn btn-neon', 'data-focus': 'note-save', text: state.busy ? 'Saving…' : 'Save', disabled: state.busy ? '' : undefined, onclick: saveEditing }),
      capabilities.ai && n.id
        ? el('button', {
            class: 'btn',
            'data-focus': 'note-summarize',
            text: state.busy ? 'Summarizing…' : 'Summarize',
            disabled: state.busy ? '' : undefined,
            onclick: () => summarize(n),
          })
        : null,
      n.id ? el('button', { class: 'btn btn-ghost', text: 'Delete', disabled: state.busy, onclick: () => removeNote(n.id) }) : null,
      el('button', {
        class: 'btn btn-ghost',
        style: 'margin-left:auto',
        text: 'Close', disabled: state.busy,
        onclick: () => {
          state.editing = null;
          state.error = null;
          render();
        },
      })
    )
  );
}

function useAnswer(item, button) {
  try {
    openWorkbench(normalizeResearchSource(item), button, {
      memo: `${item.question}\n\n${researchMemo(item)}`, usedSlate: item.usedSlate,
    });
  } catch (error) { notify(error.message); }
}

async function addDecision(item) {
  if (item.queuing) return;
  item.queuing = true;
  renderThread();
  try {
    const saved = await api('/api/brief-selections', {
      method: 'POST',
      body: JSON.stringify({ body: `${item.question}\n\n${researchMemo(item)}`, source_context: normalizeResearchSource(item) }),
    });
    item.selectionId = saved.id;
    notify('Added to AVP Brief', 'View brief', () => selectWorkspace('brief'));
  } catch (error) { notify(error.message); }
  finally { item.queuing = false; renderThread(); }
}

async function createFollowUp(item) {
  if (item.creating || item.taskId) return;
  item.creating = true;
  renderThread();
  try {
    const source = normalizeResearchSource(item);
    const needed = decisionSections(item.answer).find(s => /^Unknowns and inputs needed$/i.test(s.title));
    const text = needed && needed.text.length <= 180 ? needed.text : `Follow up on ${source.title}`;
    const task = await api('/api/tasks', { method: 'POST', body: JSON.stringify({ text, source_context: source }) });
    item.taskId = task.id;
    document.dispatchEvent(new CustomEvent('edm:task-created', { detail: task }));
  } catch (error) { notify(error.message); }
  finally { item.creating = false; renderThread(); }
}

function answerView(item, fresh) {
  const sections = decisionSections(item.answer);
  const lead = sections[0];
  const standard = lead.title.toLowerCase() === 'verdict';
  const queued = Boolean(item.selectionId);
  const busy = item.creating || item.saving || item.queuing;
  return el('article', { class: `chat-response${fresh ? ' arrive' : ''}` },
    el('strong', { class: 'asked', text: item.question }),
    el(standard ? 'h3' : 'p', { class: standard ? 'verdict' : '', text: lead.text }),
    ...responseProvenance(item),
    el('div', { class: 'answer-actions row' },
      el('button', { class: 'btn btn-neon', text: queued ? 'View AVP Brief →' : item.queuing ? 'Adding…' : 'Add to AVP Brief',
        disabled: busy, onclick: () => queued ? selectWorkspace('brief') : addDecision(item) }),
      el('button', { class: 'btn', text: item.taskId ? 'Follow-up created' : item.creating ? 'Creating…' : 'Create follow-up',
        disabled: Boolean(item.taskId || busy), onclick: () => createFollowUp(item) }),
      el('button', { class: 'btn', text: item.saving ? 'Saving…' : item.saved ? 'Saved to notes' : 'Save to notes',
        disabled: item.saved || busy, onclick: () => saveAnswer(item) }),
      el('button', { class: 'btn', text: 'Use this', disabled: busy, onclick: event => useAnswer(item, event.currentTarget) }),
      el('button', { class: 'btn btn-ghost', text: 'Clear response', disabled: busy,
        title: item.saved ? 'Remove from chat and keep the saved note' : 'Remove from chat',
        onclick: () => { state.chat = clearResponse(state.chat, item); renderThread(); questionBox.focus(); } })
    ),
    ...sections.slice(1).map(section => el('section', { class: 'decision-section' },
      el('h4', { text: section.title }), el('p', { text: section.text })))
  );
}

function renderThread(fresh) {
  const restricted = hasSlateData(state.chat);
  mount(thread, ...state.chat.map(item => answerView(item, item === fresh)).reverse(),
    state.chat.length && el('div', { class: 'handoff row' },
      el('button', { class: 'btn', text: 'Copy chat with sources', disabled: restricted, onclick: async () => {
        if (hasSlateData(state.chat)) return;
        try {
          await navigator.clipboard.writeText(buildResearchHandoff(state.chat));
          notify('Conversation and sources copied.');
        } catch { notify('Clipboard unavailable. Select the response to copy it.'); }
      } }),
      el('button', { class: 'text-button', text: 'Continue in ChatGPT ↗', disabled: restricted, onclick: continueInChatGpt }),
      el('span', { class: 'muted', text: restricted
        ? 'External handoff is unavailable while this chat includes Slate-derived responses.'
        : 'Review before pasting into Copilot or Word.' })
    )
  );
}

function researchView() {
  return el('section', { class: 'research-chat', 'aria-label': 'Research assistant' },
    el('div', { class: 'desk-caption', text: 'SUNY Delhi  /  Research desk' }),
    el('h2', { text: 'What decision are you weighing?' }),
    el('div', { class: 'chat-composer' }, questionBox, ask),
    el('div', { class: 'example-line' },
      el('button', { class: 'text-button', text: 'Try the NYC nursing ad example ↗', onclick: () => {
        const example = 'Should we buy NYC subway ads for nursing at SUNY Delhi? Compare campus and online audiences and suggest a cheaper test.';
        if (!questionBox.value.includes(example)) questionBox.value = [questionBox.value, example].filter(Boolean).join('\n\n');
        questionBox.focus();
      } }),
      el('span', { class: 'meta', text: 'Market data available for nursing' })
    ), attachment, progress, thread);
}

function listView() {
  return el('div', {},
    el('div', { class: 'row library-title' },
      el('h3', { text: state.filterTag ? `Notes · ${state.filterTag}` : 'Saved notes' }),
      el('button', { class: 'text-button', 'aria-expanded': String(Boolean(state.showTags)), text: state.showTags ? 'Hide tags' : 'Filter by tag',
        'data-focus': 'tags', onclick: () => { state.showTags = !state.showTags; render('tags'); } }),
      el('button', {
        class: 'btn', 'data-focus': 'new-note', text: '+ note', disabled: Boolean(state.editing),
        onclick: () => {
          state.editing = { body: '', tags: state.filterTag ? [state.filterTag] : [], article_id: null };
          render('note-body');
        },
      })
    ),
    state.error && !state.editing ? el('p', { class: 'error', role: 'alert', text: state.error }) : null,
    el(
      'div',
      { class: 'row', hidden: !state.showTags, style: 'flex-wrap:wrap; margin-bottom:.45rem' },
      el('button', {
        type: 'button',
        class: `pill${state.filterTag ? '' : ' active'}`,
        'aria-pressed': String(!state.filterTag),
        'data-focus': 'filter-all',
        text: 'all',
        onclick: () => { state.filterTag = null; load('filter-all'); },
      }),
      ...subjects().map((s) =>
        el('button', {
          type: 'button',
          class: `pill${state.filterTag === s ? ' active' : ''}`,
          'aria-pressed': String(state.filterTag === s),
          'data-focus': `filter-${s}`,
          text: s,
          onclick: () => { state.filterTag = s; load(`filter-${s}`); },
        })
      ),
    ),
    !state.notes.length ? el('p', { class: 'muted', role: 'status', text: 'Nothing captured yet — paste research or add an article from the feed.' }) : null,
    ...state.notes.map((n) =>
      el(
        'div',
        { class: 'list-item', 'data-note': String(n.id) },
        el('a', {
          href: '#',
          text: n.body.split('\n')[0].slice(0, 80) || '(empty note)',
          onclick: (e) => {
            e.preventDefault();
            if (state.editing) {
              notify('Save or close the open note first.');
              return;
            }
            state.editing = { ...n };
            render('note-body');
          },
        }),
        el(
          'div',
          { class: 'meta' },
          el('span', { text: new Date(n.updated_at + 'Z').toLocaleDateString() }),
          n.summary ? el('span', { class: 'pill badge', style: 'margin-left:.4rem', text: 'summarized' }) : null,
          ...n.tags.map((t) => el('span', { class: 'pill', style: 'margin-left:.4rem', text: t }))
        )
      )
    )
  );
}

function render(focusKey) {
  mount(library, state.editing && editorView(), listView());
  restoreFocus(library, focusKey, 'new-note');
}

async function noteCreated(saved) {
  const reveal = async () => {
    selectWorkspace('research');
    state.filterTag = null;
    await load();
    const row = library.querySelector(`[data-note="${saved.id}"]`);
    (row || library).scrollIntoView({ block: 'center' });
    row?.querySelector('a')?.focus({ preventScroll: true });
  };
  await load();
  library.querySelector(`[data-note="${saved.id}"]`)?.classList.add('changed');
  notify('Saved to notes', 'View all', reveal);
}

export function init() {
  document.addEventListener('edm:note-created', event => noteCreated(event.detail));
  document.addEventListener('edm:brief-changed', ({ detail }) => {
    if (detail.method === 'DELETE' && detail.path.startsWith('/api/tasks/')) {
      for (const item of state.chat) if (detail.path === `/api/tasks/${item.taskId}`) item.taskId = null;
      renderThread();
      return;
    }
    if (!detail.path.startsWith('/api/brief-selections/')) return;
    for (const item of state.chat) {
      if (detail.path === `/api/brief-selections/${item.selectionId}`) item.selectionId = null;
    }
    renderThread();
  });
  mount(root, capabilities.ai && researchView(), library);
  restoreChat();
  addEventListener('pagehide', persist);
  addEventListener('beforeunload', event => {
    const unsaved = pending || state.chat.some(item => item.usedSlate && !item.saved);
    if (unsaved && capabilities.user && !capabilities.expired) event.preventDefault();
  });
  renderAttachment();
  load();
}
