const hosted = require('./test_assets.cjs');
/* Static inventory plus browser tests. Set ASTRA_LIVE_AUDIO=1 to stream remote test clips. */
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const site = path.resolve(__dirname, '../../astraJLPT');
const keys = require('../web-src/listening-keys.json');
const read = name => fs.readFileSync(path.join(site, name), 'utf8');
const origin = 'http://reader.test/astraJLPT-Editorial/';
const live = process.env.ASTRA_LIVE_AUDIO === '1';

function inventory() {
  const units = new Set();
  const identity = createHash('sha256'), base = createHash('sha256'), transcript = createHash('sha256');
  const ruby = /<ruby>([0-9０-９]*[\p{Script=Han}々]+)<rt aria-hidden="true">([ぁ-ゖー]+)<\/rt><\/ruby>/gu;
  const diagrams = {};
  let printed = 0, options = 0, annotated = 0, notes = 0, checks = 0, readings = 0;
  const catalogs = [1,2,3].map(n => read('levels/N' + n + '.html')).join('');
  for (const unit of [...Object.keys(keys),'N1_07_2025']) {
    const page = read((keys[unit] ? 'listening/' : 'papers/') + unit + '.html');
    for (const suffix of ['','-norubi']) {
      const file = 'assets/listening-pdfs' + suffix + '/' + unit + '.pdf';
      const link = 'href="' + hosted.url(file) + '"';
      assert.equal(catalogs.split(link).length,2,file);
      assert.equal(page.split(link).length,2,file);
      assert.ok(fs.statSync(hosted.file(file)).size > 0,file);
    }
  }
  let matched = 0, cues = 0, groups = 0, answers = 0, verified = 0;
  for (const folder of ['papers','listening']) {
    for (const file of fs.readdirSync(path.join(site,folder)).sort()) {
      const page = read(folder + '/' + file);
      const unit = file.replace('.html','');
      if (folder === 'papers') {
        assert.doesNotMatch(page, /listen-(?:audio|choices)|id="listening"|listening\.(?:css|woff2)/);
        const links = page.split('href="../listening/' + unit + '.html"').length - 1;
        assert.equal(links, keys[unit] && !/_(07_2011|12_2016)$/.test(unit) ? 2 : 0,unit);
        if (links) {
          const bar = page.match(/data-practice="bottom"[^>]*>(.*?)<\/div>/s)?.[1];
          assert.ok(bar?.includes('href="../listening/' + unit + '.html"'),unit);
          assert.doesNotMatch(page.match(/class="paper-end">(.*?)<\/div>/s)[1],/listening-link/,unit);
        }
        assert.ok(!page.includes('listening.js') && !page.includes('href="#listening"'), unit);
        continue;
      }
      const [level,month,year] = unit.split('_');
      const name = 'JLPT-' + level + '-' + year + '-' + month;
      const link = '../' + folder + '/' + file;
      assert.ok(catalogs.includes('href="' + link + '"'), unit);
      assert.equal(units.has(unit), false);
      units.add(unit);
      const main = page.split('<main id="content" class="listen-paper">')[1].split('</main>')[0];
      const previous = readings;
      for (const hash of [identity,base,transcript]) hash.update(unit+'\n');
      for (const [tag] of main.matchAll(/<article [^>]*>|<fieldset [^>]*>|<input class="answer-radio" [^>]*>/g))
        identity.update(tag+'\n');
      for (const [tag] of main.matchAll(/<span class="option-text">.*?<\/span>|<p lang="ja" dir="ltr">.*?<\/p>|<div lang="ja" dir="ltr">.*?<\/div>/gs)) {
        const withoutWords = tag.replace(ruby,'');
        assert.doesNotMatch(withoutWords,/[\p{Script=Han}々]|<ruby|<rt|<rp/u,unit+' '+tag);
        base.update(tag.replace(ruby,'$1').replaceAll('<wbr>','')+'\n');
        const count = (tag.match(ruby)||[]).length;
        readings += count;
        if (tag.startsWith('<span')) {
          options++;
          if (count) annotated++;
        } else {
          assert.ok(count,unit);
          if (tag.startsWith('<p')) notes++;
          else checks++;
        }
      }
      for (const [,table] of main.matchAll(/<figure class="listen-diagram" [^>]*>(.*?)<\/figure>/gs)) {
        assert.doesNotMatch(table.replace(ruby,''),/[\p{Script=Han}々]|<ruby|<rt|<rp/u,unit);
        readings += (table.match(ruby)||[]).length;
        diagrams[unit] = [...table.matchAll(/<tr>(.*?)<\/tr>/gs)].map(([,row])=>
          row.replace(ruby,'$1($2)').replace(/<[^>]+>|\s+/g,''));
      }
      assert.equal((main.match(/<ruby/g)||[]).length,readings-previous,unit+' readings outside printed tasks');
      assert.doesNotMatch(main,/<img [^>]*alt="[^"]*<|<details class="listen-self-check" open/);
      for (const [block] of main.matchAll(/<details class="listen-transcript">.*?<\/details>/gs)) {
        assert.doesNotMatch(block,/<ruby|<rt|<rp|<button/);
        for (const [,cue] of block.matchAll(/<div role="button" tabindex="0" (data-cue="\d+" data-end="\d+" lang="ja" dir="ltr">[^<]*)<\/div>/g))
          transcript.update(cue+'\n');
      }
      assert.doesNotMatch(page,/id="timer-banner"|class="section-nav"|id="score-dialog"/);
      assert.equal((page.match(/class="listen-nav"/g)||[]).length,1);
      const written = !/_(07_2011|12_2016)$/.test(unit);
      assert.equal(page.split('href="../papers/' + file + '"').length - 1,written ? 2 : 0);
      if (written) matched++;
      const source = page.match(/href="([^"]+)" id="listen-source"/)[1];
      const url = new URL(source);
      assert.equal(url.origin, 'https://media.githubusercontent.com');
      assert.match(url.pathname,/^\/media\/astraJLPT\/JLPT-Choukai-audiobook\/[0-9a-f]{40}\/exams\//);
      assert.ok(url.pathname.endsWith('/exams/' + level + '/' + year + '-' + month + '/' + name + '.m4a'));
      assert.equal((page.match(/<audio\b/g)||[]).length, 1);
      assert.match(page, /<audio preload="none" id="listen-audio"><\/audio>/);
      assert.equal((page.match(/<h2 lang="ja" dir="ltr" id="listen-\d"/g)||[]).length, 5);
      const rows = page.split(/<h2 lang="ja" dir="ltr" id="listen-\d"/).slice(1);
      for (const [i,row] of rows.entries()) {
        const fields = [...row.matchAll(/<fieldset class="listen-choices [^>]*?(?: data-answer="(\d)")?>(.*?)<\/fieldset>/gs)];
        const expected = keys[unit][i];
        assert.equal(fields.map(m => m[1] || '?').join(''), expected, unit + ' section ' + (i+1));
        for (const [,answer,field] of fields) {
          assert.ok(field.includes('name="listen-' + (i+1) + '-'));
          const labels = (field.match(/class="option-text"/g)||[]).length;
          if (labels) { assert.equal(labels,4); printed++; }
          else assert.doesNotMatch(field,/<ruby/);
          if (!answer) continue;
          assert.ok(field.includes('value="' + answer + '"'));
          verified++;
        }
      }
      let end = 0;
      for (const [,start,stop,body] of page.matchAll(/data-start="(\d+)" data-stop="(\d+)"(.*?)<\/article>/gs)) {
        groups++;
        const times = [...body.matchAll(/data-cue="(\d+)" data-end="(\d+)"/g)];
        assert.equal(start,times[0][1]);
        assert.equal(stop,times.at(-1)[2]);
        for (const [,a,b] of times) {
          assert.ok(end <= +a && b-a >= 300,unit+' replay '+a+'–'+b);
          end = +b;
          cues++;
        }
        answers += (body.match(/<fieldset/g)||[]).length;
      }
    }
  }
  assert.deepEqual([units.size, matched, groups, cues, answers], [94,88,2861,40941,2924]);
  assert.match(read('listening/N1_07_2021.html'), /data-cue="24100" data-end="24720"[^>]*>はい。<\/div>/);
  assert.match(read('listening/N3_12_2023.html'), /data-cue="388855" data-end="391280"[^>]*>今からチケットをお配りします。<\/div>/);
  assert.equal(verified, 2923);
  assert.deepEqual([printed,options,annotated,notes,checks],[1206,4824,4287,7,1]);
  assert.deepEqual(diagrams,{
    N2_07_2021:['指定券(していけん)・乗車券(じょうしゃけん)申込(もうしこみ)用紙(ようし)','お名前(なまえ)',
      '乗車日(じょうしゃび)列車名(れっしゃめい)乗車(じょうしゃ)区間(くかん)',
      '新幹線(しんかんせん)指定席(していせき)1','自由席(じゆうせき)2',
      '特急(とっきゅう)指定席(していせき)3','自由席(じゆうせき)4'],
    N3_07_2012:['Aコーヒー300円(えん)Bこうちゃ300円(えん)Cケーキ400円(えん)',
      'Dアイスクリーム300円(えん)Eカレーライス700円(えん)Fピザ1,300円(えん)']
  });
  // Pin contextual readings that a single dictionary lookup can get wrong.
  for (const [unit,id,word,kana] of [
    ['N3_12_2019','1-6-1-1','9日','ここのか'],
    ['N3_07_2024','2-6-1-1','4日','よっか'],
    ['N3_07_2024','2-6-1-4','27日','にじゅうしちにち'],
    ['N3_12_2022','2-3-1-4','1日','いちにち'],
    ['N2_12_2010','2-6-1-3','3千','さんぜん'],
    ['N1_12_2023','1-1-1-3','工場','こうば'],
    ['N3_07_2024','1-6-1-1','工場','こうじょう'],
    ['N2_12_2017','1-1-1-2','開','ひら'],
    ['N2_07_2010','2-3-1-3','開','あ'],
    ['N1_07_2018','5-3-2-1','赤山','あかやま'],
    ['N3_12_2024','1-6-1-2','市場','いちば']
  ]) {
    const option = read('listening/'+unit+'.html').split('for="listen-'+id+'"')[1].split('</label>')[0];
    assert.ok(option.includes('<ruby>'+word+'<rt aria-hidden="true">'+kana+'</rt></ruby>'),unit+' '+id);
  }
  // Identity includes the options-grid class on printed fields. Printed text
  // includes the eleven reviewed choice corrections in listening-review.md.
  assert.equal(identity.digest('hex'),'7957608ff6b045657f8c88e13ab9fcb1718aa1bdfbaa9ca552872c2adc768455','IDs, keys, replay bounds and radios');
  assert.equal(base.digest('hex'),'8d83664c6ca3200b816de5f83bc59169af951baa3bc51aec14081b85af31bf0a','printed base text');
  assert.equal(transcript.digest('hex'),'6c9eba6fdfb918cb4d63df6179e1d6036f5556e0256afdfe9075302de971d461','cue text and timestamps');
  console.log('PASS',readings,'readings in',annotated,'choices,',notes,'notes, one self-check and two diagrams');
  assert.equal(keys.N3_07_2026[0][0], '?');
  assert.match(read('listening/N3_12_2012.html'), /id="listen-1-1".*?data-answer="4".*?option-number">4<\/span><span class="option-text">イエ/s);
  assert.match(read('listening/N3_07_2010.html'), /id="listen-1-1".*?data-answer="1"/s);
  console.log('PASS listening inventory and cue ranges,',verified,'verified answers');
}

async function checkFontReuse(browser) {
  // Playwright's route interception disables caching. Use the test HTTP server
  // for this check and the same versioned URLs as a normal written visit.
  const {host,settle} = require('./test_font_performance.cjs');
  const server = await host();
  server.select('candidate');
  try {
    const page = await browser.newPage({viewport:{width:390,height:844}});
    await page.goto(server.url + 'papers/N1_12_2023.html');
    await settle(page);
    assert.ok(server.transfers.length);
    assert.ok(server.transfers.every(r => !r.url.includes('listening')));
    const before = server.transfers.length;
    await page.locator('.listening-link').first().click();
    await page.waitForURL('**/listening/N1_12_2023.html');
    await page.waitForLoadState();
    await page.locator('.listen-transcript').evaluateAll(nodes => nodes.forEach(n => n.open = true));
    await settle(page);
    const extra = server.transfers.slice(before).map(r => r.url.split('/').at(-1).split('?')[0]);
    assert.deepEqual(extra.sort(), ['listening-heading.woff2','listening.woff2']);
    await page.reload();
    await settle(page);
    assert.equal(server.transfers.length, before + extra.length);
    await page.locator('header select').selectOption('ar');
    await page.waitForFunction(() => document.documentElement.lang === 'ar');
    await settle(page);
    const session = await page.context().newCDPSession(page);
    await session.send('DOM.enable');
    await session.send('CSS.enable');
    async function usedFonts(selector) {
      const {root} = await session.send('DOM.getDocument');
      const {nodeId} = await session.send('DOM.querySelector', {nodeId: root.nodeId, selector});
      return (await session.send('CSS.getPlatformFontsForNode', {nodeId})).fonts;
    }
    const platform = font => !font.isCustomFont && font.glyphCount > 1;
    assert.ok((await usedFonts('#listen-hint')).some(platform));
    assert.ok((await usedFonts('.listen-choices .option-text')).some(f => f.isCustomFont && /Ryumin/i.test(f.familyName)));
    await page.goto(server.url + 'levels/N1.html');
    await page.waitForFunction(() => document.documentElement.lang === 'ar');
    await settle(page);
    assert.equal(await page.locator('.listening-only h2').innerText(), JSON.parse(read('locale/ar.json'))['listen.only']);
    assert.ok((await usedFonts('.listening-only h2')).some(platform));
    assert.deepEqual(server.errors, []);
    await page.close();
    console.log('PASS shared font cache, listening supplements and Arabic fallback');
  } finally { server.server.close(); }
}

async function serve(context, requests) {
  await context.route('**/*', route => {
    const url = route.request().url();
    // WebKit routes same-origin object URLs through Playwright too.
    if (url.startsWith('blob:'+new URL(origin).origin+'/')) return route.continue();
    if (url.startsWith(origin)) {
      const local = new URL(url).pathname.slice(new URL(origin).pathname.length);
      return route.fulfill({path:path.join(site,local)});
    }
    if (url.startsWith(hosted.base)) return hosted.serve(route);
    requests.push(url);
    return live && url.startsWith('https://media.githubusercontent.com/media/astraJLPT/JLPT-Choukai-audiobook/')
      ? route.continue() : route.abort();
  });
}

async function checkTranscriptLookup(browser) {
  const page = await browser.newPage();
  try {
    await serve(page.context(),[]);
    await page.goto(origin+'listening/N1_12_2025.html');
    await page.locator('.listen-transcript summary').first().click();
    const cue = page.getByRole('button',{name:'今日取材した寿司屋、いい記事になりそうだね。'});
    await cue.scrollIntoViewIfNeeded();
    const {left,right,y,start} = await cue.evaluate(async line => {
      await document.fonts.ready;
      const audio = document.querySelector('audio');
      Object.defineProperties(audio,{src:{writable:true},readyState:{value:1},currentTime:{writable:true}});
      window.plays = [];
      audio.play = async () => window.plays.push(audio.currentTime);
      const range = document.createRange(), offset = line.textContent.indexOf('寿司屋');
      range.setStart(line.firstChild,offset);
      range.setEnd(line.firstChild,offset+3);
      const {left,right,top,height} = range.getBoundingClientRect();
      return {left:left+2,right:right-2,y:top+height/2,start:Number(line.dataset.cue)/1000};
    });
    await cue.click();
    await cue.press('Enter');
    await cue.press('Space');
    assert.deepEqual(await page.evaluate(()=>window.plays),[start,start,start]);
    // A lookup or a drag across a word must leave playback alone.
    await page.mouse.move(left,y);
    await page.mouse.down();
    await page.mouse.move(right,y,{steps:8});
    await page.mouse.up();
    assert.equal(await page.evaluate(()=>getSelection().toString()),'寿司屋');
    await cue.click({modifiers:['Shift']});
    assert.deepEqual(await page.evaluate(()=>window.plays),[start,start,start]);
    console.log('PASS selectable transcript text and pointer/keyboard replay');
  } finally { await page.close(); }
}

async function checkTranscriptSetting(browser) {
  const context = await browser.newContext();
  try {
    await serve(context,[]);
    const page = await context.newPage();
    await page.goto(origin+'listening/N2_12_2023.html');
    const options = page.locator('[data-settings=behavior] [name=listen-transcripts]+span:visible');
    const summaries = page.locator('.listen-transcript summary:visible');
    const total = await page.locator('.listen-item').count();
    assert.equal(await summaries.count(),total);
    await page.locator('#listen-1-3 label').first().click();
    await page.locator('#listen-1-3 .listen-transcript summary').click();
    await page.locator('#settings > summary').click();
    assert.equal(await options.count(),2);
    assert.ok(await page.locator('[name=listen-transcripts][value=show]').isChecked());
    await page.locator('[name=listen-transcripts][value=hide]+span').click();
    assert.equal(await summaries.count(),0);
    assert.equal(await page.locator('.listen-transcript[open],#listen-hint:visible').count(),0);
    assert.ok(await page.locator('#listen-1-3 .answer-radio').first().isChecked());
    assert.ok(await page.locator('#listen-1-3 .listen-play').isVisible());

    const other = await context.newPage();
    await other.goto(origin+'listening/N3_07_2026.html');
    assert.ok(await other.locator('[name=listen-transcripts][value=hide]').isChecked());
    assert.equal(await other.locator('.listen-transcript:visible').count(),0);
    assert.ok(await other.locator('.listen-self-check').isVisible());
    await other.locator('#settings > summary').click();
    await other.locator('[name=listen-transcripts][value=show]+span').click();
    await page.locator('#listen-hint').waitFor({state:'visible'});
    assert.equal(await summaries.count(),total);
    assert.equal(await page.locator('.listen-transcript[open]').count(),0);
    console.log('PASS transcript visibility, independent question controls and cross-paper preference');
  } finally { await context.close(); }
}

async function checkAudioRecovery(browser) {
  const context = await browser.newContext(), requests = [], errors = [];
  try {
    await serve(context,requests);
    const page = await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin+'listening/N1_07_2021.html');
    const result = await page.evaluate(async () => {
      const a = document.querySelector('audio'), toggle = document.querySelector('#listen-toggle');
      const source = document.querySelector('#listen-source').href;
      const cue = document.querySelector('[data-cue="24100"]');
      const downloads = [], plays = [], fetch = window.fetch;
      // Reject the stream through both the media event and play promise.
      // Hold the response so another click can change or cancel the request.
      window.fetch = (url,options) => url !== source ? fetch(url,options) :
        new Promise(resolve=>downloads.push({signal:options.signal,resolve}));
      Object.defineProperties(a,{
        src:{get:()=>a.url,set:url=>{a.url=url;a.error=null;}},
        readyState:{value:0,writable:true}, currentTime:{value:0,writable:true},
        error:{value:null,writable:true}, paused:{value:true,writable:true}
      });
      a.hasAttribute = name => name === 'src' && !!a.url;
      a.load = () => {a.url='';a.error=null;a.readyState=0;};
      a.pause = () => {a.paused=true;};
      a.play = async () => {
        plays.push(a.src);
        if (a.src === source) {
          a.error = {code:4};
          a.dispatchEvent(new Event('error'));
          throw new DOMException('Unsupported stream','NotSupportedError');
        }
        a.readyState=1;
        a.dispatchEvent(new Event('loadedmetadata'));
        a.paused=false;
        a.dispatchEvent(new Event('play'));
      };
      const finish = async request => {
        request.resolve(new Response('recording',{headers:{'Content-Type':'application/octet-stream'}}));
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      };
      document.querySelector('.listen-play').click();
      const loading = toggle.getAttribute('aria-label');
      toggle.click();
      await finish(downloads[0]);
      const cancelled = downloads[0].signal.aborted && plays.length===1 && a.paused;
      document.querySelector('.listen-play').click();
      cue.click();
      await finish(downloads[1]);
      const blobURL = a.src, data = await (await fetch(blobURL)).blob();
      const started = a.currentTime;
      a.currentTime = 24.73;
      a.dispatchEvent(new Event('timeupdate'));
      const stopped = a.paused;
      cue.click();
      const reused = a.src===blobURL && !a.paused;
      a.error = {code:4};
      a.dispatchEvent(new Event('error'));
      const link = document.querySelector('#listen-message a');
      const download = link.href===blobURL && link.download;
      window.dispatchEvent(new Event('pagehide'));
      const released = await fetch(blobURL).then(()=>false,()=>true);
      return {loading,cancelled,started,stopped,reused,download,released,requests:downloads.length,
        plays:plays.length,type:data.type,content:await data.text()};
    });
    assert.deepEqual(result,{loading:'Pause',cancelled:true,started:24.1,stopped:true,reused:true,
      download:'JLPT-N1-2021-07.m4a',released:true,requests:2,plays:4,type:'audio/mp4',content:'recording'});
    assert.deepEqual(errors,[]);
    assert.deepEqual(requests,[]);
    console.log('PASS rejected stream, cancel, latest cue, typed audio reuse, download and release');
  } finally { await context.close(); }
}

async function checkReviewClock(browser) {
  const server = await require('./test_font_performance.cjs').host();
  server.select('candidate');
  const context = await browser.newContext();
  try {
    await context.addInitScript(() => { Date.now = () => Number(localStorage.fakeNow || 1000000); });
    const page = await context.newPage(), unit = 'N1_12_2023.html';
    const written = server.url+'papers/'+unit, listening = server.url+'listening/'+unit;
    const advance = ms => page.evaluate(ms => localStorage.fakeNow = String(Date.now()+ms),ms);
    const record = () => page.evaluate(() => JSON.parse(localStorage['astraJLPT:web:v1:timer3:N1_12_2023']));
    const grade = () => page.locator('[data-grade]').first().evaluate(n => n.click());
    await page.goto(written);
    await advance(7000);
    assert.equal(await page.evaluate(() => {
      document.querySelector('[name=auto-grade][value=hide]').click();
      const first = document.querySelectorAll('.paper .answer-radio[value="1"]');
      for (const radio of first) radio.click();
      return first.length;
    }),66);
    const completed = await record();
    assert.deepEqual([completed.frozen,completed.running,completed.elapsed,completed.realElapsed],[true,true,7000,7000]);
    await advance(3000);
    await page.locator('.listening-link').first().click();
    await page.waitForURL(listening);
    await advance(56000);
    await page.locator('.listen-written').last().click();
    await page.waitForURL(written);
    await advance(5000);
    await grade();
    const result = await record();
    assert.deepEqual([result.elapsed,result.realElapsed],[7000,15000],JSON.stringify(result));
    assert.match(await page.locator('#score-real-time').textContent(),/^0:00:15 /);
    await page.locator('#score-dialog').evaluate(n => n.close());
    await grade();
    await advance(2000);
    await grade();
    assert.equal((await record()).realElapsed,17000);
    await page.locator('#score-dialog').evaluate(n => n.close());
    await page.locator('[data-practice=bottom] .listening-link').click();
    await page.waitForURL(listening);
    await advance(91000);
    await page.goBack();
    await page.waitForURL(written);
    await advance(1000);
    await page.reload();
    await advance(1000);
    await grade();
    assert.equal((await record()).realElapsed,19000);
    await page.locator('#score-dialog').evaluate(n=>n.close());
    await grade();
    const other=await context.newPage();
    await other.goto(written);
    await page.locator('.listening-link').first().click();
    await page.waitForURL(listening);
    await other.bringToFront();
    await other.waitForFunction(()=>!document.hidden && JSON.parse(localStorage['astraJLPT:web:v1:timer3:N1_12_2023']).running);
    await advance(4000);
    await other.locator('[data-grade]').first().evaluate(n=>n.click());
    assert.equal((await record()).realElapsed,23000);
    await other.close();
    console.log('PASS completed written review excludes listening through both links, Back and reload');
  } finally { await context.close(); server.server.close(); }
}

function buttonAppearance(el) {
  const style = getComputedStyle(el);
  return [style.backgroundColor,style.color,style.border,style.borderRadius,style.padding,style.font,style.textDecorationLine];
}

async function checkWrittenActions(page) {
  const original = page.viewportSize();
  const bar = page.locator('[data-practice=bottom]');
  const listen = bar.locator('.listening-link');
  const select = (name,value) => page.locator('[name='+name+'][value='+value+']').evaluate(n => n.click());
  const checkRow = async selector => {
    const [action,link] = await Promise.all([bar.locator(selector).boundingBox(),listen.boundingBox()]);
    assert.ok(action && link && action.y === link.y && action.x + action.width < link.x);
    assert.ok(action.x >= 0 && link.x + link.width <= page.viewportSize().width);
  };
  await checkRow('#llm-export');
  assert.deepEqual(await listen.evaluate(buttonAppearance),await bar.locator('#llm-export').evaluate(buttonAppearance));
  assert.deepEqual(await page.locator('.listening-link').allInnerTexts(),['Listening →','Listening →']);
  await page.setViewportSize({width:320,height:800});
  await checkRow('#llm-export');
  await select('auto-grade','hide');
  await checkRow('[data-grade]');
  await select('auto-grade','show');
  await select('llm-enabled','no');
  assert.ok(await listen.isVisible());
  assert.equal(await bar.locator('button:visible').count(),0);
  await select('llm-enabled','yes');
  await page.setViewportSize(original);
}

async function checkSwitching(browser) {
  const context = await browser.newContext(), errors = [], requests = [];
  context.setDefaultTimeout(6000);
  context.on('page', page => page.on('pageerror', e => errors.push(e.message)));
  await serve(context,requests);
  const page = await context.newPage();
  const unit = 'N1_12_2023', written = origin+'papers/'+unit+'.html', listening = origin+'listening/'+unit+'.html';
  const saved = kind => page.evaluate(k => JSON.parse(localStorage.getItem(k)),'astraJLPT:web:v1:'+kind+':'+unit);
  const toAudio = page.locator('.listening-link').first(), toPaper = page.locator('.listen-written').first();
  for (const hash of ['#listen-3-2','#listening']) {
    await page.goto(written+hash);
    await page.waitForURL(listening+(hash === '#listening' ? '' : hash));
    assert.equal(await saved('timer3'),null);
  }
  await page.goto(written);
  await checkWrittenActions(page);
  const fail = kind => page.evaluate(kind => {
    window.original ??= Storage.prototype.setItem;
    Storage.prototype.setItem = function(k,v) {
      if (kind && k.includes(':'+kind+':')) throw new DOMException('full','QuotaExceededError');
      return window.original.call(this,k,v);
    };
  },kind);
  const answer = page.locator('.paper .answer-radio').first();
  await fail('paper3');
  await answer.evaluate(r => r.click());
  await toAudio.click();
  assert.equal(page.url(),written);
  assert.ok(await answer.isChecked());
  await fail('timer3');
  await toAudio.click();
  assert.equal(page.url(),written);
  assert.ok(await answer.isChecked());
  assert.equal((await saved('timer3')).running,true);
  assert.equal(await page.locator('#timer-banner').getAttribute('data-paused'),'false');
  await fail(null);
  await toAudio.click();
  await page.waitForURL(listening);
  assert.equal((await saved('timer3')).running,false);
  const back = page.locator('.listen-end .listen-written');
  assert.deepEqual(await back.evaluate(buttonAppearance),await page.locator('#llm-export').evaluate(buttonAppearance));
  assert.equal(await back.innerText(),'Written paper →');
  assert.equal(await page.locator('.paper-nav .listen-written.grade-button').count(),0);
  await fail('listening');
  const choice = page.locator('#listen-1-1 label').first();
  await choice.click();
  await toPaper.click();
  assert.equal(page.url(),listening);
  assert.ok(await choice.isChecked());
  await fail(null);
  await toPaper.click();
  await page.waitForURL(written);
  assert.ok(await answer.isChecked());
  assert.equal((await saved('listening')).answers['listen-1-1-1'],'1');

  // The originating tab is the sole copy when the user opts out of storage.
  await page.locator('#remember').evaluate(r => r.click());
  await page.locator('#forget-dialog .warning-confirm').click();
  const [second] = await Promise.all([context.waitForEvent('page'),toAudio.click()]);
  await second.waitForURL(listening);
  assert.equal(page.url(),written);
  assert.ok(await answer.isChecked());
  const otherChoice = second.locator('#listen-1-1 label').first();
  await otherChoice.click();
  const [third] = await Promise.all([context.waitForEvent('page'),second.locator('.listen-written').first().click()]);
  await third.waitForURL(written);
  assert.equal(second.url(),listening);
  assert.ok(await otherChoice.isChecked());
  assert.equal(await saved('listening'),null);
  assert.deepEqual(errors,[]);
  assert.deepEqual(requests,[]);
  await context.close();
  console.log('PASS old bookmarks, failed writes and switching readers with saving disabled');
}

async function checkExport(browser) {
  const context=await browser.newContext(), requests=[], errors=[];
  context.setDefaultTimeout(6000);
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  await serve(context,requests);
  await context.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}}));
  const page=await context.newPage(), url=origin+'listening/N1_12_2023.html';
  const click=selector=>page.locator(selector).first().evaluate(n=>n.click());
  const copy=async()=>{
    await page.evaluate(()=>window.copied=null);
    await click('#llm-export');
    const text=await page.evaluate(()=>window.copied);
    assert.ok(text);
    assert.doesNotMatch(text,/file:\/\/|blob:|base64,|[A-Z]:\\\\/);
    return JSON.parse(text.split('```json\n')[1].split('\n```')[0]);
  };
  await page.goto(url);
  assert.deepEqual((await copy()).sections,[]);
  await click('#listen-5-2-1-1');await click('#listen-5-2-2-1');await click('#listen-5-2-2-3');
  const wrong=await copy(), pair=wrong.sections[0].groups[0];
  assert.equal(wrong.component,'listening');
  assert.equal(wrong.answer_basis,'first_graded_choice');
  assert.deepEqual([wrong.correct_answers,wrong.total_questions],[1,30]);
  assert.deepEqual([wrong.sections.length,wrong.sections[0].number,pair.number,pair.questions.length],[1,5,2,1]);
  assert.deepEqual([pair.questions[0].subquestion,pair.questions[0].user_answer,pair.questions[0].current_answer],[2,1,3]);
  await click('[name=llm-scope][value=full]');
  const all=await copy(), printed=all.sections[0].groups[0], spoken=all.sections[2].groups[3];
  assert.deepEqual(printed.questions[0].options,['けいやくしょをかくにんする','山下食品に納品に行く',
    '工場に納品日の変更を依頼する','山下食品と打ち合わせをする']);
  await click('#rubi-hide');
  assert.deepEqual(await copy(),all);
  await click('#rubi-show');
  assert.equal(printed.recording_url,await page.locator('#listen-source').getAttribute('href'));
  assert.deepEqual([spoken.number,spoken.questions[0].choice_count,spoken.questions[0].options],[4,4,undefined]);
  const transcript=await page.locator('[data-cue]').evaluateAll(nodes=>nodes.map(n=>({
    start_ms:Number(n.dataset.cue),end_ms:Number(n.dataset.end),text:n.textContent})));
  assert.deepEqual(all.sections.flatMap(s=>s.groups.flatMap(g=>g.transcript)),transcript);
  assert.equal(await page.locator('.listen-transcript[open]').count(),0);
  await page.locator('header select').selectOption('ar');
  await page.waitForFunction(()=>document.documentElement.lang==='ar');
  assert.deepEqual(await copy(),all);
  await click('[name=auto-grade][value=hide]');
  assert.equal(await page.locator('#llm-export').isVisible(),false);
  await page.evaluate(()=>window.copied=null);await click('#llm-export');
  assert.equal(await page.evaluate(()=>window.copied),null);
  await click('#listen-1-1-1-1');await click('.listen-check');
  const snapshot=await copy();
  assert.equal(snapshot.answer_basis,'grade_now_snapshot');
  assert.equal(snapshot.sections[0].groups[0].questions[0].user_answer,1);
  const other=await context.newPage();await other.goto(url);
  await other.locator('#listen-1-1 label').nth(2).click();
  await page.waitForFunction(()=>document.querySelector('#listen-1-1-1-3').checked);
  assert.deepEqual(await copy(),snapshot);
  await other.close();
  await page.evaluate(()=>{navigator.clipboard.writeText=()=>Promise.reject(Error());document.execCommand=()=>false;});
  await click('#llm-export');
  const manual=page.locator('#llm-manual-copy textarea');
  await manual.waitFor();assert.ok((await manual.inputValue()).includes(JSON.stringify(snapshot,null,2)));
  await click('#llm-manual-copy button');
  await click('#listen-score [data-dialog-close]');
  await click('[name=auto-grade][value=show]');
  await page.goto(origin+'listening/N3_07_2026.html');
  await click('#listen-1-1-1-1');
  const ungraded=await copy(), missing=ungraded.sections[0].groups[0].questions[0];
  assert.equal(ungraded.total_questions,await page.locator('.listen-choices[data-answer]').count());
  assert.equal(missing.result,'ungraded');assert.equal('key' in missing,false);
  assert.deepEqual(ungraded.sections[0].groups[0].notes,['図がないため、採点の対象外です。']);
  assert.deepEqual(ungraded.sections[3].groups[0].figures,
    [{path:hosted.url('assets/listening-figures/54ee45de6166cb2c.png'),alt:'問題4　1番の図'}]);
  await click('#rubi-hide');
  assert.deepEqual(await copy(),ungraded);
  await click('#rubi-show');
  assert.equal(await page.locator('.listen-self-check[open]').count(),0);
  assert.ok(await page.locator('.listen-self-check rt').count());
  for (const [unit,section,question,choice,text] of [
    ['N2_07_2016',2,4,2,'全体の量が少なく、見た目の良いべんとう'],
    ['N2_07_2017',1,2,3,'はがきで申し込む'],
    ['N3_12_2016',2,2,4,'りゅうがくするため']
  ]) {
    await page.goto(origin+'listening/'+unit+'.html');
    const full=await copy();
    assert.equal(full.sections[section-1].groups[question-1].questions[0].options[choice-1],text);
    await click('#rubi-hide');
    assert.deepEqual(await copy(),full);
    await click('#rubi-show');
  }
  for (const [unit,question,file,count] of [
    ['N2_07_2021',2,'2626a0b9b22a8a1e.png',15],
    ['N3_07_2012',4,'a9dd6f339b65567b.png',6]
  ]) {
    await page.goto(origin+'listening/'+unit+'.html');
    const diagram=page.locator('#listen-1-'+question+' figure');
    const full=await copy();
    assert.deepEqual(full.sections[0].groups[question-1].figures,
      [{path:hosted.url('assets/listening-figures/'+file),alt:'問題1　'+question+'番の図'}]);
    for (const width of [320,1280]) {
      await page.setViewportSize({width,height:860});
      await page.evaluate(()=>document.fonts.ready);
      assert.equal(await diagram.locator('rt:visible').count(),count);
      assert.deepEqual(await diagram.evaluate(f=>{
        const bounds=f.getBoundingClientRect();
        return [...f.querySelectorAll('td,th,rt')].filter(n=>{
          const r=n.getBoundingClientRect(), cell=n.closest('td,th').getBoundingClientRect();
          return r.left<bounds.left-1 || r.right>bounds.right+1 || r.top<cell.top-1 ||
            r.bottom>cell.bottom+1 || n.scrollWidth>n.clientWidth+1;
        }).map(n=>n.textContent);
      }),[],unit+' '+width);
    }
    await click('#rubi-hide');
    assert.equal(await diagram.locator('rt:visible').count(),0);
    assert.ok(await diagram.locator('table').isVisible());
    assert.deepEqual(await copy(),full);
    await click('#rubi-show');
  }
  await page.goto(origin+'listening/N1_12_2025.html');
  const figures=(await copy()).sections.flatMap(s=>s.groups.flatMap(g=>g.figures));
  assert.ok(figures.length && figures.every(f=>f.path===hosted.url('assets/listening-figures/'+f.path.split('/').pop()) && typeof f.alt==='string'));
  await click('#remember');await page.locator('#forget-dialog .warning-confirm').click();
  await page.locator('#llm-paper-prompt').fill('My "prompt"\n{unit_name}');
  await copy();assert.match(await page.evaluate(()=>window.copied),/^My "prompt"\nN1/);
  assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
  await context.close();
  console.log('PASS local listening exports, first and latest grade, paired context, missing key and manual copy');
}

