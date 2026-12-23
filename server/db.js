// Everything the server remembers, in one SQLite file. No other database to run.

import { DatabaseSync } from 'node:sqlite';
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, scrypt, sign, timingSafeEqual, verify } from 'node:crypto';
import { promisify } from 'node:util';

const hashPassword = promisify(scrypt);
const sha = (s) => createHash('sha256').update(s).digest('hex');
export const newId = (n = 12) => randomBytes(n).toString('base64url');
const DAY = 86400000;

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pass TEXT NOT NULL, owner INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (hash TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, ends INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS resets (hash TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, ends INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS progress (user TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, data TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS enrolments (user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, product TEXT NOT NULL, state TEXT NOT NULL, cohort TEXT, ref TEXT, at INTEGER NOT NULL, PRIMARY KEY (user, product));
CREATE TABLE IF NOT EXISTS attempts (user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, cert TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (user, cert));
CREATE TABLE IF NOT EXISTS rides (id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, cert TEXT NOT NULL, state TEXT NOT NULL, at INTEGER NOT NULL, doc TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS certificates (id TEXT PRIMARY KEY, user TEXT REFERENCES users(id) ON DELETE SET NULL, cert TEXT NOT NULL, name TEXT NOT NULL, at INTEGER NOT NULL, doc TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS briefs (id TEXT PRIMARY KEY, name TEXT, email TEXT, text TEXT NOT NULL, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, at INTEGER NOT NULL);
`;

export function openStore(file) {
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const kept = new Map();
  const q = (sql) => { if (!kept.has(sql)) kept.set(sql, db.prepare(sql)); return kept.get(sql); };
  const one = (sql, ...a) => q(sql).get(...a);
  const all = (sql, ...a) => q(sql).all(...a);
  const run = (sql, ...a) => q(sql).run(...a);
  const together = (fn) => { db.exec('BEGIN IMMEDIATE'); try { const out = fn(); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; } };

  // ---- people ----
  const seal = async (password) => { const salt = randomBytes(16); const key = await hashPassword(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 }); return `${salt.toString('base64')}.${key.toString('base64')}`; };
  const same = async (password, kept_) => { const [salt, key] = kept_.split('.').map((x) => Buffer.from(x, 'base64')); const got = await hashPassword(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 96 * 1024 * 1024 }); return timingSafeEqual(got, key); };
  let nobody; // compared against when the email is unknown, so both answers take as long

  const people = {
    byId: (id) => one('SELECT * FROM users WHERE id = ?', id),
    all: () => all('SELECT * FROM users ORDER BY at DESC'),
    byEmail: (email) => one('SELECT * FROM users WHERE email = ?', email),
    async create({ email, name, password, owner = false }) {
      const id = newId();
      const pass = await seal(password);
      run('INSERT INTO users (id, email, name, pass, owner, at) VALUES (?, ?, ?, ?, ?, ?)', id, email, name, pass, owner ? 1 : 0, Date.now());
      return people.byId(id);
    },
    async check(email, password) {
      const u = people.byEmail(email);
      nobody ||= await seal(newId());
      const ok = await same(password, u?.pass || nobody);
      return u && ok ? u : null;
    },
    async setPassword(id, password) { const pass = await seal(password); together(() => { run('UPDATE users SET pass = ? WHERE id = ?', pass, id); run('DELETE FROM sessions WHERE user = ?', id); }); },
    remove: (id) => run('DELETE FROM users WHERE id = ?', id),
    signIn(user) { const token = newId(32); run('INSERT INTO sessions (hash, user, ends) VALUES (?, ?, ?)', sha(token), user, Date.now() + 30 * DAY); run('DELETE FROM sessions WHERE ends < ?', Date.now()); return token; },
    fromToken(token) { const s = token && one('SELECT * FROM sessions WHERE hash = ? AND ends > ?', sha(token), Date.now()); return s ? people.byId(s.user) : null; },
    signOut: (token) => run('DELETE FROM sessions WHERE hash = ?', sha(token || '')),
    resetLink(user) { const token = newId(32); run('INSERT INTO resets (hash, user, ends) VALUES (?, ?, ?)', sha(token), user, Date.now() + DAY); return token; },
    useReset(token) { const r = one('SELECT * FROM resets WHERE hash = ? AND ends > ?', sha(token || ''), Date.now()); if (r) run('DELETE FROM resets WHERE user = ?', r.user); return r?.user || null; },
  };

  // ---- what people have bought ----
  const places = {
    of: (user) => all('SELECT * FROM enrolments WHERE user = ?', user),
    attempts: (user) => Object.fromEntries(all('SELECT cert, n FROM attempts WHERE user = ? AND n > 0', user).map((r) => [r.cert, r.n])),
    ask(user, product, cohort) { run("INSERT INTO enrolments (user, product, state, cohort, at) VALUES (?, ?, 'asked', ?, ?) ON CONFLICT (user, product) DO UPDATE SET cohort = excluded.cohort, at = excluded.at", user, product, cohort || null, Date.now()); return one('SELECT state FROM enrolments WHERE user = ? AND product = ?', user, product).state; },
    cancel: (user, product) => run("DELETE FROM enrolments WHERE user = ? AND product = ? AND state = 'asked'", user, product),
    // One payment or one owner's click opens the programme, and one exam attempt
    // where the programme is, or includes, a certification.
    give(user, product, { cohort = null, ref = null } = {}) {
      together(() => {
        run("INSERT INTO enrolments (user, product, state, cohort, ref, at) VALUES (?, ?, 'in', ?, ?, ?) ON CONFLICT (user, product) DO UPDATE SET state = 'in', cohort = COALESCE(excluded.cohort, cohort), ref = COALESCE(excluded.ref, ref), at = excluded.at", user, product.id, cohort, ref, Date.now());
        const cert = product.type === 'certification' ? product.id : product.cert;
        if (cert) run('INSERT INTO attempts (user, cert, n) VALUES (?, ?, 1) ON CONFLICT (user, cert) DO UPDATE SET n = n + 1', user, cert);
      });
    },
    takeBack(ref, product) { const e = one('SELECT * FROM enrolments WHERE ref = ?', ref); if (!e) return; const p = product(e.product); const cert = p?.type === 'certification' ? p.id : p?.cert; together(() => { run("UPDATE enrolments SET state = 'refunded' WHERE ref = ?", ref); if (cert) run('UPDATE attempts SET n = MAX(0, n - 1) WHERE user = ? AND cert = ?', e.user, cert); }); },
    spend(user, cert) { return run('UPDATE attempts SET n = n - 1 WHERE user = ? AND cert = ? AND n > 0', user, cert).changes > 0; },
    everyone: () => all('SELECT u.id, u.name, u.email, e.product, e.state, e.cohort, e.at FROM users u JOIN enrolments e ON e.user = u.id ORDER BY e.at DESC'),
  };

  const json = (row) => (row ? JSON.parse(row.doc) : null);
  const rides = {
    get: (id) => json(one('SELECT * FROM rides WHERE id = ?', id)),
    latest: (user, cert) => json(one('SELECT * FROM rides WHERE user = ? AND cert = ? ORDER BY at DESC, rowid DESC', user, cert)),
    waiting: () => all("SELECT * FROM rides WHERE state = 'marking' ORDER BY at").map(json),
    save(r) { run('INSERT INTO rides (id, user, cert, state, at, doc) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO UPDATE SET state = excluded.state, doc = excluded.doc', r.id, r.user, r.cert, r.state, r.began, JSON.stringify(r)); return r; },
  };

  const certificates = {
    get: (id) => { const c = one('SELECT * FROM certificates WHERE id = ?', id); return c ? { ...c, doc: JSON.parse(c.doc) } : null; },
    list: () => all('SELECT id, cert, name, at FROM certificates ORDER BY at DESC'),
    of: (user) => all('SELECT id, cert, name, at FROM certificates WHERE user = ? ORDER BY at DESC', user),
    add: (user, c) => run('INSERT INTO certificates (id, user, cert, name, at, doc) VALUES (?, ?, ?, ?, ?, ?)', c.id, user, c.cert, c.name, c.at, JSON.stringify(c)),
  };

  const settings = {
    get: (key, or = null) => { const r = one('SELECT value FROM settings WHERE key = ?', key); return r ? JSON.parse(r.value) : or; },
    set: (key, value) => run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value)),
  };

  // ---- signing ----
  // Made on first start and kept with the data. Lose it and old certificates
  // can still be replayed, but no longer carry a checkable signature.
  if (!settings.get('signing')) { const { privateKey } = generateKeyPairSync('ed25519'); settings.set('signing', privateKey.export({ type: 'pkcs8', format: 'pem' })); }
  const key = createPrivateKey(settings.get('signing'));
  const pub = createPublicKey(key);
  const flat = (c) => { const { signed, ...rest } = c; return Buffer.from(JSON.stringify(Object.keys(rest).sort().map((k) => [k, rest[k]]))); };
  const seals = {
    sign: (c) => ({ ...c, signed: sign(null, flat(c), key).toString('base64url') }),
    ok: (c) => { try { return verify(null, flat(c), pub, Buffer.from(c.signed || '', 'base64url')); } catch { return false; } },
    publicKey: () => pub.export({ type: 'spki', format: 'pem' }),
  };

  return {
    people, places, rides, certificates, settings, seals,
    progress: {
      get: (user) => { const r = one('SELECT data FROM progress WHERE user = ?', user); return r ? JSON.parse(r.data) : null; },
      set: (user, data) => run('INSERT INTO progress (user, data, at) VALUES (?, ?, ?) ON CONFLICT (user) DO UPDATE SET data = excluded.data, at = excluded.at', user, JSON.stringify(data), Date.now()),
    },
    briefs: { add: (b) => run('INSERT INTO briefs (id, name, email, text, at) VALUES (?, ?, ?, ?, ?)', newId(), b.name || '', b.email || '', b.text, Date.now()), list: () => all('SELECT * FROM briefs ORDER BY at DESC') },
    seenPayment(id) { return run('INSERT OR IGNORE INTO payments (id, at) VALUES (?, ?)', id, Date.now()).changes === 0; },
    close: () => db.close(),
  };
}
