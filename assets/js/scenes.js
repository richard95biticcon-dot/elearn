// Turns one scene of a lesson into the slide shown on the player stage.
// Elements that appear over time carry data-r="1", "2", ... in reveal order;
// the player switches them on as the narration progresses.

import { h, icon, promptText } from './ui.js';

export const KIND_LABELS = {
  role: 'Role', goal: 'Goal', context: 'Context', input: 'Input', task: 'Task', steps: 'Steps',
  examples: 'Examples', format: 'Format', constraints: 'Constraints', tone: 'Tone', priority: 'Priority', check: 'Check',
};

const ROLE_LABELS = { system: 'System', user: 'You', ai: 'AI', tool: 'Tool' };

function sheet(label, body, extraClass = '') {
  const tone = /output|response|answer|reply|result/i.test(label) ? 'out' : /system/i.test(label) ? 'sys' : 'in';
  return h('div', { class: `sheet sheet-${tone} ${extraClass}` },
    h('div', { class: 'sheet-tab' }, label),
    h('div', { class: 'sheet-body' }, body));
}

function head(scene) {
  return scene.heading ? h('h2', { class: 'sc-heading' }, scene.heading) : null;
}

// Positions n items evenly on an ellipse, starting at the top, as percentages.
function ring(n, rx, ry) {
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return { a, x: 50 + rx * Math.cos(a), y: 50 + ry * Math.sin(a) };
  });
}

function node(n, i, extra = '') {
  return h('div', { class: `dg-node ${extra}`, 'data-r': String(i + 1) },
    h('strong', null, n.label),
    n.sub ? h('span', null, n.sub) : null);
}

function diagram(scene, portrait) {
  const nodes = scene.nodes;
  if (scene.layout === 'stack') {
    return h('div', { class: 'dg dg-stack' }, nodes.map((n, i) => node(n, i, `layer layer-${i}`)));
  }
  if (scene.layout === 'cycle' || scene.layout === 'hub') {
    const hub = scene.layout === 'hub';
    const around = hub ? nodes.slice(1) : nodes;
    const rx = portrait ? 34 : 38;
    const ry = portrait ? 39 : 36;
    const pts = ring(around.length, rx, ry);
    const box = h('div', { class: `dg dg-ring ${hub ? 'dg-hub' : 'dg-cycle'}` });
    const svgNs = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.setAttribute('preserveAspectRatio', 'none');
    svg.setAttribute('class', 'dg-lines');
    svg.setAttribute('aria-hidden', 'true');
    if (hub) {
      for (const p of pts) {
        const line = document.createElementNS(svgNs, 'line');
        line.setAttribute('x1', '50'); line.setAttribute('y1', '50');
        line.setAttribute('x2', String(p.x)); line.setAttribute('y2', String(p.y));
        line.setAttribute('vector-effect', 'non-scaling-stroke');
        svg.append(line);
      }
    } else {
      const el = document.createElementNS(svgNs, 'ellipse');
      el.setAttribute('cx', '50'); el.setAttribute('cy', '50');
      el.setAttribute('rx', String(rx)); el.setAttribute('ry', String(ry));
      el.setAttribute('vector-effect', 'non-scaling-stroke');
      svg.append(el);
    }
    box.append(svg);
    if (!hub) {
      // Arrowheads halfway between neighbours, pointing clockwise.
      const aspect = portrait ? 0.85 : 2.7; // width / height of the ring box
      pts.forEach((p, i) => {
        const mid = p.a + Math.PI / around.length;
        const x = 50 + rx * Math.cos(mid);
        const y = 50 + ry * Math.sin(mid);
        const deg = (Math.atan2(ry * Math.cos(mid), -rx * Math.sin(mid) * aspect) * 180) / Math.PI;
        box.append(h('i', { class: 'dg-arrow', 'data-r': String(((i + 1) % around.length) + 1), style: { left: `${x}%`, top: `${y}%`, transform: `translate(-50%,-50%) rotate(${deg}deg)` } }));
      });
    }
    if (hub) box.append(h('div', { class: 'dg-node dg-center', style: { left: '50%', top: '50%' } }, h('strong', null, nodes[0].label), nodes[0].sub ? h('span', null, nodes[0].sub) : null));
    around.forEach((n, i) => {
      const el = node(n, i);
      el.style.left = `${pts[i].x}%`;
      el.style.top = `${pts[i].y}%`;
      box.append(el);
    });
    return box;
  }
  // flow: up to four nodes in one row; five or six wrap into rows of three
  const many = nodes.length > 4 && !portrait;
  const row = h('div', { class: `dg dg-flow ${many ? 'dg-flow-many' : ''}` });
  nodes.forEach((n, i) => {
    if (i && !(many && i % 3 === 0)) row.append(h('i', { class: 'dg-link', 'data-r': String(i + 1), 'aria-hidden': 'true' }));
    row.append(node(n, i));
  });
  return row;
}

// Every slide is a heading (optional) plus a body that the player scales to fit.
function frame(cls, scene, ...body) {
  return h('div', { class: `sc ${cls}` }, head(scene), h('div', { class: 'sc-fit' }, body));
}

