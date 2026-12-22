import { announce, api, el, mount, capabilities, selectWorkspace } from './app.js';

const root = document.getElementById('campaigns-root');
const state = {
  templates: [],
  campaigns: [],
  campus: null,
  viewing: null,
  preflight: null,
  preflightError: null,
  settings: null,
  busy: false,
  error: null,
  copied: false,
  form: {
    purpose: '',
    cta: '',
    cta_link: '',
    message_count: 3,
    template_id: null,
    audience: '',
    audience_lane: '',
    audience_notes: '',
    sender: '',
    channel: '',
    deadline: '',
    source_context: {},
  },
};

const field = (label, control, hint) =>
  el('label', { class: 'field' }, el('span', { text: label }), control, hint ? el('small', { text: hint }) : null);

async function load() {
  try {
    const [templates, campaigns, campus] = await Promise.all([
      api('/api/campaigns/templates'),
      api('/api/campaigns'),
      api('/api/campaigns/campus'),
    ]);
    state.templates = templates.templates;
    state.campaigns = campaigns.campaigns;
    const recent = state.campaigns[0];
    const resume = document.getElementById('resume-campaign');
    resume.hidden = !recent;
    if (recent) {
      mount(resume, el('span', { text: `Recent campaign · ${recent.purpose}` }), el('small', { text: 'Open →' }));
      resume.onclick = () => {
        selectWorkspace('campaigns');
        if (!state.settings && !state.busy) openCampaign(recent);
      };
    }
    state.campus = campus.campus;
    state.error = null;
    if (!state.form.template_id && state.templates[0]) state.form.template_id = state.templates[0].id;
  } catch (err) {
    state.error = `Could not load Campaign Studio: ${err.message}`;
  }
  render();
}

async function submit(kind) {
  if (state.busy) return;
  state.busy = kind;
  state.error = null;
  render();
  try {
    const body = { ...state.form, output_format: kind === 'html' ? 'html' : 'text' };
    const path = kind === 'brief' ? '/api/campaigns/brief' : '/api/campaigns/generate';
    const created = await api(path, { method: 'POST', body: JSON.stringify(body) });
    state.busy = false;
    if (!root.closest('[hidden]')) window.scrollTo(0, 0);
    state.viewing = created;
    state.draftId = created.id;
    state.preflight = null;
    state.preflightError = null;
    state.copied = false;
    await load();
    await loadPreflight(created.id);
    announce(kind === 'brief' ? 'Handoff brief ready.' : kind === 'html' ? 'HTML campaign ready.' : 'Text campaign ready.');
  } catch (err) {
    state.busy = false;
    state.error = err.message;
    render();
  }
}

let copyTimer = null;
async function copyOutput() {
  try {
    await navigator.clipboard.writeText(state.viewing.output);
    state.copied = true;
    render();
    announce('Campaign output copied.');
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      state.copied = false;
      render();
    }, 1800);
  } catch {
    state.error = 'Clipboard blocked — select and copy manually.';
    render();
  }
}

const currentTemplate = () => state.templates.find((t) => t.id === Number(state.form.template_id));
const audienceLanes = () => capabilities.audienceLanes || [];
const audienceLane = (id) => audienceLanes().find((lane) => lane.id === id);

document.addEventListener('edm:prefill-campaign', (event) => {
  if (state.busy || state.settings) {
    event.preventDefault();
    return;
  }
  const source = event.detail;
  const old = state.form.source_context;
  if (state.draftId) {
    // This form was already saved as a campaign. Start clean and keep it restorable.
    state.previous = { form: state.form, id: state.draftId };
    state.form = {
      ...state.form, purpose: '', cta: '', cta_link: '', deadline: '',
      audience: '', audience_lane: '', audience_notes: '',
    };
  } else {
    // Text the last source filled in goes with it. Text she typed stays.
    if (state.form.purpose === (old.title || old.excerpt)) state.form.purpose = '';
    if (state.form.audience === old.audience) state.form.audience = '';
    if (state.form.deadline === old.moment_date) state.form.deadline = '';
  }
  state.form.source_context = { ...source };
  state.draftId = null;
  if (!state.form.purpose) state.form.purpose = source.title || source.excerpt || '';
  if (!state.form.audience && source.audience) state.form.audience = source.audience;
  if (!state.form.deadline && source.moment_date) state.form.deadline = source.moment_date;
  state.viewing = null;
  state.settings = null;
  render();
});

