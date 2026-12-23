// The studio voices. Everything the instructors say in a mission is recorded
// ahead of time as ordinary MP3, so it sounds the same in every browser. Only
// answers to a learner's own question are spoken live, and only where Claude's
// speech is available. Nothing ever falls back to the browser's robot voice.

import { store } from './store.js';
import { cap, host } from './host.js';

const audio = typeof Audio === 'undefined' ? null : new Audio();
const urls = new Map();
const listeners = new Set();
let now = null;       // what is loaded: { key, from, to, marks, onmark, onend }
let mark = -1;
let frame = 0;
let ctx; let analyser; let buffer;

export const cast = { leads: [], roles: {}, staff: {} };
let marksFile = {};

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
  setRate(r) { store.change((st) => { st.voice.rate = r; }); if (audio) audio.playbackRate = r; emit(); },

  key: () => now?.key || null,
  playing: (key) => Boolean(now && !audio.paused && (!key || now.key === key)),
  holding: (key) => Boolean(now && (!key || now.key === key)),
  time: () => audio?.currentTime || 0,

  // Plays part of a file. Calling it again with the same key pauses or resumes.
  async play({ key, file, from = 0, to, marks, onmark, ontime, onend, onfail }) {
    if (!audio) return;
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
  stop() { stopLive(); if (now) { const was = now; audio.pause(); now = null; mark = -1; emit(); was.onend?.(true); } },

  // Where each line starts and ends in a mission's recordings.
  tape(mission, lead = this.lead.id) {
    const m = marksFile[mission]?.[lead];
    return m ? { file: `assets/audio/${lead}/${mission}.mp3`, marks: m.t, length: m.len } : null;
  },
  brief(mission) {
    const m = marksFile[mission]?.x;
    return m ? { key: `brief:${mission}`, file: `assets/audio/x/${mission}.mp3`, from: Math.max(0, m.brief[0] - 0.05), to: m.brief[1] + 0.1 } : null;
  },
  question(mission, i) {
    const q = marksFile[mission]?.x?.q?.[i];
    return q ? { key: `q:${mission}:${i}`, file: `assets/audio/x/${mission}${marksFile[mission].x.apart ? '-oral' : ''}.mp3`, from: Math.max(0, q[0] - 0.05), to: q[1] + 0.1 } : null;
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
};
let live = null;
function stopLive() { const was = live; live = null; if (was) Promise.resolve(was.t.stop()).catch(() => { /* already quiet */ }); }
