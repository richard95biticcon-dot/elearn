// "Simulate your own job". Claude writes the desk, the engine checks that it's
// a fair fight, and it opens like any other mission.

import { h, icon, btn, day, toast, dialog } from '../dom.js';
import { host, copyText } from '../host.js';
import { store } from '../store.js';
import { makeSimulator, explain } from '../ai.js';
import { load } from '../content.js';
import { validateMission } from '../engine/validate.js';

const EXAMPLES = [
  ['Repairs for a letting agent', { what: 'Reads tenants\u2019 repair requests, decides how urgent each one is, books a contractor and tells the tenant when they\u2019re coming', inputs: 'Emails and texts from tenants, often with photos and not much detail', systems: 'Contractor calendar, tenancy records, payments to contractors', worry: 'Missing a gas leak, or paying for repairs the landlord didn\u2019t agree to' }],
  ['Job applications at a small firm', { what: 'Reads job applications, answers questions from candidates, and books interviews for the hiring manager', inputs: 'CVs, cover letters and emails from candidates', systems: 'Shared calendar, applicant list, email', worry: 'Turning away good people for bad reasons, or promising something we can\u2019t give' }],
  ['Purchase orders in a kitchen', { what: 'Checks stock counts each night and orders ingredients from our suppliers for the next day', inputs: 'Stock counts typed in by tired chefs, supplier price lists', systems: 'Supplier ordering sites, the stock spreadsheet', worry: 'Ordering 400 lemons instead of 40, or running out on a Saturday' }],
];

