// One checkride, from the first tick of the clock to the certificate. The page
// and the server both run on these rules, so a pass means the same in either.
// Every function changes the ride record it is given, or throws and says why.

import { plantFaults, probe } from './audit.js';
import { PASS, certificateId, packSetup, publicReplay, publicRuns, replay } from './certify.js';
import { casesIn, prove, runShift, settingsOf, startConfig } from './sim.js';

export const FAULTS = 3;     // planted in the desk at level three
export const PROBES = 8;     // cases an examiner candidate may send in
export const GRACE = 45000;  // a slow connection shouldn't cost anyone their exam

const no = (message, status = 409) => Object.assign(new Error(message), { status });
const during = (r, ...states) => { if (!states.includes(r.state)) throw no('That part of the checkride is already over.'); };
const inTime = (r, now) => { if (now > r.ends + GRACE) throw no('The clock has stopped. What you had is handed in as it stands.'); };
const clip = (text, n) => String(text ?? '').trim().slice(0, n);

export function setupFrom(mission, config) {
  return Object.fromEntries(mission.controls.map((c) => {
    const v = settingsOf(c).find((x) => String(x) === String(config?.[c.id]));
    if (v === undefined) throw no(`That isn\u2019t a setting for \u201c${c.label}\u201d.`, 400);
    return [c.id, v];
  }));
}
const namesFrom = (mission, named) => [...new Set((named || []).map(String))].filter((id) => mission.controls.some((c) => c.id === id)).slice(0, FAULTS);

export function begin({ id, mission, product, name, seed, now }) {
  if (!clip(name, 80)) throw no('Put the name you want on the certificate.', 400);
  const first = product.audit ? plantFaults(mission, seed, FAULTS).config : startConfig(mission);
  return {
    id, cert: product.id, name: clip(name, 80), seed, state: product.audit ? 'audit' : 'desk',
    began: now, ends: now + product.minutes * 60000, first, config: { ...first },
    probes: [], named: [], runs: [], oral: [], field: '',
  };
}

// ---- level three: find what's wrong ----
export function send(r, { mission }, caseId, now) {
  during(r, 'audit'); inTime(r, now);
  if (!casesIn(mission, 'practice').some((c) => c.id === caseId)) throw no('That case isn\u2019t on this desk.', 404);
  if (!r.probes.includes(caseId)) {
    if (r.probes.length >= PROBES) throw no('That was the last one.');
    r.probes.push(caseId);
  }
  return probe(mission, r.first, caseId);
}
export function sign(r, { mission }, named) {
  during(r, 'audit');
  r.named = namesFrom(mission, named);
  r.state = 'desk';
}

// ---- the desk ----
// What a candidate sees of a run: what happened and what should have, and not why.
const plain = (shift) => ({
  right: shift.right, harm: shift.harm, minutes: shift.minutes, cost: shift.cost,
  results: shift.results.map((x) => ({ id: x.id, do: x.do, n: x.n, harm: x.harm, minutes: x.minutes, steps: x.steps, say: x.say, should: x.case.right })),
});
export function practise(r, { mission, product }, config, now) {
  during(r, 'desk'); inTime(r, now);
  if (r.runs.length >= product.practice) throw no('No practice runs left.');
  r.config = setupFrom(mission, config);
  const shift = plain(runShift(mission, r.config, { seed: r.seed + r.runs.length + 1 }));
  r.runs.push({ right: shift.right, harm: shift.harm, minutes: shift.minutes, cost: shift.cost });
  return shift;
}
// Kept as they work, so a closed laptop loses nothing.
export function keep(r, { mission }, { config, named }, now) {
  if (now > r.ends + GRACE) return;
  if (r.state === 'desk' && config) r.config = setupFrom(mission, config);
  if (r.state === 'audit' && named) r.named = namesFrom(mission, named);
}
export function commit(r, { mission }, config, now) {
  during(r, 'audit', 'desk');
  if (r.state === 'desk' && config && now <= r.ends + GRACE) r.config = setupFrom(mission, config);
  r.spent = Math.min(now, r.ends) - r.began;
  r.sealed = publicRuns(prove(mission, r.config, { seedBase: r.seed }));
  r.state = 'oral';
}

