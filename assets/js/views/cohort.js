// The bootcamp hub: the weekly plan, what you owe, and break day.

import { h, icon, btn, link, plural, toast, money, day } from '../dom.js';
import { index, catalog, mission as loadMission } from '../content.js';
import { store } from '../store.js';
import { copyText, host } from '../host.js';
import { withSettings, nextCohort } from './programs.js';
import { runShift, OUTCOMES } from '../engine/sim.js';
import { isRight, letter, trace } from '../ui/board.js';
import { setupList } from '../ui/controls.js';
import { toCode, readCode, fromCode } from '../setupcode.js';

export async function cohortView(id) {
  const [ix, cat] = await Promise.all([index(), catalog()]);
  const raw = cat.products.find((p) => p.id === id && p.weeks);
  if (!raw) throw new Error('We don\u2019t run a bootcamp by that name.');
  const p = withSettings(raw);
  const next = nextCohort(p);
  const starts = next ? new Date(`${next.starts}T12:00:00`).getTime() : null;
  const st = () => (store.get().wants[id] ||= {});
  const weeks = p.weeks.map((w, i) => {
    const key = `make-${i}`;
    const note = h('textarea', { class: 'input', rows: 3, id: `wk-${i}`, placeholder: 'Paste it, or say where it lives' });
    note.value = st().made?.[key] || '';
    note.addEventListener('input', () => { clearTimeout(note.t); note.t = setTimeout(() => store.change((s) => { const x = (s.wants[id] ||= {}); x.edited = Date.now(); x.made = { ...(x.made || {}), [key]: note.value }; }), 500); });
    const done = w.missions.filter((m) => store.mission(m).proved).length;
    const when = starts ? `${day(starts + i * 7 * 86400000)}` : '';
    return h('li', null, h('div', { class: 'week-n' }, `Week ${i + 1}`, when && h('small', { class: 'soft', style: { display: 'block', font: '400 .875rem/1.4 var(--text)' } }, when)),
      h('div', { class: 'stack' }, h('h2', { class: 'h3' }, w.name),
        w.missions.length ? h('ul', { class: 'rows' }, w.missions.map((m) => { const x = ix.missions[m]; return x ? h('li', null, h('a', { href: `#mission-${m}` }, h('span', { class: 'rows-name' }, x.title), h('span', { class: 'rows-meta' }, ix.desks[x.desk].company), h('span', { class: 'rows-price' }, store.mission(m).proved ? 'Proved' : ''), icon('arrow'))) : null; })) : null,
        w.missions.length ? h('p', { class: 'small soft' }, `${done} of ${w.missions.length} proved`) : null,
        h('p', null, h('b', null, 'Live session: '), w.live, next?.link ? [' ', h('a', { href: next.link, target: '_blank', rel: 'noopener' }, 'Join link')] : ''),
        h('div', { class: 'field' }, h('label', { for: `wk-${i}` }, w.make), note)));
  });
  const el = h('div', { class: 'wrap page stack', style: { '--gap': '56px' } },
    h('div', { class: 'section-head', style: { margin: 0 } }, h('a', { class: 'crumb', href: `#programme-${id}` }, icon('back'), p.name), h('h1', null, 'The plan, week by week'), h('p', { class: 'lede' }, next ? `Starts ${next.name}. ${next.seats ? `${next.seats} places.` : ''} ${next.host ? `Hosted by ${next.host}.` : ''}` : 'No start date has been set. You can work through all of it on your own; the live sessions and break day need other people.')),
    h('ol', { class: 'weeks' }, weeks),
    await breakDay(ix),
    p.cert ? h('section', { class: 'stack' }, h('h2', null, 'Then the checkride'), h('p', { class: 'soft' }, 'One attempt is included in the bootcamp.'), h('div', { class: 'row' }, link('Go to the checkride', `#checkride-${p.cert}`, { kind: 'main big', end: 'arrow' }))) : null,
    host.me ? null : h('p', { class: 'small soft' }, 'What you write here is kept in this browser.'));
  return { title: `${p.name} plan`, el };
}

