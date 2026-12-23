// node tools/check.js              checks every desk, mission and checkride
// node tools/check.js support      checks one desk, or one mission by id
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateMission } from '../assets/js/engine/validate.js';
import { TODAY } from '../assets/js/engine/live.js';
import { spoken } from '../assets/js/engine/words.js';

// Cases are read by people and worked by real models, so "70 days ago" has to
// be 70 days ago, and a Friday has to be a Friday.
const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December';
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const near = (now, d, month) => [now.getUTCFullYear() - 1, now.getUTCFullYear(), now.getUTCFullYear() + 1].map((y) => new Date(`${d} ${month} ${y} 12:00:00Z`)).sort((a, b) => Math.abs(a - now) - Math.abs(b - now));
function calendar(text, today = TODAY) {
  const out = []; const now = new Date(`${today.replace(/^\w+ /, '')} 12:00:00Z`);
  if (DAYS[now.getUTCDay()] !== today.split(' ')[0]) out.push(`"${today}" is a ${DAYS[now.getUTCDay()]}`);
  for (const [all, d, month, n] of text.matchAll(new RegExp(`(\\d{1,2}) (${MONTHS}),? (\\d+) days ago`, 'g'))) if (Math.round((now - near(now, d, month)[0]) / 864e5) !== Number(n)) out.push(`"${all}" doesn't fit with ${today}`);
  for (const [all, day, d, month, year] of text.matchAll(new RegExp(`(${DAYS.join('|')}),? (?:the )?(\\d{1,2})(?:st|nd|rd|th)? (?:of )?(${MONTHS})(?: (\\d{4}))?`, 'g'))) { const on = year ? new Date(`${d} ${month} ${year} 12:00:00Z`) : near(now, d, month)[0]; if (DAYS[on.getUTCDay()] !== day) out.push(`"${all}" is a ${DAYS[on.getUTCDay()]}`); }
  return [...new Set(out)];
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const only = process.argv.slice(2);
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const tapes = existsSync(join(root, 'assets/audio/index.json')) ? read(join(root, 'assets/audio/index.json')) : {};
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
    for (const c of m.controls || []) for (const id of [c.doc, c.docs].flatMap((x) => (x && typeof x === 'object' ? Object.values(x).flat() : x || []))) if (!docs[id]) r.errors.push(`control ${c.id}: desk has no document "${id}"`);
    r.errors.push(...calendar(JSON.stringify(m), desk.today), ...calendar(JSON.stringify(desk), desk.today).map((x) => `desk: ${x}`));
    const now = spoken(m); const tape = tapes[id];
    if (!tape) r.warnings.push('Not recorded yet. See tools/voice/README.md.');
    else if (tape.said !== now.said || tape.asked !== now.asked) r.warnings.push('Reworded since it was recorded, so the page won\u2019t play the old recording. See tools/voice/README.md.');
    const s = r.stats ? `${r.stats.setups} setups, ${r.stats.pass} pass practice (${(r.stats.share * 100).toFixed(1)}%), ${r.stats.sealedFail} of those fail sealed` : '';
    if (r.errors.length) bad++;
    console.log(`${r.errors.length ? 'FAIL' : 'ok  '} ${id}  ${s}`);
    for (const e of r.errors) console.log(`   error: ${e}`);
    for (const w of r.warnings) console.log(`   note:  ${w}`);
  }
}
console.log(`\n${n} checked, ${bad} with errors`);
process.exit(bad ? 1 : 0);
