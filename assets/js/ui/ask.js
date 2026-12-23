// A text box you can also talk to, and the conversation under it.

import { h, icon, btn, toast } from '../dom.js';
import { cap, host } from '../host.js';
import { explain } from '../ai.js';
import { voice } from '../voice.js';

export function micButton(input) {
  const b = h('button', { type: 'button', class: 'btn', 'aria-label': 'Answer by voice', hidden: !host.has.mic }, icon('mic'), h('span', { class: 'mic-word' }, 'Talk'));
  const off = host.on(() => { b.hidden = !host.has.mic; });
  let live = null; let base = ''; let engine = null;
  cap('dictation').then((d) => { engine = d; });
  const quiet = () => { live = null; b.classList.remove('main'); b.querySelector('span').textContent = 'Talk'; b.setAttribute('aria-label', 'Answer by voice'); };
  b.addEventListener('click', () => {
    if (live) { try { live.stop(); } catch { /* already stopped */ } quiet(); return; }
    if (!engine) return;
    voice.stop();
    try {
      const session = engine.start();
      live = session;
      base = input.value ? `${input.value.trim()} ` : '';
      b.classList.add('main'); b.querySelector('span').textContent = 'Listening, press to stop'; b.setAttribute('aria-label', 'Stop listening');
      const write = (t) => { input.value = base + t; input.dispatchEvent(new Event('input', { bubbles: true })); };
      session.onPartial?.(({ text }) => write(text));
      session.onFinal?.(({ text }) => { write(text); base = `${input.value.trim()} `; });
      session.onState?.(({ state }) => { if (state === 'stopped' || state === 'error' || state === 'ended') quiet(); });
    } catch (e) { quiet(); toast('The microphone isn\u2019t available here. Type it instead.'); }
  });
  b.addEventListener('remove', off);
  return b;
}

// answer(question, onText) must return the finished text.
export function askBox({ label, placeholder, answer, name = () => voice.lead.name, history = [], speak = true, empty }) {
  const input = h('textarea', { class: 'input', rows: 2, placeholder, 'aria-label': label });
  const send = btn('Ask', () => go(), { kind: 'main' });
  const log = h('div', { class: 'chat' });
  let busy = null;
  const draw = () => log.replaceChildren(...history.flatMap((x) => [h('p', { class: 'you' }, x.q), h('div', { class: 'them' }, h('b', null, x.by || name()), h('p', null, x.a))]));
  async function go(text) {
    const q = (text ?? input.value).trim();
    if (!q || busy) return;
    busy = new AbortController();
    input.value = '';
    send.disabled = true;
    draw();
    const words = h('p', { class: 'soft' }, 'Thinking about it');
    log.append(h('p', { class: 'you' }, q), h('div', { class: 'them' }, h('b', null, name()), words));
    try {
      const a = await answer(q, (t) => { words.className = ''; words.textContent = t; }, busy.signal);
      history.push({ q, a, by: name() });
      draw();
      if (speak) voice.speak(a, 'lead');
    } catch (e) { words.textContent = explain(e); }
    busy = null;
    send.disabled = false;
  }
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } });
  const bar = h('div', { class: 'askbar' }, input, micButton(input), send);
  const off = h('p', { class: 'small soft' }, empty || 'Asking questions needs Claude, which isn\u2019t connected in this copy.');
  const box = h('div', { class: 'stack', style: { '--gap': '14px' } }, log, bar, off);
  const show = () => { bar.hidden = !host.has.ai; off.hidden = host.has.ai; };
  host.on(show); show(); draw();
  return { el: box, ask: go };
}
