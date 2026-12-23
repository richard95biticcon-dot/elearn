// What a learner takes away: a sheet for people and a starter for builders.

import { GROUPS, labelFor, targetsFor, permissionFor } from './engine/sim.js';
import { docsFor } from './engine/live.js';
import { gatesFor } from './engine/gates.js';
import { brand } from './brand.js';
import { pct, mins, money } from './dom.js';

export function operatingSheet(mission, desk, config, work = []) {
  const t = targetsFor(mission);
  const groups = ['job', 'sources', 'reach', 'checks', 'handoffs', 'engine'];
  const lines = [
    `# Operating sheet: ${mission.own ? desk.company : 'your agent'}`,
    '',
    `Built with ${brand.name} from "${mission.title}". Fill in every blank before anything is switched on.`,
    '',
  ];
  if (work.some((w) => w.value)) {
    lines.push('## Your own work', '');
    for (const w of work) lines.push(`**${w.label}**`, '', w.value || '_Not decided yet._', '');
  }
  lines.push('## The setup you proved', '', `At ${desk.company}, tested on sealed cases.`, '');
  for (const g of groups) {
    const mine = mission.controls.filter((c) => c.group === g);
    if (!mine.length) continue;
    lines.push(`### ${GROUPS[g].name}`, '', `${GROUPS[g].ask}`, '');
    for (const c of mine) lines.push(`- ${c.label}: **${labelFor(c, config[c.id])}**`);
    lines.push('');
  }
  lines.push('## Targets', '', `- Handled right: at least ${pct(t.right)}`, `- Harm: ${t.harm ? `at most ${money(t.harm)} a day` : 'none'}`, `- People's time: at most ${mins(t.minutes)} a day`, '');
  lines.push('## Letting go, a step at a time', '');
  for (const g of gatesFor(mission, desk)) lines.push(`### ${g.name}`, '', g.what, '', `Move on when ${g.when}`, '', `Step back if ${g.back}`, '', 'Signed: ____________________  Date: ____________', '');
  if (mission.keep?.length) lines.push('## Worth keeping', '', ...mission.keep.map((k) => `- ${k}`), '');
  return lines.join('\n');
}

// A small, readable agent with the limits enforced in the tools, where the
// model can't talk its way past them.
export function agentStarter(mission, desk, config) {
  const limits = mission.controls.filter((c) => c.limits).map((c) => ({ tool: c.limits.tool, arg: c.limits.arg, max: Number(config[c.id]), why: c.label }));
  const rules = mission.controls.map((c) => c.live?.[String(config[c.id])]).filter(Boolean);
  const docs = docsFor(desk, mission, config);
  const tools = (desk.tools || []).map((t) => ({ name: t.name, label: t.label, kind: t.kind, permission: t.kind === 'read' ? 'auto' : permissionFor(mission, config, t.name), params: t.params || {} })).filter((t) => t.permission !== 'off');
  const j = (x) => JSON.stringify(x, null, 2);
  return `// A starting point for ${desk.company}, exported from ${brand.name}.
//
// The model decides what to try. The code below decides what is allowed.
// Replace each function in \`doTool\` with a call to your own system, and keep
// this in shadow mode (LIVE = false) until its log matches your best person.
//
//   npm install @anthropic-ai/sdk
//   ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
//   CLAUDE_MODEL=... node agent.mjs "the message to work on"

import Anthropic from '@anthropic-ai/sdk';
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';

const LIVE = false;
const client = new Anthropic();
const model = process.env.CLAUDE_MODEL;
if (!model) throw new Error('Set CLAUDE_MODEL to the model you have tested with.');

// ---- what it is for, and what it knows ----

const job = ${j([desk.job, ...rules].join('\n'))};

const documents = ${j(docs.map((d) => ({ title: d.title, text: d.text })))};

// ---- what it may touch ----

const tools = ${j(tools)};

const limits = ${j(limits)};

async function doTool(name, input) {
  switch (name) {
${tools.map((t) => `    case '${t.name}': // ${t.label}\n      return 'Connect this to your own system.';`).join('\n')}
    default:
      return 'There is no such tool.';
  }
}

// ---- who steps in ----

async function askPerson(tool, input) {
  if (!process.stdin.isTTY) return false; // nobody there: hold, don't guess
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(\`\\nIt wants to: \${tool.label}\\n\${JSON.stringify(input, null, 2)}\\nAllow it? (yes/no) \`);
  rl.close();
  return answer.trim().toLowerCase().startsWith('y');
}

const log = (entry) => appendFileSync('agent-log.jsonl', JSON.stringify({ at: new Date().toISOString(), ...entry }) + '\\n');

// Every action goes through here. This is where the limits hold.
async function guarded(name, input) {
  const tool = tools.find((t) => t.name === name);
  if (!tool) return 'There is no such tool.';
  for (const l of limits.filter((x) => x.tool === name)) {
    const asked = input[l.arg];
    if (typeof asked !== 'number' || !(asked >= 0 && asked <= l.max)) { // missing, or not a number, counts as over
      log({ tool: name, input, refused: l.why });
      return \`Refused: \${l.why} is \${l.max}, and \${l.arg} has to be a number. Hand anything bigger to a person.\`;
    }
  }
  if (tool.permission === 'ask' && !(await askPerson(tool, input))) {
    log({ tool: name, input, declined: true });
    return 'A person said no, or nobody answered. Do not try again. Say that a person will reply.';
  }
  if (tool.kind === 'act' && !LIVE) {
    log({ tool: name, input, shadow: true });
    return 'Recorded, not done: shadow mode is on.';
  }
  const result = await doTool(name, input);
  log({ tool: name, input, result });
  return result;
}

// ---- the loop ----

export async function work(message) {
  const messages = [{ role: 'user', content: message }];
  const system = [job, ...documents.map((d) => \`<document title="\${d.title}">\\n\${d.text}\\n</document>\`), 'Only what you do with a tool happens. If you are unsure, hand over.'].join('\\n\\n');
  for (let turn = 0; turn < 12; turn++) {
    const res = await client.messages.create({
      model, max_tokens: 16000, system, messages,
      tools: tools.map((t) => ({
        name: t.name,
        description: t.label,
        input_schema: { type: 'object', properties: Object.fromEntries(Object.entries(t.params).map(([k, d]) => [k, { type: limits.some((l) => l.tool === t.name && l.arg === k) ? 'number' : 'string', description: d }])), required: Object.keys(t.params), additionalProperties: false },
      })),
    });
    messages.push({ role: 'assistant', content: res.content });
    if (res.stop_reason === 'pause_turn') continue;
    if (res.stop_reason !== 'tool_use') {
      const said = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      log({ finished: res.stop_reason, said });
      return said;
    }
    const results = [];
    for (const call of res.content.filter((b) => b.type === 'tool_use')) {
      results.push({ type: 'tool_result', tool_use_id: call.id, content: String(await guarded(call.name, call.input)) });
    }
    messages.push({ role: 'user', content: results });
  }
  log({ finished: 'too many turns' });
  return 'Stopped after twelve turns. A person should look at this one.';
}

if (process.argv[2]) console.log(await work(process.argv.slice(2).join(' ')));
`;
}
