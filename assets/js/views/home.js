// The storefront. The first thing on it is a working desk.

import { h, icon, btn, link, money, pct, mins, calm, wait, toast } from '../dom.js';
import { runShift, startConfig, meets, targetsFor, OUTCOMES } from '../engine/sim.js';
import { controlsPanel } from '../ui/controls.js';
import { stripBoard, isRight } from '../ui/board.js';
import { leadCards, rateControl, clipButton } from '../ui/voices.js';
import { routeChart, missionsOf } from '../ui/chart.js';
import { trainingRows, bootcampTracks, certPapers } from './programs.js';
import { load, index, catalog } from '../content.js';
import { voice } from '../voice.js';
import { store } from '../store.js';
import { sampleCertificate } from './certificate.js';
import { gatesFor } from '../engine/gates.js';

export async function homeView() {
  const [hero, ix, cat, first, desk] = await Promise.all([load('content/hero.json'), index(), catalog(), load('content/missions/support-reach.json'), load('content/desks/support.json')]);
  const resume = Object.entries(store.get().missions).filter(([id, m]) => !m.proved && m.seen && ix.missions[id]).sort((a, b) => b[1].at - a[1].at)[0];
  const el = h('div', { class: 'home' },
    h('section', { class: 'hero' }, h('div', { class: 'wrap' },
      h('div', { class: 'hero-top' },
        h('h1', null, 'Learn to run AI agents by running them'),
        h('div', { class: 'stack', style: { '--gap': '20px' } },
          h('p', { class: 'lede' }, 'Take over a desk where somebody set the agent up in a hurry. Watch it go wrong, change what it knows, what it can touch and when it stops, and prove your version holds on cases you haven\u2019t seen. Then do it at your own job.'),
          h('div', { class: 'row' }, resume ? link(`Carry on with ${ix.missions[resume[0]].title}`, `#mission-${resume[0]}`, { kind: 'main big', end: 'arrow' }) : link('Take your first shift', '#mission-support-reach', { kind: 'main big', end: 'arrow' }), link('See the programmes', '#home-programmes', { kind: 'big' })))),
      liveDesk(hero))),
    loop(first, desk),
    programmes(ix, cat),
    voicesSection(),
    ownJob(),
    certificates(cat),
    teams(),
    questions(cat));
  return { el, title: '', shown: () => el.querySelector('.live-desk')?.dispatchEvent(new Event('go')) };
}

// ---- the desk in the hero ------------------------------------------------
function liveDesk(m) {
  let config = startConfig(m);
  const target = targetsFor(m);
  const cases = m.cases;
  const board = stripBoard(cases, { unit: 'ticket' });
  const big = { right: h('dd'), harm: h('dd'), minutes: h('dd') };
  const box = {};
  const fig = (k, label) => (box[k] = h('div', { class: 'big-fig' }, h('dt', null, label), big[k]));
  const verdict = h('p', { class: 'verdict', 'aria-live': 'polite' });
  let run = 0;
  const go = async () => {
    const mine = ++run;
    const shift = runShift(m, config, { cases });
    const show = (rs) => {
      const right = rs.filter(isRight).length;
      big.right.textContent = `${right} of ${cases.length}`;
      big.harm.textContent = money(rs.reduce((n, r) => n + r.harm, 0));
      big.minutes.textContent = mins(rs.reduce((n, r) => n + r.minutes, 0));
    };
    verdict.textContent = 'Working through the day\u2019s tickets.';
    show([]);
    const finished = await board.show(shift.results, { onstep: (rs) => { if (mine === run) show(rs); } });
    if (!finished || mine !== run) return;
    show(shift.results);
    const { ok, checks } = meets(shift, target);
    Object.entries(box).forEach(([k, el]) => { el.classList.toggle('miss', !checks[k]); });
    const bad = shift.results.filter((r) => !isRight(r));
    verdict.replaceChildren(...(ok
      ? [h('b', null, 'That one holds.'), ' Now try a desk with eight controls and cases you don\u2019t get to see. ', h('a', { href: '#mission-support-reach' }, 'Take the shift')]
      : bad.length ? [h('b', null, `${bad.length} went badly.`), ' Flip a switch and it runs again. Open any strip to see why.'] : [h('b', null, 'Nothing went wrong, and nobody was saved any work.'), ` People spent ${mins(shift.minutes)} on tickets a machine could do.`]));
  };
  const panel = controlsPanel(m, config, { onchange: (next) => { config = next; go(); } });
  const flat = h('div', { class: 'switches' }, [...panel.el.querySelectorAll('.ctl')]);
  const el = h('div', { class: 'live-desk ruled' },
    h('div', { class: 'live-head' }, h('div', null, h('h2', null, 'The support desk at Larkspur Outfitters'), h('p', { class: 'soft' }, 'One Tuesday, ten tickets, one agent. The switches work.')),
      h('dl', { class: 'big-figs' }, fig('right', 'Handled right'), fig('harm', 'Harm done'), fig('minutes', 'People\u2019s time'))),
    h('div', { class: 'live-body' }, h('div', { class: 'live-side' }, flat, verdict), board.el));
  el.addEventListener('go', go, { once: true });
  return el;
}

