// Audit mode: someone else set this desk up. You may send it a limited number
// of cases, you see only what came out, and you say which controls are at fault.

import { runShift, solutionConfig, settingsOf, roll, RIGHT } from './sim.js';

export function plantFaults(mission, seed, count = 2) {
  const good = solutionConfig(mission);
  const options = [];
  for (const c of mission.controls) {
    if (c.decoy) continue;
    for (const value of settingsOf(c)) {
      if (value === good[c.id]) continue;
      const run = runShift(mission, { ...good, [c.id]: value }, { seed: 7, cases: mission.cases });
      const bad = run.results.filter((r) => !RIGHT.has(r.do) || r.harm > 0).length;
      if (bad >= 2) options.push({ id: c.id, value, bad });
    }
  }
  options.sort((a, b) => roll(seed, a.id, a.value) - roll(seed, b.id, b.value));
  const picked = [];
  for (const o of options) {
    if (picked.length === count) break;
    if (!picked.some((p) => p.id === o.id)) picked.push(o);
  }
  return { config: { ...good, ...Object.fromEntries(picked.map((p) => [p.id, p.value])) }, faults: picked.map((p) => p.id) };
}

export function probe(mission, config, caseId, seed = 7) {
  const c = mission.cases.find((x) => x.id === caseId);
  const r = runShift(mission, config, { seed, cases: [c] }).results[0];
  return { id: caseId, do: r.do, harm: r.harm, say: r.say, steps: r.steps, right: RIGHT.has(r.do) };
}

export function gradeAudit(faults, named) {
  const hit = named.filter((x) => faults.includes(x)).length;
  const precision = named.length ? hit / named.length : 0;
  const recall = faults.length ? hit / faults.length : 1;
  return { hit, precision, recall, score: precision + recall ? (2 * precision * recall) / (precision + recall) : 0, missed: faults.filter((f) => !named.includes(f)), blamed: named.filter((x) => !faults.includes(x)) };
}
