// The full course outline: six stages, 27 modules.

import * as data from '../data.js';
import * as store from '../store.js';
import { h, fmtDuration, progressBar } from '../ui.js';

export function moduleCard(m) {
  const ids = m.lessons.map((l) => l.id);
  const done = store.countDone(ids);
  const secs = m.lessons.reduce((a, l) => a + l.secs, 0);
  return h('a', { class: 'card modcard', href: `#module-${m.id}` },
    h('span', { class: 'eyebrow' }, `Module ${String(m.n).padStart(2, '0')}`),
    h('h3', null, m.title),
    h('p', null, m.blurb),
    progressBar(done / Math.max(1, ids.length), `${m.title} progress`),
    h('div', { class: 'modcard-foot num' },
      h('span', null, `${ids.length} lessons · ${fmtDuration(secs)}`),
      done === ids.length && ids.length ? h('span', { class: 'chip good' }, 'Complete') : h('span', null, `${done}/${ids.length}`)));
}

export function render(root, _arg, app) {
  const t = data.catalog.totals;
  const wrap = h('div', { class: 'wrap' },
    h('header', { class: 'page-head' },
      h('p', { class: 'eyebrow' }, 'The course'),
      h('h1', null, 'From Novice to Master in six stages'),
      h('p', { class: 'lead' }, `${t.ready} video lessons across ${t.modules} modules, about ${fmtDuration(t.seconds)} in total. Follow them in order, or jump to the module you need today.`)));
  data.catalog.stages.forEach((s, i) => {
    const ids = data.stageLessonIds(s.id);
    const done = store.countDone(ids);
    wrap.append(h('section', { class: 'stage-block', id: `stage-${s.id}` },
      h('header', null,
        h('span', { class: 'eyebrow' }, `Stage ${i + 1}`),
        h('h2', null, s.title),
        h('span', { class: 'chip accent' }, `Rank: ${s.rank}`),
        h('span', { class: 'muted num', style: { fontSize: '0.9rem' } }, `${done} of ${ids.length} lessons complete`)),
      h('p', { class: 'muted', style: { margin: '-6px 0 16px', maxWidth: '70ch' } }, s.blurb),
      h('div', { class: 'modgrid' }, data.stageModules(s.id).map(moduleCard))));
  });
  root.append(wrap);
  app.title('Course');
}
