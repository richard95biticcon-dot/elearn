// A desk that belongs to a programme this person hasn't got.

import { h, icon, link } from '../dom.js';
import { catalog, index } from '../content.js';
import { productsWith } from '../engine/access.js';
import { host } from '../host.js';
import { withSettings, priceOf } from './programs.js';

export async function lockedView(rest) {
  const [cat, ix] = await Promise.all([catalog(), index()]);
  const m = Object.values(ix.missions).find((x) => rest === x.id || rest.startsWith(`${x.id}-`));
  const where = m ? productsWith(m.id, cat, ix).map(withSettings) : [];
  return {
    title: m?.title || 'Locked', el: h('div', { class: 'wrap page narrow stack' },
      h('h1', null, m?.title || 'This desk is part of a programme'), m && h('p', { class: 'lede' }, m.line),
      h('p', null, 'You can open it with any of these.'),
      h('ul', { class: 'rows' }, where.map((p) => h('li', null, h('a', { href: `#programme-${p.id}` }, h('span', { class: 'rows-name' }, p.name), h('span', { class: 'rows-meta' }, p.type === 'bootcamp' ? 'Bootcamp' : 'Training'), h('span', { class: 'rows-price' }, priceOf(p)), icon('arrow'))))),
      h('div', { class: 'row' }, link('Try the free desks first', '#programme-first-shift', { kind: 'main' }), !host.me && link('I already have it. Sign in', '#account'))),
  };
}
