// Runs inside the page before anything else. A stand-in for what claude.ai
// gives a published page: same shapes, same limits, canned answers. It refuses
// whatever the real one refuses, so a mistake shows up here and not in front
// of a learner.
(() => {
  const opts = window.__tools || {};
  const log = (window.__log = { asked: [], spoke: [], saved: [], wrong: [], db: [] });
  const fail = (code, message = code) => ({ code, message });
  const wrong = (what) => { log.wrong.push(what); return fail('invalid_request', what); };
  const later = (ms) => new Promise((r) => setTimeout(r, ms));

  // ---- asking Claude ----
  const text = (m) => (typeof m.content === 'string' ? m.content : '');
  const answer = (input) => {
    const all = typeof input === 'string' ? input : input.map(text).join('\n');
    if (all.includes('You are an examiner')) {
      const said = all.split('<answer>').at(-1); const n = (all.match(/^\d+\. /gm) || []).length; const thin = /\bthin\b/.test(said) && !/Follow-up/.test(said);
      return JSON.stringify({ covered: Array.from({ length: n }, (_, i) => !thin || i === 0), note: 'Clear, and it names the evidence.', followup: thin ? 'What would you look at first?' : '' });
    }
    if (all.includes('You design training simulators')) return (opts.simulators || []).shift() || 'no idea';
    return 'Start with the tool. It\u2019s the only thing that can say no every time.\n\nThen look at what got through.';
  };
  async function sample(input, o = {}) {
    if (Object.prototype.toString.call(o) !== '[object Object]') throw wrong('options must be a plain object');
    if (typeof input !== 'string') {
      if (!Array.isArray(input) || input[0]?.role !== 'user' || input.at(-1)?.role !== 'user') throw wrong('turns must start and end on user');
      if (input.some((m) => !['user', 'assistant'].includes(m.role) || !text(m).trim())) throw wrong('a turn has a bad role or no text');
    } else if (!input.trim()) throw wrong('empty input');
    if (o.signal && !(o.signal instanceof AbortSignal)) throw wrong('signal must be an AbortSignal');
    if (o.modelTier && !['quick', 'default', 'complex'].includes(o.modelTier)) throw wrong(`unknown modelTier ${o.modelTier}`);
    if (o.tools) {
      if (o.cache) throw wrong('cache cannot be used with tools');
      const names = new Set();
      for (const t of o.tools) {
        if (!/^[\w-]{1,128}$/.test(t.name) || names.has(t.name)) throw wrong(`bad tool name ${t.name}`);
        names.add(t.name);
        if (!t.description || t.description.length > 1024) throw wrong(`bad description on ${t.name}`);
        if (t.inputSchema && (t.inputSchema.type !== 'object' || JSON.stringify(t.inputSchema).length > 4096)) throw wrong(`bad schema on ${t.name}`);
        if (typeof t.execute !== 'function') throw wrong(`no execute on ${t.name}`);
      }
    }
    log.asked.push({ text: typeof input === 'string' ? input : input.map((m) => `${m.role}: ${text(m)}`).join('\n'), tier: o.modelTier || 'default', tools: (o.tools || []).map((t) => t.name) });
    const mine = log.asked.at(-1);
    if (opts.ai) throw fail(opts.ai);
    await later(opts.slow || 40);
    if (o.signal?.aborted) throw fail('cancelled');
    const used = [];
    for (const [name, args] of opts.calls || []) {
      const t = (o.tools || []).find((x) => x.name === name);
      if (!t) { used.push([name, 'no such tool']); continue; }
      const stop = new AbortController(); o.signal?.addEventListener('abort', () => stop.abort());
      const limit = setTimeout(() => stop.abort(), opts.patience || 150000);
      const out = await t.execute(args, { signal: stop.signal }); clearTimeout(limit);
      if (o.signal?.aborted) throw fail('cancelled');
      used.push([name, out]);
    }
    mine.used = used;
    const full = answer(input); let sent = '';
    for (const w of full.match(/\S+\s*/g) || []) { if (o.signal?.aborted) throw { ...fail('cancelled'), text: sent }; sent += w; o.onText?.({ text: sent, delta: w }); if (full.length < 400) await later(1); }
    return { text: full, truncated: false, modelTierApplied: o.modelTier || 'default' };
  }
  sample.json = async (input, o) => { const { text: t } = await sample(input, o); try { return JSON.parse(t); } catch { throw { ...fail('invalid_json'), text: t }; } };
  sample.limits = async () => ({ maxPromptBytes: 262144, tools: { maxCount: 32 } });

  // ---- speech ----
  const hears = { tts: [], line: [], state: [], partial: [], final: [] };
  let reading = null;
  const tts = {
    async speak(what, o = {}) {
      const lines = typeof what === 'string' ? [{ text: what }] : what;
      if (!lines.length || lines.length > 100 || lines.some((l) => !l.text?.trim() || l.text.length > 2000)) { log.wrong.push('bad speech lines'); throw fail('invalid_argument'); }
      for (const v of [o.voice, ...lines.map((l) => l.voice)]) if (v && !['buttery', 'airy', 'glassy', 'rounded'].includes(v)) log.wrong.push(`no such voice ${v}`);
      if (lines.some((l) => l.voice) && !lines.every((l) => l.voice)) log.wrong.push('some lines have a voice and some don\u2019t');
      if (opts.tts) throw fail(opts.tts);
      reading?.end('replaced');
      log.spoke.push({ lines, ...o });
      const each = (opts.talk || 500) / lines.length; const mine = [];
      lines.forEach((l, i) => mine.push(setTimeout(() => hears.line.forEach((f) => f({ line: i, ...(l.id ? { id: l.id } : {}) })), each * i)));
      return new Promise((done, no) => { const t = setTimeout(() => { reading = null; done({ playedMs: 900 }); }, opts.talk || 500); reading = { end: (reason) => { clearTimeout(t); mine.forEach(clearTimeout); reading = null; no({ ...fail('stopped'), reason }); } }; });
    },
    stop: async () => { reading?.end('stopped'); }, pause: async () => {}, resume: async () => {}, active: () => Boolean(reading), voices: async () => ['buttery', 'airy', 'glassy', 'rounded'], onState: (f) => { hears.tts.push(f); return () => {}; }, onLine: (f) => { hears.line.push(f); return () => { hears.line.splice(hears.line.indexOf(f), 1); }; }, setRate: () => {},
  };
  let mic = 'idle';
  const turn = (state, reason) => { mic = state; hears.state.forEach((f) => f({ state, ...(reason ? { reason } : {}) })); };
  const dictation = {
    start() {
      if (!navigator.userActivation?.isActive) { log.wrong.push('microphone started without a click'); return Promise.reject(fail('no_gesture')); }
      if (mic !== 'idle') return Promise.resolve();
      turn('starting');
      return new Promise((ok, no) => setTimeout(() => {
        if (opts.mic) { turn('idle', opts.mic); no(fail(opts.mic)); return; }
        turn('listening'); ok();
        const say = [['partial', 'the limit'], ['partial', 'the limit belongs'], ['final', 'the limit belongs in the tool'], ['partial', ''], ['partial', ' because'], ['final', ' because it can refuse.'], ['partial', '']];
        say.forEach(([k, t], i) => setTimeout(() => mic === 'listening' && hears[k].forEach((f) => f({ text: t })), 40 * (i + 1)));
      }, 30));
    },
    async stop() { if (mic === 'idle') return; turn('finishing'); await later(20); turn('idle', 'stopped'); },
    active: () => mic !== 'idle',
    onPartial: (f) => { hears.partial.push(f); return () => {}; }, onFinal: (f) => { hears.final.push(f); return () => {}; }, onState: (f) => { hears.state.push(f); return () => {}; },
  };

  // ---- files ----
  const KINDS = /\.(gif|png|jpe?g|webp|mp4|webm|mov|txt|json|md|docx|pptx|epub|csv|ttf|html|svg|pdf|xlsx|zip|fig|ics|mp3|m4a|tiff?|otf|woff2|psd|ai|sketch|ste?p|stl|3mf)$/i;
  const downloads = { async save({ filename, data }) {
    if (!KINDS.test(filename)) { log.wrong.push(`cannot save ${filename}`); throw fail('rejected_extension'); }
    if (opts.save) throw fail(opts.save);
    log.saved.push({ filename, data }); return { status: 'saved' };
  } };

  // ---- the shared database: documents at even paths, rules as declared ----
  const KEY = '__db';
  const docs = () => JSON.parse(localStorage.getItem(KEY) || '{}');
  const put = (d) => localStorage.setItem(KEY, JSON.stringify(d));
  if (opts.docs && !localStorage.getItem(KEY)) put(opts.docs);
  const me = opts.me || { id: 'u_robin', name: 'Robin Vale' };
  const owner = Boolean(opts.owner);
  const level = owner ? 'owner' : opts.level || 'interact';
  const RANK = { view: 0, interact: 1, admin: 2, owner: 3 };
  const rules = opts.rules || [];
  const may = (path, act) => {
    if (path.startsWith('data/users/')) return path.startsWith(`data/users/${me.id}/`) && (act === 'read' || RANK[level] >= 1);
    let need = act === 'read' ? 'view' : 'interact';
    for (const r of rules) {
      if (r.path.endsWith('/{self}')) { const at = r.path.replace('{self}', me.id); if (path === at || path.startsWith(`${at}/`)) need = r[act] || need; } else if (path === r.path || path.startsWith(`${r.path}/`)) need = r[act] || need;
    }
    return RANK[level] >= RANK[need];
  };
  const path = (p, parity) => {
    const seg = String(p).split('/');
    if (seg.length % 2 !== parity || seg.some((x) => !/^[\w\-.~:@+]+$/.test(x))) { log.wrong.push(`bad path ${p}`); throw new TypeError(`bad path ${p}: ${seg.length} segments`); }
    return p;
  };
  const deep = (o) => { Object.values(o || {}).forEach((v) => v && typeof v === 'object' && deep(v)); return Object.freeze(o); };
  const snap = (p, d) => ({ id: p.split('/').at(-1), exists: d !== undefined, data: () => (d === undefined ? undefined : deep(structuredClone(d))), metadata: { fromCache: false, hasPendingWrites: false } });
  const busy = new Set();
  const doc = (p) => { path(p, 0); return {
    id: p.split('/').at(-1), path: p,
    async get() { await later(5); if (opts.db) throw fail(opts.db); const d = docs()[p]; return snap(p, may(p, 'read') ? d : undefined); },
    async set(v) {
      if (busy.has(p)) log.wrong.push(`two writes at once to ${p}`);
      busy.add(p); await later(5); busy.delete(p);
      if (opts.db) throw fail(opts.db);
      if (!v || typeof v !== 'object' || Array.isArray(v) || new Blob([JSON.stringify(v)]).size > 256 * 1024) { log.wrong.push(`bad body for ${p}`); throw fail('invalid_argument'); }
      if (!may(p, 'write')) { log.db.push(['refused', p]); throw fail('invalid_argument'); }
      log.db.push(['set', p]); put({ ...docs(), [p]: v });
    },
    async delete() { if (!may(p, 'write')) throw fail('invalid_argument'); const d = docs(); delete d[p]; log.db.push(['delete', p]); put(d); },
  }; };
  const collection = (c) => { path(c, 1); return {
    path: c, doc: (id) => doc(`${c}/${id}`),
    async get() { await later(5); if (opts.db) throw fail(opts.db); const list = Object.entries(docs()).filter(([k]) => k.startsWith(`${c}/`) && k.split('/').length === c.split('/').length + 1 && may(k, 'read')).map(([k, v]) => snap(k, v)); return { docs: list, size: list.length, empty: !list.length, metadata: { fromCache: false, hasPendingWrites: false } }; },
  }; };

  const people = { [me.id]: me.name, ...(opts.people || {}) };
  const user = {
    id: async () => me.id, isOwner: async () => owner, canEdit: async () => owner, can: async () => RANK[level] >= 1,
    me: async () => ({ id: me.id, name: me.name, avatarUrl: 'data:,', color: '#345', email: null, isOwner: owner, canEdit: owner }),
    profiles: async (ids) => Object.fromEntries([].concat(ids).map((id) => [id, { id, name: people[id] || '', avatarUrl: 'data:,', color: '#345', email: null, isMe: id === me.id, guest: false, roles: null }])),
  };
  const caps = { sample, tts, dictation, downloads, user, db: { doc, collection } };
  const kept = {};
  window.claude = { use: (n) => (kept[n] ??= later(opts.late || 30).then(() => ((opts.without || []).includes(n) ? null : caps[n] || null))) };
  window.__docs = docs;
})();
