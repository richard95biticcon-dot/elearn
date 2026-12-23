// The route chart: six desks across five controls. Every programme is a route
// through it, so one drawing explains the whole catalogue.

import { h, s, yes } from '../dom.js';
import { GROUPS } from '../engine/sim.js';
import { store } from '../store.js';

export function routeChart(ix, { onpick, progress = true, links = true } = {}) {
  const cells = new Map();
  const st = store.get();
  const rows = ix.order.map((d) => {
    const desk = ix.desks[d];
    return [
      h('div', { class: 'rc-desk', 'data-desk': d }, h('b', null, desk?.name || d), h('small', null, desk?.company || '')),
      ix.controls.map((c) => {
        const m = ix.missions[`${d}-${c}`];
        const id = `${d}-${c}`;
        const done = progress && st.missions[id]?.proved;
        const begun = progress && !done && (st.missions[id]?.seen || st.missions[id]?.runs?.length);
        const el = h(links && m ? 'a' : 'div', { class: `rc-cell ${done ? 'done' : begun ? 'begun' : ''}`, href: links && m ? `#mission-${id}` : undefined, 'data-id': id, title: m ? m.line : undefined },
          s('svg', { viewBox: '0 0 24 22', width: 24, height: 22, 'aria-hidden': 'true' }, s('path', { d: 'M12 2.5L22 19.5H2z' })),
          h('span', null, m?.title || ''), done ? h('span', { class: 'sr' }, ' (proved)') : null);
        cells.set(id, el);
        return el;
      }),
    ];
  });
  const el = h('div', { class: 'rc', role: 'group', 'aria-label': 'All thirty missions, by department and by skill' },
    h('div', { class: 'rc-corner' }), ix.controls.map((c) => h('div', { class: 'rc-ctl', 'data-control': c }, h('b', null, GROUPS[c].name), h('small', null, GROUPS[c].ask))), rows);
  return {
    el,
    // Lights up a route: a list of mission ids, or null for all of them.
    show(ids) {
      const on = ids ? new Set(ids) : null;
      el.classList.toggle('routed', Boolean(on));
      cells.forEach((cell, id) => cell.classList.toggle('on', Boolean(on?.has(id))));
      onpick?.(ids);
    },
  };
}

export function missionsOf(p, ix) {
  if (p.missions) return p.missions;
  if (p.weeks) return p.weeks.flatMap((w) => w.missions);
  if (p.kind === 'skill') return ix.order.map((d) => `${d}-${p.control}`);
  if (p.kind === 'desk') return ix.controls.map((c) => `${p.desk}-${c}`);
  return [];
}
export const hoursOf = (p, ix) => {
  const m = missionsOf(p, ix).reduce((n, id) => n + (ix.missions[id]?.minutes || 35), 0);
  return Math.max(1, Math.round(m / 30) / 2);
};
export const statusOf = (p, ix) => {
  const ids = missionsOf(p, ix);
  return { total: ids.length, done: ids.filter((id) => store.mission(id).proved).length };
};
export { yes };
