// Narration engines. The player owns the clock and the captions; an engine
// only produces sound and reports which sentence it is on.
//
//   claude   the host's text-to-speech capability (inside Claude artifacts)
//   browser  the Web Speech API built into the browser
//   silent   no sound; the player advances on a timer and shows captions
//
// Every engine has: speak(sentences, startIndex, rate, hooks), pause(),
// resume(), stop(), setRate(rate). hooks = { onSentence(i), onDone(), onError(code) }.

import { clamp } from './ui.js';

// Host capabilities resolve late (or never), so keep whatever has arrived.
const caps = {};
const capPromises = {};
export function cap(name) {
  if (!capPromises[name]) {
    const use = window.claude && typeof window.claude.use === 'function' ? window.claude.use : null;
    capPromises[name] = (use ? Promise.resolve().then(() => use.call(window.claude, name)).catch(() => null) : Promise.resolve(null))
      .then((v) => { caps[name] = v || null; return caps[name]; });
  }
  return capPromises[name];
}
export const capNow = (name) => caps[name] || null;

export const hasBrowserSpeech = () => typeof window.speechSynthesis !== 'undefined' && typeof window.SpeechSynthesisUtterance !== 'undefined';

function voiceScore(v) {
  const n = v.name.toLowerCase();
  let s = 0;
  if (/natural|neural|premium|enhanced|online/.test(n)) s += 50;
  if (/google us english|google uk english female/.test(n)) s += 34;
  if (/samantha|ava|allison|serena|daniel|karen|moira|aria|jenny|guy|libby|sonia/.test(n)) s += 30;
  if (/^en[-_]us/i.test(v.lang)) s += 8;
  if (/^en[-_]gb/i.test(v.lang)) s += 6;
  if (v.localService) s += 3;
  if (/compact|espeak|novelty|whisper|bells|bad news|boing|bubbles|cellos|trinoids|zarvox|albert|jester|organ|superstar|wobble|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley/.test(n)) s -= 60;
  return s;
}

export function englishVoices() {
  if (!hasBrowserSpeech()) return [];
  return window.speechSynthesis.getVoices().filter((v) => /^en([-_]|$)/i.test(v.lang)).sort((a, b) => voiceScore(b) - voiceScore(a));
}

// Voices load asynchronously in most browsers.
export function whenVoicesReady(timeout = 1500) {
  return new Promise((resolve) => {
    if (!hasBrowserSpeech()) return resolve([]);
    const have = englishVoices();
    if (have.length) return resolve(have);
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(englishVoices()); } };
    window.speechSynthesis.addEventListener('voiceschanged', finish, { once: true });
    setTimeout(finish, timeout);
  });
}

class SilentEngine {
  kind = 'silent';
  speak() {}
  pause() {}
  resume() {}
  stop() {}
  setRate() {}
}

