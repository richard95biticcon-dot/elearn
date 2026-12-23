// The API and the front door.

import { merge } from '../assets/js/engine/merge.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { canOpen } from '../assets/js/engine/access.js';
import { decode, publicReplay, replay } from '../assets/js/engine/certify.js';
import { candidateCopy } from '../assets/js/engine/ride.js';
import { files } from './files.js';
import { rideDesk } from './rides.js';

const no = (status, message, code) => Object.assign(new Error(message), { status, code });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function createApp({ root, store, pay, claude, mail, publicUrl = '', open = false, trustProxy = false, aiPerHour = 60 }) {
  const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
  const catalog = read('content/catalog.json');
  const index = read('content/index.json');
  const product = (id) => { const p = catalog.products.find((x) => x.id === id); if (!p) throw no(404, 'We don\u2019t have a programme by that name.'); return p; };
  const desks = new Map();
  const exam = (p) => { if (!p.ride) throw no(404, 'That programme has no checkride.'); if (!desks.has(p.ride)) { const mission = read(`content/checkrides/${p.ride}.json`); desks.set(p.ride, { mission, desk: read(`content/desks/${mission.desk}.json`) }); } return desks.get(p.ride); };
  const rides = rideDesk({ store, exam, claude });
  const serve = files(root);
  const site = () => store.settings.get('site', { products: {}, cohorts: [] });
  const priceOf = (p) => site().products?.[p.id]?.price ?? p.price;

  // ---- who's asking ----
  const cookie = (req) => (req.headers.cookie || '').match(/(?:^|;\s*)sid=([\w-]+)/)?.[1];
  const secure = publicUrl.startsWith('https://');
  const setCookie = (res, token) => res.setHeader('set-cookie', `sid=${token || ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? 30 * 86400 : 0}${secure ? '; Secure' : ''}`);
  const ownsOf = (user) => (user ? store.places.of(user.id).filter((e) => e.state === 'in').map((e) => e.product) : []);
  const seen = (user) => (user ? { id: user.id, name: user.name, email: user.email, owner: Boolean(user.owner), owns: ownsOf(user), attempts: store.places.attempts(user.id), places: store.places.of(user.id).map(({ product: p, state, cohort, at }) => ({ product: p, state, cohort, at })), certificates: store.certificates.of(user.id) } : null);
  const ip = (req) => (trustProxy && String(req.headers['x-forwarded-for'] || '').split(',')[0].trim()) || req.socket.remoteAddress || '';

  const counts = new Map();
  const limit = (key, max, ms, message = 'Too many tries. Wait a few minutes.') => {
    const now = Date.now();
    if (counts.size > 20000) for (const [k, v] of counts) if (v.until < now) counts.delete(k);
    const c = counts.get(key);
    if (!c || c.until < now) counts.set(key, { n: 1, until: now + ms });
    else if (++c.n > max) throw no(429, message, 'rate_limited');
  };

  const body = (req, max = 65536) => new Promise((resolve, reject) => {
    const parts = []; let size = 0;
    req.on('data', (c) => { size += c.length; if (size > max) { reject(no(413, 'That\u2019s too much to send at once.')); req.destroy(); } else parts.push(c); });
    req.on('end', () => resolve(Buffer.concat(parts)));
    req.on('error', reject);
  });
  const json = async (req, max) => { const raw = await body(req, max); if (!raw.length) return {}; try { const v = JSON.parse(raw.toString('utf8')); if (v && typeof v === 'object') return v; } catch { /* below */ } throw no(400, 'That wasn\u2019t readable.'); };

  // Another site can't make a signed-in browser do things here.
  const sameSite = (req) => {
    const origin = req.headers.origin;
    if (origin && origin !== publicUrl && new URL(origin).host !== req.headers.host) throw no(403, 'That request came from another site.');
    if (Number(req.headers['content-length'] || 0) > 0 && !/^application\/json\b/.test(req.headers['content-type'] || '')) throw no(415, 'Send JSON.');
  };

  const signedIn = (user) => { if (!user) throw no(401, 'Sign in first.', 'signed_out'); return user; };
  const ownerOnly = (user) => { if (!signedIn(user).owner) throw no(403, 'Only the owner can do that.'); return user; };
  const password = (p) => { if (typeof p !== 'string' || p.length < 10 || p.length > 200) throw no(400, 'Use a password of at least ten characters.'); return p; };

  // ---- the certificate, as anyone may see it ----
  const certificate = (cert, { full = false } = {}) => {
    const p = product(cert.cert);
    const { mission, desk } = exam(p);
    const v = publicReplay(mission, replay(mission, cert));
    if (!full) delete v.setup;
    const { setup, seed, named, signed, ...rest } = cert;
    return { certificate: { ...rest, signed: Boolean(signed) && store.seals.ok(cert) }, desk: { name: desk.name, company: desk.company }, replay: v };
  };

  const cleanSite = (s) => {
    const https = (u) => (/^https:\/\/[^\s]+$/.test(u || '') ? String(u).slice(0, 500) : '');
    const products = {};
    for (const p of catalog.products) { const x = s.products?.[p.id]; if (!x) continue; const price = x.price === null || x.price === '' ? null : Number(x.price); products[p.id] = { ...(price === null || (price >= 0 && price < 1e6) ? { price } : {}), payUrl: https(x.payUrl) }; }
    const cohorts = (Array.isArray(s.cohorts) ? s.cohorts : []).slice(0, 60).filter((c) => catalog.products.some((p) => p.id === c.product) && /^\d{4}-\d\d-\d\d$/.test(c.starts)).map((c) => ({ id: String(c.id).slice(0, 40), product: c.product, starts: c.starts, seats: Number(c.seats) || null, host: String(c.host || '').slice(0, 80), link: https(c.link) }));
    return { products, cohorts };
  };
  // Join links for live sessions are only for people with a place.
  const siteFor = (user) => { const s = site(); const owns = ownsOf(user); return user?.owner ? s : { ...s, cohorts: (s.cohorts || []).map((c) => (owns.includes(c.product) ? c : { ...c, link: '' })) }; };

  // ---- routes ----
  const routes = {
    'GET health': () => ({ ok: true, ai: claude.on, pay: pay.on }),
    'GET me': ({ user }) => ({ user: seen(user), site: siteFor(user) }),
    'GET key': () => ({ publicKey: store.seals.publicKey() }),

    'POST join': async ({ req, res }) => {
      limit(`join:${ip(req)}`, 12, 3600000);
      const b = await json(req);
      const email = String(b.email || '').trim().toLowerCase(); const name = String(b.name || '').trim();
      if (!EMAIL.test(email) || email.length > 200) throw no(400, 'That email address doesn\u2019t look right.');
      if (!name || name.length > 80) throw no(400, 'Add your name, as it should appear on a certificate.');
      password(b.password);
      if (store.people.byEmail(email)) throw no(409, 'There\u2019s already an account with that email. Sign in instead.');
      const user = await store.people.create({ email, name, password: b.password });
      setCookie(res, store.people.signIn(user.id));
      return { user: seen(user) };
    },
    'POST login': async ({ req, res }) => {
      const b = await json(req);
      const email = String(b.email || '').trim().toLowerCase();
      limit(`login:${ip(req)}`, 40, 900000); limit(`login:${email}`, 10, 900000);
      const user = await store.people.check(email, String(b.password || '').slice(0, 200));
      if (!user) throw no(401, 'That email and password don\u2019t match.');
      setCookie(res, store.people.signIn(user.id));
      return { user: seen(user) };
    },
    'POST logout': ({ req, res }) => { store.people.signOut(cookie(req)); setCookie(res, ''); return { ok: true }; },
    'POST forgot': async ({ req }) => {
      limit(`forgot:${ip(req)}`, 8, 3600000);
      const u = store.people.byEmail(String((await json(req)).email || '').trim().toLowerCase());
      if (mail.on && u) mail.reset(u, store.people.resetLink(u.id)); // not awaited, so the answer takes as long either way
      return { ok: true, byHand: !mail.on };
    },
    'POST reset': async ({ req, res }) => {
      limit(`reset:${ip(req)}`, 20, 3600000);
      const b = await json(req); password(b.password);
      const id = store.people.useReset(String(b.token || ''));
      if (!id) throw no(400, 'That link has expired or been used. Ask for a new one.');
      await store.people.setPassword(id, b.password);
      setCookie(res, store.people.signIn(id));
      return { user: seen(store.people.byId(id)) };
    },
    'DELETE me': async ({ req, res, user }) => {
      signedIn(user); const b = await json(req);
      if (user.owner) throw no(400, 'The owner\u2019s account can\u2019t be deleted from here.');
      if (!(await store.people.check(user.email, String(b.password || '')))) throw no(401, 'That password isn\u2019t right.');
      store.people.remove(user.id); setCookie(res, '');
      return { ok: true };
    },

    'GET progress': ({ user }) => ({ data: store.progress.get(signedIn(user).id) }),
    'PUT progress': async ({ req, user }) => { signedIn(user); const b = await json(req, 1500000); if (!b.data || typeof b.data !== 'object' || Array.isArray(b.data)) throw no(400, 'That isn\u2019t a record.'); store.progress.set(user.id, merge(store.progress.get(user.id), b.data)); return { ok: true }; },

    'POST enrol': async ({ req, user }) => {
      signedIn(user); limit(`enrol:${user.id}`, 30, 3600000);
      const b = await json(req); const p = product(b.product);
      if (p.free) return { state: 'in' };
      const cohort = (site().cohorts || []).find((c) => c.id === b.cohort && c.product === p.id)?.id || null;
      const state = store.places.ask(user.id, p.id, cohort);
      if (state === 'in' && p.type !== 'certification') return { state };
      if (state === 'asked') mail.asked(user, p);
      const waiting = p.type === 'bootcamp' && !cohort;
      const price = priceOf(p); const link = site().products?.[p.id]?.payUrl;
      if (!waiting && link) return { state, url: link };
      if (!waiting && pay.on && price > 0) return { state, url: await pay.checkout({ product: p, price, user, cohort, url: publicUrl || `http://${req.headers.host}` }) };
      return { state };
    },
    'DELETE enrol': async ({ req, user }) => { signedIn(user); store.places.cancel(user.id, product((await json(req)).product).id); return { ok: true }; },
    'POST webhooks/stripe': async ({ req }) => {
      if (!pay.on) throw no(404, 'Not here.');
      const event = pay.read(await body(req, 1e6), req.headers['stripe-signature']);
      const o = event.data?.object || {};
      if (['checkout.session.completed', 'checkout.session.async_payment_succeeded'].includes(event.type) && o.payment_status === 'paid' && o.metadata?.product && store.people.byId(o.metadata.user) && !store.seenPayment(o.id)) {
        const p = product(o.metadata.product);
        store.places.give(o.metadata.user, p, { cohort: o.metadata.cohort || null, ref: o.payment_intent || o.id });
        mail.placed(store.people.byId(o.metadata.user), p);
      }
      if (event.type === 'charge.refunded' && o.refunded && !store.seenPayment(`refund:${o.id}`)) store.places.takeBack(o.payment_intent, (id) => catalog.products.find((x) => x.id === id));
      return { received: true };
    },

    'POST ai': async ({ req, user, signal }) => {
      signedIn(user);
      if (!claude.on) throw no(503, 'Claude isn\u2019t connected to this server.', 'sampling_disabled');
      limit(`ai:${user.id}`, aiPerHour, 3600000, 'That\u2019s as many questions as you can ask in an hour.');
      const b = await json(req, 700000);
      if (!Array.isArray(b.messages) || !b.messages.length || b.messages.length > 40 || !b.messages.every((m) => ['user', 'assistant'].includes(m?.role))) throw no(400, 'Send some messages.');
      const tools = (Array.isArray(b.tools) ? b.tools : []).slice(0, 16).map((t) => { if (!/^[\w-]{1,64}$/.test(t?.name || '')) throw no(400, 'That tool has a bad name.'); return { name: t.name, description: String(t.description || '').slice(0, 2000), input_schema: t.input_schema && typeof t.input_schema === 'object' ? t.input_schema : { type: 'object', properties: {} } }; });
      return claude.ask({ messages: b.messages, tools, tier: b.tier, signal });
    },

    'GET config/site': ({ user }) => ({ item: siteFor(user) }),
    'PUT config/site': async ({ req, user }) => { ownerOnly(user); const s = cleanSite(await json(req)); store.settings.set('site', s); return { ok: true, item: s }; },

    'POST team-requests': async ({ req, user }) => {
      limit(`team:${ip(req)}`, 6, 3600000); const b = await json(req);
      const email = user?.email || String(b.email || '').trim();
      if (!EMAIL.test(email)) throw no(400, 'Add an email address so somebody can reply.');
      const line = (k, label) => `${label}\n${String(b[k] || '-').slice(0, 2000)}`;
      const brief = { name: user?.name || String(b.name || '').slice(0, 80), email, text: [line('process', 'Which process?'), line('worry', 'What would a bad day look like?'), line('people', 'Who would take part?'), line('when', 'When would you like to start?')].join('\n\n') };
      store.briefs.add(brief); mail.brief(brief);
      return { ok: true };
    },

    // ---- the owner's console ----
    'GET enrollments': ({ user }) => {
      ownerOnly(user);
      const by = new Map();
      for (const e of store.places.everyone()) { if (!by.has(e.id)) by.set(e.id, { id: e.id, name: e.name, email: e.email, products: {} }); by.get(e.id).products[e.product] = { at: e.at, cohort: e.cohort, state: e.state }; }
      return { items: [...by.values(), ...store.briefs.list().map((b) => ({ id: `brief-${b.id}`, name: b.name, email: b.email, products: {}, team: { text: b.text, at: b.at } }))] };
    },
    'POST grant': async ({ req, user }) => { ownerOnly(user); const b = await json(req); const u = store.people.byId(b.user); if (!u) throw no(404, 'We don\u2019t know that person.'); const p = product(b.product); store.places.give(u.id, p, { cohort: store.places.of(u.id).find((e) => e.product === p.id)?.cohort }); mail.placed(u, p); return { ok: true }; },
    'POST reset-link': async ({ req, user }) => { ownerOnly(user); const b = await json(req); if (!store.people.byId(b.user)) throw no(404, 'We don\u2019t know that person.'); return { path: `#account-reset-${store.people.resetLink(b.user)}` }; },
    // Who has proved what, and how many tries it took. For whoever runs a team.
    'GET learners': ({ user }) => {
      ownerOnly(user);
      return { items: store.people.all().filter((u) => !u.owner).map((u) => {
        const m = store.progress.get(u.id)?.missions || {};
        return { id: u.id, name: u.name, email: u.email, owns: ownsOf(u), begun: Object.values(m).filter((x) => x.runs?.length && !x.proved).length, certificates: store.certificates.of(u.id).map((c) => c.cert),
          proved: Object.entries(m).filter(([id, x]) => index.missions[id] && x.proved).map(([id, x]) => ({ id, right: Number(x.proved.right) || 0, tries: Number(x.proved.tries) || 0, at: Number(x.proved.at) || 0, shown: Boolean(x.proved.shown) })) };
      }) };
    },
    'GET certificates': ({ user }) => { ownerOnly(user); return { items: store.certificates.list() }; },
    'GET marking': ({ user }) => { ownerOnly(user); return { items: rides.waiting(product) }; },

    // ---- certificates ----
    'POST verify': async ({ req }) => { limit(`verify:${ip(req)}`, 60, 3600000); const b = await json(req); let cert; try { cert = decode(b.code); } catch { throw no(400, 'That isn\u2019t a certificate code. Check that all of it was pasted.'); } return certificate(cert); },
    // ---- the checkride ----
    'POST ride': async ({ req, user }) => { signedIn(user); limit(`ride:${user.id}`, 20, 3600000); const b = await json(req); return rides.start(user, product(b.cert), b.name); },
  };
  const matched = [
    [/^GET verify\/([2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4})$/, ({ req, user }, id) => { limit(`verify:${ip(req)}`, 120, 3600000); const c = store.certificates.get(id); if (!c) throw no(404, 'No certificate with that number was issued here.'); return certificate(c.doc, { full: Boolean(user && (user.owner || user.id === c.user)) }); }],
    [/^GET ride\/for\/([\w-]+)$/, ({ user }, cert) => rides.latest(signedIn(user), product(cert))],
    [/^POST ride\/([\w-]+)\/(send|sign|keep|practise|commit|answer|finish)$/, async ({ req, user }, id, what) => { signedIn(user); limit(`exam:${user.id}`, 900, 3600000); const r = store.rides.get(id); if (!r) throw no(404, 'That attempt isn\u2019t yours.'); const out = await rides.move(user, product(r.cert), id, what, await json(req)); if (what === 'finish' && out.ride.state === 'marking') mail.marking(out.ride); return out; }],
    [/^POST marking\/([\w-]+)$/, async ({ req, user }, id) => { ownerOnly(user); const r = rides.markByHand(product, id, (await json(req)).marks); const owner = store.rides.get(id); mail.marked(store.people.byId(owner.user), owner); return { state: r.ride.state }; }],
  ];

  // ---- paid files ----
  const gate = (user) => (path) => {
    const owns = ownsOf(user); const free = open || user?.owner;
    const needs = path.match(/^content\/missions\/([\w-]+)\.json$/)?.[1] || path.match(/^assets\/audio\/[\w-]+\/([a-z]+-[a-z]+)\.mp3$/)?.[1];
    if (needs && index.missions[needs] && !free && !canOpen(needs, owns, catalog, index)) throw no(402, 'This desk is part of a programme.', 'locked');
    const [, ride, questions] = path.match(/^content\/checkrides\/([\w-]+)\.json$/) || path.match(/^assets\/audio\/x\/(level\d-[a-z]+)(-oral)?\.mp3$/) || [];
    if (ride) {
      const p = catalog.products.find((x) => x.ride === ride);
      if (p && !user?.owner && !(user && (store.places.attempts(user.id)[p.id] || store.rides.latest(user.id, p.id)))) throw no(402, 'You need an attempt to open this one.', 'locked');
      // The examiner's questions can't be heard until the setup is handed in.
      if (questions && !user?.owner && ['audit', 'desk', undefined].includes(user && p && store.rides.latest(user.id, p.id)?.state)) throw no(402, 'The questions come after the desk.', 'locked');
      if (path.endsWith('.json')) return candidateCopy;
    }
    return null;
  };

  const HEAD = {
    'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'permissions-policy': 'camera=(), geolocation=()',
    'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    ...(secure ? { 'strict-transport-security': 'max-age=31536000' } : {}),
  };

  return async function handle(req, res) {
    for (const [k, v] of Object.entries(HEAD)) res.setHeader(k, v);
    const path = req.url.split('?')[0];
    const send = (status, data) => { if (res.headersSent) return; const b = JSON.stringify(data); res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'content-length': Buffer.byteLength(b) }); res.end(b); };
    try {
      const user = store.people.fromToken(cookie(req));
      if (path.startsWith('/api/')) {
        const name = `${req.method} ${path.slice(5)}`;
        if (!['GET', 'HEAD'].includes(req.method) && name !== 'POST webhooks/stripe') sameSite(req);
        const stop = new AbortController(); res.on('close', () => { if (!res.writableEnded) stop.abort(); });
        const ctx = { req, res, user, signal: stop.signal };
        if (Object.hasOwn(routes, name)) return send(200, await routes[name](ctx));
        for (const [re, fn] of matched) { const m = name.match(re); if (m) return send(200, await fn(ctx, ...m.slice(1))); }
        return send(404, { error: 'There\u2019s nothing here.' });
      }
      if (!['GET', 'HEAD'].includes(req.method)) return send(405, { error: 'Not that way.' });
      if (await serve(req, res, path, gate(user))) return undefined;
      return send(404, { error: 'There\u2019s nothing here.' });
    } catch (e) {
      if (!e.status) console.error(e);
      return send(e.status || 500, { error: e.status ? e.message : 'Something broke on our side.', ...(e.code ? { code: e.code } : {}) });
    }
  };
}
