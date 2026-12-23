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
  ready: null,
  // Asks the server again who this is and what they have.
  async refresh() { if (host.kind !== 'server') return; const { user, site } = await api('me').catch(() => ({ user: host.me, site: host.site })); host.me = user; host.site = site || {}; changed(); },
};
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
      const [id, me, owner] = await Promise.all([u.id().catch(() => null), u.me().catch(() => null), u.isOwner().catch(() => false)]);
      if (id) host.me = { id, name: me?.name || me?.displayName || '', owner };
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
  changed();
  return host;
})();

// ---- the learner's own record -------------------------------------------

export function readLocal() {
  try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; }
}
export function writeLocal(data) {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private window or full */ }
}

export async function readRemote() {
  await host.ready;
  try {
    if (host.kind === 'artifact' && host.me) {
      const db = await cap('db');
      const snap = await db?.doc(`data/users/${host.me.id}/progress`).get();
      return snap?.exists ? JSON.parse(snap.data().json) : null;
    }
    if (host.kind === 'server' && host.me) return (await api('progress')).data;
  } catch { /* offline: the local copy stands */ }
  return null;
}

let pending;
export function writeRemote(data) {
  clearTimeout(pending);
  pending = setTimeout(async () => {
    try {
      if (host.kind === 'artifact' && host.me) {
        const db = await cap('db');
        await db?.doc(`data/users/${host.me.id}/progress`).set({ json: JSON.stringify(data), at: Date.now() });
      } else if (host.kind === 'server' && host.me) await api('progress', { method: 'PUT', body: { data } });
    } catch { /* tried again on the next change */ }
  }, 1200);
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

export async function saveFile(filename, text) {
  if (host.kind === 'artifact') {
    const d = await cap('downloads');
    if (d) { await d.save({ filename, data: text }); return true; }
    return false;
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}
