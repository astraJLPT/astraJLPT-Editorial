const hosted = require('./test_assets.cjs');
// Browser regression tests for the published reader. All resources stay local.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const site = path.resolve(__dirname, '../../astraJLPT');
const {checkout, records, base} = hosted;
const notes = path.join(checkout, 'explanations');
const origin = 'http://astra.test/preview/';

async function check(browser, unit, width) {
  const page = await browser.newPage({viewport: {width, height: 875}});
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
  await handle.press('Enter');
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
  await handle.press('Space');
  await panel.locator('.study-body').waitFor({state: 'hidden'});
  await page.locator('#' + id + ' .answer-radio').first().evaluate(el => el.click());
  assert.equal(await answers.count(), 1);
  await handle.press('Enter');
  await panel.locator('.study-body').waitFor();
  const grade = value => page.locator('[name=auto-grade][value=' + value + ']').evaluate(e => e.click());
  await grade('hide');
  await panel.waitFor({state: 'hidden'});
  assert.equal(await page.locator('details.study-explanation[open]').count(), 0);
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
  assert.equal(await page.locator('.study-discrepancy').count(),questions.filter(([,q])=>q.discrepancy).length);
  assert.equal(await page.locator('.study-reference a[href^="https://"][rel~="noopener"]').count(),
    questions.reduce((n,[,q]) => n + (q.links?.length || 0), 0));
  assert.equal(await answers.count(), 1);
  assert.deepEqual(errors, []);
  console.log('PASS', unit, width, questions.length, 'explanations');
  await page.close();
}

(async () => {
  const browser = await require('playwright')[process.env.ASTRA_ENGINE || 'chromium'].launch();
  try {
    const units = process.argv.slice(2);
    if (!units.length) units.push(...Object.keys(records)
      .filter(name => name.startsWith('assets/explanations/'))
      .map(name => path.basename(name, '.json')));
    for (const unit of units) for (const width of [1100, 375]) await check(browser, unit, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
