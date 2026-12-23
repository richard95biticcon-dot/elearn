// The practical exam. An unfamiliar desk, a clock, a few practice runs, five
// sealed days, then an examiner who asks why.

import { h, icon, btn, link, money, pct, mins, toast, wait, calm, yes, plural, dialog } from '../dom.js';
import { targetsFor, OUTCOMES } from '../engine/sim.js';
import { FAULTS, PROBES } from '../engine/ride.js';
import { controlsPanel } from '../ui/controls.js';
import { stripBoard, figures, pips, letter, trace } from '../ui/board.js';
import { clipButton, sayButton } from '../ui/voices.js';
import { micButton } from '../ui/ask.js';
import { voice } from '../voice.js';
import { host } from '../host.js';
import { catalog, load, mission as loadMission } from '../content.js';
import { explain } from '../ai.js';
import { seatFor } from '../seat.js';
import { withSettings, priceOf } from './programs.js';

export async function checkrideView(id) {
  const cat = await catalog();
  await Promise.race([host.ready, wait(2500)]);
  const p = withSettings(cat.products.find((x) => x.id === id && x.type === 'certification') || {});
  if (!p.id) throw new Error('We don\u2019t have a checkride by that name.');
  const desk = await load(`content/desks/${p.ride.replace(/^level\d-/, '')}.json`);
  let mission = null; let seat = null; let r = null; let skew = 0;

  // The exam desk only opens for people with an attempt.
  async function sitDown() {
    try { ({ mission } = await loadMission(p.ride)); } catch (e) { if (host.kind !== 'server') throw e; return; }
    seat = seatFor(id, { mission, desk, product: p });
    take(await seat.load());
  }
  const take = (next) => { r = next; if (r?.now) skew = r.now - Date.now(); };
  async function act(move, ...a) { const res = await seat[move](...a); if (res.ride) take(res.ride); return res.out; }
  await sitDown();

  const box = h('div');
  const clock = h('b', { class: 'num' });
  let ticker = 0;
  const seen = { days: Boolean(r?.oral.length), skipped: false, field: false, again: false };
  let current = null; // the settings on screen, which may be newer than the ones saved

  const phase = () => {
    if (!r || seen.again) return before;
    if (r.state === 'audit') return audit;
    if (r.state === 'desk') return work;
    if (r.state === 'marking') return waiting;
    if (r.state !== 'oral') return result;
    if (!seen.days) return days;
    const last = r.oral.at(-1);
    if (r.oral.length < r.questions.length || (last?.followup && !seen.skipped)) return question;
    return r.needField && !seen.field ? field : adding;
  };
  function draw() {
    clearInterval(ticker);
    const next = phase();
    if (next === audit || next === work) {
      const tick = () => {
        const s = Math.ceil((r.ends - Date.now() - skew) / 1000);
        clock.textContent = `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;
        clock.classList.toggle('late', s < 300);
        if (s <= 0) { clearInterval(ticker); toast('Time. Your setup has been handed in as it stands.'); handIn(); }
      };
      ticker = setInterval(tick, 1000); tick();
    }
    box.replaceChildren(next());
  }
  const go = () => { voice.stop(); document.querySelectorAll('dialog[open]').forEach((d) => d.close()); draw(); scrollTo(0, 0); };
  const handIn = async () => { try { await act('commit', current || r.config); go(); } catch (e) { toast(e.message); setTimeout(handIn, 4000); } };

  const frame = (title, text, ...kids) => h('div', { class: 'wrap page ride' },
    h('div', { class: 'ride-bar' }, h('span', null, p.name), ['audit', 'desk'].includes(r?.state) && !seen.again && h('span', { class: 'row', style: { '--gap': '8px' } }, icon('clock'), h('span', { class: 'sr' }, 'Time left'), clock)),
    h('div', { class: 'stage-head' }, h('h1', null, title), text && h('p', { class: 'lede' }, text)), kids);
  const busy = async (button, fn) => { button.disabled = true; try { await fn(); } catch (e) { toast(e.message || 'That didn\u2019t go through. Try again.'); } button.disabled = false; };

  // ---- before ----
  function before() {
    const name = h('input', { class: 'input', id: 'ride-name', autocomplete: 'name', value: host.me?.name || r?.name || '' });
    const left = host.kind === 'server' ? (host.me?.owner ? Infinity : host.me?.attempts?.[id] || 0) : Infinity;
    const start = btn('Start the clock', () => busy(start, async () => {
      if (!name.value.trim()) { name.focus(); throw new Error('Put the name you want on the certificate.'); }
      await act('begin', name.value.trim());
      Object.assign(seen, { days: false, skipped: false, field: false, again: false }); current = null;
      go();
    }), { kind: 'run big', icon: 'play' });
    const door = host.kind === 'server' && !host.me ? h('div', { class: 'row' }, link('Sign in to sit it', `#account-${id}`, { kind: 'main big', end: 'arrow' }))
      : !left ? h('div', { class: 'row' }, link(`Buy an attempt, ${priceOf(p)}`, `#enrol-${id}`, { kind: 'main big', end: 'arrow' }))
        : [h('div', { class: 'field' }, h('label', { for: 'ride-name' }, 'Name on the certificate'), name), h('div', { class: 'row' }, start),
          h('p', { class: 'small soft' }, host.kind === 'server' ? `Starting the clock uses ${left === 1 ? 'your attempt' : 'one attempt'}.` : `In this preview you can sit it as often as you like. Sold as a certification, each fee (${priceOf(p)}) buys one sealed attempt.`)];
    return frame(`Your checkride: ${p.name}`, `${desk.company}. ${desk.about}`,
      h('div', { class: 'split lead' },
        h('div', { class: 'stack' }, h('h2', { class: 'h3' }, 'How it goes'), h('ul', { class: 'keep big' }, p.format.map((f) => h('li', null, f))), h('p', { class: 'note' }, h('b', null, 'To pass: '), p.pass)),
        h('div', { class: 'stack' }, h('h2', { class: 'h3' }, 'Before you start'), h('p', null, `Set aside ${p.minutes} minutes. The clock covers the desk. The sealed days and the examiner come after it stops. There are no hints and no instructor in here, and you can use any notes you like.`),
          h('p', { class: 'soft' }, host.has.ai ? 'The examiner\u2019s questions are asked aloud. Your answers are marked by Claude against points we wrote.' : host.kind === 'server' ? 'The examiner\u2019s questions are asked aloud. A person marks your answers, so your result takes a little longer.' : 'The examiner needs Claude, which isn\u2019t connected in this copy. You can still sit everything, mark your own answers, and the certificate will say so.'),
          door)));
  }

  // ---- level three: what's wrong with it? ----
  function audit() {
    const cases = mission.cases.filter((c) => (c.set || 'practice') === 'practice');
    const shown = h('div', { class: 'stack' }, h('p', { class: 'soft' }, 'Send a case in and what the agent did with it appears here.'));
    const count = h('p', { class: 'soft', 'aria-live': 'polite' });
    const chosen = new Set(r.named);
    const list = h('div', { class: 'board' });
    const drawSent = () => {
      count.textContent = `${plural(PROBES - r.probes.length, 'test case')} left to send.`;
      list.replaceChildren(...cases.map((c, i) => {
        const res = r.probes.find((x) => x.id === c.id);
        const b = h('button', { type: 'button', 'aria-label': `${res ? 'Show' : 'Send'}: ${c.title}`, onclick: () => busy(b, async () => {
          const out = res || await act('send', c.id);
          if (!res) drawSent();
          shown.replaceChildren(h('h3', null, c.title), letter(c), trace({ ...out, n: 1 }, { hideWhy: true, unit: desk.unit, animate: true }));
          if (innerWidth <= 900) shown.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
        }) }, h('span', { class: 'tag' }, String(i + 1).padStart(2, '0')), h('span', { class: 'who' }, h('b', null, c.title), h('small', null, c.from)), h('span', { class: 'end' }, res ? OUTCOMES[res.do] : 'Send this one'));
        return h('article', { class: 'strip', 'data-state': res ? (res.right && !res.harm ? 'right' : 'wrong') : 'waiting' }, b);
      }));
    };
    drawSent();
    const picks = h('div', { class: 'picks' }, mission.controls.map((c) => h('button', { type: 'button', class: 'pick', 'aria-pressed': yes(chosen.has(c.id)), onclick: (e) => {
      if (chosen.has(c.id)) chosen.delete(c.id); else { if (chosen.size >= FAULTS) { toast(`${FAULTS} at most.`); return; } chosen.add(c.id); }
      e.currentTarget.setAttribute('aria-pressed', yes(chosen.has(c.id)));
      act('keep', { named: [...chosen] }).catch(() => {});
    } }, c.label)));
    const done = btn('Sign my findings', () => busy(done, async () => { if (chosen.size !== FAULTS) throw new Error(`Name ${FAULTS}.`); await act('sign', [...chosen]); go(); }), { kind: 'main big', end: 'arrow' });
    return frame('They say the agent is fine', `${FAULTS} of its controls have been set wrongly. You can send ${PROBES} cases in and watch what it does. Then name the controls at fault. Blaming a sound one counts against you.`,
      h('div', { class: 'desk halves' }, h('section', { class: 'stack' }, count, list), h('section', { class: 'stack found' }, shown)),
      h('section', { class: 'stack guess', style: { 'margin-top': 0 } }, h('h2', null, 'Which controls are at fault?'), picks, h('div', { class: 'row' }, done)));
  }

  // ---- the desk ----
  function work() {
    current = { ...r.config };
    const target = targetsFor(mission);
    const board = stripBoard(mission.cases.filter((c) => (c.set || 'practice') === 'practice'), { unit: desk.unit, hideWhy: true });
    const figs = h('div', { class: 'figbox' }, figures(r.runs.at(-1) || null, target));
    const count = h('p', { class: 'soft', 'aria-live': 'polite' });
    let saving;
    const panel = controlsPanel(mission, current, { onchange: (next) => { current = next; clearTimeout(saving); saving = setTimeout(() => act('keep', { config: next }).catch(() => {}), 900); } });
    panel.rebase(r.first);
    const say = () => { const n = r.practice - r.runs.length; count.textContent = n ? `${plural(n, 'practice run')} left.` : 'No practice runs left. Trust what you\u2019ve learned, or change your mind once more, and commit.'; run.disabled = !n; };
    const run = btn('Practice run', async () => {
      run.disabled = true; clearTimeout(saving);
      try {
        const shift = await act('practise', current);
        if (innerWidth <= 900) figs.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
        await board.show(shift.results);
        figs.replaceChildren(figures(shift, target));
      } catch (e) { toast(e.message); }
      say();
    }, { kind: 'run big', icon: 'play' });
    const commit = btn(['Commit', h('span', { class: 'more' }, ' this setup')], () => dialog('Commit it?', () => {
      const yesGo = btn('Commit', () => busy(yesGo, async () => { clearTimeout(saving); await act('commit', current); go(); }), { kind: 'main big' });
      return h('div', { class: 'stack' }, h('p', null, 'Once you commit you can\u2019t change anything. Five sealed days run on this setup, and that result stands.'), h('div', { class: 'row' }, yesGo, btn('Keep working', () => document.querySelector('dialog[open]')?.close())));
    }), { kind: 'main big' });
    say();
    const note = h('details', { class: 'script', open: !r.runs.length && innerWidth > 900 }, h('summary', null, `The note from ${desk.staff.name}`), h('div', { class: 'person' }, h('header', null, h('div', null, h('b', null, desk.staff.name), h('small', null, desk.staff.role)), clipButton(() => voice.brief(mission), 'the note', { text: mission.brief.text })), h('p', null, mission.brief.text)));
    return frame(p.audit ? 'Now put it right' : 'Your desk', mission.line,
      h('div', { class: 'desk headed docked', style: { 'padding-top': 0 } }, h('div', { class: 'stage-head' }, note), h('aside', { class: 'side' }, panel.el), h('section', null,
        h('div', { class: 'runbar dock' }, run, commit), count, figs, h('div', { style: { 'margin-top': '16px' } }, board.el))));
  }

  // ---- sealed ----
  const verdict = (s) => (s.ok ? 'Every day inside its targets. Now the examiner has some questions.' : 'It didn\u2019t hold on every day. You can still take the examiner\u2019s questions, so you know where you stand on both halves.');
  function days() {
    const list = h('div', { class: 'days' });
    const after = h('div', { class: 'stack', 'aria-live': 'polite' });
    const start = btn('Open the sealed days', async () => {
      start.hidden = true;
      await dayRows(list, r.sealed);
      after.append(h('p', { class: 'lede' }, verdict(r.sealed)), h('div', { class: 'row' }, btn('Meet the examiner', () => { seen.days = true; go(); }, { kind: 'main big', end: 'arrow' })));
    }, { kind: 'run big', icon: 'play' });
    return frame('Five sealed days', 'Your setup, their cases. Nothing to press but this.', h('div', { class: 'runbar' }, start), list, after);
  }

  // ---- the examiner ----
  function question() {
    const open = r.oral.at(-1);
    const again = Boolean(open?.followup && !seen.skipped);
    const i = again ? r.oral.length - 1 : r.oral.length;
    const input = h('textarea', { class: 'input', rows: again ? 4 : 6, 'aria-label': again ? 'Your answer to the follow-up' : 'Your answer', placeholder: again ? '' : 'Take your time. Talk about the desk you just set up.' });
    const more = h('div', { class: 'stack', 'aria-live': 'polite' });
    const next = () => { seen.skipped = false; go(); };
    const byHand = () => {
      const m = seat.byHand(i);
      const got = new Set();
      input.disabled = true; send.disabled = true;
      const done = btn('Next', () => busy(done, async () => { const res = await m.mark(input.value.trim(), got.size); take(res.ride); next(); }), { kind: 'main big', end: 'arrow' });
      more.replaceChildren(h('p', null, 'A strong answer makes these points. Tick the ones you made. Be strict: the certificate says you marked it yourself.'),
        h('div', { class: 'stack', style: { '--gap': '8px' } }, m.good.map((g, k) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', onchange: (e) => { if (e.target.checked) got.add(k); else got.delete(k); } }), h('span', null, g)))), h('div', { class: 'row' }, done));
    };
    const send = btn(again ? 'Answer' : 'Hand it in', async () => {
      if (input.value.trim().length < 25) { input.focus(); toast('Say a bit more than that.'); return; }
      if (!host.has.ai && host.kind !== 'server') { byHand(); return; }
      send.disabled = true; input.disabled = true;
      more.replaceChildren(h('p', { class: 'soft' }, host.has.ai ? 'The examiner is thinking.' : 'Handing it in.'));
      try { await act('answer', i, input.value.trim(), again); next(); } catch (e) {
        send.disabled = false; input.disabled = false;
        more.replaceChildren(h('p', null, explain(e)), !again && seat.byHand(i) ? h('div', { class: 'row' }, btn('Mark it myself', byHand, { kind: 'text' })) : '');
      }
    }, { kind: 'main big' });
    if (again) {
      setTimeout(() => { if (input.isConnected) voice.speak(open.followup, 'examiner'); }, 500);
      return frame(`Question ${i + 1} of ${r.questions.length}, a follow-up`, null, h('div', { class: 'stack answers' }, h('div', { class: 'row', style: { 'flex-wrap': 'nowrap', '--gap': '20px' } }, sayButton(open.followup, 'examiner'), h('p', { class: 'examine' }, open.followup)), h('details', { class: 'script' }, h('summary', null, 'What you said first'), h('p', { class: 'soft' }, r.questions[i]), h('p', null, open.a)), input, h('div', { class: 'row' }, send, micButton(input), btn('Leave it there', () => { seen.skipped = true; go(); }, { kind: 'text' })), more));
    }
    const aloud = clipButton(() => voice.question(mission, i), 'the question', { small: false, text: r.questions[i] });
    setTimeout(() => { if (aloud.isConnected && !aloud.hidden && !voice.playing()) aloud.click(); }, 700);
    return frame(`Question ${i + 1} of ${r.questions.length}`, null, h('div', { class: 'stack answers' }, h('div', { class: 'row', style: { 'flex-wrap': 'nowrap', '--gap': '20px' } }, aloud, h('p', { class: 'examine' }, r.questions[i])), input, h('div', { class: 'row' }, send, micButton(input)), more));
  }

  // ---- level two: something real ----
  let evidence = '';
  function field() {
    const input = h('textarea', { class: 'input', rows: 9, id: 'ride-field' });
    input.value = evidence || r.field || '';
    return frame('Something real', 'Describe one agent or automation you put to work: what it does, its limits, how it\u2019s checked, who steps in, and one thing that went wrong. Say who can confirm it.',
      h('div', { class: 'stack answers' }, h('div', { class: 'field' }, h('label', { for: 'ride-field' }, 'Your evidence'), h('span', { class: 'hint' }, 'Leave out anything confidential. It goes in your record, and it isn\u2019t printed on the certificate.'), input),
        h('div', { class: 'row' }, btn('Attach it', () => { if (input.value.trim().split(/\s+/).length < 60) { toast('A few more lines. At least sixty words.'); input.focus(); return; } evidence = input.value.trim(); seen.field = true; go(); }, { kind: 'main big' }), btn('I don\u2019t have one yet', () => { evidence = ''; seen.field = true; go(); }, { kind: 'text' }))));
  }
  function adding() {
    const say = h('p', { class: 'lede', 'aria-live': 'polite' }, 'Adding it up.');
    const row = h('div', { class: 'row' });
    const add = async () => { row.replaceChildren(); try { await act('finish', evidence); go(); } catch (e) { say.textContent = e.message; row.replaceChildren(btn('Try again', add, { kind: 'main' })); } };
    queueMicrotask(add);
    return frame('That\u2019s everything', null, h('div', { class: 'stack' }, say, row));
  }

  // ---- result ----
  function waiting() {
    return frame('Your answers are with the examiner', 'A person is marking them. Your sealed days are already on record, and the result appears here and in your logbook.', h('div', { class: 'row' }, link('Open your logbook', '#logbook', { kind: 'main' })));
  }
  function result() {
    const v = r.result; const ok = r.state === 'passed';
    const line = (good, text) => h('li', { class: good ? 'yes' : 'no' }, icon(good ? 'check' : 'cross'), h('span', null, text));
    const mayRetry = host.kind !== 'server' || host.me?.owner || host.me?.attempts?.[id];
    const again = () => { seen.again = true; go(); };
    return frame(ok ? 'You passed' : 'Not this time', ok ? 'Your certificate runs. Anyone you send it to can watch it hold.' : 'Nothing here says you can\u2019t. It says which half needs work.',
      h('div', { class: 'split lead' },
        h('div', { class: 'stack' }, h('ul', { class: 'marks big' },
          v.audit && line(v.checks.audit, v.checks.audit ? 'You named every planted fault and blamed nothing sound' : `You named ${v.audit.hit} of the ${v.audit.of} planted faults${r.named.length > v.audit.hit ? `, and blamed ${plural(r.named.length - v.audit.hit, 'sound control')}` : ''}`),
          line(v.checks.sealed, `Sealed days: ${pct(v.total.right)} right, ${money(v.total.harm)} of harm on the worst day, ${mins(v.total.minutes)} of people\u2019s time`),
          line(v.checks.oral, `Examiner: ${v.sound} of ${r.questions.length} answers sound, ${v.need.oral} needed`),
          v.need.field && line(v.checks.field, v.checks.field ? 'Field evidence attached' : 'No field evidence attached')),
        h('div', { class: 'row' }, ok && link('See the certificate', `#certificate-${r.certificate.id}`, { kind: 'main big', end: 'arrow' }), mayRetry ? btn(ok ? 'Sit it again' : 'Try again', again, { kind: ok ? '' : 'main big' }) : !ok && link('Buy another attempt', `#enrol-${id}`, { kind: 'main big' }), !ok && link('Practise the weak spots', '#logbook')),
        r.oral.some((o) => o.by === 'self') ? h('p', { class: 'note' }, 'You marked your own answers, and the certificate says so.') : null),
        h('div', { class: 'stack' }, h('h2', { class: 'h3' }, 'What the examiner wrote'), r.oral.map((o, i) => h('details', { class: 'script' }, h('summary', null, `Question ${i + 1}: ${o.score >= 0.5 ? 'sound' : 'thin'}`), h('p', null, h('b', null, r.questions[i])), h('p', { class: 'soft', style: { 'white-space': 'pre-line' } }, o.a), o.note && h('p', null, o.note))))));
  }

  // Claude, sign-in and prices can arrive after the first paint.
  const off = host.on(() => { if (phase() === before && !box.querySelector('#ride-name')?.value) draw(); });
  draw();
  return { title: p.name, el: box, leave() { clearInterval(ticker); off(); } };
}

// Five days, one line each. Shared with the certificate.
export async function dayRows(el, sealed) {
  el.replaceChildren();
  for (const [i, run] of sealed.runs.entries()) {
    if (!calm()) await wait(560);
    const bad = run.harm > sealed.target.harm || run.right + 1e-9 < sealed.target.right;
    el.append(h('div', { class: `dayrow ${bad ? 'bad' : ''}` }, h('b', null, `Day ${i + 1}`), pips(run.results), h('span', { class: 'res' }, `${pct(run.right)} right, ${money(run.harm)}, ${mins(run.minutes)}`)));
  }
}
