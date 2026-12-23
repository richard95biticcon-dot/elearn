// Loads content files once and keeps them.
import { store } from './store.js';

const kept = new Map();
export function load(path) {
  if (!kept.has(path)) {
    kept.set(path, fetch(path).then((r) => { if (!r.ok) throw new Error(`Couldn\u2019t load ${path}`); return r.json(); }));
    kept.get(path).catch(() => kept.delete(path));
  }
  return kept.get(path);
}
export const index = () => load('content/index.json');
export const catalog = () => load('content/catalog.json');

export async function mission(id) {
  if (id.startsWith('own-')) {
    const own = store.get().own.find((o) => o.id === id);
    if (!own) throw new Error('That simulator isn\u2019t in this browser.');
    return { mission: own.mission, desk: own.desk };
  }
  const m = await load(`content/${/^level\d-/.test(id) ? 'checkrides' : 'missions'}/${id}.json`);
  return { mission: m, desk: await load(`content/desks/${m.desk}.json`) };
}
