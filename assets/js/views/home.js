// Landing page and dashboard.

import * as data from '../data.js';
import * as store from '../store.js';
import { h, icon, fmtDuration, progressBar } from '../ui.js';
import { KIND_LABELS } from '../scenes.js';

// The example prompt in the hero, before and after the course's basic moves.
const DEMO_BEFORE = 'Write a welcome email for new customers.';
const DEMO_AFTER = [
  ['role', 'You write customer emails for Fernhill, a small online plant shop.'],
  ['context', 'The reader just placed a first order. Most are new to plants and worried about killing one.'],
  ['task', 'Write the welcome email they get right after checkout.'],
  ['constraints', 'Under 120 words. No discount codes. One link only: the care guide.'],
  ['tone', 'Warm and plain, like a friendly shop owner. No exclamation marks.'],
  ['format', 'A subject line, then two short paragraphs.'],
];

// The eight skills the course is organized around, each tied to its module.
const PILLARS = [
  { mod: 'm04', kind: 'format', title: 'Formats', text: 'Zero-shot, few-shot, tags, templates, prefill, role-play and interview formats, and when each fits.' },
  { mod: 'm06', kind: 'task', title: 'Commands', text: 'Imperatives, verbs, reasons, force, emphasis, conditions, scope and permission.' },
  { mod: 'm08', kind: 'steps', title: 'Assembling instructions', text: 'Ordering, grouping, delimiters and reusable blocks that work as one prompt.' },
  { mod: 'm15', kind: 'priority', title: 'Prioritization', text: 'Deciding what wins when instructions compete, and saying so in the prompt.' },
  { mod: 'm16', kind: 'role', title: 'Hierarchies', text: 'System prompts, standing instructions, user turns and data: who outranks whom.' },
  { mod: 'm20', kind: 'examples', title: 'Buildouts', text: 'Growing a one-line idea into a tested, documented, production-ready prompt.' },
  { mod: 'm21', kind: 'context', title: 'Architectures', text: 'Chains, routers, parallel calls, orchestrators and evaluator loops.' },
  { mod: 'm11', kind: 'tone', title: 'Tactics', text: 'Interviews, meta-prompts, rubrics, expert panels, pre-mortems and the myths to drop.' },
];

function nextLesson() {
  const s = store.get();
  const ready = data.order.filter((id) => data.lessonMeta(id).ready);
  const started = ready.some((id) => store.isDone(id)) || Boolean(s.last);
  let id = null;
  if (s.last && data.lessonMeta(s.last)?.ready && !store.isDone(s.last)) id = s.last;
  if (!id) {
    // First unfinished lesson after the furthest one completed.
    let furthest = -1;
    ready.forEach((x, i) => { if (store.isDone(x)) furthest = i; });
    id = ready.slice(furthest + 1).find((x) => !store.isDone(x)) || ready.find((x) => !store.isDone(x)) || null;
  }
  return { id, started, allDone: ready.length > 0 && !id };
}

function demo() {
  const sheet = h('div', { class: 'demo-sheet' });
  const note = h('p', { class: 'demo-note' });
  const btnBefore = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => show(false) }, 'Before');
  const btnAfter = h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => show(true) }, 'After');
  function show(after) {
    btnBefore.setAttribute('aria-pressed', String(!after));
    btnAfter.setAttribute('aria-pressed', String(after));
    sheet.classList.toggle('before', !after);
    if (after) {
      sheet.replaceChildren(...DEMO_AFTER.map(([kind, text]) => h('div', { class: `part kind-${kind}` },
        h('span', { class: 'part-tag' }, KIND_LABELS[kind]), h('span', { class: 'part-text' }, text))));
      note.textContent = 'Same request, with the six parts a model needs. Every lesson marks up prompts this way.';
    } else {
      sheet.replaceChildren(h('div', null, DEMO_BEFORE));
      note.textContent = 'Seven words. The model has to guess the shop, the reader, the length and the voice.';
    }
  }
  show(true);
  return h('div', { class: 'demo' },
    h('div', { class: 'demo-switch', role: 'group', 'aria-label': 'Example prompt' }, btnBefore, btnAfter),
    sheet, note);
}

