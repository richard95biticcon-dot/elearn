// Play buttons, the voice picker and the debrief player.

import { h, s, icon, btn, dialog, yes, calm } from '../dom.js';
import { voice, cast, castReady, wave } from '../voice.js';
import { host } from '../host.js';

// Plays a recording. Where there isn't one, the words are said live if they can be.
export function clipButton(clip, label, { small = true, text = '', who = 'examiner' } = {}) {
  const b = h('button', { type: 'button', class: `playbtn ${small ? 'small' : ''}` });
  const get = () => (typeof clip === 'function' ? clip() : clip);
  const draw = () => {
    const c = get();
    b.hidden = !c && !(text && voice.canSpeak());
    if (b.hidden) return;
    const on = c ? voice.playing(c.key) : voice.saying() === text;
    b.replaceChildren(icon(on ? 'pause' : 'play', small ? 18 : 24));
    b.setAttribute('aria-label', `${on ? 'Pause' : 'Play'} ${label}`);
  };
  b.addEventListener('click', () => { const c = get(); if (c) voice.play(c); else if (voice.saying() === text) voice.stop(); else voice.speak(text, who); });
  const off = voice.on(() => { if (b.isConnected || !b.seen) draw(); else off(); });
  requestAnimationFrame(() => { b.seen = true; });
  castReady.then(draw);
  host.watch(b, draw);
  return b;
}

// Reads a written answer aloud, or stops it. Hidden where there's no speech.
export function sayButton(text, who = 'lead') {
  const b = h('button', { type: 'button', class: 'playbtn small', onclick: () => (voice.saying() === text ? voice.stop() : voice.speak(text, who)) });
  const draw = () => {
    b.hidden = !voice.canSpeak();
    const on = voice.saying() === text;
    b.replaceChildren(icon(on ? 'stop' : 'sound', 18));
    b.setAttribute('aria-label', on ? 'Stop reading this' : 'Read this aloud');
  };
  const off = voice.on(() => { if (b.isConnected || !b.seen) draw(); else off(); });
  requestAnimationFrame(() => { b.seen = true; });
  host.watch(b, draw);
  return b;
}

export function leadCards({ onpick } = {}) {
  const box = h('div', { class: 'leads' });
  const draw = () => {
    box.replaceChildren(...cast.leads.map((l) => {
      const on = voice.lead.id === l.id;
      return h('article', { class: `lead-card ${on ? 'on' : ''}` },
        h('header', null, clipButton(() => voice.sample(l.id), `${l.name}\u2019s voice`), h('div', null, h('h3', null, l.name), h('p', { class: 'small soft' }, l.manner))),
        h('p', null, l.about),
        h('p', { class: 'small lead-line' }, `\u201c${l.line}\u201d`),
        h('button', { type: 'button', class: `btn ${on ? 'main' : ''}`, 'aria-pressed': yes(on), onclick: () => { voice.setLead(l.id); draw(); onpick?.(l); } }, on ? icon('check') : null, h('span', null, on ? `${l.name} is teaching you` : `Learn with ${l.name}`)));
    }));
  };
  castReady.then(draw);
  return box;
}

export function rateControl() {
  const rates = [[0.85, 'Slower'], [1, 'Normal'], [1.2, 'Faster'], [1.45, 'Fastest']];
  const box = h('div', { class: 'seg', role: 'group', 'aria-label': 'Speaking pace' });
  const draw = () => box.replaceChildren(...rates.map(([r, n]) => h('button', { type: 'button', 'aria-pressed': yes(voice.rate === r), onclick: () => { voice.setRate(r); draw(); } }, n)));
  draw();
  return box;
}

// Set by whichever conversation is on screen, so choosing a new voice halfway
// through picks up at the same line.
let resume = null;

export function openVoicePicker() {
  const mid = voice.playing() && voice.key().startsWith('debrief:');
  if (mid) voice.pause();
  dialog('Choose who teaches you', (close) => h('div', { class: 'stack', style: { '--gap': '20px' } },
    h('p', { class: 'soft' }, 'Same lessons, four different people to hear them from. You can change your mind at any time, even halfway through a conversation.'),
    leadCards({ onpick: () => {} }),
    h('div', { class: 'row spread' }, h('div', { class: 'row' }, h('span', { class: 'small soft' }, 'Pace'), rateControl()), btn('Done', close, { kind: 'main' })),
    h('p', { class: 'small dim' }, 'The instructors are characters with synthetic voices, not recordings of real people.')), { wide: true, onclose: () => { if (voice.key()?.startsWith('cast:')) voice.stop(); if (mid) resume?.(); } });
}

