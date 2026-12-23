// node server/index.js   (or: npm start)

import { createServer } from 'node:http';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';
import { claude } from './claude.js';
import { openStore } from './db.js';
import { mailer } from './mail.js';
import { payments } from './pay.js';

const env = process.env;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const data = resolve(env.DATA_DIR || join(root, 'data'));
mkdirSync(data, { recursive: true });

const store = openStore(join(data, 'checkride.db'));
const ai = claude({ key: env.ANTHROPIC_API_KEY, model: env.CLAUDE_MODEL, fallbacks: env.CLAUDE_FALLBACKS !== 'off' });
const url = (env.PUBLIC_URL || '').replace(/\/$/, '');
const mail = mailer({ hook: env.MAIL_HOOK, secret: env.MAIL_HOOK_SECRET, owner: env.OWNER_EMAIL, url });
const pay = payments({ key: env.STRIPE_SECRET_KEY, webhookSecret: env.STRIPE_WEBHOOK_SECRET, currency: env.CURRENCY || 'usd' });

if (env.OWNER_EMAIL && env.OWNER_PASSWORD) {
  const email = env.OWNER_EMAIL.trim().toLowerCase();
  if (!store.people.byEmail(email)) {
    if (env.OWNER_PASSWORD.length < 10) { console.error('OWNER_PASSWORD needs at least ten characters.'); process.exit(1); }
    await store.people.create({ email, name: env.OWNER_NAME || 'Owner', password: env.OWNER_PASSWORD, owner: true });
    console.log('Made the owner\u2019s account. You can take OWNER_PASSWORD out of the settings now.');
  }
}

const app = createApp({ root, store, pay, claude: ai, mail, publicUrl: url, open: env.OPEN_ACCESS === '1', trustProxy: env.TRUST_PROXY === '1', aiPerHour: Number(env.AI_PER_HOUR) || 60 });
const server = createServer(app);
server.requestTimeout = 330000;
server.listen(Number(env.PORT) || 8080, env.HOST || '0.0.0.0', () => {
  console.log(`Checkride is on port ${server.address().port}. Claude: ${ai.on ? 'on' : 'off'}. Card payments: ${pay.on ? 'on' : 'off'}.`);
});
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { server.close(() => { store.close(); process.exit(0); }); setTimeout(() => process.exit(0), 4000).unref(); });