class BrowserEngine {
  kind = 'browser';
  constructor(voiceURI) {
    this.voiceURI = voiceURI;
    this.token = 0;
    this.rate = 1;
  }
  pickVoice() {
    const voices = englishVoices();
    return voices.find((v) => v.voiceURI === this.voiceURI) || voices[0] || null;
  }
  speak(sentences, startIndex, rate, hooks) {
    this.stop();
    this.sentences = sentences;
    this.index = startIndex;
    this.rate = rate;
    this.hooks = hooks;
    this.paused = false;
    this.next(++this.token);
  }
  next(token) {
    if (token !== this.token) return;
    if (this.index >= this.sentences.length) { this.hooks.onDone(); return; }
    const u = new SpeechSynthesisUtterance(this.sentences[this.index]);
    const voice = this.pickVoice();
    if (voice) { u.voice = voice; u.lang = voice.lang; } else u.lang = 'en-US';
    u.rate = clamp(this.rate, 0.5, 2);
    let started = false;
    const i = this.index;
    u.onstart = () => { if (token !== this.token) return; started = true; this.hooks.onSentence(i); };
    u.onend = () => {
      if (token !== this.token) return;
      if (!started) this.hooks.onSentence(i);
      this.index = i + 1;
      this.next(token);
    };
    u.onerror = (e) => {
      if (token !== this.token) return;
      if (e.error === 'canceled' || e.error === 'interrupted') return;
      this.token++;
      this.hooks.onError(e.error || 'speech-error');
    };
    this.current = u; // keep a reference; some browsers drop events otherwise
    try {
      window.speechSynthesis.speak(u);
    } catch {
      this.token++;
      this.hooks.onError('speech-error');
      return;
    }
    // If nothing starts, speech is blocked or broken on this device.
    setTimeout(() => {
      if (token === this.token && !started && this.index === i && !this.paused) {
        this.token++;
        try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
        this.hooks.onError('speech-timeout');
      }
    }, 5000);
  }
  // Pausing mid-utterance is unreliable across browsers, so a pause stops the
  // voice and a resume repeats the interrupted sentence.
  pause() {
    this.paused = true;
    this.token++;
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
  resume() {
    if (!this.sentences) return;
    this.paused = false;
    this.next(++this.token);
  }
  stop() {
    this.token++;
    this.sentences = null;
    try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
  }
  setRate(rate) { this.rate = rate; }
}

class ClaudeEngine {
  kind = 'claude';
  constructor(tts) {
    this.tts = tts;
    this.token = 0;
    this.hooks = null;
    try {
      tts.onLine(({ id }) => {
        if (this.hooks && id != null) this.hooks.onSentence(Number(id));
      });
    } catch { /* optional */ }
  }
  speak(sentences, startIndex, rate, hooks) {
    // A new reading replaces the one in progress, so there is no need to stop first.
    const token = ++this.token;
    this.hooks = hooks;
    this.sentences = sentences;
    this.index = startIndex;
    this.rate = rate;
    this.paused = false;
    this.dead = false;
    const r = clamp(rate, 0.7, 1.5);
    const lines = sentences.slice(startIndex).map((text, k) => ({ text, id: String(startIndex + k), rate: r }));
    const wrapped = {
      onSentence: (i) => { if (token === this.token) { this.index = i; hooks.onSentence(i); } },
      onDone: hooks.onDone,
      onError: hooks.onError,
    };
    this.hooks = wrapped;
    wrapped.onSentence(startIndex);
    let p;
    try {
      p = this.tts.speak(lines, { rate: r, language: 'en' });
    } catch (e) {
      hooks.onError((e && e.code) || 'tts-error');
      return;
    }
    Promise.resolve(p).then(() => {
      if (token === this.token) hooks.onDone();
    }).catch((e) => {
      if (token !== this.token) return;
      const code = (e && e.code) || 'tts-error';
      // A long pause ends the reading; restart from the current sentence on resume.
      if (this.paused) { this.dead = true; return; }
      hooks.onError(code);
    });
  }
  pause() {
    this.paused = true;
    try { this.tts.pause(); } catch { /* ignore */ }
  }
  resume() {
    if (!this.sentences) return;
    if (this.dead) {
      const { sentences, index, rate, hooks } = this;
      this.speak(sentences, index, rate, { onSentence: hooks.onSentence, onDone: hooks.onDone, onError: hooks.onError });
      return;
    }
    this.paused = false;
    try { this.tts.resume(); } catch { /* ignore */ }
  }
  stop() {
    this.token++;
    this.sentences = null;
    try { this.tts.stop(); } catch { /* ignore */ }
  }
  setRate(rate) {
    this.rate = rate;
    try { this.tts.setRate(clamp(rate, 0.7, 1.5)); } catch { /* ignore */ }
  }
}

// Chooses the best engine available right now for the given preference:
// 'auto' (best available), 'browser', or 'off'.
export function createEngine(preference, voiceURI, blocked = new Set()) {
  if (preference !== 'off') {
    const tts = capNow('tts');
    if (preference === 'auto' && tts && !blocked.has('claude')) {
      try { return new ClaudeEngine(tts); } catch { /* fall through */ }
    }
    if (hasBrowserSpeech() && englishVoices().length && !blocked.has('browser')) return new BrowserEngine(voiceURI);
  }
  return new SilentEngine();
}

export const ENGINE_NAMES = { claude: 'Claude voice', browser: 'Browser voice', silent: 'Captions only' };
