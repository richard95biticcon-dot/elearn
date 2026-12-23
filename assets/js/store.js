// The learner's record. Saved in this browser straight away, and to their
// account when there is one. The newer copy wins, mission by mission.

import { readLocal, writeLocal, readRemote, writeRemote } from './host.js';

const EMPTY = () => ({
  v: 1,
  at: 0,
  voice: { lead: 'sierra', rate: 1, chosen: false },
  missions: {},
  rides: {},       // the checkride in hand, by certification id
  certs: {},       // certificates held, by number
  own: [],         // simulators of the learner's own work
  wants: {},       // programmes asked for: { id: { at, cohort, state } }
  team: null,      // the team brief, once sent: { text, at }
  incidents: {},   // day -> { id, right }
});

let state = { ...EMPTY(), ...(readLocal() || {}) };
const listeners = new Set();

export const store = {
  get: () => state,
  on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  change(fn) {
    fn(state);
    state.at = Date.now();
    writeLocal(state);
    writeRemote(state);
    listeners.forEach((l) => l(state));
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
  replace(next) { state = { ...EMPTY(), ...next }; writeLocal(state); listeners.forEach((l) => l(state)); },
};

readRemote().then((remote) => {
  if (!remote) return;
  const merged = { ...EMPTY(), ...(remote.at > state.at ? remote : state) };
  for (const id of new Set([...Object.keys(remote.missions || {}), ...Object.keys(state.missions)])) {
    const a = remote.missions?.[id]; const b = state.missions[id];
    merged.missions[id] = !a ? b : !b ? a : a.at > b.at ? a : b;
  }
  merged.rides = { ...remote.rides, ...state.rides };
  merged.certs = { ...remote.certs, ...state.certs };
  const own = new Map([...(remote.own || []), ...(state.own || [])].map((o) => [o.id, o]));
  merged.own = [...own.values()];
  store.replace(merged);
});

export const provedOn = (id) => state.missions[id]?.proved || null;
export const isProved = (id) => Boolean(state.missions[id]?.proved);
