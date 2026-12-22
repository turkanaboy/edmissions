import { announce, api, el, mount } from './app.js';

const root = document.getElementById('brief-root');
const state = { brief: null, loading: false, error: null, copied: false };

const sourceLink = (label, source) =>
  source?.url
    ? el('a', { href: source.url, target: '_blank', rel: 'noopener noreferrer', text: label })
    : el('span', { text: label });

let revision = 0;
let nextFocus = ''; // where focus goes when the control it was on is removed
async function build(announceResult = true) {
  const request = ++revision;
  state.loading = true;
  state.error = null;
  state.copied = false;
  render();
  try {
    const brief = await api('/api/brief');
    if (request !== revision) return;
    state.brief = brief;
    const count = document.getElementById('brief-count');
    const changed = Number(count.textContent) !== brief.selections.length;
    count.textContent = brief.selections.length;
    if (changed) {
      count.classList.add('changed');
      count.onanimationend = () => count.classList.remove('changed');
    }
    count.hidden = !brief.selections.length;
  } catch (err) {
    if (request !== revision) return;
    state.brief = null; // never leave an outdated brief to copy
    document.getElementById('brief-count').hidden = true;
    state.error = err.message;
  }
  state.loading = false;
  render();
  if (state.brief && announceResult) announce('AVP Brief assembled.');
}

async function removeSelection(selection) {
  const list = state.brief.selections;
  const index = list.indexOf(selection);
  const neighbor = list[index + 1] || list[index - 1];
  nextFocus = neighbor ? `remove-${neighbor.id}` : 'brief-refresh';
  try {
    await api(`/api/brief-selections/${selection.id}`, { method: 'DELETE' });
    announce('Selection removed from the AVP Brief.');
  } catch (err) {
    state.error = err.message;
    render();
  }
}

async function copy() {
  try {
    const current = state.brief;
    await navigator.clipboard.writeText(current.markdown);
    if (current !== state.brief) return;
    state.copied = true;
    render();
    announce('AVP Brief copied.');
  } catch {
    state.error = 'Clipboard blocked — select the preview text and copy manually.';
    render();
  }
}

function decisionCopy(text) {
  return el('p', { class: 'decision-copy' }, ...text.split(/(https?:\/\/[^\s]+)/i).map((part, index) =>
    index % 2 ? sourceLink(part, { url: part }) : part
  ));
}

const empty = (text) => el('p', { class: 'muted', text });

function preview() {
  const brief = state.brief;
  return el('article', { class: 'brief-preview' },
    el('header', {},
      el('h3', { text: 'AVP Enrollment Brief' }),
      el('p', { class: 'meta', text: `Assembled ${new Date(brief.assembled_at).toLocaleString()}` })
    ),
    el('section', {},
      el('h4', { text: 'Selected signals and research' }),
      !brief.selections.length ? empty('Use “Add to AVP Brief” on a research answer or choose “Use this” on a headline.') : null,
      ...brief.selections.map((selection) =>
        el('div', { class: 'brief-row' },
          el('div', {},
            sourceLink(selection.source_context.title || selection.body, selection.source_context),
            selection.summary ? decisionCopy(selection.summary) : null,
            selection.source_context.decision && selection.body ? el('details', { class: 'full-memo', 'data-open': `memo-${selection.id}` },
              el('summary', { text: 'Full research memo' }),
              el('p', { class: 'decision-copy', text: selection.body })
            ) : null
          ),
          el('button', {
            class: 'btn-icon brief-selection-remove',
            'data-focus': `remove-${selection.id}`,
            text: '×',
            'aria-label': `Remove ${selection.source_context.title || 'selection'} from brief`,
            onclick: () => removeSelection(selection),
          })
        )
      )
    ),
    el('section', {},
      el('h4', { text: 'Open tasks' }),
      !brief.tasks.length ? empty('No open tasks.') : null,
      ...brief.tasks.map((task) =>
        el('div', { class: 'brief-row' },
          el('div', {},
            el('span', { text: task.text }),
            task.source_context?.url
              ? el('p', {}, sourceLink('Source ↗', task.source_context))
              : null
          )
        )
      )
    ),
    el('section', {},
      el('h4', { text: 'Upcoming enrollment moments' }),
      !brief.moments.length ? empty('No moments in the next 90 days.') : null,
      ...brief.moments.map((moment) =>
        el('div', { class: 'brief-row' },
          el('div', {},
            sourceLink(`${moment.moment_date} · ${moment.name}`, { url: moment.source_url }),
            moment.audience ? el('p', { text: moment.audience }) : null
          )
        )
      )
    ),
    el('section', {},
      el('h4', { text: 'Recent campaign work' }),
      !brief.campaigns.length ? empty('No campaign work yet.') : null,
      ...brief.campaigns.map((campaign) =>
        el('div', { class: 'brief-row' },
          el('div', {},
            sourceLink(campaign.purpose, campaign.source_context),
            el('p', { text: `${campaign.kind === 'brief' ? 'Handoff brief' : campaign.format} · ${new Date(campaign.created_at + 'Z').toLocaleDateString()}` })
          )
        )
      )
    ),
    el('details', { class: 'brief-markdown', 'data-open': 'markdown' },
      el('summary', { text: 'Markdown copy' }),
      el('textarea', { rows: '14', readonly: '', text: brief.markdown })
    )
  );
}

function render() {
  // Rebuilds happen while she is reading, so keep open sections, focus and scroll where they were.
  const open = [...root.querySelectorAll('details[open]')].map(node => node.dataset.open);
  const focused = root.contains(document.activeElement) && document.activeElement.dataset.focus;
  mount(root,
    el('div', { class: 'row brief-controls' },
      el('button', {
        class: `btn${state.brief ? '' : ' btn-neon'}`,
        'data-focus': 'brief-refresh',
        text: state.loading ? 'Building…' : state.brief ? 'Refresh AVP Brief' : 'Build AVP Brief',
        onclick: () => build(),
      }),
      state.brief ? el('button', { class: 'btn btn-neon', 'data-focus': 'brief-copy', disabled: state.loading, text: state.copied ? 'Copied' : 'Copy brief', onclick: copy }) : null,
      state.brief ? el('button', { class: 'btn btn-ghost', disabled: state.loading, text: 'Print brief', onclick: () => window.print() }) : null
    ),
    state.error ? el('p', { class: 'error', role: 'alert', text: state.error }) : null,
    !state.brief && !state.loading ? el('p', { class: 'muted', text: 'Build a current brief when you need it. Nothing is scheduled or distributed.' }) : null,
    state.brief ? preview() : null
  );
  root.querySelectorAll('details').forEach(node => { node.open = open.includes(node.dataset.open); });
  if (focused) {
    const find = key => root.querySelector(`[data-focus="${key}"]`);
    (find(focused) || find(nextFocus))?.focus({ preventScroll: true });
  }
}

export function init() {
  document.addEventListener('edm:brief-changed', () => build(false));
  build(false);
}
