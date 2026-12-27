const hosted = require('./test_assets.cjs');
// Browser regression tests for the published reader. All resources stay local.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const site = path.resolve(__dirname, '../../astraJLPT');
const {checkout, records, base} = hosted;
const notes = path.join(checkout, 'explanations');
const origin = 'http://astra.test/preview/';

async function reader(browser, width) {
  const page = await browser.newPage({viewport: {width, height: 875}, hasTouch: width === 375,
    isMobile: width === 375 && browser.browserType().name() !== 'firefox'});
  page.setDefaultTimeout(30000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(base)) return hosted.serve(route);
    if (!url.startsWith(origin)) return route.abort();
    const name = decodeURIComponent(url.slice(origin.length).split('?')[0]);
    const target = path.resolve(site, name);
    if (!target.startsWith(site + path.sep) || !fs.existsSync(target)) return route.abort();
    return route.fulfill({path: target});
  });
  return {page, errors};
}

async function check(browser, unit, width) {
  const {page, errors} = await reader(browser, width);
  const pack = JSON.parse(fs.readFileSync(path.join(notes, unit + '.json'), 'utf8'));
  const questions = Object.entries(pack.questions);
  const listening = unit.endsWith('.listening');
  await page.goto(origin + (listening ? 'listening/' : 'papers/') + pack.unit + '.html');
  const panels = page.locator('details.study-explanation');
  const answers = page.locator('.answer-radio:checked');
  await panels.first().waitFor();
  assert.equal(await panels.count(), questions.length);
  assert.equal(await page.locator('.study-body').count(), 0, 'must not preload the solutions');
  const [id, note] = questions.find(([,entry]) => listening || entry.binding);
  const panel = page.locator('#' + id + (listening ? ' + ' : ' > ') + 'details.study-explanation');
  const handle = panel.locator(':scope > summary');
  assert.equal(await handle.textContent(), 'Show explanation');
  if (width === 375) await handle.tap();
  else await handle.press('Enter');
  await panel.locator('.study-body').waitFor();
  assert.equal(await handle.textContent(), 'Hide explanation');
  assert.equal(await panel.locator('.study-choice').count(), note.choices.length);
  assert.equal(await panel.locator('.study-right').count(), note.unscored ? 0 : 1);
  assert.equal(await answers.count(), 0);
  if (listening) {
    const article = page.locator('article').filter({has: panel});
    assert.equal(await article.locator('.listen-transcript[open]').count(), 0);
    assert.equal(await panel.locator('.study-evidence').count(),
      note.choices.reduce((n, c) => n + c.evidence.length, 0));
    const transcript = article.locator('.listen-transcript');
    await transcript.locator('summary').first().press('Enter');
    assert.equal(await transcript.evaluate(el => el.open), true);
    assert.equal(await panel.evaluate(el => el.open), true);
    await transcript.locator('summary').first().press('Enter');
    const transcripts = value => page.locator('[name=listen-transcripts][value=' + value + ']')
      .evaluate(e => e.click());
    await transcripts('hide');
    await panel.waitFor({state: 'hidden'});
    await transcripts('show');
    await panel.waitFor();
    assert.equal(await page.locator('#listen-audio').evaluate(el => el.paused), true);
  }
  if (note.words?.length) {
    await panel.locator('details > summary').press('Space');
    await panel.locator('.study-word').first().waitFor();
    assert.equal(await panel.locator('dt').count(), note.words.length * 3);
  }
  if (width === 1100) {
    const ja = JSON.parse(fs.readFileSync(path.join(site, 'locale/ja.json')));
    await page.selectOption('#language', 'ja');
    await page.waitForFunction(() => document.querySelector('.study-explanation > summary').lang === 'ja');
    assert.equal(await handle.textContent(), ja['reader.hideExplanation']);
    if (!note.unscored) {
      assert.equal(await panel.locator('.study-right').textContent(), ja['study.correct'].replace('{option}', note.answer));
    }
    if (note.words?.length) assert.equal(await panel.locator('.study-body details[open] > summary').textContent(), ja['study.dictionary']);
    assert.ok((await panel.locator('.study-body').textContent()).includes(note.summary));
    await page.selectOption('#language', 'en');
    await page.waitForFunction(() => document.querySelector('.study-explanation > summary').lang === 'en');
  }
  await handle.press('Space');
  await panel.locator('.study-body').waitFor({state: 'hidden'});
  await page.locator('#' + id + ' .answer-radio').first().evaluate(el => el.click());
  assert.equal(await answers.count(), 1);
  await handle.press('Enter');
  await panel.locator('.study-body').waitFor();
  const explanations = value => page.locator('[name=explanations][value=' + value + ']').evaluate(e => e.click());
  assert.equal(await page.locator('[name=explanations]:checked').inputValue(), 'show');
  await explanations('hide');
  await panel.waitFor({state: 'hidden'});
  assert.equal(await page.locator('details.study-explanation[open]').count(), 0);
  assert.equal(await page.locator('[name=auto-grade]:checked').inputValue(), 'show');
  await explanations('show');
  await handle.waitFor();
  await handle.press('Enter');
  await panel.locator('.study-body').waitFor();
  const grade = value => page.locator('[name=auto-grade][value=' + value + ']').evaluate(e => e.click());
  await grade('hide');
  await panel.waitFor({state: 'hidden'});
  assert.equal(await page.locator('details.study-explanation[open]').count(), 0);
  await explanations('hide');
  await explanations('show');
  assert.equal(await handle.isVisible(), false);
  await grade('show');
  await handle.waitFor();
  assert.equal(await answers.count(), 1);
  assert.equal(await handle.textContent(), 'Show explanation');
  if (width === 375) {
    await page.selectOption('#language', 'ar', {force: true});
    await page.waitForFunction(() => document.querySelector('.study-explanation > summary').lang === 'ar');
    await page.locator('[name=theme][value=jlpt_paper]').first().evaluate(el => el.click());
  }
  await panels.evaluateAll(nodes => nodes.forEach(el => el.open = true));
  await page.waitForFunction(n => document.querySelectorAll('.study-body').length === n, questions.length);
  const sizes = await page.locator('.study-body').evaluateAll(nodes => nodes.filter(e =>
    e.scrollWidth > e.clientWidth + 2).map(e => e.parentNode.dataset.for));
  assert.deepEqual(sizes, [], 'horizontal overflow in ' + unit);
  assert.equal(await page.locator('.study-choice').count(), questions.reduce((n,[,q])=>n+q.choices.length,0));
  const unscored = questions.filter(([, q]) => q.unscored);
  assert.equal(await page.locator('.study-right').count(), questions.length - unscored.length);
  assert.equal(await page.locator('.study-unscored').count(), unscored.length);
  for (const [key, entry] of unscored) {
    assert(listening);
    assert.equal(entry.answer, null);
    assert.equal(await page.locator('#' + key).getAttribute('data-answer'), null);
    const review = page.locator('#' + key + ' + details.study-explanation');
    assert.equal(await review.locator('.study-unscored').count(), 1);
    assert.equal(await review.locator('.study-answer,.study-right,.study-wrong,.study-trap').count(), 0);
    assert.deepEqual((await review.locator('.study-choice > div:first-child .study-ja').allTextContents())
      .map(t => t.trim()), entry.options);
  }
  assert.equal(await page.locator('.study-discrepancy,.study-source').count(), 0);
  assert.equal(await page.locator('.study-reference a[href^="https://"][rel~="noopener"]').count(),
    questions.reduce((n,[,q]) => n + (q.links?.length || 0), 0));
  assert.equal(await answers.count(), 1);
  assert.deepEqual(errors, []);
  console.log('PASS', unit, width, questions.length, 'explanations');
  await page.close();
}