function feedbackPositions(field) {
  return field.locator('input:is(:checked,[data-spoiled]) + label.option').evaluateAll(labels=>labels.map(label=>{
    const box = label.getBoundingClientRect();
    const mark = label.querySelector('.option-feedback').getBoundingClientRect();
    // Exclude continuation lines without relying on how either reader scales the paper.
    const extra = label.querySelector('.option-text').getBoundingClientRect().height -
      label.querySelector('.option-number').getBoundingClientRect().height;
    return {right:box.right-mark.right,center:(mark.top+mark.bottom-box.top-box.bottom+extra)/2};
  }));
}

async function checkChoiceHitboxes(page,reference) {
  const field = page.locator('#listen-1-2 .printed');
  await page.locator('[name=auto-spoil][value=yes]').evaluate(n=>n.click());
  await field.locator('label').nth(2).click();
  assert.equal(await field.locator('input[data-spoiled]').count(),1);
  for (const width of ['', '11em']) {
    await field.evaluate((node,width)=>node.style.maxWidth=width,width);
    const marks = await feedbackPositions(field);
    assert.equal(marks.length,2);
    for (const mark of marks) {
      assert.ok(Math.abs(mark.right-reference.right)<.1 && Math.abs(mark.center-reference.center)<1,
        JSON.stringify({width,mark,reference}));
    }
  }
  await field.evaluate(node=>node.style.removeProperty('max-width'));
  for (const mark of ['cell','rounded-cell','hollow-cell','hollow-rounded-cell','fill','rounded-fill']) {
    await page.locator('[name=marking][value='+mark+']').evaluate(n=>n.click());
    const {x,y,gap,hits} = await field.evaluate(field=>{
      field.scrollIntoView({block:'center'});
      const labels = [...field.querySelectorAll('label.option')];
      const upper = labels[1].getBoundingClientRect(), lower = labels[2].getBoundingClientRect();
      const y = (upper.bottom+lower.top)/2;
      // Check both sides of the boundary across the row. Ruby and text
      // can extend beyond a label even when its painted outline looks right.
      const hits = [.05,.5,.95].map(f=>[-1,1].map(offset=>{
        const node = document.elementFromPoint(upper.left+upper.width*f,y+offset);
        return labels.indexOf(node.closest('label'))+1;
      }));
      return {x:upper.left+upper.width/2,y,gap:lower.top-upper.bottom,hits};
    });
    assert.ok(Math.abs(gap)<.1,mark+' gap: '+gap);
    assert.deepEqual(hits,[[2,3],[2,3],[2,3]],mark);
    for (const [offset,value] of [[-1,'2'],[1,'3']]) {
      await page.mouse.click(x,y+offset);
      assert.equal(await field.locator('input:checked').getAttribute('value'),value,mark);
    }
  }
  await page.locator('[name=marking][value=cell]').evaluate(n=>n.click());
}

