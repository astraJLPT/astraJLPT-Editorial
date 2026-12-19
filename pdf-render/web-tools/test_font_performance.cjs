// node pdf-render/web-tools/test_font_performance.cjs BASE_SHA [unit...]
// Isolate browser caches per run. Git, gzip and correctness probes stay outside timed visits.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process'),http=require('node:http'),{gzipSync}=require('node:zlib');
const {chromium}=require('playwright');
const base=process.argv[2]||'e44dc77ff2fffbc9d4d8b0da7b0ec95e9fc1ec29';
const units=process.argv.length>3?process.argv.slice(3):['N1_12_2026'];
const profiles=[[50,40,1],[20,50,4],[5,100,6],[1000,0,6]]; // Mbps, latency ms, CPU slowdown
const env=process.env,repeats=Number(env.ASTRA_FONT_RUNS||3);
const widths=(env.ASTRA_FONT_WIDTHS||'390,1280').split(',').map(Number);
const variants=['baseline','candidate'];
const root=path.resolve(__dirname,'../..'),site=path.join(root,'astraJLPT');
const overlays={baseline:env.ASTRA_FONT_REFERENCE,candidate:env.ASTRA_FONT_SITE};
const retired=new Map();
for(const folder of Object.values(overlays).filter(Boolean))
  retired.set(folder,new Set(JSON.parse(fs.readFileSync(path.join(folder,'retired.json'),'utf8'))));
const types={html:'text/html',js:'text/javascript',css:'text/css',woff2:'font/woff2',
  svg:'image/svg+xml',json:'application/json',png:'image/png',jpg:'image/jpeg',webp:'image/webp'};
