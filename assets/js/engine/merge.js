// Two copies of one learner's record become one. Mission by mission the newer
// copy wins, so a phone and a laptop can both be used without losing work.

const plain = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
const when = (x) => Math.max(Number(x?.at) || 0, Number(x?.edited) || 0);

function newest(a, b) {
  const out = { ...plain(a) };
  for (const [k, v] of Object.entries(plain(b))) if (!(k in out) || when(v) >= when(out[k])) out[k] = v;
  return out;
}
// What someone proved or wrote stays, even if a newer copy of the same desk
// was begun on a device that hadn't heard about it.
function desks(a, b) {
  const out = newest(a, b);
  for (const [id, m] of Object.entries(out)) {
    const other = [plain(a)[id], plain(b)[id]].find((x) => x && x !== m);
    if (other) out[id] = { ...m, ...(other.proved && !m.proved ? { proved: other.proved } : {}), ...(other.work && !m.work ? { work: other.work } : {}) };
  }
  return out;
}
const byId = (list) => Object.fromEntries((Array.isArray(list) ? list : []).filter((o) => o?.id).map((o) => [o.id, o]));

export const OWN_MAX = 6;

export function merge(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  const [old, late] = when(b) >= when(a) ? [a, b] : [b, a];
  const gone = { ...plain(old.gone) };
  for (const [id, at] of Object.entries(plain(late.gone))) gone[id] = Math.max(at, gone[id] || 0);
  return {
    ...old, ...late,
    missions: desks(a.missions, b.missions),
    rides: newest(a.rides, b.rides),
    certs: newest(a.certs, b.certs),
    wants: newest(a.wants, b.wants),
    incidents: { ...plain(old.incidents), ...plain(late.incidents) },
    team: when(b.team) >= when(a.team) ? b.team || a.team || null : a.team,
    gone,
    // Something removed on one device stays removed on the others.
    own: Object.values(newest(byId(a.own), byId(b.own))).filter((o) => !(gone[o.id] >= when(o))).sort((x, y) => when(y) - when(x)).slice(0, OWN_MAX),
  };
}
