#!/usr/bin/env node
// Validates lesson files against the schema in content/AUTHORING.md.
// Usage: node tools/validate.mjs m04        (one module)
//        node tools/validate.mjs            (everything)
//        node tools/validate.mjs m04 --strict   (missing lessons are errors)
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const strict = args.includes('--strict');
const only = args.find((a) => /^m\d\d$/.test(a));

const curriculum = JSON.parse(readFileSync(join(root, 'content/curriculum.json'), 'utf8'));

const SCENE_TYPES = ['title', 'bullets', 'prompt', 'anatomy', 'compare', 'steps', 'diagram', 'chat', 'table', 'bigidea', 'recap'];
const PART_KINDS = ['role', 'goal', 'context', 'input', 'task', 'steps', 'examples', 'format', 'constraints', 'tone', 'priority', 'check'];
const LAYOUTS = ['flow', 'stack', 'cycle', 'hub'];
const CHAT_ROLES = ['system', 'user', 'ai', 'tool'];
const CONCRETE = ['prompt', 'anatomy', 'compare', 'chat'];

const BANNED = [
  'delve', 'dive in', 'deep dive', 'game-changer', 'game changer', 'supercharge', 'revolutioni', 'unleash',
  'buckle up', "in today's", 'ever-evolving', 'fast-paced', 'harness the power', 'take it to the next level',
  'unlock the', 'unlock your', 'secret sauce', 'mind-blowing', "let's get started", 'without further ado',
];
// Characters a text-to-speech voice reads badly.
const NARRATION_BAD = /[*#`<>{}\[\]|_\\\/~^=]|https?:|\n/;

let errors = 0;
let warnings = 0;
let checked = 0;
let missing = 0;

const words = (s) => (s.trim().match(/\S+/g) || []).length;

function check(mod) {
  const answerPositions = [];
  let templates = 0;
  let present = 0;
  for (const meta of mod.lessons) {
    const file = join(root, 'content/lessons', `${meta.id}.json`);
    const err = (m) => { errors++; console.log(`ERROR ${meta.id}: ${m}`); };
    const warn = (m) => { warnings++; console.log(`warn  ${meta.id}: ${m}`); };
    if (!existsSync(file)) {
      missing++;
      if (strict) err('file missing');
      else console.log(`todo  ${meta.id}: not written yet`);
      continue;
    }
    let L;
    try {
      L = JSON.parse(readFileSync(file, 'utf8'));
    } catch (e) {
      err(`invalid JSON: ${e.message}`);
      continue;
    }
    checked++;
    present++;
    const str = (v, name, min, max) => {
      if (typeof v !== 'string' || !v.trim()) { err(`${name} must be a non-empty string`); return false; }
      if (v !== v.trim()) err(`${name} has leading or trailing whitespace`);
      if (min && v.length < min) err(`${name} too short (${v.length} < ${min} chars)`);
      if (max && v.length > max) err(`${name} too long (${v.length} > ${max} chars)`);
      if (/\u2014/.test(v)) err(`${name} contains an em dash; use a comma, colon or full stop`);
      if (/lorem ipsum/i.test(v)) err(`${name} contains placeholder text`);
      return true;
    };
    const list = (v, name, min, max) => {
      if (!Array.isArray(v)) { err(`${name} must be an array`); return false; }
      if (v.length < min || v.length > max) err(`${name} needs ${min}-${max} items (has ${v.length})`);
      return true;
    };
    const keys = (obj, allowed, name) => {
      for (const k of Object.keys(obj)) if (!allowed.includes(k)) err(`${name} has unknown field "${k}"`);
    };

    keys(L, ['id', 'title', 'summary', 'scenes', 'takeaways', 'template', 'exercise', 'quiz'], 'lesson');
    if (L.id !== meta.id) err(`id is "${L.id}", expected "${meta.id}"`);
    if (L.title !== meta.title) err(`title must be exactly "${meta.title}"`);
    str(L.summary, 'summary', 60, 170);

    // scenes
    if (list(L.scenes, 'scenes', 6, 9)) {
      const types = new Set();
      let total = 0;
      L.scenes.forEach((s, i) => {
        const at = `scene ${i + 1} (${s && s.type})`;
        if (!s || typeof s !== 'object') { err(`${at} is not an object`); return; }
        if (!SCENE_TYPES.includes(s.type)) { err(`${at}: unknown type`); return; }
        types.add(s.type);
        if (str(s.narration, `${at} narration`)) {
          const w = words(s.narration);
          total += w;
          if (w < 35) err(`${at} narration too short (${w} words, min 35)`);
          if (w > 100) err(`${at} narration too long (${w} words, max 100)`);
          const bad = s.narration.match(NARRATION_BAD);
          if (bad) err(`${at} narration contains "${bad[0]}" which does not read aloud well`);
          const low = s.narration.toLowerCase();
          for (const b of BANNED) if (low.includes(b)) err(`${at} narration uses banned phrase "${b}"`);
          if (/\b(e\.g\.|i\.e\.|etc\.)/i.test(s.narration)) err(`${at} narration uses an abbreviation (e.g., i.e., etc.); write it out`);
        }
        const h = (max = 60) => str(s.heading, `${at} heading`, 3, max);
        switch (s.type) {
          case 'title':
            keys(s, ['type', 'narration', 'heading', 'sub'], at);
            h(70); str(s.sub, `${at} sub`, 10, 120);
            break;
          case 'bullets':
            keys(s, ['type', 'narration', 'heading', 'items'], at);
            h();
            if (list(s.items, `${at} items`, 2, 5)) s.items.forEach((x, j) => str(x, `${at} item ${j + 1}`, 3, 95));
            break;
          case 'prompt':
            keys(s, ['type', 'narration', 'heading', 'label', 'text', 'notes'], at);
            h(); str(s.label, `${at} label`, 2, 24);
            if (str(s.text, `${at} text`, 20, 620)) {
              if (s.text.split('\n').length > 16) err(`${at} text has more than 16 lines`);
            }
            if (s.notes !== undefined && list(s.notes, `${at} notes`, 1, 3)) s.notes.forEach((x, j) => str(x, `${at} note ${j + 1}`, 3, 80));
            break;
          case 'anatomy':
            keys(s, ['type', 'narration', 'heading', 'parts'], at);
            h();
            if (list(s.parts, `${at} parts`, 2, 6)) {
              let sum = 0;
              s.parts.forEach((p, j) => {
                if (!p || typeof p !== 'object') { err(`${at} part ${j + 1} is not an object`); return; }
                keys(p, ['kind', 'label', 'text'], `${at} part ${j + 1}`);
                if (!PART_KINDS.includes(p.kind)) err(`${at} part ${j + 1}: kind must be one of ${PART_KINDS.join(', ')}`);
                if (p.label !== undefined) str(p.label, `${at} part ${j + 1} label`, 2, 22);
                if (str(p.text, `${at} part ${j + 1} text`, 5, 220)) sum += p.text.length;
              });
              if (sum > 720) err(`${at} parts total ${sum} chars (max 720)`);
            }
            break;
          case 'compare':
            keys(s, ['type', 'narration', 'heading', 'left', 'right', 'verdict'], at);
            h();
            for (const side of ['left', 'right']) {
              const c = s[side];
              if (!c || typeof c !== 'object') { err(`${at} ${side} missing`); continue; }
              keys(c, ['label', 'text'], `${at} ${side}`);
              str(c.label, `${at} ${side} label`, 2, 28);
              str(c.text, `${at} ${side} text`, 5, 380);
            }
            if (s.verdict !== undefined) str(s.verdict, `${at} verdict`, 5, 140);
            break;
          case 'steps':
            keys(s, ['type', 'narration', 'heading', 'steps'], at);
            h();
            if (list(s.steps, `${at} steps`, 3, 5)) s.steps.forEach((x, j) => {
              if (!x || typeof x !== 'object') { err(`${at} step ${j + 1} is not an object`); return; }
              keys(x, ['title', 'text'], `${at} step ${j + 1}`);
              str(x.title, `${at} step ${j + 1} title`, 2, 36);
              str(x.text, `${at} step ${j + 1} text`, 5, 110);
            });
            break;
          case 'diagram':
            keys(s, ['type', 'narration', 'heading', 'layout', 'nodes', 'caption'], at);
            h();
            if (!LAYOUTS.includes(s.layout)) err(`${at}: layout must be one of ${LAYOUTS.join(', ')}`);
            if (list(s.nodes, `${at} nodes`, 3, 6)) s.nodes.forEach((x, j) => {
              if (!x || typeof x !== 'object') { err(`${at} node ${j + 1} is not an object`); return; }
              keys(x, ['label', 'sub'], `${at} node ${j + 1}`);
              str(x.label, `${at} node ${j + 1} label`, 2, 30);
              if (x.sub !== undefined) str(x.sub, `${at} node ${j + 1} sub`, 2, 70);
            });
            if (s.caption !== undefined) str(s.caption, `${at} caption`, 5, 120);
            break;
          case 'chat':
            keys(s, ['type', 'narration', 'heading', 'turns'], at);
            h();
            if (list(s.turns, `${at} turns`, 2, 5)) {
              let sum = 0;
              s.turns.forEach((x, j) => {
                if (!x || typeof x !== 'object') { err(`${at} turn ${j + 1} is not an object`); return; }
                keys(x, ['role', 'text'], `${at} turn ${j + 1}`);
                if (!CHAT_ROLES.includes(x.role)) err(`${at} turn ${j + 1}: role must be one of ${CHAT_ROLES.join(', ')}`);
                if (str(x.text, `${at} turn ${j + 1} text`, 2, 260)) sum += x.text.length;
              });
              if (sum > 800) err(`${at} turns total ${sum} chars (max 800)`);
            }
            break;
          case 'table':
            keys(s, ['type', 'narration', 'heading', 'columns', 'rows'], at);
            h();
            if (list(s.columns, `${at} columns`, 2, 4)) s.columns.forEach((x, j) => str(x, `${at} column ${j + 1}`, 1, 24));
            if (list(s.rows, `${at} rows`, 2, 5)) s.rows.forEach((r, j) => {
              if (!Array.isArray(r) || !Array.isArray(s.columns) || r.length !== s.columns.length) { err(`${at} row ${j + 1} must have one cell per column`); return; }
              r.forEach((x, k) => str(x, `${at} row ${j + 1} cell ${k + 1}`, 1, 70));
            });
            break;
          case 'bigidea':
            keys(s, ['type', 'narration', 'text', 'sub'], at);
            str(s.text, `${at} text`, 10, 150);
            if (s.sub !== undefined) str(s.sub, `${at} sub`, 5, 120);
            break;
          case 'recap':
            keys(s, ['type', 'narration', 'heading', 'items'], at);
            if (s.heading !== undefined) h();
            if (list(s.items, `${at} items`, 3, 4)) s.items.forEach((x, j) => str(x, `${at} item ${j + 1}`, 3, 100));
            break;
        }
      });
      if (L.scenes[0] && L.scenes[0].type !== 'title') err('first scene must be type "title"');
      if (L.scenes.at(-1) && L.scenes.at(-1).type !== 'recap') err('last scene must be type "recap"');
      if (types.size < 4) err(`uses only ${types.size} scene types; needs at least 4 different ones`);
      if (!CONCRETE.some((t) => types.has(t))) err('needs at least one concrete example scene (prompt, anatomy, compare or chat)');
      if (total < 320) err(`total narration ${total} words (min 320)`);
      if (total > 580) err(`total narration ${total} words (max 580)`);
    }

    if (list(L.takeaways, 'takeaways', 3, 4)) L.takeaways.forEach((x, j) => str(x, `takeaway ${j + 1}`, 10, 150));

    if (L.template !== undefined) {
      templates++;
      if (!L.template || typeof L.template !== 'object') err('template must be an object');
      else {
        keys(L.template, ['title', 'body'], 'template');
        str(L.template.title, 'template title', 3, 60);
        if (str(L.template.body, 'template body', 80, 1200) && !/\[[A-Z][A-Z0-9 ,/'-]*\]/.test(L.template.body)) {
          warn('template body has no [BRACKETED] placeholder');
        }
      }
    }

    if (!L.exercise || typeof L.exercise !== 'object') err('exercise missing');
    else {
      keys(L.exercise, ['task', 'starter', 'checklist'], 'exercise');
      str(L.exercise.task, 'exercise task', 80, 520);
      if (L.exercise.starter !== undefined) str(L.exercise.starter, 'exercise starter', 10, 700);
      if (list(L.exercise.checklist, 'exercise checklist', 3, 5)) L.exercise.checklist.forEach((x, j) => str(x, `checklist item ${j + 1}`, 8, 150));
    }

    if (list(L.quiz, 'quiz', 3, 3)) L.quiz.forEach((q, j) => {
      const at = `quiz ${j + 1}`;
      if (!q || typeof q !== 'object') { err(`${at} is not an object`); return; }
      keys(q, ['q', 'options', 'answer', 'why'], at);
      str(q.q, `${at} q`, 15, 240);
      if (list(q.options, `${at} options`, 4, 4)) {
        q.options.forEach((x, k) => str(x, `${at} option ${k + 1}`, 1, 150));
        if (new Set(q.options).size !== q.options.length) err(`${at} has duplicate options`);
        const lens = q.options.map((x) => String(x).length);
        const correct = lens[q.answer];
        const others = lens.filter((_, k) => k !== q.answer);
        if (correct > Math.max(...others) * 1.6 && correct > 60) warn(`${at}: the correct option is much longer than the others, which gives it away`);
      }
      if (!Number.isInteger(q.answer) || q.answer < 0 || q.answer > 3) err(`${at} answer must be an integer 0-3`);
      else answerPositions.push(q.answer);
      str(q.why, `${at} why`, 20, 340);
    });
  }

  if (present >= 4) {
    const counts = [0, 1, 2, 3].map((i) => answerPositions.filter((a) => a === i).length);
    const max = Math.max(...counts);
    if (max > answerPositions.length * 0.45) {
      errors++;
      console.log(`ERROR ${mod.id}: correct answers sit at one position too often (${counts.join('/')} for positions 0/1/2/3). Spread them out.`);
    }
    if (templates < Math.ceil(present * 0.6)) {
      errors++;
      console.log(`ERROR ${mod.id}: only ${templates} of ${present} lessons have a template; at least 60% need one`);
    }
  }
}

for (const mod of curriculum.modules) {
  if (only && mod.id !== only) continue;
  check(mod);
}
console.log(`\n${checked} lesson file(s) checked, ${missing} not written yet, ${errors} error(s), ${warnings} warning(s).`);
process.exit(errors ? 1 : 0);