async function loadPreflight(id) {
  try {
    const preflight = await api(`/api/campaigns/${id}/preflight`);
    if (state.viewing?.id !== id) return;
    state.preflight = preflight;
    state.preflightError = null;
  } catch (err) {
    if (state.viewing?.id !== id) return;
    state.preflightError = err.message;
  }
  render();
}

function openCampaign(campaign) {
  state.viewing = campaign;
  state.preflight = null;
  state.preflightError = null;
  state.copied = false;
  state.error = null;
  render();
  window.scrollTo(0, 0);
  loadPreflight(campaign.id);
}

const findingFields = {
  missing_audience: 'Audience', missing_sender: 'Sender', missing_channel: 'Channel',
  claim_source_review: 'Source URL', missing_deadline: 'Deadline', deadline_mismatch: 'Deadline', missing_source: 'Source URL',
  cta_missing: 'Call to action', cta_link_missing: 'CTA link', channel_length: 'Channel',
};

function revise(label) {
  const campaign = state.viewing;
  if (campaign.id !== state.draftId) {
    state.previous = { form: state.form, id: state.draftId };
    state.form = Object.fromEntries(Object.keys(state.form).map(key => [key, campaign[key] ?? state.form[key]]));
    state.form.source_context = { ...campaign.source_context };
    state.draftId = campaign.id;
  }
  state.viewing = null;
  state.preflight = null;
  render();
  const field = [...root.querySelectorAll('.field')].find(node => node.firstChild.textContent === label);
  const group = field?.closest('details');
  if (group) group.open = true;
  field?.querySelector('input,select,textarea')?.focus();
}

function preflightView() {
  const check = state.preflight;
  return el(
    'section',
    { class: 'preflight', role: 'region', 'aria-labelledby': 'preflight-heading' },
    el(
      'div',
      { class: 'preflight-title' },
      el('div', {}, el('h3', { id: 'preflight-heading', text: 'Campaign preflight' }), el('span', { text: 'Review before release' })),
      el('span', { class: 'pill preflight-badge', text: 'Advisory' })
    ),
    state.preflightError ? el('p', { class: 'error', role: 'alert', text: state.preflightError }) : null,
    !check && !state.preflightError ? el('p', { class: 'muted', role: 'status', text: 'Checking campaign context…' }) : null,
    check && !check.findings.length
      ? el('p', { class: 'preflight-clear', text: 'No deterministic warnings found. Give the final copy a human read.' })
      : null,
    check?.findings.length
      ? el(
          'ul',
          { class: 'preflight-list' },
          ...check.findings.map((finding) =>
            el(
              'li',
              { class: `preflight-item preflight-${finding.severity}` },
              el('strong', { text: finding.title }),
              el('p', { text: finding.detail }),
              findingFields[finding.code] && el('button', { class: 'text-button',
                text: `Edit ${findingFields[finding.code]}`, onclick: () => revise(findingFields[finding.code]) })
            )
          )
        )
      : null
  );
}

function viewingView() {
  const c = state.viewing;
  const format = c.kind === 'brief' ? 'handoff brief' : c.format === 'html' ? 'HTML campaign' : 'text campaign';
  return el(
    'div',
    { class: 'stack' },
    el(
      'div',
      { class: 'row' },
      el('span', { class: 'pill badge', text: format }),
      el('span', { class: 'meta muted', text: c.purpose.slice(0, 60) }),
      el('button', {
        class: 'btn btn-ghost push-right',
        text: '← Back',
        onclick: () => {
          state.viewing = null;
          state.preflight = null;
          render();
        },
      })
    ),
    el(
      'div',
      { class: 'campaign-context-summary' },
      ...[
        c.audience,
        audienceLane(c.audience_lane)?.label,
        c.sender,
        c.channel ? c.channel.toUpperCase() : '',
        c.deadline,
        c.source_context?.publisher || c.source_context?.title,
      ]
        .filter(Boolean)
        .map((text) => el('span', { class: 'pill', text }))
    ),
    c.audience_notes ? el('p', { class: 'muted audience-notes', text: c.audience_notes }) : null,
    el('button', { class: 'text-button', text: 'Revise campaign', onclick: () => revise('Campaign purpose') }),
    el('textarea', { class: 'output-area', 'aria-label': 'Campaign output', rows: '14', readonly: '', text: c.output }),
    preflightView(),
    state.error ? el('p', { class: 'error', role: 'alert', text: state.error }) : null,
    el(
      'div',
      { class: 'row' },
      el('button', { class: 'btn btn-neon', text: state.copied ? 'Copied' : 'Copy output', onclick: copyOutput }),
      el('button', {
        class: 'btn btn-ghost',
        text: 'Delete',
        onclick: async () => {
          try {
            await api(`/api/campaigns/${c.id}`, { method: 'DELETE' });
            state.viewing = null;
            state.preflight = null;
            await load();
            announce('Campaign deleted.');
          } catch (err) {
            state.error = `Could not delete campaign: ${err.message}`;
            render();
          }
        },
      })
    )
  );
}

