// The studio voices. Everything the instructors say in a mission is recorded
// ahead of time as ordinary MP3, so it sounds the same in every browser. Claude's
// speech, where there is any, says what can't be recorded: answers to a learner's
// own question, and missions whose words have changed since. Nothing ever falls
// back to the browser's robot voice.

import { store } from './store.js';
import { cap, host } from './host.js';
import { spoken } from './engine/words.js';

const audio = typeof Audio === 'undefined' ? null : new Audio();
const urls = new Map();
const listeners = new Set();
let now = null;       // what is loaded: { key, from, to, marks, onmark, onend }
let mark = -1;
let frame = 0;
let ctx; let analyser; let buffer;

export const cast = { leads: [], roles: {}, staff: {} };
let marksFile = {};
const prints = new WeakMap();

// A mission's recordings, unless they were made from other words.
function takes(mission, part) {
  const was = marksFile[mission.id];
  if (!was?.[part]) return was || null;
  if (!prints.has(mission)) prints.set(mission, spoken(mission));
  return was[part] === prints.get(mission)[part] ? was : null;
}

export const castReady = (async () => {
  const [c, i] = await Promise.all([
    fetch('content/cast.json').then((r) => r.json()),
    fetch('assets/audio/index.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
  ]);
  Object.assign(cast, c);
  marksFile = i;
  emit();
  return cast;
})();

const emit = () => listeners.forEach((fn) => fn(voice));

async function source(path) {
  if (!urls.has(path)) {
    urls.set(path, fetch(path).then((r) => { if (!r.ok) throw new Error(`No recording at ${path}`); return r.blob(); })
      .then((b) => URL.createObjectURL(b.type.startsWith('audio') ? b : new Blob([b], { type: 'audio/mpeg' }))));
    urls.get(path).catch(() => urls.delete(path));
  }
  return urls.get(path);
}

function follow() {
  cancelAnimationFrame(frame);
  if (!now || audio.paused) return;
  const t = audio.currentTime;
  if (now.marks) {
    let i = now.marks.findIndex(([, end]) => t < end + 0.12);
    if (i === -1) i = now.marks.length - 1;
    if (i !== mark) { mark = i; now.onmark?.(i); }
  }
  now.ontime?.(t);
  if (now.to !== undefined && t >= now.to) { finish(); return; }
  frame = requestAnimationFrame(follow);
}

function finish() {
  const was = now;
  audio.pause();
  now = null; mark = -1;
  emit();
  was?.onend?.();
}

if (audio) {
  audio.preload = 'auto';
  audio.addEventListener('play', () => { emit(); follow(); });
  audio.addEventListener('pause', emit);
  audio.addEventListener('ended', () => { if (now) finish(); });
}

// A quiet level meter for the voice line. Optional: if the browser refuses,
// the line simply stays flat.
function listen() {
  if (analyser || !audio) return;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const node = ctx.createMediaElementSource(audio);
    analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    buffer = new Uint8Array(analyser.fftSize);
    node.connect(analyser); analyser.connect(ctx.destination);
  } catch { analyser = null; }
}
export function wave() {
  if (!analyser || !buffer || audio.paused) return null;
  analyser.getByteTimeDomainData(buffer);
  return buffer;
}

