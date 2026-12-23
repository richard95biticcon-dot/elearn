// Accounts exist only on the self-hosted server.
import { h, btn, link, toast } from '../dom.js';
import { host, api } from '../host.js';
import { store } from '../store.js';

export async function accountView(back) {
  await Promise.race([host.ready, new Promise((r) => setTimeout(r, 2500))]);
  const box = h('div', { class: 'wrap page narrow' });
  const draw = () => {
    if (host.kind !== 'server') { box.replaceChildren(h('div', { class: 'stack' }, h('h1', null, 'Accounts'), h('p', { class: 'lede' }, host.kind === 'artifact' ? 'You\u2019re signed in with Claude, so there\u2019s nothing to do here.' : 'This copy has no accounts. Your logbook is kept in this browser.'), h('div', { class: 'row' }, link('Open your logbook', '#logbook', { kind: 'main' })))); return; }
    if (host.me) {
      box.replaceChildren(h('div', { class: 'stack' }, h('h1', null, host.me.name || 'Your account'), h('p', { class: 'soft' }, host.me.email),
        host.me.owns?.length ? h('p', null, `On your account: ${host.me.owns.join(', ')}.`) : h('p', null, 'Nothing bought yet. First shift is free.'),
        h('div', { class: 'row' }, link('Logbook', '#logbook', { kind: 'main' }), host.me.owner && link('Owner console', '#console'), btn('Sign out', async () => { await api('logout', { method: 'POST' }); location.reload(); }))));
      return;
    }
    let joining = true;
    const form = h('form', { class: 'stack', style: { '--gap': '18px' } });
    const fill = () => {
      const f = (id, label, type, auto) => h('div', { class: 'field' }, h('label', { for: `ac-${id}` }, label), h('input', { class: 'input', id: `ac-${id}`, name: id, type, autocomplete: auto, required: true, minlength: id === 'password' && joining ? 10 : undefined }), id === 'password' && joining ? h('span', { class: 'hint' }, 'At least ten characters. A few words are easier to remember than symbols.') : null);
      form.replaceChildren(h('h1', null, joining ? 'Make an account' : 'Sign in'), joining ? f('name', 'Your name, as it should appear on a certificate', 'text', 'name') : '', f('email', 'Email', 'email', 'email'), f('password', 'Password', 'password', joining ? 'new-password' : 'current-password'),
        h('div', { class: 'row' }, h('button', { class: 'btn main big', type: 'submit' }, joining ? 'Make my account' : 'Sign in'), btn(joining ? 'I already have one' : 'Make an account instead', () => { joining = !joining; fill(); }, { kind: 'text' })));
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const body = Object.fromEntries(new FormData(form));
      try {
        const { user } = await api(joining ? 'join' : 'login', { method: 'POST', body });
        host.me = user;
        await api('progress', { method: 'PUT', body: { data: store.get() } }).catch(() => {});
        location.hash = back ? `enrol-${back}` : 'logbook';
        location.reload();
      } catch (err) { toast(err.message); }
    });
    fill();
    box.replaceChildren(form);
  };
  draw();
  return { title: 'Account', el: box };
}
