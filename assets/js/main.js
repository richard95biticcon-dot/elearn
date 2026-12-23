// The shell: header, footer and which view is showing. Views are loaded when
// they're first needed, so the storefront stays light.

import { h, s, icon, dialog, link } from './dom.js';
import { brand } from './brand.js';
import { host } from './host.js';
import { store } from './store.js';
import { voice, castReady } from './voice.js';
import { openVoicePicker } from './ui/voices.js';
import { stopTalking } from './mic.js';

const app = document.getElementById('app');

// Longest prefix first. Each entry: [prefix, loader, export name, nav item]
const ROUTES = [
  ['mission-', () => import('./views/mission.js'), 'missionView'],
  ['sandbox', () => import('./views/sandbox.js'), 'sandboxView', 'sandbox'],
  ['your-job', () => import('./views/ownjob.js'), 'ownJobView', 'your-job'],
  ['checkride-', () => import('./views/checkride.js'), 'checkrideView', 'certifications'],
  ['certificate-', () => import('./views/certificate.js'), 'certificateView', 'certifications'],
  ['verify', () => import('./views/certificate.js'), 'verifyView', 'certifications'],
  ['trainings', () => import('./views/programs.js'), 'trainingsView', 'trainings'],
  ['bootcamps', () => import('./views/programs.js'), 'bootcampsView', 'bootcamps'],
  ['certifications', () => import('./views/programs.js'), 'certificationsView', 'certifications'],
  ['programme-', () => import('./views/programs.js'), 'programmeView'],
  ['enrol-', () => import('./views/enrol.js'), 'enrolView'],
  ['cohort-', () => import('./views/cohort.js'), 'cohortView', 'bootcamps'],
  ['teams', () => import('./views/teams.js'), 'teamsView', 'teams'],
  ['voices', () => import('./views/voices.js'), 'voicesView'],
  ['logbook', () => import('./views/logbook.js'), 'logbookView', 'logbook'],
  ['incident', () => import('./views/incident.js'), 'incidentView'],
  ['account', () => import('./views/account.js'), 'accountView'],
  ['console', () => import('./views/console.js'), 'consoleView'],
  ['', () => import('./views/home.js'), 'homeView'],
];

export function mark() {
  return h('a', { class: 'mark', href: '#home', 'aria-label': `${brand.name}, home` },
    s('svg', { viewBox: '0 0 34 24', width: 34, height: 24, 'aria-hidden': 'true' },
      s('path', { d: 'M1 12h19', stroke: 'var(--mark-mag)', 'stroke-width': 4, fill: 'none' }),
      s('path', { d: 'M25 2v20', stroke: 'var(--mark-blue)', 'stroke-width': 5, fill: 'none' })),
    brand.name);
}

const NAV = [['trainings', 'Trainings'], ['bootcamps', 'Bootcamps'], ['certifications', 'Certifications'], ['sandbox', 'Sandbox'], ['your-job', 'Your own job'], ['teams', 'Teams'], ['logbook', 'Logbook']];

function header(current) {
  const chip = h('button', { type: 'button', class: 'voicechip', onclick: openVoicePicker });
  const draw = () => {
    chip.replaceChildren(icon('sound'), h('span', null, voice.lead.name));
    chip.setAttribute('aria-label', `Your instructor is ${voice.lead.name}. Change voice`);
  };
  draw();
  const off = voice.on(() => (chip.isConnected ? draw() : off()));
  const door = h('span', { class: 'door' });
  const drawDoor = () => door.replaceChildren(...(host.kind === 'server' ? [h('a', { class: 'btn small', href: '#account' }, host.me ? 'Account' : 'Sign in')] : []));
  drawDoor(); const offDoor = host.on(() => (door.isConnected ? drawDoor() : offDoor()));
  const links = () => NAV.map(([href, name]) => h('a', { href: `#${href}`, 'aria-current': current === href ? 'page' : undefined }, name));
  const menu = h('button', { type: 'button', class: 'iconbtn menubtn', 'aria-label': 'Menu', onclick: () => {
    const close = dialog('Menu', h('nav', { class: 'menu', onclick: (e) => { if (e.target.closest('a')) close(); } }, links(), h('a', { href: '#voices' }, 'Voices'), host.kind === 'server' && h('a', { href: '#account' }, host.me ? 'Account' : 'Sign in')));
  } }, icon('menu', 22));
  return h('header', { class: 'top' }, h('div', { class: 'wrap' }, mark(), h('nav', { class: 'nav', 'aria-label': 'Main' }, links()), door, chip, menu));
}

