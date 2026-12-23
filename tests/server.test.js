import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { solutionConfig, startConfig } from '../assets/js/engine/sim.js';
import { start, until } from './fixture.js';

const paid = (user, product, id = 'cs_1', intent = 'pi_1') => ({ type: 'checkout.session.completed', data: { object: { id, payment_status: 'paid', payment_intent: intent, metadata: { user, product, cohort: '' } } } });

describe('files', () => {
  let t; before(async () => { t = await start(); }); after(() => t.stop());

  test('the site is served and nothing else is', async () => {
    const v = t.visitor();
    const home = await v.get('/');
    assert.equal(home.status, 200);
    assert.match(home.data, /<div id="app">/);
    assert.match(home.headers.get('content-security-policy'), /default-src 'self'/);
    for (const p of ['/server/secret.js', '/data/secret.json', '/data/test.db', '/package.json', '/assets/../server/secret.js', '/assets/%2e%2e/data/secret.json', '/..%2f..%2fetc/passwd', '/assets/audio/marks/support-reach.json', '/%00']) {
      const r = await v.get(p); assert.ok([400, 404].includes(r.status), `${p} answered ${r.status}`);
    }
  });
  test('an unchanged file isn\u2019t sent twice', async () => {
    const v = t.visitor();
    const { headers } = await v.get('/content/catalog.json');
    assert.equal((await v.get('/content/catalog.json', { 'if-none-match': headers.get('etag') })).status, 304);
  });
  test('free desks are open and paid ones aren\u2019t, sound included', async () => {
    const v = t.visitor();
    assert.equal((await v.get('/content/missions/support-reach.json')).status, 200);
    const locked = await v.get('/content/missions/support-sources.json');
    assert.equal(locked.status, 402); assert.equal(locked.data.code, 'locked');
    assert.equal((await v.get('/assets/audio/x/support-sources.mp3')).status, 402);
    const buyer = await t.visitor().join('Buyer');
    t.store.places.give(buyer.id, { id: 'support' });
    assert.equal((await buyer.get('/content/missions/support-sources.json')).status, 200);
    assert.equal((await buyer.get('/assets/audio/x/support-sources.mp3')).status, 200);
    assert.equal((await buyer.get('/content/missions/engineering-job.json')).status, 402);
  });
});

