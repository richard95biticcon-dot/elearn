// Buying or asking for a place. No card details are ever typed here: payment
// happens on the payment provider's own page.

import { brand } from '../brand.js';
import { h, icon, btn, link, toast, day, plural } from '../dom.js';
import { catalog, index } from '../content.js';
import { host, shared, api } from '../host.js';
import { store } from '../store.js';
import { hoursOf } from '../ui/chart.js';
import { withSettings, priceOf, nextCohort } from './programs.js';

// One record per person, holding everything they have asked for.
export async function sendRequests() {
  if (host.kind !== 'artifact' || !host.me) return;
  const { wants, team } = store.get();
  const products = Object.fromEntries(Object.entries(wants).filter(([, w]) => w.state).map(([k, w]) => [k, { at: w.at || 0, cohort: w.cohort || null }]));
  await shared.put('enrollments', host.me.id, { products, team: team || null, at: Date.now() });
}

const today = () => new Date().toISOString().slice(0, 10);
export const lengthOf = (p, ix) => (p.weeksCount ? `${plural(p.weeksCount, 'week')}, ${p.hours[0].toLowerCase()}${p.hours.slice(1)}` : p.type === 'certification' ? `${p.minutes} minutes on the clock, then the examiner` : `About ${plural(hoursOf(p, ix), 'hour')}`);

