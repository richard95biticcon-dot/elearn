// For whoever sells the programmes: prices, payment links, dates, people,
// answers to mark and certificates.

import { h, icon, btn, toast, yes, day, plural, pct } from '../dom.js';
import { host, cap, saveSite, give, copyText, shared, api } from '../host.js';
import { catalog, index } from '../content.js';
import { GROUPS } from '../engine/sim.js';

const field = (label, input) => h('label', { class: 'field' }, h('span', null, label), input);
const table = (heads, rows) => h('div', { class: 'scroll' }, h('table', { class: 'tries' }, h('thead', null, h('tr', null, heads.map((x) => h('th', null, x)))), h('tbody', null, rows)));

export async function consoleView() {
  const [cat, ix] = await Promise.all([catalog(), index()]);
  await Promise.race([host.ready, new Promise((r) => setTimeout(r, 3000))]);
  const site = structuredClone({ products: {}, cohorts: [], ...(host.site || {}) });
  site.products ||= {}; site.cohorts ||= [];
  const can = Boolean(host.me?.owner) && host.kind !== 'static';
  const onServer = host.kind === 'server';
  const nameOf = (id) => cat.products.find((p) => p.id === id)?.name || id;
  const tabs = [['prices', 'Prices and payment', prices], ['dates', 'Bootcamp dates', dates], ['requests', 'Requests', requests], onServer && ['progress', 'Progress', progress], onServer && !host.has.ai && ['marking', 'To mark', marking], ['certs', 'Certificates', certs]].filter(Boolean);
  const bar = h('div', { class: 'tabs', role: 'tablist' });
  const pane = h('div', { class: 'stack', style: { 'padding-top': '24px' } });
  const save = async () => { try { await saveSite(site); toast('Saved. Everyone sees it from now on.'); } catch (e) { toast(e.message || 'That didn\u2019t save.'); } };
  const show = (k) => {
    bar.replaceChildren(...tabs.map(([key, n]) => h('button', { type: 'button', role: 'tab', 'aria-selected': yes(key === k), onclick: () => show(key) }, n)));
    pane.replaceChildren(tabs.find(([key]) => key === k)[2]());
  };
  // A pane that fills in when its data arrives.
  const later = (get, draw, empty, denied = 'Only the owner can see this.') => {
    const box = h('div', { class: 'stack' }, h('p', { class: 'soft' }, 'Loading.'));
    get().then((rows) => box.replaceChildren(rows.length ? draw(rows) : h('p', { class: 'soft' }, empty))).catch(() => box.replaceChildren(h('p', { class: 'soft' }, denied)));
    return box;
  };

  function prices() {
    return h('div', { class: 'stack' }, h('p', { class: 'soft' }, onServer && host.pay ? 'Card payments are on, so people pay by card at the price you set here. Add a payment link only where you want to use something else.' : 'A payment link can come from any provider that gives you one: Stripe, PayMongo, Xendit, PayPal. Leave the price empty to show \u201cpriced per team\u201d.'),
      h('div', { class: 'scroll' }, h('table', { class: 'tries admin' }, h('thead', null, h('tr', null, ['Programme', 'Price, US dollars', 'Payment link'].map((x) => h('th', null, x)))), h('tbody', null, cat.products.filter((p) => !p.free).map((p) => {
        const own = (site.products[p.id] ||= {});
        const price = h('input', { class: 'input', type: 'number', min: 0, step: 1, 'aria-label': `Price of ${p.name}`, disabled: !can, value: own.price ?? p.price ?? '' });
        const url = h('input', { class: 'input', type: 'url', placeholder: 'https://', 'aria-label': `Payment link for ${p.name}`, disabled: !can, value: own.payUrl || '' });
        price.addEventListener('change', () => { own.price = price.value === '' ? null : Number(price.value); });
        url.addEventListener('change', () => { const v = url.value.trim(); if (v && !/^https:\/\//.test(v)) { toast('Payment links start with https://'); url.value = own.payUrl || ''; return; } own.payUrl = v; });
        return h('tr', null, h('td', null, h('b', null, p.name)), h('td', null, price), h('td', null, url));
      })))), h('div', { class: 'row' }, btn('Save prices', save, { kind: 'main', disabled: !can })));
  }

  function dates() {
    const camps = cat.products.filter((p) => p.type === 'bootcamp');
    const list = h('div', { class: 'stack' });
    const draw = () => list.replaceChildren(...(site.cohorts.length ? site.cohorts.map((c, i) => h('div', { class: 'cohort-row' },
      field('Bootcamp', h('select', { class: 'input', disabled: !can, onchange: (e) => { c.product = e.target.value; } }, camps.map((p) => h('option', { value: p.id, selected: p.id === c.product }, p.name)))),
      field('Starts', h('input', { class: 'input', type: 'date', disabled: !can, value: c.starts, onchange: (e) => { c.starts = e.target.value; } })),
      field('Places', h('input', { class: 'input', type: 'number', min: 1, disabled: !can, value: c.seats || '', onchange: (e) => { c.seats = Number(e.target.value) || null; } })),
      field('Host', h('input', { class: 'input', disabled: !can, value: c.host || '', onchange: (e) => { c.host = e.target.value.trim(); } })),
      field('Live session link', h('input', { class: 'input', type: 'url', placeholder: 'https://', disabled: !can, value: c.link || '', onchange: (e) => { c.link = /^https:\/\//.test(e.target.value) ? e.target.value.trim() : ''; e.target.value = c.link; } })),
      btn('Remove', () => { site.cohorts.splice(i, 1); draw(); }, { kind: 'text', disabled: !can }))) : [h('p', { class: 'soft' }, 'No dates yet. Until there are, bootcamps show a waiting list.')]));
    draw();
    return h('div', { class: 'stack' }, h('p', { class: 'soft' }, `Each start needs a person to host one live session a week. Put their name in, and the link people join.${onServer ? ' Only people with a place can see the link.' : ''}`), list,
      h('div', { class: 'row' }, btn('Add a start date', () => { site.cohorts.push({ id: `c${Date.now().toString(36)}`, product: camps[0].id, starts: new Date(Date.now() + 28 * 86400000).toISOString().slice(0, 10), seats: 24, host: '', link: '' }); draw(); }, { icon: 'plus', disabled: !can }), btn('Save dates', save, { kind: 'main', disabled: !can })));
  }

  function requests() {
    const allow = (r, id) => btn('Give access', async () => { try { await api('grant', { method: 'POST', body: { user: r.id, product: id } }); toast('Done'); show('requests'); } catch (e) { toast(e.message); } });
    const row = (r) => [
      ...Object.entries(r.products || {}).map(([id, w]) => {
        const c = site.cohorts.find((x) => x.id === w.cohort);
        return h('tr', null, h('td', null, r.name || 'Someone', r.email && h('small', { class: 'soft', style: { display: 'block' } }, r.email)), h('td', null, nameOf(id), c ? `, starting ${day(`${c.starts}T12:00:00`)}` : ''), h('td', null, w.at ? day(w.at) : ''), h('td', null, w.state === 'in' ? 'Has access' : w.state === 'refunded' ? 'Refunded' : onServer && can ? allow(r, id) : 'Asked'));
      }),
      r.team && h('tr', null, h('td', null, r.name || 'Someone', r.email && h('small', { class: 'soft', style: { display: 'block' } }, r.email)), h('td', null, h('details', { class: 'script' }, h('summary', null, 'Team brief'), h('p', { style: { 'white-space': 'pre-line' } }, r.team.text))), h('td', null, day(r.team.at)), h('td')),
    ];
    // On claude.ai a request holds only the person's id. Their name is looked up each time.
    const named = async () => {
      const rows = await shared.list('enrollments');
      if (host.kind !== 'artifact') return rows;
      const who = await cap('user').then((u) => u?.profiles(rows.map((r) => r.id))).catch(() => null);
      return rows.map((r) => ({ ...r, name: who?.[r.id]?.name || '' }));
    };
    return later(named, (rows) => table(['Who', 'Wants', 'When', ''], rows.flatMap(row).filter(Boolean)), 'Nobody has asked for anything yet.', 'Requests can\u2019t be read here. Only the owner can see them.');
  }

  // Who has proved what, and how many tries it took.
  function progress() {
    return later(async () => (await api('learners')).items, (people) => {
      const rows = people.map((u) => h('tr', null, h('td', null, u.name, h('small', { class: 'soft', style: { display: 'block' } }, u.email)),
        h('td', null, u.owns.length ? u.owns.map(nameOf).join(', ') : 'Nothing bought'),
        h('td', null, u.proved.length ? h('details', { class: 'script' }, h('summary', null, plural(u.proved.length, 'desk')), h('ul', { class: 'plain' }, u.proved.map((x) => h('li', null, `${ix.missions[x.id].title} (${GROUPS[ix.missions[x.id].control].name.toLowerCase()}): ${pct(x.right)}, ${x.tries === 1 ? 'first try' : `${x.tries} tries`}${x.shown ? ', after seeing an answer' : ''}`)))) : 'None yet'),
        h('td', null, u.certificates.length ? u.certificates.map(nameOf).join(', ') : ''),
        h('td', null, btn('Reset link', async () => { try { const { path } = await api('reset-link', { method: 'POST', body: { user: u.id } }); toast(await copyText(`${location.origin}${location.pathname}${path}`) ? 'Copied. It lets them choose a new password, once, within a day.' : 'Copying isn\u2019t available here.'); } catch (e) { toast(e.message); } }, { kind: 'text' }))));
      const cell = (x) => `"${String(x).replace(/^([=+\-@])/, '\'$1').replace(/"/g, '""')}"`;
      const csv = () => [['Name', 'Email', 'Desk', 'Company', 'Skill', 'Handled right', 'Tries', 'Saw an answer', 'Date'], ...people.flatMap((u) => u.proved.map((x) => { const m = ix.missions[x.id]; return [u.name, u.email, m.title, ix.desks[m.desk].company, GROUPS[m.control].name, pct(x.right), x.tries, x.shown ? 'yes' : 'no', new Date(x.at).toISOString().slice(0, 10)]; }))].map((r) => r.map(cell).join(',')).join('\r\n');
      return h('div', { class: 'stack' }, table(['Who', 'Programmes', 'Proved', 'Certificates', ''], rows), h('div', { class: 'row' }, btn('Save as a spreadsheet', async () => toast(await give('progress.csv', csv())), { icon: 'save' })));
    }, 'Nobody has made an account yet.');
  }

  // Without Claude on the server, a person reads the examiner's answers.
  function marking() {
    return later(async () => (await api('marking')).items, (list) => h('div', { class: 'stack', style: { '--gap': '40px' } }, list.map((r) => {
      const marks = r.answers.map((a) => ({ covered: a.good.map(() => false), note: '' }));
      const send = btn('Send the result', async () => { send.disabled = true; try { const { state } = await api(`marking/${r.id}`, { method: 'POST', body: { marks } }); toast(state === 'passed' ? `${r.name} passed. Their certificate has been issued.` : `${r.name} didn\u2019t pass this time. They can see which half needs work.`); show('marking'); } catch (e) { toast(e.message); send.disabled = false; } }, { kind: 'main big' });
      return h('section', { class: 'stack' }, h('h2', null, `${r.name}, ${nameOf(r.cert)}`), h('p', { class: 'soft' }, `${r.desk}, ${day(r.at)}. Sealed days: ${r.sealed.ok ? 'held' : 'did not hold'}, ${pct(r.sealed.total.right)} right.`),
        h('details', { class: 'script' }, h('summary', null, 'Their setup'), h('dl', { class: 'setup' }, r.setup.map((s) => h('div', null, h('dt', null, s.label), h('dd', null, s.value))))),
        r.field && h('details', { class: 'script' }, h('summary', null, 'Their field evidence'), h('p', { style: { 'white-space': 'pre-line' } }, r.field)),
        r.answers.map((a, i) => h('div', { class: 'stack marking' }, h('h3', null, a.q), h('p', { class: 'said' }, a.a), h('p', { class: 'small soft' }, 'Tick what the answer covers. Different wording is fine; a vague gesture isn\u2019t.'),
          h('div', { class: 'stack', style: { '--gap': '4px' } }, a.good.map((g, k) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', onchange: (e) => { marks[i].covered[k] = e.target.checked; } }), h('span', null, g)))),
          field('A note to them', h('input', { class: 'input', oninput: (e) => { marks[i].note = e.target.value; } })))),
        h('div', { class: 'row' }, send));
    })), 'Nothing is waiting to be marked.');
  }

  function certs() {
    return later(() => shared.list('certificates'), (rows) => h('ul', { class: 'rows' }, rows.sort((a, b) => b.at - a.at).map((r) => h('li', null, h('a', { href: `#verify-${r.id}` }, h('span', { class: 'rows-name' }, r.name), h('span', { class: 'rows-meta' }, `${nameOf(r.cert)}, ${day(r.at)}`), h('span', { class: 'rows-price data' }, r.id), icon('arrow'))))), 'None issued yet.', 'These can\u2019t be read here.');
  }

  show('prices');
  return { title: 'Owner console', el: h('div', { class: 'wrap page' }, h('div', { class: 'section-head' }, h('h1', null, 'Owner console'), h('p', { class: 'lede' }, `${plural(cat.products.filter((p) => !p.free).length, 'programme')} on sale. Change what they cost, when they start and where people pay.`)),
    can ? null : h('p', { class: 'note', style: { 'margin-bottom': '20px' } }, host.kind === 'static' ? 'This copy is plain files, so there is nowhere to save changes. Run the server, or use the page on claude.ai.' : 'Only the owner can change these. You\u2019re looking at a read-only copy.'), bar, pane) };
}