function footer() {
  const owner = h('span');
  const draw = () => owner.replaceChildren(...(host.me?.owner ? [h('a', { href: '#console' }, 'Owner console')] : []), ...(host.kind === 'server' ? [h('a', { href: '#account' }, host.me ? 'Account' : 'Sign in')] : []));
  draw(); const off = host.on(() => (owner.isConnected ? draw() : off()));
  return h('footer', { class: 'foot' }, h('div', { class: 'wrap' },
    h('div', { class: 'stack', style: { '--gap': '8px' } }, mark(), h('p', { class: 'soft' }, `${brand.line}.`), brand.legal && h('p', { class: 'small dim' }, brand.legal)),
    h('nav', { 'aria-label': 'More' }, h('a', { href: '#voices' }, 'Voices'), h('a', { href: '#incident' }, 'Today\u2019s incident'), h('a', { href: '#verify' }, 'Check a certificate'), h('a', { href: '#home-questions' }, 'Straight answers'), brand.contact && h('a', { href: `mailto:${brand.contact}` }, 'Contact'), brand.terms && h('a', { href: brand.terms }, 'Terms'), brand.privacy && h('a', { href: brand.privacy }, 'Privacy'), owner)));
}

let current = null;
let turn = 0;

async function render() {
  const mine = ++turn;
  let hash = decodeURIComponent(location.hash.slice(1));
  const anchor = hash.startsWith('home-') ? hash.slice(5) : null;
  if (hash === 'home' || anchor) hash = '';
  const [prefix, loader, name, nav] = ROUTES.find(([p]) => (p ? hash.startsWith(p) : true));
  const rest = hash.slice(prefix.length).replace(/^-/, '');
  if (current && current.name === name && current.view.route?.(rest)) return;
  let view;
  try {
    const mod = await loader();
    view = await mod[name](rest);
  } catch (e) {
    if (e.code === 'locked') view = await (await import('./views/locked.js')).lockedView(rest);
    else console.error(e);
    view ||= { title: 'Not found', el: h('div', { class: 'wrap page stack' }, h('h1', null, 'That isn\u2019t here'), h('p', { class: 'lede' }, e.message || 'The page didn\u2019t load.'), h('div', { class: 'row' }, link('Go to the start', '#home', { kind: 'main' }))) };
  }
  if (mine !== turn) { view.leave?.(); return; }
  current?.view.leave?.();
  voice.stop(); stopTalking();
  current = { name, view };
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  document.title = view.title ? `${view.title} \u00b7 ${brand.name}` : brand.name;
  const skip = h('a', { class: 'btn skip', href: '#main', onclick: (e) => { e.preventDefault(); document.getElementById('main')?.focus(); } }, 'Skip to the content');
  if (view.bare) app.replaceChildren(skip, view.el);
  else app.replaceChildren(skip, header(nav), h('main', { id: 'main', tabindex: '-1' }, view.el), footer());
  view.shown?.();
  if (anchor) requestAnimationFrame(() => document.getElementById(`home-${anchor}`)?.scrollIntoView());
  else if (!first) scrollTo(0, 0);
  first = false;
}
let first = true;

addEventListener('hashchange', render);
addEventListener('popstate', () => { if (!location.hash) render(); });
castReady.catch((e) => console.error(e));

// Keep someone's place when a new version of the page replaces this one.
const start = () => render();
if (window.claude?.hot) {
  window.claude.hot.snapshot?.(() => ({ y: scrollY }));
  window.claude.hot.ready ? window.claude.hot.ready((st) => start().then(() => st?.y && scrollTo(0, st.y))) : start();
} else start();
window.checkride = { store, host, voice };