async function checkChoiceSpacing(page) {
  // Exercise a manual magnification as well as the Auto comparisons below.
  const typography = async (path,selector)=>{
    await page.goto(origin+path);
    return page.evaluate(async selector=>{
      for (const [id,value] of [['text-size',100],['paper-zoom',120]]) {
        const input = document.getElementById(id);
        input.value = value;
        input.dispatchEvent(new Event('input',{bubbles:true}));
      }
      await document.fonts.ready;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const style = getComputedStyle(document.querySelector(selector+' .options-grid'));
      return [style.fontSize,style.lineHeight,style.rowGap].map(parseFloat);
    },selector);
  };
  const written = await typography('papers/N3_07_2024.html','#reading-q035');
  // Use a single-line written answer without native ruby as the cell reference.
  await page.locator('label[for=reading-q034-4]').click();
  const [reference] = await feedbackPositions(page.locator('#reading-q034'));
  const listening = await typography('listening/N3_07_2026.html','#listen-1-2');
  assert.ok(listening.every((px,i)=>Math.abs(px-written[i])<.1),JSON.stringify({written,listening}));
  await page.locator('#listen-1-2 .option').nth(1).click();
  const detached = await page.locator('#listen-1-2 ruby').evaluateAll(words=>words.filter(word=>{
    const range = document.createRange();
    range.selectNodeContents(word.firstChild);
    const base = range.getBoundingClientRect(), rt = word.querySelector('rt').getBoundingClientRect();
    const row = word.closest('label').getBoundingClientRect();
    // The reading belongs inside its own highlight and closer to its base
    // than to the previous line. Firefox versions differ in native ruby ascent.
    return rt.top<row.top+1 || rt.top+rt.bottom>=base.top+base.bottom ||
      base.top+base.bottom-rt.top-rt.bottom>1.65*parseFloat(getComputedStyle(word).fontSize)*1.2;
  }).map(word=>word.textContent));
  assert.deepEqual(detached,[]);
  await checkChoiceHitboxes(page,reference);
  await page.goto(origin+'listening/N3_07_2025.html');
  await page.evaluate(()=>document.fonts.ready);
  // Q1 has readings on choices 1–3 and Q2 only on choice 2. All eight
  // fit on one line at desktop width. Use the actual digits as anchors.
  const measure = mode=>page.evaluate(mode=>{
    document.querySelector('#rubi-'+mode).click();
    const range = document.createRange();
    return [...document.querySelectorAll('#listen-1-1 .printed, #listen-1-2 .printed')].map(field=>{
      const tops = [...field.querySelectorAll('.option-number')].map(number=>{
        range.selectNodeContents(number);
        return range.getBoundingClientRect().top;
      });
      return {height:field.getBoundingClientRect().height, gaps:tops.slice(1).map((y,i)=>y-tops[i])};
    });
  },mode);
  for (const preset of ['compact','original','standard']) {
    await page.locator('[name=spacing][value='+preset+']').evaluate(n=>n.click());
    const hidden = await measure('hide'), shown = await measure('show');
    assert.equal(shown.length,2);
    for (const [i,field] of shown.entries()) {
      const message = JSON.stringify({preset,question:i+1,hidden:hidden[i],shown:field});
      assert.equal(field.gaps.length,3);
      assert.ok(Math.abs(field.height-hidden[i].height)<1,message);
      assert.ok(field.gaps.every(gap=>Math.abs(gap-hidden[i].gaps[0])<1),message);
    }
  }
}

