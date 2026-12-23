// Accounts exist only on the self-hosted server.

import { h, icon, btn, link, toast, plural, dialog } from '../dom.js';
import { catalog } from '../content.js';
import { host, api } from '../host.js';
import { store } from '../store.js';

export async function accountView(rest) {
  await Promise.race([host.ready, new Promise((r) => setTimeout(r, 2500))]);
  const cat = await catalog();
  const box = h('div', { class: 'wrap page narrow' });
  const token = rest.startsWith('reset-') ? rest.slice(6) : null;
  const back = token ? '' : rest;
  const put = (...kids) => box.replaceChildren(h('div', { class: 'stack' }, kids));
  const entered = async (user) => {
    host.me = user;
    await api('progress').then(({ data }) => (data ? null : api('progress', { method: 'PUT', body: { data: store.get() } }))).catch(() => {});
    location.hash = back ? `enrol-${back}` : 'logbook';
    location.reload();
  };
  const field = (id, label, type, auto, hint, extra = {}) => h('div', { class: 'field' }, h('label', { for: `ac-${id}` }, label), h('input', { class: 'input', id: `ac-${id}`, name: id, type, autocomplete: auto, required: true, ...extra }), hint && h('span', { class: 'hint' }, hint));
  const form = (title, fields, label, send, ...more) => {
    const go = h('button', { class: 'btn main big', type: 'submit' }, label);
    const el = h('form', { class: 'stack', style: { '--gap': '18px' }, onsubmit: async (e) => {
      e.preventDefault(); go.disabled = true;
      try { await send(Object.fromEntries(new FormData(el))); } catch (err) { toast(err.message); }
      go.disabled = false;
    } }, h('h1', null, title), fields, h('div', { class: 'row' }, go, more));
    box.replaceChildren(el);
  };
  const strong = ['At least ten characters. A few words are easier to remember than symbols.', { minlength: 10 }];

  const join = () => form('Make an account', [field('name', 'Your name, as it should appear on a certificate', 'text', 'name'), field('email', 'Email', 'email', 'email'), field('password', 'Password', 'password', 'new-password', ...strong)], 'Make my account', async (b) => entered((await api('join', { method: 'POST', body: b })).user), btn('I already have one', signIn, { kind: 'text' }));
  const signIn = () => form('Sign in', [field('email', 'Email', 'email', 'email'), field('password', 'Password', 'password', 'current-password')], 'Sign in', async (b) => entered((await api('login', { method: 'POST', body: b })).user), btn('Make an account instead', join, { kind: 'text' }), btn('Forgotten your password?', forgot, { kind: 'text' }));
  const forgot = () => form('Get back in', [field('email', 'The email on your account', 'email', 'email')], 'Send me a link', async (b) => {
    const { byHand } = await api('forgot', { method: 'POST', body: b });
    put(h('h1', null, byHand ? 'Ask the owner for a link' : 'Check your email'), h('p', { class: 'lede' }, byHand ? 'This site doesn\u2019t send email yet. Whoever runs it can make you a link to choose a new password.' : 'If there\u2019s an account with that address, a link is on its way. It works for a day.'), h('div', { class: 'row' }, btn('Back to signing in', signIn)));
  }, btn('Back', signIn, { kind: 'text' }));
  const reset = () => form('Choose a new password', [field('password', 'New password', 'password', 'new-password', ...strong)], 'Save it and sign me in', async (b) => entered((await api('reset', { method: 'POST', body: { ...b, token } })).user));

  function mine() {
    const { me } = host;
    const rows = (me.places || []).map((x) => ({ ...x, p: cat.products.find((p) => p.id === x.product) })).filter((x) => x.p);
    const leave = () => dialog('Delete your account?', (close) => {
      const pw = h('input', { class: 'input', type: 'password', autocomplete: 'current-password', id: 'ac-gone' });
      return h('div', { class: 'stack' }, h('p', null, 'Your logbook, your programmes and your attempts go for good. Certificates you\u2019ve earned stay checkable by their number.'), h('div', { class: 'field' }, h('label', { for: 'ac-gone' }, 'Your password'), pw), h('div', { class: 'row' }, btn('Delete it', async () => { try { await api('me', { method: 'DELETE', body: { password: pw.value } }); location.hash = 'home'; location.reload(); } catch (e) { toast(e.message); } }, { kind: 'main' }), btn('Keep it', close)));
    });
    put(h('h1', null, me.name), h('p', { class: 'soft' }, me.email),
      rows.length ? h('ul', { class: 'rows' }, rows.map(({ p, state }) => { const left = me.attempts?.[p.id]; return h('li', null, h('a', { href: p.type === 'certification' && state === 'in' ? `#checkride-${p.id}` : p.type === 'bootcamp' && state === 'in' ? `#cohort-${p.id}` : state === 'in' ? `#programme-${p.id}` : `#enrol-${p.id}` }, h('span', { class: 'rows-name' }, p.name), h('span', { class: 'rows-meta' }, state === 'refunded' ? 'Refunded' : state !== 'in' ? 'Waiting to be confirmed' : p.type === 'certification' ? `${plural(left || 0, 'attempt')} left` : 'Open to you'), h('span', { class: 'rows-price' }), icon('arrow'))); })) : h('p', null, 'Nothing bought yet. ', h('a', { href: '#programme-first-shift' }, 'First shift'), ' is free.'),
      h('div', { class: 'row' }, link('Logbook', '#logbook', { kind: 'main' }), me.owner && link('Owner console', '#console'), btn('Sign out', async () => { await api('logout', { method: 'POST' }); location.hash = 'home'; location.reload(); }), !me.owner && btn('Delete my account', leave, { kind: 'text' })));
  }

  if (host.kind !== 'server') put(h('h1', null, 'Accounts'), h('p', { class: 'lede' }, host.kind === 'artifact' ? 'You\u2019re signed in with Claude, so there\u2019s nothing to do here.' : 'This copy has no accounts. Your logbook is kept in this browser.'), h('div', { class: 'row' }, link('Open your logbook', '#logbook', { kind: 'main' })));
  else if (token) reset();
  else if (host.me) mine();
  else if (back) join();
  else signIn();
  return { title: 'Account', el: box };
}
