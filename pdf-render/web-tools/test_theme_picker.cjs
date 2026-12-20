/* Compare before and after builds with --measure. No remote assets or profiles. */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), {pathToFileURL} = require('node:url');
const playwright = require('playwright');
const {host,settle} = require('./test_font_performance.cjs');
const site = path.resolve(__dirname,'../../astraJLPT');
const pages = ['listening/N1_12_2023.html','papers/N1_12_2023.html','reviews/N1_12_2023.html','levels/N1.html','index.html'];
const median = numbers => numbers.sort((a,b)=>a-b)[Math.floor(numbers.length/2)];
async function measure(server,browser) {
  const engine = browser.browserType().name();
  // Warm the local HTTP fixture, then use a fresh browser context (cold
  // browser cache) per observation. Keep network and layout time separate.
  for (const file of pages) {
    const page = await browser.newPage();
    await page.goto(server.url+file);
    await settle(page);
    if (engine==='chromium') {
      const bytes = () => page.evaluate(()=>{
        const resources = [...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')];
        return resources.filter(r=>r.transferSize).reduce(([requests,raw,gzip],r)=>
          [requests+1,raw+r.decodedBodySize,gzip+r.encodedBodySize],[0,0,0]);
      });
      const cold = await bytes();
      await page.goto(server.url+'empty.html');await page.goto(server.url+file);await settle(page);
      console.log(JSON.stringify({file,cold,repeat:await bytes()}));
    }
    await page.close();
  }
  for (const width of [1280,390]) for (const theme of ['astraJLPT_dark','8008']) {
    const startup=[],open=[];
    for (let i=0;i<Number(process.env.ASTRA_THEME_RUNS||5);i++) {
      const page=await browser.newPage({viewport:{width,height:880}});
      if (theme!=='astraJLPT_dark') await page.addInitScript(theme=>{
        localStorage.setItem('astraJLPT:web:v1:preferences',JSON.stringify({remember:true,values:{theme}}));
      },theme);
      await page.goto(server.url+pages[0]);
      const times=await page.evaluate(async()=>{
        const frame=()=>new Promise(requestAnimationFrame);
        await document.fonts.ready;await frame();await frame();
        const ready=performance.now();
        document.querySelector('#settings>summary').click();
        document.querySelector('[name=settings-view][value=appearance]').click();
        document.querySelector('.theme-catalog').closest('details').open=true;
        document.querySelector('.theme-catalog').getBoundingClientRect();
        await frame();await frame();
        return [ready,performance.now()-ready,document.body.dataset.theme];
      });
      assert.equal(times[2],theme);
      startup.push(Math.round(times[0]));open.push(Math.round(times[1]));
      await page.close();
    }
    console.log(JSON.stringify({engine,width,theme,ready:median(startup),open:median(open)}));
  }
}
async function check(server,browser) {
  const page=await browser.newPage();
  await page.goto(pathToFileURL(path.join(site,pages[0])).href);
  assert.equal(await page.locator('[name=theme]').count(),190);
  await page.goto(server.url+pages[0]);
  await page.locator('#settings>summary').click();
  await page.locator('[name=settings-view][value=appearance]').evaluate(n=>n.click());
  await page.locator('.theme-catalog').evaluate(n=>n.closest('details').open=true);
  const first=page.locator('.theme-catalog input').first();
  await first.evaluate(n=>n.click());await first.focus();await first.press('ArrowRight');
  const selected=await page.locator('.theme-catalog input').nth(1).inputValue();
  assert.equal(await page.locator('body').getAttribute('data-theme'),selected);
  await page.reload();
  assert.equal(await page.locator('[name=theme]:checked').inputValue(),selected);
  await page.close();
  for (const failure of ['no-script','theme-data','app']) {
    const fallback=await browser.newPage({javaScriptEnabled:failure!=='no-script'});
    const errors=[];
    fallback.on('pageerror',e=>errors.push(e.message));
    let blocked = false;
    if (failure!=='no-script') await fallback.route('**/assets/'+failure+'.js*',r=>{blocked=true;return r.abort();});
    await fallback.goto(server.url+pages[0]);
    assert.equal(blocked,failure!=='no-script');
    assert.ok(await fallback.locator('.listen-item').first().isVisible());
    assert.ok(await fallback.locator('#listen-source').isVisible());
    assert.equal(await fallback.locator('.originals input').count(),3);
    if (failure==='theme-data') {
      await fallback.locator('.listen-choices label').first().click();
      assert.equal(await fallback.locator('.listen-choices input:checked').count(),1);
      assert.equal(await fallback.locator('#theme-search').isVisible(),false);
      assert.equal(await fallback.locator('.listen-choices input:checked').getAttribute('data-correct'),'false');
    }
    if (failure==='no-script') {
      const bg=()=>fallback.locator('body').evaluate(n=>getComputedStyle(n).backgroundColor);
      const before=await bg();
      await fallback.locator('#theme-jlpt_paper').evaluate(n=>n.click());
      assert.notEqual(await bg(),before);
    }
    assert.deepEqual(errors,[]);
    await fallback.close();
  }
  console.log('PASS local file, palette keyboard navigation, restore and asset fallbacks',browser.browserType().name());
}
(async()=>{
  const server=await host();
  server.select('candidate');
  try {
    for (const type of [playwright.chromium,playwright.firefox]) {
      const browser=await type.launch();
      try {
        if (process.argv.includes('--measure')) await measure(server,browser);
        else await check(server,browser);
      } finally { await browser.close(); }
    }
    assert.deepEqual(server.errors,[]);
  } finally {server.server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
