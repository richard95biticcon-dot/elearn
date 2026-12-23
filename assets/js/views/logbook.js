// The logbook: what's been proved, what's gone stale, and what to do next.

import { h, icon, btn, link, plural, pct, mins, day, toast } from '../dom.js';
import { index, catalog } from '../content.js';
import { store } from '../store.js';
import { host, saveFile, copyText } from '../host.js';
import { routeChart } from '../ui/chart.js';
import { GROUPS } from '../engine/sim.js';
import { brand } from '../brand.js';

const STALE = 30 * 86400000;

export async function logbookView() {
  const [ix, cat] = await Promise.all([index(), catalog()]);
  const box = h('div');
  const draw = () => {
    const st = store.get();
    const all = ix.order.flatMap((d) => ix.controls.map((c) => ix.missions[`${d}-${c}`])).filter(Boolean);
    const rec = (m) => st.missions[m.id] || {};
    const proved = all.filter((m) => rec(m).proved);
    const begun = all.filter((m) => !rec(m).proved && (rec(m).seen || rec(m).runs?.length));
    const stale = proved.filter((m) => Date.now() - rec(m).proved.at > STALE);
    const runs = Object.values(st.missions).reduce((n, m) => n + (m.runs?.length || 0) + (m.tried || 0) * 5, 0);
    const next = begun.sort((a, b) => rec(b).at - rec(a).at)[0] || all.find((m) => !rec(m).proved);
    const certs = Object.values(st.rides).filter((r) => r.cert);
    const per = ix.controls.map((c) => ({ c, n: proved.filter((m) => m.control === c).length }));

    const evidence = proved.map((m) => { const p = rec(m).proved; return h('tr', null, h('td', null, h('a', { href: `#mission-${m.id}` }, m.title)), h('td', null, ix.desks[m.desk].company), h('td', null, GROUPS[m.control].name), h('td', null, pct(p.right)), h('td', null, mins(p.minutes)), h('td', null, p.tries === 1 ? 'First try' : `${p.tries} tries`, p.shown ? ', after seeing an answer' : ''), h('td', null, day(p.at))); });
    box.replaceChildren(h('div', { class: 'wrap page stack', style: { '--gap': '56px' } },
      h('div', { class: 'prog', style: { 'align-items': 'end' } },
        h('div', { class: 'stack' }, h('h1', null, 'Your logbook'), h('p', { class: 'lede' }, proved.length ? `${plural(proved.length, 'desk')} proved out of ${all.length}, over ${plural(runs, 'simulated day')}.` : 'Nothing in it yet. The first desk takes about half an hour, and it\u2019s free.')),
        next ? h('div', { class: 'stack', style: { '--gap': '10px' } }, h('p', { class: 'soft' }, begun.includes(next) ? 'You were in the middle of' : 'Next'), h('div', { class: 'row' }, link(next.title, `#mission-${next.id}`, { kind: 'main big', end: 'arrow' }))) : null),
      routeChart(ix).el,
      stale.length ? h('section', { class: 'stack' }, h('h2', null, 'Due for another go'), h('p', { class: 'soft' }, 'It\u2019s been over a month. Run five fresh days on each and see whether your setup, and your memory, still hold.'), h('div', { class: 'row' }, stale.map((m) => link(m.title, `#mission-${m.id}-prove`)))) : null,
      h('section', { class: 'stack' }, h('h2', null, 'Ready for a checkride?'), h('p', { class: 'soft' }, 'You can sit one whenever you like. This is where the evidence says you\u2019d struggle.'),
        h('ul', { class: 'ready' }, per.map(({ c, n }) => h('li', null, h('span', null, h('b', null, GROUPS[c].name), h('small', { class: 'soft' }, n === 0 ? 'Not proved anywhere yet' : `Proved on ${plural(n, 'desk')}`)), h('span', { class: 'pips', 'aria-hidden': 'true' }, ix.order.map((_, i) => h('i', { class: `pip ${i < n ? '' : 'idle'}` })))))),
        h('div', { class: 'row' }, cat.products.filter((p) => p.type === 'certification').map((p) => link(p.name, `#checkride-${p.id}`)))),
      certs.length ? h('section', { class: 'stack' }, h('h2', null, 'Certificates'), h('ul', { class: 'rows' }, certs.map((r) => h('li', null, h('a', { href: `#certificate-${r.cert.id}` }, h('span', { class: 'rows-name' }, cat.products.find((p) => p.id === r.cert.cert)?.name), h('span', { class: 'rows-meta' }, `${r.cert.id}, ${day(r.cert.at)}`), h('span', { class: 'rows-price' }), icon('arrow')))))) : null,
      evidence.length ? h('section', { class: 'stack' }, h('h2', null, 'Evidence'), h('div', { class: 'scroll' }, h('table', { class: 'tries' }, h('thead', null, h('tr', null, ['Desk', 'Company', 'Skill', 'Right', 'People\u2019s time', 'Sealed days', 'Date'].map((x) => h('th', null, x)))), h('tbody', null, evidence))),
        h('div', { class: 'row' }, btn('Save as a file', async () => { const t = asText(proved, rec, ix); if (await saveFile('logbook.md', t)) toast('Saved'); else if (await copyText(t)) toast('Copied'); }, { icon: 'save' }))) : null,
      h('p', { class: 'small soft' }, host.me ? 'Your logbook is saved to your account.' : 'Your logbook is saved in this browser only. Clearing your browsing data clears it.')));
  };
  draw();
  const off = store.on(() => (box.isConnected ? draw() : null));
  return { title: 'Logbook', el: box, leave: off };
}

function asText(proved, rec, ix) {
  return [`# ${brand.name} logbook`, '', ...proved.map((m) => { const p = rec(m).proved; return `- ${m.title} (${ix.desks[m.desk].company}, ${GROUPS[m.control].name.toLowerCase()}): ${pct(p.right)} handled right, ${mins(p.minutes)} of people's time a day, sealed days passed on attempt ${p.tries}, ${day(p.at)}`; }), ''].join('\n');
}
