#!/usr/bin/env node
// Builds the index files the site loads at runtime from the hand-written
// curriculum and the per-lesson files:
//   content/catalog.json    course outline with durations and summaries
//   content/modules/*.json  the lessons of each module in one file (what the player loads)
//   content/library.json    every prompt template in the course
//   content/quizbank.json   every quiz question (for review drills)
//   content/placement.json  a short level-finding quiz
// Usage: node tools/build-catalog.mjs
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const write = (p, data) => writeFileSync(join(root, p), JSON.stringify(data) + '\n');

const curriculum = read('content/curriculum.json');
const WORDS_PER_SECOND = 2.6;
const words = (s) => (s.trim().match(/\S+/g) || []).length;

const stageOf = {};
for (const s of curriculum.stages) for (const m of s.modules) stageOf[m] = s.id;

const library = [];
const quizbank = [];
const modules = [];
let ready = 0;
let seconds = 0;

mkdirSync(join(root, 'content/modules'), { recursive: true });

curriculum.modules.forEach((mod, mi) => {
  const bundle = {};
  const lessons = mod.lessons.map((meta, li) => {
    const file = `content/lessons/${meta.id}.json`;
    const base = { id: meta.id, n: li + 1, title: meta.title };
    if (!existsSync(join(root, file))) return { ...base, summary: meta.goal, secs: 0, scenes: 0, tpl: false, ready: false };
    const L = read(file);
    bundle[meta.id] = L;
    const secs = Math.round(L.scenes.reduce((a, s) => a + Math.max(4, words(s.narration) / WORDS_PER_SECOND) + 0.7, 0));
    ready++;
    seconds += secs;
    if (L.template) library.push({ id: meta.id, module: mod.id, stage: stageOf[mod.id], lesson: meta.title, title: L.template.title, body: L.template.body });
    L.quiz.forEach((q, qi) => quizbank.push({ id: meta.id, i: qi, q: q.q, options: q.options, answer: q.answer, why: q.why }));
    return { ...base, summary: L.summary, secs, scenes: L.scenes.length, tpl: Boolean(L.template), ready: true, keys: L.takeaways.join(' ') };
  });
  // One lesson per line keeps the bundle readable and diffs small.
  writeFileSync(join(root, `content/modules/${mod.id}.json`), `{\n${Object.entries(bundle).map(([id, L]) => `${JSON.stringify(id)}:${JSON.stringify(L)}`).join(',\n')}\n}\n`);
  modules.push({ id: mod.id, n: mi + 1, title: mod.title, blurb: mod.blurb, stage: stageOf[mod.id], lessons });
});

// Placement quiz: three questions per stage, taken from lessons spread evenly
// across the stage so the pick is stable between builds.
const placement = [];
for (const stage of curriculum.stages) {
  const ids = modules.filter((m) => m.stage === stage.id).flatMap((m) => m.lessons.filter((l) => l.ready).map((l) => l.id));
  if (!ids.length) continue;
  for (const frac of [0.15, 0.5, 0.85]) {
    const id = ids[Math.min(ids.length - 1, Math.floor(ids.length * frac))];
    const q = quizbank.find((x) => x.id === id && x.i === 1) || quizbank.find((x) => x.id === id);
    if (q && !placement.some((p) => p.id === q.id && p.i === q.i)) placement.push({ ...q, stage: stage.id });
  }
}

const catalog = {
  totals: {
    lessons: modules.reduce((a, m) => a + m.lessons.length, 0),
    ready,
    modules: modules.length,
    stages: curriculum.stages.length,
    seconds,
    templates: library.length,
    questions: quizbank.length,
  },
  stages: curriculum.stages,
  modules,
};

write('content/catalog.json', catalog);
write('content/library.json', library);
write('content/quizbank.json', quizbank);
write('content/placement.json', placement);
console.log(`catalog: ${ready}/${catalog.totals.lessons} lessons ready, ${(seconds / 3600).toFixed(1)} h of video, ${library.length} templates, ${quizbank.length} quiz questions, ${placement.length} placement questions`);
