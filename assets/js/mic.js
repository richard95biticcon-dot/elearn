// Talking instead of typing. On claude.ai the platform holds the microphone
// and hands this page words, never sound. Elsewhere it's the browser's own
// speech recognition, where the browser has one. Both look the same from here.

import { cap, host } from './host.js';
import { toast } from './dom.js';

const PAUSES = /^[\s,.;:!?)\]'\u2019]/;
const join = (a, b) => (!b ? a : !a ? b.trimStart() : /\s$/.test(a) || PAUSES.test(b) ? a + b : `${a} ${b}`);

let engine = null;
let on = null;        // { input, base, draw }
let writing = false;

const ready = (async () => {
  await host.ready.catch(() => {});
  const d = host.kind === 'artifact' ? await cap('dictation') : browserEngine();
  if (!d) return;
  d.onPartial(({ text }) => { if (on) write(text); });
  d.onFinal(({ text }) => { if (on) { on.base = join(on.base, text); write(''); } });
  d.onState(({ state, reason }) => {
    on?.draw(state);
    if (state !== 'idle') return;
    on = null;
    if (reason === 'not_granted' || reason === 'unavailable') host.lost('mic');
  });
  engine = d;
})();

function write(guess) {
  writing = true;
  on.input.value = join(on.base, guess);
  on.input.dispatchEvent(new Event('input', { bubbles: true }));
  writing = false;
  on.input.scrollTop = on.input.scrollHeight;
}

// Call straight from a click: browsers only open a microphone for one.
export function talk(input, draw) {
  if (!engine) return;
  if (on?.input === input) { engine.stop().catch(() => {}); return; }
  on?.draw('idle');
  on = { input, base: input.value.trimEnd(), draw };
  const mine = on;
  engine.start().catch((e) => {
    if (on === mine) { on = null; }
    draw('idle');
    if (e?.code === 'not_granted') { host.lost('mic'); toast('The microphone is off for this page. Type it instead.'); }
    else if (e?.code === 'unavailable') { host.lost('mic'); toast('Speaking isn\u2019t available here. Type it instead.'); }
    else if (e?.code === 'rate_limited' || e?.code === 'upstream_error') toast('The microphone didn\u2019t start. Try again, or type it.');
  });
}
export function typed(input) { if (!writing && on?.input === input) on.base = input.value; }
export function stopTalking() { if (on) { on.draw('idle'); on = null; engine?.stop().catch(() => {}); } }
export { ready as micReady };

function browserEngine() {
  const Recognition = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
  if (!Recognition || !globalThis.isSecureContext) return null;
  const heard = { partial: [], final: [], state: [] };
  const say = (k, e) => heard[k].forEach((fn) => fn(e));
  let r = null;
  const fail = { 'not-allowed': 'not_granted', 'service-not-allowed': 'unavailable', 'language-not-supported': 'unavailable', aborted: 'stopped', network: 'upstream_error', 'audio-capture': 'upstream_error' };
  return {
    onPartial: (fn) => heard.partial.push(fn), onFinal: (fn) => heard.final.push(fn), onState: (fn) => heard.state.push(fn),
    start: () => new Promise((resolve, reject) => {
      if (r) { resolve(); return; }
      r = new Recognition();
      r.continuous = true; r.interimResults = true; r.lang = document.documentElement.lang || 'en';
      let bad = null; let up = false;
      r.onstart = () => { up = true; say('state', { state: 'listening' }); resolve(); };
      r.onresult = (e) => {
        let guess = '';
        for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) say('final', { text: t }); else guess += t; }
        say('partial', { text: guess });
      };
      r.onerror = (e) => { if (e.error !== 'no-speech') bad = fail[e.error] || 'upstream_error'; };
      r.onend = () => { r = null; say('state', { state: 'idle', reason: bad || 'stopped' }); if (!up) reject({ code: bad || 'upstream_error' }); };
      say('state', { state: 'starting' });
      try { r.start(); } catch { r = null; say('state', { state: 'idle', reason: 'upstream_error' }); reject({ code: 'upstream_error' }); }
    }),
    stop: async () => { r?.stop(); },
  };
}
