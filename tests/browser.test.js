// The site in a real browser. Needs Playwright, which isn't a dependency:
//   npm install --no-save playwright && npx playwright install chromium
// Without it these tests are skipped.

import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { after, before, describe, test } from 'node:test';
import { plantFaults } from '../assets/js/engine/audit.js';
import { labelFor } from '../assets/js/engine/sim.js';
import { plain, ROOT } from './fixture.js';

const load = () => { for (const from of [import.meta.url, `${execSync('npm root -g').toString().trim()}/`]) { try { return createRequire(from)('playwright'); } catch { /* try the next */ } } return null; };
const playwright = load();
const TOOLS = readFileSync(`${ROOT}/tests/page-tools.js`, 'utf8');
const RULES = JSON.parse(readFileSync(`${ROOT}/tools/capabilities.json`, 'utf8')).db.rules;
const WIDTH = Number(process.env.WIDTH) || 1280; const SCHEME = process.env.SCHEME || 'light';

describe('in a browser', { skip: !playwright && 'Playwright isn\u2019t installed', concurrency: 3 }, () => {
  let site; let browser;
  before(async () => { site = await plain(); browser = await playwright.chromium.launch(); });
  after(async () => { await browser?.close(); await site?.stop(); });

  // One person on one device. `tools: null` is a plain web page.
  async function person({ tools = {}, width = WIDTH } = {}) {
    const context = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: SCHEME, reducedMotion: 'reduce' });
    const errors = [];
    if (tools) { await context.addInitScript(`window.__tools = ${JSON.stringify({ rules: RULES, ...tools })};`); await context.addInitScript(TOOLS); }
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push(m.text()); });
    const go = async (hash, record) => { if (record) await context.addInitScript(`if (!localStorage.getItem('checkride')) localStorage.setItem('checkride', ${JSON.stringify(JSON.stringify(record))});`); await page.goto(`${site.url}/#${hash}`); await page.locator('h1').first().waitFor(); await page.waitForTimeout(150); };
    const log = () => page.evaluate(() => window.__log);
    const fine = async () => {
      assert.deepEqual(errors, []);
      if (tools) assert.deepEqual((await log()).wrong, []);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      assert.ok(over <= 0, `scrolls sideways by ${over}`);
    };
    const button = (name, exact = false) => page.getByRole('button', { name, exact });
    return { page, context, go, log, fine, button, docs: () => page.evaluate(() => window.__docs()), record: () => page.evaluate(() => JSON.parse(localStorage.getItem('checkride'))), done: () => context.close() };
  }
  const solved = () => { const m = JSON.parse(readFileSync(`${ROOT}/content/missions/support-reach.json`, 'utf8')); return m.solution; };
  const at = (stage, more = {}) => ({ v: 1, at: 1, missions: { 'support-reach': { stage, seen: true, ready: true, runs: [{ at: 1 }], at: 1, config: solved(), ...more } } });

  test('asking the instructor: answered, read aloud, and it can be stopped', async () => {
    const p = await person({ tools: { talk: 4000 } });
    await p.go('mission-support-reach-learn', at('learn'));
    const box = p.page.locator('.askbar textarea');
    await box.fill('Why not just tell it never to refund over $150?'); await p.button('Ask', true).click();
    await p.page.getByText('It\u2019s the only thing that can say no every time.').waitFor();
    await p.button('Stop reading this').waitFor();
    const { asked, spoke } = await p.log();
    assert.match(asked[0].text, /You are Sierra/); assert.match(asked[0].text, /user: Why not just tell it/); assert.equal(asked[0].tier, 'default');
    assert.equal(spoke.length, 1); assert.equal(spoke[0].lines.length, 2, 'one line for each paragraph');
    await p.button('Stop reading this').click();
    await p.button('Read this aloud').waitFor();
    await p.fine(); await p.done();
  });

  test('talking fills the box without losing what was typed', async () => {
    const p = await person();
    await p.go('mission-support-reach-learn', at('learn'));
    const box = p.page.locator('.askbar textarea');
    await box.fill('I think'); await p.button('Answer by voice').click();
    await p.button('Stop listening').waitFor(); await p.page.waitForTimeout(450);
    assert.equal(await box.inputValue(), 'I think the limit belongs in the tool because it can refuse.');
    await p.button('Stop listening').click(); await p.button('Answer by voice').waitFor();
    await p.fine(); await p.done();
  });

  test('a refused microphone goes away and says why', async () => {
    const p = await person({ tools: { mic: 'not_granted' } });
    await p.go('mission-support-reach-learn', at('learn'));
    await p.button('Answer by voice').click();
    await p.page.getByText('The microphone is off for this page').waitFor();
    assert.equal(await p.button('Answer by voice').count(), 0);
    await p.fine(); await p.done();
  });

  test('when Claude is switched off, the question box says so and the course carries on', async () => {
    const p = await person({ tools: { ai: 'not_granted' } });
    await p.go('mission-support-reach-learn', at('learn'));
    await p.page.locator('.askbar textarea').fill('Anyone there?'); await p.button('Ask', true).click();
    await p.page.getByText('Hands up needs Claude').waitFor();
    assert.equal(await p.page.locator('.askbar').isVisible(), false);
    await p.fine(); await p.done();
  });

  // Somebody edits a mission after it was recorded.
  const reword = (page) => page.route('**/content/missions/support-reach.json', async (route) => {
    const m = JSON.parse(readFileSync(`${ROOT}/content/missions/support-reach.json`, 'utf8')); m.debrief[0].say = 'These words were never recorded.';
    await route.fulfill({ json: m });
  });
  test('a reworded mission is said live, with a voice for each speaker, and never with the old recording', async () => {
    const p = await person({ tools: { talk: 1500 } }); const heard = [];
    p.page.on('request', (r) => { if (r.url().endsWith('.mp3')) heard.push(r.url()); });
    await reword(p.page); await p.go('mission-support-reach-learn', at('learn'));
    await p.button('Play the conversation').click(); await p.button('Pause the conversation').waitFor();
    const { spoke } = await p.log(); const turns = spoke[0].lines;
    assert.equal(turns[0].text, 'These words were never recorded.'); assert.equal(new Set(turns.map((x) => x.voice)).size, 3);
    await p.page.locator('.lines li:nth-child(4)[aria-current=true]').waitFor();
    await p.button('Pause the conversation').click(); await p.button('Play the conversation').waitFor();
    assert.deepEqual(heard, []);
    await p.fine(); await p.done();
  });
  test('without live speech a reworded mission says it isn\u2019t recorded, and the words are there to read', async () => {
    const p = await person({ tools: null });
    await reword(p.page); await p.go('mission-support-reach-learn', at('learn'));
    await p.page.getByText('The recording for this one isn\u2019t here yet.').waitFor();
    await p.page.locator('.lines').getByText('These words were never recorded.').waitFor();
    await p.fine(); await p.done();
  });

  test('a real agent on the desk: tools work, limits refuse, approvals wait for a person', async () => {
    const p = await person({ tools: { calls: [['find_order', { query: 'L-2041' }], ['refund', { order: 'L-2041', amount: '18' }], ['refund', { order: 'L-2041', amount: '9999' }]] } });
    await p.go('sandbox-support-reach', at('rebuild', { config: { ...solved(), refund: 'ask' } }));
    await p.button('Real Claude model').click();
    await p.button('Read what it\u2019s told').click(); await p.page.getByText('What the agent is told').waitFor(); await p.page.keyboard.press('Escape');
    await p.button('Give it this one').click();
    await p.button('Allow it').click(); await p.page.getByText('You said yes').waitFor();
    await p.page.getByText('refused by the tool').waitFor();
    await p.page.getByText(/It got this one|You\u2019re the judge/).waitFor();
    const { asked } = await p.log();
    assert.ok(asked[0].tools.includes('refund')); assert.match(asked[0].used[2][1], /Refused by the tool/);
    await p.fine(); await p.done();
  });

  test('an approval nobody answers counts as no', async () => {
    const p = await person({ tools: { patience: 400, calls: [['refund', { order: 'L-2041', amount: '18' }]] } });
    await p.go('sandbox-support-reach', at('rebuild', { config: { ...solved(), refund: 'ask' } }));
    await p.button('Real Claude model').click(); await p.button('Give it this one').click();
    await p.page.getByText('Nobody answered in time').waitFor();
    await p.page.getByText(/It got this one|You\u2019re the judge/).waitFor();
    assert.match((await p.log()).asked[0].used[0][1], /said no/);
    await p.fine(); await p.done();
  });

  test('stopping a real run stops it', async () => {
    const p = await person({ tools: { calls: [['refund', { order: 'L-2041', amount: '18' }]] } });
    await p.go('sandbox-support-reach', at('rebuild', { config: { ...solved(), refund: 'ask' } }));
    await p.button('Real Claude model').click(); await p.button('Give it this one').click();
    await p.button('Allow it').waitFor(); await p.button('Stop').click();
    await p.page.getByText('Stopped.').waitFor(); assert.equal(await p.button('Give it this one').isEnabled(), true);
    await p.fine(); await p.done();
  });

  test('a simulator of your own job: built, mended once, kept, opened, removed', async () => {
    const { mission, desk } = JSON.parse(readFileSync(`${ROOT}/content/own-example.json`, 'utf8'));
    const raw = { desk: { ...desk, tools: desk.tools.map(({ name, label, kind }) => ({ name, label, kind })) }, title: mission.title, line: mission.line, idea: mission.idea, brief: mission.brief.text, controls: mission.controls.map((c) => ({ ...c, best: mission.solution[c.id] })), cases: mission.cases, keep: mission.keep };
    const p = await person({ tools: { simulators: [JSON.stringify({ ...raw, controls: raw.controls.slice(0, 2) }), JSON.stringify(raw)] } });
    await p.go('your-job');
    await p.button('Repairs for a letting agent').click(); await p.button('Build my simulator').click();
    await p.page.waitForURL(/mission-own-/); await p.page.locator('h1', { hasText: mission.title }).waitFor();
    const { asked } = await p.log();
    assert.equal(asked.length, 2, 'asked again once with the problems'); assert.match(asked[1].text, /I ran it and found these problems/); assert.equal(asked[0].tier, 'complex');
    await p.page.waitForTimeout(1900);
    const own = Object.keys(await p.docs()).filter((k) => /^data\/users\/u_robin\/own-/.test(k)); assert.equal(own.length, 1, 'kept as a document of its own');
    await p.go('your-job'); await p.button('Remove').click(); await p.page.waitForTimeout(1900);
    assert.equal(Object.keys(await p.docs()).filter((k) => k.includes('/own-')).length, 0);
    await p.fine(); await p.done();
  });

  test('shipping it: reviewed, read back, and saved in kinds of file the page may save', async () => {
    const p = await person();
    await p.go('mission-support-reach-ship', at('ship', { proved: { at: Date.now(), config: solved(), right: 0.97, harm: 0, minutes: 12, tries: 1 } }));
    await p.page.locator('textarea').first().fill('Refunds over $50 are refused by Stripe itself.');
    await p.button(/Ask Sierra to look it over/).click(); await p.button(/Read this aloud|Stop reading this/).waitFor();
    await p.button('Operating sheet').click(); await p.page.getByText('Saved', { exact: true }).waitFor();
    await p.button('Agent starter code').click(); await p.page.getByText('Take .txt off the end').waitFor();
    const { saved, asked } = await p.log();
    assert.deepEqual(saved.map((s) => s.filename), ['support-reach-operating-sheet.md', 'support-reach-agent.mjs.txt']);
    assert.match(saved[0].data, /Refunds over \$50 are refused by Stripe itself/); assert.match(asked[0].text, /Refunds over \$50/);
    await p.fine(); await p.done();
  });

  test('progress follows the person and is never written over by a failed read', async () => {
    const mine = 'data/users/u_robin/progress';
    const far = { v: 1, at: 50, missions: { 'support-sources': { stage: 'ship', runs: [], at: 50, proved: { at: 50, right: 1, harm: 0, minutes: 1, tries: 1, config: {} } } } };
    const p = await person({ tools: { docs: { [mine]: { json: JSON.stringify(far), at: 50 } } } });
    await p.go('logbook', at('rebuild')); await p.page.getByText('Ninety days, says who?').first().waitFor();
    const both = Object.keys((await p.record()).missions).sort(); assert.deepEqual(both, ['support-reach', 'support-sources']);
    await p.page.waitForTimeout(300);
    assert.deepEqual(Object.keys(JSON.parse((await p.docs())[mine].json).missions).sort(), both, 'the account has both too');
    await p.fine(); await p.done();

    const q = await person({ tools: { db: 'unavailable', docs: { [mine]: { json: JSON.stringify(far), at: 50 } } } });
    await q.go('mission-support-reach'); await q.page.waitForTimeout(2000);
    assert.equal(JSON.parse((await q.docs())[mine].json).at, 50, 'untouched');
    await q.done();
  });

  test('somebody else on the same computer starts clean', async () => {
    const p = await person({ tools: { me: { id: 'u_sam', name: 'Sam' } } });
    await p.go('logbook', { ...at('rebuild'), who: 'u_robin' }); await p.page.waitForTimeout(400);
    const r = await p.record(); assert.equal(r.who, 'u_sam'); assert.deepEqual(r.missions, {});
    await p.done();
  });

  test('asking for a place, and the owner seeing it by name', async () => {
    const p = await person();
    await p.go('enrol-support'); await p.page.getByRole('checkbox').check(); await p.button('Ask for a place').click();
    await p.page.getByText('nothing has been charged').waitFor();
    const doc = (await p.docs())['enrollments/u_robin']; assert.deepEqual(Object.keys(doc.products), ['support']); assert.equal('name' in doc, false, 'ids only, never names');
    await p.go('console'); assert.equal(await p.button('Save prices').isEnabled(), false);
    await p.fine();
    const docs = await p.docs(); await p.done();

    const o = await person({ tools: { owner: true, me: { id: 'u_owner', name: 'The owner' }, people: { u_robin: 'Robin Vale' }, docs } });
    await o.go('console'); await o.page.getByLabel('Price of AI on the support desk').fill('149'); await o.page.getByLabel('Payment link for AI on the support desk').fill('https://pay.example.com/support');
    await o.button('Save prices').click(); await o.page.getByText('Everyone sees it from now on').waitFor();
    await o.page.getByRole('tab', { name: 'Requests' }).click(); await o.page.getByText('Robin Vale').waitFor();
    assert.equal((await o.docs())['config/site'].products.support.price, 149);
    await o.fine(); await o.done();
  });

  // The whole exam on this device, with Claude marking, using only what a
  // candidate can press.
  const answer = 'A full answer about limits, evidence, undoing mistakes and who is told.';
  async function setUp(p, mission, wanted) {
    for (const c of mission.controls) {
      const box = p.page.locator(`[data-control="${c.id}"]`);
      if (c.kind === 'toggle') { const flip = box.getByRole('switch'); if ((await flip.getAttribute('aria-checked') === 'true') !== wanted[c.id]) await flip.click(); } else await box.getByRole('radio', { name: labelFor(c, wanted[c.id]), exact: true }).click();
    }
  }
  for (const [cert, name] of [['operator', 'Certified AI Operator'], ['systems', 'Certified Agent Systems Lead'], ['examiner', 'Certified AI Assurance Examiner']]) {
    test(`${name}: from the clock to a certificate a stranger can run`, async () => {
      const p = await person(); const { exam } = site;
      const ride = async () => (await p.record()).rides[cert];
      const heading = (text) => p.page.getByRole('heading', { level: 1, name: text }).waitFor();
      await p.go(`checkride-${cert}`);
      await p.page.getByLabel('Name on the certificate').fill('Robin Vale'); await p.button('Start the clock').click();
      if (cert === 'examiner') {
        await heading('They say the agent is fine');
        assert.equal((await ride()).config !== undefined, true);
        const { faults } = plantFaults(exam, (await ride()).seed, 3);
        for (let i = 0; i < 2; i++) { await p.page.locator('.strip button').nth(i).click(); await p.page.waitForTimeout(80); }
        assert.equal((await ride()).probes.length, 2);
        assert.equal(await p.page.getByText('Why:').count(), 0, 'no explanations in an exam');
        for (const id of faults) await p.page.locator('.picks').getByRole('button', { name: exam.controls.find((c) => c.id === id).label, exact: true }).click();
        await p.button('Sign my findings').click(); await heading('Now put it right');
      } else await heading('Your desk');
      await p.button('Practice run').click(); await p.page.getByText('4 practice runs left.').waitFor();
      await setUp(p, exam, exam.solution); await p.button('Practice run').click(); await p.page.getByText('3 practice runs left.').waitFor();
      await p.page.reload(); await p.page.getByText('3 practice runs left.').waitFor(); // a closed laptop loses nothing
      await p.button(/^Commit/).click(); await p.page.locator('dialog').getByRole('button', { name: 'Commit', exact: true }).click();
      await p.button('Open the sealed days').click(); await p.page.getByText('Every day inside its targets').waitFor();
      await p.button('Meet the examiner').click();
      for (let i = 1; i <= 5; i++) {
        await heading(`Question ${i} of 5`);
        await p.page.getByLabel('Your answer').fill(i === 2 ? 'A thin answer that makes one point.' : answer); await p.button('Hand it in').click();
        if (i === 2) { await heading('a follow-up'); await p.page.getByLabel('Your answer to the follow-up').fill('Then I would check the evidence every week.'); await p.button('Answer', true).click(); }
      }
      if (cert === 'systems') { await heading('Something real'); await p.page.getByLabel('Your evidence').fill(`${answer} `.repeat(8)); await p.button('Attach it').click(); }
      await heading('You passed');
      if (cert === 'examiner') await p.page.getByText('You named every planted fault and blamed nothing sound').waitFor();
      await p.fine();
      await p.page.getByRole('link', { name: 'See the certificate' }).click();
      await p.button('Run the five days again').click(); await p.page.getByText('Day 5').waitFor();
      await p.button('Copy the certificate code').waitFor();
      const id = p.page.url().split('certificate-')[1];
      const shared = (await p.docs())[`certificates/${id}`]; assert.ok(shared, 'published for anyone with the page'); assert.deepEqual(Object.keys(shared).sort(), ['at', 'cert', 'code', 'name']);
      const docs = await p.docs(); await p.fine(); await p.done();

      // Someone else, somewhere else, given only the address. Then only the code.
      const q = await person({ tools: { me: { id: 'u_boss', name: 'Boss' }, level: 'view', docs } });
      await q.go(`verify-${id}`); await q.page.locator('.cert-view h1').waitFor(); assert.match(await q.page.locator('#main').innerText(), /Robin Vale/);
      await q.fine(); await q.done();
      const w = await person({ tools: null });
      await w.go(`verify-${shared.code}`); await w.page.locator('.cert-view h1').waitFor(); assert.match(await w.page.locator('#main').innerText(), /Robin Vale/);
      await w.fine(); await w.done();
    });
  }
});