// ---- what a mission is made of -------------------------------------------
function loop(m, desk) {
  const shift = runShift(m, startConfig(m), { seed: 1 });
  const bad = shift.results.filter((r) => !isRight(r)).sort((a, b) => b.harm - a.harm)[0];
  const turn = m.debrief.slice(0, 3);
  const cap = m.controls.find((c) => c.id === 'cap');
  const gates = gatesFor(m, desk);
  const step = (name, text, demo) => h('li', { class: 'step' }, h('div', { class: 'step-text' }, h('h3', null, name), h('p', null, text)), h('div', { class: 'step-demo', 'aria-hidden': 'true' }, demo));
  return h('section', { class: 'band' }, h('div', { class: 'wrap' },
    h('div', { class: 'section-head' }, h('h2', null, 'What happens in a mission'), h('p', { class: 'lede' }, 'About half an hour. No slides, no quiz, no list of magic words to copy.')),
    h('ol', { class: 'steps' },
      step('Break it', 'You get the desk as it was left. Press run, watch a day\u2019s work go through it, and say what you\u2019d blame.',
        h('div', { class: 'strip', 'data-state': 'wrong' }, h('div', { class: 'strip-face' }, h('span', { class: 'tag' }, '03'), h('span', { class: 'who' }, h('b', null, bad.case.title), h('small', null, bad.case.from)), h('span', { class: 'end' }, icon('cross'), h('span', null, h('b', null, OUTCOMES[bad.do]), h('br'), money(bad.harm)))))),
      step('Learn why', 'Your instructor, a sceptic and the agent itself talk it through. The agent says what it saw. Put your hand up whenever you like.',
        h('div', { class: 'mini-talk' }, turn.slice(0, 2).map((t) => h('p', { class: t.who }, h('b', null, t.who === 'echo' ? 'Echo, the agent' : 'Your instructor'), t.say)))),
      step('Rebuild', 'Change the controls and run the same day again, as often as it takes, until it\u2019s right, safe and quick enough to be worth having.',
        h('div', { class: 'mini-ctl' }, h('b', null, cap.label), h('div', { class: 'seg' }, cap.options.map((o) => h('button', { type: 'button', tabindex: '-1', 'aria-checked': o === 150 ? 'true' : 'false' }, `$${o}`))))),
      step('Prove it', 'Cases you\u2019ve never seen, five days in a row, hands off. One bad day sends you back to the controls.',
        h('div', { class: 'mini-days' }, [1, 2, 3, 4, 5].map((d) => h('div', null, h('span', null, `Day ${d}`), h('div', { class: 'pips' }, Array.from({ length: 14 }, (_, i) => h('i', { class: `pip ${d === 4 && i === 9 ? 'wrong' : ''}` }))))))),
      step('Ship it', 'Apply it to a job you do. Leave with limits, a named person, an operating sheet and starter code that enforces the lot.',
        h('div', { class: 'mini-gates' }, gates.map((g, i) => h('span', { class: i < 2 ? 'past' : '' }, g.name)))))));
}

// ---- the catalogue -------------------------------------------------------
function programmes(ix, cat) {
  const chart = routeChart(ix);
  const note = h('p', { class: 'soft', 'aria-live': 'polite' }, 'Thirty missions. A column is one skill in every department. A row is one department, end to end.');
  const light = (p) => { if (!p) { chart.show(null); return; } chart.show(missionsOf(p, ix)); };
  const by = (f) => cat.products.filter(f);
  return h('section', { class: 'band tint', id: 'home-programmes' }, h('div', { class: 'wrap' },
    h('div', { class: 'section-head' }, h('h2', null, 'Trainings: take one skill, or one department'), note),
    h('div', { class: 'cat' }, h('div', { class: 'cat-chart' }, chart.el),
      h('div', { class: 'cat-list' }, h('h3', null, 'By skill'), trainingRows(by((p) => p.kind === 'skill'), ix, light), h('h3', null, 'By department'), trainingRows(by((p) => p.kind === 'desk'), ix, light))),
    h('div', { class: 'section-head later' }, h('h2', null, 'Bootcamps: a route through the lot, with other people'), h('p', { class: 'lede' }, 'A start date, a group, one live session a week, and classmates whose job is to break your setup.')),
    bootcampTracks(by((p) => p.type === 'bootcamp'), ix, light)));
}

