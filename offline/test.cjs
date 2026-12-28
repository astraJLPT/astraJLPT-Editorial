// Exercise the packaged reader with a fresh profile and no external requests.
const assert = require('node:assert/strict');
const {chromium} = require('playwright-core');
const base = process.argv[2] || 'http://127.0.0.1:8766/';

async function test(browser) {
  const page = await browser.newPage({serviceWorkers: 'block'});
  const failures = [];
  page.on('pageerror', err => failures.push(err.message));
  page.on('response', res => {
    if (res.status() >= 400) failures.push(res.status() + ' ' + res.url());
  });
  await page.route('**/*', route => {
    const url = route.request().url();
    if (url.startsWith(base)) return route.continue();
    failures.push('External request ' + url);
    return route.abort();
  });
  try {
    await page.goto(base);
    await page.goto(base + 'levels/N1.html');
    await page.locator('img[src*="/covers/"]').first().evaluate(img => {
      img.loading = 'eager';
      return img.decode();
    });
    await page.goto(base + 'papers/N1_07_2010.html');
    await page.locator('.study-explanation > summary').first().click();
    await page.locator('.study-body').first().waitFor();
    await page.selectOption('#language', 'ja', {force: true});
    await page.waitForFunction(() => document.documentElement.lang === 'ja');
    await page.locator('.answer-radio').first().evaluate(el => el.click());
    await page.reload();
    await page.locator('.answer-radio:checked').first().waitFor({state: 'attached'});
    await page.waitForFunction(() => document.documentElement.lang === 'ja');
    const pdfs = await page.locator('.paper-nav a[data-rubi-only]').all();
    assert.equal(pdfs.length, 2);
    for (const link of pdfs) {
      const signature = await link.evaluate(async el => {
        const response = await fetch(el.href);
        return (await response.blob()).slice(0, 5).text();
      });
      assert.equal(signature, '%PDF-');
    }
    await page.locator('.paper-nav a.listening-link').click();
    await page.locator('.listen-play').first().click();
    await page.waitForFunction(() => {
      const player = document.querySelector('audio');
      return player.currentTime > 0 && !player.paused && player.readyState >= 3;
    });
    await page.locator('audio').evaluate(audio => audio.pause());
    const bytes = await page.locator('#listen-source').evaluate(async link => {
      const response = await fetch(link.href, {headers: {Range: 'bytes=4-7'}});
      return [response.status, await response.text()];
    });
    assert.deepEqual(bytes, [206, 'ftyp']);
    await page.goto(base + 'listening/N3_07_2019.html');
    await page.locator('img[src*="/listening-figures/"]').first().evaluate(img => {
      img.loading = 'eager';
      return img.decode();
    });
    await page.goto(base + 'reviews/N3_12_2026.html');
    await page.locator('a[href$=".jpg"]').first().evaluate(async el => {
      const image = new Image();
      image.src = el.href;
      await image.decode();
    });
  } finally {
    assert.deepEqual(failures, []);
  }
  console.log('Offline browser checks passed.');
}

(async () => {
  const browser = await chromium.launch({channel: process.env.BROWSER || 'chromium'});
  try { await test(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