export function render(root, _arg, app) {
  const t = data.catalog.totals;
  const next = nextLesson();
  const nextMeta = next.id ? data.lessonMeta(next.id) : null;
  const doneCount = store.countDone(data.order);
  const rank = store.rank();

  const cta = next.allDone
    ? h('a', { class: 'btn primary', href: '#review' }, 'Review what you learned', icon('arrow', 18))
    : nextMeta
      ? h('a', { class: 'btn primary', href: `#lesson-${next.id}` }, icon('play', 18), next.started ? 'Continue learning' : 'Start lesson 1')
      : null;

  const hero = h('section', { class: 'wrap hero' },
    h('div', null,
      h('p', { class: 'eyebrow' }, 'A complete video course on communicating with AI'),
      h('h1', null, 'Learn the craft of ', h('mark', null, 'prompting'), ', from first ask to full systems.'),
      h('p', { class: 'lead' }, 'Short narrated lessons on every part of the skill: formats, commands, priorities, hierarchies, buildouts and architectures. Each one ends with a prompt you can use the same day.'),
      h('div', { class: 'hero-cta' }, cta, h('a', { class: 'btn', href: '#placement' }, 'Find my level')),
      h('div', { class: 'hero-facts' },
        h('span', null, h('b', null, String(t.ready)), 'video lessons'),
        h('span', null, h('b', null, String(t.modules)), 'modules'),
        h('span', null, h('b', null, fmtDuration(t.seconds)), 'of video'),
        h('span', null, h('b', null, String(t.templates)), 'prompt templates'))),
    demo());

  const cont = next.started && nextMeta ? h('section', { class: 'wrap' },
    h('div', { class: 'card continue' },
      h('div', null,
        h('p', { class: 'eyebrow' }, `Up next · Module ${data.moduleMeta(nextMeta.module).n} · ${data.moduleMeta(nextMeta.module).title}`),
        h('h3', null, nextMeta.title),
        h('p', { class: 'muted' }, nextMeta.summary),
        progressBar(doneCount / Math.max(1, t.ready), 'Course progress'),
        h('p', { class: 'hint', style: { marginTop: '6px' } }, `${doneCount} of ${t.ready} lessons complete · ${rank.name}${rank.next ? ` · ${rank.toNext} XP to ${rank.next.name}` : ''}`)),
      h('a', { class: 'btn primary', href: `#lesson-${next.id}` }, icon('play', 18), 'Resume'))) : null;

  const pillars = h('section', { class: 'wrap section' },
    h('div', { class: 'section-head' },
      h('div', null, h('h2', null, 'Eight skills, taught in depth'), h('p', null, 'The moving parts of good prompting, each with its own module. Open any of them directly or follow the path in order.'))),
    h('div', { class: 'pillars' }, PILLARS.map((p) => {
      const m = data.moduleMeta(p.mod);
      return h('a', { class: 'card pillar', href: `#module-${p.mod}`, style: { '--k': `var(--k-${p.kind})` } },
        h('span', { class: 'eyebrow' }, `Module ${m.n} · ${m.lessons.length} lessons`),
        h('h3', null, p.title),
        h('p', null, p.text));
    })));

  const stages = h('section', { class: 'wrap section' },
    h('div', { class: 'section-head' },
      h('div', null, h('h2', null, 'The path from Novice to Master'), h('p', null, 'Six stages. Each one earns a rank and a certificate.')),
      h('a', { class: 'btn', href: '#path' }, 'See all 27 modules', icon('arrow', 18))),
    h('div', { class: 'stages' }, data.catalog.stages.map((s, i) => {
      const ids = data.stageLessonIds(s.id);
      const done = store.countDone(ids);
      const secs = data.stageModules(s.id).reduce((a, m) => a + m.lessons.reduce((b, l) => b + l.secs, 0), 0);
      return h('a', { class: 'card stage-row', href: `#module-${s.modules[0]}` },
        h('span', { class: 'stage-num' }, String(i + 1)),
        h('div', null,
          h('h3', null, s.title, h('span', { class: 'chip accent' }, s.rank)),
          h('p', null, s.blurb)),
        h('div', { class: 'stage-side' },
          h('span', { class: 'num' }, `${s.modules.length} modules · ${ids.length} lessons · ${fmtDuration(secs)}`),
          progressBar(done / Math.max(1, ids.length), `${s.title} progress`),
          h('span', { class: 'num' }, `${done} of ${ids.length} complete`)));
    })));

  const how = h('section', { class: 'wrap section' },
    h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'How a lesson works'))),
    h('div', { class: 'how' },
      h('div', { class: 'card' }, h('h3', null, icon('play', 18), 'Watch'), h('p', null, 'A three-minute narrated video with real prompts on screen, marked up part by part.')),
      h('div', { class: 'card' }, h('h3', null, icon('pen', 18), 'Practice'), h('p', null, 'A hands-on exercise with a checklist. Get feedback on your attempt from an AI coach.')),
      h('div', { class: 'card' }, h('h3', null, icon('quiz', 18), 'Check'), h('p', null, 'Three scenario questions that test whether you can apply the idea.')),
      h('div', { class: 'card' }, h('h3', null, icon('copy', 18), 'Keep'), h('p', null, 'A reusable prompt template from the lesson, saved in your prompt library.'))));

  root.append(...[hero, cont, pillars, stages, how].filter(Boolean));
  app.title('');
}
