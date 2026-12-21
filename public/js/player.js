import { api, el, mount, restoreFocus } from './app.js';

export const audio = new Audio();
audio.preload = 'none';
audio.volume = 0.8;

const state = { mode: 'off', queue: [], index: -1, fallback: null, loading: false };
const root = document.getElementById('player-root');
const listeners = new Set();
let errorStreak = 0;
let query = '';
const mini = document.getElementById('mini-toggle');
const toggle = document.getElementById('music-toggle');
const panel = document.getElementById('panel-player');
let opId = 0; // bumps on each mode switch / search so a stale fetch can't overwrite the queue

export function onPlayerEvent(fn) {
  listeners.add(fn);
}
const emit = (type) => listeners.forEach((fn) => fn(type, state));

const current = () => state.queue[state.index] || null;

async function play(i, focusKey) {
  if (state.mode === 'off') return;
  if (!state.queue.length) return;
  state.index = ((i % state.queue.length) + state.queue.length) % state.queue.length;
  const op = ++opId;
  state.failed = false;
  audio.src = current().audio;
  try {
    await audio.play();
  } catch {
    if (op === opId) state.failed = true;
  }
  if (op !== opId) return;
  render(focusKey);
  emit('track');
}

audio.addEventListener('playing', () => {
  errorStreak = 0;
  state.failed = false;
  render();
});
audio.addEventListener('pause', () => render());
audio.addEventListener('ended', () => play(state.index + 1));
audio.addEventListener('error', () => {
  errorStreak += 1;
  if (state.mode === 'off') return;
  if (state.queue.length > 1 && errorStreak < state.queue.length) play(state.index + 1);
  else { state.failed = true; render(); }
});

export async function setMode(mode) {
  const myOp = ++opId;
  errorStreak = 0;
  const startSearch = state.mode === 'off' && state.queue.length && state.searchResults;
  state.mode = mode;
  audio.pause();
  state.failed = false;
  state.searchResults = false;
  document.querySelectorAll('#mode-bar button').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === mode);
    b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
  });
  emit('mode');
  if (mode === 'off') {
    state.loading = false;
    state.queue = [];
    state.index = -1;
    state.fallback = null;
    audio.removeAttribute('src');
    audio.load();
    render();
    return;
  }
  if (startSearch) return play(Math.max(0, state.index));
  state.queue = [];
  state.index = -1;
  state.loading = true;
  render();
  try {
    const result = await api(`/api/music/browse?mode=${encodeURIComponent(mode)}`);
    if (myOp !== opId) return; // a newer mode/search superseded this one
    state.queue = result.tracks;
    state.fallback = result.source === 'local' ? result.fallback || 'local library' : null;
    state.loading = false;
    if (!state.queue.length) {
      state.index = -1;
      render();
      return;
    }
    await play(0);
  } catch (err) {
    if (myOp !== opId) return;
    state.loading = false;
    state.queue = [];
    state.fallback = err.message;
    render();
  }
}

async function runSearch(q) {
  const myOp = ++opId;
  errorStreak = 0;
  audio.pause();
  state.index = -1;
  state.failed = false;
  state.searchResults = false;
  state.queue = [];
  state.loading = true;
  render('music-search');
  try {
    const result = await api(`/api/music/search?q=${encodeURIComponent(q)}`);
    if (myOp !== opId) return;
    state.queue = result.tracks;
    state.fallback = result.source === 'local' ? 'local library' : null;
    state.loading = false;
    state.searchResults = true;
    if (state.queue.length && state.mode !== 'off') await play(0, 'music-search');
    else render('music-search');
  } catch (err) {
    if (myOp !== opId) return;
    state.loading = false;
    state.fallback = err.message;
    render('music-search');
  }
}

