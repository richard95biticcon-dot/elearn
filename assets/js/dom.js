// Small DOM helpers. Text always goes in as text, never as markup.
const SVG = 'http://www.w3.org/2000/svg';
const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'hidden', 'open', 'muted']);

function put(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false || k === true) continue;
    el.append(k instanceof Node ? k : String(k));
  }
  return el;
}

function set(el, props) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null) continue;
    if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (PROPS.has(k) && k in el) el[k] = v;
    else if (v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  return el;
}

export const h = (tag, props, ...kids) => put(set(document.createElement(tag), props), kids);
export const s = (tag, props, ...kids) => put(set(document.createElementNS(SVG, tag), props), kids);
export const yes = (x) => (x ? 'true' : 'false');
export const $ = (sel, root = document) => root.querySelector(sel);

const ICONS = {
  check: 'M3 8.6l3.2 3.1L13 4.6',
  cross: 'M4 4l8 8M12 4l-8 8',
  arrow: 'M2.5 8h11M9.3 3.8L13.5 8l-4.2 4.2',
  back: 'M13.5 8h-11M6.7 3.8L2.5 8l4.2 4.2',
  down: 'M3.5 6l4.5 4.5L12.5 6',
  person: 'M8 8.2a2.7 2.7 0 1 0 0-5.4 2.7 2.7 0 0 0 0 5.4zM2.8 14c.5-2.7 2.5-4 5.2-4s4.7 1.3 5.2 4',
  read: 'M3 3h7.5l2.5 2.5V13H3zM5.5 7h5M5.5 9.8h5',
  think: 'M4 8h.01M8 8h.01M12 8h.01',
  tool: 'M10.2 2.6a3.2 3.2 0 0 0-3.9 4.1L2.6 10.4a1.5 1.5 0 0 0 0 2.1l.9.9a1.5 1.5 0 0 0 2.1 0l3.7-3.7a3.2 3.2 0 0 0 4.1-3.9L11.5 7.7 8.9 7.1 8.3 4.5z',
  look: 'M7 11.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM10.3 10.3L14 14',
  ask: 'M5.6 6a2.4 2.4 0 1 1 3.6 2.1c-.8.5-1.2.9-1.2 1.9M8 12.7h.01',
  say: 'M2.5 3.5h11v7.5H7l-3 2.5V11H2.5z',
  stop: 'M5.3 2.5h5.4l2.8 2.8v5.4l-2.8 2.8H5.3l-2.8-2.8V5.3z',
  play: 'M5 3.2v9.6L12.8 8z',
  pause: 'M5.2 3.5v9M10.8 3.5v9',
  again: 'M13 8a5 5 0 1 1-1.6-3.7M13 2.5v3h-3',
  sound: 'M2.5 6v4H5l3.5 3V3L5 6zM11 5.8a3 3 0 0 1 0 4.4M12.8 4a5.5 5.5 0 0 1 0 8',
  mic: 'M8 9.8a2 2 0 0 0 2-2V4.2a2 2 0 1 0-4 0v3.6a2 2 0 0 0 2 2zM4 7.7a4 4 0 0 0 8 0M8 11.7v2.3',
  lock: 'M4 7.2h8v6H4zM5.7 7V5a2.3 2.3 0 0 1 4.6 0v2',
  copy: 'M5.5 5.5h7.5V13H5.5zM10.5 5.5V3H3v7.5h2.5',
  save: 'M8 2.5v7.5M4.8 7L8 10.2 11.2 7M3 13h10',
  plus: 'M8 3v10M3 8h10',
  menu: 'M2.5 4.5h11M2.5 8h11M2.5 11.5h11',
  hand: 'M2.5 8h6.5M6.5 5.2L9.3 8l-2.8 2.8M12.5 3v10',
  clock: 'M8 13.5a5.5 5.5 0 1 0 0-11 5.5 5.5 0 0 0 0 11zM8 5v3.2l2.2 1.3',
};
const SOLID = new Set(['play']);

export function icon(name, size = 16) {
  return s('svg', { viewBox: '0 0 16 16', width: size, height: size, 'aria-hidden': 'true', class: 'ic' },
    s('path', { d: ICONS[name] || ICONS.think, fill: SOLID.has(name) ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': name === 'think' ? 2.4 : 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }));
}

export const money = (n) => {
  const v = Math.round(Number(n) * 100) / 100;
  const cents = Math.abs(v) < 100 && v % 1 !== 0;
  return `${v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`;
};
export const pct = (x) => `${Math.floor(x * 100 + 1e-6)}%`;
export const mins = (n) => {
  const m = Math.round(n);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
};
export const plural = (n, one, many = `${one}s`) => `${Number(n).toLocaleString('en-US')} ${n === 1 ? one : many}`;
export const day = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function btn(label, onclick, { kind = '', icon: ic, end, ...rest } = {}) {
  return h('button', { type: 'button', class: `btn ${kind}`, onclick, ...rest }, ic && icon(ic), h('span', null, label), end && icon(end));
}
export function link(label, href, { kind = '', icon: ic, end, ...rest } = {}) {
  return h('a', { class: `btn ${kind}`, href, ...rest }, ic && icon(ic), h('span', null, label), end && icon(end));
}

// One message at a time, bottom of the screen, announced politely.
let toastBox;
export function toast(text) {
  if (!toastBox) { toastBox = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' }); document.body.append(toastBox); }
  toastBox.textContent = text;
  toastBox.classList.add('on');
  clearTimeout(toastBox.t);
  toastBox.t = setTimeout(() => toastBox.classList.remove('on'), 3600);
}

export function dialog(title, body, { wide = false, onclose } = {}) {
  const box = h('dialog', { class: `sheet${wide ? ' wide' : ''}`, 'aria-label': title });
  const close = () => { box.close(); };
  box.append(h('div', { class: 'sheet-head' }, h('h2', null, title), h('button', { type: 'button', class: 'iconbtn', 'aria-label': 'Close', onclick: close }, icon('cross'))),
    h('div', { class: 'sheet-body' }, typeof body === 'function' ? body(close) : body));
  box.addEventListener('close', () => { box.remove(); onclose?.(); });
  box.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  box.addEventListener('click', (e) => { if (e.target === box) close(); });
  document.body.append(box);
  box.showModal();
  return close;
}
