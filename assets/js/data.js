// Course data. The catalog (outline) loads once at start; lesson files and the
// larger indexes load on demand and are cached for the session.

const cache = new Map();

async function getJson(path) {
  if (!cache.has(path)) {
    cache.set(path, fetch(path).then((r) => {
      if (!r.ok) throw new Error(`Could not load ${path} (${r.status})`);
      return r.json();
    }).catch((e) => {
      cache.delete(path);
      throw e;
    }));
  }
  return cache.get(path);
}

export let catalog = null;
const lessonIndex = new Map();
const moduleIndex = new Map();
const stageIndex = new Map();
export let order = []; // every lesson id in course order

export async function loadCatalog() {
  catalog = await getJson('content/catalog.json');
  order = [];
  catalog.stages.forEach((s, i) => stageIndex.set(s.id, { ...s, n: i + 1 }));
  for (const m of catalog.modules) {
    moduleIndex.set(m.id, m);
    for (const l of m.lessons) {
      lessonIndex.set(l.id, { ...l, module: m.id, stage: m.stage });
      order.push(l.id);
    }
  }
  return catalog;
}

export const lessonMeta = (id) => lessonIndex.get(id) || null;
export const moduleMeta = (id) => moduleIndex.get(id) || null;
export const stageMeta = (id) => stageIndex.get(id) || null;
export const stageModules = (stageId) => catalog.modules.filter((m) => m.stage === stageId);
export const stageLessonIds = (stageId) => stageModules(stageId).flatMap((m) => m.lessons.map((l) => l.id));
export const moduleLessonIds = (moduleId) => (moduleMeta(moduleId)?.lessons || []).map((l) => l.id);

export function neighbors(id) {
  const i = order.indexOf(id);
  return { prev: i > 0 ? order[i - 1] : null, next: i >= 0 && i < order.length - 1 ? order[i + 1] : null };
}

// Lessons ship bundled per module (content/modules/m04.json), built from the
// per-lesson source files by tools/build-catalog.mjs.
export async function getLesson(id) {
  const bundle = await getJson(`content/modules/${id.slice(0, 3)}.json`);
  if (!bundle[id]) throw new Error(`Lesson ${id} is missing from its module file`);
  return bundle[id];
}
export const getLibrary = () => getJson('content/library.json');
export const getGlossary = () => getJson('content/glossary.json');
export const getQuizbank = () => getJson('content/quizbank.json');
export const getPlacement = () => getJson('content/placement.json');

export const lessonCode = (meta) => `${meta.module.slice(1)}.${String(meta.n).padStart(2, '0')}`;
