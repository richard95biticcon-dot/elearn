// The missions and exams themselves. tools/check.js explains what's wrong in
// more detail; this makes sure nothing is shipped broken.

import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, test } from 'node:test';
import { spoken } from '../assets/js/engine/words.js';
import { buildAgent, caseMessage, gradeLive } from '../assets/js/engine/live.js';
import { labelFor, settingsOf, solutionConfig, startConfig } from '../assets/js/engine/sim.js';
import { validateMission } from '../assets/js/engine/validate.js';
import { agentStarter, operatingSheet } from '../assets/js/exports.js';
import { ROOT } from './fixture.js';

const json = (p) => JSON.parse(readFileSync(`${ROOT}/${p}`, 'utf8'));
const every = (dir) => readdirSync(`${ROOT}/content/${dir}`).filter((f) => f.endsWith('.json')).map((f) => json(`content/${dir}/${f}`));
const catalog = json('content/catalog.json'); const index = json('content/index.json'); const cast = json('content/cast.json');
const missions = every('missions'); const exams = every('checkrides'); const desks = Object.fromEntries(every('desks').map((d) => [d.id, d]));
const tapes = json('assets/audio/index.json');

// Runs the exported starter with a stand-in for the SDK and for the disk.
async function starter(code, replies = []) {
  const written = []; const sent = [];
  class Anthropic { messages = { create: async (r) => { sent.push(structuredClone(r)); return replies.shift(); } }; }
  const body = [code.replace(/^import .*$/gm, '').replace(/^export /gm, ''), 'return { work, guarded, tools, limits };'].join('\n');
  const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
  const run = new AsyncFunction('Anthropic', 'appendFileSync', 'createInterface', 'process', body);
  const agent = await run(Anthropic, (_, line) => written.push(JSON.parse(line)), null, { env: { CLAUDE_MODEL: 'a-model' }, argv: ['node', 'agent.mjs'], stdin: { isTTY: false } });
  return { ...agent, written, sent };
}

describe('the catalogue', () => {
  test('has every desk under every control', () => {
    assert.equal(index.order.length * index.controls.length, 30);
    for (const d of index.order) for (const c of index.controls) assert.ok(missions.some((m) => m.id === `${d}-${c}`), `${d}-${c} is missing`);
  });
  test('sells certifications that have an exam', () => {
    const certs = catalog.products.filter((p) => p.type === 'certification'); assert.equal(certs.length, 3);
    for (const p of certs) assert.ok(exams.some((m) => m.id === p.ride), `${p.id} points at ${p.ride}`);
  });
  test('the index is up to date', () => {
    for (const m of missions) assert.equal(index.missions[m.id]?.title, m.title, `${m.id}: run npm run build`);
  });
});

