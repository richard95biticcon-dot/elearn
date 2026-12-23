// The lesson page: video player, overview, practice, quiz, transcript, notes.

import * as data from '../data.js';
import * as store from '../store.js';
import { h, add, icon, fmtDuration, progressBar, promptText, copyText, toast, debounce } from '../ui.js';
import { Player } from '../player.js';
import { quizForm } from '../quiz.js';
import { coachPanel } from '../coach.js';

const SCENE_NAMES = { title: 'Opening', bullets: 'Key points', prompt: 'Example', anatomy: 'Prompt anatomy', compare: 'Comparison', steps: 'Steps', diagram: 'Diagram', chat: 'Conversation', table: 'Table', bigidea: 'Big idea', recap: 'Recap' };

export function templateCard(title, body, sub) {
  return h('div', { class: 'tpl' },
    h('div', { class: 'tpl-head' },
      h('div', null, h('strong', null, title), sub ? h('small', null, sub) : null),
      h('button', { class: 'btn small', type: 'button', onclick: () => copyText(body, 'Template copied') }, icon('copy', 16), 'Copy')),
    h('pre', null, promptText(body)));
}

function notFound(root, text) {
  root.append(h('div', { class: 'wrap' }, h('div', { class: 'empty', style: { margin: '48px 0' } }, text, ' ', h('a', { href: '#path' }, 'See the course outline'))));
}

