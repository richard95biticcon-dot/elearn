// The certificate, and the page where anyone can check one.

import { h, btn, link, money, pct, mins, day, toast } from '../dom.js';
import { replay, publicReplay, decode, encode, expires } from '../engine/certify.js';
import { catalog, mission as loadMission } from '../content.js';
import { myCertificates } from '../seat.js';
import { store } from '../store.js';
import { host, shared, copyText, api } from '../host.js';
import { brand } from '../brand.js';
import { dayRows } from './checkride.js';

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
    rows: [['Sealed days passed', '5 of 5'], ['Handled right', '96%'], ['Harm on the worst day', '$0'], ['People\u2019s time a day', '38 min'], ['Sound answers', '4 of 5'], ['Practice runs used', '4 of 5']],
  });
}

const MARKED = { self: ', marked by the candidate', person: '', ai: '' };
const rowsFor = (cert, v, p) => [
  ['Sealed days passed', `${v.runs.filter((x) => x.harm <= v.target.harm && x.right + 1e-9 >= v.target.right).length} of ${v.runs.length}`],
  ['Handled right', pct(v.total.right)],
  ['Harm on the worst day', money(v.total.harm)],
  ['People\u2019s time a day', mins(v.total.minutes)],
  ...(v.audit ? [['Planted faults named', `${v.audit.hit} of ${v.audit.of}`]] : []),
  ['Sound answers', `${v.sound} of ${p.oral}${MARKED[cert.marked] || ''}`],
  ['Practice runs used', `${cert.runs} of ${p.practice}`],
];

// A certificate is always shown as the result of running it. Here that happens
// in the browser; on the server it happens there, because the cases are sealed.
async function inBrowser(cert) {
  const cat = await catalog();
  const p = cat.products.find((x) => x.id === cert.cert && x.ride);
  if (!p) throw new Error('That certificate is for a programme we don\u2019t know.');
  const { mission, desk } = await loadMission(p.ride);
  return { certificate: cert, desk: { name: desk.name, company: desk.company }, replay: publicReplay(mission, replay(mission, cert)), code: encode(cert) };
}
async function find(id) {
  if (host.kind === 'server') return api(`verify/${id}`);
  const mine = store.get().certs[id];
  const found = mine || await shared.get('certificates', id);
  if (!found) throw new Error('No certificate with that number is recorded here. Ask the holder for the long code.');
  return inBrowser(found.code ? decode(found.code) : found);
}
const open = async (code) => (host.kind === 'server' ? api('verify', { method: 'POST', body: { code } }) : inBrowser(decode(code)));

async function show({ certificate: cert, desk, replay: v, code }, { mine } = {}) {
  const cat = await catalog();
  const p = cat.products.find((x) => x.id === cert.cert);
  const until = expires(cert, cat.terms.valid);
  const days = h('div', { class: 'days' });
  const say = h('p', { class: 'lede', 'aria-live': 'polite' });
  const again = btn('Run the five days again', async () => {
    again.disabled = true; say.textContent = '';
    await dayRows(days, v);
    say.textContent = v.ok ? 'Same setup, same days, same result. It holds.' : 'This doesn\u2019t meet the standard for the certificate.';
    again.disabled = false;
  }, { kind: 'run', icon: 'play' });
  const share = code ? btn('Copy the certificate code', async () => toast(await copyText(code) ? 'Copied. Anyone can paste it on the check page.' : 'Copying isn\u2019t available here.'), { icon: 'copy' })
    : btn('Copy a link to this', async () => toast(await copyText(`${location.origin}${location.pathname}#verify-${cert.id}`) ? 'Copied. Anyone with the link can check it.' : 'Copying isn\u2019t available here.'), { icon: 'copy' });
  return h('div', { class: 'wrap page stack', style: { '--gap': '40px' } },
    v.ok ? null : h('p', { class: 'note warn' }, 'Something is wrong with this certificate. When its setup is run again, it doesn\u2019t meet the standard.'),
    h('div', { class: 'cert-view' },
      paper({ name: cert.name || 'Unnamed', title: p.name, id: cert.id, at: day(cert.at), until: day(until), promise: `took over ${/^the /i.test(desk.name) ? '' : 'the '}${desk.name[0].toLowerCase()}${desk.name.slice(1)} at ${desk.company}, and showed the evidence below.`, rows: rowsFor(cert, v, p) }),
      h('div', { class: 'stack' }, h('h1', { class: 'h2' }, mine ? 'Passed' : v.ok ? 'This one checks out' : 'This one doesn\u2019t check out'),
        h('p', { class: 'soft' }, cert.signed ? 'Issued, signed and recorded by this site.' : 'The result can be checked by running it. The name is what the candidate typed: this copy has no issuing server to confirm it.'),
        Date.now() > until ? h('p', { class: 'note warn' }, 'It has passed its renewal date.') : null,
        h('div', { class: 'row' }, again, mine && share),
        say, days, v.setup ? h('details', { class: 'script' }, h('summary', null, 'The setup that passed'), h('dl', { class: 'setup' }, v.setup.map((s) => h('div', null, h('dt', null, s.label), h('dd', null, s.value))))) : null)));
}

export async function certificateView(id) {
  await Promise.race([host.ready, new Promise((r) => setTimeout(r, 2500))]);
  if (!myCertificates().some((c) => c.id === id)) return verifyView(id);
  return { title: 'Certificate', el: await show(await find(id), { mine: true }) };
}

export async function verifyView(rest) {
  await Promise.race([host.ready, new Promise((r) => setTimeout(r, 2500))]);
  const input = h('textarea', { class: 'input data', rows: 4, id: 'cert-code', placeholder: 'A certificate number such as 7KQ2-M9XR-4TBD, or the long code' });
  const out = h('div');
  const say = h('p', { class: 'note warn', hidden: true });
  const check = async (text) => {
    say.hidden = true; out.replaceChildren();
    const t = text.trim();
    if (!t) { input.focus(); return; }
    try {
      out.replaceChildren(await show(/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/i.test(t) ? await find(t.toUpperCase()) : await open(t)));
    } catch (e) { say.hidden = false; say.textContent = e instanceof SyntaxError || e.name === 'InvalidCharacterError' ? 'That isn\u2019t a certificate code. Check that all of it was pasted.' : e.message; }
  };
  const el = h('div', null, h('div', { class: 'wrap page narrow stack' }, h('h1', null, 'Check a certificate'),
    h('p', { class: 'lede' }, `Don\u2019t take our word for it. Paste the number or the code and the holder\u2019s setup runs through its five sealed days again${host.kind === 'server' ? '' : ', here, in your browser'}.`),
    h('div', { class: 'field' }, h('label', { for: 'cert-code' }, 'Certificate number or code'), input),
    h('div', { class: 'row' }, btn('Check it', () => check(input.value), { kind: 'main big' }), link('What the certifications test', '#certifications')), say), out);
  if (rest) { input.value = rest; check(rest); }
  return { title: 'Check a certificate', el };
}
