// Prepares the content for the site: tidies every JSON file into a compact,
// readable form and writes content/index.json, which is all the storefront
// loads. Run it after changing anything in content/.

import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const list = (d) => (existsSync(join(root, d)) ? readdirSync(join(root, d)).filter((f) => f.endsWith('.json')).sort() : []);

// Objects and arrays that fit on one line stay on one line.
export function format(value, indent = '') {
  const flat = JSON.stringify(value);
  if (flat === undefined) return 'null';
  if (flat.length + indent.length <= 150 || typeof value !== 'object' || value === null) return flat.replace(/":(?=[^"]|"[^"]*")/g, '":');
  const deeper = `${indent} `;
  if (Array.isArray(value)) return `[\n${value.map((v) => deeper + format(v, deeper)).join(',\n')}\n${indent}]`;
  return `{\n${Object.entries(value).map(([k, v]) => `${deeper}${JSON.stringify(k)}: ${format(v, deeper)}`).join(',\n')}\n${indent}}`;
}
const save = (p, value) => {
  const text = `${format(value)}\n`;
  if (JSON.stringify(JSON.parse(text)) !== JSON.stringify(value)) throw new Error(`${p} would change on the way out`);
  if (!existsSync(join(root, p)) || readFileSync(join(root, p), 'utf8') !== text) writeFileSync(join(root, p), text);
};

const order = ['support', 'growth', 'finance', 'research', 'engineering', 'front'];
const controls = ['job', 'sources', 'reach', 'checks', 'handoffs'];
const tidy = !process.argv.includes('--index-only');

const desks = {};
for (const f of list('content/desks')) {
  const d = read(`content/desks/${f}`);
  if (tidy) save(`content/desks/${f}`, d);
  desks[d.id] = { id: d.id, name: d.name, company: d.company, about: d.about, staff: d.staff };
}
const card = (m) => ({ id: m.id, desk: m.desk, control: m.control, title: m.title, line: m.line, idea: m.idea, minutes: m.minutes });
const missions = {};
for (const f of list('content/missions')) {
  const m = read(`content/missions/${f}`);
  if (tidy) save(`content/missions/${f}`, m);
  missions[m.id] = card(m);
}
const rides = {};
for (const f of list('content/checkrides')) {
  const m = read(`content/checkrides/${f}`);
  if (tidy) save(`content/checkrides/${f}`, m);
  rides[m.id] = { ...card(m), checkride: true };
}
save('content/index.json', { order, controls, desks, missions, rides });
const missing = order.flatMap((d) => controls.map((c) => `${d}-${c}`)).filter((id) => !missions[id]);
console.log(`${Object.keys(missions).length} missions, ${Object.keys(rides).length} checkrides, ${Object.keys(desks).length} desks indexed${missing.length ? `. Still missing: ${missing.join(', ')}` : ''}`);