function local(folder,file){
  const resolved=fs.realpathSync(path.join(folder,file));
  assert.ok(resolved.startsWith(fs.realpathSync(folder)+path.sep),'Path outside site');
  return fs.readFileSync(resolved);
}
function payload(version,file){
  const overlay=overlays[version];
  if(overlay){
    assert.ok(!retired.get(overlay).has(file),'Request for retired asset '+file);
    if(/\.html$|^assets\/fonts(?:[-.]|\/[\da-f]{16}-)/.test(file))
      assert.ok(fs.existsSync(path.join(overlay,file)),'Incomplete overlay: '+file);
  }
  const body=overlay&&fs.existsSync(path.join(overlay,file))?local(overlay,file):
    version==='baseline'||overlays.candidate||env.ASTRA_FONT_CALIBRATE
      ?execFileSync('git',['show',base+':astraJLPT/'+file],{cwd:root,maxBuffer:12e6,windowsHide:true})
      :local(site,file);
  const ext=path.extname(file).slice(1),zip=/^(html|js|css|svg|json)$/.test(ext);
  const data=zip?gzipSync(body,{level:6}):body;
  return {data,headers:{'Content-Type':types[ext]||'application/octet-stream',
    'Cache-Control':ext==='html'?'no-store':'public, max-age=600',
    'Content-Length':data.length,...(zip?{'Content-Encoding':'gzip'}:{})}};
}
async function host(){
  const cache=new Map(),errors=[],transfers=[];
  let measuring=false,current=null;
  const server=http.createServer((req,res)=>{
    try{
      const pathname=decodeURIComponent(req.url.split('?')[0].slice(1));
      if(pathname==='favicon.ico'||pathname==='empty.html'){
        res.writeHead(200,{'Content-Type':'text/html','Cache-Control':'no-store'});return res.end('<!doctype html>');
      }
      const key=current?current+'/'+pathname:pathname;
      const [version,...parts]=key.split('/'),file=parts.join('/');
      assert.ok(req.method==='GET'&&variants.includes(version)&&!file.includes('..')&&
        /^(?:index\.html|(?:levels|papers|listening|reviews|sources)\/[\w.-]+\.html|(?:assets|locale)\/[\w./-]+)$/.test(file),key);
      if(!cache.has(key)){
        assert.ok(!measuring,'Unprimed resource '+key);
        cache.set(key,payload(version,file));
      }
      const {data,headers}=cache.get(key);
      if(file.endsWith('.woff2'))transfers.push({url:req.url,bytes:data.length});
      res.writeHead(200,headers);res.end(data);
    }catch(e){errors.push(e.message);res.writeHead(404);res.end()}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {server,errors,transfers,url:'http://127.0.0.1:'+server.address().port+'/',
    timing:on=>{measuring=on},select:version=>{current=version}};
}
async function settle(page){
  await page.evaluate(async()=>{
    await document.fonts.ready;
    for(let i=0;i<3;i++)await new Promise(requestAnimationFrame);
    if([...document.fonts].some(f=>f.status==='error'))throw Error('Font load failed');
  });
}
async function settings(page,url){
  await page.goto(url);await settle(page);
  const click=selector=>page.locator(selector).first().evaluate(el=>el.click());
  await click('#settings>summary');
  for(const view of ['reading','marking']){
    await click('[name=settings-view][value='+view+']');await settle(page);
    assert.ok(await page.locator('[data-settings='+view+']').isVisible(),url+' '+view);
  }
  const files=await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('.woff2')).map(r=>r.name));
  const expected=/\/(N[45]|old-[34]|N4_2018\.workbook)\.html$/.test(url)?'1bca3052abd0e355':'86e2572e8b691610';
  assert.ok(files.some(f=>f.includes(expected+'-0.woff2?')),JSON.stringify({url,files}));
  return files;
}
async function snapshot(session){
  const {metrics}=await session.send('Performance.getMetrics');
  return Object.fromEntries(metrics.map(({name,value})=>[name,value*1000]));
}
async function visit(page,session,host,url){
  // Establish a same-origin renderer for the first CPU snapshot. Do not
  // interpose an extra navigation between the two legs of a real journey.
  if(page.url()==='about:blank')await page.goto(host.url+'empty.html');
  else if(page.url()===url)await page.goto('about:blank');
  const offset=host.transfers.length,start=await snapshot(session);
  await page.goto(url,{timeout:120000});
  const marks=await page.evaluate(async()=>{
    const frame=()=>new Promise(requestAnimationFrame);
    await document.fonts.ready;
    const fontsReady=performance.now();
    await frame();await frame();
    const ready=performance.now();
    if(!document.documentElement.classList.contains('js')||[...document.fonts].some(f=>f.status==='error'))
      throw Error('Reader or font load failed');
    return {fontsReady,ready};
  });
  const end=await snapshot(session);
  const stats=await page.evaluate(async()=>{
    const frame=()=>new Promise(requestAnimationFrame);
    const start=performance.now(),radio=document.querySelector('.question .answer-radio:not(:checked)');
    radio.click();await frame();await frame();
    const answer=performance.now()-start;
    if(!radio.checked)throw Error('Answer input did not respond');
    const resources=performance.getEntriesByType('resource');
    const fonts=resources.filter(r=>r.name.includes('.woff2'));
    const nav=performance.getEntriesByType('navigation')[0];
    // Chrome can deliver Paint Timing entries after the frame that was
    // presented. Wait only for the entry, retaining the actual paint timestamp.
    let paint=performance.getEntriesByName('first-contentful-paint')[0];
    for(let i=0;!paint&&i<120;i++){
      await frame();paint=performance.getEntriesByName('first-contentful-paint')[0];
    }
    if(!paint)throw Error('Missing first contentful paint '+location.href);
    if(!fonts.length||[...document.fonts].some(f=>f.status==='error'))
      throw Error('Missing or failed font '+location.href+' '+JSON.stringify([...document.fonts].map(f=>[f.family,f.status])));
    return {fontStart:Math.min(...fonts.map(f=>f.startTime)),fontEnd:Math.max(...fonts.map(f=>f.responseEnd)),
      interactive:nav.domInteractive,loaded:nav.loadEventEnd,domReady:nav.domContentLoadedEventEnd,
      firstPaint:paint.startTime,answer,requests:fonts.length,
      fontBytes:fonts.reduce((n,r)=>n+(r.transferSize?r.encodedBodySize:0),0),
      bodyBytes:[nav,...resources].reduce((n,r)=>n+(r.transferSize?r.encodedBodySize:0),0)};
  });
  const actual=host.transfers.slice(offset);
  assert.equal(actual.reduce((n,r)=>n+r.bytes,0),stats.fontBytes,'HTTP and Resource Timing disagree');
  for(const [label,metric] of Object.entries({task:'TaskDuration',style:'RecalcStyleDuration',layout:'LayoutDuration',
    mainCPU:'ThreadTime',processCPU:'ProcessTime'})){
    stats[label]=end[metric]-start[metric];
    assert.ok(stats[label]>=0,'Missing or reset '+metric);
  }
  assert.ok(stats.processCPU&&stats.task&&stats.layout,'Invalid CPU sample');
  return {...stats,...marks,downloads:actual.length};
}
async function pair(browser,host,version,job,profile){
  const {unit,width,from}=job,[mbps,latency,cpu]=profile;
  const context=await browser.newContext({viewport:{width,height:844}}),page=await context.newPage(),errors=[];
  // Runs are strictly sequential, in separate contexts. Switch server-side
  // bytes, keeping even the path and query-string cache keys production-like.
  host.select(version);
  const prefix=host.url,target=prefix+'papers/'+unit+'.html';
  page.on('pageerror',e=>errors.push(e.message));
  try{
    const session=await context.newCDPSession(page);
    await session.send('Network.enable');await session.send('Performance.enable');
    await session.send('Network.emulateNetworkConditions',{offline:false,latency,
      downloadThroughput:mbps*1e6/8,uploadThroughput:mbps*1e6/8});
    await session.send('Emulation.setCPUThrottlingRate',{rate:cpu});
    const offset=host.transfers.length;
    if(from){
      if(from.startsWith('papers/'))await visit(page,session,host,prefix+from);
      else await settings(page,prefix+from);
    }
    const before=host.transfers.length;
    const cold=await visit(page,session,host,target);
    const files=host.transfers.slice(offset);
    if(from){
      const prior=new Set(host.transfers.slice(offset,before).map(r=>r.url));
      for(const r of host.transfers.slice(before))assert.ok(!prior.has(r.url),'Font downloaded twice '+r.url);
      cold.journeyBytes=files.reduce((n,r)=>n+r.bytes,0);cold.journeyDownloads=files.length;
    }
    const warm=await visit(page,session,host,target);
    assert.deepEqual(errors,[]);assert.deepEqual(host.errors,[]);
    assert.ok(cold.requests>0&&(from||cold.fontBytes>0),'Missing cold font transfer');
    assert.equal(warm.fontBytes,0,'Cached repeat fetched another font');
    assert.equal(warm.downloads,0);
    return {cold,warm,files:files.map(r=>r.url.split('/').pop())};
  }finally{await context.close()}
}
const round=n=>Math.round(n*10)/10;
function median(values){
  const sorted=values.slice().sort((a,b)=>a-b),mid=Math.floor(sorted.length/2);
  return sorted.length%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2;
}
function summary(rows){
  const result={},mad={};
  for(const key of Object.keys(rows[0])){
    const values=rows.map(r=>r[key]),middle=median(values);
    result[key]=round(middle);mad[key]=round(median(values.map(v=>Math.abs(v-middle))));
  }
  return {...result,mad};
}
// Retain the three original gates. CPU time comes from the renderer's process
// and main thread clocks, independent of the emulated link and wall durations.
const limits={ready:[100,.15],firstPaint:[100,.15],answer:[50,.15],fontsReady:[100,.15],
  task:[75,.15],style:[25,.2],layout:[25,.2],processCPU:[32,.15],mainCPU:[32,.15]};
