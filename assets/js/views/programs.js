// Trainings, bootcamps and certifications. They are three different things, so
// they look like three different things.

import { h, icon, link, money, plural, btn } from '../dom.js';
import { index, catalog } from '../content.js';
import { host } from '../host.js';
import { store } from '../store.js';
import { routeChart, missionsOf, hoursOf, statusOf } from '../ui/chart.js';
import { canOpen } from '../engine/access.js';
import { GROUPS } from '../engine/sim.js';

// The owner can change prices, dates and payment links without touching a file.
export function withSettings(p) {
  const own = host.site?.products?.[p.id] || {};
  return { ...p, ...own, cohorts: (host.site?.cohorts || []).filter((c) => c.product === p.id) };
}
export const priceOf = (p) => (p.free ? 'Free' : p.price === null || p.price === undefined || p.price === '' ? 'Priced per team' : money(p.price));
const names = { training: 'Training', bootcamp: 'Bootcamp', certification: 'Certification' };

export function trainingRows(list, ix, light = () => {}) {
  return h('ul', { class: 'rows' }, list.map(withSettings).map((p) => {
    const st = statusOf(p, ix);
    return h('li', { onmouseenter: () => light(p), onmouseleave: () => light(null), onfocusin: () => light(p), onfocusout: () => light(null) },
      h('a', { href: `#programme-${p.id}` }, h('span', { class: 'rows-name' }, p.name),
        h('span', { class: 'rows-meta' }, `${plural(st.total, 'mission')}, about ${hoursOf(p, ix)} hours`),
        h('span', { class: 'rows-price' }, st.done ? `${st.done} of ${st.total} proved` : priceOf(p)), icon('arrow')));
  }));
}

export function bootcampTracks(list, ix, light = () => {}) {
  return h('div', { class: 'tracks' }, list.map(withSettings).map((p) => {
    const next = nextCohort(p);
    return h('article', { class: 'track', onmouseenter: () => light(p), onmouseleave: () => light(null) },
      h('div', { class: 'track-head' }, h('h3', null, h('a', { href: `#programme-${p.id}` }, p.name)), h('span', { class: 'track-price' }, priceOf(p))),
      h('ol', { class: 'track-line', style: { '--weeks': p.weeksCount } }, p.weeks.map((w) => h('li', null, h('span', null, w.name)))),
      h('p', { class: 'soft' }, p.promise),
      h('p', { class: 'small' }, `${plural(p.weeksCount, 'week')}. ${p.hours}. ${p.group}. ${next ? `Next start: ${next.name}.` : 'No date set yet. Ask to be told.'}`));
  }));
}

export function certPapers(list) {
  return h('div', { class: 'cert-list' }, list.map(withSettings).map((p) => h('article', { class: 'cert-item' },
    h('span', { class: 'cert-level', 'aria-label': `Level ${p.level} of 3` }, [1, 2, 3].map((i) => h('i', { class: i <= p.level ? 'on' : '' }))),
    h('div', null, h('h3', null, h('a', { href: `#programme-${p.id}` }, p.name)), h('p', { class: 'soft' }, p.promise)),
    h('p', { class: 'cert-price' }, h('b', null, priceOf(p)), h('span', { class: 'small soft' }, `${p.minutes} minutes`)))));
}

