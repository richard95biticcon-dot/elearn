// The controls panel. Built from the mission file, updated in place so that
// keyboard focus never jumps while someone is working.

import { h, yes } from '../dom.js';
import { GROUPS, settingsOf, labelFor, contextLoad } from '../engine/sim.js';

const same = (a, b) => String(a) === String(b);

export function controlsPanel(mission, config, { onchange = () => {}, locked = false, only } = {}) {
  const parts = [];
  const state = { config: { ...config }, base: { ...config }, hint: null };
  const list = mission.controls.filter((c) => !only || only.includes(c.id));
  const hasLoad = list.some((c) => c.tokens);
  const loadText = h('span', { class: 'num' });
  const loadFill = h('i');

  const make = (c) => {
    const id = `ctl-${mission.id}-${c.id}`;
    const change = (value) => {
      if (locked || same(state.config[c.id], value)) return;
      state.config[c.id] = value;
      sync();
      onchange({ ...state.config }, c.id);
    };
    let input; let mark;
    if (c.kind === 'toggle') {
      const word = h('span');
      input = h('button', { type: 'button', role: 'switch', class: 'flip', disabled: locked, 'aria-labelledby': id, onclick: () => change(!state.config[c.id]) }, h('i'), word);
      mark = () => { const on = Boolean(state.config[c.id]); input.setAttribute('aria-checked', yes(on)); word.textContent = on ? 'On' : 'Off'; };
    } else {
      const values = settingsOf(c);
      const buttons = values.map((v, i) => h('button', {
        type: 'button', role: 'radio', disabled: locked,
        onclick: () => change(v),
        onkeydown: (e) => {
          const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const next = buttons[(i + step + buttons.length) % buttons.length];
          next.focus(); next.click();
        },
      }, labelFor(c, v)));
      input = h('div', { class: 'seg', role: 'radiogroup', 'aria-labelledby': id }, buttons);
      mark = () => buttons.forEach((b, i) => {
        const on = same(values[i], state.config[c.id]);
        b.setAttribute('aria-checked', yes(on));
        b.tabIndex = on || (i === 0 && !values.some((v) => same(v, state.config[c.id]))) ? 0 : -1;
      });
    }
    const box = h('div', { class: 'ctl', 'data-control': c.id },
      h('span', { class: 'ctl-name', id }, c.label), input, c.note && h('p', { class: 'ctl-note' }, c.note));
    parts.push(() => {
      mark();
      box.classList.toggle('hinted', state.hint === c.id);
      box.classList.toggle('changed', !locked && !same(state.config[c.id], state.base[c.id]));
    });
    return box;
  };

  const order = ['job', 'sources', 'reach', 'checks', 'handoffs', 'engine'];
  const groups = order.map((g) => {
    const mine = list.filter((c) => c.group === g);
    if (!mine.length) return null;
    return h('section', { class: 'group' }, h('h3', null, GROUPS[g].name), h('p', null, GROUPS[g].ask), mine.map(make));
  });

  function sync() {
    parts.forEach((fn) => fn());
    if (hasLoad) {
      const n = contextLoad(mission, state.config);
      loadText.textContent = `About ${Math.round(n * 0.75).toLocaleString('en-US')} words`;
      loadFill.style.width = `${Math.min(100, (n / 20000) * 100)}%`;
    }
  }

  const el = h('div', { class: 'controls' },
    hasLoad && h('div', { class: 'load' }, h('div', { class: 'row spread' }, h('span', null, 'It reads this much before every job'), h('b', null, loadText)), h('div', { class: 'load-bar' }, loadFill)),
    groups);
  sync();
  return {
    el,
    get config() { return { ...state.config }; },
    set(next) { state.config = { ...state.config, ...next }; sync(); onchange({ ...state.config }); },
    rebase(next) { state.base = { ...next }; sync(); },
    hint(id) {
      state.hint = id; sync();
      if (id) el.querySelector(`[data-control="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    },
  };
}

// The setup as plain text rows, for reading rather than changing.
export function setupList(mission, config, { changedFrom } = {}) {
  return h('dl', { class: 'setup' }, mission.controls.map((c) => h('div', null,
    h('dt', null, c.label),
    h('dd', null, labelFor(c, config[c.id]), changedFrom && !same(changedFrom[c.id], config[c.id]) ? h('span', { class: 'sr' }, ' (changed)') : null))));
}
