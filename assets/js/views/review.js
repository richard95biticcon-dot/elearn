// Review drill: ten quiz questions, drawn from lessons you have watched.

import * as data from '../data.js';
import * as store from '../store.js';
import { h, fill, icon } from '../ui.js';
import { quizRun, shuffle } from '../quiz.js';

const ROUND = 10;

export async function render(root, _arg, app) {
  app.title('Review');
  const body = h('div', { style: { maxWidth: '780px', paddingBottom: '50px' } });
  root.append(h('div', { class: 'wrap' },
    h('header', { class: 'page-head' },
      h('p', { class: 'eyebrow' }, 'Review drill'),
      h('h1', null, 'Keep what you learned'),
      h('p', { class: 'lead' }, `${ROUND} questions picked at random from the lessons you have watched. Questions you got wrong in a lesson quiz come up more often.`)),
    body));

  let bank;
  try {
    bank = await data.getQuizbank();
  } catch {
    body.append(h('div', { class: 'empty' }, 'The questions could not be loaded. Reload the page to try again.'));
    return;
  }

  function pick() {
    const watched = bank.filter((q) => store.isDone(q.id));
    const fromAll = watched.length < ROUND;
    const pool = fromAll ? bank.filter((q) => data.lessonMeta(q.id)?.stage === 's1') : watched;
    // Weight lessons whose quiz was missed or never taken.
    const weighted = shuffle(pool).sort((a, b) => weight(b) - weight(a) + (Math.random() - 0.5));
    return { questions: weighted.slice(0, ROUND), fromAll };
  }
  function weight(q) {
    const l = store.lesson(q.id);
    if (!l.quizTotal) return 1;
    return l.quiz < l.quizTotal ? 1.2 : 0;
  }

  function intro() {
    const watched = new Set(bank.filter((q) => store.isDone(q.id)).map((q) => q.id)).size;
    fill(body,
      h('p', { class: 'muted', style: { marginBottom: '14px' } }, watched >= 4
        ? `You have watched ${watched} lessons. The drill draws from those.`
        : 'You have not watched many lessons yet, so this drill draws from the Foundations stage.'),
      h('button', { class: 'btn primary', type: 'button', onclick: run }, icon('play', 18), 'Start a drill'));
  }

  function run() {
    const { questions } = pick();
    fill(body,quizRun(questions, {
      context: (q) => data.lessonMeta(q.id)?.title || '',
      onDone: (results) => {
        const score = results.filter((r) => r.correct).length;
        const missed = results.filter((r) => !r.correct);
        const lessons = [...new Set(missed.map((r) => r.q.id))].map((id) => data.lessonMeta(id)).filter(Boolean);
        fill(body,
          h('div', { class: 'card', style: { padding: '22px', display: 'grid', gap: '12px' } },
            h('p', { class: 'eyebrow' }, 'Drill complete'),
            h('h2', { style: { fontSize: '1.7rem' } }, `${score} of ${results.length} correct`),
            h('p', { class: 'muted' }, missed.length ? 'These lessons are worth another look:' : 'Nothing missed. Try another round or move on to the next lesson.'),
            h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: run }, icon('replay', 18), 'Another round'), h('a', { class: 'btn', href: '#path' }, 'Back to the course'))),
          lessons.length ? h('div', { class: 'lessonlist', style: { marginTop: '16px' } }, lessons.map((l) => h('a', { class: 'lrow', href: `#lesson-${l.id}` },
            h('span', { class: 'lnum' }, String(l.n)),
            h('div', null, h('h3', null, l.title), h('p', null, `Module ${data.moduleMeta(l.module).n} · ${data.moduleMeta(l.module).title}`)),
            h('span', { class: 'lmeta' }, icon('arrow', 16))))) : null);
      },
    }));
  }
  intro();
}
