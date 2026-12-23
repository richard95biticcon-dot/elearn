// A whole site in a temporary folder, with a stand-in for Stripe, a stand-in
// for Claude and a stand-in mail hook. Nothing here talks to the internet.

import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from '../server/app.js';
import { claude } from '../server/claude.js';
import { openStore } from '../server/db.js';
import { mailer } from '../server/mail.js';
import { payments } from '../server/pay.js';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const HOOK = 'whsec_test';

// The real desks, with one written mission standing in for the exam scenarios,
// so these tests don't depend on what the exams say.
function site() {
  const root = mkdtempSync(join(tmpdir(), 'checkride-'));
  for (const x of ['index.html', 'content', 'assets/js', 'assets/css']) cpSync(join(ROOT, x), join(root, x), { recursive: true });
  const exam = JSON.parse(readFileSync(join(ROOT, 'content/missions/support-reach.json'), 'utf8'));
  exam.oral = Array.from({ length: 5 }, (_, i) => ({ q: `Question ${i + 1}?`, good: ['point one', 'point two', 'point three'] }));
  const desk = JSON.parse(readFileSync(join(ROOT, 'content/desks/support.json'), 'utf8'));
  mkdirSync(join(root, 'content/checkrides'), { recursive: true });
  for (const id of ['level1-hotel', 'level2-claims', 'level3-grants']) {
    const name = id.replace(/^level\d-/, '');
    writeFileSync(join(root, 'content/checkrides', `${id}.json`), JSON.stringify({ ...exam, id, desk: name }));
    writeFileSync(join(root, 'content/desks', `${name}.json`), JSON.stringify({ ...desk, id: name }));
  }
  mkdirSync(join(root, 'assets/audio/x'), { recursive: true });
  for (const f of ['support-reach', 'support-sources', 'level1-hotel', 'level1-hotel-oral']) writeFileSync(join(root, 'assets/audio/x', `${f}.mp3`), 'sound');
  mkdirSync(join(root, 'data')); writeFileSync(join(root, 'data/secret.json'), '{}');
  mkdirSync(join(root, 'server')); writeFileSync(join(root, 'server/secret.js'), '');
  return { root, exam };
}

const listen = (handler) => new Promise((done) => { const s = createServer(handler); s.listen(0, '127.0.0.1', () => done({ s, url: `http://127.0.0.1:${s.address().port}` })); });

export async function start({ ai = true, card = true, mail: withMail = true, ...options } = {}) {
  const { root, exam } = site();
  const seen = { checkouts: [], asked: [], mail: [] };
  const stripe = await listen((req, res) => {
    let raw = ''; req.on('data', (c) => { raw += c; }); req.on('end', () => {
      const body = Object.fromEntries(new URLSearchParams(raw));
      seen.checkouts.push({ auth: req.headers.authorization, path: req.url, body });
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ id: `cs_${seen.checkouts.length}`, url: `https://checkout.stripe.test/${seen.checkouts.length}` }));
    });
  });
  const hook = await listen((req, res) => { let raw = ''; req.on('data', (c) => { raw += c; }); req.on('end', () => { seen.mail.push(JSON.parse(raw)); res.end('ok'); }); });

  // Marks every point as covered unless the answer says otherwise.
  const say = (text) => ({ content: [{ type: 'text', text }], stop_reason: 'end_turn' });
  const model = { reply: (r) => {
    const last = r.messages.at(-1).content;
    if (typeof last === 'string' && last.includes('You are an examiner')) {
      const answer = last.match(/<answer>\n([\s\S]*)\n<\/answer>/)[1];
      const n = /\bthin\b/.test(answer) && !/Follow-up/.test(answer) ? 1 : 3;
      return say(`Here you go: {"covered":[${[0, 1, 2].map((i) => i < n).join(',')}],"note":"A note.","followup":"${n < 3 ? 'And then what?' : ''}"}`);
    }
    return say('Hello from the stand-in.');
  } };
  const create = async (request) => { seen.asked.push(request); const out = model.reply(request); if (out instanceof Error) throw out; return out; };
  const client = { messages: { create }, beta: { messages: { create } }, models: { list: async () => ({ data: [{ id: 'model-from-the-list' }] }) } };

  const store = openStore(join(root, 'data/test.db'));
  const app = createApp({
    root, store, publicUrl: '',
    pay: payments({ key: card ? 'sk_test' : '', webhookSecret: card ? HOOK : '', base: stripe.url }),
    claude: claude({ client: ai ? client : null, model: 'the-model' }),
    mail: mailer({ hook: withMail ? hook.url : '', owner: 'owner@example.com', url: 'https://school.example' }),
    ...options,
  });
  const web = await listen(app);

  // One visitor with their own cookie.
  const visitor = () => {
    let cookie = '';
    const go = async (method, path, body, headers = {}) => {
      const res = await fetch(web.url + path, { method, redirect: 'manual', headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
      const set = res.headers.get('set-cookie'); if (set) cookie = set.split(';')[0];
      const type = res.headers.get('content-type') || '';
      const text = await res.text();
      return { status: res.status, headers: res.headers, data: text && type.includes('json') ? JSON.parse(text) : text };
    };
    return {
      get: (p, h) => go('GET', p, undefined, h), post: (p, b = {}, h) => go('POST', p, b, h), put: (p, b, h) => go('PUT', p, b, h), del: (p, b = {}, h) => go('DELETE', p, b, h),
      async join(name, email = `${name.toLowerCase().replace(/\W/g, '')}@example.com`) { const r = await go('POST', '/api/join', { name, email, password: 'a long enough password' }); if (r.status !== 200) throw new Error(r.data.error); this.id = r.data.user.id; return this; },
    };
  };
  const owner = async () => { await store.people.create({ email: 'owner@example.com', name: 'Owner', password: 'the owner password', owner: true }); const v = visitor(); await v.post('/api/login', { email: 'owner@example.com', password: 'the owner password' }); return v; };
  const stripeSays = (event, { secret = HOOK, at = Math.floor(Date.now() / 1000) } = {}) => { const raw = JSON.stringify(event); const v1 = createHmac('sha256', secret).update(`${at}.${raw}`).digest('hex'); return visitor().post('/api/webhooks/stripe', raw, { 'stripe-signature': `t=${at},v1=${v1}` }); };

  return {
    url: web.url, root, exam, store, seen, model, visitor, owner, stripeSays,
    async stop() { for (const x of [web, stripe, hook]) { x.s.closeAllConnections(); await new Promise((r) => x.s.close(r)); } store.close(); rmSync(root, { recursive: true, force: true }); },
  };
}
// The same site as plain files, the way a published page or a static host serves it.
export async function plain() {
  const { root, exam } = site();
  const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', mp3: 'audio/mpeg' };
  const web = await listen((req, res) => {
    const file = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\//, '') || 'index.html';
    const from = [join(root, file), join(ROOT, file)].find((f) => /^(index\.html|assets|content)/.test(file) && !file.includes('..') && existsSync(f) && statSync(f).isFile());
    if (!from) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': TYPES[file.split('.').at(-1)] || 'application/octet-stream' }).end(readFileSync(from));
  });
  return { url: web.url, root, exam, async stop() { web.s.closeAllConnections(); await new Promise((r) => web.s.close(r)); rmSync(root, { recursive: true, force: true }); } };
}
export const until = async (fn, ms = 2000) => { const end = Date.now() + ms; while (Date.now() < end) { if (fn()) return true; await new Promise((r) => setTimeout(r, 15)); } return false; };
