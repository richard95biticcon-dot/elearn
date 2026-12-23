// Where this copy is running, and what that place can do.
//
//   artifact   a page on claude.ai: Claude, speech, a small database, sign-in
//   server     the server in /server: accounts, payments, signed certificates
//   static     plain files: everything simulated works, progress stays local
//
// Every capability may be missing and may arrive late. Nothing here blocks the
// first paint, and every caller has a path for "not available".

const KEY = 'checkride';
const listeners = new Set();
const ready = {};

export const host = {
  kind: 'static',
  me: null,            // { id, name, owner }
  site: {},            // settings saved by the owner
  pay: false,          // the server can take card payments
  has: { ai: false, tts: false, mic: false, save: false, share: false },
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  // Runs fn now and on every change, until the element has come and gone.
  watch(el, fn) { let was = false; const off = host.on(() => { if (el.isConnected) was = true; else if (was) { off(); return; } fn(); }); fn(); },
  ready: null,
  // Asks the server again who this is and what they have.
  async refresh() { if (host.kind !== 'server') return; const { user, site } = await api('me').catch(() => ({ user: host.me, site: host.site })); host.me = user; host.site = site || {}; changed(); },
};
// Something that worked a moment ago has been switched off.
host.lost = (what) => { if (host.has[what]) { host.has[what] = false; changed(); } };
const changed = () => listeners.forEach((fn) => { try { fn(host); } catch (e) { console.error(e); } });

const cap = (name) => (ready[name] ??= (async () => {
  try { return (await window.claude?.use?.(name)) || null; } catch { return null; }
})());

async function api(path, options = {}) {
  const res = await fetch(`api/${path}`, {
    credentials: 'same-origin',
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers || {}) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `The server answered ${res.status}`), { code: data.code || res.status });
  return data;
}

host.ready = (async () => {
  if (window.claude?.use) {
    host.kind = 'artifact';
    changed();
    const [user, db, sample, tts, dictation, downloads] = ['user', 'db', 'sample', 'tts', 'dictation', 'downloads'].map(cap);
    sample.then((x) => { host.has.ai = Boolean(x); changed(); });
    tts.then((x) => { host.has.tts = Boolean(x); changed(); });
    dictation.then((x) => { host.has.mic = Boolean(x); changed(); });
    downloads.then((x) => { host.has.save = Boolean(x); changed(); });
    const u = await user;
    if (u) {
      const me = await u.me().catch(() => null);
      if (me?.id) host.me = { id: me.id, name: me.name || '', owner: Boolean(me.isOwner) };
    }
    const d = await db;
    host.has.share = Boolean(d);
    if (d) { try { const snap = await d.doc('config/site').get(); if (snap.exists) host.site = snap.data(); } catch { /* not set yet */ } }
    changed();
    return host;
  }
  try {
    const res = await fetch('api/health', { signal: AbortSignal.timeout(2500) });
    const info = res.ok && (res.headers.get('content-type') || '').includes('json') ? await res.json() : null;
    if (info?.ok) {
      host.kind = 'server';
      host.has.ai = Boolean(info.ai);
      host.pay = Boolean(info.pay);
      host.has.share = true;
      const { user, site } = await api('me').catch(() => ({}));
      host.me = user || null;
      host.site = site || {};
    }
  } catch { /* plain files */ }
  host.has.save = true;
  host.has.mic = Boolean((globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition) && globalThis.isSecureContext);
  changed();
  return host;
})();

// ---- the learner's own record -------------------------------------------

export function readLocal() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}
export function writeLocal(data) {
  try { if (data) localStorage.setItem(KEY, JSON.stringify(data)); else localStorage.removeItem(KEY); } catch { /* private window or full */ }
}

