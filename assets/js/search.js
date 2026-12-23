// Search palette over lessons, modules, glossary terms and prompt templates.

import * as data from './data.js';
import { h, icon } from './ui.js';

let index = null;
let extraLoaded = false;

function buildIndex() {
  index = [];
  for (const m of data.catalog.modules) {
    index.push({ kind: 'Module', title: m.title, sub: m.blurb, hash: `module-${m.id}`, text: `${m.title} ${m.blurb}`.toLowerCase(), boost: 2 });
    for (const l of m.lessons) {
      if (!l.ready) continue;
      index.push({ kind: 'Lesson', title: l.title, sub: `${m.title} · ${l.summary}`, hash: `lesson-${l.id}`, text: `${l.title} ${l.summary} ${(l.take || []).join(' ')}`.toLowerCase(), titleText: l.title.toLowerCase(), boost: 4 });
    }
  }
}

async function loadExtra(onReady) {
  if (extraLoaded) return;
  extraLoaded = true;
  const [gloss, lib] = await Promise.all([data.getGlossary().catch(() => []), data.getLibrary().catch(() => [])]);
  for (const g of gloss) index.push({ kind: 'Glossary', title: g.term, sub: g.def, hash: 'glossary', text: `${g.term} ${g.def}`.toLowerCase(), titleText: g.term.toLowerCase(), boost: 0.5 });
  for (const t of lib) index.push({ kind: 'Template', title: t.title, sub: `From: ${t.lesson}`, hash: `lesson-${t.id}`, text: `${t.title} ${t.lesson}`.toLowerCase(), titleText: t.title.toLowerCase(), boost: 0.4 });
  onReady();
}

function search(q) {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return [];
  const out = [];
  for (const item of index) {
    let score = 0;
    let ok = true;
    for (const t of terms) {
      if (!item.text.includes(t)) { ok = false; break; }
      const title = item.titleText || item.title.toLowerCase();
      score += title.startsWith(t) ? 6 : title.includes(t) ? 4 : 1;
    }
    if (ok) out.push({ item, score: score + item.boost });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 40).map((x) => x.item);
}

export function openSearch(app) {
  if (document.querySelector('.palette')) return;
  if (!index) buildIndex();
  const rootEl = document.getElementById('overlay-root');
  const list = h('div', { class: 'palette-list', role: 'listbox', 'aria-label': 'Results' });
  const input = h('input', { id: 'pw-search', type: 'search', placeholder: 'Search lessons, terms and templates', autocomplete: 'off', 'aria-label': 'Search the course' });
  let results = [];
  let active = 0;

  const close = () => { wrap.remove(); document.removeEventListener('keydown', onKey, true); };
  const pick = (item) => { close(); app.go(item.hash); };
  const paint = () => {
    const q = input.value.trim();
    results = search(q);
    active = 0;
    if (!q) {
      list.replaceChildren(h('p', { class: 'palette-empty' }, 'Try "few-shot", "system prompt", "priority" or "hallucination".'));
      return;
    }
    if (!results.length) {
      list.replaceChildren(h('p', { class: 'palette-empty' }, `Nothing matches "${q}".`));
      return;
    }
    list.replaceChildren(...results.map((r, i) => h('a', { href: `#${r.hash}`, role: 'option', class: i === 0 ? 'active' : '', onclick: (e) => { e.preventDefault(); pick(r); } },
      h('span', { class: 'kind' }, r.kind), h('strong', null, r.title), h('small', null, r.sub.length > 130 ? `${r.sub.slice(0, 130)}…` : r.sub))));
  };
  const move = (d) => {
    if (!results.length) return;
    active = (active + d + results.length) % results.length;
    [...list.children].forEach((el, i) => el.classList.toggle('active', i === active));
    list.children[active]?.scrollIntoView({ block: 'nearest' });
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter' && results[active]) { e.preventDefault(); pick(results[active]); }
  };
  input.addEventListener('input', paint);
  const wrap = h('div', { class: 'scrim', onclick: (e) => { if (e.target === wrap) close(); } },
    h('div', { class: 'palette', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Search' },
      h('div', { class: 'palette-in' }, icon('search', 20), input, h('button', { class: 'btn small ghost', type: 'button', onclick: close, 'aria-label': 'Close search' }, 'Esc')),
      list));
  rootEl.append(wrap);
  document.addEventListener('keydown', onKey, true);
  paint();
  input.focus();
  loadExtra(() => { if (document.body.contains(wrap) && input.value.trim()) paint(); });
}