export async function render(root, id, app) {
  const meta = data.lessonMeta(id);
  if (!meta) return notFound(root, 'That lesson does not exist.');
  if (!meta.ready) return notFound(root, `"${meta.title}" is still in production.`);
  const mod = data.moduleMeta(meta.module);
  const stage = data.stageMeta(meta.stage);
  const { prev, next } = data.neighbors(id);
  const nextReady = next && data.lessonMeta(next).ready ? next : null;
  const prevReady = prev && data.lessonMeta(prev).ready ? prev : null;
  app.title(meta.title);

  const playerSlot = h('div', { class: 'player', style: { aspectRatio: '16 / 9', display: 'grid', placeItems: 'center', color: '#a9b6cc' } }, 'Loading lesson…');
  const mainCol = h('div', { class: 'lesson-main' },
    h('div', { class: 'lesson-title' },
      h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' },
        h('a', { href: '#path' }, 'Course'), '›',
        h('a', { href: `#module-${mod.id}` }, `Module ${mod.n}: ${mod.title}`), '›',
        h('span', null, `Lesson ${meta.n}`)),
      h('h1', null, meta.title)),
    playerSlot);
  const side = h('aside', { class: 'card side', 'aria-label': 'Lessons in this module' });
  root.append(h('div', { class: 'wrap lesson' }, mainCol, side));

  function renderSide() {
    const ids = mod.lessons.map((l) => l.id);
    const done = store.countDone(ids);
    side.replaceChildren(
      h('div', { class: 'side-head' },
        h('span', { class: 'eyebrow' }, `Stage ${stage.n} · ${stage.rank}`),
        h('h2', null, h('a', { href: `#module-${mod.id}`, style: { color: 'inherit', textDecoration: 'none' } }, mod.title)),
        progressBar(done / Math.max(1, ids.length), 'Module progress'),
        h('span', { class: 'hint num' }, `${done} of ${ids.length} complete`)),
      h('div', { class: 'side-list' }, mod.lessons.map((l) => h('a', {
        href: `#lesson-${l.id}`,
        class: `${l.id === id ? 'current' : ''} ${store.isDone(l.id) ? 'done' : ''}`,
        'aria-current': l.id === id ? 'page' : null,
        style: l.ready ? null : { opacity: '0.5', pointerEvents: 'none' },
      },
        h('span', { class: 'tick' }, store.isDone(l.id) ? icon('check', 13) : String(l.n)),
        h('span', null, l.title),
        h('span', { class: 'dur' }, l.secs ? `${Math.max(1, Math.round(l.secs / 60))}m` : '')))));
    // Bring the current lesson into view inside the list without scrolling the page.
    const cur = side.querySelector('.current');
    const list = side.querySelector('.side-list');
    if (cur && list) list.scrollTop = Math.max(0, cur.offsetTop - list.offsetTop - 60);
  }
  renderSide();

  let lesson;
  try {
    lesson = await data.getLesson(id);
  } catch (e) {
    playerSlot.textContent = 'This lesson could not be loaded. Check your connection and reload.';
    return () => {};
  }
  store.setLast(id);
  const saved = store.lesson(id);

  // ---- tabs ----
  const tabDefs = [['overview', 'Overview'], ['practice', 'Practice'], ['quiz', 'Quiz'], ['transcript', 'Transcript'], ['notes', 'Notes']];
  const tabBtns = {};
  const panels = {};
  const tabsEl = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Lesson sections' });
  function selectTab(name, focus) {
    for (const [k] of tabDefs) {
      tabBtns[k].setAttribute('aria-selected', String(k === name));
      tabBtns[k].tabIndex = k === name ? 0 : -1;
      panels[k].hidden = k !== name;
    }
    if (focus) tabBtns[name].focus();
  }
  for (const [k, label] of tabDefs) {
    tabBtns[k] = h('button', { type: 'button', role: 'tab', id: `tab-${k}`, 'aria-controls': `panel-${k}`, onclick: () => selectTab(k) }, label);
    panels[k] = h('section', { class: 'panel', role: 'tabpanel', id: `panel-${k}`, 'aria-labelledby': `tab-${k}`, hidden: true });
    tabsEl.append(tabBtns[k]);
  }
  function tabDots() {
    const st = store.lesson(id);
    const dot = (k, on) => {
      tabBtns[k].querySelector('.dot')?.remove();
      if (on) tabBtns[k].append(h('span', { class: 'dot', title: 'Done' }));
    };
    dot('practice', Boolean(st.practiced));
    dot('quiz', (st.quiz || 0) >= 2);
  }

  // ---- player ----
  const player = new Player({
    lesson,
    info: { moduleNumber: mod.n, moduleTitle: mod.title, lessonNumber: meta.n, lessonCount: mod.lessons.length },
    startScene: saved.watched ? 0 : saved.scene || 0,
    onScene: (i) => {
      if (!store.isDone(id)) store.setScene(id, i);
      for (const b of panels.transcript.querySelectorAll('button')) b.classList.toggle('current', Number(b.dataset.i) === i);
    },
    onComplete: () => {
      const first = store.markWatched(id, meta.secs);
      return { first, xp: store.XP.watched };
    },
    onAutoNext: nextReady ? () => { app.autostart = true; app.go(`lesson-${nextReady}`); } : null,
    endActions: () => [
      (store.lesson(id).quiz || 0) < 2 ? { label: 'Take the quiz', kind: 'primary', run: () => { selectTab('quiz'); tabsEl.scrollIntoView({ behavior: 'smooth', block: 'start' }); } } : null,
      nextReady ? { label: 'Next lesson', kind: (store.lesson(id).quiz || 0) >= 2 ? 'primary' : '', run: () => app.go(`lesson-${nextReady}`) } : null,
    ].filter(Boolean),
  });
  playerSlot.replaceWith(player.el);
  player.handleResize();
  // Arrived here by autoplay from the previous lesson: start straight away.
  if (app.autostart) { app.autostart = false; player.seekScene(0); player.play(); }

  // ---- status bar under the player ----
  const bar = h('div', { class: 'lesson-bar' });
  function renderBar() {
    const st = store.lesson(id);
    const marked = store.get().bookmarks.includes(id);
    bar.replaceChildren(
      h('div', { class: 'left' },
        h('span', { class: 'chip' }, icon('clock', 14), fmtDuration(meta.secs)),
        h('span', { class: 'chip' }, `${lesson.scenes.length} scenes`),
        st.watched ? h('span', { class: 'chip good' }, icon('check', 14), 'Watched') : null,
        st.quizTotal ? h('span', { class: `chip ${st.quiz >= 2 ? 'good' : ''}` }, `Quiz ${st.quiz}/${st.quizTotal}`) : null,
        h('span', { class: 'chip accent num' }, `${store.lessonXp(id)} / ${store.XP.watched + 3 * store.XP.quizPerAnswer + store.XP.practiced} XP`)),
      h('div', { class: 'right' },
        h('button', { class: 'btn small', type: 'button', 'aria-pressed': String(marked), onclick: () => { toast(store.toggleBookmark(id) ? 'Bookmarked' : 'Bookmark removed'); } }, icon('bookmark', 16), marked ? 'Bookmarked' : 'Bookmark'),
        st.watched
          ? h('button', { class: 'btn small', type: 'button', onclick: () => store.unmarkWatched(id) }, 'Mark as not watched')
          : h('button', { class: 'btn small', type: 'button', onclick: () => store.markWatched(id, meta.secs) }, icon('check', 16), 'Mark as watched')));
  }

  // ---- overview ----
  add(panels.overview,
    h('p', { class: 'prose', style: { fontSize: '1.08rem' } }, lesson.summary),
    h('h2', null, 'Key takeaways'),
    h('ul', { class: 'takeaways' }, lesson.takeaways.map((t) => h('li', null, icon('check', 18), h('span', null, t)))),
    lesson.template ? h('h2', null, 'Prompt template') : null,
    lesson.template ? templateCard(lesson.template.title, lesson.template.body, 'Replace the highlighted parts with your own details.') : null);

  // ---- practice ----
  const ex = lesson.exercise;
  const attempt = h('textarea', { class: 'field', id: 'practice-attempt', placeholder: 'Write or paste your prompt here…', 'aria-label': 'Your attempt' });
  attempt.value = store.get().drafts[id] || '';
  attempt.addEventListener('input', debounce(() => store.setDraft(id, attempt.value), 300));
  let checks = Array.isArray(saved.checks) ? saved.checks.slice(0, ex.checklist.length) : [];
  const checklist = h('ul', { class: 'checklist' }, ex.checklist.map((text, i) => {
    const box = h('input', { type: 'checkbox', id: `check-${i}`, checked: Boolean(checks[i]) });
    box.addEventListener('change', () => {
      checks[i] = box.checked;
      store.setChecks(id, checks);
      const all = ex.checklist.every((_, k) => checks[k]);
      if (all !== Boolean(store.lesson(id).practiced)) {
        store.setPracticed(id, all);
        if (all) toast(`Practice complete · +${store.XP.practiced} XP`);
      }
    });
    return h('li', null, h('label', { for: `check-${i}` }, box, h('span', null, text)));
  }));
  add(panels.practice,
    h('h2', null, 'Your turn'),
    h('p', { class: 'prose' }, ex.task),
    ex.starter ? templateCard('Starting point', ex.starter, 'Copy this into your AI chat or improve it below.') : null,
    h('h3', null, 'Your attempt'),
    attempt,
    coachPanel(lesson, () => attempt.value),
    h('h3', null, 'Check your work'),
    h('p', { class: 'hint' }, 'Tick each item once your prompt meets it. Ticking all of them completes the practice.'),
    checklist);

  // ---- quiz ----
  add(panels.quiz,
    h('h2', null, 'Check your understanding'),
    quizForm(lesson.quiz, {
      best: saved.quizTotal ? saved.quiz : null,
      onScore: (score, total) => {
        const before = store.lesson(id).quiz || 0;
        store.setQuiz(id, score, total);
        if (score > before) toast(`Quiz score saved · +${(score - before) * store.XP.quizPerAnswer} XP`);
      },
    }));

  // ---- transcript ----
  add(panels.transcript,
    h('h2', null, 'Transcript'),
    h('p', { class: 'hint' }, 'Select a scene to jump to it in the video.'),
    h('ol', { class: 'transcript' }, lesson.scenes.map((s, i) => h('li', null,
      h('button', { type: 'button', dataset: { i: String(i) }, onclick: () => { player.seekScene(i); player.el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } },
        h('span', { class: 'tn' }, String(i + 1).padStart(2, '0')),
        h('span', null, h('strong', null, s.heading || SCENE_NAMES[s.type] || 'Scene'), s.narration))))));

  // ---- notes ----
  const notes = h('textarea', { class: 'field', id: 'lesson-notes', placeholder: 'Your notes on this lesson. Saved in this browser.', 'aria-label': 'Your notes', style: { fontFamily: 'var(--font-body)', fontSize: '1rem', minHeight: '220px' } });
  notes.value = store.get().notes[id] || '';
  notes.addEventListener('input', debounce(() => store.setNote(id, notes.value), 300));
  add(panels.notes,h('h2', null, 'Notes'), notes,
    store.hasStorage() ? null : h('p', { class: 'hint' }, 'This browser is not letting the page save data, so notes and progress last only until you close the tab.'));

  // ---- previous / next ----
  const prevNext = h('div', { class: 'prevnext' },
    prevReady ? h('a', { class: 'card', href: `#lesson-${prevReady}` }, h('small', null, '← Previous lesson'), h('strong', null, data.lessonMeta(prevReady).title)) : h('span'),
    nextReady ? h('a', { class: 'card', href: `#lesson-${nextReady}` }, h('small', null, 'Next lesson →'), h('strong', null, data.lessonMeta(nextReady).title)) : h('a', { class: 'card', href: '#progress' }, h('small', null, 'You reached the end'), h('strong', null, 'See your progress and certificates')));

  mainCol.append(bar, tabsEl, ...tabDefs.map(([k]) => panels[k]), prevNext);
  selectTab('overview');
  renderBar();
  tabDots();
  tabsEl.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.stopPropagation();
    const names = tabDefs.map(([k]) => k);
    const cur = names.findIndex((k) => tabBtns[k].getAttribute('aria-selected') === 'true');
    selectTab(names[(cur + (e.key === 'ArrowRight' ? 1 : -1) + names.length) % names.length], true);
  });

  const off = store.subscribe(() => { renderBar(); renderSide(); tabDots(); });
  return () => { off(); player.destroy(); };
}
