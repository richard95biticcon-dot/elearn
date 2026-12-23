// Checkrides, held by the server. The sealed cases, the planted faults, the
// marking points and the clock never leave it.

import { newId } from './db.js';
import * as ride from '../assets/js/engine/ride.js';
import { labelFor } from '../assets/js/engine/sim.js';
import { examContext, firstJson, markPrompt, readMark } from '../assets/js/engine/examiner.js';

const no = (status, message, code) => Object.assign(new Error(message), { status, code });

export function rideDesk({ store, exam, claude }) {
  const x = (product) => ({ ...exam(product), product });
  const over = (r) => r.state === 'passed' || r.state === 'failed';
  const saved = (r, product, out) => { store.rides.save(r); return { ride: ride.view(r, x(product)), out }; };
  const settle = (r, product, field) => {
    ride.finish(r, x(product), { field, now: Date.now() });
    if (r.certificate) { r.certificate = store.seals.sign(r.certificate); store.certificates.add(r.user, r.certificate); }
  };

  const moves = {
    send: (r, p, b) => ride.send(r, x(p), b.id, Date.now()),
    sign: (r, p, b) => ride.sign(r, x(p), b.named),
    keep: (r, p, b) => ride.keep(r, x(p), b, Date.now()),
    practise: (r, p, b) => ride.practise(r, x(p), b.config, Date.now()),
    commit: (r, p, b) => ride.commit(r, x(p), b.config, Date.now()),
    finish: (r, p, b) => settle(r, p, b.field),
  };

  return {
    latest(user, product) { const r = store.rides.latest(user.id, product.id); return { ride: r ? ride.view(r, x(product)) : null }; },

    start(user, product, name) {
      const last = store.rides.latest(user.id, product.id);
      if (last && !over(last)) return { ride: ride.view(last, x(product)) };
      const r = { user: user.id, ...ride.begin({ id: newId(), name: name || user.name, seed: 1000 + Math.floor(Math.random() * 800000), now: Date.now(), ...x(product) }) };
      if (!user.owner && !store.places.spend(user.id, product.id)) throw no(402, 'You don\u2019t have an attempt left for this one.', 'locked');
      return saved(r, product);
    },

    async move(user, product, id, what, body) {
      const mine = () => { const r = store.rides.get(id); if (!r || r.user !== user.id) throw no(404, 'That attempt isn\u2019t yours.'); return r; };
      if (what !== 'answer') { const r = mine(); const out = moves[what](r, product, body); return saved(r, product, out); }
      const { mission, desk } = x(product);
      const i = Number(body.i);
      const { q, good, whole } = ride.hear(mine(), { mission }, i, body.text, body.follow);
      if (!claude.on) { const r = mine(); ride.wait(r, i, whole); return saved(r, product); } // a person marks it later
      const before = mine();
      const mark = readMark(firstJson(await claude.text(markPrompt(q, good, whole, examContext(mission, desk, before.config, before.sealed.total)), 'complex')), good);
      const r = mine();
      ride.hear(r, { mission }, i, body.text, body.follow); // still open? two tabs can't both answer
      ride.score(r, i, whole, mark, 'ai');
      return saved(r, product);
    },

    // ---- for the owner, when Claude isn't there to mark ----
    waiting: (productOf) => store.rides.waiting().map((r) => {
      const { mission, desk } = exam(productOf(r.cert));
      return {
        id: r.id, cert: r.cert, name: r.name, at: r.began, field: r.field, desk: desk.company, sealed: { ok: r.sealed.ok, total: r.sealed.total },
        setup: mission.controls.map((c) => ({ label: c.label, value: labelFor(c, r.config[c.id]) })),
        answers: r.oral.map((o, i) => ({ q: mission.oral[i].q, good: mission.oral[i].good, a: o.a })),
      };
    }),
    markByHand(productOf, id, marks) {
      const r = store.rides.get(id);
      if (r?.state !== 'marking') throw no(409, 'Those answers aren\u2019t waiting to be marked.');
      const product = productOf(r.cert);
      const { mission } = exam(product);
      r.oral = r.oral.map((o, i) => {
        const covered = marks?.[i]?.covered; const n = mission.oral[i].good.length;
        if (!Array.isArray(covered)) throw no(400, `Question ${i + 1} hasn\u2019t been marked.`);
        return { ...o, pending: false, score: covered.slice(0, n).filter(Boolean).length / n, note: String(marks[i].note || '').slice(0, 500), by: 'person' };
      });
      settle(r, product);
      return saved(r, product);
    },
  };
}
