import { h, toast } from '../dom.js';
import { leadCards, rateControl, clipButton } from '../ui/voices.js';
import { voice, castReady } from '../voice.js';
import { host } from '../host.js';

export async function voicesView() {
  const cast = await castReady;
  const others = [['echo', 'Echo', 'The agent. In every debrief it explains what it saw and why its choice made sense. It never apologises, which is oddly useful.'], [`second-${voice.lead.second}`, 'Bravo', 'The sceptic. Asks the thing a tired, clever colleague would ask. Bravo\u2019s voice changes with your instructor, so you can always tell them apart.'], ['examiner', 'The examiner', 'Asks the questions in a checkride. Never raises their voice, never lets a thin answer go.']];
  const el = h('div', { class: 'wrap page stack', style: { '--gap': '56px' } },
    h('div', { class: 'section-head', style: { margin: 0 } }, h('h1', null, 'The voices'), h('p', { class: 'lede' }, 'Every mission is written as a conversation and recorded once with each instructor. Pick the one you\u2019d like in your ear. They all know the same things.')),
    leadCards({ onpick: (l) => toast(`${l.name} it is`) }),
    h('section', { class: 'stack' }, h('h2', null, 'Pace'), h('p', { class: 'soft' }, 'Slower keeps the pitch the same. It applies everywhere.'), h('div', { class: 'row' }, rateControl())),
    h('section', { class: 'stack' }, h('h2', null, 'Who else you\u2019ll hear'), h('div', { class: 'three' }, others.map(([id, name, text]) => h('div', null, h('div', { class: 'row', style: { 'flex-wrap': 'nowrap' } }, clipButton(() => voice.sample(id), name), h('h3', null, name)), h('p', { class: 'soft' }, text))))),
    h('section', { class: 'stack', style: { 'max-width': '70ch' } }, h('h2', null, 'How they\u2019re made'), h('p', null, 'These are synthetic voices, blended for this school from an open speech model called Kokoro. Nobody was recorded and nobody is being imitated. The scripts were written for each mission.'),
      h('p', { class: 'soft' }, host.has.tts ? 'When you ask a question of your own, the answer is written by Claude and spoken with one of Claude\u2019s voices, so it will sound a little different.' : 'When you ask a question of your own, the answer is written by Claude. In this browser it appears as text.')));
  return { title: 'Voices', el, cast };
}