// ---- the examiner ----
// One follow-up at most, and only the last question can still be open.
export function hear(r, { mission }, i, text, follow) {
  during(r, 'oral');
  const q = mission.oral[i]; const before = r.oral[i];
  if (!q || i > r.oral.length || (before && !(follow && before.followup && i === r.oral.length - 1))) throw no('That question has been answered.');
  const said = clip(text, 6000);
  if (said.length < 25) throw no('Say a bit more than that.', 400);
  return { q: q.q, good: q.good, whole: before ? `${before.a}\n\n[Follow-up: ${before.followup}]\n${said}` : said };
}
export function score(r, i, whole, mark, by) {
  const before = r.oral[i];
  const followup = !before && by === 'ai' && mark.score < 0.75 ? clip(mark.followup, 300) : '';
  r.oral[i] = { a: whole, score: Math.max(before?.score || 0, mark.score), note: clip(mark.note, 500), by, followup };
}
export const wait = (r, i, whole) => { r.oral[i] = { a: whole, pending: true, score: 0, note: '', by: 'person', followup: '' }; };

// ---- the result ----
export function finish(r, x, { field, now }) {
  during(r, 'oral', 'marking');
  if (r.oral.length < x.mission.oral.length) throw no('There are questions left to answer.');
  if (field !== undefined) r.field = clip(field, 8000);
  if (r.oral.some((o) => o.pending)) { r.state = 'marking'; return; }
  const by = r.oral.map((o) => o.by);
  const cert = {
    v: 1, id: certificateId(`${r.id}:${r.seed}:${now}`), cert: r.cert, name: r.name, at: now, seed: r.seed, setup: packSetup(x.mission, r.config),
    oral: r.oral.map((o) => Math.round(o.score * 100) / 100), marked: by.includes('self') ? 'self' : by.includes('person') ? 'person' : 'ai',
    runs: r.runs.length, mins: Math.round(r.spent / 60000), field: Boolean(r.field), ...(x.product.audit ? { named: r.named } : {}),
  };
  const v = replay(x.mission, cert);
  const { setup, ...result } = publicReplay(x.mission, v);
  r.result = result;
  r.at = now;
  r.state = v.ok ? 'passed' : 'failed';
  r.certificate = v.ok ? cert : null;
}

// ---- what the candidate is allowed to see, at each point ----
export function view(r, { mission, product }, now = Date.now()) {
  const closed = r.state === 'audit';
  return {
    id: r.id, cert: r.cert, name: r.name, state: r.state, began: r.began, ends: r.ends, now, at: r.at || null,
    first: closed ? null : r.first, config: closed ? null : r.config,
    probes: r.probes.map((id) => probe(mission, r.first, id)), named: r.named, runs: r.runs, practice: product.practice,
    sealed: r.sealed || null, questions: ['audit', 'desk'].includes(r.state) ? null : mission.oral.map((o) => o.q),
    oral: r.oral, field: r.field, needField: Boolean(PASS[r.cert]?.field), result: r.result || null, certificate: r.certificate || null,
  };
}

// The mission file as a candidate gets it from the server. No sealed cases, no
// solution, no rules to simulate it with at home, and no questions in advance.
export function candidateCopy(m) {
  const { id, desk, title, line, minutes, brief, targets, baseTokens, fatigue } = m;
  return {
    id, desk, title, line, minutes, brief, targets, baseTokens, fatigue,
    controls: m.controls.map(({ decoy, ...c }) => c),
    cases: casesIn(m, 'practice').map((c) => ({ id: c.id, n: c.n, stake: c.stake, from: c.from, title: c.title, text: c.text })),
    oral: m.oral.map(() => ({ q: '' })),
  };
}