export async function enrolView(id) {
  const [cat, ix] = await Promise.all([catalog(), index()]);
  await Promise.race([host.ready, new Promise((r) => setTimeout(r, 2500))]);
  const raw = cat.products.find((p) => p.id === id);
  if (!raw) throw new Error('We don\u2019t have a programme by that name.');
  if (raw.team) { location.replace('#teams'); return { title: raw.name, el: h('div') }; }
  const box = h('div');
  const onServer = host.kind === 'server';
  const place = () => (onServer ? host.me?.places?.find((x) => x.product === id) : store.get().wants[id]?.state ? store.get().wants[id] : null);
  const attempts = () => host.me?.attempts?.[id] || 0;
  const draw = () => box.replaceChildren(page());

  function page() {
    const p = withSettings(raw);
    const exam = p.type === 'certification';
    const had = place();
    const isIn = p.free || (onServer && had?.state === 'in' && (!exam || attempts() > 0));
    const open = (p.cohorts || []).filter((c) => c.starts >= today()).sort((a, b) => a.starts.localeCompare(b.starts));
    const summary = h('dl', { class: 'facts ruled' }, h('div', { class: 'facts-in' }, [['Price', priceOf(p)], ['Length', lengthOf(p, ix)], p.type === 'bootcamp' && ['Next start', nextCohort(p)?.name || 'Not set yet'], ['Refunds', '14 days']].filter((x) => x && x[1]).map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))));

    let main;
    if (isIn) main = [h('h1', null, p.free ? p.name : 'You\u2019re in'), h('p', { class: 'lede' }, exam ? `${plural(attempts(), 'sealed attempt')} on your account. Sit it whenever you\u2019re ready.` : p.free ? 'This one is free. Nothing to buy.' : 'This programme is on your account.'),
      h('div', { class: 'row' }, exam ? link('Go to the checkride', `#checkride-${id}`, { kind: 'main big', end: 'arrow' }) : p.type === 'bootcamp' ? link('Open the weekly plan', `#cohort-${id}`, { kind: 'main big', end: 'arrow' }) : link('Start', `#programme-${id}`, { kind: 'main big', end: 'arrow' }))];
    else if (onServer && !host.me) main = [h('h1', null, p.name), h('p', { class: 'lede' }, 'Sign in or make an account first, so what you buy stays yours.'), h('div', { class: 'row' }, link('Sign in or join', `#account-${id}`, { kind: 'main big', end: 'arrow' }))];
    else if (had?.state === 'asked') main = waiting(p, had, open);
    else main = order(p, open, had);
    return h('div', { class: 'wrap page' }, h('a', { class: 'crumb', href: `#programme-${id}` }, icon('back'), 'Back to the programme'), h('div', { class: 'prog' }, h('div', { class: 'stack', style: { '--gap': '20px' } }, main), summary));
  }

  function order(p, open, had) {
    const camp = p.type === 'bootcamp';
    const pick = h('select', { class: 'input', id: 'en-cohort' }, open.map((c) => h('option', { value: c.id }, `${day(`${c.starts}T12:00:00`)}${c.host ? `, with ${c.host}` : ''}`)), h('option', { value: '' }, open.length ? 'None of these. Tell me about the next one' : 'Tell me when dates are set'));
    const agree = h('input', { type: 'checkbox', id: 'en-ok' });
    const pays = Boolean(p.payUrl) || (onServer && host.pay);
    const label = () => (camp && !pick.value ? 'Join the waiting list' : pays ? `Go to payment, ${priceOf(p)}` : 'Ask for a place');
    const go = btn(label(), async () => {
      if (!agree.checked) { toast('Tick the box about refunds first.'); return; }
      go.disabled = true;
      const cohort = camp ? pick.value : null;
      try {
        if (onServer) {
          const res = await api('enrol', { method: 'POST', body: { product: id, cohort } });
          if (res.url) { location.href = res.url; return; }
          await host.refresh();
        } else {
          store.change((st) => { st.wants[id] = { ...(st.wants[id] || {}), at: Date.now(), cohort, state: 'asked' }; });
          await sendRequests().catch(() => {});
        }
        draw();
      } catch (e) { toast(e.message || 'That didn\u2019t go through. Try again.'); go.disabled = false; }
    }, { kind: 'main big', end: 'arrow' });
    pick.addEventListener('change', () => { go.querySelector('span').textContent = label(); });
    return [h('h1', null, p.name), h('p', { class: 'lede' }, p.promise),
      had?.state === 'in' ? h('p', { class: 'note' }, 'You\u2019ve used your attempt. This buys another.') : null,
      camp ? h('div', { class: 'field' }, h('label', { for: 'en-cohort' }, 'Which start?'), pick) : null,
      h('label', { class: 'tick', for: 'en-ok' }, agree, h('span', null, cat.terms.refund, brand.terms && [' You also accept the ', h('a', { href: brand.terms, target: '_blank', rel: 'noopener' }, 'terms'), '.'])),
      h('div', { class: 'row' }, go),
      h('p', { class: 'small soft' }, pays ? 'Payment happens on the payment provider\u2019s own page. We never see your card.' : onServer ? 'No card needed here. The owner confirms your place and tells you how to pay.' : 'Payment isn\u2019t connected in this copy. Asking for a place costs nothing and books nothing.')];
  }

  function waiting(p, had, open) {
    const listed = p.type === 'bootcamp' && !had.cohort;
    const start = open.find((c) => c.id === had.cohort);
    const pay = !listed && p.payUrl;
    return [h('h1', null, listed ? 'You\u2019re on the list' : 'We\u2019ve got your request'),
      h('p', { class: 'lede' }, listed ? 'You\u2019ll hear when the next start is set.' : pay ? 'One step left. Payment opens on the provider\u2019s own page.' : onServer ? (host.pay ? 'If you\u2019ve just paid, this page updates by itself in a few seconds.' : 'The owner will confirm your place and be in touch.') : 'This is a preview, so nothing has been charged and nobody has been booked. Everything in the programme is open to you now.'),
      start ? h('p', null, `Your start: ${day(`${start.starts}T12:00:00`)}${start.host ? `, with ${start.host}` : ''}.`) : null,
      h('div', { class: 'row' }, pay ? h('a', { class: 'btn main big', href: p.payUrl, target: '_blank', rel: 'noopener' }, h('span', null, `Pay ${priceOf(p)}`), icon('arrow')) : null, link('See what\u2019s in it', `#programme-${id}`, { kind: pay ? 'big' : 'main big' }),
        btn('Change or cancel', async () => {
          if (onServer) { try { await api('enrol', { method: 'DELETE', body: { product: id } }); await host.refresh(); } catch (e) { toast(e.message); } } else { store.change((st) => { delete st.wants[id].state; st.wants[id].edited = Date.now(); }); await sendRequests().catch(() => {}); }
          draw();
        }, { kind: 'text' }))];
  }

  draw();
  // Somebody coming back from the payment page may be a moment ahead of the bank.
  let tries = 0;
  const poll = setInterval(async () => { if (!onServer || !host.pay || place()?.state !== 'asked' || ++tries > 12) { clearInterval(poll); return; } await host.refresh(); }, 3000);
  const off = host.on(() => { if (!box.querySelector('#en-ok')?.checked) draw(); });
  return { title: raw.name, el: box, leave() { off(); clearInterval(poll); } };
}
