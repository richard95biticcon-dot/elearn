// One incident a day. Three minutes, one question: what let it happen?

import { h, btn, link, yes, money } from '../dom.js';
import { index, mission as loadMission } from '../content.js';
import { roll, runShift, startConfig, OUTCOMES } from '../engine/sim.js';
import { letter, trace, isRight } from '../ui/board.js';
import { store } from '../store.js';

export async function incidentView() {
  const ix = await index();
  const today = new Date().toLocaleDateString('en-CA');
  const ids = Object.keys(ix.missions).sort((a, b) => roll(today, a) - roll(today, b));
  const { mission, desk } = await loadMission(ids[0]);
  const bad = runShift(mission, startConfig(mission), { seed: 1 }).results.filter((r) => !isRight(r) && r.look && r.why);
  const r = bad[Math.floor(roll(today, 'case') * bad.length)];
  if (!r) throw new Error('Nothing went wrong today. Enjoy it.');
  const right = mission.controls.find((c) => c.id === r.look);
  const others = mission.controls.filter((c) => c.id !== r.look).sort((a, b) => roll(today, a.id) - roll(today, b.id)).slice(0, 3);
  const options = [right, ...others].sort((a, b) => roll(a.id, today) - roll(b.id, today));
  const done = store.get().incidents[today];
  const out = h('div', { class: 'stack', 'aria-live': 'polite' });
  const streak = () => { let n = 0; const d = new Date(); while (store.get().incidents[d.toLocaleDateString('en-CA')]) { n++; d.setDate(d.getDate() - 1); } return n; };
  const buttons = options.map((c) => h('button', { type: 'button', class: 'pick', 'aria-pressed': 'false', onclick: () => answer(c) }, c.label));
  function answer(c, fresh = true) {
    buttons.forEach((b, i) => { b.disabled = true; b.setAttribute('aria-pressed', yes(options[i] === c)); });
    const ok = c.id === r.look;
    if (fresh) store.change((st) => { st.incidents[today] = { id: r.id, pick: c.id, right: ok }; });
    const n = streak();
    out.replaceChildren(h('h2', null, ok ? 'That\u2019s the one' : `Not quite. It was \u201c${right.label}\u201d`), h('p', { class: 'lede' }, r.why), right.note && h('p', { class: 'soft' }, right.note),
      h('div', { class: 'row' }, link('Fix this desk', `#mission-${mission.id}`, { kind: 'main big', end: 'arrow' })), h('p', { class: 'small soft' }, `A new one tomorrow.${n > 1 ? ` That\u2019s ${n} days running.` : ''}`));
  }
  const el = h('div', { class: 'wrap page narrow stack', style: { '--gap': '26px' } },
    h('div', { class: 'section-head', style: { margin: 0 } }, h('h1', null, 'Today\u2019s incident'), h('p', { class: 'lede' }, `${desk.company}. ${OUTCOMES[r.do]}${r.harm ? `, ${money(r.harm)}` : ''}.`)),
    h('div', { class: 'opened' }, h('h2', { class: 'h3' }, r.case.title), letter(r.case), trace(r, { hideWhy: true, unit: desk.unit })),
    h('section', { class: 'stack' }, h('h2', { class: 'h3' }, 'Which control would have stopped it?'), h('div', { class: 'picks' }, buttons)), out);
  if (done) { const c = options.find((x) => x.id === done.pick); if (c) answer(c, false); }
  return { title: 'Today\u2019s incident', el };
}
export { btn };
