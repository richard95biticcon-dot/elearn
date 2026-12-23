// Where a checkride is held. On the server the exam lives there and the
// browser only sees what a candidate may see. Anywhere else it runs in this
// browser, on the same rules.

import * as ride from './engine/ride.js';
import { encode } from './engine/certify.js';
import { examContext } from './engine/examiner.js';
import { store } from './store.js';
import { host, api, shared } from './host.js';
import { mark } from './ai.js';

const post = (path, body) => api(path, { method: 'POST', body: body || {} });

function server(cert) {
  let id = null;
  const got = (res) => { id = res.ride?.id || id; return res; };
  const move = (what, pack) => async (...a) => got(await post(`ride/${id}/${what}`, pack(...a)));
  return {
    load: async () => (host.me ? got(await api(`ride/for/${cert}`)).ride : null),
    begin: async (name) => got(await post('ride', { cert, name })),
    send: move('send', (caseId) => ({ id: caseId })),
    sign: move('sign', (named) => ({ named })),
    keep: move('keep', (work) => work),
    practise: move('practise', (config) => ({ config })),
    commit: move('commit', (config) => ({ config })),
    answer: move('answer', (i, text, follow) => ({ i, text, follow })),
    async finish(field) { const res = await move('finish', () => ({ field }))(); await host.refresh(); return res; },
    byHand: () => null, // the owner marks it instead
  };
}

function browser(cert, x) {
  const read = () => { const r = store.get().rides[cert]; return r?.state ? structuredClone(r) : null; };
  const keep = (r) => { store.change((st) => { st.rides[cert] = { ...r, edited: now() }; }); return ride.view(r, x); };
  const move = (fn) => async (...a) => { const r = read(); const out = fn(r, ...a); return { ride: keep(r), out }; };
  const now = () => Date.now();
  return {
    load: async () => { const r = read(); return r && ride.view(r, x); },
    begin: async (name) => ({ ride: keep(ride.begin({ id: `${now().toString(36)}${Math.random().toString(36).slice(2, 10)}`, name, seed: 1000 + Math.floor(Math.random() * 800000), now: now(), ...x })) }),
    send: move((r, id) => ride.send(r, x, id, now())),
    sign: move((r, named) => ride.sign(r, x, named)),
    keep: move((r, work) => ride.keep(r, x, work, now())),
    practise: move((r, config) => ride.practise(r, x, config, now())),
    commit: move((r, config) => ride.commit(r, x, config, now())),
    async answer(i, text, follow) {
      const { q, good, whole } = ride.hear(read(), x, i, text, follow);
      const m = await mark(q, good, whole, examContext(x.mission, x.desk, read().config, read().sealed.total));
      return move((r) => ride.score(r, i, whole, m, 'ai'))();
    },
    // Without Claude: the points a strong answer makes, for the candidate to tick.
    byHand: (i) => ({ good: x.mission.oral[i].good, mark: (text, ticked) => move((r) => ride.score(r, i, ride.hear(r, x, i, text).whole, { score: ticked / x.mission.oral[i].good.length, note: '' }, 'self'))() }),
    async finish(field) {
      const res = await move((r) => ride.finish(r, x, { field, now: now() }))();
      const c = res.ride.certificate;
      if (c) {
        store.change((st) => { st.certs[c.id] = c; });
        shared.put('certificates', c.id, { code: encode(c), cert: c.cert, name: c.name, at: c.at }).catch(() => { /* the code still works without a record */ });
      }
      return res;
    },
  };
}

export const seatFor = (cert, x) => (host.kind === 'server' ? server(cert) : browser(cert, x));

// Every certificate this person holds: { id, cert, name, at }
export const myCertificates = () => (host.kind === 'server' ? host.me?.certificates || [] : Object.values(store.get().certs).sort((a, b) => b.at - a.at));
