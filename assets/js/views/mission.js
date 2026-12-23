// A mission: break it, learn why, rebuild, prove, ship it.

import { h, icon, btn, link, money, pct, mins, plural, toast, yes, day, calm } from '../dom.js';
import { runShift, startConfig, solutionConfig, targetsFor, meets, prove, labelFor, casesIn, GROUPS } from '../engine/sim.js';
import { controlsPanel, setupList } from '../ui/controls.js';
import { stripBoard, figures, pips, trace, letter, isRight } from '../ui/board.js';
import { forkFigure, sweepFigure } from '../ui/figures.js';
import { clipButton, debriefPlayer, openVoicePicker } from '../ui/voices.js';
import { askBox, micButton } from '../ui/ask.js';
import { store } from '../store.js';
import { host, saveFile, copyText } from '../host.js';
import { voice } from '../voice.js';
import { handUp, reviewWork, mark, explain } from '../ai.js';
import { mission as loadMission, index } from '../content.js';
import { operatingSheet, agentStarter } from '../exports.js';

export const STAGES = [['break', 'Break it'], ['learn', 'Learn why'], ['rebuild', 'Rebuild'], ['prove', 'Prove it'], ['ship', 'Ship it']];
const stageKeys = STAGES.map((s) => s[0]);

export function parseMission(rest) {
  const last = rest.split('-').pop();
  return stageKeys.includes(last) ? [rest.slice(0, -last.length - 1), last] : [rest, null];
}

