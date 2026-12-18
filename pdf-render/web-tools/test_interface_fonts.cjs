// Exercise real font matching and HTTP caching. Only this loopback server changes local names.
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const engine=process.env.ASTRA_ENGINE||'chromium',site=path.resolve(__dirname,'../../astraJLPT');
const names={Georgia:'Georgia-Regular', 'Georgia-BoldItalic':'Georgia-BoldItalic', TimesNewRomanPSMT:'TimesNewRoman-Regular'};
const [regular,margin,times]=Object.keys(names);
const preview='.mark-preview[data-style=margin] .sample-margin';
const types={css:'text/css',html:'text/html; charset=utf-8',js:'text/javascript',json:'application/json',
  png:'image/png',webp:'image/webp',woff2:'font/woff2',svg:'image/svg+xml'};

function testStyles(css,scenario){
  if(scenario==='partial')return css.replace(/local\("(Times New Roman|TimesNewRomanPSMT)"\)/g,'local("Georgia")');
  if(scenario==='blocked'||scenario==='all')
    css=css.replaceAll(', Georgia,',', MissingGeorgia,').replaceAll('"Times New Roman",','MissingTimes,');
  return css.replace(/local\("([^"]+)"\)/g,(match,name)=>{
    const face=name===regular?regular:name.startsWith('Georgia')?margin:times;
    return scenario===face||scenario==='all'||scenario==='blocked'?'local("Astra Missing")':match;
  });
}

async function host(){
  const requests=[],errors=[];
  const server=http.createServer((req,res)=>{
    try{
      const url=new URL(req.url,'http://localhost');
      if(url.pathname==='/favicon.ico'){res.writeHead(204);return res.end()}
      const [,scenario,...parts]=decodeURIComponent(url.pathname).split('/');
      const file=path.resolve(site,...parts),ext=path.extname(file).slice(1);
      assert.ok(file.startsWith(site+path.sep)&&Object.hasOwn(types,ext),url.href);
      let data=fs.readFileSync(file);
      if(file===path.join(site,'assets/site.css'))data=Buffer.from(testStyles(data.toString(),scenario));
      const face=Object.keys(names).find(key=>path.basename(file)===names[key]+'.woff2');
      if(face){
        requests.push({face,bytes:scenario==='blocked'?0:data.length});
        if(scenario==='blocked'){res.writeHead(403);return res.end()}
      }
      res.writeHead(200,{'Content-Type':types[ext],'Content-Length':data.length,
        'Cache-Control':ext==='html'?'no-store':'public, max-age=600'});
      res.end(data);
    }catch(e){errors.push(e.message);res.writeHead(404);res.end()}
  });
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  return {server,errors,requests,origin:'http://127.0.0.1:'+server.address().port+'/'};
}

async function settle(page){
  await page.evaluate(async()=>{
    const frame=()=>new Promise(requestAnimationFrame);
    await frame();await document.fonts.ready;await frame();await frame();
  });
}

async function layout(page,vi){
  const info=await page.evaluate(()=>{
    const el=s=>document.querySelector(s),rect=s=>el(s).getBoundingClientRect();
    const select=el('#language'),box=rect('#language'),label=el('.language-control span[lang="'+select.value+'"]');
    return {name:label.textContent,selected:select.selectedOptions[0].textContent,
      match:['fontFamily','fontSize','fontStyle','fontWeight','letterSpacing']
        .every(key=>getComputedStyle(label)[key]===getComputedStyle(select)[key]),
      fits:label.scrollWidth<=label.clientWidth+1&&rect('.wordmark').right<box.left&&
        box.right<=rect('#settings>summary').left&&Math.abs(box.top-rect('.language-control').top)<1,
      wrapped:[...document.querySelectorAll('.entrance-title h1,.catalog-heading h1,.paper-card h2')]
        .every(h=>h.scrollWidth<=h.clientWidth+1&&h.getBoundingClientRect().right<=innerWidth+1)};
  });
  assert.equal(info.selected,vi?'Tiếng Việt':'English');
  assert.equal(info.name,info.selected);
  assert.ok(info.match&&info.fits&&info.wrapped,JSON.stringify(info));
}

// Chromium exposes the actual glyph sources. The other engines expose face status and requests.
async function rendered(page){
  if(engine!=='chromium')return async()=>{};
  const session=await page.context().newCDPSession(page);
  await session.send('DOM.enable');await session.send('CSS.enable');
  return async(selector,expected,web)=>{
    const {root}=await session.send('DOM.getDocument');
    const {nodeId}=await session.send('DOM.querySelector',{nodeId:root.nodeId,selector});
    const {fonts}=await session.send('CSS.getPlatformFontsForNode',{nodeId});
    assert.ok(fonts.length&&fonts.every(f=>f.glyphCount>0),selector);
    if(expected)assert.deepEqual(fonts.map(f=>[f.postScriptName,f.isCustomFont]),[[expected,web]],selector);
    return fonts.map(f=>f.postScriptName+(f.isCustomFont?' (web)':' (local)'));
  };
}

