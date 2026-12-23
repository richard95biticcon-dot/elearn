// Your rank, stats, certificates, bookmarks and reset.

import * as data from '../data.js';
import * as store from '../store.js';
import { h, icon, fmtDuration, progressBar, dialog, debounce, toast } from '../ui.js';
import { drawCertificate, saveButton } from '../certificate.js';

function stageStatus(stageId) {
  const ids = data.stageLessonIds(stageId).filter((id) => data.lessonMeta(id).ready);
  const watched = ids.filter((id) => store.isDone(id)).length;
  const passed = ids.filter((id) => store.quizPassed(id)).length;
  return { ids, watched, passed, earned: ids.length > 0 && watched === ids.length && passed === ids.length };
}

export function render(root, _arg, app) {
  app.title('Progress');
  const wrap = h('div', { class: 'wrap' });
  root.append(wrap);

  function paint() {
    const s = store.get();
    const t = data.catalog.totals;
    const r = store.rank();
    const ready = data.order.filter((id) => data.lessonMeta(id).ready);
    const done = store.countDone(ready);
    let answered = 0;
    let correct = 0;
    let practiced = 0;
    for (const id of ready) {
      const l = store.lesson(id);
      if (l.quizTotal) { answered += l.quizTotal; correct += l.quiz || 0; }
      if (l.practiced) practiced++;
    }
    const today = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

    const nameInput = h('input', { class: 'field', id: 'cert-name', type: 'text', placeholder: 'Name to print on certificates', value: s.name || '', maxlength: '60', 'aria-label': 'Name on certificates', style: { maxWidth: '360px', minHeight: '44px' } });
    const canvases = [];
    const redraw = () => canvases.forEach((c) => c.draw());
    nameInput.addEventListener('input', debounce(() => { store.setName(nameInput.value.trim()); redraw(); }, 250));

    const certs = data.catalog.stages.map((stage, i) => {
      const st = stageStatus(stage.id);
      if (!st.earned) {
        return h('div', { class: 'card cert locked' },
          h('h3', null, icon('lock', 18), `Stage ${i + 1}: ${stage.title}`),
          h('p', { class: 'hint' }, `Watch every lesson and pass each quiz with 2 of 3 or better to earn the ${stage.rank} certificate.`),
          progressBar(st.ids.length ? (st.watched + st.passed) / (st.ids.length * 2) : 0, `${stage.title} certificate progress`),
          h('p', { class: 'hint num' }, `${st.watched}/${st.ids.length} watched · ${st.passed}/${st.ids.length} quizzes passed`),
          h('a', { class: 'btn small', href: `#module-${stage.modules[0]}` }, 'Go to stage'));
      }
      const canvas = h('canvas', { class: 'cert-canvas', role: 'img', 'aria-label': `Certificate for ${stage.title}` });
      const draw = () => drawCertificate(canvas, { name: store.get().name, title: `Stage ${i + 1}: ${stage.title}`, detail: `${st.ids.length} video lessons with quizzes in the Promptwright course`, rank: stage.rank, date: today });
      canvases.push({ draw });
      draw();
      return h('div', { class: 'card cert' },
        h('h3', null, icon('medal', 18), `${stage.rank} certificate`),
        canvas,
        h('div', { class: 'row' }, saveButton(canvas, `promptwright-${stage.rank.toLowerCase()}.png`)));
    });
    // Fonts may arrive after the first draw.
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(redraw);

    const marks = s.bookmarks.map((id) => data.lessonMeta(id)).filter(Boolean);
    wrap.replaceChildren(
      h('header', { class: 'page-head' }, h('p', { class: 'eyebrow' }, 'Your progress'), h('h1', null, 'Where you stand')),
      h('div', { class: 'card rankcard' },
        h('div', { class: 'badge', 'aria-hidden': 'true' }, String(r.index + 1)),
        h('div', null,
          h('p', { class: 'eyebrow' }, 'Current rank'),
          h('h2', null, r.name),
          h('div', { style: { maxWidth: '460px', margin: '10px 0 6px' } }, progressBar(r.frac, 'Progress to next rank')),
          h('p', { class: 'hint num' }, r.next ? `${r.xp} XP · ${r.toNext} XP to ${r.next.name}` : `${r.xp} XP · top rank reached`),
          h('div', { class: 'ladder' }, store.RANKS.map((x, i) => h('span', { class: `chip ${i <= r.index ? 'on' : ''}` }, `${x.name} · ${x.xp}`))))),
      h('div', { class: 'stats', style: { marginTop: '14px' } },
        h('div', { class: 'card stat' }, h('b', null, `${done}/${ready.length}`), h('span', null, 'lessons watched')),
        h('div', { class: 'card stat' }, h('b', null, answered ? `${Math.round((correct / answered) * 100)}%` : '–'), h('span', null, `quiz accuracy${answered ? ` (${correct}/${answered})` : ''}`)),
        h('div', { class: 'card stat' }, h('b', null, String(practiced)), h('span', null, 'practice exercises done')),
        h('div', { class: 'card stat' }, h('b', null, String(s.streak.count || 0)), h('span', null, `day streak · best ${s.streak.best || 0} · ${fmtDuration(s.watchSecs) || '0 min'} watched`))),
      h('section', { class: 'section' },
        h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Certificates'), h('p', null, 'One per stage. Finish every lesson and pass every quiz in the stage to earn it.')), nameInput),
        h('div', { class: 'certs' }, certs)),
      h('section', { class: 'section' },
        h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Bookmarks'))),
        marks.length
          ? h('div', { class: 'lessonlist' }, marks.map((l) => h('a', { class: `lrow ${store.isDone(l.id) ? 'done' : ''}`, href: `#lesson-${l.id}` },
            h('span', { class: 'lnum' }, store.isDone(l.id) ? icon('check', 16) : String(l.n)),
            h('div', null, h('h3', null, l.title), h('p', null, `Module ${data.moduleMeta(l.module).n} · ${data.moduleMeta(l.module).title}`)),
            h('div', { class: 'lmeta num' }, fmtDuration(l.secs)))))
          : h('div', { class: 'empty' }, 'No bookmarks yet. Use the Bookmark button under any lesson to keep it here.')),
      h('section', { class: 'section' },
        h('div', { class: 'section-head' }, h('div', null, h('h2', null, 'Your data'), h('p', null, store.hasStorage() ? 'Progress, notes and drafts are saved in this browser on this device only.' : 'This browser is not letting the page save data, so progress lasts only until you close the tab.'))),
        h('div', { class: 'row' },
          h('span', { class: 'muted num' }, `${t.ready} lessons · ${t.questions} quiz questions · ${t.templates} templates in the course`),
          h('button', { class: 'btn small danger', type: 'button', onclick: () => dialog({
            title: 'Reset all progress?',
            body: 'This clears watched lessons, quiz scores, practice ticks, notes, drafts and bookmarks in this browser. It cannot be undone.',
            actions: [{ label: 'Keep my progress' }, { label: 'Reset everything', kind: 'danger', run: () => { store.reset(); toast('Progress reset'); } }],
          }) }, 'Reset progress'))),
      h('div', { style: { height: '30px' } }));
  }
  paint();
  // Repaint on progress changes, but not while typing the name.
  const off = store.subscribe((what) => { if (what === 'progress' || what === 'bookmarks') paint(); });
  return off;
}
