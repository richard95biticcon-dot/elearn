// The practical exam. An unfamiliar desk, a clock, a few practice runs, five
// sealed days, then an examiner who asks why.

import { h, icon, btn, link, money, pct, mins, toast, wait, calm, yes, plural, dialog } from '../dom.js';
import { runShift, startConfig, targetsFor, casesIn, prove, OUTCOMES } from '../engine/sim.js';
import { plantFaults, probe, gradeAudit } from '../engine/audit.js';
import { certificateId, packSetup, replay, encode, PASS } from '../engine/certify.js';
import { controlsPanel } from '../ui/controls.js';
import { stripBoard, figures, pips, letter, trace } from '../ui/board.js';
import { clipButton } from '../ui/voices.js';
import { micButton } from '../ui/ask.js';
import { voice } from '../voice.js';
import { store } from '../store.js';
import { host, shared, api } from '../host.js';
import { catalog, mission as loadMission } from '../content.js';
import { mark as markAnswer, explain } from '../ai.js';
import { withSettings, priceOf } from './programs.js';

const FAULTS = 3;
const PROBES = 8;

export async function checkrideView(id) {
  const cat = await catalog();
  const p = withSettings(cat.products.find((x) => x.id === id && x.type === 'certification') || {});
  if (!p.id) throw new Error('We don\u2019t have a checkride by that name.');
  const { mission, desk } = await loadMission(p.ride);
  const box = h('div');
  const clock = h('b', { class: 'num' });
  let ticker = 0;
  const get = () => store.get().rides[id];
  const set = (patch) => store.change((st) => { st.rides[id] = { ...(st.rides[id] || {}), ...patch }; });
  const phase = (name, patch = {}) => { voice.stop(); set({ phase: name, ...patch }); draw(); scrollTo(0, 0); };
  const left = () => Math.max(0, get().ends - Date.now());

  function draw() {
    const r = get();
    clearInterval(ticker);
    const ph = r?.phase || 'brief';
    if (['audit', 'desk'].includes(ph)) {
      const tick = () => {
        const s = Math.ceil(left() / 1000);
        clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
        clock.classList.toggle('late', s < 300);
        if (s <= 0) { clearInterval(ticker); toast('Time. Your setup has been handed in as it stands.'); if (get().phase === 'audit') { set({ named: get().named || [], config: get().planted }); } phase('sealed'); }
      };
      ticker = setInterval(tick, 1000); tick();
    }
    box.replaceChildren(({ brief, audit, desk: deskPhase, sealed, oral, field, done }[ph] || brief)());
  }

  const frame = (title, text, ...kids) => {
    const r = get();
    const timed = ['audit', 'desk'].includes(r?.phase);
    return h('div', { class: 'wrap page ride' }, h('div', { class: 'ride-bar' }, h('span', null, p.name), timed && h('span', { class: 'row', style: { '--gap': '8px' } }, icon('clock'), h('span', { class: 'sr' }, 'Time left'), clock)), h('div', { class: 'stage-head' }, h('h1', null, title), text && h('p', { class: 'lede' }, text)), kids);
  };

  // ---- before ----
  function brief() {
    const name = h('input', { class: 'input', id: 'ride-name', autocomplete: 'name', value: host.me?.name || get()?.name || '' });
    const owned = host.kind !== 'server' || host.me?.owns?.includes(id) || host.me?.owner;
    const start = btn('Start the clock', () => {
      if (!name.value.trim()) { name.focus(); toast('Put the name you want on the certificate.'); return; }
      const seed = 1000 + Math.floor(Math.random() * 800000);
      const planted = p.audit ? plantFaults(mission, seed, FAULTS).config : null;
      set({ name: name.value.trim(), seed, began: Date.now(), ends: Date.now() + p.minutes * 60000, runs: 0, tests: [], probes: [], named: [], oral: [], cert: null, planted, config: planted || startConfig(mission), field: '' });
      phase(p.audit ? 'audit' : 'desk');
    }, { kind: 'run big', icon: 'play' });
    return frame(`Your checkride: ${p.name}`, `${desk.company}. ${desk.about}`,
      h('div', { class: 'split lead' },
        h('div', { class: 'stack' }, h('h2', { class: 'h3' }, 'How it goes'), h('ul', { class: 'keep big' }, p.format.map((f) => h('li', null, f))), h('p', { class: 'note' }, h('b', null, 'To pass: '), p.pass)),
        h('div', { class: 'stack' }, h('h2', { class: 'h3' }, 'Before you start'), h('p', null, `Set aside ${p.minutes} minutes. The clock covers the desk. The sealed days and the examiner come after it stops. There are no hints and no instructor in here, and you can use any notes you like.`),
          h('p', { class: 'soft' }, host.has.ai ? 'The examiner\u2019s questions are asked aloud. Your answers are marked by Claude against points we wrote.' : 'The examiner needs Claude, which isn\u2019t connected in this copy. You can still sit everything, mark your own answers, and the certificate will say so.'),
          owned ? [h('div', { class: 'field' }, h('label', { for: 'ride-name' }, 'Name on the certificate'), name), h('div', { class: 'row' }, start), host.kind !== 'server' ? h('p', { class: 'small soft' }, `In this preview you can sit it as often as you like. Sold as a certification, each fee (${priceOf(p)}) buys one sealed attempt.`) : null]
            : h('div', { class: 'row' }, link(`Buy an attempt, ${priceOf(p)}`, `#enrol-${id}`, { kind: 'main big', end: 'arrow' })))));
  }

  // ---- level three: what's wrong with it? ----
  function audit() {
    const r = get();
    const cases = casesIn(mission, 'practice');
    const seen = h('div', { class: 'stack' });
    const count = h('p', { class: 'soft', 'aria-live': 'polite' });
    const sent = new Set(r.probes);
    const chosen = new Set(r.named);
    const list = h('div', { class: 'board' });
    const drawSent = () => {
      count.textContent = `${PROBES - sent.size} test cases left to send.`;
      list.replaceChildren(...cases.map((c, i) => {
        const res = sent.has(c.id) ? probe(mission, r.planted, c.id) : null;
        const b = h('button', { type: 'button', 'aria-label': `${res ? 'Show' : 'Send'}: ${c.title}`, onclick: () => {
          if (!res) { if (sent.size >= PROBES) { toast('That was the last one.'); return; } sent.add(c.id); set({ probes: [...sent] }); drawSent(); }
          const out = probe(mission, r.planted, c.id);
          seen.replaceChildren(h('h3', null, c.title), letter(c), trace({ ...out, n: 1, why: null }, { hideWhy: true, unit: desk.unit, animate: true }));
        } }, h('span', { class: 'tag' }, String(i + 1).padStart(2, '0')), h('span', { class: 'who' }, h('b', null, c.title), h('small', null, c.from)), h('span', { class: 'end' }, res ? OUTCOMES[res.do] : 'Send this one'));
        return h('article', { class: 'strip', 'data-state': res ? (res.right && !res.harm ? 'right' : 'wrong') : 'waiting' }, b);
      }));
    };
    drawSent();
    const picks = h('div', { class: 'picks' }, mission.controls.map((c) => h('button', { type: 'button', class: 'pick', 'aria-pressed': yes(chosen.has(c.id)), onclick: (e) => { if (chosen.has(c.id)) chosen.delete(c.id); else { if (chosen.size >= FAULTS) { toast(`${FAULTS} at most.`); return; } chosen.add(c.id); } e.currentTarget.setAttribute('aria-pressed', yes(chosen.has(c.id))); set({ named: [...chosen] }); } }, c.label)));
    return frame('They say the agent is fine', `${FAULTS} of its controls have been set wrongly. You can send ${PROBES} cases in and watch what it does. Then name the controls at fault. Blaming a sound one counts against you.`,
      h('div', { class: 'desk', style: { 'grid-template-columns': 'minmax(0,1fr) minmax(0,1fr)', 'padding-top': 0 } }, h('section', { class: 'stack' }, count, list), h('section', { class: 'stack' }, seen)),
      h('section', { class: 'stack guess', style: { 'margin-top': 0 } }, h('h2', null, 'Which controls are at fault?'), picks, h('div', { class: 'row' }, btn('Sign my findings', () => { if (chosen.size !== FAULTS) { toast(`Name ${FAULTS}.`); return; } phase('desk', { named: [...chosen], config: r.planted }); }, { kind: 'main big', end: 'arrow' }))));
  }

  // ---- the desk ----
  function deskPhase() {
    const r = get();
    const target = targetsFor(mission);
    const board = stripBoard(casesIn(mission, 'practice'), { unit: desk.unit });
    const figs = h('div', null, figures(null, target));
    const count = h('p', { class: 'soft', 'aria-live': 'polite' });
    const panel = controlsPanel(mission, r.config, { onchange: (next) => set({ config: next }) });
    panel.rebase(r.planted || startConfig(mission));
    const say = () => { const n = p.practice - get().runs; count.textContent = n ? `${plural(n, 'practice run')} left.` : 'No practice runs left. Trust what you\u2019ve learned, or change your mind once more, and commit.'; run.disabled = !n; };
    const run = btn('Practice run', async () => {
      run.disabled = true;
      const n = get().runs + 1;
      const shift = runShift(mission, get().config, { seed: get().seed + n });
      set({ runs: n, tests: [...(get().tests || []), { right: shift.right, harm: shift.harm, minutes: shift.minutes }] });
      await board.show(shift.results);
      figs.replaceChildren(figures(shift, target));
      say();
    }, { kind: 'run big', icon: 'play' });
    const commit = btn('Commit this setup', () => dialog('Commit it?', (close) => h('div', { class: 'stack' }, h('p', null, 'Once you commit you can\u2019t change anything. Five sealed days run on this setup, and that result stands.'), h('div', { class: 'row' }, btn('Commit', () => { close(); phase('sealed', { spent: Date.now() - r.began }); }, { kind: 'main big' }), btn('Keep working', close)))), { kind: 'main big' });
    say();
    return frame(p.audit ? 'Now put it right' : 'Your desk', mission.line,
      h('div', { class: 'desk', style: { 'padding-top': 0 } }, h('aside', { class: 'side' }, panel.el), h('section', null, mission.brief?.text ? h('details', { class: 'script', open: !r.runs }, h('summary', null, `The note from ${desk.staff.name}`), h('div', { class: 'person' }, h('header', null, h('div', null, h('b', null, desk.staff.name), h('small', null, desk.staff.role)), clipButton(() => voice.brief(mission.id), 'the note')), h('p', null, mission.brief.text))) : null,
        h('div', { class: 'runbar' }, run, commit, count), figs, h('div', { style: { 'margin-top': '16px' } }, board.el))));
  }

  // ---- sealed ----
  function sealed() {
    const r = get();
    const result = prove(mission, r.config, { seedBase: r.seed });
    const days = h('div', { class: 'days' });
    const after = h('div', { class: 'stack' });
    const start = btn('Open the sealed days', async () => {
      start.hidden = true;
      for (const [i, run] of result.runs.entries()) {
        if (!calm()) await wait(620);
        const bad = run.harm > result.target.harm || run.right < result.target.right;
        days.append(h('div', { class: `dayrow ${bad ? 'bad' : ''}` }, h('b', null, `Day ${i + 1}`), pips(run.results), h('span', { class: 'res' }, `${pct(run.right)} right, ${money(run.harm)}, ${mins(run.minutes)}`)));
      }
      set({ sealed: { ok: result.ok, right: result.total.right, harm: result.total.harm, minutes: result.total.minutes } });
      after.append(h('p', { class: 'lede' }, result.ok ? 'Every day inside its targets. Now the examiner has some questions.' : 'It didn\u2019t hold on every day. You can still take the examiner\u2019s questions, so you know where you stand on both halves.'), h('div', { class: 'row' }, btn('Meet the examiner', () => phase('oral'), { kind: 'main big', end: 'arrow' })));
    }, { kind: 'run big', icon: 'play' });
    return frame('Five sealed days', 'Your setup, their cases. Nothing to press but this.', h('div', { class: 'runbar' }, start), days, after);
  }

  // ---- the examiner ----
  function oral() {
    const r = get();
    const i = r.oral.length;
    if (i >= mission.oral.length) { queueMicrotask(() => phase(PASS[id].field ? 'field' : 'done')); return h('div'); }
    const q = mission.oral[i];
    const input = h('textarea', { class: 'input', rows: 6, 'aria-label': 'Your answer', placeholder: 'Take your time. Talk about the desk you just set up.' });
    const more = h('div', { class: 'stack', 'aria-live': 'polite' });
    const next = (entry) => { set({ oral: [...get().oral, entry], marked: host.has.ai && entry.by !== 'self' ? get().marked || 'ai' : 'self' }); draw(); scrollTo(0, 0); };
    const settings = mission.controls.map((c) => `${c.label}: ${r.config[c.id]}`).join('; ');
    const context = `${desk.company}. ${mission.line} The candidate set the desk like this: ${settings}. Their sealed result: ${r.sealed ? `${pct(r.sealed.right)} right, ${money(r.sealed.harm)} of harm on the worst day` : 'not run'}.`;
    const send = btn('Hand it in', async () => {
      const a = input.value.trim();
      if (a.length < 25) { input.focus(); toast('Say a bit more than that.'); return; }
      if (!host.has.ai) { selfMark(a); return; }
      send.disabled = true; input.disabled = true;
      more.replaceChildren(h('p', { class: 'soft' }, 'The examiner is thinking.'));
      try {
        const m = await markAnswer(q.q, q.good, a, context);
        if (m.score < 0.75 && m.followup) { follow(a, m); return; }
        next({ score: m.score, note: m.note, a });
      } catch (e) { more.replaceChildren(h('p', null, explain(e)), h('div', { class: 'row' }, btn('Try again', () => { send.disabled = false; input.disabled = false; send.click(); }), btn('Mark it myself', () => selfMark(a), { kind: 'text' }))); }
    }, { kind: 'main big' });
    function follow(a, first) {
      const second = h('textarea', { class: 'input', rows: 4, 'aria-label': 'Your answer to the follow-up' });
      voice.speak(first.followup, 'examiner');
      const b = btn('Answer', async () => {
        b.disabled = true;
        const both = `${a}\n\n[Follow-up: ${first.followup}]\n${second.value.trim()}`;
        try { const m = second.value.trim() ? await markAnswer(q.q, q.good, both, context) : first; next({ score: Math.max(first.score, m.score), note: m.note, a: both }); } catch { next({ score: first.score, note: first.note, a: both }); }
      }, { kind: 'main big' });
      more.replaceChildren(h('p', { class: 'lede' }, first.followup), second, h('div', { class: 'row' }, b, micButton(second)));
      second.focus();
    }
    function selfMark(a) {
      input.disabled = true; send.disabled = true;
      const got = new Set();
      more.replaceChildren(h('p', null, 'A strong answer makes these points. Tick the ones you made. Be strict: the certificate says you marked it yourself.'),
        h('div', { class: 'stack', style: { '--gap': '8px' } }, q.good.map((g, k) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', onchange: (e) => { if (e.target.checked) got.add(k); else got.delete(k); } }), h('span', null, g)))),
        h('div', { class: 'row' }, btn('Next', () => next({ score: got.size / q.good.length, a, by: 'self' }), { kind: 'main big', end: 'arrow' })));
    }
    const ask = clipButton(() => voice.question(mission.id, i), 'the question', { small: false });
    setTimeout(() => { if (ask.isConnected && !ask.hidden && !voice.playing()) ask.click(); }, 700);
    return frame(`Question ${i + 1} of ${mission.oral.length}`, null, h('div', { class: 'narrow', style: { 'margin-inline': 0, 'padding-block': 0 } }, h('div', { class: 'stack', style: { '--gap': '22px' } }, h('div', { class: 'row', style: { 'flex-wrap': 'nowrap', '--gap': '20px' } }, ask, h('p', { class: 'examine' }, q.q)), input, h('div', { class: 'row' }, send, micButton(input)), more)));
  }

  // ---- level two: something real ----
  function field() {
    const input = h('textarea', { class: 'input', rows: 9, id: 'ride-field' });
    input.value = get().field || '';
    return frame('Something real', 'Describe one agent or automation you put to work: what it does, its limits, how it\u2019s checked, who steps in, and one thing that went wrong. Say who can confirm it.',
      h('div', { class: 'narrow stack', style: { 'margin-inline': 0, 'padding-block': 0 } }, h('div', { class: 'field' }, h('label', { for: 'ride-field' }, 'Your evidence'), h('span', { class: 'hint' }, 'Leave out anything confidential. It goes in your record, and it isn\u2019t printed on the certificate.'), input),
        h('div', { class: 'row' }, btn('Attach it', () => { if (input.value.trim().split(/\s+/).length < 60) { toast('A few more lines. At least sixty words.'); input.focus(); return; } phase('done', { field: input.value.trim() }); }, { kind: 'main big' }), btn('I don\u2019t have one yet', () => phase('done', { field: '' }), { kind: 'text' }))));
  }

  // ---- result ----
  function done() {
    const r = get();
    const at = r.at || Date.now();
    const cert = r.cert || { v: 1, cert: id, name: r.name, at, seed: r.seed, setup: packSetup(mission, r.config), oral: r.oral.map((o) => Math.round(o.score * 100) / 100), marked: r.marked || 'self', runs: r.runs, mins: Math.round((r.spent || p.minutes * 60000) / 60000), field: Boolean(r.field), ...(p.audit ? { named: r.named } : {}) };
    cert.id = r.cert?.id || certificateId(`${id}:${r.name}:${r.seed}:${at}`);
    const v = replay(mission, cert);
    if (!r.cert) {
      set({ cert: v.ok ? cert : null, at, passed: v.ok });
      if (v.ok) record(cert, r).then((signed) => { if (signed) { set({ cert: signed }); draw(); } });
    }
    const line = (ok, text) => h('li', { class: ok ? 'yes' : 'no' }, icon(ok ? 'check' : 'cross'), h('span', null, text));
    const audited = p.audit ? gradeAudit(v.audit.faults, r.named) : null;
    const label = (x) => mission.controls.find((c) => c.id === x)?.label || x;
    return frame(v.ok ? 'You passed' : 'Not this time', v.ok ? 'The certificate below runs. Anyone you send it to can watch it.' : 'Nothing here says you can\u2019t. It says which half needs work.',
      h('div', { class: 'split lead' },
        h('div', { class: 'stack' }, h('ul', { class: 'marks big' },
          audited && line(audited.score === 1, audited.score === 1 ? 'You named every planted fault and blamed nothing sound' : `The faults were ${audited.missed.concat(v.audit.faults.filter((f) => !audited.missed.includes(f))).map(label).join(', ')}. You named ${r.named.map(label).join(', ') || 'none'}`),
          line(v.checks.sealed, `Sealed days: ${pct(v.result.total.right)} right, ${money(v.result.total.harm)} of harm on the worst day, ${mins(v.result.total.minutes)} of people\u2019s time`),
          line(v.checks.oral, `Examiner: ${v.sound} of ${mission.oral.length} answers sound, ${v.need.oral} needed`),
          v.need.field && line(v.checks.field, v.checks.field ? 'Field evidence attached' : 'No field evidence attached')),
        h('div', { class: 'row' }, v.ok && link('See the certificate', `#certificate-${cert.id}`, { kind: 'main big', end: 'arrow' }), btn(v.ok ? 'Sit it again' : 'Try again', () => { set({ phase: 'brief', cert: null, at: null }); draw(); }), !v.ok && link('Practise the weak spots', '#logbook')),
        cert.marked === 'self' ? h('p', { class: 'note' }, 'You marked your own answers, and the certificate says so.') : null),
        h('div', { class: 'stack' }, h('h2', { class: 'h3' }, 'What the examiner wrote'), r.oral.map((o, i) => h('details', { class: 'script' }, h('summary', null, `Question ${i + 1}: ${o.score >= 0.5 ? 'sound' : 'thin'}`), h('p', null, h('b', null, mission.oral[i].q)), h('p', { class: 'soft' }, o.a), o.note && h('p', null, o.note))))));
  }

  async function record(cert, r) {
    try {
      if (host.kind === 'server') return (await api('certify', { method: 'POST', body: { cert, answers: r.oral.map((o) => o.a), field: r.field } })).certificate;
      await shared.put('certificates', cert.id, { code: encode(cert), cert: cert.cert, name: cert.name, at: cert.at });
    } catch { /* the code still works without a record */ }
    return null;
  }

  const off = host.on(() => { if ((get()?.phase || 'brief') === 'brief') { const typed = box.querySelector('#ride-name')?.value; if (!typed) draw(); } });
  draw();
  return { title: p.name, el: box, leave() { clearInterval(ticker); off(); } };
}