async function checkRubi(browser) {
  const url = origin+'listening/N1_12_2023.html';
  for (const javaScriptEnabled of [false,true]) {
    const context = await browser.newContext({javaScriptEnabled});
    const requests = [], errors = [];
    await serve(context,requests);
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
    const click = selector=>page.locator(selector).first().evaluate(n=>n.click());
    const height = ()=>page.locator('#listen-1-1 fieldset').evaluate(n=>n.offsetHeight);
    const readings = page.locator('.listen-item rt:visible');
    if (javaScriptEnabled) await checkChoiceSpacing(page);
    await page.goto(url);
    if (javaScriptEnabled) await page.evaluate(()=>document.fonts.ready);
    const original = await height();
    const pdf = page.locator('.paper-nav .listen-pdf:visible');
    assert.equal(await pdf.getAttribute('href'),hosted.pdf('assets/listening-pdfs/N1_12_2023.pdf'));
    assert.ok(await readings.count());
    await page.locator('#settings>summary').click();
    await page.locator('[name=settings-view][value=reading]+span').click();
    assert.ok(await page.locator('.rubi-setting').isVisible());
    const show = page.locator('#rubi-show'), hide = page.locator('#rubi-hide');
    assert.equal(await show.isChecked(),true);
    if (javaScriptEnabled) assert.equal(await show.evaluate(n=>n.tabIndex),0);
    await show.focus();
    await page.keyboard.press('ArrowRight');
    assert.ok(await hide.isChecked());
    assert.ok(await hide.evaluate(n=>document.activeElement===n));
    assert.equal(await pdf.getAttribute('href'),hosted.pdf('assets/listening-pdfs-norubi/N1_12_2023.pdf'));
    assert.equal(await readings.count(),0);
    assert.equal(await height(),original);
    if (!javaScriptEnabled) {
      await page.locator('label[for=rubi-show]').click();
      assert.equal(await height(),original);
    } else {
      await page.reload();
      assert.ok(await hide.isChecked());
      assert.equal(await readings.count(),0);
      await page.goto(origin+'papers/N1_12_2023.html');
      assert.ok(await hide.isChecked());
      assert.equal(await page.locator('.paper rt:visible').count(),0);
      await click('#rubi-show');
      await page.goto(url);
      assert.ok(await show.isChecked());
      assert.ok(await readings.count());
      await page.locator('header select').selectOption('vi');
      await page.waitForFunction(()=>document.documentElement.lang==='vi');
      assert.equal(await hide.getAttribute('aria-label'),JSON.parse(read('locale/vi.json'))['reader.hideFurigana']);
      await click('#listen-1-1-1-2');
      await click('[name=spacing][value=compact]');
      for (const width of [320,1280]) {
        await page.setViewportSize({width,height:860});
        for (const [text,zoom] of [[100,100],[145,175],[500,100]]) {
          await page.evaluate(([text,zoom])=>{
            for (const [id,value] of [['text-size',text],['paper-zoom',zoom]]) {
              const input=document.getElementById(id);
              input.value=value;
              input.dispatchEvent(new Event('input',{bubbles:true}));
            }
            return document.fonts.ready;
          },[text,zoom]);
          const bad = await page.locator('.listen-choices ruby').evaluateAll((words,zoom)=>words.filter(word=>{
            const label = word.closest('label').getBoundingClientRect();
            const column = word.closest('.option-text').getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(word.firstChild);
            const base = range.getBoundingClientRect(), rt = word.querySelector('rt').getBoundingClientRect();
            // The font boxes include blank leading. Check the Japanese em
            // squares around their centers, including the paper zoom.
            const size = parseFloat(getComputedStyle(word).fontSize)*zoom;
            const kana = parseFloat(getComputedStyle(word.querySelector('rt')).fontSize)*zoom;
            const baseY = (base.top+base.bottom)/2, kanaY = (rt.top+rt.bottom)/2;
            return !rt.width || range.getClientRects().length!==1 ||
              Math.abs(rt.left+rt.right-base.left-base.right)>4 ||
              kanaY-kana/2<label.top-1 || kanaY+kana/2>baseY-size/2+1 || baseY+size/2>label.bottom+1 ||
              Math.min(base.left,rt.left)<column.left-3 || Math.max(base.right,rt.right)>column.right+3;
          }).slice(0,6).map(n=>n.textContent),zoom/100);
          assert.deepEqual(bad,[],[width,text,zoom].join('/'));
        }
      }
    }
    assert.deepEqual(requests,[]);
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log('PASS native and shared rubi, keyboard, reload, localization and wrapped readings');
}

async function checkPaperBorder(browser) {
  const unit='N1_12_2023.html';
  for (const javaScriptEnabled of [false,true]) {
    const context=await browser.newContext({javaScriptEnabled});
    const requests=[];
    await serve(context,requests);
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    const toggle=page.locator('#visible-paper');
    const sheet=page.locator('.listen-paper,.paper');
    const outline=()=>sheet.evaluate(n=>getComputedStyle(n).outlineStyle);
    await page.goto(origin+'listening/'+unit);
    await page.locator('#settings>summary').click();
    await page.locator('[name=settings-view][value=reading]+span').click();
    const label=page.locator('label:has(#visible-paper)');
    assert.ok(await label.isVisible());
    assert.equal(await outline(),'none');
    if (javaScriptEnabled) await page.evaluate(()=>document.fonts.ready);
    const before=await sheet.boundingBox();
    await label.click();
    assert.ok(await toggle.isChecked());
    assert.equal(await outline(),'solid');
    assert.deepEqual(await sheet.boundingBox(),before);
    if (javaScriptEnabled) {
      await page.reload();
      assert.equal(await outline(),'solid');
      await page.goto(origin+'papers/'+unit);
      assert.ok(await toggle.isChecked());
      assert.equal(await outline(),'solid');
      await toggle.evaluate(n=>n.click());
      await page.goto(origin+'listening/'+unit);
    } else await label.click();
    assert.equal(await toggle.isChecked(),false);
    assert.equal(await outline(),'none');
    assert.deepEqual(requests,[]);
    await context.close();
  }
  console.log('PASS Listening paper border, native toggle, shared preference and unchanged paper bounds');
}

async function checkReaderParity(browser) {
  // Isolate simultaneous slider writes. Cross-tab persistence is tested in checkSizing.
  const requests = [], written = await browser.newPage(), listening = await browser.newPage();
  const readers = [written,listening];
  for (const page of readers) await serve(page.context(),requests);
  const measure = (page,mode)=>page.evaluate(async mode=>{
    const sheet = document.querySelector('.paper,.listen-paper');
    const isListening = sheet.matches('.listen-paper');
    if (typeof mode==='number') {
      const slider = document.querySelector('#paper-zoom');
      slider.value = mode;
      slider.dispatchEvent(new Event('input',{bubbles:true}));
    } else document.querySelector('[data-zoom='+mode+']').click();
    await document.fonts.ready;
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    const text = sheet.querySelector(isListening ? '.listen-transcript [data-cue]' :
      '.source-block.passage.paragraph-flow:not(.document-email,.vertical-passage) > p');
    const rect = node=>node.getBoundingClientRect();
    const style = getComputedStyle(text);
    const box = rect(sheet), column = rect(text);
    const result = {left:box.left,right:box.right,start:column.left,end:column.right,
      font:parseFloat(style.fontSize),pitch:parseFloat(style.lineHeight),
      text:Number(document.querySelector('#text-percent').value),
      zoom:Number(document.querySelector('#zoom-percent').value)};
    if (isListening) {
      result.summary = rect(sheet.querySelector('.listen-transcript summary')).left;
      result.number = rect(sheet.querySelector('h3 span')).left;
    }
    return result;
  },mode);
  for (const level of ['N1','N2','N3']) {
    await Promise.all(readers.map((page,i)=>page.goto(origin+(i?'listening/':'papers/')+level+'_12_2023.html')));
    await listening.locator('.listen-transcript summary').first().evaluate(n=>n.click());
    for (const [width,modes] of [[1588,['auto','reference','fit']],[960,['auto',175]],[390,['auto',125,'fit']]]) {
      await Promise.all(readers.map(p=>p.setViewportSize({width,height:840})));
      for (const mode of modes) {
        const [a,b] = await Promise.all(readers.map(p=>measure(p,mode)));
        const label = JSON.stringify({level,width,mode,written:a,listening:b});
        for (const key of Object.keys(a)) assert.ok(Math.abs(b[key]-a[key])<.1,key+' '+label);
        assert.ok(Math.abs(b.summary-b.number)<.1,label);
        if (mode==='auto'&&width===1588) assert.ok(b.zoom===140&&b.start<b.summary,label);
      }
    }
  }
  assert.deepEqual(requests,[]);
  await Promise.all(readers.map(p=>p.close()));
  console.log('PASS N1–N3 paper edges, transcript columns, question alignment, typography and detached zoom');
}

async function checkFigureFrames(browser) {
  const {host,settle} = require('./test_font_performance.cjs');
  const server = await host(), page = await browser.newPage();
  server.select('candidate');
  await page.route(hosted.base+'**', hosted.serve);
  // Source pixels that must remain visible. These include labels, arrows,
  // borders and the relevant half of the two December 2020 double scans.
  const artwork = {
    'N2_12_2018/1-1':[51,21,930,156], 'N2_12_2021/1-5':[11,30,312,261],
    'N3_07_2014/4-1':[95,50,803,596], 'N3_07_2014/4-2':[87,58,784,596],
    'N3_07_2014/4-3':[91,52,790,592], 'N3_07_2014/4-4':[87,58,781,593],
    'N3_07_2017/1-2':[84,29,404,348], 'N3_12_2021/1-6':[80,56,392,376],
    'N3_12_2020/4-2':[255,6,458,163], 'N3_12_2020/4-4':[260,6,468,167],
    'N3_07_2023/1-3':[8,6,298,236], 'N3_07_2023/1-4':[7,7,295,236],
    'N3_07_2025/4-2':[8,7,535,417], 'N3_07_2025/4-4':[8,6,532,415],
    'N3_07_2026/4-1':[55,52,899,747], 'N3_07_2026/4-2':[125,316,950,957],
    'N3_07_2026/4-3':[13,64,865,575], 'N3_07_2026/4-4':[14,44,846,582]
  };
  const totals = {N1:0,N2:0,N3:0}, checked = new Set();
  try {
    for (const unit of Object.keys(keys)) {
      const file = 'listening/'+unit+'.html';
      if (!read(file).includes('/listening-figures/')) continue;
      await page.goto(server.url+file);
      await page.locator('.listen-item img').evaluateAll(images=>Promise.all(images.map(img=>{
        img.loading='eager';
        return img.decode();
      })));
      const figures = page.locator('.listen-item > img,.listen-item > figure');
      totals[unit.slice(0,2)] += await figures.count();
      for (const width of [1280,320]) {
        await page.setViewportSize({width,height:844});
        await settle(page);
        const sizes = await figures.evaluateAll(nodes=>nodes.map(node=>{
          const box=node.getBoundingClientRect(), item=node.parentElement, col=item.getBoundingClientRect();
          const gap=node.nextElementSibling.getBoundingClientRect().top-box.bottom;
          const crop=node.classList.contains('listen-crop'), img=crop?node.querySelector('img'):node;
          const scan=img.getBoundingClientRect(), sx=scan.width/img.naturalWidth, sy=scan.height/img.naturalHeight;
          return {id:item.id.slice(7),gap,height:box.height,alt:node.getAttribute('aria-label')||node.alt,
            fits:box.width>0 && box.left>=col.left-1 && box.right<=col.right+1,
            table:node.classList.contains('listen-diagram'),
            clipped:crop && ['clip','hidden'].includes(getComputedStyle(node).overflow),
            rect:crop && [(box.left-scan.left)/sx,(box.top-scan.top)/sy,
              (box.right-scan.left)/sx,(box.bottom-scan.top)/sy]};
        }));
        for (const {id,gap,height,alt,fits,table,clipped,rect} of sizes) {
          const key=unit+'/'+id, label=key+' at '+width;
          assert.ok(alt && fits && height>0 && (table || height<500) && gap>=0 && gap<32,label);
          if (rect) assert.ok(clipped,label);
          if (!artwork[key]) continue;
          assert.ok(rect,label+' missing frame');
          const margins=artwork[key].map((edge,i)=>i<2?edge-rect[i]:rect[i]-edge);
          assert.ok(margins.every(n=>n>0 && n<28),label+' artwork margins '+margins);
          checked.add(key);
        }
      }
    }
    assert.equal(checked.size,Object.keys(artwork).length);
    assert.deepEqual(totals,{N1:7,N2:13,N3:163});
    assert.deepEqual(server.errors,[]);
    console.log('PASS all 183 N1–N3 listening figures on desktop and mobile');
  } finally { await page.close();server.server.close(); }
}

async function checkSizing(browser) {
  const context = await browser.newContext(), requests = [], errors = [];
  await serve(context,requests);
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  const page = await context.newPage(), url = origin+'listening/N1_12_2023.html';
  const set = (id,value,p=page) => p.locator('#'+id).evaluate((s,v)=>{
    s.value=v;s.dispatchEvent(new Event('input',{bubbles:true}));
  },value);
  const click = selector => page.locator(selector).first().evaluate(n=>n.click());
  const prefs = 'astraJLPT:web:v1:preferences';
  await page.goto(url);
  for (const width of [390,820,960,1024,1152,1588]) {
    await page.setViewportSize({width,height:844});
    const percent = await page.locator('.listen-stage').evaluate(n=>{
      const css=getComputedStyle(n),space=n.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
      return Math.round(Math.min(140,Math.max(100,100*space/(210*96/25.4))));
    });
    await page.waitForFunction(value=>document.querySelector('#zoom-percent').value===String(value),percent,{timeout:3000});
    assert.equal(await page.locator('[data-zoom=auto]').getAttribute('aria-pressed'),'true');
    assert.ok(Math.abs(await page.locator('.listen-paper').evaluate(n=>n.getBoundingClientRect().width/parseFloat(getComputedStyle(n).width)*100)-percent)<.51);
  }
  await click('[data-zoom=fit]');
  assert.ok(Number(await page.locator('#zoom-percent').inputValue())>140);
  await click('[data-zoom=auto]');
  await page.setViewportSize({width:1280,height:720});
  await page.evaluate(k=>{
    const p=JSON.parse(localStorage[k]);
    Object.assign(p.values,{zoom:167,zoomWidth:488,zoomMargins:[1,2,3,4]});
    localStorage[k]=JSON.stringify(p);
  },prefs);
  await page.goto('about:blank');
  await page.goto(url+'#listen-3-4');
  await page.evaluate(()=>document.fonts.ready);
  const target=page.locator('#listen-3-4');
  const edge=()=>target.evaluate(n=>n.getBoundingClientRect().top-document.querySelector('.listen-bar').getBoundingClientRect().bottom);
  await page.waitForFunction(()=>Math.abs(document.querySelector('#listen-3-4').getBoundingClientRect().top -
    document.querySelector('.listen-bar').getBoundingClientRect().bottom - 16)<4);
  await target.locator('summary').click();
  const bounds=()=>page.evaluate(()=>['.listen-bar','.settings-panel'].map(s=>{
    const r=document.querySelector(s).getBoundingClientRect();return [r.width,r.height];
  }));
  const font=()=>page.evaluate(()=>['.printed label','.numbers label','.listen-transcript [data-cue]','#listen-5-2 legend']
    .map(s=>parseFloat(getComputedStyle(document.querySelector(s)).fontSize)));
  await click('[name=settings-view][value=reading]');
  await click('#settings>summary');
  await page.locator('#paper-zoom').waitFor({state:'visible'});
  await click('[data-zoom=reference]');await click('#source-text');
  const baseline = await bounds(), original = await font();
  await set('text-size',140);
  assert.ok((await font()).every((value,i)=>value>original[i]));
  await set('paper-zoom',175);
  assert.deepEqual(await bounds(),baseline);
  const spacing=()=>target.evaluate(n=>[getComputedStyle(n).lineHeight,getComputedStyle(n).marginBottom].map(parseFloat));
  const initialSpacing=await spacing();
  await set('line-adjust',115);await set('block-adjust',125);
  assert.ok((await spacing()).every((v,i)=>v>initialSpacing[i]));
  assert.ok(Math.abs(await edge()-16)<5, 'reading anchor after sizing');
  assert.equal(await page.locator('#listen-time').textContent(),'0:00');
  assert.equal(await target.locator('details[open]').count(),1);
  await page.reload();
  assert.equal(await page.locator('#zoom-percent').inputValue(),'175');
  assert.equal(await page.locator('#text-percent').inputValue(),'140');
  const values=await page.evaluate(k=>JSON.parse(localStorage[k]).values,prefs);
  assert.deepEqual([values.zoom,values.zoomWidth,values.zoomMargins,values.line,values.block],[167,488,[1,2,3,4],115,125]);
  const other=await context.newPage();await other.goto(url);
  await set('paper-zoom',142,other);
  await page.waitForFunction(()=>document.querySelector('#zoom-percent').value==='142');
  await other.close();
  for(const width of [320,390,800,820,992,1588]){
    await page.setViewportSize({width,height:844});
    for(const setting of ['fit','reference','auto']){
      await click('[data-zoom='+setting+']');
      await set('text-size',500);
      // Reference is a fixed A4 page even on phones. Auto and Fit must fit.
      const box=await page.locator('.listen-stage').evaluate(n=>{
        const paper=n.querySelector('.listen-paper').getBoundingClientRect();
        return {width:paper.width,right:paper.right-n.getBoundingClientRect().left+n.scrollLeft,
          client:n.clientWidth,scroll:n.scrollWidth,padding:parseFloat(getComputedStyle(n).paddingRight)};
      });
      const label='reflow '+width+' '+setting+' '+JSON.stringify(box);
      assert.ok(box.right<=box.scroll+1,label);
      if(setting==='reference'){
        assert.ok(Math.abs(box.width-210*96/25.4)<1,label);
        // WebKit includes trailing padding in scrollWidth only if the sheet
        // itself overflows. Both cases must expose the full A4 sheet.
        assert.ok(box.scroll<=Math.max(box.client,box.right+box.padding)+1,label);
      }else assert.ok(box.scroll<=box.client+1,label);
    }
    await set('paper-zoom',500);
    assert.ok(await page.locator('.listen-stage').evaluate(n=>n.scrollWidth>n.clientWidth&&document.documentElement.scrollWidth<=innerWidth));
    await set('paper-zoom',25);await set('text-size',25);
    assert.equal(await page.locator('#zoom-percent').inputValue(),'25');
    await click('#auto-text');await click('[data-zoom=auto]');
  }
  await page.goto(origin+'listening/N1_12_2025.html');
  const image=page.locator('.listen-item img').first();
  await image.scrollIntoViewIfNeeded();
  const picture=()=>image.evaluate(n=>{const r=n.getBoundingClientRect();return [r.width,r.height];});
  await click('[data-zoom=reference]');
  const before=await picture();
  await set('paper-zoom',200);
  assert.ok((await picture()).every((v,i)=>Math.abs(v-2*before[i])<2));
  await click('#reset-preferences');await page.locator('#reset-preferences-dialog .warning-confirm').click();
  assert.equal(await page.locator('[data-zoom=auto]').getAttribute('aria-pressed'),'true');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  await context.close();
  console.log('PASS listening text, zoom, shared settings, scroll bounds, bookmarks, figures and reset');
}

async function checkToolbar(browser) {
  const context = await browser.newContext(), requests = [];
  await serve(context,requests);
  const page = await context.newPage();
  await page.goto(origin+'listening/N1_12_2023.html');
  const seek = page.locator('#listen-seek');
  const target = page.locator('#listen-4-10');
  const time = Number(await target.getAttribute('data-start'))/1000;
  await seek.evaluate((n,time)=>{n.value=time;n.dispatchEvent(new Event('input'));},time);
  await seek.press('ArrowRight');
  assert.ok(Number(await seek.inputValue())>time);
  for (const lang of ['en','ar','vi']) {
    await page.locator('header select').selectOption(lang);
    await page.waitForFunction(l=>document.documentElement.lang===l,lang);
    const labels = JSON.parse(read('locale/'+lang+'.json'));
    assert.deepEqual(await page.locator('.listen-check.grade-button').allTextContents(),Array(2).fill(labels['grade.gradeNow']));
    assert.equal(await page.locator('#listen-jump').getAttribute('aria-label'),labels['listen.sections']);
    assert.deepEqual(await page.locator('#listen-jump option').allTextContents(),['問 1','問 2','問 3','問 4','問 5']);
    assert.match(labels['listen.zoomHelp'],/140%/);
    assert.equal(await page.locator('#listen-current').textContent(),'問題4 · 10番');
    assert.equal(await page.locator('#listen-current .listen-number').count(),2);
    assert.match(await target.locator('.listen-play').getAttribute('aria-label'),/問題4 · 10番/);
    assert.match(await page.locator('#listen-5-2 legend').last().textContent(),/質問2/);
    for (const width of [320,375,390,600,820,992,1200,1588]) {
      await page.setViewportSize({width,height:812});
      await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));});
      const metrics = await page.evaluate(()=>{
        const bar=document.querySelector('.listen-bar'),seek=document.querySelector('#listen-seek');
        return [bar.offsetHeight,seek.clientWidth,document.documentElement.scrollWidth,bar.scrollWidth];
      });
      const [height,track,body,bar] = metrics;
      assert.ok(body<=width && bar<=width && track>=111,lang+' '+width+' '+metrics);
      assert.ok(width<1200 ? height<=84 : height>=45 && height<=48,lang+' '+width+' '+metrics);
      const jump = page.locator('#listen-jump');
      assert.equal(await jump.isVisible(),!(await page.locator('.listen-nav').isVisible()));
      if (width<=390) {
        assert.ok(await jump.isVisible());
        await jump.selectOption('#listen-3');
        await page.waitForFunction(()=>document.querySelector('.listen-nav a[aria-current]').hash==='#listen-3');
        assert.equal(await page.locator('#listen-current').textContent(),'問題4 · 10番');
      }
      await page.locator('#listen-current').click();
      const edge = await target.evaluate(n=>n.getBoundingClientRect().top-document.querySelector('.listen-bar').getBoundingClientRect().bottom);
      assert.ok(edge>=-1 && edge<=24,lang+' '+width+' '+edge);
      await page.waitForFunction(()=>document.querySelector('#listen-jump').value==='#listen-4');
      await page.locator('#listen-top').click();
    }
  }
  assert.equal(await page.locator('.listen-transcript[open]').count(),0);
  // A failed translation raises the language picker above a closed toolbar.
  // Its header must not cover Settings at the top of the page.
  await page.route('**/locale/id.json*',route=>route.abort());
  await page.locator('header select').selectOption('id');
  await page.locator('.language-status button:visible').first().waitFor();
  for (const width of [1588,390]) {
    await page.setViewportSize({width,height:812});
    await page.evaluate(()=>scrollTo(0,0));
    await page.locator('#settings > summary').click();
    assert.ok(await page.locator('.settings-title').evaluate(n=>{
      const r=n.getBoundingClientRect();
      return scrollY===0 && n.contains(document.elementFromPoint(r.left+8,r.top+8));
    }));
    await page.locator('#close-settings').click({timeout:3000});
  }
  assert.deepEqual(requests,[]);
  await context.close();
  console.log('PASS responsive toolbar, keyboard seeking, localized two-digit counters and sticky anchors');
}

