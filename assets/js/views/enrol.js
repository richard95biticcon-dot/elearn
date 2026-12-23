// Buying or asking for a place. No card details are ever typed here: payment
// happens on the payment provider's own page.

import { h, icon, btn, link, toast, day } from '../dom.js';
import { catalog } from '../content.js';
import { host, shared, api } from '../host.js';
import { store } from '../store.js';
import { withSettings, priceOf, nextCohort } from './programs.js';

export async function enrolView(id) {
  const cat = await catalog();
  await Promise.race([host.ready, new Promise((r) => setTimeout(r, 1500))]);
  const raw = cat.products.find((p) => p.id === id);
  if (!raw) throw new Error('We don\u2019t have a programme by that name.');
  const box = h('div');
  const draw = () => box.replaceChildren(page());
  function page() {
    const p = withSettings(raw);
    const want = store.get().wants[id];
    const open = (p.cohorts || []).filter((c) => c.starts >= new Date().toISOString().slice(0, 10)).sort((a, b) => a.starts.localeCompare(b.starts));
    const pick = h('select', { class: 'input', id: 'en-cohort' }, open.map((c) => h('option', { value: c.id }, `${day(`${c.starts}T12:00:00`)}${c.host ? `, with ${c.host}` : ''}`)), h('option', { value: '' }, open.length ? 'None of these. Tell me about the next one' : 'Tell me when dates are set'));
    const agree = h('input', { type: 'checkbox', id: 'en-ok' });
    const signIn = host.kind === 'server' && !host.me;
    const owned = host.kind === 'server' && host.me?.owns?.includes(id);
    const paid = Boolean(p.payUrl) || host.kind === 'server';
    const go = btn(p.type === 'bootcamp' && !open.length ? 'Join the waiting list' : paid ? `Go to payment, ${priceOf(p)}` : 'Ask for a place', async () => {
      if (!agree.checked) { toast('Tick the box about refunds first.'); return; }
      go.disabled = true;
      const cohort = p.type === 'bootcamp' ? pick.value : null;
      try {
        if (host.kind === 'server') {
          const res = await api('enrol', { method: 'POST', body: { product: id, cohort } });
          store.change((st) => { st.wants[id] = { ...(st.wants[id] || {}), at: Date.now(), cohort, state: res.state }; });
          if (res.url) { location.href = res.url; return; }
        } else {
          if (host.kind === 'artifact' && host.me) {
            const wants = Object.fromEntries(Object.entries({ ...store.get().wants, [id]: { at: Date.now(), cohort } }).map(([k, v]) => [k, { at: v.at || 0, cohort: v.cohort || null }]));
            await shared.put('enrollments', host.me.id, { name: host.me.name || '', products: wants, at: Date.now() }).catch(() => {});
          }
          store.change((st) => { st.wants[id] = { ...(st.wants[id] || {}), at: Date.now(), cohort, state: 'asked' }; });
        }
        draw();
      } catch (e) { toast(e.message || 'That didn\u2019t go through. Try again.'); }
      go.disabled = false;
    }, { kind: 'main big', end: 'arrow' });

    const summary = h('dl', { class: 'facts ruled' }, h('div', { class: 'facts-in' }, [['Price', priceOf(p)], ['Length', p.length || ''], p.type === 'bootcamp' && ['Next start', nextCohort(p)?.name || 'Not set yet'], ['Refunds', '14 days']].filter((x) => x && x[1]).map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))));
    let main;
    if (owned) main = [h('h1', null, 'You\u2019re in'), h('p', { class: 'lede' }, 'This programme is on your account.'), h('div', { class: 'row' }, link('Open your logbook', '#logbook', { kind: 'main big' }))];
    else if (signIn) main = [h('h1', null, p.name), h('p', { class: 'lede' }, 'Sign in or make an account first, so what you buy stays yours.'), h('div', { class: 'row' }, link('Sign in or join', `#account-${id}`, { kind: 'main big', end: 'arrow' }))];
    else if (want?.state) main = [h('h1', null, p.type === 'bootcamp' && !want.cohort ? 'You\u2019re on the list' : 'We\u2019ve got your request'),
      h('p', { class: 'lede' }, p.payUrl && want.cohort !== '' ? 'One step left. Payment opens on the provider\u2019s own page.' : host.kind === 'server' ? 'The owner will confirm your place and be in touch.' : 'This is a preview, so nothing has been charged and nobody has been booked. Everything in the programme is open to you now.'),
      h('div', { class: 'row' }, p.payUrl && want.cohort !== '' ? h('a', { class: 'btn main big', href: p.payUrl, target: '_blank', rel: 'noopener' }, h('span', null, `Pay ${priceOf(p)}`), icon('arrow')) : null, link('See what\u2019s in it', `#programme-${id}`, { kind: p.payUrl ? 'big' : 'main big' }), btn('Cancel this request', () => { store.change((st) => { delete st.wants[id]; }); draw(); }, { kind: 'text' }))];
    else main = [h('h1', null, p.name), h('p', { class: 'lede' }, p.promise),
      p.type === 'bootcamp' ? h('div', { class: 'field' }, h('label', { for: 'en-cohort' }, 'Which start?'), pick) : null,
      h('label', { class: 'tick', for: 'en-ok' }, agree, h('span', null, cat.terms.refund)),
      h('div', { class: 'row' }, go),
      h('p', { class: 'small soft' }, paid ? 'Payment happens on the payment provider\u2019s own page. We never see your card.' : 'Payment isn\u2019t connected in this copy. Asking for a place costs nothing and books nothing.')];
    return h('div', { class: 'wrap page' }, h('a', { class: 'crumb', href: `#programme-${id}` }, icon('back'), 'Back to the programme'), h('div', { class: 'prog' }, h('div', { class: 'stack', style: { '--gap': '20px' } }, main), summary));
  }
  draw();
  const off = host.on(draw);
  return { title: raw.name, el: box, leave: off };
}
