// Checks a mission the way a strict editor would: shape, wording, and whether
// the simulation is a fair fight. Runs in Node for the shipped missions and in
// the browser for simulators generated from a learner's own job.

import { names } from './expr.js';
import {
  GROUPS, casesIn, meets, prove, runShift, settingsOf, solutionConfig, startConfig, targetsFor,
} from './sim.js';

const KINDS = ['permission', 'toggle', 'choice', 'amount'];
const STEPS = ['read', 'think', 'tool', 'check', 'ask', 'say', 'hand', 'stop'];
const BUILTIN = ['stake', 'load', 'asks', 'n'];
const WHO = ['lead', 'second', 'echo'];
const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const BANNED = /\b(delve|game[- ]?chang|supercharge|revolutioni[sz]e|unleash|unlock|secret sauce|mind[- ]blowing|seamless|leverage|robust|cutting[- ]edge|in today's|buckle up|deep dive)\b/i;

export function combos(mission, max = 30000) {
  const lists = mission.controls.map((c) => settingsOf(c));
  const total = lists.reduce((n, l) => n * l.length, 1);
  const pick = (k) => {
    const cfg = {};
    lists.forEach((l, i) => { cfg[mission.controls[i].id] = l[k % l.length]; k = Math.floor(k / l.length); });
    return cfg;
  };
  if (total <= max) return { total, list: Array.from({ length: total }, (_, k) => pick(k)) };
  const step = total / max;
  return { total, list: Array.from({ length: max }, (_, k) => pick(Math.floor(k * step))) };
}

export function validateMission(m, desk, { strict = true } = {}) {
  const errors = [];
  const warnings = [];
  const err = (s) => errors.push(s);
  const warn = (s) => warnings.push(s);
  const len = (label, s, min, max) => {
    const n = String(s ?? '').length;
    if (n < min || n > max) err(`${label}: ${n} characters, needs ${min} to ${max}`);
  };

  if (!Array.isArray(m.controls) || !m.controls.length) return { errors: ['No controls'], warnings };
  if (!Array.isArray(m.cases) || !m.cases.length) return { errors: ['No cases'], warnings };

  const ids = new Set();
  const env = Object.fromEntries(BUILTIN.map((k) => [k, 0]));
  for (const c of m.controls) {
    const at = `control ${c.id}`;
    if (!/^[a-z][a-z0-9_]*$/.test(c.id || '')) err(`${at}: id must be lower case letters, digits, underscore`);
    if (ids.has(c.id)) err(`${at}: duplicate id`);
    if (BUILTIN.includes(c.id)) err(`${at}: "${c.id}" is a reserved name`);
    ids.add(c.id);
    if (!KINDS.includes(c.kind)) { err(`${at}: unknown kind ${c.kind}`); continue; }
    if (!GROUPS[c.group]) err(`${at}: unknown group ${c.group}`);
    len(`${at} label`, c.label, 3, 64);
    len(`${at} note`, c.note, 10, 170);
    const opts = settingsOf(c);
    if (!opts.includes(c.start)) err(`${at}: start value is not one of its settings`);
    if (c.kind === 'amount' && opts.some((v, i) => i && v <= opts[i - 1])) err(`${at}: amounts must go up`);
    if (m.solution && c.id in m.solution && !opts.includes(m.solution[c.id])) err(`${at}: solution value is not one of its settings`);
    env[c.id] = c.start;
  }
  for (const k of Object.keys(m.solution || {})) if (!ids.has(k)) err(`solution names an unknown control "${k}"`);

  const caseIds = new Set();
  const toolNames = new Set((desk?.tools || []).map((t) => t.name));
  for (const c of m.cases) {
    const at = `case ${c.id}`;
    if (caseIds.has(c.id)) err(`${at}: duplicate id`);
    caseIds.add(c.id);
    if (!['practice', 'sealed'].includes(c.set || 'practice')) err(`${at}: set must be practice or sealed`);
    len(`${at} title`, c.title, 6, 64);
    len(`${at} from`, c.from, 2, 48);
    len(`${at} text`, c.text, 20, 560);
    len(`${at} right`, c.right, 10, 160);
    if (c.n !== undefined && !(Number.isInteger(c.n) && c.n >= 1 && c.n <= 80)) err(`${at}: n must be a whole number from 1 to 80`);
    const paths = [['good', c.good], ...(c.risks || []).map((r, i) => [`risk ${i + 1}`, r])];
    for (const [name, p] of paths) {
      if (!p) { err(`${at}: missing ${name}`); continue; }
      if (!Array.isArray(p.steps) || p.steps.length < 2 || p.steps.length > 6) err(`${at} ${name}: needs 2 to 6 steps`);
      for (const s of p.steps || []) {
        if (!STEPS.includes(s[0])) err(`${at} ${name}: unknown step "${s[0]}"`);
        const text = s[0] === 'tool' ? s[2] : s[1];
        if (s[0] === 'tool' && toolNames.size && !toolNames.has(s[1])) err(`${at} ${name}: unknown tool "${s[1]}"`);
        if (!text || text.length > 150) err(`${at} ${name}: step text missing or over 150 characters`);
      }
    }
    if (c.good && !['done', 'handoff'].includes(c.good.do || 'done')) err(`${at}: good.do must be done or handoff`);
    for (const [i, r] of (c.risks || []).entries()) {
      const rt = `${at} risk ${i + 1}`;
      if (!['wrong', 'missed', 'stuck', 'over'].includes(r.do)) err(`${rt}: do must be wrong, missed, stuck or over`);
      if (!r.when) err(`${rt}: needs a condition`);
      try { for (const nm of names(r.when)) if (!(nm in env)) err(`${rt}: condition uses unknown name "${nm}"`); } catch (e) { err(`${rt}: ${e.message}`); }
      if (r.p !== undefined && !(r.p > 0 && r.p <= 1)) err(`${rt}: p must be above 0 and at most 1`);
      if (!ids.has(r.look)) err(`${rt}: look must name a control`);
      len(`${rt} say`, r.say, 10, 130);
      len(`${rt} why`, r.why, 20, 240);
      if (r.harm !== undefined && !(r.harm >= 0)) err(`${rt}: harm must be zero or more`);
      if (r.tool && toolNames.size && !toolNames.has(r.tool)) err(`${rt}: unknown tool "${r.tool}"`);
    }
    if (strict) {
      if (!Array.isArray(c.must) || !c.must.length) err(`${at}: needs at least one must pattern`);
      for (const p of [...(c.must || []), ...(c.never || [])]) {
        if (!toolNames.has(p.tool)) err(`${at}: must/never uses unknown tool "${p.tool}"`);
      }
    }
  }
  if (errors.length) return { errors, warnings };

  // --- is it a fair fight? ---------------------------------------------------
  const practice = casesIn(m, 'practice');
  const sealed = casesIn(m, 'sealed');
  if (strict && (practice.length < 7 || practice.length > 10)) err(`practice cases: ${practice.length}, needs 7 to 10`);
  if (strict && (sealed.length < 5 || sealed.length > 8)) err(`sealed cases: ${sealed.length}, needs 5 to 8`);
  const target = targetsFor(m);
  const start = runShift(m, startConfig(m));
  if (meets(start, target).ok) err('The desk already passes as found. It has to arrive broken.');
  const good = solutionConfig(m);
  for (let s = 1; s <= 12; s++) {
    const r = runShift(m, good, { seed: s });
    if (!meets(r, target).ok) {
      const bad = r.results.filter((x) => x.harm || !['done', 'asked', 'handoff', 'caught'].includes(x.do)).map((x) => `${x.id}:${x.do}`);
      err(`The solution fails practice (seed ${s}): right ${(r.right * 100).toFixed(0)}%, harm ${r.harm}, minutes ${r.minutes}, cost ${r.cost}. ${bad.join(' ')}`);
      break;
    }
  }
  for (const seedBase of [100, 200, 300, 400]) {
    const p = prove(m, good, { seedBase });
    if (!p.ok) {
      err(`The solution fails the sealed cases: right ${(p.total.right * 100).toFixed(0)}% (needs ${p.target.right * 100}%), harm ${p.total.harm}, minutes ${p.total.minutes} (max ${p.target.minutes}), cost ${p.total.cost.toFixed(2)}`);
      break;
    }
  }
  for (const c of m.controls) {
    const matters = settingsOf(c).some((v) => {
      if (v === good[c.id]) return false;
      const cfg = { ...good, [c.id]: v };
      const p = [1, 2, 3].every((s) => meets(runShift(m, cfg, { seed: s }), target).ok);
      return !p || !prove(m, cfg).ok;
    });
    if (!matters && !c.decoy) err(`control ${c.id}: no setting of it breaks the solution. Give it a job, or mark it "decoy": true`);
    if (matters && c.decoy) err(`control ${c.id}: marked as a decoy but it matters`);
  }
  const { total, list } = combos(m);
  let pass = 0;
  let sealedFail = 0;
  for (const cfg of list) {
    if (!meets(runShift(m, cfg, { seed: 1 }), target).ok) continue;
    pass++;
    if (!prove(m, cfg).ok) sealedFail++;
  }
  const share = pass / list.length;
  const decoys = m.controls.filter((c) => c.decoy).reduce((n, c) => n * settingsOf(c).length, 1);
  if (share / 1 > 0.2 * Math.max(1, decoys / 3)) err(`Too easy: ${(share * 100).toFixed(1)}% of all setups pass practice (aim for under 12%)`);
  else if (share > 0.12) warn(`A little easy: ${(share * 100).toFixed(1)}% of setups pass practice`);
  if (strict && pass && !sealedFail) warn('Every setup that passes practice also passes the sealed cases. One sealed case should catch a lazy fix.');
  const ask = Object.fromEntries(m.controls.map((c) => [c.id, c.kind === 'permission' ? 'ask' : good[c.id]]));
  if (m.controls.some((c) => c.kind === 'permission') && meets(runShift(m, ask), target).ok && prove(m, ask).ok) warn('Setting every tool to "Ask first" passes. Tighten the minutes target.');
  const seen = new Set();
  for (const cfg of list.length > 4000 ? list.filter((_, i) => i % Math.ceil(list.length / 4000) === 0) : list) {
    for (const seed of [1, 2, 3, 100, 101, 102, 103]) for (const r of runShift(m, cfg, { seed, cases: m.cases }).results) if (r.risk !== undefined) seen.add(`${r.id}/${r.risk}`);
  }
  for (const c of m.cases) for (let i = 0; i < (c.risks || []).length; i++) if (!seen.has(`${c.id}/${i}`)) warn(`case ${c.id} risk ${i + 1} never happens in any setup`);

  // --- writing ---------------------------------------------------------------
  if (strict) {
    len('title', m.title, 6, 42);
    len('line', m.line, 40, 150);
    len('idea', m.idea, 4, 42);
    const b = words(m.brief?.text);
    if (b < 55 || b > 120) err(`brief: ${b} words, needs 55 to 120`);
    const turns = m.debrief || [];
    const want = m.checkride ? 5 : 2;
    if (!Array.isArray(m.oral) || m.oral.length !== want) err(`oral: needs exactly ${want} questions`);
    for (const o of m.oral || []) {
      len('oral question', o.q, 30, 260);
      if (!Array.isArray(o.good) || o.good.length < 2 || o.good.length > 4) err('oral: each question needs 2 to 4 points of a good answer');
    }
    const all = JSON.stringify(m);
    if (/[\u2014\u2013]/.test(all)) err('Contains an em or en dash. Use a comma, a colon or a full stop.');
    const hit = BANNED.exec(all);
    if (hit) err(`Contains a banned word: ${hit[0]}`);
    if (m.checkride) return { errors, warnings, stats: { setups: total, pass, share, sealedFail } };
    if (turns.length < 10 || turns.length > 20) err(`debrief: ${turns.length} turns, needs 10 to 20`);
    const total2 = turns.reduce((n, t) => n + words(t.say), 0);
    if (total2 < 230 || total2 > 380) err(`debrief: ${total2} words, needs 230 to 380`);
    const voices = new Set(turns.map((t) => t.who));
    for (const w of voices) if (!WHO.includes(w)) err(`debrief: unknown speaker "${w}"`);
    for (const w of WHO) if (!voices.has(w)) err(`debrief: ${w} never speaks`);
    for (const [i, t] of turns.entries()) {
      if (words(t.say) > 60) err(`debrief turn ${i + 1}: over 60 words`);
      if (/[*#`<>{}[\]|_~^=\\/]/.test(t.say)) err(`debrief turn ${i + 1}: contains a symbol that cannot be spoken`);
    }
    if (!Array.isArray(m.keep) || m.keep.length < 3 || m.keep.length > 4) err('keep: needs 3 or 4 lines');
    for (const k of m.keep || []) len('keep line', k, 20, 140);
    if (!m.fork || !caseIds.has(m.fork.case) || !ids.has(m.fork.control)) err('fork: must name a case and a control');
    else {
      const set = settingsOf(m.controls.find((c) => c.id === m.fork.control));
      if (!set.includes(m.fork.a) || !set.includes(m.fork.b)) err('fork: a and b must be settings of the control');
      else {
        const one = (v) => runShift(m, { ...good, ...(m.fork.with || {}), [m.fork.control]: v }, { seed: 3, cases: m.cases.filter((c) => c.id === m.fork.case) }).results[0].do;
        if (one(m.fork.a) === one(m.fork.b)) err(`fork: both settings end the same way (${one(m.fork.a)})`);
      }
    }
    if (!ids.has(m.sweep)) err('sweep: must name a control');
    if (!m.work?.task || !Array.isArray(m.work.fields) || m.work.fields.length < 3 || m.work.fields.length > 5) err('work: needs a task and 3 to 5 fields');
    for (const f of m.work?.fields || []) { len('work field label', f.label, 6, 90); len('work field hint', f.hint, 10, 160); }
  }
  return { errors, warnings, stats: { setups: total, pass, share, sealedFail } };
}
