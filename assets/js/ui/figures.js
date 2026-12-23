// The two figures every debrief uses. Both are worked out by the engine from
// the mission itself, so they can't disagree with what the learner just saw.

import { h, s, money, pct, mins } from '../dom.js';
import { runShift, solutionConfig, sweep, labelFor } from '../engine/sim.js';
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
      h('header', null, h('b', null, c.title), h('br'), `${c.from}: \u201c${c.text.length > 190 ? `${c.text.slice(0, c.text.lastIndexOf(' ', 185))}\u2026` : c.text}\u201d`),
      [f.a, f.b].map((v) => h('div', { class: 'path' }, h('h4', null, `${control.label}: ${labelFor(control, v)}`), trace(run(v))))));
}

export function sweepFigure(mission) {
  const id = mission.sweep;
  const control = mission.controls.find((c) => c.id === id);
  if (!control) return null;
  const rows = sweep(mission, solutionConfig(mission), id);
  const W = 560; const left = 176; const barW = 118; const gap = 24; const rowH = 46; const top = 34;
  const cols = [
    { key: 'harm', name: 'Harm done', show: money, hue: 'var(--mark-mag)' },
    { key: 'minutes', name: 'People\u2019s time', show: mins, hue: 'var(--mark-blue)' },
  ];
  const maxes = Object.fromEntries(cols.map((c) => [c.key, Math.max(1, ...rows.map((r) => r[c.key]))]));
  const H = top + rows.length * rowH + 4;
  const best = solutionConfig(mission)[id];
  const clip = (t) => (t.length > 24 ? `${t.slice(0, 23)}\u2026` : t);
  const chart = s('svg', { class: 'sweep', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${control.label} at each setting. ${rows.map((r) => `${labelFor(control, r.value)}: ${money(r.harm)} of harm, ${mins(r.minutes)} of people's time, ${pct(r.right)} handled right`).join('. ')}` },
    cols.map((c, i) => s('text', { x: left + i * (barW + gap + 52), y: 14 }, c.name)),
    rows.map((r, j) => {
      const y = top + j * rowH;
      const isBest = String(r.value) === String(best);
      return s('g', null,
        s('title', null, `${labelFor(control, r.value)}: ${money(r.harm)} of harm, ${mins(r.minutes)}, ${pct(r.right)} handled right`),
        s('text', { x: 0, y: y + 15, class: isBest ? 'val' : '' }, clip(labelFor(control, r.value))),
        isBest ? s('text', { x: 0, y: y + 32 }, 'the setting that holds') : null,
        cols.map((c, i) => {
          const x = left + i * (barW + gap + 52);
          const w = r[c.key] ? Math.max(4, (r[c.key] / maxes[c.key]) * barW) : 0;
          return s('g', null,
            s('line', { x1: x, x2: x, y1: y - 2, y2: y + 24, stroke: 'var(--line)', 'stroke-width': 1 }),
            w ? s('path', { d: `M${x} ${y + 2}h${Math.max(0, w - 4)}a4 4 0 0 1 4 4v10a4 4 0 0 1 -4 4h${-Math.max(0, w - 4)}z`, fill: c.hue }) : null,
            s('text', { x: x + w + 8, y: y + 16, class: 'val' }, c.show(r[c.key])));
        }));
    }));
  return h('div', { class: 'figure' }, h('h3', null, `${control.label}, turned through every setting`), chart,
    h('p', { class: 'small soft' }, 'Everything else stays at a setup that works. Averages over four simulated days.'));
}