function render(focusKey) {
  const activeKey = focusKey || (root.contains(document.activeElement) ? document.activeElement.dataset.focus : null);
  const track = current();
  const upNext = state.queue.slice(state.index + 1, state.index + 4);
  const emptyMessage = state.loading
    ? 'Tuning in…'
    : state.mode === 'off' && state.searchResults
      ? state.queue.length ? 'Choose a mode to play these results.' : 'No tracks found.'
    : state.mode === 'off' && !state.fallback
      ? 'Pick a mode to start the music.'
      : state.fallback
        ? `No tracks available — ${state.fallback}.`
        : 'No tracks found for this mode.';
  const mode = document.querySelector('#mode-bar .active').textContent;
  const label = document.getElementById('music-label');
  label.textContent = state.mode === 'off' ? 'Music off' : state.loading ? 'Tuning in…'
    : state.failed ? 'Playback stopped' : track ? track.name : 'No tracks';
  toggle.title = track ? `${mode} · ${track.name} by ${track.artist}` : 'Music and visuals';
  mini.hidden = !track || state.mode === 'off';
  mini.textContent = audio.paused ? '▶' : 'Ⅱ';
  mini.setAttribute('aria-label', audio.paused ? 'Resume music' : 'Pause music');
  mount(
    root,
    el(
      'div',
      { class: 'player-controls', role: 'group', 'aria-label': 'Playback controls' },
      el('button', { class: 'btn', title: 'Previous', 'aria-label': 'Previous track', 'data-focus': 'player-previous', onclick: () => play(state.index - 1, 'player-previous'), text: '⏮' }),
      el('button', {
        class: 'btn btn-neon',
        title: 'Play / pause',
        'aria-label': audio.paused ? 'Play' : 'Pause',
        'data-focus': 'player-toggle',
        text: audio.paused ? '▶' : '⏸',
        onclick: () => {
          if (audio.paused) {
            if (state.mode === 'off') document.querySelector('[data-mode="intense"]').focus();
            else if (track) audio.play().catch(() => { state.failed = true; render(); });
            else if (state.mode !== 'off') setMode(state.mode);
          } else audio.pause();
        },
      }),
      el('button', { class: 'btn', title: 'Skip', 'aria-label': 'Next track', 'data-focus': 'player-next', onclick: () => play(state.index + 1, 'player-next'), text: '⏭' }),
      el('input', {
        type: 'range',
        'aria-label': 'Volume',
        min: '0',
        max: '1',
        step: '0.05',
        value: String(audio.volume),
        oninput: (e) => {
          audio.volume = Number(e.target.value);
        },
      })
    ),
    el(
      'form',
      {
        class: 'player-search',
        onsubmit: (e) => {
          e.preventDefault();
          const q = e.target.q.value.trim();
          if (q) runSearch(q);
        },
      },
      el('input', { name: 'q', value: query, oninput: e => { query = e.target.value; }, 'aria-label': 'Search music', 'data-focus': 'music-search', placeholder: 'search open-source EDM…' }),
      el('button', { class: 'btn', text: 'Go' })
    ),
    el(
      'div',
      { class: 'player-now' },
      el('div', { class: 'player-group-label', text: state.failed ? 'Playback stopped · try another track' : audio.paused ? 'Player' : 'Playing' }),
      track
        ? el(
            'div',
            { class: 'player-track' },
            el('strong', { text: track.name }),
            el('span', { text: `${track.artist}${state.fallback ? ` · ${state.fallback}` : ''}` })
          )
        : el('span', { class: 'muted', role: state.loading ? 'status' : undefined, text: emptyMessage })
    ),
    el(
      'div',
      { class: 'player-up-next' },
      el('div', { class: 'player-group-label', text: 'Up next' }),
      upNext.length
        ? el(
            'div',
            { class: 'player-up-next-list' },
            ...upNext.map((t, i) =>
              el('a', {
              href: '#',
              text: `${t.name} — ${t.artist}`,
              onclick: (e) => {
                e.preventDefault();
                if (state.mode === 'off') {
                  state.index = state.queue.indexOf(t);
                  document.querySelector('[data-mode="intense"]').focus();
                } else play(state.index + 1 + i);
              },
              })
            )
          )
        : el('span', { class: 'muted', text: 'Queue will appear here.' })
    )
  );
  restoreFocus(root, activeKey);
}

export function init() {
  mini.onclick = () => root.querySelector('[data-focus="player-toggle"]').click();
  toggle.onclick = () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
  };
  document.getElementById('close-player').onclick = () => { toggle.click(); toggle.focus(); };
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') document.getElementById('close-player').click();
  });
  document.getElementById('mode-bar').addEventListener('click', (e) => {
    const mode = e.target.dataset?.mode;
    if (mode) setMode(mode); // the click is the user gesture that unlocks audio playback
  });
  render();
}
