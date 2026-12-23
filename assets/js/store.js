// The learner's record. Saved in this browser straight away, and to their
// account when there is one. See engine/merge.js for how two copies meet.

import { host, readLocal, writeLocal, openVault } from './host.js';
import { merge } from './engine/merge.js';

const EMPTY = () => ({
  v: 1,
  at: 0,
  who: null,       // whose record this is, once they have signed in
  voice: { lead: 'sierra', rate: 1, chosen: false },
  missions: {},
  rides: {},       // the checkride in hand, by certification id
  certs: {},       // certificates held, by number
  own: [],         // simulators of the learner's own work
  gone: {},        // simulators removed: { id: when }
  wants: {},       // programmes asked for: { id: { at, cohort, state } }
  team: null,      // the team brief, once sent: { text, at }
  incidents: {},   // day -> { id, right }
});

let state = { ...EMPTY(), ...(readLocal() || {}) };
const listeners = new Set();
const tell = () => listeners.forEach((l) => l(state));

export const store = {
  get: () => state,
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  change(fn) {
    fn(state);
    state.at = Date.now();
    writeLocal(state);
    clearTimeout(timer);
    timer = setTimeout(sync, 1500);
    tell();
  },
  mission(id) {
    return state.missions[id] || { stage: 'break', runs: [], at: 0 };
  },
  edit(id, fn) {
    this.change((st) => {
      const m = (st.missions[id] ??= { stage: 'break', runs: [], at: 0 });
      fn(m);
      m.at = Date.now();
      if (m.runs.length > 14) m.runs = m.runs.slice(-14);
    });
  },
  addOwn(made) { this.change((st) => { const o = { ...made, at: Date.now() }; st.own = [o, ...st.own.filter((x) => x.id !== o.id)].slice(0, 6); }); },
  dropOwn(id) { this.change((st) => { st.own = st.own.filter((x) => x.id !== id); st.gone = { ...st.gone, [id]: Date.now() }; }); },
  // Saves now rather than in a moment. Before leaving, signing in or out.
  sync: () => { clearTimeout(timer); return sync(); },
  // Signing out of a shared computer leaves nothing behind for the next person.
  forget() { clearTimeout(timer); vault = null; vaultOf = null; state = EMPTY(); writeLocal(null); tell(); },
};

let timer = 0; let vault = null; let vaultOf = null; let busy = null; let next = null;

// Read what is saved, add what is new here, save the result. If the read
// fails nothing is written, and the next change tries again.
function sync() {
  if (busy) return (next ??= busy.then(() => { next = null; return sync(); }));
  busy = meet().catch(() => { /* offline, or refused: this browser's copy stands */ }).finally(() => { busy = null; });
  return busy;
}
async function meet() {
  const id = host.me?.id;
  if (!id) return;
  if (vaultOf !== id) { vault = await openVault(); vaultOf = vault ? id : null; }
  if (!vault) return;
  const saved = await vault.read();
  if (host.me?.id !== id) return;
  const both = { ...EMPTY(), ...merge(saved, state.who && state.who !== id ? EMPTY() : state), who: id };
  const fresh = JSON.stringify(both) !== JSON.stringify(state);
  state = both;
  if (fresh) { writeLocal(state); tell(); }
  if (JSON.stringify(saved) !== JSON.stringify(state)) await vault.write(state);
}

let seen = null;
const met = () => { const id = host.me?.id || null; if (id && id !== seen) { seen = id; sync(); } };
host.on(met);
host.ready.then(met);

export const provedOn = (id) => state.missions[id]?.proved || null;
export const isProved = (id) => Boolean(state.missions[id]?.proved);
