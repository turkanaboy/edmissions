// Optional browser regression suite. Install Playwright separately or provide NODE_PATH.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { bootApp } from '../test/helpers.js';

const { chromium } = createRequire(import.meta.url)('playwright');
const { base, server, app } = bootApp({ EDMISSIONS_OPENAPI_KEY: 'mock', EDMISSIONS_USERS: 'nazely:sample' });
const db = app.locals.db;
const output = process.env.EDM_TEST_SCREENSHOTS;
let browser;
try {
  for (const [index, headline] of [
    'Nursing students meet local hospital partners', 'New aid workshops for admitted students',
    'SUNY expands support for transfer applicants', 'Financial aid dates for first-year applicants',
  ].entries()) {
    db.prepare("INSERT INTO articles(source,title,link,excerpt,published_at,lane) VALUES(?,?,?,?,datetime('now'),?)")
      .run(['Delhi News', 'County News', 'SUNY News', 'Higher Ed'][index], headline, `https://example.org/${index}`,
        'Example article for local testing.', ['campus', 'local', 'suny', 'national'][index]);
  }
  db.prepare('INSERT INTO tasks(text) VALUES(?)').run('Request the media quote');
  db.prepare('INSERT INTO notes(body,tags) VALUES(?,?)').run('Fall visit follow-up ideas', '["admissions"]');
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--disable-gpu'] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', e => { console.error(e); errors.push(e); });
  const click = name => page.getByRole('button', { name, exact: true }).first().click();
  const destination = name => page.locator('dialog[open]').getByRole('button', { name, exact: true }).click();
  const tab = id => page.click(`#tab-${id}`);
  const use = () => page.locator('#feed-root .use-this').first().click();
  const shot = async name => {
    if (!output) return;
    await page.waitForTimeout(250); // Capture after paint, including selection indicators.
    mkdirSync(output, { recursive: true });
    await page.screenshot({ path: join(output, name + '.png') });
  };
  await page.route('**/*', route => {
    const url = route.request().url();
    return url.startsWith(base + '/') && !url.includes('/poll') ? route.continue() : route.abort();
  });
  // The motion preference reaches the page on its next frame.
  const visuals = value => page.waitForFunction(v => document.querySelector('#visuals').value === v, value);
  let release;
  const gate = new Promise(done => { release = done; });
  const requests = [];
  await page.route('**/api/research/chat', async route => {
    requests.push(route.request().postDataJSON());
    await gate;
    if (requests.length === 2) return route.fulfill({ status: 502, json: { error: 'Try again' } });
    await route.fulfill({ json: {
      answer: 'Verdict: Test first. Hold the subway buy.\n\nWho this reaches: Separate campus students from working nurses.\n\nEvidence: Sample figure only.\n\nUnknowns and inputs needed: Get the media quote.\n\nCheaper test: Test online outreach.\n\nWhat would change this verdict: Verified reach among qualified nurses.',
      evidence: [{ value: '123', label: 'Example', period: '2025', geography: 'NYC', publisher: 'Sample data',
        url: 'https://example.org/source', retrieved_at: '2026-12-19', stale: true }],
      unsourced_figures: ['456'],
    } });
  });
  await page.goto(base + '/login.html');
  await page.fill('[name=username]', 'nazely');
  await page.fill('[name=password]', 'sample');
  await page.press('[name=password]', 'Enter');
  await page.waitForSelector('#feed-root .use-this');
  await page.waitForSelector('#next-moment');
  await page.waitForSelector('.library .list-item');
  await shot('research');
  const q = page.getByLabel('Research question');
  await click('Try the NYC nursing ad example ↗');
  await click('Ask');
  await q.fill('Keep my follow-up');
  await tab('campaigns');
  await shot('campaigns');
  await page.focus('[data-focus=campaign-purpose]');
  release();
  await page.waitForSelector('.chat-response', { state: 'attached' });
  assert.equal(await page.evaluate(() => document.activeElement.dataset.focus), 'campaign-purpose');
  assert.equal(await q.inputValue(), 'Keep my follow-up');
  await tab('research');
  await shot('answer');
  assert.ok(await page.locator('.answer-actions .btn-neon').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight));
  await page.emulateMedia({ media: 'print' });
  assert.ok(!await page.locator('#panel-brief').isVisible());
  await page.emulateMedia({ media: 'screen' });
  await click('Create follow-up');
  await page.locator('#tasks-root').getByText('Get the media quote.', { exact: true }).waitFor();
  await click('Save to notes');
  await page.getByText('Saved to notes', { exact: true }).first().waitFor();
  await page.locator('.library .list-item').filter({ hasText: 'subway' }).first().waitFor();
  await click('Add to AVP Brief');
  await page.waitForSelector('#brief-count');
  await tab('brief');
  await page.waitForSelector('.decision-copy');
  const decision = await page.locator('.decision-copy').first().textContent();
  const markdown = await page.locator('.brief-markdown textarea').inputValue();
  assert.ok(markdown.includes(decision));
  for (const part of ['Get the media quote', 'Verified reach', '456', 'Stale source', 'https://example.org/source']) assert.ok(decision.includes(part));
  await page.emulateMedia({ media: 'print' });
  assert.ok(await page.locator('.decision-copy').first().isVisible());
  assert.ok(!await page.locator('.full-memo').isVisible());
  await page.emulateMedia({ media: 'screen' });
  await page.click('.full-memo summary');
  let releaseBrief;
  const briefGate = new Promise(done => { releaseBrief = done; });
  await page.route('**/api/brief', async route => { await briefGate; await route.continue(); }, { times: 1 });
  await page.locator('#tasks-root input[type=checkbox]').last().click();
  await page.getByText('Building…').waitFor();
  assert.ok(await page.locator('.decision-copy').first().isVisible(), 'brief stays readable while it rebuilds');
  assert.ok(await page.getByRole('button', { name: 'Copy brief' }).isDisabled());
  releaseBrief();
  await page.getByText('Refresh AVP Brief').waitFor();
  assert.equal(await page.locator('.full-memo[open]').count(), 1);
  await page.click('.brief-selection-remove');
  await page.waitForSelector('#brief-count', { state: 'hidden' });
  await tab('research');
  await click('Ask');
  await page.waitForSelector('.pending .error');
  await q.fill('Another thought');
  await page.reload();
  await page.waitForSelector('.pending .error');
  assert.equal(await page.locator('.chat-response').count(), 1);
  assert.equal(await q.inputValue(), 'Another thought');
  await click('Retry');
  await page.waitForSelector('.pending', { state: 'hidden' });
  assert.equal(requests[2].question, 'Keep my follow-up');
  assert.equal(await q.inputValue(), 'Another thought');
  await click('+ note');
  await page.fill('[aria-label="Note body"]', 'Unfinished note');
  let releaseQueue;
  const queueGate = new Promise(done => { releaseQueue = done; });
  await page.route('**/api/brief-selections', async route => {
    await queueGate;
    await route.abort();
  }, { times: 1 });
  await use();
  await page.getByText('Loading selections…').waitFor();
  await page.keyboard.press('Escape');
  await page.waitForSelector('dialog[open]', { state: 'hidden' });
  releaseQueue();
  await use();
  await click('Ask research');
  assert.ok(await q.isVisible());
  assert.match(await q.inputValue(), /hospital partners/);
  assert.ok(await q.evaluate(node => node.clientHeight >= node.scrollHeight), 'the whole question is visible');
  assert.equal(await page.inputValue('[aria-label="Note body"]'), 'Unfinished note');
  await click('Close');
  await use();
  await destination('Save to notes');
  await page.locator('.library .list-item').filter({ hasText: 'Nursing students meet' }).first().waitFor();
  await page.fill('[name=t]', 'Task draft');
  await use();
  await click('Create task');
  await page.locator('#tasks-root .list-item').filter({ hasText: 'hospital partners' }).waitFor();
  assert.equal(await page.inputValue('[name=t]'), 'Task draft');
  await use();
  await destination('Add to AVP Brief');
  await destination('View AVP Brief →');
  await page.waitForSelector('.brief-selection-remove');
  assert.match(await page.innerText('.brief-preview'), /hospital partners/);
  await tab('campaigns');
  await page.fill('[data-focus=campaign-purpose]', 'Campus visits');
  await page.getByLabel('Call to action', { exact: true }).fill('Book a visit');
  await page.getByLabel('CTA link', { exact: true }).fill('https://www.delhi.edu/');
  await click('Create handoff brief');
  await click('Edit Audience');
  assert.ok(await page.getByLabel('Audience', { exact: true }).isVisible());
  assert.equal(await page.inputValue('[data-focus=campaign-purpose]'), 'Campus visits');
  await use();
  await destination('Start campaign');
  assert.match(await page.inputValue('[data-focus=campaign-purpose]'), /hospital partners/);
  assert.equal(await page.getByLabel('CTA link', { exact: true }).inputValue(), '');
  await click('Restore previous draft');
  assert.equal(await page.getByLabel('CTA link', { exact: true }).inputValue(), 'https://www.delhi.edu/');
  await tab('data');
  await shot('data');
  assert.ok(!await page.locator('.slate-connect').isVisible());
  await tab('moments');
  await shot('moments');
  await page.getByText(/Show past moments/).click();
  await click('Plan next cycle');
  assert.equal(await page.getByLabel('Date', { exact: true }).inputValue(), '');
  await click('Cancel');
  await tab('research');
  await page.route('**/api/music/search*', route => route.fulfill({ json: { tracks: [{ name: 'Sample', artist: 'Test', audio: '/tone.wav' }] } }));
  await page.route('**/tone.wav', route => {
    // A silent ten-second PCM fixture exercises the real media clock and analyser.
    const wav = Buffer.alloc(80044, 128);
    wav.write('RIFF'); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28);
    wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(80000, 40);
    return route.fulfill({ body: wav, contentType: 'audio/wav' });
  });
  await page.click('#music-toggle');
  await page.fill('[name=q]', 'Sample');
  await click('Go');
  await page.getByText('Choose a mode to play these results.').waitFor();
  assert.equal(await page.inputValue('#visuals'), 'still');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await visuals('room');
  await click('Chill');
  await page.waitForSelector('body.immersive');
  await page.fill('[name=q]', 'house');
  // Pausing and resuming redraws the player without moving focus, as a track change does.
  for (let i = 0; i < 2; i++) await page.evaluate(() => document.getElementById('mini-toggle').click());
  await page.waitForTimeout(300);
  await page.keyboard.type(' mix');
  assert.equal(await page.inputValue('[name=q]'), 'house mix');
  assert.ok((await page.locator('.player-search button').boundingBox()).height < 45);
  await click('Pause music');
  await page.waitForSelector('body.immersive', { state: 'hidden' });
  await click('Resume music');
  await page.waitForSelector('body.immersive');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForSelector('body.immersive', { state: 'hidden' });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.selectOption('#visuals', 'meter');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await click('Off');
  await click('Close player');
  await page.reload();
  await page.waitForSelector('.library .list-item');
  for (const width of [1024, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    for (const name of ['research', 'campaigns', 'moments', 'data', 'brief']) {
      if (width <= 720 && !['research', 'brief'].includes(name)) {
        await page.click('#more-toggle');
        await page.click(`[data-go="${name}"]`);
      } else await tab(name);
      assert.equal(await page.getAttribute(`#tab-${name}`, 'aria-selected'), 'true');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `${name} at ${width}`);
      if (width === 390) await shot(name + '-phone');
    }
  }
  // Exercise the opt-in control with synthetic aggregates, never a live Slate request.
  app.locals.config.slateAiApproved = true;
  await page.route('**/api/data/slate/fetch', route => route.fulfill({ json: {
    row_count: 1, columns: ['count'], rows: [[10]], retrieved_at: '2026-12-20T00:00:00Z',
  } }));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.reload();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await visuals('meter'); // the choice survives a reload
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await tab('research');
  while (await page.locator('.chat-response').count()) await click('Clear response');
  await tab('data');
  await page.click('.slate-options summary');
  await page.fill('.slate-connect input', 'https://example.org/test-only');
  await click('Fetch from Slate');
  await page.waitForSelector('.slate-results');
  await tab('research');
  await page.check('.research-attach input');
  await q.fill('First question');
  await click('Ask');
  await page.waitForSelector('.chat-response');
  assert.equal(requests.at(-1).slate.rows[0][0], 10);
  assert.ok(!await page.isChecked('.research-attach input'));
  await q.fill('Follow-up');
  await click('Ask');
  await page.waitForSelector('.chat-response:nth-child(2)');
  assert.equal(requests.at(-1).slate, undefined);
  assert.ok(await page.getByText('Copy chat with sources').isDisabled());
  assert.ok(await page.getByText('Continue in ChatGPT ↗').isDisabled());
  await click('Use this');
  await page.waitForSelector('dialog[open] .workbench-actions');
  assert.equal(await page.locator('dialog').getByText('Start campaign').count(), 0);
  await click('Close Use This workbench');
  await page.reload();
  await page.waitForSelector('.library .list-item');
  assert.equal(await page.locator('.chat-response').count(), 0, 'Slate-derived answers stay out of browser storage');
  db.exec('DELETE FROM enrollment_moments');
  const soon = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  db.prepare("INSERT INTO enrollment_moments(name,moment_date,lead_days,channels) VALUES('Lapsed',?,14,'[]')").run(soon);
  db.prepare("INSERT INTO enrollment_moments(name,moment_date,lead_days,channels) VALUES('Ahead',?,1,'[]')").run(soon);
  app.locals.config.openAiKey = '';
  await page.reload();
  await page.getByText(/^Ahead · Start outreach by/).waitFor();
  await use();
  await page.waitForSelector('dialog[open] .workbench-actions');
  assert.equal(await page.getByText('Ask research', { exact: true }).count(), 0);
  assert.equal(errors.length, 0);
  console.log('Dashboard workflows passed.');
} finally {
  await browser?.close();
  server.close();
  db.close();
}
