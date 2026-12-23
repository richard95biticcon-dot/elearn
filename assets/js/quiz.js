// Quiz widgets. quizForm shows all questions and checks them together (used
// under each lesson). quizRun asks one question at a time with instant
// feedback (used by the review drill and the level finder).

import { h, icon } from './ui.js';

let uid = 0;

function optionList(q, name, onPick) {
  return q.options.map((text, i) => {
    const id = `${name}-o${i}`;
    const input = h('input', { type: 'radio', name, id, value: String(i), onchange: () => onPick(i) });
    return h('label', { class: 'opt', for: id }, input, h('span', null, text));
  });
}

function mark(labels, q, picked) {
  labels.forEach((label, i) => {
    label.querySelector('input').disabled = true;
    if (i === q.answer) label.classList.add('right');
    else if (i === picked) label.classList.add('wrong');
  });
}

export function quizForm(questions, { best, onScore }) {
  const root = h('div', { class: 'quiz' });
  function build() {
    const picks = questions.map(() => null);
    const sets = [];
    const result = h('div', { hidden: true });
    const check = h('button', { class: 'btn primary', type: 'submit', disabled: true }, 'Check answers');
    const form = h('form', { class: 'quiz', onsubmit: (e) => {
      e.preventDefault();
      let score = 0;
      questions.forEach((q, k) => {
        if (picks[k] === q.answer) score++;
        mark(sets[k].labels, q, picks[k]);
        sets[k].why.hidden = false;
      });
      check.hidden = true;
      result.hidden = false;
      result.replaceChildren(h('div', { class: 'score', role: 'status' },
        h('span', null, `You got ${score} of ${questions.length}.`),
        h('span', { class: 'muted', style: { fontWeight: '400' } }, score === questions.length ? 'Clean sweep.' : score >= 2 ? 'Passed. Read the notes on the one you missed.' : 'Read the explanations, rewatch the part you missed, then try again.'),
        h('button', { class: 'btn small', type: 'button', onclick: () => { root.replaceChildren(build()); } }, icon('replay', 16), 'Try again')));
      onScore(score, questions.length);
    } });
    questions.forEach((q, k) => {
      const name = `q${++uid}`;
      const labels = optionList(q, name, (i) => {
        picks[k] = i;
        check.disabled = picks.some((p) => p === null);
      });
      const why = h('p', { class: 'why', hidden: true }, q.why);
      sets.push({ labels, why });
      form.append(h('fieldset', { class: 'q' }, h('legend', null, h('span', { class: 'qn' }, `${k + 1}/${questions.length}`), q.q), labels, why));
    });
    form.append(h('div', { class: 'row' }, check, best != null ? h('span', { class: 'hint' }, `Your best so far: ${best} of ${questions.length}`) : null), result);
    return form;
  }
  root.append(build());
  return root;
}

// Sequential quiz. onAnswer(question, correct) after each; onDone(results) at the end.
export function quizRun(questions, { context, onDone }) {
  const root = h('div', { class: 'quiz' });
  const results = [];
  let k = 0;
  function show() {
    const q = questions[k];
    const name = `q${++uid}`;
    let picked = null;
    const why = h('p', { class: 'why', hidden: true }, q.why);
    const nextBtn = h('button', { class: 'btn primary', type: 'button', hidden: true, onclick: () => {
      k++;
      if (k < questions.length) show();
      else onDone(results);
    } }, k === questions.length - 1 ? 'See results' : 'Next question', icon('arrow', 18));
    const labels = optionList(q, name, (i) => {
      if (picked !== null) return;
      picked = i;
      const correct = i === q.answer;
      results.push({ q, correct });
      mark(labels, q, i);
      why.hidden = false;
      nextBtn.hidden = false;
      nextBtn.focus();
    });
    root.replaceChildren(
      h('p', { class: 'eyebrow' }, `Question ${k + 1} of ${questions.length}${context ? ` · ${context(q)}` : ''}`),
      h('fieldset', { class: 'q' }, h('legend', null, q.q), labels, why),
      h('div', { class: 'row' }, nextBtn));
  }
  show();
  return root;
}

export function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
