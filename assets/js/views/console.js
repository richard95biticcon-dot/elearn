// For whoever sells the programmes: prices, payment links, dates, places.

import { h, icon, btn, link, toast, yes, day, plural } from '../dom.js';
import { host, saveSite, shared, api } from '../host.js';
import { catalog } from '../content.js';

export async function consoleView() {
  const cat = await catalog();
  await Promise.race([host.ready, new Promise((r) => setTimeout(r, 3000))]);
  const site = structuredClone({ products: {}, cohorts: [], ...(host.site || {}) });
  const can = Boolean(host.me?.owner) && host.kind !== 'static';
  const tabs = [['prices', 'Prices and payment'], ['dates', 'Bootcamp dates'], ['people', 'People'], ['certs', 'Certificates']];
  let tab = 'prices';
  const bar = h('div', { class: 'tabs', role: 'tablist' });
  const pane = h('div', { class: 'stack', style: { 'padding-top': '24px' } });
  const save = async () => { try { await saveSite(site); toast('Saved. Everyone sees it from now on.'); } catch (e) { toast(e.message || 'That didn\u2019t save.'); } };
  const show = (k) => {
    tab = k;
    bar.replaceChildren(...tabs.map(([key, n]) => h('button', { type: 'button', role: 'tab', 'aria-selected': yes(key === tab), onclick: () => show(key) }, n)));
    pane.replaceChildren(({ prices, dates, people, certs })[k]());
  };

  function prices() {
    return h('div', { class: 'stack' }, h('p', { class: 'soft' }, 'A payment link can come from any provider that gives you one: Stripe, PayMongo, Xendit, PayPal. Leave the price empty to show \u201cpriced per team\u201d.'),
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
      field('Live session link', h('input', { class: 'input', type: 'url', placeholder: 'https://', disabled: !can, value: c.link || '', onchange: (e) => { c.link = /^https:\/\//.test(e.target.value) ? e.target.value.trim() : ''; } })),
      btn('Remove', () => { site.cohorts.splice(i, 1); draw(); }, { kind: 'text', disabled: !can }))) : [h('p', { class: 'soft' }, 'No dates yet. Until there are, bootcamps show a waiting list.')]));
    draw();
    return h('div', { class: 'stack' }, h('p', { class: 'soft' }, 'Each start needs a person to host one live session a week. Put their name in, and the link people join.'), list,
      h('div', { class: 'row' }, btn('Add a start date', () => { site.cohorts.push({ id: `c${Date.now().toString(36)}`, product: camps[0].id, starts: new Date(Date.now() + 28 * 86400000).toISOString().slice(0, 10), seats: 24, host: '', link: '' }); draw(); }, { icon: 'plus', disabled: !can }), btn('Save dates', save, { kind: 'main', disabled: !can })));
  }

  function people() {
    const box = h('div', { class: 'stack' }, h('p', { class: 'soft' }, 'Loading.'));
    (async () => {
      try {
        const rows = await shared.list('enrollments');
        const name = (id) => cat.products.find((p) => p.id === id)?.name || id;
        box.replaceChildren(rows.length ? h('div', { class: 'scroll' }, h('table', { class: 'tries' }, h('thead', null, h('tr', null, ['Who', 'Wants', 'When', ''].map((x) => h('th', null, x)))), h('tbody', null, rows.flatMap((r) => [
          ...Object.entries(r.products || {}).map(([id, w]) => { const c = site.cohorts.find((x) => x.id === w.cohort); return h('tr', null, h('td', null, r.name || r.email || 'Someone'), h('td', null, name(id), c ? `, starting ${day(`${c.starts}T12:00:00`)}` : ''), h('td', null, w.at ? day(w.at) : ''), h('td', null, w.state === 'in' ? 'Has access' : host.kind === 'server' && can ? btn('Give access', async () => { try { await api('grant', { method: 'POST', body: { user: r.id, product: id } }); toast('Done'); show('people'); } catch (e) { toast(e.message); } }) : 'Asked')); }),
          r.team ? h('tr', null, h('td', null, r.name || 'Someone'), h('td', null, h('details', { class: 'script' }, h('summary', null, 'Team brief'), h('p', { style: { 'white-space': 'pre-line' } }, r.team.text))), h('td', null, day(r.team.at)), h('td')) : null])))) : h('p', { class: 'soft' }, 'Nobody has asked for anything yet.'));
      } catch { box.replaceChildren(h('p', { class: 'soft' }, 'Requests can\u2019t be read here. Only the owner can see them.')); }
    })();
    return box;
  }

  function certs() {
    const box = h('div', { class: 'stack' }, h('p', { class: 'soft' }, 'Loading.'));
    shared.list('certificates').then((rows) => box.replaceChildren(rows.length ? h('ul', { class: 'rows' }, rows.map((r) => h('li', null, h('a', { href: `#verify-${r.id}` }, h('span', { class: 'rows-name' }, r.name), h('span', { class: 'rows-meta' }, `${cat.products.find((p) => p.id === r.cert)?.name || ''}, ${day(r.at)}`), h('span', { class: 'rows-price data' }, r.id), icon('arrow'))))) : h('p', { class: 'soft' }, 'None issued yet.'))).catch(() => box.replaceChildren(h('p', { class: 'soft' }, 'These can\u2019t be read here.')));
    return box;
  }
  show(tab);
  return { title: 'Owner console', el: h('div', { class: 'wrap page' }, h('div', { class: 'section-head' }, h('h1', null, 'Owner console'), h('p', { class: 'lede' }, `${plural(cat.products.filter((p) => !p.free).length, 'programme')} on sale. Change what they cost, when they start and where people pay.`)),
    can ? null : h('p', { class: 'note', style: { 'margin-bottom': '20px' } }, host.kind === 'static' ? 'This copy is plain files, so there is nowhere to save changes. Run the server, or use the page on claude.ai.' : 'Only the owner can change these. You\u2019re looking at a read-only copy.'), bar, pane) };
}
const field = (label, input) => h('label', { class: 'field' }, h('span', null, label), input);
export { link };
