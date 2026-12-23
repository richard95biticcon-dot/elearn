// The two figures every debrief uses. Both are worked out by the engine from
// the mission itself, so they can't disagree with what the learner just saw.

import { h, icon, money, pct, mins } from '../dom.js';
import { runShift, solutionConfig, sweep, labelFor, targetsFor } from '../engine/sim.js';
import { trace, isRight } from './board.js';

export function forkFigure(mission) {
  const f = mission.fork;
  if (!f) return null;
  const control = mission.controls.find((c) => c.id === f.control);
  const c = mission.cases.find((x) => x.id === f.case);
  const good = solutionConfig(mission);
  const run = (v) => {
    const all = [1, 2, 3, 4, 5, 6, 7, 8].map((seed) => runShift(mission, { ...good, [f.control]: v }, { seed, cases: [c] }).results[0]);
    return all.find((r) => !isRight(r)) || all[0];
  };
  return h('div', { class: 'figure' },
    h('h3', null, `The same message, with one control changed`),
    h('div', { class: 'fork' },
      h('header', null, h('b', null, c.title), h('br'), `${c.from}: \u201c${c.text.length > 420 ? `${c.text.slice(0, c.text.lastIndexOf(' ', 400))}\u2026` : c.text}\u201d`),
      [f.a, f.b].map((v) => h('div', { class: 'path' }, h('h4', null, `${control.label}: ${labelFor(control, v)}`), trace(run(v))))));
}

export function sweepFigure(mission) {
  const id = mission.sweep;
  const control = mission.controls.find((c) => c.id === id);
  if (!control) return null;
  const good = solutionConfig(mission);
  const rows = sweep(mission, good, id);
  const target = targetsFor(mission);
  const cols = [
    { key: 'harm', name: 'Harm done', show: money, miss: (v) => v > target.harm },
    { key: 'minutes', name: 'People\u2019s time', show: mins, miss: (v) => v > target.minutes },
    { key: 'right', name: 'Handled right', show: pct, miss: (v) => v + 1e-9 < target.right },
  ];
  const most = Object.fromEntries(cols.map((c) => [c.key, Math.max(1, ...rows.map((r) => r[c.key]))]));
  const cell = (c, v) => h('td', { 'data-name': c.name }, h('span', { class: `meter ${c.key}` },
    h('span', null, h('b', null, c.show(v)), c.miss(v) && [icon('cross', 15), h('span', { class: 'sr' }, ' misses the target')]),
    c.key !== 'right' && v > 0 && h('i', { style: { '--w': v / most[c.key] } })));
  return h('div', { class: 'figure' }, h('h3', null, `${control.label}, turned through every setting`),
    h('table', { class: 'sweep' },
      h('thead', null, h('tr', null, h('td'), cols.map((c) => h('th', { scope: 'col' }, c.name)))),
      h('tbody', null, rows.map((r) => {
        const best = String(r.value) === String(good[id]);
        return h('tr', { class: best ? 'best' : '' }, h('th', { scope: 'row' }, labelFor(control, r.value), best && h('small', null, 'the setting that holds')), cols.map((c) => cell(c, r[c.key])));
      }))),
    h('p', { class: 'small soft' }, 'Everything else stays at a setup that works. Averages over four simulated days, and a cross is a missed target.'));
}