export async function ownJobView() {
  let saved = ''; try { saved = sessionStorage.getItem('own-job') || ''; sessionStorage.removeItem('own-job'); } catch { /* fine */ }
  const box = (id, label, hint, rows = 2) => { const input = h('textarea', { class: 'input', id: `oj-${id}`, rows }); return { id, input, el: h('div', { class: 'field' }, h('label', { for: `oj-${id}` }, label), hint && h('span', { class: 'hint' }, hint), input) }; };
  const fields = [box('what', 'What would the agent do?', 'One job, in a sentence or two.', 3), box('inputs', 'What comes in?', 'Emails, forms, calls, files. Who sends them?'), box('systems', 'What would it touch?', 'Systems, accounts, money, calendars.'), box('worry', 'What are you afraid it will do?', 'The thing that would make you switch it off.')];
  if (saved) fields[0].input.value = saved;
  const say = h('div', { 'aria-live': 'polite' });
  let run = null;
  const go = btn('Build my simulator', async () => {
    const about = Object.fromEntries(fields.map((f) => [f.id, f.input.value.trim()]));
    if (about.what.length < 20) { fields[0].input.focus(); toast('Say a little more about what it would do.'); return; }
    if (!host.has.ai) { say.replaceChildren(h('p', { class: 'note' }, 'Building one needs Claude, which isn\u2019t connected in this copy. The example below shows what you get.')); return; }
    go.disabled = true; stop.hidden = false;
    run = new AbortController();
    const line = h('p', { class: 'lede' });
    const clock = h('p', { class: 'soft num' });
    const began = Date.now();
    const tick = setInterval(() => { clock.textContent = `${Math.round((Date.now() - began) / 1000)} seconds so far. It writes about eleven cases and then plays them all, so give it a minute or three.`; }, 1000);
    say.replaceChildren(h('div', { class: 'building' }, line, clock));
    try {
      const made = await makeSimulator(about, { signal: run.signal, onstage: (t) => { line.textContent = `${t}.`; } });
      store.change((st) => { st.own = [{ id: made.mission.id, at: Date.now(), mission: made.mission, desk: made.desk }, ...st.own].slice(0, 6); });
      location.hash = `mission-${made.mission.id}`;
    } catch (e) { say.replaceChildren(h('p', { class: 'note warn' }, e.code === 'unbuildable' || e.code === 'invalid_json' || e instanceof TypeError ? 'It wrote a simulator that didn\u2019t hold together, so we threw it away. Try again, or describe a narrower job.' : explain(e) || 'Stopped.')); }
    clearInterval(tick); go.disabled = false; stop.hidden = true; run = null;
  }, { kind: 'main big', end: 'arrow' });
  const stop = btn('Stop', () => run?.abort()); stop.hidden = true;

  const mine = h('div');
  const draw = () => {
    const own = store.get().own;
    mine.hidden = !own.length;
    mine.replaceChildren(own.length ? h('section', { class: 'stack', style: { 'margin-bottom': '44px' } }, h('h2', { class: 'h3' }, 'Your simulators'), h('ul', { class: 'rows' }, own.map((o) => h('li', { class: 'own-row' }, h('a', { href: `#mission-${o.id}` }, h('span', { class: 'rows-name' }, o.mission.title), h('span', { class: 'rows-meta' }, `${o.desk.company}. Made ${day(o.at)}`), h('span', { class: 'rows-price' }, store.mission(o.id).proved ? 'Proved' : ''), icon('arrow')),
      h('div', { class: 'row', style: { '--gap': '4px' } }, btn('Share', async () => toast(await copyText(JSON.stringify({ mission: o.mission, desk: o.desk })) ? 'Copied. A colleague can paste it into \u201cOpen one you were sent\u201d.' : 'Copying isn\u2019t available here.'), { kind: 'text' }), btn('Remove', () => { store.change((st) => { st.own = st.own.filter((x) => x.id !== o.id); }); draw(); }, { kind: 'text' })))))) : '');
  };
  draw();

  const open = async (given) => {
    try {
      const { mission, desk } = given;
      const check = validateMission(mission, desk, { strict: false });
      if (check.errors.length) throw new Error(check.errors[0]);
      const id = mission.id.startsWith('own-') ? mission.id : `own-${mission.id}`;
      store.change((st) => { st.own = [{ id, at: Date.now(), mission: { ...mission, id, own: true }, desk }, ...st.own.filter((x) => x.id !== id)].slice(0, 6); });
      location.hash = `mission-${id}`;
      return true;
    } catch (e) { toast('That isn\u2019t a simulator we can open.'); return false; }
  };
  const example = await load('content/own-example.json').catch(() => null);

  const el = h('div', { class: 'wrap page' },
    h('div', { class: 'section-head' }, h('h1', null, 'Simulate your own job'), h('p', { class: 'lede' }, 'Tell us what you\u2019d hand to an agent. You get a desk like the ones in the missions, about your work: messages your customers would send, mistakes your trade would recognise, and sealed cases to pass at the end.')),
    mine,
    h('div', { class: 'split form' },
      h('div', { class: 'stack', style: { '--gap': '22px' } }, fields.map((f) => f.el), h('div', { class: 'row' }, go, stop), say,
        h('p', { class: 'small soft' }, 'Leave out names, account numbers and anything confidential. Describe the kind of work, not a real case. What you write goes to Claude, and the simulator is kept in your own record here.')),
      h('div', { class: 'stack', style: { '--gap': '32px' } },
        example && h('section', { class: 'stack' }, h('h2', { class: 'h3' }, 'See a finished one'), h('p', { class: 'soft' }, `\u201c${example.mission.title}\u201d. Claude built it from the letting agent answers below, and nobody touched it up.`), h('div', { class: 'row' }, btn('Open it', () => open(example), { end: 'arrow' }))),
        h('section', { class: 'stack' }, h('h2', { class: 'h3' }, 'Not sure what to write?'), h('p', { class: 'soft' }, 'Fill the form with one of these and change it.'), h('div', { class: 'stack', style: { '--gap': '8px' } }, EXAMPLES.map(([name, v]) => btn(name, () => { fields.forEach((f) => { f.input.value = v[f.id]; }); fields[0].input.focus(); }, { kind: 'pick' })))),
        h('section', { class: 'stack' }, h('h2', { class: 'h3' }, 'Been sent one?'), h('div', { class: 'row' }, btn('Open one you were sent', () => {
          const input = h('textarea', { class: 'input data', rows: 7, 'aria-label': 'The simulator you were sent' });
          dialog('Open a simulator', (close) => h('div', { class: 'stack' }, h('p', null, 'Paste what your colleague copied.'), input, btn('Open it', async () => { let v; try { v = JSON.parse(input.value); } catch { toast('That isn\u2019t a simulator we can open.'); return; } if (await open(v)) close(); }, { kind: 'main' })));
        }))))));
  return { title: 'Your own job', el, leave() { run?.abort(); } };
}
