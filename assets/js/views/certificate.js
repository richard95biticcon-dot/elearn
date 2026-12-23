// The certificate, and the page where anyone can check one.

import { h, icon, btn, link, money, pct, mins, day, toast, wait, calm } from '../dom.js';
import { replay, decode, encode, expires } from '../engine/certify.js';
import { pips } from '../ui/board.js';
import { setupList } from '../ui/controls.js';
import { catalog, mission as loadMission } from '../content.js';
import { store } from '../store.js';
import { host, shared, copyText, api } from '../host.js';
import { brand } from '../brand.js';

export function paper({ name, title, promise, id, at, until, rows, sample }) {
  return h('article', { class: `paper ruled ${sample ? 'sample' : ''}`, 'aria-label': `${title}, ${name}` },
    h('div', { class: 'paper-in' },
      h('p', { class: 'paper-brand' }, brand.name),
      h('p', { class: 'paper-title' }, title),
      h('p', { class: 'paper-name' }, name),
      h('p', { class: 'soft' }, promise),
      h('dl', { class: 'evidence' }, rows.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))),
      h('div', { class: 'paper-foot small' }, h('span', null, `Issued ${at}`), h('span', null, `Current until ${until}`), h('span', { class: 'data' }, id))),
    sample && h('p', { class: 'stamp' }, 'Sample'));
}

export function sampleCertificate() {
  return paper({
    sample: true, name: 'Your name here', title: 'Certified AI Operator', id: '7KQ2-M9XR-4TBD', at: 'the day you pass', until: 'a year later',
    promise: 'took over the night desk of The Marram Hotel, made its agent safe, and explained the choices.',
    rows: [['Sealed days passed', '5 of 5'], ['Handled right', '96%'], ['Harm on the worst day', '$0'], ['People\u2019s time a day', '38 min'], ['Examiner\u2019s questions', '4 of 5 sound'], ['Practice runs used', '4 of 5']],
  });
}

const rowsFor = (cert, r, p) => [
  ['Sealed days passed', `${r.result.runs.filter((x) => x.harm <= r.result.target.harm && x.right >= r.result.target.right).length} of 5`],
  ['Handled right', pct(r.result.total.right)],
  ['Harm on the worst day', money(r.result.total.harm)],
  ['People\u2019s time a day', mins(r.result.total.minutes)],
  ...(r.audit ? [['Planted faults named', `${r.audit.hit} of ${r.audit.faults.length}`]] : []),
  ['Examiner\u2019s questions', `${r.sound} of ${p.oral} sound${cert.marked === 'self' ? ', marked by the candidate' : ''}`],
  ['Practice runs used', `${cert.runs} of ${p.practice}`],
];

async function show(cert, { mine } = {}) {
  const cat = await catalog();
  const p = cat.products.find((x) => x.id === cert.cert);
  if (!p) throw new Error('That certificate is for a programme we don\u2019t know.');
  const { mission, desk } = await loadMission(p.ride);
  const r = replay(mission, cert);
  const until = expires(cert, cat.terms.valid);
  const days = h('div', { class: 'days' });
  const say = h('p', { class: 'lede', 'aria-live': 'polite' });
  const again = btn('Run the five days again', async () => {
    again.disabled = true; days.replaceChildren(); say.textContent = '';
    for (const [i, run] of r.result.runs.entries()) {
      if (!calm()) await wait(420);
      const bad = run.harm > r.result.target.harm || run.right < r.result.target.right;
      days.append(h('div', { class: `dayrow ${bad ? 'bad' : ''}` }, h('b', null, `Day ${i + 1}`), pips(run.results), h('span', { class: 'res' }, `${pct(run.right)} right, ${money(run.harm)}, ${mins(run.minutes)}`)));
    }
    say.textContent = r.ok ? 'Same setup, same days, same result. It holds.' : 'This doesn\u2019t meet the standard for the certificate.';
    again.disabled = false;
  }, { kind: 'run', icon: 'play' });
  const code = encode(cert);
  return h('div', { class: 'wrap page stack', style: { '--gap': '40px' } },
    r.ok ? null : h('p', { class: 'note warn' }, 'Something is wrong with this certificate. When its setup is run again, it doesn\u2019t meet the standard.'),
    h('div', { class: 'cert-view' },
      paper({ name: cert.name || 'Unnamed', title: p.name, id: cert.id, at: day(cert.at), until: day(until), promise: `took over ${desk.name.toLowerCase().startsWith('the') ? '' : 'the '}${desk.name.toLowerCase()} at ${desk.company}, and showed the evidence below.`, rows: rowsFor(cert, r, p) }),
      h('div', { class: 'stack' }, h('h1', { class: 'h2' }, mine ? 'Passed' : r.ok ? 'This one checks out' : 'This one doesn\u2019t check out'),
        h('p', { class: 'soft' }, cert.signed ? 'Issued and recorded by this site. The name was confirmed when the certificate was signed.' : 'The result can be checked by running it. The name is what the candidate typed: this copy has no issuing server to confirm it.'),
        Date.now() > until ? h('p', { class: 'note warn' }, 'It has passed its renewal date.') : null,
        h('div', { class: 'row' }, again, mine && btn('Copy the certificate code', async () => toast(await copyText(code) ? 'Copied. Anyone can paste it on the check page.' : 'Copying isn\u2019t available here.'), { icon: 'copy' })),
        say, days, h('details', { class: 'script' }, h('summary', null, 'The setup that passed'), setupList(mission, r.config)))));
}

export async function certificateView(id) {
  const ride = Object.values(store.get().rides).find((x) => x.cert?.id === id);
  if (ride) return { title: 'Certificate', el: await show(ride.cert, { mine: true }) };
  return verifyView(id);
}

export async function verifyView(rest) {
  const input = h('textarea', { class: 'input data', rows: 4, id: 'cert-code', placeholder: 'A certificate number such as 7KQ2-M9XR-4TBD, or the long code' });
  const out = h('div');
  const say = h('p', { class: 'note warn', hidden: true });
  const check = async (text) => {
    say.hidden = true; out.replaceChildren();
    const t = text.trim();
    if (!t) return;
    try {
      let cert;
      if (/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/i.test(t)) {
        const found = host.kind === 'server' ? (await api(`verify/${t.toUpperCase()}`)).certificate : await shared.get('certificates', t.toUpperCase());
        if (!found) throw new Error('No certificate with that number is recorded here. Ask the holder for the long code.');
        cert = found.code ? { ...decode(found.code), signed: Boolean(found.signed) } : found;
      } else cert = { ...decode(t), signed: false };
      out.replaceChildren(await show(cert));
    } catch (e) { say.hidden = false; say.textContent = e instanceof SyntaxError || e.name === 'InvalidCharacterError' ? 'That isn\u2019t a certificate code. Check that all of it was pasted.' : e.message; }
  };
  const el = h('div', null, h('div', { class: 'wrap page narrow stack' }, h('h1', null, 'Check a certificate'),
    h('p', { class: 'lede' }, 'Don\u2019t take our word for it. Paste the number or the code and the holder\u2019s setup runs through its five sealed days again, here, in your browser.'),
    h('div', { class: 'field' }, h('label', { for: 'cert-code' }, 'Certificate number or code'), input),
    h('div', { class: 'row' }, btn('Check it', () => check(input.value), { kind: 'main big' }), link('What the certifications test', '#certifications')), say), out);
  if (rest) { input.value = rest; check(rest); }
  return { title: 'Check a certificate', el };
}
