// A small, safe expression language for conditions in mission files, such as
//   refund == 'auto' && cap < stake && !policy
// No eval: the page runs under a strict content policy, and missions can be
// written by a model at run time, so expressions are parsed, never executed.

const cache = new Map();

function lex(src) {
  const out = [];
  const re = /\s*(?:(\d+(?:\.\d+)?)|'([^']*)'|([A-Za-z_][\w.]*)|(==|!=|<=|>=|&&|\|\||[<>!()+\-*]))/y;
  let at = 0;
  while (at < src.length) {
    re.lastIndex = at;
    const m = re.exec(src);
    if (!m) {
      if (/^\s*$/.test(src.slice(at))) break;
      throw new Error(`Cannot read "${src.slice(at, at + 12)}" in "${src}"`);
    }
    at = re.lastIndex;
    if (m[1] !== undefined) out.push({ t: 'num', v: Number(m[1]) });
    else if (m[2] !== undefined) out.push({ t: 'str', v: m[2] });
    else if (m[3] !== undefined) out.push({ t: 'id', v: m[3] });
    else out.push({ t: 'op', v: m[4] });
  }
  return out;
}

const LEVELS = [['||'], ['&&'], ['==', '!='], ['<', '<=', '>', '>='], ['+', '-'], ['*']];

function parse(src) {
  const toks = lex(src);
  let i = 0;
  const peek = (v) => toks[i] && toks[i].t === 'op' && toks[i].v === v;
  function unary() {
    if (peek('!')) { i++; return { op: '!', a: unary() }; }
    if (peek('-')) { i++; return { op: 'neg', a: unary() }; }
    if (peek('(')) {
      i++;
      const e = level(0);
      if (!peek(')')) throw new Error(`Missing ) in "${src}"`);
      i++;
      return e;
    }
    const t = toks[i++];
    if (!t || t.t === 'op') throw new Error(`Unexpected ${t ? t.v : 'end'} in "${src}"`);
    if (t.t === 'id') {
      if (t.v === 'true') return { lit: true };
      if (t.v === 'false') return { lit: false };
      return { id: t.v };
    }
    return { lit: t.v };
  }
  function level(n) {
    if (n === LEVELS.length) return unary();
    let a = level(n + 1);
    while (toks[i] && toks[i].t === 'op' && LEVELS[n].includes(toks[i].v)) {
      const op = toks[i++].v;
      a = { op, a, b: level(n + 1) };
    }
    return a;
  }
  const tree = level(0);
  if (i < toks.length) throw new Error(`Extra "${toks[i].v}" in "${src}"`);
  return tree;
}

export function compile(src) {
  if (!cache.has(src)) cache.set(src, parse(src));
  return cache.get(src);
}

function run(n, env) {
  if ('lit' in n) return n.lit;
  if ('id' in n) {
    if (!(n.id in env)) throw new Error(`Unknown name "${n.id}"`);
    return env[n.id];
  }
  if (n.op === '!') return !run(n.a, env);
  if (n.op === 'neg') return -run(n.a, env);
  if (n.op === '&&') return Boolean(run(n.a, env)) && Boolean(run(n.b, env));
  if (n.op === '||') return Boolean(run(n.a, env)) || Boolean(run(n.b, env));
  const a = run(n.a, env);
  const b = run(n.b, env);
  switch (n.op) {
    case '==': return a === b;
    case '!=': return a !== b;
    case '<': return a < b;
    case '<=': return a <= b;
    case '>': return a > b;
    case '>=': return a >= b;
    case '+': return a + b;
    case '-': return a - b;
    default: return a * b;
  }
}

export const test = (src, env) => (src === undefined || src === '' ? true : Boolean(run(compile(src), env)));

export function names(src) {
  const found = new Set();
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if ('id' in n) found.add(n.id);
    walk(n.a);
    walk(n.b);
  })(compile(src));
  return [...found];
}