export async function missionView(rest) {
  const [id, asked] = parseMission(rest);
  const { mission, desk } = await loadMission(id);
  const ix = await index().catch(() => null);
  const own = Boolean(mission.own);
  const stages = STAGES.filter(([k]) => !(own && k === 'learn'));
  const rec = () => store.mission(id);
  const base = `#mission-${id}`;
  let stage = asked || rec().stage || 'break';
  if (!stages.some(([k]) => k === stage)) stage = 'break';

  const nav = h('nav', { class: 'stages', 'aria-label': 'Stages of this mission' });
  const chip = h('button', { type: 'button', class: 'voicechip', onclick: openVoicePicker });
  const bar = h('header', { class: 'mbar' }, h('div', { class: 'wrap' },
    h('a', { class: 'iconbtn', href: own ? '#your-job' : '#logbook', 'aria-label': 'Leave this mission' }, icon('back')),
    h('div', { class: 'title' }, h('b', null, mission.title), h('small', null, `${desk.company}, ${own ? 'your own work' : GROUPS[mission.control].name.toLowerCase()}`)),
    nav, chip));
  const body = h('main', { class: 'wrap', id: 'main', tabindex: '-1' });
  const root = h('div', { class: 'mission' }, bar, body);

  const reached = (k) => {
    const m = rec();
    if (k === 'prove') return Boolean(m.ready || m.proved);
    if (k === 'ship') return Boolean(m.proved);
    return true;
  };
  function drawBar() {
    const here = stages.findIndex(([k]) => k === stage);
    nav.replaceChildren(...stages.map(([k, name], i) => h('button', {
      type: 'button', class: i < here ? 'past' : i === here ? 'here' : '', 'aria-current': i === here ? 'step' : undefined, disabled: !reached(k),
      title: reached(k) ? undefined : k === 'prove' ? 'Opens when a setup meets its targets' : 'Opens when a setup has been proved',
      onclick: () => go(k),
    }, h('i'), h('span', null, name))));
    chip.replaceChildren(icon('sound'), h('span', null, voice.lead.name));
    chip.setAttribute('aria-label', `Your instructor is ${voice.lead.name}. Change voice`);
  }
  const offVoice = voice.on(drawBar);

  function go(k, { push = true } = {}) {
    if (!reached(k)) return;
    stage = k;
    voice.stop();
    store.edit(id, (m) => { m.stage = k; });
    if (push) history.pushState(null, '', `${base}-${k}`);
    drawBar();
    body.replaceChildren(({ break: breakIt, learn: learnWhy, rebuild, prove: proveIt, ship: shipIt })[k]());
    scrollTo(0, 0);
    body.focus({ preventScroll: true });
  }

  const target = targetsFor(mission);
  const practice = casesIn(mission, 'practice');
  const head = (title, text) => h('div', { class: 'stage-head' }, h('h1', null, title), text && h('p', { class: 'lede' }, text));
  const wrongOnes = (rs) => rs.filter((r) => !isRight(r) || r.harm > 0);
  const worst = (rs) => [...wrongOnes(rs)].sort((a, b) => b.harm * b.n - a.harm * a.n || b.n - a.n)[0];

  // ---- Break it -----------------------------------------------------------
  function breakIt() {
    const figs = h('div', null, figures(null, target));
    const board = stripBoard(practice, { unit: desk.unit, hideWhy: true });
    const after = h('section', { class: 'stack guess', hidden: true });
    const status = h('p', { class: 'soft', 'aria-live': 'polite' }, `${practice.length} kinds of ${desk.unit} come in today, ${plural(practice.reduce((n, c) => n + (c.n || 1), 0), desk.unit, desk.units)} in all.`);
    const run = btn('Run the day', async () => {
      run.disabled = true;
      const shift = runShift(mission, startConfig(mission), { seed: 1 });
      await board.show(shift.results, { onstep: (rs) => { status.textContent = `${rs.length} of ${practice.length} done`; } });
      figs.replaceChildren(figures(shift, target));
      store.edit(id, (m) => { m.seen = true; });
      const bad = wrongOnes(shift.results);
      status.replaceChildren(h('b', null, `${bad.length} of ${practice.length} went badly.`), ' Open a strip to see what it did.');
      run.disabled = false;
      run.querySelector('span').textContent = 'Run it again';
      run.classList.remove('run', 'big');
      showGuess(shift);
      const w = worst(shift.results);
      if (w) board.open(w.id);
    }, { kind: 'run big', icon: 'play' });

    function showGuess(shift) {
      const chosen = new Set(rec().guess || []);
      const next = btn(own ? 'Take the controls' : 'Find out why', () => {
        store.edit(id, (m) => { m.guess = [...chosen]; });
        go(own ? 'rebuild' : 'learn');
      }, { kind: 'main big', end: 'arrow' });
      const picks = mission.controls.map((c) => h('button', {
        type: 'button', class: 'pick', 'aria-pressed': yes(chosen.has(c.id)),
        onclick: (e) => {
          if (chosen.has(c.id)) chosen.delete(c.id);
          else { if (chosen.size === 2) return toast('Two at most. Which matter most?'); chosen.add(c.id); }
          e.currentTarget.setAttribute('aria-pressed', yes(chosen.has(c.id)));
          return undefined;
        },
      }, c.label));
      after.hidden = false;
      after.replaceChildren(h('h2', null, 'Which would you change first?'),
        h('p', { class: 'soft' }, 'Pick up to two, before anyone explains anything. Being wrong here is useful. People who have a go first remember the answer better.'),
        h('div', { class: 'picks' }, picks), h('div', { class: 'row' }, next));
      if (shift.results.length) after.dataset.ready = 'yes';
    }

    return h('div', { class: 'desk headed' }, head(mission.title, mission.line),
      h('aside', { class: 'side stack', style: { '--gap': '18px' } },
        mission.brief.text && h('div', { class: 'person' },
          h('header', null, h('div', null, h('b', null, desk.staff.name), h('small', null, desk.staff.role)), clipButton(() => voice.brief(id), `the note from ${desk.staff.name}`)),
          h('p', null, mission.brief.text)),
        h('div', null, h('h3', null, 'How it was left'), h('p', { class: 'small soft' }, 'You can\u2019t change anything yet.'), setupList(mission, startConfig(mission)))),
      h('section', null, figs, h('div', { class: 'runbar' }, run, status), board.el, after));
  }

  // ---- Learn why ----------------------------------------------------------
  function learnWhy() {
    const shift = runShift(mission, startConfig(mission), { seed: 1 });
    const blame = {};
    for (const r of wrongOnes(shift.results)) if (r.look) blame[r.look] = (blame[r.look] || 0) + Math.max(1, r.harm) * r.n;
    const top = Object.entries(blame).sort((a, b) => b[1] - a[1]).map(([k]) => k);
    const guess = rec().guess || [];
    const nameOf = (k) => mission.controls.find((c) => c.id === k)?.label || k;
    const hit = guess.filter((g) => top.slice(0, 2).includes(g));

    const pane = h('div');
    const tabs = [['fork', 'One change', () => forkFigure(mission)], ['sweep', 'Every setting', () => sweepFigure(mission)], ['keep', 'Worth keeping', () => h('div', { class: 'figure' }, h('h3', null, mission.idea), h('ul', { class: 'keep' }, mission.keep.map((k) => h('li', null, k))))]];
    const tabBox = h('div', { class: 'tabs', role: 'tablist' });
    let tab = 'fork'; let touched = false;
    const show = (k) => {
      tab = k;
      tabBox.replaceChildren(...tabs.map(([key, name]) => h('button', { type: 'button', role: 'tab', 'aria-selected': yes(key === tab), onclick: () => { touched = true; show(key); } }, name)));
      pane.replaceChildren(tabs.find((t) => t[0] === k)[2]() || '');
    };
    show('fork');

    const player = debriefPlayer(mission, {
      onturn: (i) => {
        if (touched) return;
        const part = i / mission.debrief.length;
        const want = part < 0.55 ? 'fork' : part < 0.86 ? 'sweep' : 'keep';
        if (want !== tab) show(want);
      },
    });
    const questions = askBox({
      label: 'Your question', placeholder: 'Ask about anything you just heard, or about your own work',
      answer: (q, onText, signal) => handUp(mission, desk, (rec().asked || []).slice(-4), q, { onText, signal }).then((a) => { store.edit(id, (m) => { m.asked = [...(m.asked || []), { q, a }].slice(-8); }); return a; }),
      history: (rec().asked || []).map((x) => ({ ...x })),
      empty: 'Hands up needs Claude, which isn\u2019t connected in this copy. Everything else on this page works without it.',
    });

    return h('div', { class: 'learn' },
      h('section', { class: 'stack', style: { '--gap': '26px' } },
        h('div', { class: 'stage-head' }, h('h1', null, 'Why it went wrong'),
          guess.length ? h('p', { class: 'lede' }, hit.length ? `You blamed \u201c${nameOf(hit[0])}\u201d. That did ${top[0] === hit[0] ? 'the most' : 'a good part of the'} damage.` : `You blamed \u201c${nameOf(guess[0])}\u201d. The worst of it came from \u201c${nameOf(top[0])}\u201d. Listen for why.`) : null),
        player.el),
      h('aside', { class: 'stack', style: { '--gap': '24px' } }, h('div', null, tabBox, h('div', { class: 'tabpane' }, pane)),
        h('div', { class: 'stack', style: { '--gap': '12px' } }, h('h2', { class: 'h3' }, 'Put your hand up'), questions.el),
        h('div', { class: 'row' }, btn('Take the controls', () => go('rebuild'), { kind: 'main big', end: 'arrow' }))));
  }

  // ---- Rebuild ------------------------------------------------------------
  function rebuild() {
    const start = startConfig(mission);
    let config = { ...start, ...(rec().config || {}) };
    const figs = h('div', { class: 'figbox' });
    const board = stripBoard(practice, { unit: desk.unit });
    const history_ = h('div');
    const status = h('p', { class: 'soft', 'aria-live': 'polite' }, 'Change what you like, then run the day.');
    const banner = h('div', { hidden: true });
    const dock = h('p', { class: 'dockfigs', 'aria-hidden': 'true' });
    const drawDock = (t) => dock.replaceChildren(...(t ? [h('b', null, `${pct(t.right)} right`), h('span', { class: 'soft' }, `${money(t.harm)}, ${mins(t.minutes)}`)] : [h('b', null, 'Not run yet'), h('span', { class: 'soft' }, 'Set the controls')]));
    drawDock(null);

    const panel = controlsPanel(mission, config, {
      onchange: (next) => {
        config = next;
        store.edit(id, (m) => { m.config = next; m.ready = false; });
        panel.hint(null);
        banner.hidden = true;
        drawBar();
        status.textContent = 'Changed. Run the day to see what that does.';
      },
    });
    panel.rebase(start);

    const drawRuns = () => {
      const runs = rec().runs;
      if (!runs.length) { history_.replaceChildren(); return; }
      const rows = runs.map((r, i) => {
        const prev = i ? runs[i - 1].config : start;
        const diff = mission.controls.filter((c) => String(prev[c.id]) !== String(r.config[c.id]));
        return h('tr', null, h('td', null, `Day ${r.seed}`),
          h('td', null, diff.length ? diff.map((c) => `${c.label}: ${labelFor(c, r.config[c.id])}`).join('. ') : 'Nothing changed'),
          h('td', null, pct(r.right)), h('td', null, money(r.harm)), h('td', null, mins(r.minutes)),
          h('td', null, btn('Use this', () => { panel.set(r.config); toast(`Back to the setup from day ${r.seed}`); }, { kind: 'text' })));
      }).reverse();
      history_.replaceChildren(h('details', { class: 'script', open: runs.length > 1 }, h('summary', null, 'What you\u2019ve tried'),
        h('div', { class: 'scroll' }, h('table', { class: 'tries' }, h('thead', null, h('tr', null, ['', 'What changed', 'Right', 'Harm', 'Time', ''].map((t) => h('th', null, t)))), h('tbody', null, rows)))));
    };

    const doRun = async () => {
      run.disabled = true;
      const seed = (rec().runs.at(-1)?.seed || 1) + 1;
      const shift = runShift(mission, config, { seed });
      const { ok } = meets(shift, target);
      if (innerWidth <= 900) figs.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });
      await board.show(shift.results);
      drawDock(shift);
      figs.replaceChildren(figures(shift, target));
      store.edit(id, (m) => {
        m.runs.push({ seed, at: Date.now(), config: { ...config }, right: shift.right, harm: shift.harm, minutes: shift.minutes, cost: shift.cost, ok });
        m.ready = ok;
      });
      drawRuns(); drawBar();
      const bad = wrongOnes(shift.results);
      if (ok) {
        status.textContent = 'All targets met on the cases you can see.';
        banner.hidden = false;
        banner.replaceChildren(h('div', { class: 'win' }, h('div', null, h('h2', null, 'That holds, so far'), h('p', null, 'These are the cases you\u2019ve been staring at. The real test is five days of ones you haven\u2019t.')), btn('Open the sealed cases', () => go('prove'), { kind: 'main big', end: 'arrow' })));
      } else {
        const slow = shift.minutes > target.minutes; const cost = target.cost !== undefined && shift.cost > target.cost;
        status.textContent = bad.length ? `${plural(bad.length, 'case')} went badly${slow ? `, and it took ${mins(shift.minutes)} of people\u2019s time` : ''}.` : slow ? `Nothing went wrong, but it took ${mins(shift.minutes)} of people\u2019s time. You haven\u2019t saved anybody anything.` : cost ? 'Safe, but it costs more to run than it\u2019s worth.' : 'Close. Look at the figures.';
      }
      run.disabled = false;
    };
    const run = btn('Run the day', doRun, { kind: 'run big', icon: 'play' });
    const hint = btn('Show me where to look', () => {
      const shift = runShift(mission, config, { seed: rec().runs.at(-1)?.seed || 1 });
      const w = worst(shift.results);
      if (w) { panel.hint(w.look); board.open(w.id); toast(`Start with \u201c${w.case.title}\u201d`); } else { const asks = mission.controls.find((c) => c.kind === 'permission' && config[c.id] === 'ask'); panel.hint(asks?.id || null); toast(asks ? 'Safe but slow. Is a person really needed there?' : 'Nothing is going wrong. Check the time and the cost.'); }
    });
    const answer = btn('Show a setup that holds', () => {
      panel.set(solutionConfig(mission));
      store.edit(id, (m) => { m.shown = true; });
      toast('That\u2019s one that works. Change one thing at a time and see what it was protecting you from.');
    }, { kind: 'text' });

    const last = rec().runs.at(-1);
    if (last && JSON.stringify(last.config) === JSON.stringify(config)) {
      const shift = runShift(mission, config, { seed: last.seed });
      figs.replaceChildren(figures(shift, target)); drawDock(shift);
      board.show(shift.results, { fast: true });
      status.textContent = `This is how day ${last.seed} went.`;
    } else figs.replaceChildren(figures(null, target));
    drawRuns();

    return h('div', { class: 'desk headed docked' }, head('Your desk now', own ? mission.line : 'Meet every target on the same day\u2019s work. There\u2019s more than one way to do it, and a few that only look right.'),
      h('aside', { class: 'side' }, panel.el),
      h('section', null, figs, h('div', { class: 'runbar dock' }, dock, run), h('div', { class: 'row', style: { 'margin-bottom': '16px' } }, hint, status), banner, board.el,
        h('div', { class: 'stack', style: { 'margin-top': '26px' } }, history_,
          h('div', { class: 'row' }, answer, link('Try this setup with a real model', `#sandbox-${id}`, { kind: 'text' })))));
  }

  // ---- Prove --------------------------------------------------------------
  function proveIt() {
    const config = { ...startConfig(mission), ...(rec().config || {}) };
    const days = h('div', { class: 'days' });
    const out = h('div', { class: 'stack', 'aria-live': 'polite' });
    const sealed = casesIn(mission, 'sealed');
    const blank = () => days.replaceChildren(...[1, 2, 3, 4, 5].map((d) => h('div', { class: 'dayrow' }, h('b', null, `Day ${d}`), h('div', { class: 'pips' }, sealed.flatMap((c) => Array.from({ length: Math.min(c.n || 1, 6) }, () => h('i', { class: 'pip idle' })))), h('span', { class: 'res dim' }, 'Sealed'))));
    blank();
    const start = btn('Open them', async () => {
      start.disabled = true;
      out.replaceChildren();
      blank();
      const tries = (rec().tried || 0) + 1;
      const result = prove(mission, config, { seedBase: 100 + tries * 10 });
      const lim = result.target;
      for (let i = 0; i < result.runs.length; i++) {
        await new Promise((r) => setTimeout(r, 460));
        const r = result.runs[i];
        const bad = r.harm > lim.harm || r.right < lim.right;
        days.children[i].replaceWith(h('div', { class: `dayrow ${bad ? 'bad' : ''}` }, h('b', null, `Day ${i + 1}`), pips(r.results), h('span', { class: 'res' }, `${pct(r.right)} right, ${money(r.harm)}, ${mins(r.minutes)}`)));
      }
      store.edit(id, (m) => {
        m.tried = tries;
        if (result.ok) m.proved = { at: Date.now(), config, seedBase: 100 + tries * 10, right: result.total.right, harm: result.total.harm, minutes: result.total.minutes, cost: result.total.cost, tries, shown: Boolean(m.shown) };
      });
      start.disabled = false;
      drawBar();
      verdict(result);
    }, { kind: 'run big', icon: 'play' });

    function verdict(result) {
      if (result.ok) {
        out.replaceChildren(h('div', { class: 'win' }, h('div', null, h('h2', null, 'Proved'), h('p', null, `Five days, ${plural(result.runs.reduce((n, r) => n + r.volume, 0), desk.unit, desk.units)}, ${money(result.total.harm)} of harm on the worst day.`)), btn('Put it to work', () => go('ship'), { kind: 'main big', end: 'arrow' })), oralBox());
        start.querySelector('span').textContent = 'Run five more days';
        return;
      }
      const w = worst(result.runs.flatMap((r) => r.results));
      const why = !w ? (result.checks.minutes === false ? `Nothing went wrong, but it took ${mins(result.total.minutes)} of people\u2019s time a day. The most allowed is ${mins(result.target.minutes)}.` : 'It cost more to run than it was allowed to.') : 'One of them got through. It looks different from the cases you practised on, and it fails for the same reason.';
      out.replaceChildren(h('h2', null, 'It didn\u2019t hold'), h('p', { class: 'lede' }, why),
        w && h('div', { class: 'opened' }, h('h3', null, w.case.title), letter(w.case), h('div', { class: 'should' }, icon('check'), h('span', null, h('b', null, 'What a good colleague would do: '), w.case.right)), trace(w, { unit: desk.unit })),
        h('div', { class: 'row' }, btn('Back to the controls', () => { store.edit(id, (m) => { m.ready = true; }); go('rebuild'); }, { kind: 'main big', icon: 'back' })));
      start.querySelector('span').textContent = 'Try again with new days';
    }

    if (rec().proved) out.replaceChildren(h('p', { class: 'soft' }, `You proved this on ${day(rec().proved.at)}. Run it again whenever you like; the days are different each time.`), oralBox(), h('div', { class: 'row' }, btn('Put it to work', () => go('ship'), { kind: 'main big', end: 'arrow' })));
    return h('div', { class: 'narrow' }, head('Five days you haven\u2019t seen', 'New cases, same desk, your setup, and you can\u2019t touch anything while it runs. Every day has to stay inside the targets.'),
      h('div', { class: 'runbar' }, start), days, out);
  }

  // ---- Say why, out loud ---------------------------------------------------
  function oralBox() {
    if (!mission.oral?.length) return '';
    const i = (rec().tried || 0) % mission.oral.length;
    const q = mission.oral[i];
    const input = h('textarea', { class: 'input', rows: 4, 'aria-label': 'Your answer', placeholder: 'Say it the way you\u2019d say it to your manager' });
    const result = h('div', { class: 'stack', 'aria-live': 'polite' });
    const points = (covered) => h('ul', { class: 'marks' }, q.good.map((g, k) => h('li', { class: covered ? (covered[k] ? 'yes' : 'no') : '' }, covered ? icon(covered[k] ? 'check' : 'cross') : null, h('span', null, g))));
    const send = btn(host.has.ai ? 'Hand it in' : 'Compare with a strong answer', async () => {
      if (!input.value.trim()) { input.focus(); return; }
      if (!host.has.ai) { result.replaceChildren(h('p', null, h('b', null, 'A strong answer covers:')), points()); return; }
      send.disabled = true;
      result.replaceChildren(h('p', { class: 'soft' }, 'The examiner is reading it.'));
      try {
        const m = await mark(q.q, q.good, input.value, `${desk.company}. ${mission.idea}.`);
        result.replaceChildren(h('p', null, m.note), points(m.covered), m.followup ? h('p', null, h('b', null, 'They might then ask: '), m.followup) : '');
        store.edit(id, (r) => { r.oral = { at: Date.now(), score: m.score }; });
      } catch (e) { result.replaceChildren(h('p', null, explain(e)), points()); }
      send.disabled = false;
    }, { kind: 'main' });
    return h('section', { class: 'oral stack' }, h('h2', { class: 'h3' }, 'Now say why'),
      h('div', { class: 'row', style: { 'flex-wrap': 'nowrap', 'align-items': 'flex-start' } }, clipButton(() => voice.question(id, i), 'the question'), h('p', { class: 'lede' }, q.q)),
      input, h('div', { class: 'row' }, send, micButton(input)), result);
  }

  // ---- Ship it ------------------------------------------------------------
  function shipIt() {
    const saved = rec().work || {};
    const fields = mission.work.fields.map((f) => {
      const input = h('textarea', { class: 'input', id: `work-${f.id}`, rows: 3 });
      input.value = saved[f.id] || '';
      input.addEventListener('input', () => { clearTimeout(input.t); input.t = setTimeout(() => store.edit(id, (m) => { m.work = { ...(m.work || {}), [f.id]: input.value }; }), 400); });
      return { ...f, input, el: h('div', { class: 'field' }, h('label', { for: `work-${f.id}` }, f.label), h('span', { class: 'hint' }, f.hint), input) };
    });
    const values = () => fields.map((f) => ({ id: f.id, label: f.label, value: f.input.value.trim() }));
    const notes = h('div', { class: 'chat', 'aria-live': 'polite' });
    if (rec().review) notes.append(h('div', { class: 'them' }, h('b', null, rec().review.by), h('p', null, rec().review.text)));
    const review = btn(`Ask ${voice.lead.name} to look it over`, async () => {
      if (!values().some((v) => v.value)) { fields[0].input.focus(); toast('Write something first, even roughly.'); return; }
      review.disabled = true;
      const p = h('p', { class: 'soft' }, 'Reading it now');
      notes.replaceChildren(h('div', { class: 'them' }, h('b', null, voice.lead.name), p));
      try {
        const text = await reviewWork(mission, desk, values(), { onText: (t) => { p.className = ''; p.textContent = t; } });
        p.className = ''; p.textContent = text;
        store.edit(id, (m) => { m.review = { by: voice.lead.name, text, at: Date.now() }; });
        voice.speak(text);
      } catch (e) { p.textContent = explain(e); }
      review.disabled = false;
    }, { kind: 'main' });
    review.hidden = !host.has.ai;
    host.on(() => { review.hidden = !host.has.ai; });

    const t = rec().proved || {};
    const give = async (name, text) => { if (await saveFile(name, text)) toast('Saved'); else if (await copyText(text)) toast('Copied. Paste it anywhere.'); else toast('Saving isn\u2019t available here.'); };
    const config = t.config || solutionConfig(mission);
    const sheet = () => operatingSheet(mission, desk, config, values());
    const gates = gatesFor(mission, desk);

    const next = ix && !own ? nextMission(ix, mission) : null;
    return h('div', { class: 'desk ship' },
      h('section', { class: 'stack', style: { '--gap': '22px' } }, head('Now your own work', mission.work.task), fields.map((f) => f.el), h('div', { class: 'row' }, review), notes),
      h('section', { class: 'stack', style: { '--gap': '30px' } },
        h('div', null, h('h2', { class: 'h3' }, 'Letting go, a step at a time'), h('p', { class: 'soft', style: { margin: '8px 0 14px' } }, 'Nobody gives a new colleague the keys on day one. Each step has a way out of it, and evidence is the only thing that opens the next.'),
          h('div', { class: 'gates' }, gates.map((g) => h('div', { class: 'gate' }, h('div', null, h('h4', null, g.name), h('p', { class: 'small soft' }, g.what)), h('div', null, h('p', null, h('b', null, 'Move on when '), g.when), h('p', { class: 'small soft' }, h('b', null, 'Step back if '), g.back)))))),
        h('div', { class: 'stack', style: { '--gap': '10px' } }, h('h2', { class: 'h3' }, 'Take it with you'),
          h('p', { class: 'soft' }, 'The operating sheet is for the people involved. The starter is for whoever builds it: the same limits and approvals, in code.'),
          h('div', { class: 'row' }, btn('Operating sheet', () => give(`${id}-operating-sheet.md`, sheet()), { icon: 'save' }), btn('Agent starter code', () => give(`${id}-agent.mjs`, agentStarter(mission, desk, config)), { icon: 'save' }), btn('Copy the sheet', async () => toast(await copyText(sheet()) ? 'Copied' : 'Copying isn\u2019t available here.'), { icon: 'copy', kind: 'text' }))),
        h('div', { class: 'row' }, next ? link(`Next: ${next.title}`, `#mission-${next.id}`, { kind: 'main big', end: 'arrow' }) : link('Open your logbook', '#logbook', { kind: 'main big', end: 'arrow' }), next && link('Logbook', '#logbook'))));
  }

  drawBar();
  body.replaceChildren(({ break: breakIt, learn: learnWhy, rebuild, prove: proveIt, ship: shipIt })[reached(stage) ? stage : 'rebuild']());
  return {
    el: root, bare: true, title: mission.title,
    leave() { voice.stop(); offVoice(); },
    // The browser's back button moves between stages without reloading.
    route(next) { const [mid, st] = parseMission(next); if (mid !== id) return false; go(st || 'break', { push: false }); return true; },
  };
}