export const voice = {
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  get lead() { return cast.leads.find((l) => l.id === store.get().voice.lead) || cast.leads[0] || { id: 'sierra', name: 'Sierra', second: 'b' }; },
  get second() { return cast.roles[`second-${this.lead.second}`] || { name: 'Bravo' }; },
  get rate() { return store.get().voice.rate || 1; },
  get chosen() { return Boolean(store.get().voice.chosen); },
  setLead(id) { store.change((st) => { st.voice.lead = id; st.voice.chosen = true; }); emit(); },
  setRate(r) { store.change((st) => { st.voice.rate = r; }); if (audio) audio.playbackRate = r; live?.t.setRate?.(r); emit(); },

  key: () => now?.key || null,
  playing: (key) => Boolean(now && !audio.paused && (!key || now.key === key)) || Boolean(key && live?.key === key),
  holding: (key) => Boolean(now && (!key || now.key === key)) || Boolean(key && live?.key === key),
  time: () => audio?.currentTime || 0,

  // Plays part of a file. Calling it again with the same key pauses or resumes.
  async play({ key, file, from = 0, to, marks, onmark, ontime, onend, onfail }) {
    if (!audio) return;
    if (live && live.key === key) { this.stop(); return; }
    if (now?.key === key) { if (audio.paused) audio.play(); else audio.pause(); return; }
    stopLive();
    const was = now;
    now = { key, file, from, to, marks, onmark, ontime, onend };
    mark = -1;
    was?.onend?.(true);
    emit();
    listen();
    ctx?.resume?.();
    try {
      const src = await source(file);
      if (now?.key !== key) return;
      if (audio.src !== src) audio.src = src;
      audio.playbackRate = this.rate;
      audio.preservesPitch = true;
      if (from || audio.currentTime) {
        if (audio.readyState < 1) await new Promise((r) => audio.addEventListener('loadedmetadata', r, { once: true }));
        audio.currentTime = from;
      }
      await audio.play();
    } catch (e) {
      if (now?.key === key) { now = null; emit(); }
      if (e.name !== 'AbortError') onfail?.(e);
    }
  },
  seek(t) { if (now) { audio.currentTime = t; mark = -1; follow(); } },
  pause() { audio?.pause(); },
  stop() { stopLive(); if (!now) emit(); else { const was = now; audio.pause(); now = null; mark = -1; emit(); was.onend?.(true); } },

  // Where each line starts and ends in a mission's recordings.
  tape(mission, lead = this.lead.id) {
    const m = takes(mission, 'said')?.[lead];
    return m ? { file: `assets/audio/${lead}/${mission.id}.mp3`, marks: m.t, length: m.len } : null;
  },
  brief(mission) {
    const m = takes(mission, 'said')?.x;
    return m ? { key: `brief:${mission.id}`, file: `assets/audio/x/${mission.id}.mp3`, from: Math.max(0, m.brief[0] - 0.05), to: m.brief[1] + 0.1 } : null;
  },
  question(mission, i) { // a candidate's copy of an exam has no questions in it to compare
    const x = (mission.oral ? takes(mission, 'asked') : marksFile[mission.id])?.x;
    const q = x?.q?.[i];
    return q ? { key: `q:${mission.id}:${i}`, file: `assets/audio/x/${mission.id}${x.apart ? '-oral' : ''}.mp3`, from: Math.max(0, q[0] - 0.05), to: q[1] + 0.1 } : null;
  },
  sample(id) { return { key: `cast:${id}`, file: `assets/audio/cast/${id}.mp3` }; },

  canSpeak: () => host.has.tts,
  // What is being said live at the moment, or null.
  saying: () => live?.text || null,
  // Says something that wasn't recorded, where Claude's speech is available.
  async speak(text, who = 'lead') {
    if (!host.has.tts || !text.trim()) return false;
    const t = await cap('tts');
    if (!t) return false;
    this.stop();
    const mine = { t, text };
    live = mine;
    emit();
    const lines = text.split(/\n+/).map((x) => x.trim()).filter(Boolean).slice(0, 40).map((x) => ({ text: x.slice(0, 1900) }));
    try { await t.speak(lines, { voice: (who === 'lead' ? this.lead.live : cast.roles[who]?.live) || 'buttery', rate: this.rate }); return true; }
    catch (e) { if (e?.code === 'not_granted' || e?.code === 'unavailable') host.lost('tts'); return false; }
    finally { if (live === mine) live = null; emit(); }
  },
  // Says a whole conversation live, one voice to each speaker.
  async converse(turns, { key, from = 0, onmark, onend, onfail }) {
    const t = host.has.tts && await cap('tts');
    if (!t) { onfail?.(); return; }
    this.stop();
    const lead = this.lead.live; const second = cast.roles[`second-${this.lead.second}`]?.live;
    const voices = { lead, second, echo: ['airy', 'rounded', 'glassy', 'buttery'].find((v) => v !== lead && v !== second) };
    const mine = { t, key };
    live = mine;
    const off = t.onLine?.(({ id }) => { if (live === mine) onmark?.(Number(id)); });
    emit(); onmark?.(from);
    try {
      await t.speak(turns.slice(from).map((x, i) => ({ text: x.say, voice: voices[x.who], id: String(from + i) })), { rate: this.rate, language: 'en' });
      if (live === mine) { live = null; onend?.(); }
    } catch (e) {
      if (e?.code === 'not_granted' || e?.code === 'unavailable') { host.lost('tts'); onfail?.(e); }
    } finally { off?.(); if (live === mine) live = null; emit(); }
  },
};
let live = null;
function stopLive() { const was = live; live = null; if (was) Promise.resolve(was.t.stop()).catch(() => { /* already quiet */ }); }
