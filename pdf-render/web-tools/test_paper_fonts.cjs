// Independent of the timed loop. Compare rendered glyph sources, pixels and
// unrounded text geometry against a local Git revision, including hidden ruby.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process'),{chromium}=require('playwright');
const {host,settings,settle,units,widths,variants}=require('./test_font_performance.cjs');
const base=process.argv[2];
assert.match(base,/^[0-9a-f]{7,40}$/);
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const extensions=JSON.parse(execFileSync('git',['show',base+':pdf-render/contracts/reader-font-extensions.json']));
const postscript={
  '05817e8ecde26621':'NotoSansJP-Thin','15be144b9a98afb1':'NotoSansJP-Thin',
  '5905a6fb914d6f27':'HiraMinPro-W3','8563d912f7a90640':'FutoGoB101Pr6N-Bold',
  '86e2572e8b691610':'RyuminPr5-Regular','b338caa746daa6ac':'RyuminPr5-Medium',
  'bc454d70b8f90662':'DFTegakiMakotoStd-W3','1bca3052abd0e355':'KyokaICAPro-Regular'
};
async function actual(page,selector,expected){
  const session=await page.context().newCDPSession(page);
  try{
    await session.send('DOM.enable');await session.send('CSS.enable');
    const {root}=await session.send('DOM.getDocument');
    const {nodeId}=await session.send('DOM.querySelector',{nodeId:root.nodeId,selector});
    const {fonts}=await session.send('CSS.getPlatformFontsForNode',{nodeId});
    assert.ok(fonts.length&&fonts.every(f=>f.glyphCount>0&&f.isCustomFont&&f.postScriptName===expected),
      JSON.stringify({selector,expected,fonts}));
  }finally{await session.detach()}
}
async function glyphs(page,unit){
  const inputs=Object.values(extensions[unit]||{}).map(row=>({
    source:row.source_sha256.slice(0,16),text:String.fromCodePoint(...row.codepoints)
  }));
  const probes=await page.evaluate(inputs=>{
    const roles=new Map();
    for(const sheet of document.styleSheets)for(const rule of sheet.cssRules){
      if(!(rule instanceof CSSFontFaceRule))continue;
      const id=rule.style.src.match(/fonts\/([a-f\d]{16})-0/);
      if(id&&!roles.has(id[1]))roles.set(id[1],rule.style.fontFamily);
    }
    const target=document.createElement('div');
    target.id='font-probes';target.lang='ja';
    target.style.cssText='position:absolute;top:0;left:0;background:white;color:black;width:760px;z-index:999999';
    document.body.append(target);
    for(const item of inputs){
      if(!roles.has(item.source))throw Error('Missing face '+item.source);
      const span=document.createElement('div');
      span.style.cssText='font:22px/1.5 '+roles.get(item.source)+';word-break:break-all';
      span.textContent=item.text;target.append(span);
    }
    return inputs.length;
  },inputs);
  if(!probes)return;
  await settle(page);
  for(const [i,item] of inputs.entries())await actual(page,'#font-probes>div:nth-child('+(i+1)+')',postscript[item.source]);
  return sha(await page.locator('#font-probes').screenshot());
}
async function geometry(page){
  return page.evaluate(()=>{
    const paper=document.querySelector('.paper'),base=paper.getBoundingClientRect();
    const walker=document.createTreeWalker(paper,NodeFilter.SHOW_TEXT),range=document.createRange();
    const rects=[];
    while(walker.nextNode()){
      const node=walker.currentNode;
      if(!node.data.trim())continue;
      range.selectNodeContents(node);
      for(const r of range.getClientRects())rects.push(r.x-base.x,r.y-base.y,r.width,r.height);
    }
    if(!rects.length)throw Error('Missing text');
    return rects;
  });
}
async function probe(browser,server,url,unit,width){
  const page=await browser.newPage({viewport:{width,height:844}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
    const offset=server.transfers.length;
    await page.goto(url+'papers/'+unit+'.html');await settle(page);
    const transferred=server.transfers.slice(offset);
    const bytes=transferred.reduce((n,r)=>n+r.bytes,0);
    const files=await page.evaluate(()=>performance.getEntriesByType('resource')
      .filter(r=>r.name.includes('.woff2')).map(r=>r.name.split('/').pop()));
    assert.deepEqual(transferred.map(r=>r.url.split('/').pop()).sort(),files.slice().sort(),unit);
    const binding=await page.evaluate(()=>{
      const roles=[...document.styleSheets].flatMap(s=>[...s.cssRules]).filter(r=>r instanceof CSSFontFaceRule);
      return Object.fromEntries(roles.map(r=>[r.style.fontFamily.replaceAll('"',''),r.style.src.split('fonts/').pop().split('?')[0]])
        .filter(([,f])=>!/-0-[\da-f]{16}\.woff2$/.test(f))
        .map(([role,file])=>[role,file.replace('-latin.woff2','.woff2')]));
    });
    const secondary=binding.Body.startsWith('1bca')&&binding.OptionNumeral?.startsWith('86e2');
    if(secondary){
      let used=false;
      for(const [role,selector] of [['OptionNumeral','.content-digits'],['BodyLatin','.tex-latin']]){
        if(!binding[role]?.startsWith('86e2'))continue;
        const selected=await page.evaluate(({role,selector})=>{
          const candidates=[...document.querySelectorAll('.paper '+selector)];
          const targets=candidates.flatMap(el=>[el,...el.querySelectorAll('*')]);
          const node=targets.find(el=>!el.children.length&&el.textContent.trim()&&el.getClientRects().length&&
            getComputedStyle(el).fontFamily.startsWith(role));
          if(!node)return false;
          node.dataset.fontProbe=role;return true;
        },{role,selector});
        if(selected){
          used=true;await actual(page,'[data-font-probe="'+role+'"]','RyuminPr5-Regular');
        }
      }
      assert.equal(files.some(f=>f.startsWith('86e2572e8b691610-')),used,unit+' unexpected Ryumin transfer');
    }
    const results=[];
    await page.locator('.question .answer-radio').first().evaluate(n=>n.click());
    // Exercise actual post-load transitions in both directions. The initial
    // shown state can be fitted before the last font arrives, even on A/A.
    await page.locator('[name=rubi][value=hide]').evaluate(n=>n.click());await settle(page);
    for(const rubi of ['show','hide']){
      await page.locator('[name=rubi][value='+rubi+']').evaluate(n=>n.click());await settle(page);
      assert.equal(await page.locator('body').getAttribute('data-rubi'),rubi);
      results.push(await geometry(page));
    }
    const pixels=await glyphs(page,unit);
    assert.deepEqual(errors,[]);
    return {results,pixels,files,binding,bytes};
  }finally{await page.close()}
}
// These historical review readings and source quotations formerly needed
// system fallback. Keep the text in its own inherited CSS context.
async function reviewGlyphs(browser,server){
  const samples={
    N3_1995:'浣睆',N3_2000:'乍凪彳柞',N1_07_2022:'專帶晢裝',N1_12_2009:'飴',
    N1_12_2012:'咽',N1_12_2015:'杈',N1_12_2020:'沮',N2_07_2009:'昜',N2_07_2022:'鉊',
    N2_07_2024:'薪',N2_12_2013:'袁',N2_12_2020:'齋',N2_12_2021:'藏',N2_1992:'槙',
    N3_12_2013:'唐',N3_12_2026:'你做几凭掉敲'
  };
  for(const [unit,chars] of Object.entries(samples)){
    const page=await browser.newPage();
    try{
      const bytes=[];
      for(const version of variants){
        const offset=server.transfers.length;
        await page.goto(server.url+version+'/reviews/'+unit+'.html');await settle(page);
        await page.evaluate(chars=>{
          for(const char of chars){
            const text=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
            let found=false;
            while(text.nextNode()){
              const node=text.currentNode,at=node.data.indexOf(char);
              if(at<0||node.parentElement.closest('script,style'))continue;
              if(!getComputedStyle(node.parentElement).fontFamily.startsWith('Body'))continue;
              for(let el=node.parentElement;el;el=el.parentElement)if(el.matches('details'))el.open=true;
              if(!node.parentElement.getClientRects().length)continue;
              const range=document.createRange(),probe=document.createElement('span');
              range.setStart(node,at);range.setEnd(node,at+char.length);
              probe.dataset.reviewProbe=char;range.surroundContents(probe);found=true;break;
            }
            if(!found)throw Error(location.pathname+' missing review text '+char);
          }
        },chars);
        await settle(page);
        const requests=server.transfers.slice(offset);
        bytes.push({count:requests.length,total:requests.reduce((sum,r)=>sum+r.bytes,0)});
      }
      const expected=unit==='N3_1995'||unit==='N3_2000'?'KyokaICAPro-Regular':'RyuminPr5-Regular';
      for(const char of chars)await actual(page,'[data-review-probe="'+char+'"]',expected);
      assert.ok(bytes[1].total>0&&bytes[1].total<=bytes[0].total&&bytes[1].count<=bytes[0].count,
        unit+' review downloads '+JSON.stringify(bytes));
      console.log(JSON.stringify({unit,chars,bytes}));
    }finally{await page.close()}
  }
}
async function main(){
  const browser=await chromium.launch(),server=await host();
  try{
    for(const unit of units)for(const width of widths){
      const values=[];
      for(const version of variants)values.push(await probe(browser,server,server.url+version+'/',unit,width));
      const [before,after]=values;
      assert.deepEqual(after.binding,before.binding,unit+' role assignments');
      assert.ok(after.bytes<=before.bytes&&after.files.length<=before.files.length,
        unit+' increased cold font traffic '+before.bytes+' -> '+after.bytes);
      assert.equal(after.pixels,before.pixels,unit+' supplement pixels');
      const delta=before.results.map((a,i)=>{
        const b=after.results[i];assert.equal(b.length,a.length,unit+' line fragments');
        return a.reduce((d,x,j)=>Math.max(d,Math.abs(x-b[j])),0);
      });
      assert.ok(delta.every(d=>d<.15),unit+' geometry '+delta);
      console.log(JSON.stringify({unit,width,delta,pixels:before.pixels,bytes:values.map(v=>v.bytes),files:values.map(v=>v.files)}));
    }
    for(const name of ['index',...['N1','N2','N3','N4','N5','old-1','old-2','old-3','old-4'].map(n=>'levels/'+n),
      ...['N1_2018','N2_2012','N2_2018','N3_2018','N4_2018'].map(n=>'sources/'+n+'.workbook')]){
      for(const version of variants){
        const page=await browser.newPage();
        const url=server.url+version+'/'+name+'.html';
        await settings(page,url);
        const expected=/\/(N[45]|old-[34]|N4_2018\.workbook)$/.test(name)?'KyokaICAPro-Regular':'RyuminPr5-Regular';
        await actual(page,'.mark-preview .option-text',expected);
        await page.locator('[name=settings-view][value=reading]').evaluate(n=>n.click());await settle(page);
        await actual(page,'.rubi-setting [for=rubi-hide] small',expected);
        await page.close();
      }
    }
    await reviewGlyphs(browser,server);
    assert.deepEqual(server.errors,[]);console.log('PASS rendered reader, review and preview faces');
  }finally{server.server.close();await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