async function checkReader(page,base){
  await page.goto(base+'papers/N1_07_2026.html');
  await page.waitForSelector('html[lang=vi]');
  const question=page.locator('#vocab-q001');
  await question.locator('.answer-radio').first().evaluate(n=>n.click());
  for(const [width,zoom] of [[1280,100],[390,85],[390,125]]){
    await page.setViewportSize({width,height:880});
    await page.locator('#paper-zoom').evaluate((el,value)=>{
      el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));
    },zoom);
    await settle(page);
    const mark=await question.evaluate(q=>{
      const el=q.querySelector('.margin-answer'),style=getComputedStyle(el,'::before');
      const box=el.getBoundingClientRect(),choices=q.querySelector('.options-grid').getBoundingClientRect();
      return {font:style.fontFamily,weight:style.fontWeight,style:style.fontStyle,content:style.content,
        clear:box.width>0&&box.right<choices.left&&box.top<choices.bottom&&box.bottom>choices.top};
    });
    assert.match(mark.font,/^AstraUIMargin/);
    assert.deepEqual([mark.weight,mark.style,mark.content,mark.clear],['700','italic','"1"',true],JSON.stringify(mark));
  }
}

async function scenario(browser,host,name,available){
  const base=host.origin+name+'/',page=await browser.newPage({viewport:{width:1280,height:880}});
  page.setDefaultTimeout(15000);
  page.on('pageerror',e=>host.errors.push(e.message));
  const check=await rendered(page),blocked=name==='blocked',partial=name==='partial';
  const web=key=>name==='all'||name===key||!available.includes(key);
  const records={},requests=host.requests;
  function expectRequests(...used){
    if(!blocked)assert.deepEqual(requests.map(r=>r.face).sort(),
      used.filter(k=>web(k)||partial&&k===times).sort(),name+' '+JSON.stringify(requests));
  }
  const click=s=>page.locator(s).first().evaluate(el=>el.click());
  try{
    requests.length=0;
    await page.goto(base+'index.html');await page.waitForSelector('#language');await settle(page);
    expectRequests(regular); // Unopened menu and hidden margin samples.
    records.logo=await check('.wordmark',!blocked&&regular,web(regular));
    await check('.entrance-title h1',!blocked&&regular,web(regular));
    await layout(page,false);
    await page.selectOption('#language','vi');await page.waitForSelector('html[lang=vi]');await settle(page);
    expectRequests(regular,times);
    for(const width of [1280,390,320]){
      await page.setViewportSize({width,height:880});await settle(page);await layout(page,true);
    }
    records.vi=await check('.entrance-title h1',!blocked&&!partial&&times,web(times));
    await check('#language',!blocked&&!partial&&times,web(times));
    await check('.wordmark',!blocked&&regular,web(regular));
    if(partial&&records.vi)assert.ok(records.vi.includes('TimesNewRomanPSMT (web)'),JSON.stringify(records));
    if(name==='all'){
      await page.locator('h1').evaluate(el=>el.textContent='Đường đến kỳ thi tháng mười hai'.normalize('NFD'));
      await settle(page);
      await check('.entrance-title h1',times,true);
    }
    await click('#settings>summary');await click('[name=settings-view][value=marking]');
    await page.locator(preview).first().waitFor();await settle(page);
    expectRequests(regular,times,margin);
    records.preview=await check(preview,!blocked&&margin,web(margin));
    const status=await page.evaluate(()=>Object.fromEntries([...document.fonts].filter(f=>f.family.startsWith('AstraUI'))
      .map(f=>[f.family,f.status])));
    for(const key of ['AstraUIGeorgia','AstraUITimes','AstraUIMargin']){
      // WebKit can reset a rejected face to unloaded after laying out the fallback.
      if(blocked)assert.ok(['unloaded','error'].includes(status[key]),name+' '+key);
      else assert.equal(status[key],'loaded',name+' '+key);
    }
    const cold=requests.splice(0);
    let warm;
    if(blocked){
      assert.deepEqual(new Set(cold.map(r=>r.face)),new Set(Object.keys(names)));
      assert.ok(Object.values(records).every(fonts=>!fonts||fonts.every(f=>!f.endsWith('(web)'))));
    }else if(name==='local'||name==='all'){
      await click('[name=marking][value=margin]');
      await page.goto(base+'levels/N1.html');await page.waitForSelector('html[lang=vi]');await settle(page);
      assert.equal(await page.evaluate(()=>window.astraLocaleRequest?.code),'vi');
      await layout(page,true);
      await click('#settings>summary');await click('[name=settings-view][value=marking]');await settle(page);
      await check(preview,margin,web(margin));
      await checkReader(page,base);
      warm=requests.splice(0);
      assert.deepEqual(warm,[],name+' warm visit');
    }
    console.log(JSON.stringify({engine,name,cold,warm,records,status}));
    assert.deepEqual(host.errors,[]);
  }finally{await page.close()}
}

(async()=>{
  const browser=await require('playwright')[engine].launch(),server=await host();
  try{
    // Test-only control. Some engines cannot match both names of an installed face.
    const probe=await browser.newPage();
    const available=await probe.evaluate(async()=>{
      const result=[];
      for(const [face,source] of [
        ['Georgia','local("Georgia")'],['Georgia-BoldItalic','local("Georgia Bold Italic"), local("Georgia-BoldItalic")'],
        ['TimesNewRomanPSMT','local("Times New Roman"), local("TimesNewRomanPSMT")']]){
        const style=face==='Georgia-BoldItalic'?{style:'italic',weight:'700'}:{};
        const test=new FontFace('Test',source,style);
        await test.load().catch(()=>{});
        if(test.status==='loaded')result.push(face);
      }
      return result;
    });
    await probe.close();
    for(const name of ['local','all',regular,times,margin,'partial','blocked'])
      await scenario(browser,server,name,available);
    console.log('PASS '+engine+' interface font sources, on-demand requests, cache and layout');
  }finally{server.server.close();await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
