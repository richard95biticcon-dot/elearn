// Learner state: progress, settings, notes and drafts. Kept in localStorage in
// this browser. Storage can be missing or throw (private mode, sandboxed
// frames), so every access is guarded and the app works without it.

const KEY = 'promptwright.v1';

export const XP = { watched: 20, quizPerAnswer: 10, practiced: 20 };

export const RANKS = [
  { name: 'Novice', xp: 0 },
  { name: 'Apprentice', xp: 1500 },
  { name: 'Practitioner', xp: 4400 },
  { name: 'Specialist', xp: 7700 },
  { name: 'Architect', xp: 10400 },
  { name: 'Master', xp: 13300 },
];

const defaults = () => ({
  v: 1,
  lessons: {},   // id -> { watched, at, scene, quiz, quizTotal, practiced, checks: [] }
  bookmarks: [],
  notes: {},     // lesson id -> text
  drafts: {},    // lesson id -> practice attempt
  name: '',
  last: null,    // last opened lesson id
  placement: null,
  streak: { day: '', count: 0, best: 0 },
  watchSecs: 0,
  settings: { rate: 1, captions: true, voice: 'auto', voiceURI: '', autoplay: false, theme: 'auto' },
});

let state = defaults();
let storageOk = true;
const listeners = new Set();

function merge(base, saved) {
  if (!saved || typeof saved !== 'object') return base;
  const out = { ...base, ...saved };
  out.settings = { ...base.settings, ...(saved.settings || {}) };
  out.streak = { ...base.streak, ...(saved.streak || {}) };
  for (const k of ['lessons', 'notes', 'drafts']) if (!out[k] || typeof out[k] !== 'object') out[k] = {};
  if (!Array.isArray(out.bookmarks)) out.bookmarks = [];
  return out;
}

export function load(hotData) {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = merge(defaults(), JSON.parse(raw));
  } catch {
    storageOk = false;
  }
  // State handed over by the host when the page is hot-reloaded.
  if (hotData && hotData.state && typeof hotData.state === 'object') {
    const hot = merge(defaults(), hotData.state);
    if ((hot.savedAt || 0) >= (state.savedAt || 0)) state = hot;
  }
  return state;
}

let saveTimer;
function persist() {
  state.savedAt = Date.now();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (!storageOk) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      storageOk = false;
    }
  }, 150);
}

function changed(what) {
  persist();
  for (const fn of listeners) fn(what);
}

export const get = () => state;
export const snapshot = () => ({ state });
export const hasStorage = () => storageOk;
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function lesson(id) {
  return state.lessons[id] || {};
}

function edit(id, patch) {
  state.lessons[id] = { ...(state.lessons[id] || {}), ...patch };
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function touchStreak() {
  const t = today();
  const s = state.streak;
  if (s.day === t) return;
  const y = new Date();
  y.setDate(y.getDate() - 1);
  const yesterday = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
  s.count = s.day === yesterday ? s.count + 1 : 1;
  s.best = Math.max(s.best || 0, s.count);
  s.day = t;
}

export function setLast(id) {
  if (state.last === id) return;
  state.last = id;
  persist();
}

export function setScene(id, scene) {
  edit(id, { scene });
  persist();
}

export function markWatched(id, secs = 0) {
  const first = !lesson(id).watched;
  edit(id, { watched: true, at: lesson(id).at || Date.now(), scene: 0 });
  if (first) state.watchSecs = (state.watchSecs || 0) + secs;
  touchStreak();
  changed('progress');
  return first;
}

export function unmarkWatched(id) {
  edit(id, { watched: false });
  changed('progress');
}

export function setQuiz(id, score, total) {
  const prev = lesson(id);
  edit(id, { quiz: Math.max(prev.quiz || 0, score), quizTotal: total, quizLast: score });
  touchStreak();
  changed('progress');
}

export function setPracticed(id, done) {
  edit(id, { practiced: done });
  if (done) touchStreak();
  changed('progress');
}

export function setChecks(id, checks) {
  edit(id, { checks });
  persist();
}

export function toggleBookmark(id) {
  const i = state.bookmarks.indexOf(id);
  if (i >= 0) state.bookmarks.splice(i, 1);
  else state.bookmarks.unshift(id);
  changed('bookmarks');
  return i < 0;
}

export function setNote(id, text) {
  if (text) state.notes[id] = text;
  else delete state.notes[id];
  persist();
}

export function setDraft(id, text) {
  if (text) state.drafts[id] = text;
  else delete state.drafts[id];
  persist();
}

export function setName(name) {
  state.name = name;
  persist();
}

export function setPlacement(result) {
  state.placement = result;
  changed('placement');
}

export function setSetting(key, value) {
  state.settings[key] = value;
  changed('settings');
}

export function reset() {
  const keep = state.settings;
  state = defaults();
  state.settings = keep;
  changed('progress');
}

export function lessonXp(id) {
  const l = lesson(id);
  return (l.watched ? XP.watched : 0) + (l.quiz || 0) * XP.quizPerAnswer + (l.practiced ? XP.practiced : 0);
}

export function totalXp() {
  let xp = 0;
  for (const id of Object.keys(state.lessons)) xp += lessonXp(id);
  return xp;
}

export function rank(xp = totalXp()) {
  let i = 0;
  while (i + 1 < RANKS.length && xp >= RANKS[i + 1].xp) i++;
  const next = RANKS[i + 1] || null;
  return {
    index: i,
    name: RANKS[i].name,
    xp,
    next,
    toNext: next ? next.xp - xp : 0,
    frac: next ? (xp - RANKS[i].xp) / (next.xp - RANKS[i].xp) : 1,
  };
}

export const isDone = (id) => Boolean(lesson(id).watched);
export const quizPassed = (id) => (lesson(id).quiz || 0) >= 2;

export function countDone(ids) {
  let n = 0;
  for (const id of ids) if (isDone(id)) n++;
  return n;
}