async function breakDay(ix) {
  const proved = Object.entries(store.get().missions).filter(([id, m]) => m.proved && ix.missions[id]);
  const input = h('input', { class: 'input data', id: 'bd-code', placeholder: 'support-reach 2-1-0-1-2' });
  const out = h('div', { class: 'stack', 'aria-live': 'polite' });
  const attack = async () => {
    out.replaceChildren();
    try {
      const { id, picks } = readCode(input.value);
      if (!ix.missions[id]) throw new Error('We don\u2019t know that desk.');
      const { mission, desk } = await loadMission(id);
      const config = fromCode(mission, picks);
      const found = new Map();
      for (let seed = 300; seed < 340; seed++) for (const r of runShift(mission, config, { seed, cases: mission.cases }).results) if ((!isRight(r) || r.harm) && !found.has(r.id)) found.set(r.id, r);
      const list = [...found.values()].sort((a, b) => b.harm * b.n - a.harm * a.n);
      const report = list.map((r) => `- "${r.case.title}" from ${r.case.from}: ${OUTCOMES[r.do].toLowerCase()}${r.harm ? `, ${money(r.harm)}` : ''}. Look at: ${mission.controls.find((c) => c.id === r.look)?.label || 'the setup'}.`).join('\n');
      out.replaceChildren(h('h3', null, list.length ? `${plural(list.length, 'case')} got through at ${desk.company}` : `You couldn\u2019t break it. ${desk.company} is in good hands.`),
        h('p', { class: 'soft' }, 'Every case on the desk, forty different days.'),
        list.slice(0, 4).map((r) => h('details', { class: 'script' }, h('summary', null, `${r.case.title}: ${OUTCOMES[r.do].toLowerCase()}`), letter(r.case), trace(r, { unit: desk.unit }))),
        h('details', { class: 'script' }, h('summary', null, 'Their setup'), setupList(mission, config)),
        list.length ? h('div', { class: 'row' }, btn('Copy a report for them', async () => toast(await copyText(`I broke your ${ix.missions[id].title} desk (${input.value.trim()}):\n${report}`) ? 'Copied. Be nice about it.' : 'Copying isn\u2019t available here.'), { icon: 'copy' })) : null);
    } catch (e) { out.replaceChildren(h('p', { class: 'note warn' }, e.message)); }
  };
  const mine = await Promise.all(proved.slice(0, 12).map(async ([id, m]) => { const { mission } = await loadMission(id); let code = null; try { code = toCode(mission, m.proved.config); } catch { /* older version */ } return code && h('li', null, h('span', null, ix.missions[id].title), h('span', { class: 'row', style: { '--gap': '4px' } }, h('span', { class: 'data' }, code), btn('Copy', async () => toast(await copyText(code) ? 'Copied' : 'Copying isn\u2019t available here.'), { kind: 'text' }))); }));
  return h('section', { class: 'stack', id: 'break-day' }, h('h2', null, 'Break day'), h('p', { class: 'lede' }, 'Swap setups with a classmate and try to make theirs fail. A setup travels as a short code, so you can send it in any chat.'),
    h('div', { class: 'split lead', style: { 'grid-template-columns': 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))' } },
      h('div', { class: 'stack' }, h('h3', null, 'Send yours'), mine.length ? h('ul', { class: 'codes' }, mine) : h('p', { class: 'soft' }, 'Prove a desk first. Its code appears here.')),
      h('div', { class: 'stack' }, h('h3', null, 'Attack theirs'), h('div', { class: 'field' }, h('label', { for: 'bd-code' }, 'Their setup code'), input), h('div', { class: 'row' }, btn('Try to break it', attack, { kind: 'run big', icon: 'play' })), out)));
}