async function checkRecovery(browser, unit) {
  const {page, errors} = await reader(browser, 375);
  const name = 'assets/explanations/' + unit + '.json';
  const fallback = 'https://cdn.jsdelivr.net/gh/astraJLPT/astraJLPT-Assets@' + hosted.url(name).slice(base.length);
  let blocked = true, attempts = 0;
  await page.route(hosted.url(name), route => {
    attempts++;
    return route.abort();
  });
  await page.route(fallback, route => route.fulfill({
    headers: {'Access-Control-Allow-Origin': '*'},
    ...(blocked ? {body: '{}'} : {path: hosted.file(name)})
  }));
  const [paper, listening] = unit.split('.');
  await page.goto(origin + (listening ? 'listening/' : 'papers/') + paper + '.html');
  const retry = page.locator('.study-retry');
  await retry.waitFor();
  assert.equal(await page.locator('details.study-explanation').count(), 0);
  blocked = false;
  await retry.tap();
  const handle = page.locator('details.study-explanation > summary').first();
  await handle.waitFor();
  assert.equal(await retry.count(), 0);
  assert.equal(attempts, 2);
  async function choose(value) {
    await page.locator('#settings > summary').tap();
    await page.locator('[name=settings-view][value=behavior] + span').tap();
    await page.locator('label:has([name=explanations][value=' + value + '])').tap();
    await page.locator('#close-settings').tap();
  }
  await choose('hide');
  await page.reload();
  assert.equal(await page.locator('[name=explanations]:checked').inputValue(), 'hide');
  assert.equal(await handle.isVisible(), false);
  assert.equal(attempts, 2);
  await choose('show');
  await handle.waitFor();
  assert.equal(attempts, 3);
  assert.deepEqual(errors, []);
  console.log('PASS mobile retry, pinned fallback and saved explanation preference');
  await page.close();
}

(async () => {
  const browser = await require('playwright')[process.env.ASTRA_ENGINE || 'chromium'].launch();
  try {
    const units = process.argv.slice(2);
    if (!units.length) units.push(...Object.keys(records)
      .filter(name => name.startsWith('assets/explanations/'))
      .map(name => path.basename(name, '.json')));
    await checkRecovery(browser, units[0]);
    for (const unit of units) for (const width of [1100, 375]) await check(browser, unit, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