const builders = {
  title(scene, info) {
    return frame('sc-title', {},
      h('p', { class: 'sc-eyebrow' }, `Module ${info.moduleNumber} · ${info.moduleTitle}`),
      h('h2', { class: 'sc-title-heading' }, h('span', null, scene.heading)),
      h('p', { class: 'sc-title-sub', 'data-r': '1' }, scene.sub),
      h('p', { class: 'sc-title-meta' }, `Lesson ${info.lessonNumber} of ${info.lessonCount}`));
  },
  bullets(scene) {
    return frame('sc-bullets', scene,
      h('ul', { class: 'sc-list' }, scene.items.map((t, i) => h('li', { 'data-r': String(i + 1) }, h('i', { 'aria-hidden': 'true' }), h('span', null, t)))));
  },
  prompt(scene) {
    const notes = scene.notes || [];
    const s = sheet(scene.label, h('pre', null, promptText(scene.text)));
    s.dataset.r = '1';
    return frame(`sc-prompt ${notes.length ? 'has-notes' : ''}`, scene,
      h('div', { class: 'sc-prompt-row' }, s,
        notes.length ? h('ul', { class: 'sc-notes' }, notes.map((t, i) => h('li', { 'data-r': String(i + 2) }, t))) : null));
  },
  anatomy(scene) {
    return frame('sc-anatomy', scene,
      h('div', { class: 'sheet sheet-in sheet-anatomy' },
        h('div', { class: 'sheet-tab' }, 'Prompt'),
        h('div', { class: 'sheet-body' }, scene.parts.map((p, i) =>
          h('div', { class: `part kind-${p.kind}`, 'data-r': String(i + 1) },
            h('span', { class: 'part-tag' }, p.label || KIND_LABELS[p.kind] || p.kind),
            h('span', { class: 'part-text' }, promptText(p.text)))))));
  },
  compare(scene) {
    const side = (c, cls, r) => {
      const s = sheet(c.label, h('pre', null, promptText(c.text)), cls);
      s.dataset.r = r;
      return s;
    };
    return frame('sc-compare', scene,
      h('div', { class: 'sc-compare-row' }, side(scene.left, 'cmp-left', '1'), h('i', { class: 'cmp-arrow', 'data-r': '2', 'aria-hidden': 'true' }), side(scene.right, 'cmp-right', '2')),
      scene.verdict ? h('p', { class: 'sc-verdict', 'data-r': '3' }, scene.verdict) : null);
  },
  steps(scene) {
    return frame('sc-steps', scene,
      h('ol', { class: `sc-steplist n${scene.steps.length}` }, scene.steps.map((s, i) =>
        h('li', { 'data-r': String(i + 1) }, h('b', { 'aria-hidden': 'true' }, String(i + 1)), h('div', null, h('strong', null, s.title), h('span', null, s.text))))));
  },
  diagram(scene, info) {
    return frame(`sc-diagram sc-diagram-${scene.layout}`, scene, diagram(scene, info.portrait),
      scene.caption ? h('p', { class: 'sc-caption' }, scene.caption) : null);
  },
  chat(scene) {
    return frame('sc-chat', scene,
      h('div', { class: 'sc-turns' }, scene.turns.map((t, i) =>
        h('div', { class: `turn turn-${t.role}`, 'data-r': String(i + 1) },
          h('span', { class: 'turn-who' }, ROLE_LABELS[t.role] || t.role),
          h('p', null, promptText(t.text))))));
  },
  table(scene) {
    return frame('sc-table', scene,
      h('table', null,
        h('thead', null, h('tr', null, scene.columns.map((c) => h('th', null, c)))),
        h('tbody', null, scene.rows.map((r, i) => h('tr', { 'data-r': String(i + 1) }, r.map((c) => h('td', null, c)))))));
  },
  bigidea(scene) {
    return frame('sc-bigidea', {},
      h('p', { class: 'sc-big' }, h('span', null, scene.text)),
      scene.sub ? h('p', { class: 'sc-big-sub', 'data-r': '1' }, scene.sub) : null);
  },
  recap(scene) {
    return frame('sc-recap', { heading: scene.heading || 'Remember' },
      h('ul', { class: 'sc-checks' }, scene.items.map((t, i) => h('li', { 'data-r': String(i + 1) }, icon('check', 18), h('span', null, t)))));
  },
};

export function renderScene(scene, info) {
  const build = builders[scene.type] || builders.bullets;
  const el = build(scene, info);
  el.dataset.type = scene.type;
  return el;
}

export function revealCount(el) {
  let max = 0;
  for (const n of el.querySelectorAll('[data-r]')) max = Math.max(max, Number(n.dataset.r) || 0);
  return max;
}

// Splits narration into sentences for captions and speech.
export function sentences(text) {
  const out = text.match(/[^.!?]+[.!?]+["')\u201d]*\s*|[^.!?]+$/g) || [text];
  return out.map((s) => s.trim()).filter(Boolean);
}

export const wordCount = (s) => (s.trim().match(/\S+/g) || []).length;
