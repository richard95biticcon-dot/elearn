// One module: its lessons, durations and your progress.

import * as data from '../data.js';
import * as store from '../store.js';
import { h, icon, fmtDuration, progressBar, copyText } from '../ui.js';

export function render(root, id, app) {
  const m = data.moduleMeta(id);
  if (!m) {
    root.append(h('div', { class: 'wrap' }, h('div', { class: 'empty', style: { margin: '48px 0' } }, 'That module does not exist. ', h('a', { href: '#path' }, 'See the course outline'))));
    return;
  }
  const stage = data.stageMeta(m.stage);
  const ids = m.lessons.map((l) => l.id);
  const done = store.countDone(ids);
  const secs = m.lessons.reduce((a, l) => a + l.secs, 0);
  const next = m.lessons.find((l) => l.ready && !store.isDone(l.id)) || m.lessons.find((l) => l.ready);
  const idx = data.catalog.modules.findIndex((x) => x.id === id);
  const prevMod = data.catalog.modules[idx - 1];
  const nextMod = data.catalog.modules[idx + 1];

  const rows = m.lessons.map((l) => {
    const st = store.lesson(l.id);
    const isDone = Boolean(st.watched);
    return h('a', { class: `lrow ${isDone ? 'done' : ''} ${l.ready ? '' : 'soon'}`, href: `#lesson-${l.id}`, 'aria-disabled': l.ready ? null : 'true' },
      h('span', { class: 'lnum' }, isDone ? icon('check', 16) : String(l.n)),
      h('div', null, h('h3', null, l.title), h('p', null, l.summary)),
      h('div', { class: 'lmeta num' },
        st.quizTotal ? h('span', { class: `chip ${st.quiz >= 2 ? 'good' : ''}` }, `Quiz ${st.quiz}/${st.quizTotal}`) : null,
        store.get().bookmarks.includes(l.id) ? icon('bookmark', 16) : null,
        l.ready ? h('span', null, icon('clock', 14), ' ', fmtDuration(l.secs)) : h('span', null, 'Coming soon')));
  });

  root.append(h('div', { class: 'wrap' },
    h('header', { class: 'page-head' },
      h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('a', { href: '#path' }, 'Course'), '›', h('span', null, `Stage ${stage.n}: ${stage.title}`)),
      h('p', { class: 'eyebrow' }, `Module ${String(m.n).padStart(2, '0')} · ${stage.rank}`),
      h('h1', null, m.title),
      h('p', { class: 'lead' }, m.blurb),
      h('div', { class: 'row', style: { marginTop: '8px' } },
        next ? h('a', { class: 'btn primary', href: `#lesson-${next.id}` }, icon('play', 18), done === 0 ? 'Start module' : done === ids.length ? 'Watch again' : 'Continue module') : null,
        h('span', { class: 'muted num' }, `${ids.length} lessons · ${fmtDuration(secs)} · ${done} complete`)),
      h('div', { style: { maxWidth: '420px', marginTop: '6px' } }, progressBar(done / Math.max(1, ids.length), 'Module progress'))),
    h('div', { class: 'lessonlist' }, rows),
    h('details', { class: 'card sheet-notes' },
      h('summary', null, h('strong', null, 'Module cheat sheet'), h('span', { class: 'muted' }, ` Every key takeaway from these ${ids.length} lessons on one page`)),
      h('div', { class: 'row', style: { margin: '4px 0 14px' } },
        h('button', { class: 'btn small', type: 'button', onclick: () => copyText(
          `${m.title}: cheat sheet\n\n${m.lessons.filter((l) => l.ready).map((l) => `${l.n}. ${l.title}\n${(l.take || []).map((t) => `   - ${t}`).join('\n')}`).join('\n\n')}`,
          'Cheat sheet copied') }, icon('copy', 16), 'Copy as text')),
      m.lessons.filter((l) => l.ready).map((l) => h('div', { class: 'sheet-block' },
        h('h3', null, h('a', { href: `#lesson-${l.id}` }, `${l.n}. ${l.title}`)),
        h('ul', null, (l.take || []).map((t) => h('li', null, t)))))),
    h('div', { class: 'prevnext', style: { margin: '22px 0 40px' } },
      prevMod ? h('a', { class: 'card', href: `#module-${prevMod.id}` }, h('small', null, '← Previous module'), h('strong', null, prevMod.title)) : h('span'),
      nextMod ? h('a', { class: 'card', href: `#module-${nextMod.id}` }, h('small', null, 'Next module →'), h('strong', null, nextMod.title)) : h('span'))));
  app.title(m.title);
}