// Where this person's record is kept when they're signed in, or null. Reading
// throws if the answer isn't certain, so "couldn't look" is never mistaken for
// "nothing there" and written over.
export async function openVault() {
  if (!host.me?.id) return null;
  if (host.kind === 'server') return { read: async () => (await api('progress')).data, write: (data) => api('progress', { method: 'PUT', body: { data } }) };
  const db = host.kind === 'artifact' && await cap('db');
  if (!db) return null;
  // One document for the record and one for each simulator they made, because a
  // document has a size limit and a simulator is large.
  const mine = db.collection(`data/users/${host.me.id}`);
  const stored = new Map();
  return {
    async read() {
      const snap = await mine.get();
      if (snap.metadata?.fromCache && !snap.docs.length) throw new Error('Not known yet');
      let data = null; const own = [];
      for (const d of snap.docs) {
        const { json } = d.data() || {};
        if (typeof json !== 'string') continue;
        stored.set(d.id, json);
        try { const v = JSON.parse(json); if (d.id === 'progress') data = v; else if (d.id.startsWith('own-')) own.push(v); } catch { /* skip a damaged one */ }
      }
      return data || own.length ? { ...data, own } : null;
    },
    async write({ own = [], ...rest }) {
      let main = JSON.stringify(rest);
      if (main.length > 170000) main = JSON.stringify({ ...rest, missions: Object.fromEntries(Object.entries(rest.missions || {}).map(([k, m]) => [k, { ...m, runs: (m.runs || []).slice(-3), asked: (m.asked || []).slice(-2) }])) });
      const docs = new Map([['progress', main], ...own.map((o) => [o.id, JSON.stringify(o)])]);
      for (const [id, json] of docs) if (stored.get(id) !== json) { await mine.doc(id).set({ json, at: Date.now() }); stored.set(id, json); }
      for (const id of [...stored.keys()]) if (id.startsWith('own-') && !docs.has(id)) { await mine.doc(id).delete(); stored.delete(id); }
    },
  };
}

// ---- shared records: site settings, enrolments, issued certificates ------

export const shared = {
  async list(name) {
    await host.ready;
    if (host.kind === 'server') return (await api(name)).items;
    const db = await cap('db');
    if (!db) return [];
    const snap = await db.collection(name).get();
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  },
  async get(name, id) {
    await host.ready;
    if (host.kind === 'server') return (await api(`${name}/${encodeURIComponent(id)}`)).item;
    const db = await cap('db');
    if (!db) return null;
    const snap = await db.doc(`${name}/${id}`).get();
    return snap.exists ? { id, ...snap.data() } : null;
  },
  async put(name, id, value) {
    await host.ready;
    if (host.kind === 'server') return api(`${name}/${encodeURIComponent(id)}`, { method: 'PUT', body: value });
    const db = await cap('db');
    if (!db) throw new Error('This copy has nowhere to save that yet.');
    await db.doc(`${name}/${id}`).set(value);
    return { ok: true };
  },
};
export async function saveSite(site) {
  await shared.put('config', 'site', site);
  host.site = site;
  changed();
}
export { api, cap };

// ---- files ----------------------------------------------------------------

// claude.ai only saves certain kinds of file, so code travels as text there.
const SAVES = /\.(txt|json|md|csv|html)$/;

// Resolves to 'saved', 'declined' or 'unavailable'.
export async function saveFile(filename, text) {
  if (host.kind === 'artifact') {
    const d = await cap('downloads');
    if (!d) return 'unavailable';
    try { await d.save({ filename: SAVES.test(filename) ? filename : `${filename}.txt`, data: text }); return 'saved'; }
    catch (e) { return ['declined', 'rate_limited'].includes(e?.code) ? 'declined' : 'unavailable'; }
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return 'saved';
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
// Saves a file, or copies it where saving isn't possible. Returns what to say.
export async function give(filename, text) {
  const done = await saveFile(filename, text);
  if (done === 'saved') return host.kind === 'artifact' && !SAVES.test(filename) ? 'Saved as text. Take .txt off the end of its name to run it.' : 'Saved';
  if (done === 'declined') return 'Not saved';
  return (await copyText(text)) ? 'Copied. Paste it anywhere.' : 'Saving isn\u2019t available here.';
}
