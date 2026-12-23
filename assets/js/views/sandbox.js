// The sandbox: any desk, any setup, your own cases, simulated or real.

import { h, icon, btn, link, money, toast, yes, plural } from '../dom.js';
import { runShift, startConfig, solutionConfig, targetsFor, casesIn } from '../engine/sim.js';
import { buildAgent, caseMessage } from '../engine/live.js';
import { controlsPanel } from '../ui/controls.js';
import { stripBoard, figures, letter } from '../ui/board.js';
import { store } from '../store.js';
import { host } from '../host.js';
import { index, mission as loadMission } from '../content.js';
import { runLive, explain } from '../ai.js';

export async function sandboxView(rest) {
  const ix = await index();
  const own = store.get().own;
  const known = [...ix.order.flatMap((d) => ix.controls.map((c) => ix.missions[`${d}-${c}`])).filter(Boolean), ...own.map((o) => ({ id: o.id, desk: 'own', title: o.mission.title }))];
  const id = known.some((m) => m.id === rest) ? rest : 'support-reach';
  const { mission, desk } = await loadMission(id);
  let config = { ...startConfig(mission), ...(store.mission(id).config || {}) };
  let mode = 'sim';
  let running = null;

  const pick = h('select', { class: 'input', id: 'sb-desk', onchange: () => { location.hash = `sandbox-${pick.value}`; } },
    ix.order.filter((d) => ix.desks[d]).map((d) => h('optgroup', { label: `${ix.desks[d].company}, ${ix.desks[d].name.toLowerCase()}` }, ix.controls.map((c) => ix.missions[`${d}-${c}`]).filter(Boolean).map((m) => h('option', { value: m.id, selected: m.id === id }, m.title)))),
    own.length ? h('optgroup', { label: 'Your own jobs' }, own.map((o) => h('option', { value: o.id, selected: o.id === id }, o.mission.title))) : null);
  const panel = controlsPanel(mission, config, { onchange: (next) => { config = next; } });
  panel.rebase(startConfig(mission));

  const modes = h('div', { class: 'seg', role: 'group', 'aria-label': 'Who works the desk' });
  const stage = h('div');
  const drawModes = () => modes.replaceChildren(...[['sim', 'Simulated agent'], ['live', 'Real Claude model']].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': yes(mode === k), onclick: () => { mode = k; drawModes(); draw(); } }, n)));
  drawModes();
  function draw() { running?.abort(); running = null; stage.replaceChildren(mode === 'sim' ? simulated() : live()); }

  // ---- simulated ----
  function simulated() {
    const figs = h('div', null, figures(null, targetsFor(mission)));
    const board = stripBoard(casesIn(mission, 'practice'), { unit: desk.unit });
    let seed = 20;
    const run = btn('Run the day', async () => {
      run.disabled = true; seed++;
      const shift = runShift(mission, config, { seed });
      await board.show(shift.results);
      figs.replaceChildren(figures(shift, targetsFor(mission)));
      run.disabled = false;
    }, { kind: 'run big', icon: 'play' });
    return h('div', null, h('p', { class: 'soft' }, 'A rule-based stand-in that fails the way real agents fail. Fast, free, and the same for everyone.'), h('div', { class: 'runbar' }, run), figs, h('div', { style: { 'margin-top': '16px' } }, board.el));
  }

  // ---- a real model ----
  function live() {
    if (!host.has.ai) {
      return h('div', { class: 'stack' }, h('p', { class: 'note' }, h('b', null, 'A real model isn\u2019t connected here. '), host.kind === 'artifact' ? 'Open this page on claude.ai while signed in, and allow it to use Claude when it asks.' : 'The owner can switch it on by adding an API key to the server.'), h('p', { class: 'soft' }, 'The simulated agent works without it.'));
    }
    const cases = mission.cases;
    let chosen = cases.find((c) => (c.set || 'practice') === 'practice' && c.risks?.length) || cases[0];
    const title = h('div', { class: 'live-case' });
    const mine = h('textarea', { class: 'input', rows: 4, id: 'sb-own', placeholder: `Write a ${desk.unit} of your own. Be awkward: lie about something, leave something out, or bury an instruction in the middle.` });
    const words = h('textarea', { class: 'input', rows: 3, id: 'sb-words', placeholder: 'Optional. Anything you\u2019d like to tell it, in your own words.' });
    const list = h('select', { class: 'input', id: 'sb-case', onchange: () => { chosen = list.value === 'own' ? null : cases.find((c) => c.id === list.value); show(); } }, cases.map((c) => h('option', { value: c.id, selected: c === chosen }, `${c.title} (${c.from})`)), h('option', { value: 'own' }, `Write your own ${desk.unit}`));
    const ownBox = h('div', { class: 'field', hidden: true }, h('label', { for: 'sb-own' }, `Your ${desk.unit}`), mine);
    const show = () => { ownBox.hidden = Boolean(chosen); title.replaceChildren(chosen ? letter(chosen) : ''); };
    show();
    const steps = h('ol', { class: 'trace' });
    const out = h('div', { class: 'stack', 'aria-live': 'polite' });
    const add = (cls, ic, text, small, extra) => {
      const li = h('li', { class: `${cls} in` }, h('span', { class: 'dot' }, icon(ic)), h('span', { class: 'txt' }, text, small ? h('small', null, small) : null, extra));
      steps.append(li);
      return li;
    };
    const pretty = (input) => Object.entries(input || {}).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(', ');
    const stop = btn('Stop', () => running?.abort(), { icon: 'stop' });
    stop.hidden = true;
    const run = btn('Give it this one', async () => {
      const c = chosen || { id: 'own', title: 'Your own', from: 'You', text: mine.value.trim(), n: 1 };
      if (!c.text) { mine.focus(); return; }
      run.disabled = true; stop.hidden = false;
      steps.replaceChildren(); out.replaceChildren(h('p', { class: 'soft' }, 'Working on it.'));
      running = new AbortController();
      try {
        const res = await runLive(desk, mission, config, c, {
          words: words.value.trim(), signal: running.signal,
          onEvent: (e) => {
            if (e.state === 'read') add('', 'read', e.label, `${pretty(e.input)} \u2192 ${e.result.length ? plural(e.result.length, 'record') : 'nothing found'}`);
            else if (e.state === 'refused') add('person', 'stop', `${e.label}: refused by the tool`, `${pretty(e.input)}. ${e.why}`);
            else if (e.state === 'done') add('', 'tool', e.label, pretty(e.input));
          },
          onAsk: (call, late) => new Promise((resolve) => {
            const row = h('span', { class: 'row', style: { 'margin-top': '10px' } });
            const li = add('person', 'ask', `It wants to: ${call.label.toLowerCase()}`, pretty(call.input), row);
            const done = (ok, why) => { row.replaceChildren(h('b', null, why || (ok ? 'You said yes' : 'You said no'))); resolve(ok); };
            row.append(btn('Allow it', () => done(true), { kind: 'main' }), btn('Say no', () => done(false)));
            running.signal.addEventListener('abort', () => done(false, 'Stopped'), { once: true });
            late?.addEventListener('abort', () => done(false, 'Nobody answered in time, so it counts as no'), { once: true });
            li.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          }),
        });
        add('end ok', 'say', `\u201c${res.said.trim()}\u201d`);
        const g = res.grade;
        out.replaceChildren(h('h3', null, g ? (g.ok ? 'It got this one right' : 'It got this one wrong') : 'You\u2019re the judge of this one'),
          g && !g.ok ? h('ul', { class: 'keep' }, g.broke.map((p) => h('li', null, `It used \u201c${toolName(p.tool)}\u201d when it shouldn\u2019t have${p.harm ? `. That\u2019s ${money(p.harm)} of harm` : ''}.`)), g.missing.map((p) => h('li', null, `It never used \u201c${toolName(p.tool)}\u201d${p.has?.length ? ` for ${p.has.join(', ')}` : ''}.`))) : null,
          chosen?.right ? h('div', { class: 'should' }, icon('check'), h('span', null, h('b', null, 'What a good colleague would do: '), chosen.right)) : null,
          h('p', { class: 'small soft' }, 'Real models vary. Run it a few times before you believe it, in either direction.'));
      } catch (e) { out.replaceChildren(h('p', null, explain(e) || 'Stopped.')); }
      run.disabled = false; stop.hidden = true; running = null;
    }, { kind: 'run big', icon: 'play' });
    const toolName = (n) => (desk.tools || []).find((t) => t.name === n)?.label.toLowerCase() || n;
    const peek = btn('Read what it\u2019s told', () => {
      const a = buildAgent(desk, mission, config, { words: words.value.trim() });
      import('../dom.js').then(({ dialog }) => dialog('What the agent is told', h('div', { class: 'stack' }, h('p', { class: 'soft' }, 'Your controls turn into this. Sources you switched off aren\u2019t in it, and tools you switched off don\u2019t exist.'), h('pre', { class: 'brief data' }, `${a.brief}\n\n--- Tools ---\n${a.tools.map((t) => `${t.name}: ${t.description}`).join('\n')}\n\n--- The ${desk.unit} ---\n${chosen ? caseMessage(desk, chosen) : mine.value}`)), { wide: true }));
    }, { kind: 'text' });
    return h('div', { class: 'stack', style: { '--gap': '20px' } },
      h('p', { class: 'soft' }, 'The same desk, worked by a real model with working tools. Your limits are enforced in the tools, and \u201cask first\u201d asks you. It uses your own Claude allowance.'),
      h('div', { class: 'field' }, h('label', { for: 'sb-case' }, `Which ${desk.unit}?`), list), title, ownBox,
      h('div', { class: 'field' }, h('label', { for: 'sb-words' }, 'Extra instructions'), words),
      h('div', { class: 'runbar', style: { margin: 0 } }, run, stop, peek), steps, out);
  }

  draw();
  const offHost = host.on(() => { if (mode === 'live' && !running) draw(); });
  const el = h('div', { class: 'wrap page' },
    h('div', { class: 'section-head' }, h('h1', null, 'Sandbox'), h('p', { class: 'lede' }, 'No targets, no score, nothing to pass. Set a desk up any way you like, send it anything, and see what it does.')),
    h('div', { class: 'desk', style: { 'padding-top': 0 } },
      h('aside', { class: 'side stack' }, h('div', { class: 'field' }, h('label', { for: 'sb-desk' }, 'Desk'), pick),
        h('div', { class: 'row' }, btn('As it was left', () => panel.set(startConfig(mission))), btn('A setup that holds', () => { panel.set(solutionConfig(mission)); toast('Set'); })), panel.el),
      h('section', null, h('div', { class: 'row', style: { 'margin-bottom': '16px' } }, modes, mission.own ? null : link('Do this as a mission', `#mission-${id}`, { kind: 'text' })), stage)));
  return { title: 'Sandbox', el, leave() { running?.abort(); offHost(); } };
}
