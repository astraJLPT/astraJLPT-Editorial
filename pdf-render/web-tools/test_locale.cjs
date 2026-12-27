// Run against the packaged website, at a subpath, without hitting external servers.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const site=path.resolve(__dirname,'../../astraJLPT'),origin='http://astra.test/preview/';
const engine=process.env.ASTRA_ENGINE||'chromium';
const dictionary=code=>JSON.parse(fs.readFileSync(path.join(site,'locale',code+'.json')));
const languages=dictionary('internal/languages'),en=dictionary('en'),vi=dictionary('vi');
const prefix='astraJLPT:web:v1:';
(async()=>{
  const browser=await require('playwright')[engine].launch();
  try{
    const page=await browser.newPage({locale:'zh-TW',viewport:{width:1280,height:800}});
    page.setDefaultTimeout(6000);
    const requests=[],errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    let intercept;
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(!url.href.startsWith(origin))return route.abort();
      const name=decodeURIComponent(url.pathname.slice(new URL(origin).pathname.length));
      const file=path.resolve(site,name);
      if(!file.startsWith(site+path.sep)||!fs.existsSync(file))return route.abort();
      if(name.startsWith('locale/')){
        requests.push(name);
        const hash=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0,12);
        if(url.searchParams.get('v')!==hash)errors.push('Stale dictionary URL '+url);
        if(intercept)return intercept(route);
      }
      return route.fulfill({path:file});
    });
    const click=s=>page.locator(s).first().evaluate(el=>el.click());
    const text=s=>page.locator(s).first().evaluate(el=>el.textContent.trim());
    const stored=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),prefix+'preferences');
    const direction=selector=>page.locator(selector).first().evaluate(el=>getComputedStyle(el).direction);
    const waitFor=async code=>{
      await page.waitForFunction(code=>document.documentElement.lang===code&&document.getElementById('language')?.value===code,code);
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      assert.equal(await direction('html'),languages[code].dir||'ltr');
      assert.deepEqual(errors,[]);
    };
    const select=async code=>{await page.selectOption('#language',code);await waitFor(code);};
    const go=async(name,code)=>{await page.goto(origin+name);await waitFor(code);};
    const firstFont=selector=>page.locator(selector).first().evaluate(el=>
      getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g,''));
    async function checkSerifs(code,headings){
      const expected=code==='vi'?'AstraUITimes':'AstraUIGeorgia';
      const label='.language-control span[lang="'+code+'"]';
      for(const selector of ['#language',label,...headings]){
        assert.equal(await firstFont(selector),expected,code+' '+selector);
      }
      assert.equal(await firstFont('#language option[lang=vi]'),code==='vi'?'AstraUITimes':'Times New Roman');
      assert.equal(await firstFont('.wordmark'),'AstraUIGeorgia');
      assert.equal(await text(label),languages[code].name);
      assert.equal(await page.getAttribute(label,'aria-hidden'),'true');
    }
    async function checkSizing(dict,mode='auto'){
      const responsive=await page.getAttribute('.paper','data-layout')==='responsive';
      const percent=await page.inputValue('#paper-zoom');
      const auto=dict['settings.reading.auto'],fit=mode==='fit';
      assert.equal(await text('#text-output span'),auto+' ·');
      assert.equal(await text('#zoom-output span'),(fit?dict['reader.fit']:auto)+' · '+(responsive?dict['reader.screen']:'A4')+' ·');
      const expected=dict[fit?'reader.zoomValueFit':'reader.zoomValueAuto']
        .replace('{percent}',percent).replace('{layout}',responsive?dict['reader.screenLayout']:'A4');
      assert.equal(await page.getAttribute('#paper-zoom','aria-valuetext'),expected);
    }
    async function checkEmphasis(dict){
      const result=await page.evaluate(()=>{
        const preview=document.querySelector('[name=unclick-answer][value=allow]+span small');
        const help=document.querySelector('[name=llm-scope]').closest('.setting-row').querySelector('p');
        const color=el=>getComputedStyle(el).color;
        const sample=document.querySelector('[name=llm-scope][value=full]+span');
        return {preview:preview.textContent,help:help.textContent,
          click:color(preview.querySelector('.unclick-click')),clear:color(preview.querySelector('.unclick-clear')),
          wrong:color(help.querySelector('.score-wrong')),correct:color(help.querySelector('.score-correct')),
          unanswered:color(help.querySelector('.score-unanswered')),text:color(document.body),
          tick:color(sample.querySelector('.score-correct')),cross:color(sample.querySelector('.score-wrong'))};
      });
      assert.equal(result.preview,dict['practice.allowPreview']);
      assert.equal(result.help,dict['export.scopeHelp']);
      assert.equal(result.click,result.tick);
      assert.equal(result.clear,result.cross);
      assert.equal(result.wrong,result.cross);
      assert.equal(result.correct,result.tick);
      assert.equal(result.unanswered,result.text);
    }
    const pickerWidths=new Map();
    const banner=async reader=>{
      const layout=await page.evaluate(async()=>{
        await document.fonts.ready;
        const rect=s=>document.querySelector(s).getBoundingClientRect();
        const bar=rect('.topbar'),logo=rect('.wordmark'),lang=rect('#language'),settings=rect('#settings>summary');
        const names=[...document.querySelectorAll('.language-control span')];
        return {width:innerWidth,logo:logo.right,bar:bar.bottom,left:lang.left,right:lang.right,
          bottom:lang.bottom,settings:settings.left,end:settings.right,top:settings.top,
          picker:lang.width,height:lang.height,gear:settings.width,gearHeight:settings.height,
          globe:rect('.language-control svg').width>0,label:rect('.settings-label-text').width>0,
          font:parseFloat(getComputedStyle(document.querySelector('#language')).fontSize),
          frame:lang.height-2*parseFloat(getComputedStyle(document.querySelector('.language-control'),'::before').top),
          clipped:names.some(name=>name.scrollWidth>name.clientWidth+1),overflow:document.documentElement.scrollWidth-innerWidth};
      });
      const where=page.url()+' '+JSON.stringify(layout);
      assert.ok(layout.logo<layout.left&&layout.bottom<=layout.bar&&layout.right<=layout.width,where);
      assert.ok(!layout.clipped&&layout.overflow<=1,where);
      if(reader)assert.ok(layout.bottom<=layout.top&&Math.abs(layout.right-layout.end)<30,where);
      else{
        const w=layout.width,gap=w<=350?4:w<=650?8:Math.min(24,Math.max(12,w*.016));
        assert.ok(Math.abs(layout.settings-layout.right-gap)<.1&&layout.bottom>layout.top,where);
        if(!pickerWidths.has(w))pickerWidths.set(w,layout.picker);
        assert.ok(Math.abs(pickerWidths.get(w)-layout.picker)<1,where);
        assert.equal(layout.globe,w>=320,where);
        assert.ok(layout.end<=w,where);
        assert.equal(layout.font,w<=350?14:15,where);
        assert.equal(layout.frame,36,where);
        assert.equal(layout.label,w>400,where);
        if(w<=650)assert.ok(Math.min(layout.height,layout.gear,layout.gearHeight)>=44,where);
      }
    };
    await go('index.html','en');
    assert.deepEqual(requests,[]);
    assert.deepEqual(await page.locator('#language option').allTextContents(),Object.values(languages).map(l=>l.name));
    await page.evaluate(()=>window.sameVisit=true);
    for(const code of Object.keys(languages)){
      const dict={...en,...dictionary(code)};
      await select(code);
      await checkSerifs(code,['.entrance-title h1','.historical h2']);
      assert.equal(await direction('#language'),languages[code].dir||'ltr');
      assert.equal(await direction('.settings-panel'),languages[code].dir||'ltr');
      assert.equal(await direction('.mark-preview'),'ltr');
      assert.equal(await text('h1'),dict['catalog.choose']);
      const readme=page.locator('.entrance-foot p a');
      assert.equal(await readme.getAttribute('href'),'https://github.com/astraJLPT/astraJLPT-Editorial');
      assert.equal(await readme.textContent(),dict['catalog.readme']);
      assert.equal(await text('.entrance-foot p'),dict['catalog.collectionNote'].replace('{readme}',dict['catalog.readme']));
      assert.equal(await text('#historical h2'),dict['catalog.older']);
      assert.equal(await text('#forget-dialog p'),dict['browser.forgetConfirm']);
      assert.equal(await text('#reset-preferences-dialog p'),dict['browser.resetConfirm']);
      assert.equal(await page.locator('[data-settings=browser] a[href*="/locale/"]').count(),0);
      assert.equal(await text('.setting-row:has([name=star-behavior]) p'),dict['settings.behavior.showTheFullOrderWhenYou']);
      await checkEmphasis(dict);
      assert.equal(await page.getAttribute('#language','aria-label'),dict['language.label']);
      await click('#llm-reset-default');
      assert.equal(await text('#llm-confirm-text'),dict['export.confirmWebsite']);
      await click('#llm-confirm .warning-cancel');
      for(const width of [1822,1500,1050,651,650,401,400,390,351,350,320,319,280]){
        await page.setViewportSize({width,height:800});
        await banner(false);
      }
    }
    assert.equal(await page.evaluate(()=>window.sameVisit),true);
    assert.deepEqual(requests,Object.keys(languages).slice(1).map(c=>'locale/'+c+'.json'));
    const previous=(await stored()).values.language;
    intercept=route=>route.fulfill({status:503,body:'offline'});
    await page.selectOption('#language','vi');
    const retry=page.locator('#language-retry'),keep=page.locator('#language-keep');
    await retry.waitFor();
    assert.equal(await keep.isVisible(),false);
    assert.equal(await retry.textContent(),dictionary(previous)['language.loadError']);
    await waitFor(previous);
    await checkSerifs(previous,['.entrance-title h1']);
    assert.equal((await stored()).values.language,previous);
    intercept=null;
    await retry.click();
    await waitFor('vi');
    assert.equal((await stored()).values.language,'vi');
    requests.length=0;
    await go('levels/old-4.html','vi');
    await checkSerifs('vi',['.catalog-heading h1','.paper-card h2 a','.historical h2']);
    assert.deepEqual(requests,['locale/vi.json']);
    assert.ok(await page.evaluate(()=>window.astraLocaleRequest?.code==='vi'));
    assert.equal(await text('.catalog-sort option[value=newest]'),vi['catalog.newest']);
    await page.focus('#language');
    const styles=await page.evaluate(()=>{
      const css=selector=>getComputedStyle(document.querySelector(selector));
      const picker=getComputedStyle(document.querySelector('.language-control'),'::before'),sort=css('#catalog-sort');
      return {focus:picker.outlineColor,
        accent:css('.wordmark').color,color:picker.color,reading:css('body').color,
        border:picker.border,sortBorder:sort.border,radius:picker.borderRadius,sortRadius:sort.borderRadius,
        background:picker.backgroundColor,sortBackground:sort.backgroundColor};
    });
    assert.equal(styles.color,styles.reading);
    assert.equal(styles.focus,styles.accent);
    assert.equal(styles.border,styles.sortBorder);
    assert.equal(styles.radius,styles.sortRadius);
    assert.equal(styles.background,styles.sortBackground);
    await page.selectOption('#catalog-sort','newest');
    await select('zh-Hant');
    await checkSerifs('zh-Hant',['.catalog-heading h1','.paper-card h2 a']);
    assert.equal(await text('#catalog-order-note'),dictionary('zh-Hant')['catalog.newestNote']);
    assert.equal(await page.inputValue('#catalog-sort'),'newest');
    await select('id');
    for(const order of ['newest','oldest'])
      assert.equal(await text('#catalog-sort option[value='+order+']'),dictionary('id')['catalog.'+order]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await select('zh-Hant');
    // A slow, superseded request must never overwrite a more recent selection.
    let unblock;
    const blocked=new Promise(resolve=>unblock=resolve);
    intercept=async route=>{await blocked;return route.fulfill({json:vi});};
    const pending=page.waitForRequest(/vi\.json/);
    await page.selectOption('#language','vi');
    await pending;
    await checkSerifs('vi',[]);
    assert.equal(await firstFont('.catalog-heading h1'),'AstraUIGeorgia');
    assert.equal(await text('.language-status span'),dictionary('zh-Hant')['language.loading']);
    intercept=null;
    await select('id');
    const arrived=page.waitForResponse(/vi\.json/);
    unblock();
    await arrived;
    await waitFor('id');
    assert.equal((await stored()).values.language,'id');
    await select('en');
    assert.ok(!Object.hasOwn((await stored()).values,'language'));
    // Simulate another tab writing between the last preference sync and a local edit.
    for(const code of ['vi','en']){
      await page.evaluate(({key,code})=>{
        const latest=JSON.parse(localStorage[key]);
        if(code==='en')delete latest.values.language;else latest.values.language=code;
        localStorage[key]=JSON.stringify(latest);
        document.querySelector('#catalog-sort').value=code==='vi'?'oldest':'newest';
        document.querySelector('#catalog-sort').dispatchEvent(new Event('change'));
      },{key:prefix+'preferences',code});
      await waitFor(code);
      assert.equal((await stored()).values.catalogSort,code==='vi'?'oldest':'newest');
      assert.equal(await text('.catalog-sort option[value=newest]'),dictionary(code)['catalog.newest']);
    }
    // A failed saved choice must survive a transient outage until the user chooses a fallback.
    await select('ar');
    intercept=route=>route.fulfill({status:503,body:'offline'});
    await page.reload();await retry.waitFor();await waitFor('en');
    assert.equal((await stored()).values.language,'ar');
    assert.equal(await keep.innerText(),'Use English');
    await retry.click();await keep.waitFor();
    await keep.click();
    assert.equal(await retry.isVisible(),false);
    assert.equal(await keep.isVisible(),false);
    assert.ok(!Object.hasOwn((await stored()).values,'language'));
    intercept=null;
    await page.reload();await waitFor('en');
    assert.equal(await page.evaluate(()=>!!window.astraLocaleRequest),false);
    console.log('PASS language selection, cache keys, saved startup, failed downloads, retry, fallback and races');

    await go('index.html','en');
    const literal='<img src=x onerror=alert(1)>';
    intercept=route=>route.fulfill({json:{'catalog.choose':literal,'catalog.chooseLevel':'missing placeholder',
      'catalog.collectionNote':'{readme} first','catalog.readme':literal,
      'catalog.written':'','settings.panel.settings':false}});
    await select('vi');
    assert.equal(await text('h1'),literal);
    assert.equal(await page.locator('h1 img').count(),0);
    assert.equal(await text('.entrance-foot p'),literal+' first');
    assert.equal(await page.locator('.entrance-foot p img').count(),0);
    assert.equal(await page.getAttribute('.entrance-foot p a','href'),'https://github.com/astraJLPT/astraJLPT-Editorial');
    assert.equal(await text('.entrance-foot>span'),en['catalog.written']);
    assert.equal(await page.getAttribute('.level-card','aria-label'),en['catalog.chooseLevel'].replace('{level}','N5'));
    assert.equal(await text('#forget'),en['settings.browser.forgetAllSavedData']);
    await checkEmphasis(en);
    intercept=route=>route.fulfill({body:'{bad'});
    await page.selectOption('#language','id');
    await retry.waitFor();
    await waitFor('vi');
    assert.equal(await text('h1'),literal);
    await checkSerifs('vi',['.entrance-title h1']);
    intercept=null;
    await retry.click();await waitFor('id');
    await page.setViewportSize({width:1280,height:800});
    await go('papers/N1_workbook_2018.html','id');
    // The sticky controls must not cover the retry button on a paper.
    intercept=route=>route.abort();
    await page.selectOption('#language','zh-Hans');
    await retry.waitFor();
    intercept=null;
    await retry.click();
    await waitFor('zh-Hans');
    await select('id');
    await click('[name=llm-enabled][value=yes]');
    await click('.answer-radio');
    await click('[data-timer-action=pause]');
    const time=await text('#timer-display');
    const answer=await page.locator('.answer-radio:checked').getAttribute('id');
    const japanese=await text('.paper .question .source-block, .paper .option-text, .paper .tex-ja');
    const draft=page.locator('#llm-paper-prompt'),settings=page.locator('#llm-default-prompt');
    await draft.fill('Keep this exact draft {unit_name}');
    // Finish the browser's scroll to the edited field before moving back to a question.
    await draft.blur();
    await page.evaluate(async()=>{
      await document.fonts.ready;
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      document.documentElement.style.scrollBehavior='auto';
      scrollTo(0,1000);
    });
    await page.waitForFunction(()=>Math.abs(scrollY-1000)<4);
    for(const code of ['vi','zh-Hans','ar','ja','zh-Hant','en','id']){
      const dict={...en,...dictionary(code)};
      // Change the control in place without scrolling to the banner.
      await page.evaluate(code=>{
        const control=document.getElementById('language');
        control.value=code;control.dispatchEvent(new Event('change'));
      },code);
      await waitFor(code);
      assert.equal(await page.locator('.answer-radio:checked').getAttribute('id'),answer);
      assert.equal(await text('.paper .question .source-block, .paper .option-text, .paper .tex-ja'),japanese);
      assert.equal(await page.getAttribute('.paper','lang'),'ja');
      assert.equal(await direction('.paper'),'ltr');
      assert.equal(await direction('.paper-stage'),'ltr');
      assert.equal(await direction('#timer-display'),'ltr');
      assert.equal(await direction('#progress-count'),'ltr');
      assert.equal(await direction('[name=llm-position]+span small'),'ltr');
      assert.equal(await direction('.answer-announcement'),languages[code].dir||'ltr');
      await checkSizing(dict);
      for(const [selector,key] of [['.star-solution','starOrder'],['.vertical-scroll','verticalPassage'],['.table-scroll','table']]){
        const node=page.locator('.paper '+selector).first();
        assert.equal(await node.getAttribute('aria-label'),dict['reader.'+key]);
        assert.equal(await node.getAttribute('lang'),code);
        assert.ok(await node.evaluate(el=>[...el.children].every(child=>child.matches(':lang(ja)'))));
      }
      assert.equal(await text('#timer-display'),time);
      assert.equal(await text('#llm-export'),dict['export.action']);
      assert.equal(await text('#llm-reset-paper'),dict['export.resetFromSettings']);
      assert.equal(await text('#llm-reset-paper-website'),dict['export.resetWebsite']);
      assert.equal(await draft.inputValue(),'Keep this exact draft {unit_name}');
      assert.equal(await settings.inputValue(),dict['export.defaultPrompt']);
      assert.ok((await text('#score-title')).includes(dict['paper.workbook'].replace('{volume}','2')));
      assert.ok(Math.abs(await page.evaluate(()=>scrollY)-1000)<4);
      await click('#llm-reset-paper');
      assert.equal(await text('#llm-confirm-text'),dict['export.confirmPaper']);
      assert.equal(await text('#llm-confirm .warning-confirm'),dict['export.resetFromSettings']);
      await click('#llm-confirm .warning-cancel');
      await click('#llm-reset-paper-website');
      assert.equal(await text('#llm-confirm-text'),dict['export.confirmWebsitePaper']);
      await click('#llm-confirm .warning-cancel');
    }
    await page.evaluate(()=>scrollTo(0,0));
    await select('vi');
    for(const width of [1280,651,650,390,320]){
      await page.setViewportSize({width,height:800});
      await waitFor('vi');
      await banner(true);
    }
    await click('#llm-reset-paper');await click('#llm-confirm .warning-confirm');
    assert.equal(await draft.inputValue(),vi['export.defaultPrompt'].replace('{unit_name}',await text('#score-title')));
    await click('[name=auto-grade][value=hide]');
    await click('[data-grade]');
    assert.ok((await text('#score-explanation')).includes(vi['practice.timeUsedHelp']));
    assert.equal(await text('#score-dialog thead th'),vi['grade.section']);
    await click('#score-dialog [data-dialog-close]');
    await select('zh-Hant');
    assert.equal(await text('[data-grade]'),dictionary('zh-Hant')['practice.hideGrade']);
    await click('#settings>summary');
    await click('[name=settings-view][value=llm]');
    await settings.fill('Edited {unit_name}');
    await page.evaluate(()=>{const s=document.getElementById('language');s.value='vi';s.dispatchEvent(new Event('change'));});
    await waitFor('vi');
    assert.equal(await settings.inputValue(),'Edited {unit_name}');
    await click('#llm-save');
    await click('#close-settings');
    await select('id');
    assert.equal(await settings.inputValue(),'Edited {unit_name}');
    assert.equal(await text('#timer-display'),time);
    console.log('PASS prompt resets, drafts, Japanese content, answers, grades, timer and reader position');

    // A custom prompt can match the current language's default exactly.
    await select('vi');
    await click('#settings>summary');await click('[name=settings-view][value=llm]');
    await settings.fill(en['export.defaultPrompt']);await click('#llm-save');await click('#close-settings');
    await select('en');
    assert.equal((await stored()).values.llmPrompt,en['export.defaultPrompt']);
    await click('#llm-reset-paper-website');await click('#llm-confirm .warning-confirm');
    assert.equal(Object.hasOwn((await stored()).values,'llmPrompt'),false);
    await page.reload();await waitFor('en');await select('vi');
    assert.equal(await settings.inputValue(),vi['export.defaultPrompt']);
    await select('id');
    console.log('PASS resetting a saved prompt that matches the displayed default survives reload');

    await go('papers/N4_2000.html','id');
    await select('vi');
    assert.equal(await text('.coverage-notice'),vi['paperNote.N4_2000']);
    const failWrite=(selector,key)=>page.evaluate(({selector,key})=>{
      const original=Storage.prototype.setItem;
      Storage.prototype.setItem=function(name,value){
        if(name.startsWith(key))throw new DOMException('Full','QuotaExceededError');
        return original.call(this,name,value);
      };
      try{document.querySelector(selector).click();}finally{Storage.prototype.setItem=original;}
    },{selector,key:prefix+key});
    await failWrite('[data-timer-action=pause]','timer3:');
    assert.equal(await text('#toast'),vi['browser.timerError']);
    await click('#settings>summary');await click('[name=settings-view][value=browser]');
    await click('#remember');
    assert.ok(await page.locator('#forget-dialog').isVisible());
    assert.equal(await text('#forget-dialog p'),vi['browser.forgetConfirm']);
    await page.keyboard.press('Escape');
    await page.locator('#forget-dialog').waitFor({state:'hidden'});
    assert.ok(await page.isChecked('#remember'));
    assert.equal((await stored()).values.language,'vi');
    await click('#remember');await click('#forget-dialog .warning-cancel');
    assert.ok(await page.isChecked('#remember'));
    await click('#remember');await failWrite('#forget-dialog .warning-confirm','preferences');
    assert.equal(await text('#toast'),vi['browser.forgetError']);
    assert.equal((await stored()).remember,true);
    assert.ok(await page.isChecked('#remember'));
    await click('#remember');await click('#forget-dialog .warning-confirm');
    assert.equal(await text('#toast'),vi['browser.forgotten']);
    assert.equal((await stored()).remember,false);
    assert.equal(await page.isChecked('#remember'),false);
    await click('#close-settings');
    await select('zh-Hans');
    assert.equal((await stored()).values,undefined);
    requests.length=0;
    await page.reload();await waitFor('en');
    assert.deepEqual(requests,[]);
    assert.equal(await text('.coverage-notice'),en['paperNote.N4_2000']);
    await click('#remember');await select('vi');
    await click('#reset-preferences');await click('#reset-preferences-dialog .warning-confirm');
    await waitFor('en');
    assert.equal((await stored()).values.language,undefined);
    await go('sources/N1_2018.workbook.html','en');await select('vi');
    await checkSerifs('vi',['.source-page h1']);
    await select('zh-Hans');
    assert.equal(await text('.source-page h2'),dictionary('zh-Hans')['catalog.principalPdfs']);
    await go('reviews/N1_12_2026.html','zh-Hans');
    await select('vi');
    assert.equal(await page.getAttribute('main','lang'),'en');
    assert.equal(await firstFont('.review-page h1'),'AstraUIGeorgia');
    assert.equal(await firstFont('.review-group-heading h2'),'ui-monospace');
    // Verify filters on individual records. Review evidence and JSON stay in their own languages.
    const visible=()=>page.locator('.review-record:visible').evaluateAll(rows=>rows.map(r=>r.id));
    const shown=async selector=>page.locator(selector).first().isVisible();
    assert.equal(await text('#review-filter [value="resolved"]'),vi['caseReview.resolved']);
    await page.selectOption('#review-authority','owner_approved');
    assert.deepEqual(await visible(),['unresolved_cases-N1_12_2026-q031-grade']);
    await page.selectOption('#review-owner','batch');
    assert.deepEqual(await visible(),['unresolved_cases-N1_12_2026-q031-grade']);
    await page.selectOption('#review-filter','open');
    assert.deepEqual(await visible(),[]);
    await click('#review-clear');
    await page.selectOption('#review-filter','provisional_fix');
    assert.ok((await visible()).includes('unresolved_cases-N1_12_2026-survey-distractor'));
    await select('zh-Hant');
    assert.equal(await text('#review-filter [value="open"]'),dictionary('zh-Hant')['caseReview.open']);
    assert.equal(await page.inputValue('#review-filter'),'provisional_fix');
    await go('reviews/N2_12_2024.html','zh-Hant');
    for(const query of ['物事を推し進めて','物事を推おし進めて']){
      await page.fill('#review-search',query);
      assert.deepEqual(await visible(),['unresolved_cases-N2_12_2024-reading-b001-memory-experience',
        'unresolved_cases-N2_12_2024-PD-001','principal_differences-N2_12_2024-PD-001']);
    }
    await page.fill('#review-search',dictionary('zh-Hant')['caseReview.context']);
    assert.ok(await shown('#review-reading-b001'));
    await select('en');assert.equal(await shown('#review-reading-b001'),false);
    await select('zh-Hant');
    await page.fill('#review-search','体操');
    assert.deepEqual(await visible(),['unresolved_cases-N2_12_2024-vocab-q003-distractors']);
    await page.fill('#review-search','印象的');
    assert.deepEqual(await visible(),['unresolved_cases-N2_12_2024-vocab-q025-clothing-option']);
    await page.fill('#review-search','vocab-q045');
    assert.equal((await visible()).length,2);
    await page.selectOption('#review-filter','open');
    assert.deepEqual(await visible(),['unresolved_cases-N2_12_2024-vocab-q045-explanation-particle']);
    await click('#review-clear');
    await page.fill('#review-search','vocab-q045-princess-particle');
    assert.deepEqual(await visible(),['unresolved_cases-N2_12_2024-vocab-q045-princess-particle']);
    await click('#review-clear');
    for(let attempt=0;attempt<2;attempt++){
      await page.selectOption('#review-filter','difference');
      assert.equal((await visible()).length,3);
      await click('a[href="#unresolved_cases-N2_12_2024-PD-002"]');
      await page.waitForSelector('#unresolved_cases-N2_12_2024-PD-002:visible');
      assert.equal(await page.inputValue('#review-filter'),'all');
    }
    await page.selectOption('#review-confidence','high');
    assert.ok(await shown('#unresolved_cases-N2_12_2024-PD-008'));
    assert.equal(await shown('#unresolved_cases-N2_12_2024-PD-002'),false);
    await go('reviews/N5_07_2025.html','zh-Hant');
    const q20='#principal_differences-N5_07_2025-PD-001';
    assert.equal(await page.locator(q20+' .review-links').count(),0);
    await page.fill('#review-search','しゅうかんあと');
    assert.deepEqual(await visible(),[q20.slice(1)]);
    await page.setViewportSize({width:360,height:780});
    for(const code of Object.keys(languages)){
      await select(code);
      assert.equal(await direction('.review-content'),'ltr');
      if(code==='ja'){
        assert.equal(await text('.review-content>a'),'← N5の問題一覧');
        assert.equal(await text('.review-content>h1'),'N5 · 2025年7月');
      }
      assert.equal(await direction('#review-filter'),languages[code].dir||'ltr');
      assert.equal(await text('#review-count'),dictionary(code)['caseReview.count']
        .replace('{shown}','1').replace('{total}',String(await page.locator('.review-record').count())));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    }
    await page.setViewportSize({width:1280,height:800});
    console.log('PASS decision filters, linked IDs, language changes and narrow review layout');
    console.log('PASS fallback, plain text, saving preferences, historical paper, source and review');

    await select('en');
    await go('papers/N3_12_2026.html','en');
    for(const code of ['en','vi','ar','ja','en']){
      if(await page.inputValue('#language')!==code)await select(code);
      for(const selector of ['.result-text','.answer-announcement','.star-unavailable','.developer-note']){
        assert.ok(await page.locator('.paper '+selector).evaluateAll((nodes,code)=>
          nodes.length>0&&nodes.every(node=>node.matches(':lang('+code+')')),code),selector+' '+code);
      }
      assert.ok(await page.locator('.paper .option-text').first().evaluate(node=>node.matches(':lang(ja)')));
      assert.equal(await page.locator('.section-nav').getAttribute('aria-label'),dictionary(code)['reader.subjects']);
      assert.ok(await page.locator('.section-nav a').evaluateAll(links=>links.length>0&&links.every(a=>a.lang==='ja')));
    }
    await select('ar');
    await click('#settings>summary');
    await click('[name=settings-view][value=reading]');
    for(const [key,value,expected] of [['text','١٢٥',125],['zoom','١٤٠',140],['text','۱۲۵٫۵٪',126],['zoom','١٤x',140]]){
      const input=page.locator('#'+key+'-percent');
      await input.fill(value);await input.press('Enter');await waitFor('ar');
      assert.equal(await input.inputValue(),String(expected));
      assert.equal((await stored()).values[key],expected);
    }
    await click('#auto-text');await click('[data-zoom=auto]');
    await click('[name=settings-view][value=timer]');
    for(const value of ['٠:٠٠:٠٠','١:٦٠:٠٠']){
      await page.fill('#timer-limit',value);await click('#timer-limit-form button');
      assert.ok(await page.locator('#timer-limit').evaluate(input=>input.validity.customError));
    }
    await page.fill('#timer-limit','١:٣٠:٠٠');await page.press('#timer-limit','Enter');
    assert.equal(await text('#timer-limit-preview'),'1:30:00');
    await page.fill('#timer-current','۰:۰۵:۰۰');await click('#timer-current-form button');
    assert.equal(await text('#timer-edit-status'),dictionary('ar')['practice.timeUpdated']);
    await click('#close-settings');
    await click('[name=auto-grade][value=hide]');await click('[data-grade]');
    assert.ok(await page.locator('#score-sections th').evaluateAll(rows=>rows.length>0&&rows.every(th=>th.lang==='ja')));
    assert.ok((await text('#score-total [lang=ja]')).includes('語彙'));
    assert.ok(await page.locator('#score-total').evaluate(node=>node.matches(':lang(ar)')));
    await click('#score-dialog [data-dialog-close]');await click('[name=auto-grade][value=show]');
    console.log('PASS Arabic numeric inputs, invalid values and Japanese subject languages');
    await go('levels/N3.html','ar');
    assert.equal(await direction('.catalog'),'rtl');
    assert.ok((await text('.missing-questions li')).includes('1–15'));
    await select('vi');
    assert.ok((await text('.catalog-warning')).includes('không có câu 19 và 23 phần Từ vựng.'));
    assert.ok((await text('.paper-grid')).includes('Tháng 12 năm 2026'));
    for(const code of ['zh-Hans','zh-Hant']){
      await select(code);
      assert.ok((await text('.catalog-warning')).includes('第 19、23 '));
      assert.ok((await text('.scope')).includes('、'));
    }
    await select('ja');
    const ja=dictionary('ja');
    assert.ok((await text('.catalog-warning')).includes('文字・語彙の問19、23'));
    assert.ok((await text('.paper-grid')).includes('2026年12月'));
    assert.ok((await text('.scope')).includes('文字・語彙、文法、読解'));
    assert.equal(await text('.paper-card .listen-pdf'),ja['listen.pdf']);
    await go('listening/N3_12_2025.html','ja');
    assert.equal(await text('#listen-date'),'2025年12月');
    assert.ok((await page.title()).includes('2025年12月'));
    assert.equal(await text('.listen-transcript summary'),ja['listen.transcript']);
    assert.equal(await text('.paper-nav .listen-pdf'),ja['reader.pdf']);
    const pdf=await page.getAttribute('.paper-nav .listen-pdf','href');
    await page.goto(new URL(pdf,page.url()).href);
    await page.waitForSelector('html[lang=ja]');
    assert.equal(await text('#save'),ja['pdf.download']);
    assert.equal(await page.getAttribute('iframe','title'),ja['pdf.title']);
    await page.goto(origin+'pdf.html');
    await page.waitForSelector('html[lang=ja]');
    assert.equal(await text('#message'),ja['pdf.invalid']);
    await go('papers/N4_2006.html','ja');
    assert.equal(await text('.coverage-notice'),ja['paperNote.N4_2006']);
    console.log('PASS Japanese dates, question lists, listening, PDF viewer and partial paper');
    await select('ar');
    await go('papers/N4_2006.html','ar');
    assert.equal(await text('.coverage-notice'),dictionary('ar')['paperNote.N4_2006']);
    assert.equal(await direction('.coverage-notice'),'rtl');
    await page.setViewportSize({width:320,height:650});
    await click('[name=auto-grade][value=hide]');
    await click('[data-grade]');
    await waitFor('ar');
    assert.equal(await direction('#score-dialog'),'rtl');
    assert.equal(await direction('#score-sections td'),'ltr');
    assert.ok(await page.locator('#score-dialog').evaluate(el=>el.scrollTop===0&&el.scrollWidth<=el.clientWidth+1));
    await click('#score-dialog [data-dialog-close]');
    await click('[name=auto-grade][value=show]');
    await select('en');
    assert.equal(await direction('.coverage-notice'),'ltr');
    await page.setViewportSize({width:1280,height:800});
    console.log('PASS Arabic startup, range order, Japanese layout and narrow score dialog');
    await go('papers/N4_1997.html','en');
    const image=page.locator('.paper img.source-image-glyph').first();
    const original=await image.getAttribute('alt');
    const [,question,option]=original.match(/^Printed spelling choice (.+)-(\d+)$/);
    assert.equal(await image.getAttribute('lang'),'en');
    await select('vi');await checkSizing(vi);
    assert.equal(await image.getAttribute('alt'),vi['reader.printedSpelling'].replace('{question}',question).replace('{option}',option));
    assert.equal(await image.getAttribute('lang'),'vi');
    await click('[data-zoom=fit]');await waitFor('vi');
    intercept=route=>route.fulfill({json:{'reader.fit':'fit test'}});
    await select('id');await checkSizing({...en,'reader.fit':'fit test'},'fit');
    assert.equal(await image.getAttribute('alt'),original);
    assert.equal(await image.getAttribute('lang'),'en');
    intercept=null;
    await select('zh-Hans');await checkSizing(dictionary('zh-Hans'),'fit');
    await click('[data-zoom=auto]');await waitFor('zh-Hans');
    console.log('PASS sizing labels without a resize, region language, Japanese content and image fallback');

    // WebKit can take more than six seconds to reflow this 121-question
    // paper when a resize switches the reader between fixed and mobile layouts.
    if(engine==='webkit')page.setDefaultTimeout(20000);
    await select('en');
    await page.setViewportSize({width:320,height:568});
    await go('papers/N1_1996.html','en');
    await click('[name=auto-grade][value=hide]');
    for(const code of Object.keys(languages)){
      if(code!=='en')await select(code);
      await click('[data-grade]');await waitFor(code);
      assert.ok(await page.locator('#score-dialog').evaluate(dialog=>{
        const bounds=dialog.getBoundingClientRect(),total=dialog.querySelector('#score-total').getBoundingClientRect();
        return document.activeElement.id==='score-title'&&dialog.scrollTop===0&&total.top>=bounds.top&&total.bottom<=bounds.bottom;
      }),code+' score should be visible when grading on a short screen');
      await page.locator('#score-dialog').evaluate(dialog=>dialog.scrollTop=dialog.scrollHeight);
      await click('#score-dialog [data-dialog-close]');await click('[data-grade]');
    }
    await click('[name=auto-grade][value=show]');
    console.log('PASS opening and reopening mobile score reports in all languages');
    await click('[name=spoil-all][value=yes]');
    await click('.paper-end [data-paper-action=spoil]');
    await click('#confirm-paper-action');
    const readProgress=()=>page.locator('.reader-subbar').evaluate(async bar=>{
      await document.fonts.ready;
      for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);
      const rect=s=>bar.querySelector(s).getBoundingClientRect();
      const score=bar.querySelector('#progress'),bounds=bar.getBoundingClientRect(),progress=rect('#progress');
      const nav=rect('.section-nav'),gear=rect('.settings summary');
      return {title:score.title,label:score.getAttribute('aria-label'),correct:rect('.progress-correct').width>0,
        details:[...score.querySelectorAll('#progress-detail,#progress-short')].filter(el=>el.offsetWidth).map(el=>el.textContent),
        fits:bar.scrollWidth<=bar.clientWidth&&progress.top>=bounds.top-.1&&progress.bottom<=bounds.bottom+.1&&
          progress.right<=gear.left+.1&&(nav.right<=progress.left+.1||nav.bottom<=progress.top+.1)};
    });
    for(const code of Object.keys(languages)){
      await select(code);
      const dict={...en,...dictionary(code)};
      const format=s=>s.replace('{correct}','121').replace('{total}','121');
      const full=format(dict['reader.firstTry']),short=dict['reader.firstTryShort']&&format(dict['reader.firstTryShort']);
      let shortened=false;
      for(const width of [1280,650,390,320,285,265,240,220,390]){
        await page.setViewportSize({width,height:800});
        const state=await readProgress(),label=code+' at '+width;
        assert.ok(state.fits,label+' score must fit without clipping or overlapping controls');
        assert.equal(state.label,state.title,label);
        assert.ok(state.label.includes(full)&&state.label.includes(dict['reader.progressWord']),label+' full accessible score');
        assert.equal(state.details.length,1,label);
        if(short&&state.details[0]===short)shortened=true;
        else assert.equal(state.details[0],full,label);
        if(width>=390)assert.deepEqual(state.details,[full],label);
        if(width>=320)assert.ok(state.correct,label+' room for the grade beside the count');
      }
      assert.equal(shortened,!!short,code+' optional compact feedback');
    }
    await select('id');
    await page.setViewportSize({width:285,height:800});
    const narrow=await readProgress();
    assert.deepEqual(narrow.details,['pertama 121/121']);
    assert.ok(narrow.correct,'benar still fits beside the count');
    await click('[name=timer-enabled][value=no]');
    assert.deepEqual((await readProgress()).details,['Percobaan pertama 121/121']);
    await click('[name=timer-enabled][value=yes]');
    assert.deepEqual((await readProgress()).details,narrow.details);
    await click('[name=auto-grade][value=hide]');
    const hidden=await readProgress();
    assert.ok(hidden.fits&&!hidden.correct&&!hidden.label.includes('pertama'));
    assert.equal(await text('#progress-count'),'? / 121');
    console.log('PASS responsive first-try feedback, grade labels and hidden grades');
    assert.deepEqual(errors,[]);
    console.log('PASS '+engine+' localized website');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