// The line that moves while someone is talking: blue for the instructor,
// magenta when it's the agent.
function voiceLine() {
  const path = s('path', { fill: 'none', 'stroke-width': 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', stroke: 'var(--mark-blue)' });
  const el = s('svg', { class: 'voiceline', viewBox: '0 0 600 64', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, path);
  path.setAttribute('vector-effect', 'non-scaling-stroke');
  let raf = 0; let level = 0; let t = 0;
  const flat = () => path.setAttribute('d', 'M0 32H600');
  const draw = () => {
    const data = wave();
    if (!data || !el.isConnected) { level *= 0.8; if (level < 0.01) { flat(); raf = 0; return; } }
    if (data) {
      let sum = 0;
      for (let i = 0; i < data.length; i += 4) sum += Math.abs(data[i] - 128);
      level += ((sum / (data.length / 4)) / 26 - level) * 0.35;
    }
    t += 0.16;
    let d = 'M0 32';
    for (let x = 0; x <= 600; x += 12) {
      const edge = Math.sin((x / 600) * Math.PI);
      const y = 32 + Math.sin(x * 0.045 + t) * Math.sin(x * 0.017 - t * 0.6) * Math.min(1, level) * 30 * edge;
      d += `L${x} ${y.toFixed(1)}`;
    }
    path.setAttribute('d', d);
    raf = requestAnimationFrame(draw);
  };
  flat();
  return { el, who(w) { path.setAttribute('stroke', w === 'echo' ? 'var(--mark-mag)' : w === 'second' ? 'var(--ink-3)' : 'var(--mark-blue)'); }, go() { if (!raf && !calm()) raf = requestAnimationFrame(draw); } };
}

export function debriefPlayer(mission, { onturn = () => {}, onend = () => {} } = {}) {
  const turns = mission.debrief;
  let at = 0;
  const key = () => `debrief:${mission.id}:${voice.lead.id}`;
  const nameOf = (who) => (who === 'lead' ? voice.lead.name : who === 'second' ? voice.second.name : 'Echo');
  const line = voiceLine();
  const play = h('button', { type: 'button', class: 'playbtn' });
  const caption = h('p', { class: 'caption' });
  const speakers = h('div', { class: 'speakers' });
  const seek = h('div', { class: 'seek' });
  const list = h('ol', { class: 'lines' });
  const missing = h('p', { class: 'small soft', hidden: true }, 'The recording for this one isn\u2019t here yet. The conversation is written out below.');
  const who = h('button', { type: 'button', class: 'voicechip', onclick: () => openVoicePicker() });

  const start = (i = at) => {
    const tape = voice.tape(mission);
    if (!tape) {
      at = i; missing.hidden = voice.canSpeak(); draw();
      if (voice.canSpeak()) { voice.converse(turns, { key: key(), from: i, onmark: (m) => { at = m; draw(); onturn(m, turns[m]); }, onend: () => { at = 0; draw(true); onend(); }, onfail: () => { missing.hidden = false; draw(); } }); line.go(); }
      return;
    }
    if (voice.holding(key())) { voice.seek(Math.max(0, tape.marks[i][0] - 0.05)); if (!voice.playing()) voice.play({ key: key() }); return; }
    voice.play({
      key: key(), file: tape.file, marks: tape.marks, from: i ? Math.max(0, tape.marks[i][0] - 0.05) : 0,
      onmark: (m) => { at = m; draw(); onturn(m, turns[m]); },
      onend: (cut) => { if (!cut) { at = 0; draw(true); onend(); } },
      onfail: () => { missing.hidden = false; },
    });
    line.go();
  };
  play.addEventListener('click', () => { if (voice.holding(key())) { voice.play({ key: key() }); line.go(); } else start(at); });

  const seekButtons = turns.map((t, i) => h('button', { type: 'button', class: t.who, style: { '--w': t.say.length }, 'aria-label': `Go to line ${i + 1}, ${t.who === 'echo' ? 'the agent' : t.who === 'lead' ? 'your instructor' : 'the sceptic'}`, tabindex: '-1', onclick: () => start(i) }));
  seek.append(...seekButtons);
  const names = turns.map(() => h('b'));
  const items = turns.map((t, i) => h('li', { class: t.who }, h('button', { type: 'button', onclick: () => start(i) }, names[i], h('span', null, t.say))));
  list.append(...items);

  let lastLead = voice.lead.id;
  function draw(done = false) {
    const on = voice.playing(key());
    play.replaceChildren(icon(on ? 'pause' : 'play', 24));
    play.setAttribute('aria-label', on ? 'Pause the conversation' : 'Play the conversation');
    const t = turns[at];
    line.who(t.who);
    caption.textContent = done ? 'That\u2019s the conversation. Now go and fix the desk.' : t.say;
    speakers.replaceChildren(...['lead', 'second', 'echo'].map((w) => h('span', { class: `${w} ${!done && t.who === w ? 'on' : ''}` }, nameOf(w), w === 'echo' ? ', the agent' : w === 'second' ? ', the sceptic' : '')));
    seekButtons.forEach((b, i) => b.classList.toggle('gone', done || i < at || (i === at && voice.holding(key()))));
    items.forEach((li, i) => { li.setAttribute('aria-current', yes(!done && i === at && voice.holding(key()))); names[i].textContent = nameOf(turns[i].who); });
    who.replaceChildren(icon('sound'), h('span', null, voice.lead.name));
    who.setAttribute('aria-label', `Your instructor is ${voice.lead.name}. Change voice`);
  }
  const off = voice.on(() => {
    if (!box.isConnected && box.seen) { off(); return; }
    if (lastLead !== voice.lead.id) { // swap voices mid-conversation and carry on
      const was = `debrief:${mission.id}:${lastLead}`;
      lastLead = voice.lead.id;
      if (voice.holding(was)) voice.stop();
    }
    draw();
  });
  const script = h('details', { class: 'script', open: true }, h('summary', null, 'Read it instead'), list);
  const box = h('div', { class: 'talk' },
    h('div', { class: 'player ruled' }, h('div', { class: 'player-in' }, speakers, line.el, caption, seek,
      h('div', { class: 'player-row' }, play, who, rateControl()), missing)),
    script);
  requestAnimationFrame(() => { box.seen = true; });
  resume = () => { if (box.isConnected) start(at); };
  const ready = () => { const heard = Boolean(voice.tape(mission)) || voice.canSpeak(); missing.hidden = heard; if (heard && innerWidth <= 900) script.open = false; draw(); };
  castReady.then(() => host.watch(box, ready));
  draw();
  return { el: box, start };
}