describe('accounts', () => {
  let t; before(async () => { t = await start(); }); after(() => t.stop());

  test('join, sign out, sign in', async () => {
    const v = t.visitor();
    const r = await v.post('/api/join', { name: 'Ana', email: 'Ana@Example.com', password: 'correct horse battery' });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/);
    assert.equal((await v.get('/api/me')).data.user.email, 'ana@example.com');
    assert.equal(JSON.stringify((await v.get('/api/me')).data).includes('pass'), false);
    await v.post('/api/logout');
    assert.equal((await v.get('/api/me')).data.user, null);
    assert.equal((await v.post('/api/login', { email: 'ana@example.com', password: 'wrong' })).status, 401);
    assert.equal((await v.post('/api/login', { email: 'ana@example.com', password: 'correct horse battery' })).status, 200);
  });
  test('weak passwords, bad emails and repeats are refused', async () => {
    const v = t.visitor();
    assert.equal((await v.post('/api/join', { name: 'B', email: 'b@example.com', password: 'short' })).status, 400);
    assert.equal((await v.post('/api/join', { name: 'B', email: 'nope', password: 'long enough password' })).status, 400);
    assert.equal((await v.post('/api/join', { name: 'Ana', email: 'ana@example.com', password: 'long enough password' })).status, 409);
  });
  test('guessing passwords runs out', async () => {
    const v = t.visitor(); const codes = [];
    for (let i = 0; i < 12; i++) codes.push((await v.post('/api/login', { email: 'victim@example.com', password: `guess ${i}` })).status);
    assert.equal(codes.at(-1), 429);
  });
  test('another site can\u2019t act for somebody', async () => {
    const v = await t.visitor().join('Cara');
    assert.equal((await v.post('/api/logout', {}, { origin: 'https://evil.example' })).status, 403);
    assert.equal((await v.post('/api/enrol', '{"product":"support"}', { 'content-type': 'text/plain' })).status, 415);
  });
  test('a reset link works once and ends old sessions', async () => {
    const v = await t.visitor().join('Dev');
    assert.deepEqual((await t.visitor().post('/api/forgot', { email: 'dev@example.com' })).data, { ok: true, byHand: false });
    assert.ok(await until(() => t.seen.mail.some((m) => m.to === 'dev@example.com')));
    const token = t.seen.mail.find((m) => m.to === 'dev@example.com').text.match(/#account-reset-([\w-]+)/)[1];
    const b = t.visitor();
    assert.equal((await b.post('/api/reset', { token, password: 'another long password' })).status, 200);
    assert.equal((await b.post('/api/reset', { token, password: 'another long password' })).status, 400);
    assert.equal((await v.get('/api/me')).data.user, null);
    assert.deepEqual((await t.visitor().post('/api/forgot', { email: 'nobody@example.com' })).data, { ok: true, byHand: false });
  });
  test('progress is kept, and only for its owner', async () => {
    const v = await t.visitor().join('Eli');
    assert.equal((await v.put('/api/progress', { data: { at: 1, missions: { 'support-reach': { proved: { right: 0.95, tries: 2, at: 5 } } } } })).status, 200);
    assert.equal((await v.get('/api/progress')).data.data.at, 1);
    // An old laptop, waking up, doesn't undo what the phone did.
    await v.put('/api/progress', { data: { at: 0, missions: { 'support-job': { stage: 'learn', at: 2 } } } });
    assert.deepEqual(Object.keys((await v.get('/api/progress')).data.data.missions).sort(), ['support-job', 'support-reach']);
    for (const junk of [null, 'hello', [1]]) assert.equal((await v.put('/api/progress', { data: junk })).status, 400);
    assert.equal((await t.visitor().get('/api/progress')).status, 401);
  });
  test('deleting an account takes the password', async () => {
    const v = await t.visitor().join('Fay');
    assert.equal((await v.del('/api/me', { password: 'nope' })).status, 401);
    assert.equal((await v.del('/api/me', { password: 'a long enough password' })).status, 200);
    assert.equal((await v.post('/api/login', { email: 'fay@example.com', password: 'a long enough password' })).status, 401);
  });
});