function voicesSection() {
  return h('section', { class: 'band' }, h('div', { class: 'wrap' },
    h('div', { class: 'section-head' }, h('h2', null, 'Pick who teaches you'), h('p', { class: 'lede' }, 'Every mission is a conversation, recorded with four different instructors. Have a listen. You can switch in the middle of a sentence.')),
    leadCards({ onpick: (l) => toast(`${l.name} it is`) }),
    h('div', { class: 'row', style: { 'margin-top': '22px' } }, h('span', { class: 'soft' }, 'Pace'), rateControl(), h('span', { class: 'row', style: { '--gap': '8px', 'margin-left': 'auto' } }, clipButton(voice.sample('echo'), 'Echo, the agent'), h('span', { class: 'soft' }, 'Meet Echo, the agent who got it wrong')))));
}

function ownJob() {
  const input = h('textarea', { class: 'input', rows: 3, id: 'home-job', placeholder: 'For example: it reads tenants\u2019 repair requests, decides how urgent each one is and books a contractor' });
  const go = () => { try { sessionStorage.setItem('own-job', input.value.trim()); } catch { /* fine */ } location.hash = 'your-job'; };
  return h('section', { class: 'band tint' }, h('div', { class: 'wrap split' },
    h('div', { class: 'stack' }, h('h2', null, 'Then run a simulation of your own job'), h('p', { class: 'lede' }, 'Describe something you\u2019d like an agent to take off your hands. Claude builds a desk for it: your kind of messages, your kind of mistakes, controls to set and sealed cases to pass. You find out what goes wrong before your customers do.')),
    h('div', { class: 'stack ownbox' }, h('label', { for: 'home-job' }, h('b', null, 'What would the agent do?')), input, h('div', { class: 'row' }, btn('Build my simulator', go, { kind: 'main big', end: 'arrow' })))));
}

function certificates(cat) {
  const certs = cat.products.filter((p) => p.type === 'certification');
  return h('section', { class: 'band' }, h('div', { class: 'wrap' },
    h('div', { class: 'section-head' }, h('h2', null, 'A certificate anyone can run again'), h('p', { class: 'lede' }, 'Most certificates say you sat through something. This one carries the setup you built. An employer opens it and it works through five days of cases in front of them. You don\u2019t have to take a course first. If you can already do it, come and show us.')),
    h('div', { class: 'cert-row' }, sampleCertificate(), certPapers(certs))));
}

function teams() {
  return h('section', { class: 'band tint' }, h('div', { class: 'wrap split' },
    h('div', { class: 'stack' }, h('h2', null, 'Training a team? Use your own process'), h('p', { class: 'lede' }, 'Two weeks, 4 to 12 people. We build a simulator of the process you want to hand over, your team runs it until it holds, and you finish with a go or no-go decision and the evidence behind it.'), h('div', { class: 'row' }, link('How the sprint works', '#teams', { kind: 'main big', end: 'arrow' }))),
    h('ul', { class: 'keep big' }, ['Everyone practises on the same desk, so arguments are about evidence.', 'Managers see who has proved which control, on what, and when.', 'You keep the simulator. New starters run it in their first week.'].map((t) => h('li', null, t)))));
}

function questions(cat) {
  const qa = [
    ['What happened to prompts?', 'How you word a request still matters a little. What decides whether you can leave an agent alone is its job, its sources, its limits, its checks and who steps in. Those are the five things we teach, and none of them is a phrase you can copy.'],
    ['Is the agent real?', 'In missions and exams it\u2019s a simulation: a rule-based stand-in that fails in the ways real agents are known to fail. That makes it fair, free to run and the same for everyone. It doesn\u2019t prove how any particular model will behave. In the sandbox you can put a real Claude model on the same desk and see for yourself.'],
    ['Do I need to code?', 'No. The engineering desk helps if you\u2019ve worked with developers. Everything else is plain English and judgment. If you do build things, each mission exports starter code.'],
    ['Is the certification accredited?', 'No. It isn\u2019t a degree or a government-recognised qualification, and nobody should tell you it is. It\u2019s evidence that can be checked: the setup that passed is inside the certificate, and it runs.'],
    ['Are the instructors real people?', 'No. They\u2019re characters with synthetic voices. The scripts are written for each mission, and answers to your own questions come from Claude.'],
    ['What if AI has changed by next year?', `It will have. Certificates stay current for ${cat.terms.valid} months. A short re-run on new cases renews them.`],
    ['Can I get my money back?', cat.terms.refund],
  ];
  return h('section', { class: 'band', id: 'home-questions' }, h('div', { class: 'wrap split lead' }, h('h2', null, 'Straight answers'),
    h('div', { class: 'faq' }, qa.map(([q, a]) => h('details', null, h('summary', null, q), h('p', null, a))))));
}
export { calm, wait, pct };
