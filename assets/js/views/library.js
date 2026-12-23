// Every prompt template in the course, searchable.

import * as data from '../data.js';
import { h } from '../ui.js';
import { templateCard } from './lesson.js';

export async function render(root, _arg, app) {
  app.title('Prompt library');
  const list = h('div', { class: 'libgrid' });
  const count = h('span', { class: 'muted num' });
  const input = h('input', { class: 'field', id: 'lib-filter', type: 'search', placeholder: 'Filter templates', 'aria-label': 'Filter templates' });
  const select = h('select', { class: 'field', id: 'lib-stage', 'aria-label': 'Stage' },
    h('option', { value: '' }, 'All stages'),
    data.catalog.stages.map((s, i) => h('option', { value: s.id }, `Stage ${i + 1}: ${s.title}`)));
  root.append(h('div', { class: 'wrap' },
    h('header', { class: 'page-head' },
      h('p', { class: 'eyebrow' }, 'Prompt library'),
      h('h1', null, 'Templates you can copy and fill in'),
      h('p', { class: 'lead' }, 'One reusable prompt from each lesson that has one. Replace the highlighted placeholders with your own details.')),
    h('div', { class: 'filters' }, input, select, count),
    list,
    h('div', { style: { height: '40px' } })));

  let items;
  try {
    items = await data.getLibrary();
  } catch {
    list.replaceWith(h('div', { class: 'empty' }, 'The library could not be loaded. Reload the page to try again.'));
    return;
  }
  const paint = () => {
    const q = input.value.trim().toLowerCase();
    const stage = select.value;
    const shown = items.filter((t) => (!stage || t.stage === stage) && (!q || `${t.title} ${t.lesson} ${t.body}`.toLowerCase().includes(q)));
    count.textContent = `${shown.length} of ${items.length} templates`;
    if (!shown.length) {
      list.replaceChildren(h('div', { class: 'empty', style: { gridColumn: '1 / -1' } }, 'No template matches that filter.'));
      return;
    }
    list.replaceChildren(...shown.slice(0, 120).map((t) => {
      const m = data.moduleMeta(t.module);
      const card = templateCard(t.title, t.body);
      card.querySelector('.tpl-head div').append(h('small', null, h('a', { href: `#lesson-${t.id}` }, `Module ${m.n} · ${t.lesson}`)));
      return card;
    }));
    if (shown.length > 120) list.append(h('p', { class: 'hint', style: { gridColumn: '1 / -1' } }, `Showing the first 120. Narrow the filter to see the rest.`));
  };
  input.addEventListener('input', paint);
  select.addEventListener('change', paint);
  paint();
}