async function saveCampus(campus) {
  state.busy = 'campus';
  state.error = null;
  render();
  try {
    state.campus = await api('/api/campaigns/campus', { method: 'PUT', body: JSON.stringify(campus) });
    state.settings = null;
    state.busy = false;
    render();
    announce('Campus memory saved.');
  } catch (err) {
    state.busy = false;
    state.error = err.message;
    render();
  }
}

function campusView() {
  const campus = { ...state.campus };
  const input = (key, label, options = {}) => field(
    label,
    options.area
      ? el('textarea', { rows: options.rows || '3', text: campus[key], oninput: (e) => (campus[key] = e.target.value) })
      : el('input', { value: campus[key], oninput: (e) => (campus[key] = e.target.value) }),
    options.hint
  );
  return el(
    'div',
    { class: 'stack settings-pane' },
    el('p', { class: 'muted settings-intro', text: 'Saved once and reused in every campaign. Replace the seed with approved campus information.' }),
    input('name', 'Campus name'),
    el('div', { class: 'form-grid' }, input('type', 'Institution type'), input('location', 'Location')),
    input('audience', 'Priority audiences', { area: true }),
    input('voice', 'Brand voice', { area: true }),
    input('facts', 'Approved facts and proof points', { area: true, rows: '12', hint: 'Programs, costs, outcomes, deadlines, support services, source links, and other facts the writer may safely use.' }),
    state.error ? el('p', { class: 'error', role: 'alert', text: state.error }) : null,
    el('div', { class: 'row' },
      el('button', { class: 'btn btn-neon', text: state.busy === 'campus' ? 'Saving…' : 'Save campus memory', disabled: state.busy ? '' : undefined, onclick: () => saveCampus(campus) }),
      el('button', { class: 'btn btn-ghost', text: 'Cancel', onclick: () => { state.settings = null; state.error = null; render(); } })
    )
  );
}

function templateView() {
  const template = currentTemplate();
  if (!template) return el('p', { class: 'muted', text: 'No campaign template is available.' });
  const draft = { ...template };
  return el(
    'div',
    { class: 'stack settings-pane' },
    field('Writing instructions', el('textarea', { rows: '9', text: draft.body, oninput: (e) => (draft.body = e.target.value) }), 'Available: {{campus}}, {{purpose}}, {{cta}}, {{cta_link}}, {{message_count}}, {{audience}}, {{audience_lane}}, {{audience_notes}}, {{sender}}, {{channel}}, {{deadline}}, {{source}}'),
    field('Optional HTML message template', el('textarea', {
      class: 'code-input',
      rows: '9',
      placeholder: '<html><body><h1>{{subject}}</h1><p>{{body}}</p><a href="{{cta_link}}">{{cta}}</a></body></html>',
      text: draft.html_body,
      oninput: (e) => (draft.html_body = e.target.value),
    }), 'Use {{subject}}, {{preview}}, and {{body}} for generated content. Campaign and campus placeholders also work.'),
    state.error ? el('p', { class: 'error', role: 'alert', text: state.error }) : null,
    el('div', { class: 'row' },
      el('button', {
        class: 'btn btn-neon',
        text: state.busy === 'template' ? 'Saving…' : 'Save templates',
        disabled: state.busy ? '' : undefined,
        onclick: async () => {
          state.busy = 'template';
          render();
          try {
            await api(`/api/campaigns/templates/${draft.id}`, { method: 'PUT', body: JSON.stringify({ body: draft.body, html_body: draft.html_body }) });
            state.settings = null;
            state.busy = false;
            await load();
            announce('Campaign templates saved.');
          } catch (err) {
            state.busy = false;
            state.error = err.message;
            render();
          }
        },
      }),
      el('button', { class: 'btn btn-ghost', text: 'Cancel', onclick: () => { state.settings = null; state.error = null; render(); } })
    )
  );
}