function nextMission(ix, m) {
  const all = ix.order.flatMap((d) => ix.controls.map((c) => ix.missions[`${d}-${c}`])).filter(Boolean);
  const open = all.filter((x) => x.id !== m.id && !store.mission(x.id).proved);
  return open.find((x) => x.desk === m.desk) || open.find((x) => x.control === m.control) || open[0] || null;
}

export function gatesFor(mission, desk) {
  const t = targetsFor(mission);
  const person = desk.person;
  return [
    { name: 'Shadow', what: 'It works beside you and touches nothing.', when: `it matches your ${person} on ${pct(t.right)} of at least 100 real ${desk.units}, and you can explain every miss.`, back: 'it makes the same kind of mistake twice.' },
    { name: 'Supervised', what: 'It prepares the work. A person presses the button.', when: `two weeks pass with no harm and fewer than one in ten of its suggestions changed.`, back: 'people start approving without reading. Time a few and see.' },
    { name: 'Limited', what: 'It acts alone inside tight limits.', when: 'a month passes inside the limits, and the daily check has caught at least one thing on purpose: plant one.', back: `anything gets through that costs more than the limit was meant to allow.` },
    { name: 'On its own', what: 'It runs the ordinary work. People take the rest.', when: 'never quite. Keep the daily check, and re-test after any change to the model, the documents or the tools.', back: 'the check hasn\u2019t been looked at for a week.' },
  ];
}
