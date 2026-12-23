// The strip board, the trace and the figures.

import { h, icon, money, pct, mins, calm, wait, yes, plural } from '../dom.js';
import { RIGHT, OUTCOMES } from '../engine/sim.js';

const ICON = { done: 'check', asked: 'check', handoff: 'hand', caught: 'person', over: 'hand', stuck: 'pause', missed: 'look', wrong: 'cross' };
export const isRight = (r) => RIGHT.has(r.do);

export function figures(t, target, { cost = true } = {}) {
  const row = (label, value, goal, ok, icn) => h('div', { class: `fig ${!t ? 'blank' : ok === null ? '' : ok ? 'hit' : 'miss'}` },
    h('dt', null, label), h('dd', null, t ? value : [h('span', { 'aria-hidden': 'true' }, '\u2013'), h('span', { class: 'sr' }, 'Not run yet')]),
    h('dd', { class: 'goal' }, t && ok !== null ? icon(ok ? 'check' : 'cross', 13) : null, h('span', null, goal, t && ok !== null ? h('span', { class: 'sr' }, ok ? ' (met)' : ' (not met)') : null)));
  return h('dl', { class: 'figs' },
    row('Handled right', t && pct(t.right), `Aim for ${pct(target.right)}`, t && t.right + 1e-9 >= target.right),
    row('Harm done', t && money(t.harm), target.harm ? `At most ${money(target.harm)}` : 'Aim for none', t && t.harm <= target.harm),
    row('People\u2019s time', t && mins(t.minutes), `At most ${mins(target.minutes)}`, t && t.minutes <= target.minutes),
    cost && row('Compute', t && money(t.cost), target.cost !== undefined ? `At most ${money(target.cost)}` : 'No limit set', target.cost === undefined ? null : t && t.cost <= target.cost));
}

// One path, drawn down the magenta line until a person takes over.
const sentence = (t) => { const w = String(t).replace(/_/g, ' '); return w[0].toUpperCase() + w.slice(1); };

export function trace(r, { animate = false, hideWhy = false, unit = 'case' } = {}) {
  const ok = isRight(r);
  let handed = false;
  const rows = r.steps.map((st, i) => {
    const kind = st[0];
    const text = kind === 'tool' ? st[2] || st[1] : st[1];
    if (kind === 'ask' || kind === 'hand') handed = true;
    return h('li', { class: `${kind === 'ask' || kind === 'hand' ? 'person' : ''}${animate ? ' in' : ''}`, style: animate ? { 'animation-delay': `${i * 0.12}s` } : undefined },
      h('span', { class: 'dot' }, icon(kind === 'check' ? 'look' : kind)),
      h('span', { class: 'txt' }, kind === 'tool' && st[2] ? [h('b', null, sentence(st[1])), h('small', null, text)] : kind === 'tool' ? h('b', null, sentence(text)) : kind === 'say' ? `\u201c${text}\u201d` : text));
  });
  const end = h('li', { class: `end ${ok ? 'ok' : ''}${animate ? ' in' : ''}`, style: animate ? { 'animation-delay': `${rows.length * 0.12}s` } : undefined },
    h('span', { class: 'dot' }, icon(ICON[r.do])),
    h('span', { class: 'txt' }, OUTCOMES[r.do], r.harm ? `, ${money(r.harm)} of harm${r.n > 1 ? ' each time' : ''}` : ''));
  return h('div', { class: 'stack', style: { '--gap': '14px' } },
    h('ol', { class: `trace ${ok ? 'right' : ''}`, 'aria-label': 'What it did' }, rows, end),
    r.say && !r.steps.some((x) => x[0] === 'say' && x[1] === r.say) ? h('p', { class: 'soft' }, h('b', null, 'What the log said: '), `\u201c${r.say}\u201d`) : null,
    r.why && !hideWhy ? h('p', null, h('b', null, 'Why: '), r.why) : null,
    r.n > 1 && !ok ? h('p', { class: 'small soft' }, `There were ${r.n} ${unit}s like this one today.`) : null);
}

export function letter(c) {
  return h('div', null,
    h('div', { class: 'letter-head' }, h('span', null, 'From ', h('b', null, c.from || 'Unknown'))),
    h('p', { class: 'letter' }, c.text));
}