async function compare(browser,host,job,profile,runs,recheck=false){
  const samples={baseline:[],candidate:[]},costs=new Set();
  for(let i=0;i<runs;i++){
    const order=variants.slice();
    if((i+Number(recheck))%2)order.reverse();
    for(const version of order)samples[version].push(await pair(browser,host,version,job,profile));
    if(env.ASTRA_FONT_SAMPLES)fs.appendFileSync(env.ASTRA_FONT_SAMPLES,
      JSON.stringify({...job,profile,i,recheck,order,baseline:samples.baseline[i],candidate:samples.candidate[i]})+'\n');
    for(const state of ['cold','warm']){
      const before=samples.baseline[i][state],after=samples.candidate[i][state];
      for(const key of ['requests','fontBytes','downloads','journeyBytes','journeyDownloads']){
        if(after[key]>before[key])costs.add(state+' '+key);
      }
    }
  }
  const issues=[];
  for(const state of ['cold','warm']){
    const [before,after]=variants.map(v=>summary(samples[v].map(row=>row[state])));
    const row=JSON.stringify({...job,profile,state,repeats:runs,recheck,before,after,
      ...(state==='cold'?{files:variants.map(v=>samples[v][0].files)}:{})});
    if(env.ASTRA_FONT_LOG)fs.appendFileSync(env.ASTRA_FONT_LOG,row+'\n');
    console.log(row);
    for(const [metric,[floor,ratio]] of Object.entries(limits)){
      if(after[metric]>before[metric]+Math.max(floor,ratio*before[metric]))
        issues.push({...job,profile,state,metric,before:before[metric],after:after[metric]});
    }
  }
  return {issues,costs:[...costs]};
}
function journeys(width){
  return [
    ['N1_12_2026','papers/N1_07_2026.html'],['N2_12_2026','papers/N2_07_2026.html'],
    ['N3_12_2026','papers/N3_07_2026.html'],['N2_07_2026','papers/N1_07_2026.html'],
    ['N3_07_2026','papers/N2_07_2026.html'],['N5_07_2025','papers/N4_workbook_2018.html'],
    ['N4_workbook_2018','papers/N5_07_2025.html'],['N4_workbook_2018','papers/N1_07_2026.html'],
    ['N1_07_2026','papers/N4_workbook_2018.html'],['N1_12_2026','index.html'],
    ...['N1','N2','N3'].map(level=>[level+'_12_2026','levels/'+level+'.html']),
    ['N3_1991','levels/old-3.html'],['N4_1991','levels/old-4.html'],
    ['N4_workbook_2018','levels/N4.html'],['N5_07_2025','levels/N5.html'],
    ['N4_workbook_2018','sources/N4_2018.workbook.html']
  ].map(([unit,from])=>({unit,width,from})).filter(job=>
    (process.argv.length===3||units.includes(job.unit))&&
    (env.ASTRA_FONT_JOURNEYS==='all'||env.ASTRA_FONT_JOURNEYS.split(',').includes(job.from)));
}
async function main(){
  assert.ok(/^[a-f0-9]{7,40}$/.test(base)&&Number.isInteger(repeats)&&repeats>=3);
  assert.ok(units.every(u=>/^\w+$/.test(u))&&widths.every(w=>w>=320));
  const browser=await chromium.launch(),hosted=await host(),issues=[];
  const jobs=widths.flatMap(w=>env.ASTRA_FONT_JOURNEYS?journeys(w):units.map(unit=>({unit,width:w})));
  const selected=profiles.filter(p=>!env.ASTRA_FONT_MBPS||env.ASTRA_FONT_MBPS.split(',').includes(String(p[0])));
  assert.ok(selected.length&&jobs.length);
  console.error(JSON.stringify({base,browser:browser.version(),repeats,profiles:selected,overlays,limits}));
  try{
    for(const job of jobs){
      hosted.timing(false);
      for(const version of variants)await pair(browser,hosted,version,job,[1000,0,1]);
      hosted.timing(true);
      for(const profile of selected){
        const result=await compare(browser,hosted,job,profile,repeats);
        if(result.costs.length)issues.push({...job,profile,additional:result.costs});
        if(result.issues.length){
          console.warn('Rechecking possible timing regression',JSON.stringify(result.issues));
          const again=await compare(browser,hosted,job,profile,Math.max(9,repeats),true);
          if(again.costs.length)issues.push({...job,profile,additional:again.costs});
          issues.push(...again.issues);
        }
      }
    }
    assert.deepEqual(hosted.errors,[]);
    assert.deepEqual(issues,[],'Possible reader regression: '+JSON.stringify(issues));
  }finally{hosted.server.close();await browser.close()}
}
module.exports={host,settings,settle,units,widths,variants,limits,summary};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});

