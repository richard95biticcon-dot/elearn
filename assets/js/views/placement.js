// Level finder: a short quiz that suggests where to start.

import * as data from '../data.js';
import * as store from '../store.js';
import { h, fill, icon } from '../ui.js';
import { quizRun } from '../quiz.js';

export async function render(root, _arg, app) {
  app.title('Find my level');
  const body = h('div', { style: { maxWidth: '780px', paddingBottom: '50px' } });
  root.append(h('div', { class: 'wrap' },
    h('header', { class: 'page-head' },
      h('p', { class: 'eyebrow' }, 'Level finder'),
      h('h1', null, 'Find where to start'),
      h('p', { class: 'lead' }, 'Three questions from each stage of the course. It takes about five minutes and tells you which stage to begin with.')),
    body));

  let questions;
  try {
    questions = await data.getPlacement();
  } catch {
    body.append(h('div', { class: 'empty' }, 'The questions could not be loaded. Reload the page to try again.'));
    return;
  }

  function intro() {
    const last = store.get().placement;
    const lastStage = last && data.stageMeta(last.stage);
    fill(body,
      lastStage ? h('div', { class: 'card', style: { padding: '18px', marginBottom: '16px', display: 'grid', gap: '8px' } },
        h('p', { class: 'eyebrow' }, 'Your last result'),
        h('p', null, `Start at Stage ${lastStage.n}: ${lastStage.title}. You scored ${last.score} of ${last.total}.`),
        h('div', { class: 'row' }, h('a', { class: 'btn small primary', href: `#module-${lastStage.modules[0]}` }, 'Go to that stage'))) : null,
      h('button', { class: 'btn primary', type: 'button', onclick: run }, icon('play', 18), lastStage ? 'Take it again' : `Start: ${questions.length} questions`));
  }

  function run() {
    fill(body,quizRun(questions, {
      context: (q) => `Stage ${data.stageMeta(q.stage).n}`,
      onDone: (results) => {
        const per = data.catalog.stages.map((s) => {
          const rs = results.filter((r) => r.q.stage === s.id);
          return { stage: s, correct: rs.filter((r) => r.correct).length, total: rs.length };
        });
        // Start at the first stage where fewer than two thirds were right.
        const weak = per.find((p) => p.total && p.correct / p.total < 0.66);
        const start = weak ? weak.stage : data.catalog.stages.at(-1);
        const score = results.filter((r) => r.correct).length;
        store.setPlacement({ stage: start.id, score, total: results.length, at: Date.now() });
        const n = data.stageMeta(start.id).n;
        fill(body,
          h('div', { class: 'card', style: { padding: '22px', display: 'grid', gap: '12px' } },
            h('p', { class: 'eyebrow' }, `You scored ${score} of ${results.length}`),
            h('h2', { style: { fontSize: '1.7rem' } }, weak ? `Start at Stage ${n}: ${start.title}` : 'You know this material well'),
            h('p', { class: 'muted' }, weak
              ? (n === 1 ? 'Begin at the beginning. The first stage is short and everything later builds on it.' : `You are solid on the earlier stages. Stage ${n} is where the questions started to bite, so that is where your time is best spent. Skim earlier modules when a lesson refers back to them.`)
              : 'You answered at least two of three in every stage. Go straight to the final stage and the capstone projects, or pick modules by topic.'),
            h('div', { class: 'row' },
              h('a', { class: 'btn primary', href: `#module-${start.modules[0]}` }, `Open Stage ${n}`, icon('arrow', 18)),
              h('a', { class: 'btn', href: '#path' }, 'See the whole course'))),
          h('div', { class: 'lessonlist', style: { marginTop: '16px' } }, per.filter((p) => p.total).map((p) => h('div', { class: 'lrow', style: { gridTemplateColumns: '44px minmax(0,1fr) auto' } },
            h('span', { class: 'lnum' }, String(data.stageMeta(p.stage.id).n)),
            h('div', null, h('h3', null, p.stage.title), h('p', null, p.stage.rank)),
            h('span', { class: `chip ${p.correct / p.total >= 0.66 ? 'good' : ''}` }, `${p.correct}/${p.total}`)))));
      },
    }));
  }
  intro();
}
