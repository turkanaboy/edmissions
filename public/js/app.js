// Shared fetch wrapper: any 401 mid-session bounces to login
export async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts,
  });
  if (res.status === 401) {
    capabilities.expired = true;
    location.href = '/login.html';
    throw new Error('unauthorized');
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  const result = res.status === 204 ? null : await res.json();
  if (opts.method && opts.method !== 'GET' && /^\/api\/(tasks|brief-selections|moments|campaigns)(\/|$)/.test(path)) {
    document.dispatchEvent(new CustomEvent('edm:brief-changed', { detail: { path, method: opts.method } }));
  }
  return result;
}

// Tiny DOM helper: build an element with textContent only (never innerHTML for remote data)
// Only http(s), root/relative, and fragment hrefs — blanks javascript:/data:/vbscript:
// so an untrusted feed or note link can't become a script-executing click target.
const safeHref = (v) => (/^(https?:\/\/|\/|#|\.\/|\.\.\/)/i.test(String(v)) ? v : '#');

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue; // undefined would setAttribute("undefined")
    if (k === 'class') node.className = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (k === 'text') node.textContent = v;
    else if (k === 'href') node.setAttribute('href', safeHref(v));
    else node.setAttribute(k, v === true ? '' : v);
  }
  node.append(...children.filter(Boolean));
  return node;
}

// replaceChildren stringifies null into a literal "null" text node — always mount through this
export function mount(root, ...children) {
  root.replaceChildren(...children.filter(Boolean));
}

export function restoreFocus(root, key, fallback) {
  if (!key) return;
  const controls = [...root.querySelectorAll('[data-focus]')];
  const target = controls.find((node) => node.dataset.focus === String(key))
    || controls.find((node) => node.dataset.focus === String(fallback));
  target?.focus();
}

export function announce(message) {
  const status = document.getElementById('app-status');
  if (!status) return;
  status.textContent = '';
  queueMicrotask(() => {
    status.textContent = message;
  });
}

// Browser storage can be blocked or full. Losing a preference must never break the page.
export function stored(area, key, value) {
  try {
    if (value === undefined) return JSON.parse(window[area].getItem(key));
    window[area].setItem(key, JSON.stringify(value));
  } catch { /* unavailable */ }
  return null;
}

let noticeTimer;
export function notify(message, label, action) {
  announce(message);
  const notice = document.getElementById('notice');
  clearTimeout(noticeTimer);
  const hide = () => { notice.hidden = true; };
  mount(notice, el('span', { text: message }),
    action && el('button', { class: 'text-button', text: label, onclick: () => { hide(); action(); } }),
    el('button', { class: 'btn-icon', text: '×', 'aria-label': 'Dismiss', onclick: hide }));
  notice.hidden = false;
  noticeTimer = setTimeout(() => { if (!notice.matches(':focus-within')) hide(); }, 5500);
}

const themeColor = document.querySelector('meta[name="theme-color"]');
const backgroundColor = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
if (themeColor && backgroundColor) themeColor.content = backgroundColor;

// Mutable so panel modules can import the binding safely during the import cycle;
// populated below before any panel init runs.
export const capabilities = { ai: false, subjects: [], audienceLanes: [] };

import { init as initPlayer } from './player.js';
import './visualizer.js'; // event-driven; no init needed
import { init as initFeed } from './feed.js';
import { init as initNotes } from './notes.js';
import { init as initCampaigns } from './campaigns.js';
import { init as initTasks } from './tasks.js';
import { init as initWorkbench } from './workbench.js';
import { init as initMoments } from './moments.js';
import { init as initBrief } from './brief.js';
import { init as initData } from './data.js';

const logoutButton = document.getElementById('logout');
logoutButton?.addEventListener('click', async () => {
  logoutButton.disabled = true;
  try {
    await api('/api/logout', { method: 'POST' });
    stored('sessionStorage', `edm-research:${capabilities.user}`, null);
    capabilities.user = '';
    location.href = '/login.html';
  } catch (error) {
    announce(`Logout failed: ${error.message}`);
    logoutButton.disabled = false;
  }
});

Object.assign(capabilities, await api('/api/capabilities').catch(() => ({})));
const welcome = document.getElementById('welcome');
if (welcome && capabilities.welcome) {
  welcome.textContent = capabilities.welcome;
  welcome.hidden = false;
}

const more = document.getElementById('more-menu');
const moreToggle = document.getElementById('more-toggle');
function toggleMenu(open) {
  more.hidden = !open;
  moreToggle.setAttribute('aria-expanded', String(open));
}
moreToggle.onclick = () => toggleMenu(more.hidden);
document.addEventListener('click', event => {
  if (!more.contains(event.target) && event.target !== moreToggle) toggleMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !more.hidden) {
    toggleMenu(false);
    moreToggle.focus();
  }
});
document.querySelectorAll('[data-go]').forEach(button => {
  button.onclick = () => {
    selectWorkspace(button.dataset.go);
    moreToggle.focus();
  };
});
document.querySelectorAll('[data-jump]').forEach(button => {
  button.onclick = () => {
    const target = document.getElementById(button.dataset.jump);
    if (target.matches('[role=tab]')) {
      const active = document.querySelector('.workspace-tab.active');
      (active.offsetWidth ? active : moreToggle).focus();
      window.scrollTo(0, 0);
    } else {
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'start' });
    }
  };
});

const workspaceTabs = [...document.querySelectorAll('.workspace-tab')];
export const selectWorkspace = (name) => {
  const selected = typeof name === 'string'
    ? workspaceTabs.find((tab) => tab.id === `tab-${name}`)
    : name;
  if (!selected) return;
  toggleMenu(false);
  const other = !['tab-research', 'tab-brief'].includes(selected.id);
  moreToggle.textContent = other ? `${selected.textContent} ⌄` : 'More ⌄';
  moreToggle.classList.toggle('selected', other);
  if (typeof name === 'string') window.scrollTo(0, 0);
  workspaceTabs.forEach((tab) => {
    const active = tab === selected;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active || (other && tab.id === 'tab-research' && !selected.offsetWidth) ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !active;
  });
};
matchMedia('(max-width: 720px)').addEventListener('change', () => {
  selectWorkspace(document.querySelector('.workspace-tab.active'));
});
workspaceTabs.forEach(tab => {
  tab.addEventListener('click', () => selectWorkspace(tab));
  tab.addEventListener('keydown', (event) => {
    const visible = workspaceTabs.filter(node => node.offsetWidth);
    const index = visible.indexOf(tab);
    const nextIndex = {
      ArrowLeft: (index - 1 + visible.length) % visible.length,
      ArrowRight: (index + 1) % visible.length,
      Home: 0,
      End: visible.length - 1,
    }[event.key];
    if (nextIndex === undefined) return;
    event.preventDefault();
    selectWorkspace(visible[nextIndex]);
    visible[nextIndex].focus();
  });
});

initPlayer();
initFeed();
initNotes();
initCampaigns();
initTasks();
initWorkbench();
initMoments();
initBrief();
initData();