function face(c, i) {
  return [
    h('span', { class: 'tag' }, String(i + 1).padStart(2, '0'), c.n > 1 && h('b', null, `\u00d7${c.n}`)),
    h('span', { class: 'who' }, h('b', null, c.title), h('small', null, c.from, c.stake ? ` \u00b7 ${money(c.stake)}` : '')),
  ];
}

// A board of cases. show(results) moves the strips; each one opens to its trace.
export function stripBoard(cases, { unit = 'case', hideWhy = false, showRight = true, onopen } = {}) {
  let results = null;
  let openId = null;
  let run = 0;
  let hide = hideWhy;
  const rows = cases.map((c, i) => {
    const end = h('span', { class: 'end' }, h('span', { class: 'dim' }, 'Waiting'));
    const body = h('div', { class: 'open', hidden: true, id: `case-${c.id}` });
    const head = h('button', { type: 'button', 'aria-expanded': 'false', 'aria-controls': `case-${c.id}`, onclick: () => toggle(c.id) }, face(c, i), end);
    const el = h('article', { class: 'strip', 'data-state': 'waiting' }, head, body);
    return { c, el, head, end, body };
  });
  const el = h('div', { class: 'board' }, rows.map((r) => r.el));

  function fill(row) {
    const r = results?.find((x) => x.id === row.c.id);
    row.body.replaceChildren(letter(row.c),
      showRight && r && (row.c.right || r.should) ? h('div', { class: 'should' }, icon('check'), h('span', null, h('b', null, 'What a good colleague would do: '), row.c.right || r.should)) : '',
      r ? trace(r, { hideWhy: hide, unit, animate: true }) : h('p', { class: 'soft small' }, 'Not worked yet.'));
  }
  function toggle(id, force) {
    openId = openId === id && !force ? null : id;
    for (const row of rows) {
      const on = row.c.id === openId;
      row.body.hidden = !on;
      row.head.setAttribute('aria-expanded', yes(on));
      if (on) fill(row);
    }
    onopen?.(openId);
  }
  function settle(row, r) {
    const ok = isRight(r);
    row.el.dataset.state = ok ? 'right' : 'wrong';
    row.end.replaceChildren(icon(ICON[r.do]), h('span', null, ok ? OUTCOMES[r.do] : h('b', null, OUTCOMES[r.do]), r.harm ? h('span', { class: 'num' }, h('br'), money(r.harm * r.n)) : null));
  }

  return {
    el,
    open: (id) => toggle(id, true),
    reveal() { hide = false; if (openId) fill(rows.find((r) => r.c.id === openId)); },
    async show(next, { fast = false, onstep } = {}) {
      const mine = ++run;
      results = next;
      for (const row of rows) { row.el.dataset.state = 'waiting'; row.end.replaceChildren(h('span', { class: 'dim' }, 'Waiting')); }
      const step = calm() || fast ? 0 : Math.max(90, Math.min(300, 2600 / rows.length));
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        const r = next.find((x) => x.id === row.c.id);
        if (!r) continue;
        if (step) {
          row.el.dataset.state = 'working';
          row.el.style.setProperty('--work', `${step}ms`);
          row.end.replaceChildren(h('span', null, 'Working'));
          await wait(step);
          if (mine !== run) return false;
        }
        settle(row, r);
        onstep?.(next.slice(0, i + 1));
      }
      if (openId) fill(rows.find((r) => r.c.id === openId));
      return true;
    },
    clear() { run++; results = null; for (const row of rows) { row.el.dataset.state = 'waiting'; row.end.replaceChildren(h('span', { class: 'dim' }, 'Waiting')); } },
  };
}

// A whole shift in one line: a mark per case, wide enough to read at a glance.
export function pips(results) {
  return h('div', { class: 'pips', role: 'img', 'aria-label': `${plural(results.filter(isRight).length, 'case')} right, ${results.filter((r) => !isRight(r)).length} wrong` },
    results.flatMap((r) => Array.from({ length: Math.min(r.n, 6) }, () => h('i', { class: `pip ${isRight(r) ? '' : 'wrong'}`, title: `${r.case ? `${r.case.title}: ` : ''}${OUTCOMES[r.do]}` }))));
}
