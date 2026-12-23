// Glossary of terms used in the course.

import * as data from '../data.js';
import { h } from '../ui.js';

export async function render(root, _arg, app) {
  app.title('Glossary');
  const body = h('div', { class: 'gloss' });
  const input = h('input', { class: 'field', id: 'gloss-filter', type: 'search', placeholder: 'Filter terms', 'aria-label': 'Filter terms' });
  const count = h('span', { class: 'muted num' });
  root.append(h('div', { class: 'wrap' },
    h('header', { class: 'page-head' },
      h('p', { class: 'eyebrow' }, 'Glossary'),
      h('h1', null, 'The vocabulary of prompting'),
      h('p', { class: 'lead' }, 'Plain definitions for the terms used in the lessons, each linked to the module that teaches it.')),
    h('div', { class: 'filters' }, input, count),
    body,
    h('div', { style: { height: '40px' } })));

  let terms;
  try {
    terms = await data.getGlossary();
  } catch {
    body.replaceWith(h('div', { class: 'empty' }, 'The glossary could not be loaded. Reload the page to try again.'));
    return;
  }
  const paint = () => {
    const q = input.value.trim().toLowerCase();
    const shown = terms.filter((t) => !q || t.term.toLowerCase().includes(q) || t.def.toLowerCase().includes(q));
    count.textContent = `${shown.length} of ${terms.length} terms`;
    body.replaceChildren();
    if (!shown.length) {
      body.append(h('div', { class: 'empty', style: { marginTop: '12px' } }, 'No term matches that filter.'));
      return;
    }
    let letter = '';
    let dl = null;
    for (const t of shown) {
      const first = /[a-z]/i.test(t.term[0]) ? t.term[0].toUpperCase() : '#';
      if (first !== letter) {
        letter = first;
        body.append(h('h2', { class: 'gloss-letter' }, letter));
        dl = h('dl', { style: { margin: '0' } });
        body.append(dl);
      }
      const m = data.moduleMeta(t.module);
      dl.append(h('div', { class: 'gloss-item' },
        h('dt', null, t.term),
        h('dd', null, t.def),
        m ? h('a', { href: `#module-${m.id}` }, `Module ${m.n} →`) : h('span')));
    }
  };
  input.addEventListener('input', paint);
  paint();
}