const expanded = new Set();
function group(key, title, ...controls) {
  return el('details', { class: 'campaign-group', open: expanded.has(key),
    ontoggle: e => {
      if (!e.target.isConnected) return;
      if (e.target.open) expanded.add(key);
      else expanded.delete(key);
    },
  }, el('summary', { text: title }), el('div', { class: 'stack' }, ...controls));
}

function formView() {
  if (state.settings === 'campus') return campusView();
  if (state.settings === 'template') return templateView();
  const f = state.form;
  const template = currentTemplate();
  const selectedLane = audienceLane(f.audience_lane);
  const source = f.source_context || (f.source_context = {});
  const laneSelect = el(
    'select',
    {
      onchange: (e) => {
        f.audience_lane = e.target.value;
        render();
      },
    },
    ...[['', 'No lane selected'], ...audienceLanes().map((lane) => [lane.id, lane.label])]
      .map(([value, label]) => {
        const option = el('option', { value, text: label });
        if (value === f.audience_lane) option.selected = true;
        return option;
      })
  );
  const channel = el(
    'select',
    { onchange: (e) => (f.channel = e.target.value) },
    ...[
      ['', 'Select channel'],
      ['email', 'Email'],
      ['sms', 'SMS / text'],
      ['social', 'Social'],
      ['web', 'Web'],
      ['other', 'Other'],
    ].map(([value, label]) => {
      const option = el('option', { value, text: label });
      if (value === f.channel) option.selected = true;
      return option;
    })
  );
  return el(
    'div',
    { class: 'stack' },
    el('h2', { text: 'Campaign Studio' }),
    state.previous && el('button', { class: 'text-button', text: 'Restore previous draft', onclick: () => {
      state.form = state.previous.form;
      state.draftId = state.previous.id;
      state.previous = null;
      render();
    } }),
    el('div', { class: 'campaign-memory' },
      el('div', {}, el('strong', { text: state.campus?.name || 'Campus memory' }), el('span', { text: state.campus?.location || 'Add campus context' })),
      el('button', { class: 'btn btn-ghost', text: 'Edit campus', onclick: () => { state.settings = 'campus'; render(); } })
    ),
    el('p', { class: 'muted', text: 'Start with these three required fields. Add audience and source details below for a more specific draft.' }),
    field('Campaign purpose', el('input', { 'data-focus': 'campaign-purpose', placeholder: 'FAFSA completion push for admitted students', value: f.purpose, oninput: (e) => (f.purpose = e.target.value) })),
    el('div', { class: 'form-grid' },
      field('Call to action', el('input', { placeholder: 'Complete your FAFSA', value: f.cta, oninput: (e) => (f.cta = e.target.value) })),
      field('CTA link', el('input', { type: 'url', placeholder: 'https://…', value: f.cta_link, oninput: (e) => (f.cta_link = e.target.value) }))
    ),
    state.error ? el('p', { class: 'error', role: 'alert', text: state.error }) : null,
    el('div', { class: 'campaign-actions' },
      el('button', { class: 'btn', text: state.busy === 'brief' ? 'Building…' : 'Create handoff brief', disabled: state.busy ? '' : undefined, onclick: () => submit('brief') }),
      capabilities.ai ? el('button', { class: 'btn btn-neon', text: state.busy === 'text' ? 'Writing…' : 'Write text campaign', disabled: state.busy ? '' : undefined, onclick: () => submit('text') }) : null,
      capabilities.ai ? el('button', { class: 'btn', text: state.busy === 'html' ? 'Writing HTML…' : 'Write HTML campaign', disabled: state.busy || !template?.html_body?.trim() ? '' : undefined, title: template?.html_body?.trim() ? '' : 'Add an HTML template first', onclick: () => submit('html') }) : null
    ),
    group('audience', 'Audience, sender & timing',
      field('Audience Lane', laneSelect, 'Adds reusable guidance without changing your campaign fields.'),
      selectedLane ? el('section', { class: 'audience-lane-preview', 'aria-label': `${selectedLane.label} guidance` },
        el('strong', { text: selectedLane.label }),
        el('p', { text: selectedLane.priorities }),
        el('dl', {},
          el('div', {}, el('dt', { text: 'Tone' }), el('dd', { text: selectedLane.tone })),
          el('div', {}, el('dt', { text: 'Proof' }), el('dd', { text: selectedLane.proof })),
          el('div', {}, el('dt', { text: 'CTA' }), el('dd', { text: selectedLane.cta }))
        )
      ) : null,
      field('Audience notes', el('textarea', {
        rows: '3',
        placeholder: 'Optional context specific to this campaign',
        text: f.audience_notes,
        oninput: (e) => (f.audience_notes = e.target.value),
      })),
      el('div', { class: 'form-grid' },
        field('Audience', el('input', { placeholder: 'Admitted students and families', value: f.audience, oninput: (e) => (f.audience = e.target.value) })),
        field('Sender', el('input', { placeholder: 'SUNY Delhi Admissions', value: f.sender, oninput: (e) => (f.sender = e.target.value) }))
      ),
      el('div', { class: 'form-grid' },
        field('Channel', channel),
        field('Deadline', el('input', { type: 'date', value: f.deadline, oninput: (e) => (f.deadline = e.target.value) }))
      ),
    ),
    group('source', source.title ? `Source · ${source.title}` : 'Sources & supporting facts',
      el('div', { class: 'form-grid' },
        field('Source title', el('input', { placeholder: 'Official page or article', value: source.title || '', oninput: (e) => (source.title = e.target.value) })),
        field('Source publisher', el('input', { placeholder: 'SUNY Delhi', value: source.publisher || '', oninput: (e) => (source.publisher = e.target.value) }))
      ),
      el('div', { class: 'form-grid' },
        field('Source date', el('input', { placeholder: '2026-07-30', value: source.published_at || '', oninput: (e) => (source.published_at = e.target.value) })),
        field('Source URL', el('input', { type: 'url', placeholder: 'https://…', value: source.url || '', oninput: (e) => (source.url = e.target.value) }))
      ),
      field('Source excerpt', el('textarea', {
        rows: '4',
        placeholder: 'Key facts or passage to preserve in the campaign handoff',
        text: source.excerpt || '',
        oninput: (e) => (source.excerpt = e.target.value),
      })),
    ),
    group('writing', `Writing & templates · ${f.message_count} messages`,
      el('div', { class: 'form-grid form-grid-compact' },
        field('Messages', el('input', { type: 'number', min: '1', max: '20', value: String(f.message_count), oninput: (e) => (f.message_count = Number(e.target.value)) })),
        field('Writing template', el('select', { onchange: (e) => { f.template_id = Number(e.target.value); render(); } },
          ...state.templates.map((t) => {
            const option = el('option', { value: String(t.id), text: t.name });
            if (t.id === Number(f.template_id)) option.selected = true;
            return option;
          })
        ))
      ),
      el('button', { class: 'text-button', text: 'Edit writing and HTML templates', onclick: () => { state.settings = 'template'; render(); } }),
    ),
    state.campaigns.length ? el('div', { class: 'campaign-history' },
      el('h3', { text: 'Recent work' }),
      ...state.campaigns.slice(0, 6).map((campaign) => el('button', {
        class: 'history-row',
        onclick: () => openCampaign(campaign),
      },
      el('span', { text: campaign.purpose.slice(0, 60) }),
      el('small', { text: `${campaign.kind === 'brief' ? 'Brief' : campaign.format === 'html' ? 'HTML' : 'Text'} · ${new Date(campaign.created_at + 'Z').toLocaleDateString()}` })
      ))
    ) : null
  );
}

function render() {
  const busyMessage = {
    brief: 'Building handoff brief…',
    text: 'Writing text campaign…',
    html: 'Writing HTML campaign…',
    campus: 'Saving campus memory…',
    template: 'Saving campaign templates…',
  }[state.busy];
  mount(
    root,
    busyMessage ? el('p', { class: 'muted operation-status', role: 'status', text: busyMessage }) : null,
    state.viewing ? viewingView() : el('fieldset', { class: 'campaign-form', disabled: state.busy }, formView())
  );
}

export function init() {
  load();
}