export function nextCohort(p) {
  const today = new Date().toISOString().slice(0, 10);
  const c = (p.cohorts || []).filter((x) => x.starts >= today).sort((a, b) => a.starts.localeCompare(b.starts))[0];
  return c ? { ...c, name: new Date(`${c.starts}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) } : null;
}

const page = (title, text, ...kids) => h('div', { class: 'wrap page stack', style: { '--gap': '40px' } }, h('div', { class: 'section-head' }, h('h1', null, title), text && h('p', { class: 'lede' }, text)), kids);
const again = (build) => { const box = h('div'); const draw = () => box.replaceChildren(build()); draw(); const off = host.on(() => (box.isConnected ? draw() : off())); return box; };

export async function trainingsView() {
  const [ix, cat] = await Promise.all([index(), catalog()]);
  const chart = routeChart(ix);
  const light = (p) => chart.show(p ? missionsOf(p, ix) : null);
  const by = (f) => cat.products.filter(f);
  return { title: 'Trainings', el: again(() => page('Trainings', 'Each one is a handful of desks to take over, in your own time. Pick a skill and learn it in every department, or pick a department and learn it end to end.',
    freeShift(cat, ix),
    h('div', { class: 'cat' }, h('div', { class: 'cat-chart' }, chart.el), h('div', { class: 'cat-list' }, h('h2', { class: 'h3' }, 'By skill'), trainingRows(by((p) => p.kind === 'skill'), ix, light), h('h2', { class: 'h3' }, 'By department'), trainingRows(by((p) => p.kind === 'desk'), ix, light))))) };
}
function freeShift(cat, ix) {
  const p = cat.products.find((x) => x.id === 'first-shift');
  return h('div', { class: 'free' }, h('div', null, h('h2', { class: 'h3' }, `${p.name}, free`), h('p', null, p.promise)), h('ol', { class: 'free-list' }, p.missions.map((id) => ix.missions[id]).filter(Boolean).map((m) => h('li', null, h('a', { href: `#mission-${m.id}` }, m.title), h('span', { class: 'small' }, ix.desks[m.desk].company)))));
}

export async function bootcampsView() {
  const [ix, cat] = await Promise.all([index(), catalog()]);
  return { title: 'Bootcamps', el: again(() => page('Bootcamps', 'The same desks, with a start date and other people in the room. Everyone\u2019s setup gets attacked by somebody else before it counts.', bootcampTracks(cat.products.filter((p) => p.type === 'bootcamp'), ix),
    h('div', { class: 'three' }, [['Break day', 'You get a classmate\u2019s setup and an hour to make it fail. Send the case that beat it. They send you theirs.'], ['One live session a week', 'Sixty minutes, about whatever went wrong that week. It isn\u2019t a lecture. Nothing in it is needed to pass, and it\u2019s recorded.'], ['Something of your own', 'Every week ends with a piece of your own work done: a source map, a limits sheet, a test set. By the end it\u2019s a rollout plan.']].map(([t, x]) => h('div', null, h('h3', null, t), h('p', { class: 'soft' }, x)))))) };
}

export async function certificationsView() {
  const cat = await catalog();
  const { sampleCertificate } = await import('./certificate.js');
  return { title: 'Certifications', el: again(() => page('Certifications', 'You sit in the seat, the clock runs, and an examiner asks why. There\u2019s no multiple choice. You don\u2019t need to have taken a course with us.',
    h('div', { class: 'cert-row' }, sampleCertificate(), certPapers(cat.products.filter((p) => p.type === 'certification'))),
    h('div', { class: 'three' }, [['Unfamiliar desk', 'You\u2019ll never have seen the company, the cases or the controls before. Knowing our missions by heart won\u2019t help.'], ['Sealed cases, once', 'You get a few practice runs, then you commit. Five days run on cases nobody has shown you. That result stands.'], ['Out loud', 'The examiner asks about the choices you made. If an answer is thin, the next question is about the thin part.']].map(([t, x]) => h('div', null, h('h3', null, t), h('p', { class: 'soft' }, x)))),
    h('p', { class: 'note' }, `These are practical certificates issued by us. They aren\u2019t degrees and they aren\u2019t accredited by a government body. They stay current for ${cat.terms.valid} months, and `, h('a', { href: '#verify' }, 'anyone can check one'), '.'))) };
}

export async function programmeView(id) {
  const [ix, cat] = await Promise.all([index(), catalog()]);
  const raw = cat.products.find((x) => x.id === id);
  if (!raw) throw new Error('We don\u2019t have a programme by that name.');
  return { title: raw.name, el: again(() => programmePage(withSettings(raw), ix, cat)) };
}

function programmePage(p, ix, cat) {
  const ids = missionsOf(p, ix);
  const st = statusOf(p, ix);
  const first = ids.find((id) => ix.missions[id] && !store.mission(id).proved) || ids[0];
  const want = host.kind === 'server' ? host.me?.places?.find((x) => x.product === p.id && x.state !== 'refunded') : store.get().wants[p.id]?.state;
  const mine = p.free || (host.kind === 'server' && (host.me?.owner || host.me?.owns?.includes(p.id)));
  const needsAttempt = host.kind === 'server' && !host.me?.owner && !host.me?.attempts?.[p.id];
  const peek = first && (host.kind !== 'server' || host.me?.owner || canOpen(first, host.me?.owns || [], cat, ix));
  const buy = p.team ? link('Talk about your team', '#teams', { kind: 'main big', end: 'arrow' })
    : p.type === 'certification' ? (needsAttempt ? link('Buy an attempt', `#enrol-${p.id}`, { kind: 'main big', end: 'arrow' }) : link('Go to the checkride', `#checkride-${p.id}`, { kind: 'main big', end: 'arrow' }))
      : mine ? link(st.done ? 'Carry on' : 'Start now', p.type === 'bootcamp' ? `#cohort-${p.id}` : `#mission-${first}`, { kind: 'main big', end: 'arrow' })
        : link(want ? 'See your place' : p.type === 'bootcamp' ? 'Ask for a place' : 'Buy this training', `#enrol-${p.id}`, { kind: 'main big', end: 'arrow' });
  const cert = p.cert && cat.products.find((x) => x.id === p.cert);
  const parent = { training: ['trainings', 'All trainings'], bootcamp: ['bootcamps', 'All bootcamps'], certification: ['certifications', 'All certifications'] }[p.type];
  const facts = [
    ['Price', priceOf(p)],
    p.type === 'training' && ['Size', `${plural(st.total, 'mission')}, about ${hoursOf(p, ix)} hours, whenever you like`],
    p.type === 'bootcamp' && ['Length', `${plural(p.weeksCount, 'week')}, ${p.hours.toLowerCase()}`],
    p.type === 'bootcamp' && ['Group', p.group],
    p.type === 'bootcamp' && ['Starts', nextCohort(p)?.name || 'No date set yet'],
    p.type === 'certification' && ['Time', `${p.minutes} minutes, ${p.practice} practice runs`],
    p.type === 'certification' && ['Stays current', `${cat.terms.valid} months`],
    p.type === 'certification' && ['Attempts', 'One sealed attempt for each fee'],
    cert && ['Ends with', `The ${cert.name} checkride, included`],
  ].filter(Boolean);
  const chart = ids.length && p.type !== 'certification' ? routeChart(ix) : null;
  chart?.show(ids);
  return h('div', { class: 'wrap page' },
    h('a', { class: 'crumb', href: `#${parent[0]}` }, icon('back'), parent[1]),
    h('div', { class: 'prog' },
      h('div', { class: 'stack', style: { '--gap': '18px' } }, h('h1', null, p.name), h('p', { class: 'lede' }, p.promise), h('p', { class: 'soft' }, h('b', null, `${names[p.type]} for `), lower(p.for)), h('div', { class: 'row' }, buy, !mine && p.type === 'training' && peek ? link('Look at the first mission', `#mission-${first}`, { kind: 'big' }) : null, p.type === 'bootcamp' && !p.team ? link('See the weekly plan', `#cohort-${p.id}`, { kind: 'big' }) : null)),
      h('dl', { class: 'facts ruled' }, h('div', { class: 'facts-in' }, facts.map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, v)))))),
    h('div', { class: 'prog-body' },
      h('section', { class: 'stack' }, h('h2', null, p.type === 'certification' ? 'What happens' : 'What you leave with'), h('ul', { class: 'keep big' }, (p.leave || p.format).map((x) => h('li', null, x))), p.pass && h('p', { class: 'note' }, h('b', null, 'To pass: '), lower(p.pass))),
      p.weeks ? h('section', { class: 'stack' }, h('h2', null, 'Week by week'), h('ol', { class: 'weeks' }, p.weeks.map((w, i) => h('li', null, h('div', { class: 'week-n' }, `Week ${i + 1}`), h('div', { class: 'stack', style: { '--gap': '8px' } }, h('h3', null, w.name), w.missions.length ? h('p', null, w.missions.map((id, k) => [k ? ', ' : '', h('a', { href: `#mission-${id}` }, ix.missions[id]?.title || id)])) : null, h('p', { class: 'soft' }, h('b', null, 'Live: '), w.live), h('p', { class: 'soft' }, h('b', null, 'You make: '), w.make)))))) : null,
      chart ? h('section', { class: 'stack' }, h('h2', null, p.type === 'bootcamp' ? 'The route' : 'The missions'), chart.el,
        p.type === 'training' ? h('ol', { class: 'mlist' }, ids.map((id) => ix.missions[id]).filter(Boolean).map((m) => h('li', null, h('a', { href: `#mission-${m.id}` }, h('b', null, m.title), h('span', { class: 'small soft' }, `${ix.desks[m.desk].company}. ${GROUPS[m.control].name}.`)), h('p', { class: 'soft' }, m.line)))) : null) : null,
      p.type !== 'certification' ? h('p', { class: 'small soft' }, cat.terms.refund) : null));
}
const lower = (x) => (/^(AI|I)\b/.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1));
export { btn };
