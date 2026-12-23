// A text box you can also talk to, and the conversation under it.

import { h, icon, btn } from '../dom.js';
import { host } from '../host.js';
import { explain } from '../ai.js';
import { voice } from '../voice.js';
import { talk, typed } from '../mic.js';
import { sayButton } from './voices.js';

const WORDS = { idle: ['Talk', 'Answer by voice'], starting: ['Getting ready', 'Cancel'], listening: ['Listening, press to stop', 'Stop listening'], finishing: ['Finishing', 'Finishing'] };

export function micButton(input) {
  const word = h('span', null, 'Talk');
  const b = h('button', { type: 'button', class: 'btn', 'aria-label': 'Answer by voice', hidden: !host.has.mic, onclick: () => { voice.stop(); talk(input, draw); } }, icon('mic'), word);
  const draw = (state) => { const [text, label] = WORDS[state] || WORDS.idle; word.textContent = text; b.setAttribute('aria-label', label); b.classList.toggle('main', state === 'listening'); };
  input.addEventListener('input', () => typed(input));
  host.watch(b, () => { b.hidden = !host.has.mic; });
  return b;
}

// answer(question, onText) must return the finished text.
export function askBox({ label, placeholder, answer, name = () => voice.lead.name, history = [], speak = true, empty }) {
  const input = h('textarea', { class: 'input', rows: 2, placeholder, 'aria-label': label });
  const send = btn('Ask', () => go(), { kind: 'main' });
  const log = h('div', { class: 'chat' });
  let busy = null;
  const draw = () => log.replaceChildren(...history.flatMap((x) => [h('p', { class: 'you' }, x.q), h('div', { class: 'them' }, h('header', null, h('b', null, x.by || name()), sayButton(x.a)), h('p', null, x.a))]));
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
    } catch (e) { words.textContent = explain(e); if (!input.value) input.value = q; }
    busy = null;
    send.disabled = false;
  }
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } });
  const bar = h('div', { class: 'askbar' }, input, micButton(input), send);
  const off = h('p', { class: 'small soft' }, empty || 'Asking questions needs Claude, which isn\u2019t connected in this copy.');
  const box = h('div', { class: 'stack', style: { '--gap': '14px' } }, log, bar, off);
  const show = () => { bar.hidden = !host.has.ai; off.hidden = host.has.ai; };
  host.watch(box, show); draw();
  return { el: box, ask: go };
}
