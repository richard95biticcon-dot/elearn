import { h, btn, link, toast } from '../dom.js';
import { host, copyText, api } from '../host.js';
import { store } from '../store.js';
import { sendRequests } from './enrol.js';
import { brand } from '../brand.js';
import { catalog } from '../content.js';

export async function teamsView() {
  await Promise.race([host.ready, new Promise((r) => setTimeout(r, 1500))]);
  const cat = await catalog();
  const p = cat.products.find((x) => x.id === 'team-sprint');
  const f = (id, label, hint, rows) => { const input = rows ? h('textarea', { class: 'input', id: `t-${id}`, rows }) : h('input', { class: 'input', id: `t-${id}` }); return { id, label, input, el: h('div', { class: 'field' }, h('label', { for: `t-${id}` }, label), hint && h('span', { class: 'hint' }, hint), input) }; };
  const fields = [f('process', 'Which process?', 'What goes in, what comes out, roughly how many a day.', 3), f('worry', 'What would a bad day look like?', 'The mistake you\u2019d least like an agent to make.', 2), f('people', 'Who would take part?', 'How many, and what they do.'), f('when', 'When would you like to start?', '')];
  const who = host.kind === 'server' && !host.me ? [f('name', 'Your name', ''), f('email', 'Your email', 'So somebody can reply.')] : [];
  const text = () => fields.map((x) => `${x.label}\n${x.input.value.trim() || '-'}`).join('\n\n');
  const send = btn(host.has.share && host.kind !== 'static' ? 'Send it' : 'Copy the brief', async () => {
    if (fields[0].input.value.trim().length < 10) { fields[0].input.focus(); toast('Tell us which process first.'); return; }
    send.disabled = true;
    try {
      if (host.kind === 'server') await api('team-requests', { method: 'POST', body: Object.fromEntries([...fields, ...who].map((x) => [x.id, x.input.value.trim()])) });
      else if (host.kind === 'artifact' && host.me) { store.change((st) => { st.team = { text: text(), at: Date.now() }; }); await sendRequests(); } else throw new Error('');
      toast('Sent. The owner of this site will see it in the console.');
    } catch (e) { toast(host.kind === 'server' && e.message ? e.message : await copyText(text()) ? 'Copied. Send it to whoever runs the sprint.' : 'Couldn\u2019t send or copy that here.'); }
    send.disabled = false;
  }, { kind: 'main big' });
  return { title: 'Teams', el: h('div', { class: 'wrap page stack', style: { '--gap': '64px' } },
    h('div', { class: 'section-head', style: { margin: 0 } }, h('h1', null, 'Train a team on the work it really does'), h('p', { class: 'lede' }, p.promise)),
    h('ol', { class: 'weeks' }, p.weeks.map((w, i) => h('li', null, h('div', { class: 'week-n' }, `Week ${i + 1}`), h('div', { class: 'stack', style: { '--gap': '8px' } }, h('h2', { class: 'h3' }, w.name), h('p', null, w.live), h('p', { class: 'soft' }, h('b', null, 'You finish with: '), w.make))))),
    h('div', { class: 'split lead', style: { 'grid-template-columns': 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))' } },
      h('div', { class: 'stack' }, h('h2', null, 'What the manager sees'), h('ul', { class: 'keep big' }, ['Who has proved which control, on which desk, and how many tries it took.', 'Every setup the team tried on your process, and how each one failed.', 'One page for whoever has to approve it: limits, checks, owners, and the evidence from shadow running.'].map((x) => h('li', null, x))), h('p', { class: 'soft' }, 'Prefer to start smaller? Put a few people through ', h('a', { href: '#programme-operator-bootcamp' }, 'the Operator Bootcamp'), ' or a single training, then decide.')),
      h('div', { class: 'stack', style: { '--gap': '20px' } }, h('h2', null, 'Write a short brief'), [...fields, ...who].map((x) => x.el), h('div', { class: 'row' }, send, brand.contact && link('Email instead', `mailto:${brand.contact}`)), h('p', { class: 'small soft' }, 'Leave out anything confidential. A rough answer is fine.')))) };
}