async function checkMarks(browser) {
  const context = await browser.newContext(), requests = [];
  await serve(context,requests);
  const page = await context.newPage(), url = origin+'listening/N1_12_2023.html';
  const key = 'astraJLPT:web:v1:listening:N1_12_2023';
  const saved = () => page.evaluate(k=>JSON.parse(localStorage[k]),key);
  await page.goto(url);
  await page.evaluate(k=>localStorage[k]=JSON.stringify({answers:{'listen-1-1-1':'2',bad:'4'},
    position:60,speed:'1.25',duration:2280,continuous:true}),key);
  await page.reload();
  const set = selector => page.locator(selector).first().evaluate(n=>n.click());
  const first = page.locator('#listen-1-1');
  await first.locator('label').nth(2).click();
  assert.equal((await saved()).history.fields['listen-1-1-1'].firstUnknown,true);
  assert.deepEqual((await saved()).answers,{'listen-1-1-1':'3'});
  assert.equal((await saved()).duration,2280);
  assert.equal((await saved()).continuous,true);
  await set('[name=auto-spoil][value=yes]');
  await set('#circle-correct');
  await page.evaluate(()=>document.fonts.ready);
  const second = page.locator('#listen-1-2');
  for (const width of [1280,320]) {
    await page.setViewportSize({width,height:820});
    for (const [choice,row] of [[3,'0%'],[1,'100%']]) {
      const option = second.locator('label').nth(choice-1);
      await option.click();
      const mark=await second.locator('.inline-question-no').evaluate(n=>{
        const box=getComputedStyle(n), mask=getComputedStyle(n,'::after');
        const inner=parseFloat(box.width)-parseFloat(box.borderLeftWidth)-parseFloat(box.borderRightWidth);
        return [mask.getPropertyValue('--number-row'),parseFloat(mask.width)/inner];
      });
      assert.equal(mark[0],row);
      assert.ok(Math.abs(mark[1]-1.55)<.02,mark);
      await option.click();
    }
    for (const id of ['listen-1-1','listen-3-4','listen-4-10']) {
      const group = page.locator('#'+id);
      const before = await group.evaluate(n=>n.offsetHeight);
      await group.locator('label').first().click();
      assert.equal(await group.evaluate(n=>n.offsetHeight),before);
      assert.equal(await group.locator('input:checked').count(),1);
      assert.equal(await group.locator('input[data-spoiled]').count(),1);
      assert.equal(await group.locator('h3').evaluate(n=>getComputedStyle(n).getPropertyValue('--question-mark-row')),'100%');
      if (id==='listen-1-1') {
        assert.ok(await group.locator('label').first().evaluate(n=>n.querySelector('.option-text').offsetLeft >
          n.querySelector('.option-number').offsetLeft && n.offsetHeight < 70));
      } else assert.equal(await group.evaluate(n=>new Set([...n.querySelectorAll('label')].map(l=>l.offsetTop+l.parentNode.offsetTop)).size),1);
      for (const mark of ['number','margin','cell']) {
        await set('[name=marking][value='+mark+']');
        assert.ok(await group.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
      }
      const active = group.locator('input').first();
      await active.focus();await active.press('ArrowRight');
      assert.ok(await group.locator('input').nth(1).isChecked());
      await page.keyboard.press('Space');
      assert.equal(await group.locator('input:checked').count(),0);
      assert.equal((await saved()).history.fields[id+'-1'],undefined);
    }
  }
  const pair = page.locator('#listen-5-2 fieldset');
  await set('[name=auto-grade][value=hide]');
  await pair.first().locator('label').nth(1).click();
  await pair.first().locator('label').first().click();
  await pair.last().locator('label').first().click();
  assert.equal((await saved()).history.fields['listen-5-2-1'].firstCorrect,undefined);
  await set('.listen-check');
  assert.match(await page.locator('#listen-first').textContent(),/First try [12]\/2/);
  assert.equal((await saved()).history.fields['listen-5-2-1'].firstSelected,1);
  await page.locator('#listen-score [data-dialog-close]').click();
  await pair.first().locator('label').nth(1).click();
  await page.locator('#listen-speed').selectOption('1.5');
  assert.equal((await saved()).history.fields['listen-5-2-1'].firstSelected,1);
  assert.equal(await page.locator('.listen-transcript[open]').count(),0);
  assert.deepEqual(requests,[]);
  await context.close();
  console.log('PASS legacy selections, printed and spoken marks, keyboard unclick and paired First try');
}

async function checkAttempts(browser) {
  const context = await browser.newContext(), requests = [], errors = [];
  context.setDefaultTimeout(6000);
  context.on('page', page => page.on('pageerror', e => errors.push(e.message)));
  await serve(context,requests);
  const page = await context.newPage(), url = origin+'listening/N1_12_2023.html';
  await page.goto(url);
  const set = selector => page.locator(selector).evaluate(r => r.click());
  const wrong = page.locator('#listen-1-1 label').first();
  const feedback = page.locator('#listen-1-1 .listen-feedback');
  const grade = page.locator('.listen-check').first();
  await set('[name=auto-grade][value=hide]');
  await wrong.click();
  await grade.click();
  await page.locator('#listen-score [data-dialog-close]').click();
  assert.equal(await feedback.getAttribute('role'),'status');
  assert.ok(await feedback.evaluate(n => n.classList.contains('sr-only')));
  assert.equal(await page.locator('#listen-1-1 [data-correct=false]:checked').count(),1);
  assert.equal(await page.locator('#listen-1-1 [data-spoiled]').count(),0);
  assert.doesNotMatch(await feedback.textContent(),/3/);
  await set('[name=auto-spoil][value=yes]');
  assert.match(await feedback.textContent(),/3/);
  assert.equal(await page.locator('#listen-1-1 [data-spoiled][value="3"]').count(),1);
  await wrong.click();
  assert.ok(await grade.isDisabled());
  await wrong.click();
  assert.equal(await feedback.textContent(),'Answer selected.');
  assert.equal(await page.locator('#listen-1-1 :is([data-spoiled],[data-correct])').count(),0);
  await grade.click();
  const other = await context.newPage();
  await other.goto(url);
  other.once('dialog', d => d.accept());
  await other.locator('#listen-clear').click();
  await page.locator('#listen-score').waitFor({state:'hidden'});
  assert.ok(await grade.isDisabled());
  await other.locator('#listen-1-1 label').first().click();
  await page.waitForFunction(() => document.querySelector('#listen-1-1 input').checked);
  assert.equal(await feedback.textContent(),'Answer selected.');
  await other.close();
  await set('[name=auto-grade][value=show]');
  // Updating a different answer should leave this live region alone.
  assert.equal(await feedback.evaluate(node => {
    const observer = new MutationObserver(()=>{});
    observer.observe(node,{childList:true,characterData:true,subtree:true});
    document.querySelector('#listen-1-2 input').click();
    return observer.takeRecords().length;
  }),0);

  // Simulate a recording whose tail extends past the final transcript cue.
  assert.equal(await page.locator('#listen-duration').textContent(),'~37:55');
  const stopped = await page.evaluate(() => {
    const a = document.querySelector('audio'), line = document.querySelector('#listen-1-1 [data-cue]');
    Object.defineProperties(a,{
      duration:{value:Infinity,writable:true},currentTime:{value:0,writable:true},readyState:{value:1},
      paused:{value:true,writable:true},src:{value:'',writable:true}
    });
    a.play = async () => {a.paused = false;};
    a.pause = () => {a.paused = true;};
    const details = line.closest('details');
    details.open = true;
    line.click();
    a.dispatchEvent(new Event('loadedmetadata'));
    const state = () => JSON.stringify([a.paused,a.currentTime,details.open,details.innerHTML,
      document.querySelector('#listen-count').textContent,
      [...document.querySelectorAll('.listen-choices :checked')].map(n=>[n.id,n.dataset.correct])]);
    const playing = state();
    for (const id of ['rubi-hide','rubi-show']) {
      document.getElementById(id).click();
      if (a.paused || state()!==playing) throw Error('Rubi interrupted the clip or changed the attempt');
    }
    a.duration = 2280;
    a.dispatchEvent(new Event('durationchange'));
    document.querySelector('#listen-continuous').click();
    document.querySelector('#listen-toggle').click();
    document.querySelector('#listen-toggle').click();
    a.currentTime = Number(line.dataset.end)/1000 + .1;
    a.dispatchEvent(new Event('timeupdate'));
    const seek = document.querySelector('#listen-seek');
    seek.value = '2278';
    seek.dispatchEvent(new Event('input'));
    seek.dispatchEvent(new Event('change'));
    return a.paused;
  });
  assert.equal(stopped,true);
  await page.reload();
  assert.equal(await page.locator('#listen-duration').textContent(),'38:00');
  assert.equal(await page.locator('#listen-time').textContent(),'37:58');
  assert.equal(await page.locator('#listen-seek').getAttribute('aria-valuetext'),'37:58');
  assert.deepEqual(requests,[]);
  assert.deepEqual(errors,[]);
  await context.close();
  console.log('PASS exam privacy, cross-tab clears, live feedback, clip boundaries and saved duration');
}

async function check(browser, name, width) {
  const context = await browser.newContext({viewport:{width,height:800}});
  const page = await context.newPage();
  const errors = [], requests = [];
  page.on('pageerror', e => errors.push(e.message));
  await serve(context,requests);
  const unit = name.split('/')[1], prefix = 'astraJLPT:web:v1:';
  const url = origin + name + '.html';
  const current = selector => page.locator(selector).first();
  const saved = kind => page.evaluate(k => JSON.parse(localStorage.getItem(k)), prefix + kind + ':' + unit);
  const setMode = mode => page.locator('[name=auto-grade][value=' + mode + ']').evaluate(el => el.click());
  const choice = current('.listen-choices[data-answer] label');
  const check = current('.listen-check');
  page.setDefaultTimeout(6000);
  if (unit === 'N1_12_2025') {
    await page.goto(origin + 'papers/' + unit + '.html');
    await current('.paper .answer-radio').evaluate(r => r.click());
    assert.deepEqual(await page.locator('.listening-link').allInnerTexts(),['Listening →','Listening →']);
    await current('.listening-link').click();
    await page.waitForURL(url);
    await page.waitForLoadState();
    assert.equal((await saved('timer3')).running, false);
  } else await page.goto(url);
  assert.deepEqual(errors,[]);
  assert.equal(requests.length,0);
  assert.equal(await page.locator('.listen-nav a').count(),5);
  assert.equal(await page.locator('.paper,#timer-banner,#score-dialog,.section-nav').count(),0);
  const bounds = async () => {
    const size = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
    assert.ok(size[0] <= size[1], name + ' overflow ' + size);
  };
  await bounds();
  if (await page.locator('#listen-jump').isVisible()) await page.locator('#listen-jump').selectOption('#listen-3');
  else await page.locator('.listen-nav a').nth(2).click();
  await page.waitForFunction(() => {
    const top = document.querySelector('#listen-3').getBoundingClientRect().top;
    return top >= document.querySelector('.listen-bar').getBoundingClientRect().bottom - 1 && top < innerHeight;
  });
  await page.locator('#listen-top').click();
  assert.equal(requests.length,0);
  await choice.click();
  assert.match(await page.locator('#listen-count').textContent(), /^Answered 1\//);
  await choice.click();
  assert.equal(await choice.isChecked(),false);
  await choice.click();
  await page.locator('#listen-speed').selectOption('1.25');
  await page.locator('#listen-continuous').check();
  await page.reload();
  assert.ok(await choice.isChecked());
  assert.equal(await page.locator('#listen-speed').inputValue(),'1.25');
  assert.ok(await page.locator('#listen-continuous').isChecked());
  await page.locator('#listen-continuous').uncheck();
  assert.equal(await page.locator('.listen-choices [data-correct]:checked').count(),1);
  await setMode('hide');
  assert.equal(await page.locator('.listen-choices [data-correct]:checked').count(),0);
  await check.click();
  assert.ok(await page.locator('#listen-score').isVisible());
  assert.equal(await page.locator('#listen-breakdown p').count(),5);
  await page.locator('#listen-score [data-dialog-close]').click();
  await check.click();
  assert.equal(await page.locator('#listen-total').textContent(),'');
  await setMode('show');
  if (unit === 'N3_07_2026') {
    await current('.listen-choices label').click();
    await check.click();
    assert.match(await page.locator('#listen-excluded').textContent(), /verified/);
    assert.ok(await page.locator('#listen-1-1 .listen-self-check').isVisible());
    await page.locator('#listen-score [data-dialog-close]').click();
  }
  if (unit === 'N1_12_2025') {
    const paused = await saved('timer3');
    assert.equal(paused.running,false);
    await current('.listen-written').click();
    await page.waitForURL('**/papers/' + unit + '.html');
    assert.ok(await current('.paper .answer-radio').isChecked());
    assert.equal(await current('.listening-link').innerText(),'Listening →');
    await page.locator('.listening-link').last().click();
    await page.waitForURL(url);
    assert.ok(await choice.isChecked());
    assert.equal((await saved('timer3')).elapsed,paused.elapsed);
    // An explicit fragment takes priority over the independent reading bookmark.
    await page.goto(url + '#listen-4');
    await page.waitForFunction(() => document.querySelector('#listen-4').getBoundingClientRect().top < innerHeight);
    await page.locator('#listen-3-2').evaluate(n=>n.scrollIntoView());
    await page.waitForFunction(k=>JSON.parse(localStorage.getItem(k))?.anchor==='listen-3-2',prefix+'listening:'+unit);
    await page.goto(origin + 'levels/N1.html');
    await page.goto(url);
    await page.waitForFunction(() => Math.abs(document.querySelector('#listen-3-2').getBoundingClientRect().top -
      document.querySelector('.listen-bar').offsetHeight - 16) < 3);
  }
  page.once('dialog',dialog=>dialog.accept());
  await page.locator('#listen-clear').click();
  assert.deepEqual((await saved('listening')).answers,{});
  assert.deepEqual(requests,[]);
  if (unit === 'N1_12_2016') {
    for (const code of ['ar','zh-Hans','zh-Hant','id','vi','en']) {
      await page.locator('header select').selectOption(code);
      await page.waitForFunction(code => document.documentElement.lang === code,code);
      await bounds();
      assert.equal(await current('.listen-choices').evaluate(n=>getComputedStyle(n).direction),'ltr');
      const language = JSON.parse(read('locale/' + code + '.json'));
      assert.equal(await current('.listen-transcript summary').textContent(),language['listen.transcript']);
      assert.equal(await current('#listen-transcript-heading').textContent(),language['listen.transcript']);
      for (const value of ['show','hide'])
        assert.equal(await current('[name=listen-transcripts][value='+value+']+span').textContent(),language['settings.behavior.'+value]);
    }
  }
  if (unit === 'N2_12_2017') {
    // Failed writes survive until retry. Switching off saving erases both tabs.
    await page.evaluate(() => {
      window.original = Storage.prototype.setItem;
      Storage.prototype.setItem = function(k,v) {
        if (k.includes(':listening:')) throw new DOMException('full','QuotaExceededError');
        return original.call(this,k,v);
      };
    });
    await choice.click();
    assert.match(await page.locator('#save-status').textContent(),/couldn't be saved/);
    await page.evaluate(() => Storage.prototype.setItem = window.original);
    await page.locator('#listen-speed').selectOption('1.5');
    assert.equal(Object.keys((await saved('listening')).answers).length,1);
    const other = await page.context().newPage();
    await other.goto(url);
    await other.locator('#listen-2-2 label').first().click();
    await page.waitForFunction(()=>document.querySelectorAll('.listen-choices input:checked').length===2);
    const shared = await saved('listening');
    await page.locator('#listen-continuous').check();
    assert.deepEqual((await saved('listening')).history,shared.history);
    assert.deepEqual((await saved('listening')).answers,shared.answers);
    await other.locator('#remember').evaluate(n=>n.click());
    await other.locator('#forget-dialog .warning-confirm').click();
    await page.waitForFunction(()=>!document.querySelector('#remember').checked);
    await choice.click();
    assert.equal(await saved('listening'),null);
    await other.locator('#remember').evaluate(n=>n.click());
    await page.waitForFunction(()=>document.querySelector('#remember').checked);
    assert.equal(await page.locator('.listen-choices input:checked').count(),2);
    await other.close();
  }
  const question = page.locator('#listen-2-2');
  const start = Number(await question.getAttribute('data-start'))/1000;
  const windowsPlayer = process.platform === 'win32' && browser.browserType().name() === 'webkit';
  if (!live && windowsPlayer) {
    // Windows Media Foundation fetches outside Playwright's network routes.
    // Simulate its rejection here so the offline suite stays offline.
    await page.locator('audio').evaluate(a=>{
      Object.defineProperty(a,'src',{writable:true,value:''});
      a.play = async()=>{throw new DOMException('Rejected stream','NotSupportedError');};
    });
  }
  await page.locator('audio').evaluate(a=>a.muted=true);
  await question.locator('.listen-play').click();
  let playback = 'network fallback';
  if (live) {
    const result = await page.waitForFunction(([t,external]) => {
      const a = document.querySelector('audio');
      if (!a.paused && a.currentTime > t && a.currentTime < t + 5) return 'playing';
      if (external && document.querySelector('#listen-message a[download]')) return 'download';
    }, [start,windowsPlayer], {timeout:60000});
    if (await result.jsonValue() === 'download') {
      const link = page.locator('#listen-message a[download]');
      const [download] = await Promise.all([page.waitForEvent('download'),link.click()]);
      assert.match(download.suggestedFilename(),/\.m4a$/);
      assert.equal(await download.failure(),null);
      assert.ok(fs.statSync(await download.path()).size>1000000);
      playback = 'external M4A download (Windows WebKit)';
    } else {
      await page.locator('#listen-toggle').click();
      await question.locator('summary').click();
      const line = question.locator('[data-cue]').first();
      await line.click();
      const end = Number(await line.getAttribute('data-end'))/1000;
      await page.waitForFunction(t => {
        const a = document.querySelector('audio');
        return a.paused && Math.abs(a.currentTime - t) < .5;
      }, end, {timeout:15000});
      playback = 'remote playback and transcript seek';
    }
  } else {
    await page.getByText(/Audio unavailable/).waitFor();
    const link = page.locator('#listen-message a');
    assert.equal(await link.getAttribute('href'),await page.locator('#listen-source').getAttribute('href')+'#t='+start);
    await page.locator('#listen-message button').click();
    assert.equal(await link.count(),0);
  }
  const src = await page.locator('#listen-source').getAttribute('href');
  assert.ok(requests.length && requests.every(r => r === src), name + ' remote URL');
  assert.deepEqual(errors,[]);
  console.log('PASS',name,width,playback);
  await context.close();
}

(async () => {
  inventory();
  if (process.argv.includes('--inventory')) return;
  const engine = require('playwright')[process.env.ASTRA_ENGINE || 'chromium'];
  const args = engine.name() === 'chromium' ? ['--disk-cache-size=1'] : [];
  const browser = await engine.launch({executablePath:process.env.ASTRA_BROWSER, args});
  try {
    if (process.argv.includes('--figures')) return await checkFigureFrames(browser);
    await checkTranscriptLookup(browser);
    await checkTranscriptSetting(browser);
    await checkAudioRecovery(browser);
    if (process.argv.includes('--recovery')) return;
    await checkReaderParity(browser);
    if (process.argv.includes('--parity')) return;
    await checkExport(browser);
    if (process.argv.includes('--export')) return;
    await checkRubi(browser);
    if (process.argv.includes('--rubi')) return;
    await checkPaperBorder(browser);
    await checkSizing(browser);
    await checkFigureFrames(browser);
    if (process.argv.includes('--sizing')) return;
    await checkToolbar(browser);
    if (process.argv.includes('--toolbar')) return;
    await checkReviewClock(browser);
    if (process.argv.includes('--clock')) return;
    if (engine.name() === 'chromium') await checkFontReuse(browser);
    await checkSwitching(browser);
    await checkMarks(browser);
    await checkAttempts(browser);
    for (const [name,width] of [['listening/N1_12_2025',820],['listening/N1_07_2026',1200],['listening/N2_12_2017',320],
                               ['listening/N3_07_2026',375],['listening/N3_07_2010',375],['listening/N1_12_2016',375]]) {
      await check(browser,name,width);
    }
  } finally { await browser.close(); }
})().catch(error => {console.error(error);process.exitCode=1;});