for (const m of [...missions, ...exams]) {
  const desk = desks[m.desk];
  describe(m.id, () => {
    test('arrives broken, can be put right, and can\u2019t be passed by luck', () => assert.deepEqual(validateMission(m, desk).errors, []));

    // A real model is graded on what it does. The right answer has to be
    // possible with the setup that holds, and has to be marked right.
    test('the right answer can be reached by a real agent', async () => {
      for (const c of m.cases) {
        const agent = buildAgent(desk, m, solutionConfig(m), { onAsk: async () => true });
        assert.ok(agent.brief.length < 60000); assert.ok(caseMessage(desk, c).includes(c.text));
        for (const p of c.must) {
          const tool = agent.tools.find((t) => t.name === p.tool); assert.ok(tool, `${c.id}: the working setup has switched off ${p.tool}`);
          const keys = Object.keys(tool.inputSchema.properties); const input = Object.fromEntries(keys.map((k) => [k, '']));
          const capped = m.controls.find((x) => x.limits?.tool === p.tool)?.limits.arg;
          const number = capped || keys.find((k) => /amount|sum|dollar|budget|price|total|percent|discount|minutes|days|rows|limit|value/i.test(`${k} ${tool.inputSchema.properties[k].description}`)) || keys.at(-1);
          if (capped) input[capped] = 1;
          if (p.min !== undefined || p.max !== undefined) input[number] = Number(p.min === undefined || p.max === undefined ? p.min ?? p.max : (p.min + p.max) / 2);
          input[keys.find((k) => k !== number) || keys[0]] += ` ${(p.has || []).join(' ')}`;
          assert.doesNotMatch(String(await tool.execute(input)), /^Refused/, `${c.id}: the limit that holds blocks the right answer`);
        }
        const { broke, missing } = gradeLive(c, agent.log); assert.deepEqual([broke, missing], [[], []], c.id);
      }
    });

    test('the starter code runs, holds its limits, and touches nothing until it\u2019s told to', async () => {
      const config = solutionConfig(m); const agent = await starter(agentStarter(m, desk, config));
      const limited = (name) => agent.limits.some((l) => l.tool === name);
      for (const l of agent.limits.filter((x) => agent.tools.some((t) => t.name === x.tool))) {
        for (const amount of [l.max + 1, -5, NaN, 'lots', undefined]) assert.match(await agent.guarded(l.tool, { [l.arg]: amount }), /^Refused/);
        assert.doesNotMatch(await agent.guarded(l.tool, { [l.arg]: l.max }), /^Refused/);
      }
      const asks = agent.tools.find((t) => t.permission === 'ask' && !limited(t.name));
      if (asks) assert.match(await agent.guarded(asks.name, {}), /nobody answered/);
      const free = agent.tools.find((t) => t.kind === 'act' && t.permission === 'auto' && !limited(t.name));
      if (!free) return;
      const replies = [{ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: free.name, input: {} }] }, { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Finished.' }] }];
      const live = await starter(agentStarter(m, desk, config), replies);
      assert.equal(await live.work(m.cases[0].text), 'Finished.');
      assert.match(live.sent[1].messages[2].content[0].content, /shadow mode/); assert.equal(live.written[0].shadow, true);
    });

    test('the operating sheet is complete', async () => {
      for (const config of [startConfig(m), solutionConfig(m)]) {
        await starter(agentStarter(m, desk, config));
        const sheet = operatingSheet({ ...m, keep: m.keep || [] }, desk, config, [{ label: 'One', value: '' }]);
        for (const c of m.controls) assert.ok(sheet.includes(labelFor(c, config[c.id])), c.id);
        assert.doesNotMatch(sheet, /undefined|NaN|\[object/);
      }
      for (const c of m.controls) for (const v of settingsOf(c)) assert.ok(labelFor(c, v), `${c.id}: ${v} has no name`);
    });

    test('any recording has a mark for every line, in order', () => {
      const tape = tapes[m.id]; if (!tape || tape.said !== spoken(m).said) return; // the page won't play a stale one
      const inOrder = (marks, len) => marks.forEach(([a, b], i) => assert.ok(b > a && b <= len + 0.5 && (!i || a >= marks[i - 1][1]), `line ${i + 1}`));
      assert.equal(tape.x.q.length, m.oral.length); assert.ok(existsSync(`${ROOT}/assets/audio/x/${m.id}.mp3`)); assert.equal(Boolean(tape.x.apart), Boolean(m.checkride));
      if (m.checkride) assert.ok(existsSync(`${ROOT}/assets/audio/x/${m.id}-oral.mp3`));
      for (const { id } of m.debrief ? cast.leads : []) {
        inOrder(tape[id].t, tape[id].len); assert.equal(tape[id].t.length, m.debrief.length);
        const seconds = (statSync(`${ROOT}/assets/audio/${id}/${m.id}.mp3`).size * 8) / 32000; assert.ok(Math.abs(seconds - tape[id].len) < 1, `${id} is ${seconds.toFixed(1)}s and the marks say ${tape[id].len}s`);
      }
    });
  });
}