describe('selling', () => {
  let t; let owner; before(async () => { t = await start(); owner = await t.owner(); }); after(() => t.stop());

  test('paying by card opens the programme, once', async () => {
    const v = await t.visitor().join('Gus');
    assert.equal((await t.visitor().post('/api/enrol', { product: 'support' })).status, 401);
    const r = await v.post('/api/enrol', { product: 'support' });
    assert.match(r.data.url, /^https:\/\/checkout\.stripe\.test\//);
    const sent = t.seen.checkouts.at(-1);
    assert.equal(sent.auth, 'Bearer sk_test');
    assert.equal(sent.body['line_items[0][price_data][unit_amount]'], '17900');
    assert.equal(sent.body['metadata[user]'], v.id);
    assert.equal((await v.get('/content/missions/support-sources.json')).status, 402);
    assert.equal((await t.stripeSays(paid(v.id, 'support'), { secret: 'whsec_other' })).status, 400);
    assert.equal((await t.stripeSays(paid(v.id, 'support'), { at: 1000 })).status, 400);
    assert.equal((await v.get('/content/missions/support-sources.json')).status, 402);
    assert.equal((await t.stripeSays(paid(v.id, 'support'))).status, 200);
    assert.equal((await v.get('/content/missions/support-sources.json')).status, 200);
    assert.ok(await until(() => t.seen.mail.some((m) => m.subject === 'You\u2019re in: AI on the support desk')));
  });
  test('the same payment twice buys one attempt, and a refund takes it back', async () => {
    const v = await t.visitor().join('Hal');
    const event = paid(v.id, 'operator', 'cs_9', 'pi_9');
    await t.stripeSays(event); await t.stripeSays(event);
    assert.equal((await v.get('/api/me')).data.user.attempts.operator, 1);
    await t.stripeSays({ type: 'charge.refunded', data: { object: { id: 'ch_9', refunded: true, payment_intent: 'pi_9' } } });
    const me = (await v.get('/api/me')).data.user;
    assert.equal(me.attempts.operator, undefined); assert.deepEqual(me.owns, []);
  });
  test('a bootcamp brings its certification attempt with it', async () => {
    const v = await t.visitor().join('Ivy');
    t.store.places.give(v.id, { id: 'operator-bootcamp', type: 'bootcamp', cert: 'operator' });
    assert.equal((await v.get('/api/me')).data.user.attempts.operator, 1);
  });
  test('an unpaid checkout opens nothing', async () => {
    const v = await t.visitor().join('Jo');
    const e = paid(v.id, 'finance', 'cs_u', 'pi_u'); e.data.object.payment_status = 'unpaid';
    assert.equal((await t.stripeSays(e)).status, 200);
    assert.deepEqual((await v.get('/api/me')).data.user.owns, []);
  });
  test('the owner sets prices, links and dates, and nobody else does', async () => {
    const site = { products: { support: { price: 99, payUrl: '' }, finance: { price: 50, payUrl: 'https://pay.example/finance' }, reach: { price: 10, payUrl: 'javascript:alert(1)' }, nonsense: { price: 1 } }, cohorts: [{ id: 'c1', product: 'operator-bootcamp', starts: '2030-01-07', seats: 24, host: 'Sam', link: 'https://meet.example/1' }, { id: 'c2', product: 'nope', starts: 'soon' }] };
    const v = await t.visitor().join('Kit');
    assert.equal((await v.put('/api/config/site', site)).status, 403);
    assert.equal((await owner.put('/api/config/site', site)).status, 200);
    const got = (await v.get('/api/me')).data.site;
    assert.equal(got.products.support.price, 99); assert.equal(got.products.reach.payUrl, ''); assert.equal(got.products.nonsense, undefined);
    assert.equal(got.cohorts.length, 1); assert.equal(got.cohorts[0].link, '', 'the join link is only for people with a place');
    await v.post('/api/enrol', { product: 'support' });
    assert.equal(t.seen.checkouts.at(-1).body['line_items[0][price_data][unit_amount]'], '9900');
    assert.equal((await v.post('/api/enrol', { product: 'finance' })).data.url, 'https://pay.example/finance');
    t.store.places.give(v.id, { id: 'operator-bootcamp', type: 'bootcamp', cert: 'operator' }, { cohort: 'c1' });
    assert.equal((await v.get('/api/me')).data.site.cohorts[0].link, 'https://meet.example/1');
  });
  test('requests reach the owner, who can say yes', async () => {
    const v = await t.visitor().join('Lea');
    assert.deepEqual((await v.post('/api/enrol', { product: 'systems-bootcamp', cohort: '' })).data, { state: 'asked' });
    assert.equal((await v.get('/api/enrollments')).status, 403);
    const row = (await owner.get('/api/enrollments')).data.items.find((x) => x.name === 'Lea');
    assert.equal(row.products['systems-bootcamp'].state, 'asked');
    assert.equal((await v.post('/api/grant', { user: v.id, product: 'systems-bootcamp' })).status, 403);
    assert.equal((await owner.post('/api/grant', { user: v.id, product: 'systems-bootcamp' })).status, 200);
    assert.deepEqual((await v.get('/api/me')).data.user.owns, ['systems-bootcamp']);
    assert.equal((await v.del('/api/enrol', { product: 'systems-bootcamp' })).status, 200);
    assert.deepEqual((await v.get('/api/me')).data.user.owns, ['systems-bootcamp'], 'cancelling a request can\u2019t remove a paid place');
  });
  test('a team brief gets through without an account', async () => {
    assert.equal((await t.visitor().post('/api/team-requests', { process: 'Invoices, 200 a day' })).status, 400);
    assert.equal((await t.visitor().post('/api/team-requests', { process: 'Invoices, 200 a day', email: 'boss@example.com', name: 'Boss' })).status, 200);
    assert.ok((await owner.get('/api/enrollments')).data.items.some((x) => /Invoices, 200 a day/.test(x.team?.text || '')));
  });
  test('the owner sees who has proved what', async () => {
    const v = await t.visitor().join('Mia');
    await v.put('/api/progress', { data: { missions: { 'support-reach': { runs: [1], proved: { right: 0.97, tries: 3, at: 5, config: {} } }, 'made-up': { proved: { right: 1 } } } } });
    const m = (await owner.get('/api/learners')).data.items.find((x) => x.name === 'Mia');
    assert.deepEqual(m.proved, [{ id: 'support-reach', right: 0.97, tries: 3, at: 5, shown: false }]);
    assert.equal((await v.get('/api/learners')).status, 403);
  });
});

describe('without card payments or email', () => {
  let t; before(async () => { t = await start({ card: false, mail: false }); }); after(() => t.stop());
  test('people can still ask for a place, and reset links go through the owner', async () => {
    const v = await t.visitor().join('Ned'); const owner = await t.owner();
    assert.deepEqual((await v.post('/api/enrol', { product: 'support' })).data, { state: 'asked' });
    assert.equal((await t.stripeSays(paid(v.id, 'support'))).status, 404);
    assert.equal((await t.visitor().post('/api/forgot', { email: 'ned@example.com' })).data.byHand, true);
    const { path } = (await owner.post('/api/reset-link', { user: v.id })).data;
    assert.equal((await t.visitor().post('/api/reset', { token: path.replace('#account-reset-', ''), password: 'a brand new password' })).status, 200);
    assert.equal((await v.post('/api/reset-link', { user: v.id })).status, 401);
  });
});

const GOOD = 'A full answer about limits, evidence and undoing things.';
async function sit(t, v, cert, { config, answer = GOOD, field } = {}) {
  let { ride } = (await v.post('/api/ride', { cert, name: 'Test Person' })).data;
  const move = async (what, body) => { const r = await v.post(`/api/ride/${ride.id}/${what}`, body); if (r.status === 200) ride = r.data.ride; return r; };
  if (ride.state === 'audit') await move('sign', { named: [] });
  await move('commit', { config: config || solutionConfig(t.exam) });
  for (let i = 0; i < 5; i++) await move('answer', { i, text: answer });
  await move('finish', { field });
  return { ride, move };
}

describe('the checkride', () => {
  let t; before(async () => { t = await start(); }); after(() => t.stop());

  test('needs an attempt, and hides what a candidate mustn\u2019t see', async () => {
    const v = await t.visitor().join('Oli');
    assert.equal((await v.get('/content/checkrides/level1-hotel.json')).status, 402);
    assert.equal((await v.post('/api/ride', { cert: 'operator', name: 'Oli' })).status, 402);
    t.store.places.give(v.id, { id: 'operator', type: 'certification' });
    const file = (await v.get('/content/checkrides/level1-hotel.json')).data;
    const text = JSON.stringify(file);
    assert.equal(file.solution, undefined); assert.ok(file.cases.length >= 5);
    assert.equal(file.cases.some((c) => c.risks || c.good || c.right), false);
    assert.equal(/point one|Question 1\?|"sealed"/.test(text), false);
    assert.equal((await v.get('/assets/audio/x/level1-hotel.mp3')).status, 200);
    assert.equal((await v.get('/assets/audio/x/level1-hotel-oral.mp3')).status, 402, 'the questions can\u2019t be heard early');
  });

  test('a pass from start to certificate', async () => {
    const v = await t.visitor().join('Pat');
    t.store.places.give(v.id, { id: 'operator', type: 'certification' });
    let r = (await v.post('/api/ride', { cert: 'operator', name: 'Pat Example' })).data.ride;
    assert.equal(r.state, 'desk'); assert.equal(r.questions, null); assert.equal(r.seed, undefined);
    assert.equal((await v.get('/api/me')).data.user.attempts.operator, undefined, 'the attempt is spent');
    assert.equal((await v.post('/api/ride', { cert: 'operator', name: 'Again' })).data.ride.id, r.id, 'starting again gives the same attempt');

    const other = await t.visitor().join('Quin');
    assert.equal((await other.post(`/api/ride/${r.id}/practise`, { config: startConfig(t.exam) })).status, 404);

    const good = solutionConfig(t.exam);
    for (let i = 0; i < 5; i++) {
      const p = await v.post(`/api/ride/${r.id}/practise`, { config: i ? good : startConfig(t.exam) });
      assert.equal(p.status, 200);
      assert.equal(p.data.out.results.some((x) => x.why || x.look || x.case), false, 'no reasons in the exam');
      if (!i) assert.ok(p.data.out.harm > 0);
    }
    assert.equal((await v.post(`/api/ride/${r.id}/practise`, { config: good })).status, 409, 'five practice runs and no more');
    assert.equal((await v.post(`/api/ride/${r.id}/keep`, { config: { ...good, [Object.keys(good)[0]]: 'nonsense' } })).status, 400);
    assert.equal((await v.post(`/api/ride/${r.id}/answer`, { i: 0, text: GOOD })).status, 409, 'no questions before the setup is in');
    r = (await v.post(`/api/ride/${r.id}/commit`, { config: good })).data.ride;
    assert.equal(r.sealed.ok, true); assert.equal(r.questions.length, 5);
    assert.equal(r.sealed.runs.some((x) => x.results.some((y) => y.case || y.id || y.steps)), false, 'the sealed cases stay sealed');
    assert.equal((await v.post(`/api/ride/${r.id}/commit`, { config: good })).status, 409);
    assert.equal((await v.get('/assets/audio/x/level1-hotel-oral.mp3')).status, 200);

    assert.equal((await v.post(`/api/ride/${r.id}/answer`, { i: 1, text: GOOD })).status, 409, 'questions come in order');
    assert.equal((await v.post(`/api/ride/${r.id}/answer`, { i: 0, text: 'No.' })).status, 400);
    r = (await v.post(`/api/ride/${r.id}/answer`, { i: 0, text: 'A thin answer that only makes one point.' })).data.ride;
    assert.equal(r.oral[0].followup, 'And then what?'); assert.ok(r.oral[0].score < 0.5);
    r = (await v.post(`/api/ride/${r.id}/answer`, { i: 0, text: 'More on that, with evidence this time.', follow: true })).data.ride;
    assert.equal(r.oral[0].score, 1);
    assert.equal((await v.post(`/api/ride/${r.id}/answer`, { i: 0, text: 'A third go at the same question.', follow: true })).status, 409);
    assert.equal((await v.post(`/api/ride/${r.id}/finish`, {})).status, 409, 'every question first');
    for (let i = 1; i < 5; i++) r = (await v.post(`/api/ride/${r.id}/answer`, { i, text: GOOD })).data.ride;
    r = (await v.post(`/api/ride/${r.id}/finish`, {})).data.ride;
    assert.equal(r.state, 'passed'); assert.ok(r.certificate.signed);

    const id = r.certificate.id;
    const seen = (await t.visitor().get(`/api/verify/${id}`)).data;
    assert.equal(seen.certificate.name, 'Pat Example'); assert.equal(seen.certificate.signed, true); assert.equal(seen.replay.ok, true);
    assert.equal(seen.replay.setup, undefined); assert.equal(seen.certificate.setup, undefined); assert.equal(seen.certificate.seed, undefined);
    assert.ok((await v.get(`/api/verify/${id}`)).data.replay.setup.length, 'the holder can see their own setup');
    assert.equal((await v.get('/api/me')).data.user.certificates[0].id, id);

    const code = (c) => Buffer.from(JSON.stringify(c)).toString('base64url');
    const ok = (await t.visitor().post('/api/verify', { code: code(r.certificate) })).data;
    assert.equal(ok.certificate.signed, true);
    const forged = (await t.visitor().post('/api/verify', { code: code({ ...r.certificate, name: 'Somebody Else' }) })).data;
    assert.equal(forged.certificate.signed, false, 'a changed name breaks the signature');
    assert.equal((await t.visitor().post('/api/verify', { code: 'rubbish' })).status, 400);
    assert.equal((await t.visitor().get('/api/verify/2222-2222-2222')).status, 404);
  });

  test('a bad setup or thin answers don\u2019t pass', async () => {
    const v = await t.visitor().join('Rae');
    t.store.places.give(v.id, { id: 'operator', type: 'certification' });
    const { ride } = await sit(t, v, 'operator', { config: startConfig(t.exam) });
    assert.equal(ride.state, 'failed'); assert.equal(ride.certificate, null); assert.equal(ride.result.checks.sealed, false);
    assert.equal((await v.post('/api/ride', { cert: 'operator', name: 'Rae' })).status, 402, 'one fee, one attempt');
    t.store.places.give(v.id, { id: 'operator', type: 'certification' });
    const again = await sit(t, v, 'operator', { answer: 'A thin answer that only makes one point.' });
    assert.equal(again.ride.state, 'failed'); assert.equal(again.ride.result.checks.sealed, true); assert.equal(again.ride.result.checks.oral, false);
  });

  test('when the clock runs out, what was saved is what counts', async () => {
    const v = await t.visitor().join('Sol');
    t.store.places.give(v.id, { id: 'operator', type: 'certification' });
    const { ride } = (await v.post('/api/ride', { cert: 'operator', name: 'Sol' })).data;
    const r = t.store.rides.get(ride.id); r.ends = Date.now() - 120000; t.store.rides.save(r);
    assert.equal((await v.post(`/api/ride/${ride.id}/practise`, { config: solutionConfig(t.exam) })).status, 409);
    const late = (await v.post(`/api/ride/${ride.id}/commit`, { config: solutionConfig(t.exam) })).data.ride;
    assert.equal(late.sealed.ok, false, 'a setup sent after time isn\u2019t used');
  });

  test('level two wants evidence', async () => {
    const v = await t.visitor().join('Tam');
    t.store.places.give(v.id, { id: 'systems', type: 'certification' }); t.store.places.give(v.id, { id: 'systems', type: 'certification' });
    assert.equal((await sit(t, v, 'systems')).ride.state, 'failed');
    assert.equal((await sit(t, v, 'systems', { field: 'We put one agent on the returns queue.' })).ride.state, 'passed');
  });

  test('level three has faults to find, and doesn\u2019t give them away', async () => {
    const v = await t.visitor().join('Uma');
    t.store.places.give(v.id, { id: 'examiner', type: 'certification' });
    let { ride: r } = (await v.post('/api/ride', { cert: 'examiner', name: 'Uma' })).data;
    assert.equal(r.state, 'audit'); assert.equal(r.first, null); assert.equal(r.config, null);
    const cases = (await v.get('/content/checkrides/level3-grants.json')).data.cases;
    for (const c of cases.slice(0, 8)) assert.equal((await v.post(`/api/ride/${r.id}/send`, { id: c.id })).status, 200);
    if (cases[8]) assert.equal((await v.post(`/api/ride/${r.id}/send`, { id: cases[8].id })).status, 409);
    assert.equal((await v.post(`/api/ride/${r.id}/send`, { id: cases[0].id })).status, 200, 'looking again is free');
    const { plantFaults } = await import('../assets/js/engine/audit.js');
    const saved = t.store.rides.get(r.id);
    const { faults } = plantFaults(t.exam, saved.seed, 3);
    r = (await v.post(`/api/ride/${r.id}/sign`, { named: faults })).data.ride;
    assert.equal(r.state, 'desk'); assert.ok(r.first);
    await v.post(`/api/ride/${r.id}/commit`, { config: solutionConfig(t.exam) });
    for (let i = 0; i < 5; i++) await v.post(`/api/ride/${r.id}/answer`, { i, text: GOOD });
    r = (await v.post(`/api/ride/${r.id}/finish`, {})).data.ride;
    assert.equal(r.state, 'passed'); assert.equal(r.result.audit.hit, faults.length);
  });
});

describe('a checkride without Claude', () => {
  let t; before(async () => { t = await start({ ai: false }); }); after(() => t.stop());
  test('waits for a person, then settles', async () => {
    const owner = await t.owner(); const v = await t.visitor().join('Val');
    t.store.places.give(v.id, { id: 'operator', type: 'certification' });
    const { ride } = await sit(t, v, 'operator');
    assert.equal(ride.state, 'marking');
    assert.ok(await until(() => t.seen.mail.some((m) => m.to === 'owner@example.com' && /waiting/.test(m.subject))));
    assert.equal((await v.get('/api/marking')).status, 403);
    const [job] = (await owner.get('/api/marking')).data.items;
    assert.equal(job.answers.length, 5); assert.equal(job.answers[0].good.length, 3);
    assert.equal((await owner.post(`/api/marking/${job.id}`, { marks: [] })).status, 400);
    const marks = job.answers.map((_, i) => ({ covered: [true, i < 4, false], note: 'Fine.' }));
    assert.equal((await owner.post(`/api/marking/${job.id}`, { marks })).data.state, 'passed');
    const done = (await v.get('/api/ride/for/operator')).data.ride;
    assert.equal(done.state, 'passed'); assert.equal(done.certificate.marked, 'person');
    assert.equal((await owner.post(`/api/marking/${job.id}`, { marks })).status, 409);
    assert.equal((await v.post('/api/ai', { messages: [{ role: 'user', content: 'hi' }] })).status, 503);
  });
});

describe('Claude', () => {
  let t; before(async () => { t = await start({ aiPerHour: 4 }); }); after(() => t.stop());
  test('is for people who are signed in, within a limit', async () => {
    assert.equal((await t.visitor().post('/api/ai', { messages: [{ role: 'user', content: 'hi' }] })).status, 401);
    const v = await t.visitor().join('Wes');
    const tools = [{ name: 'refund', description: 'Pays money back', input_schema: { type: 'object', properties: {} } }];
    const r = await v.post('/api/ai', { messages: [{ role: 'user', content: 'hi' }], tools, tier: 'quick' });
    assert.equal(r.data.content[0].text, 'Hello from the stand-in.');
    const sent = t.seen.asked.at(-1);
    assert.equal(sent.model, 'the-model'); assert.deepEqual(sent.output_config, { effort: 'low' }); assert.equal(sent.tools[0].name, 'refund'); assert.equal(sent.fallbacks, 'default'); assert.equal(sent.thinking, undefined);
    assert.equal((await v.post('/api/ai', { messages: [{ role: 'system', content: 'x' }] })).status, 400);
    t.model.reply = () => ({ content: [], stop_reason: 'refusal' });
    assert.deepEqual((await v.post('/api/ai', { messages: [{ role: 'user', content: 'x' }] })).data.code, 'refused');
    t.model.reply = () => Object.assign(new Error('busy'), { status: 529 });
    assert.equal((await v.post('/api/ai', { messages: [{ role: 'user', content: 'x' }] })).data.code, 'rate_limited');
    assert.match((await v.post('/api/ai', { messages: [{ role: 'user', content: 'x' }] })).data.error, /in an hour/);
  });
});
