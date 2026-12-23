// App shell: boot, top bar, hash router. Routes are plain hash names
// (#path, #module-m04, #lesson-m04-l03) so links survive every host.

import * as store from './store.js';
import * as data from './data.js';
import { h, icon } from './ui.js';
import { cap } from './narrator.js';
import { openSearch } from './search.js';
import * as home from './views/home.js';
import * as path from './views/path.js';
import * as moduleView from './views/module.js';
import * as lesson from './views/lesson.js';
import * as library from './views/library.js';
import * as glossary from './views/glossary.js';
import * as progress from './views/progress.js';
import * as placement from './views/placement.js';
import * as review from './views/review.js';

export const BRAND = 'Promptwright';

const views = { home, path, module: moduleView, lesson, library, glossary, progress, placement, review };
const NAV = [
  ['path', 'Course'],
  ['library', 'Prompt library'],
  ['glossary', 'Glossary'],
  ['review', 'Review'],
  ['progress', 'Progress'],
];

const main = document.getElementById('main');
let cleanup = null;
let routeToken = 0;

function parseHash() {
  const raw = decodeURIComponent(location.hash.replace(/^#/, '')).trim();
  if (!raw) return { name: 'home', arg: null };
  let m = raw.match(/^lesson-(m\d\d-l\d\d)$/);
  if (m) return { name: 'lesson', arg: m[1] };
  m = raw.match(/^module-(m\d\d)$/);
  if (m) return { name: 'module', arg: m[1] };
  return views[raw] ? { name: raw, arg: null } : { name: 'home', arg: null };
}

const app = {
  go(hash) {
    if (location.hash === `#${hash}`) route();
    else location.hash = hash;
  },
  title(text) {
    document.title = text ? `${text} · ${BRAND}` : BRAND;
  },
};

async function route() {
  const token = ++routeToken;
  const { name, arg } = parseHash();
  if (cleanup) { try { cleanup(); } catch { /* ignore */ } cleanup = null; }
  main.replaceChildren();
  window.scrollTo(0, 0);
  for (const a of document.querySelectorAll('.nav a')) {
    const on = a.dataset.route === name || (a.dataset.route === 'path' && (name === 'module' || name === 'lesson'));
    if (on) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  app.title('');
  try {
    const result = await views[name].render(main, arg, app);
    if (token !== routeToken) { if (typeof result === 'function') result(); return; }
    cleanup = typeof result === 'function' ? result : null;
  } catch (e) {
    if (token !== routeToken) return;
    main.replaceChildren(h('div', { class: 'wrap' }, h('div', { class: 'empty', style: { margin: '48px 0' } },
      h('p', null, 'This page could not be loaded.'),
      h('p', { class: 'hint' }, String(e && e.message ? e.message : e)),
      h('p', { style: { marginTop: '14px' } }, h('button', { class: 'btn', type: 'button', onclick: () => route() }, 'Try again')))));
  }
}

function renderRank() {
  const el = document.getElementById('rankchip');
  if (!el) return;
  const r = store.rank();
  el.replaceChildren(icon('medal', 18), r.name, h('small', null, `${r.xp} XP`));
  el.setAttribute('aria-label', `Your rank: ${r.name}, ${r.xp} experience points. Open progress.`);
}

function renderShell() {
  document.getElementById('topbar').replaceChildren(h('div', { class: 'wrap topbar-in' },
    h('a', { class: 'brand', href: '#home', 'aria-label': `${BRAND} home` }, 'Prompt', h('mark', null, 'wright')),
    h('nav', { class: 'nav', 'aria-label': 'Main' }, NAV.map(([r, label]) => h('a', { href: `#${r}`, dataset: { route: r } }, label))),
    h('span', { class: 'topbar-gap' }),
    h('button', { class: 'searchbtn', type: 'button', onclick: () => openSearch(app), 'aria-label': 'Search the course' }, icon('search', 18), h('span', { class: 'lbl' }, 'Search'), h('kbd', null, '/')),
    h('a', { class: 'rankchip', id: 'rankchip', href: '#progress' })));
  renderRank();
  const t = data.catalog.totals;
  document.getElementById('foot').replaceChildren(h('div', { class: 'wrap foot-in' },
    h('p', null, h('strong', null, BRAND), ` · ${t.ready} video lessons in ${t.modules} modules. Narration uses the voice available on your device; captions are always on screen.`),
    h('p', null, 'Player keys: ', h('kbd', null, 'Space'), ' play, ', h('kbd', null, '←'), ' ', h('kbd', null, '→'), ' scenes, ', h('kbd', null, 'C'), ' captions, ', h('kbd', null, 'F'), ' full screen, ', h('kbd', null, '/'), ' search')));
}

async function start(hot) {
  store.load(hot);
  try {
    await data.loadCatalog();
  } catch (e) {
    main.replaceChildren(h('div', { class: 'boot' },
      h('p', { class: 'boot-brand' }, 'Prompt', h('mark', null, 'wright')),
      h('p', { class: 'boot-note' }, 'The course outline could not be loaded. Check your connection and reload the page.')));
    return;
  }
  renderShell();
  store.subscribe(renderRank);
  window.addEventListener('hashchange', route);
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    const typing = t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    if ((e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey))) {
      e.preventDefault();
      openSearch(app);
    }
  });
  // Ask for host capabilities early; they resolve to null on ordinary hosting.
  cap('tts'); cap('sample'); cap('downloads');
  route();
}

const hot = window.claude && window.claude.hot;
try { hot && hot.snapshot && hot.snapshot(() => store.snapshot()); } catch { /* optional */ }
if (hot && typeof hot.ready === 'function') hot.ready(start);
else start((hot && hot.data) || {});
