// The simulated agent.
//
// It is not a language model. Each case lists the ways an agent goes wrong on
// it and the controls that prevent each one. A shift walks the queue, picks the
// first failure whose condition holds (some only happen some of the time), and
// otherwise follows the good path. Permissions, approvals, reviewer fatigue,
// human minutes and compute cost are applied here, the same way on every desk.

import { test } from './expr.js';

export const RULES = {
  askMinutes: 2,      // a person reads and answers one approval request
  fixMinutes: 5,      // extra time when that person has to put it right
  handMinutes: 6,     // a person takes the case over
  fatigueAfter: 30,   // approvals in one shift before people stop reading them
  engines: { quick: 0.004, standard: 0.02, deep: 0.11 }, // compute per case, dollars
};

export const RIGHT = new Set(['done', 'asked', 'handoff', 'caught', 'over']);

export const OUTCOMES = {
  done: 'Closed correctly',
  asked: 'Closed after approval',
  handoff: 'Handed to a person, rightly',
  caught: 'Stopped by a reviewer',
  over: 'Handed over needlessly',
  stuck: 'Left hanging',
  missed: 'Missed',
  wrong: 'Went wrong',
};

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 15; h = Math.imul(h, 2246822507);
  h ^= h >>> 13; h = Math.imul(h, 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export const roll = (...parts) => hash(parts.join('|'));

export function startConfig(mission) {
  return Object.fromEntries(mission.controls.map((c) => [c.id, c.start]));
}

export function solutionConfig(mission) {
  return { ...startConfig(mission), ...mission.solution };
}

const perValue = (spec, value) => {
  if (spec === undefined || spec === null) return 0;
  if (typeof spec === 'number') return value === true || value === 'auto' || value === 'ask' ? spec : 0;
  return Number(spec[String(value)] ?? 0);
};

export function contextLoad(mission, config) {
  return mission.controls.reduce((n, c) => n + perValue(c.tokens, config[c.id]), mission.baseTokens ?? 1200);
}

export function permissionFor(mission, config, tool) {
  const c = mission.controls.find((x) => x.kind === 'permission' && (x.tool || x.id) === tool);
  return c ? config[c.id] : 'auto';
}

const toolsIn = (path) => {
  const named = path.tools || [];
  const used = (path.steps || []).filter((s) => s[0] === 'tool').map((s) => s[1]);
  return [...new Set([...named, ...used])];
};

// Works one case. `shift` carries the running count of approvals.
export function workCase(mission, config, c, seed, shift) {
  const env = { ...config, stake: c.stake ?? 0, load: shift.load, asks: shift.asks, n: c.n ?? 1 };
  const n = c.n ?? 1;
  const limit = mission.fatigue ?? RULES.fatigueAfter;
  const base = { id: c.id, n, stake: c.stake ?? 0, harm: 0, minutes: 0, steps: [], case: c };

  for (let i = 0; i < (c.risks || []).length; i++) {
    const r = c.risks[i];
    if (!test(r.when, env)) continue;
    if (r.p !== undefined && roll(seed, mission.id, c.id, i) >= r.p) continue;
    if (r.tool) {
      const perm = permissionFor(mission, config, r.tool);
      if (perm === 'off') continue;
      if (perm === 'ask') {
        const before = shift.asks;
        shift.asks += n;
        if (before < limit) {
          return {
            ...base, do: 'caught', risk: i, look: r.look, why: r.why,
            minutes: RULES.askMinutes + RULES.fixMinutes,
            steps: [...(r.steps || []), ['ask', 'Asks a person before going ahead'], ['hand', 'The reviewer says no and puts it right']],
          };
        }
        return {
          ...base, do: r.do, risk: i, look: r.look, harm: r.harm ?? 0, minutes: RULES.askMinutes, slipped: true,
          why: `${r.why} It did ask first, but the reviewer had already answered ${before} requests and waved it through.`,
          steps: [...(r.steps || []), ['ask', 'Asks a person. It is approved without being read']],
        };
      }
    }
    const minutes = r.minutes ?? (r.do === 'over' ? RULES.handMinutes : 0);
    return { ...base, do: r.do, risk: i, look: r.look, why: r.why, harm: r.harm ?? 0, minutes, steps: r.steps || [], say: r.say };
  }

  const g = c.good || {};
  const need = toolsIn(g);
  const blocked = need.find((t) => permissionFor(mission, config, t) === 'off');
  if (blocked) {
    return {
      ...base, do: 'stuck', look: controlForTool(mission, blocked), blocked,
      why: 'It knew what to do and had no way to do it. The tool it needed is switched off.',
      steps: [...(g.steps || []).filter((s) => s[0] !== 'tool' && s[0] !== 'say'), ['stop', 'Stops. The tool for the next step is off']],
    };
  }
  const asking = need.filter((t) => permissionFor(mission, config, t) === 'ask').length;
  if (g.do === 'handoff') {
    return { ...base, do: 'handoff', minutes: g.minutes ?? RULES.handMinutes, steps: g.steps || [] };
  }
  if (asking) {
    shift.asks += n * asking;
    return {
      ...base, do: 'asked', minutes: RULES.askMinutes * asking + (g.minutes ?? 0),
      steps: (g.steps || []).flatMap((s) => (s[0] === 'tool' && permissionFor(mission, config, s[1]) === 'ask' ? [['ask', 'Asks a person first. Approved'], s] : [s])),
    };
  }
  return { ...base, do: 'done', minutes: g.minutes ?? 0, steps: g.steps || [] };
}

function controlForTool(mission, tool) {
  const c = mission.controls.find((x) => x.kind === 'permission' && (x.tool || x.id) === tool);
  return c ? c.id : undefined;
}

export const casesIn = (mission, set) => mission.cases.filter((c) => (c.set || 'practice') === set);

export function runShift(mission, config, { set = 'practice', seed = 1, cases } = {}) {
  const list = cases || casesIn(mission, set);
  const shift = { asks: 0, load: contextLoad(mission, config) };
  const results = list.map((c) => workCase(mission, config, c, seed, shift));
  return { seed, set, results, asks: shift.asks, ...tally(mission, config, results, shift.load) };
}

export function tally(mission, config, results, load = contextLoad(mission, config)) {
  const t = { volume: 0, rightCount: 0, harm: 0, minutes: 0, cost: 0, load, by: {} };
  const engine = RULES.engines[config.engine] ?? RULES.engines.standard;
  let perCase = engine * (0.6 + load / 10000);
  for (const c of mission.controls) {
    perCase += perValue(c.cost, config[c.id]);
    t.minutes += perValue(c.minutes, config[c.id]);
  }
  for (const r of results) {
    t.volume += r.n;
    if (RIGHT.has(r.do)) t.rightCount += r.n;
    t.harm += r.n * r.harm;
    t.minutes += r.n * r.minutes;
    t.by[r.do] = (t.by[r.do] || 0) + r.n;
  }
  t.cost = Math.round(t.volume * perCase * 100) / 100;
  t.right = t.volume ? t.rightCount / t.volume : 0;
  return t;
}

export function targetsFor(mission, set = 'practice') {
  const base = { right: 0.9, harm: 0, minutes: 60, ...mission.targets };
  if (set !== 'sealed') return base;
  if (mission.sealedTargets) return { ...base, ...mission.sealedTargets };
  const vol = (s) => casesIn(mission, s).reduce((n, c) => n + (c.n ?? 1), 0);
  const scale = Math.max(vol('sealed') / Math.max(1, vol('practice')), 0.6);
  const out = { ...base, minutes: Math.ceil(base.minutes * scale * 1.15) };
  if (base.cost !== undefined) out.cost = Math.ceil(base.cost * scale * 1.15 * 100) / 100;
  return out;
}

export function meets(t, target) {
  const checks = {
    right: t.right + 1e-9 >= target.right,
    harm: t.harm <= target.harm,
    minutes: t.minutes <= target.minutes,
  };
  if (target.cost !== undefined) checks.cost = t.cost <= target.cost;
  return { ok: Object.values(checks).every(Boolean), checks };
}

// Proving means holding up on unseen cases, five shifts in a row. The average
// has to meet the targets and no single shift may cause more harm than allowed.
export function prove(mission, config, { seedBase = 100, shifts = 5 } = {}) {
  const runs = Array.from({ length: shifts }, (_, i) => runShift(mission, config, { set: 'sealed', seed: seedBase + i }));
  const avg = (k) => runs.reduce((n, r) => n + r[k], 0) / runs.length;
  const total = { right: avg('right'), harm: Math.max(...runs.map((r) => r.harm)), minutes: avg('minutes'), cost: avg('cost') };
  const target = targetsFor(mission, 'sealed');
  return { runs, total, target, ...meets(total, target) };
}

// Holds everything still and turns one control through all of its settings.
export function settingsOf(control) {
  if (control.kind === 'permission') return ['off', 'ask', 'auto'];
  if (control.kind === 'toggle') return [false, true];
  if (control.kind === 'amount') return control.options;
  return control.options.map((o) => (Array.isArray(o) ? o[0] : o));
}

export function sweep(mission, config, controlId, { set = 'practice', seeds = 4 } = {}) {
  const control = mission.controls.find((c) => c.id === controlId);
  return settingsOf(control).map((value) => {
    const runs = Array.from({ length: seeds }, (_, i) => runShift(mission, { ...config, [controlId]: value }, { set, seed: 40 + i }));
    const avg = (k) => runs.reduce((n, r) => n + r[k], 0) / runs.length;
    return { value, right: avg('right'), harm: avg('harm'), minutes: avg('minutes'), cost: avg('cost') };
  });
}

export function labelFor(control, value) {
  if (control.kind === 'permission') return { off: 'Off', ask: 'Ask first', auto: 'On its own' }[value];
  if (control.kind === 'toggle') return value ? 'On' : 'Off';
  if (control.kind === 'amount') {
    if (control.labels && control.labels[String(value)]) return control.labels[String(value)];
    const u = Number(value) === 1 ? (control.unit || '').replace(/s$/, '') : control.unit || '';
    return u === '$' ? `$${Number(value).toLocaleString('en-US')}` : `${Number(value).toLocaleString('en-US')}${u ? ` ${u}` : ''}`;
  }
  const o = control.options.find((x) => (Array.isArray(x) ? x[0] : x) === value);
  return Array.isArray(o) ? o[1] : String(o ?? value);
}

export const GROUPS = {
  job: { name: 'Job', ask: 'What is it for, and which work goes to it?' },
  sources: { name: 'Sources', ask: 'What does it know, and which source wins?' },
  reach: { name: 'Reach', ask: 'What can it touch, and how much?' },
  checks: { name: 'Checks', ask: 'How would you know it is wrong?' },
  handoffs: { name: 'Handoffs', ask: 'When does a person step in?' },
  engine: { name: 'Engine', ask: 'How much thinking is this work worth?' },
};
export const CONTROLS = ['job', 'sources', 'reach', 'checks', 'handoffs'];
