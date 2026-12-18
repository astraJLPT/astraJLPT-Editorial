// Untimed network, no CPU emulation. Run separately from navigation benchmarks.
// Report only DecodeFont thread CPU, excluding file transfer, shaping and paint.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {host,settle,units,variants,summary}=require('./test_font_performance.cjs');
const repeats=Number(process.env.ASTRA_FONT_RUNS||3);
assert.match(process.argv[2],/^[a-f0-9]{7,40}$/);
assert.ok(Number.isInteger(repeats)&&repeats>=3);
async function examine(browser,server,unit,version){
  const page=await browser.newPage({viewport:{width:390,height:844}});
  try{
    server.select(version);
    const session=await page.context().newCDPSession(page),trace=[];
    session.on('Tracing.dataCollected',({value})=>trace.push(...value));
    const complete=new Promise(resolve=>session.once('Tracing.tracingComplete',resolve));
    await page.goto(server.url+'empty.html');
    await session.send('Tracing.start',{categories:'blink,loading,devtools.timeline,fonts,disabled-by-default-devtools.timeline',
      transferMode:'ReportEvents'});
    await page.goto(server.url+'papers/'+unit+'.html');
    await settle(page);
    await session.send('Tracing.end');await complete;
    const threads=new Map(trace.filter(e=>e.name==='thread_name').map(e=>[e.pid+'/'+e.tid,e.args.name]));
    const events=trace.filter(e=>e.name==='DecodeFont'&&e.ph==='X');
    assert.ok(events.length&&events.every(e=>e.tdur>0&&threads.get(e.pid+'/'+e.tid)==='Font thread'),
      'Missing Chromium font worker trace or thread CPU time');
    return {decodes:events.length,threadMs:events.reduce((ms,e)=>ms+e.tdur/1000,0)};
  }finally{await page.close()}
}
async function main(){
  const browser=await chromium.launch(),server=await host();
  try{
    for(const unit of units){
      const rows={baseline:[],candidate:[]};
      for(let i=0;i<repeats;i++){
        for(const version of i%2?variants.slice().reverse():variants)
          rows[version].push(await examine(browser,server,unit,version));
      }
      console.log(JSON.stringify({unit,repeats,before:summary(rows.baseline),after:summary(rows.candidate)}));
    }
    assert.deepEqual(server.errors,[]);
  }finally{server.server.close();await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
