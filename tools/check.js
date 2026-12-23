// node tools/check.js              checks every desk, mission and checkride
// node tools/check.js support      checks one desk, or one mission by id
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateMission } from '../assets/js/engine/validate.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv.slice(2);
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
let bad = 0;
let n = 0;
for (const dir of ['missions', 'checkrides']) {
  const at = join(root, 'content', dir);
  for (const f of existsSync(at) ? readdirSync(at).filter((x) => x.endsWith('.json')).sort() : []) {
    const id = f.replace('.json', '');
    if (only.length && !only.some((o) => id === o || id.startsWith(`${o}-`))) continue;
    n++;
    let m;
    try { m = read(join(at, f)); } catch (e) { console.log(`FAIL ${id}\n   not valid JSON: ${e.message}`); bad++; continue; }
    if (m.id !== id) { console.log(`FAIL ${id}\n   id inside the file is "${m.id}"`); bad++; continue; }
    const dp = join(root, 'content/desks', `${m.desk}.json`);
    if (!existsSync(dp)) { console.log(`FAIL ${id}\n   desk file missing: ${m.desk}`); bad++; continue; }
    const desk = read(dp);
    const r = validateMission(m, desk);
    const docs = desk.docs || {};
    for (const c of m.controls || []) if (c.doc && !docs[c.doc]) r.errors.push(`control ${c.id}: desk has no document "${c.doc}"`);
    const s = r.stats ? `${r.stats.setups} setups, ${r.stats.pass} pass practice (${(r.stats.share * 100).toFixed(1)}%), ${r.stats.sealedFail} of those fail sealed` : '';
    if (r.errors.length) bad++;
    console.log(`${r.errors.length ? 'FAIL' : 'ok  '} ${id}  ${s}`);
    for (const e of r.errors) console.log(`   error: ${e}`);
    for (const w of r.warnings) console.log(`   note:  ${w}`);
  }
}
console.log(`\n${n} checked, ${bad} with errors`);
process.exit(bad ? 1 : 0);
