// Collect text by computed CSS family, including fallback names and hidden rubi.
// Run from the repository root with Playwright for the offline shared font build.
const fs=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const site=path.resolve(process.argv[2]||'astraJLPT'),assets=path.join(site,'assets');
const read=file=>fs.readFileSync(file,'utf8');
const sheets=new Map(fs.readdirSync(assets).filter(f=>/^fonts(-[\da-f]+)?\.css$/.test(f))
  .map(f=>[f,[...read(path.join(assets,f)).matchAll(/font-family:"([^"]+)";src:url\("fonts\/([a-f0-9]{16}-0(?:-latin)?\.woff2)\?/g)]
    .map(m=>[m[1],m[2]])]));
function collect({markup,roles,layout}){
  if(markup){
    const doc=new DOMParser().parseFromString(markup,'text/html');
    doc.querySelectorAll('script,link,style,noscript,template,iframe,object').forEach(n=>n.remove());
    doc.querySelectorAll('[src],[srcset]').forEach(n=>{n.removeAttribute('src');n.removeAttribute('srcset')});
    document.body.replaceWith(doc.body);
    document.documentElement.className=doc.documentElement.className;
    document.documentElement.lang=doc.documentElement.lang;
  }
  if(layout){
    document.documentElement.classList.add('js');
    document.body.dataset.rubi=layout.rubi;
    const paper=document.querySelector('.paper');
    if(paper){
      paper.dataset.layout=layout.mode;paper.dataset.narrow=String(layout.mode==='responsive');
    }
  }
  const names=new Map(roles),out={},cache=new Map();
  function record(family,text){
    if(!text)return;
    if(!cache.has(family))cache.set(family,family.split(',').map(s=>names.get(s.trim().replace(/["']/g,''))).filter(Boolean));
    for(const file of cache.get(family)){
      // A listening-only fallback extends the effective repertoire here only.
      const extra=family.includes('ListeningSupplement')&&file===names.get('Body')||
        family.includes('ListeningHeading')&&file===names.get('Heading');
      const key=extra?'listening/'+file:file;
      out[key]=(out[key]||'')+text;
    }
  }
  const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  while(w.nextNode()){
    const n=w.currentNode;
    record(getComputedStyle(n.parentElement).fontFamily,n.data.replace(/[\t\r\n]/g,' '));
  }
  for(const el of document.querySelectorAll('[data-label],[data-number],[data-note-label],[data-japanese-label-colon],.option-feedback,.answer-bubble,.example-options>*,.example-source-options>li,.glossary-label,.question-no,.printed-choice,.option-number,.inline-question-no,.authored-word-gap,.instruction-boundary,.heading-wide-space')){
    for(const pseudo of ['::before','::after']){
      const css=getComputedStyle(el,pseudo);
      const content=css.content.replace(/counter\(list-item\)/g,'0123456789');
      if(content!=='none'&&content!=='normal')record(css.fontFamily,content.replaceAll('"',''));
      record(css.fontFamily,[el.dataset.label,el.dataset.noteLabel,el.dataset.number].join(''));
    }
  }
  return Object.fromEntries(Object.entries(out).map(([key,s])=>[key,[...new Set(s)].join('')]));
}
async function main(){
  const browser=await chromium.launch();
  try{
    const sets={},css=new Map(),work=[],narrow={};
    function walk(folder){
      for(const row of fs.readdirSync(folder,{withFileTypes:true})){
        const file=path.join(folder,row.name);
        if(row.isDirectory()){if(row.name!=='assets')walk(file);continue}
        if(!file.endsWith('.html'))continue;
        const source=read(file),links=[...source.matchAll(/href="(?:\.\.\/)*assets\/([^"?]+\.css)(?:\?[^"]*)?"/g)].map(m=>m[1]);
        const profiles=links.filter(n=>sheets.has(n));
        if(!profiles.length)continue;
        if(profiles.length!==1)throw Error('Expected one paper profile in '+file);
        const font=profiles[0],faces=new Map(sheets.get(font));
        if(!faces.has('Body')||!faces.has('Choice')||faces.size!==sheets.get(font).length)
          throw Error('Incomplete or duplicate roles in '+font);
        const keys=links.filter(n=>!sheets.has(n)).join(',');
        if(!css.has(keys))css.set(keys,keys.split(',').map(n=>read(path.join(assets,n))).join('\n'));
        work.push({file,keys,roles:sheets.get(font)});
      }
    }
    walk(site);
    // Font downloads and app scripts are unnecessary for computing the CSS font-family.
    // Blocking external requests also makes the scan independent of browser caches.
    let index=0;
    async function scan(){
      const page=await browser.newPage();let styles;
      await page.route('**/*',r=>r.abort());
      while(index<work.length){
        const {file,keys,roles}=work[index++];
        if(index%100===0)console.error('Scanned',index,'of',work.length);
        if(keys!==styles){
          await page.setContent('<!doctype html><style>'+css.get(keys)+'</style><body></body>');
          styles=keys;
        }
        const markup=read(file).replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'');
        for(const [width,layout] of [[1280,null],[1280,{mode:'fixed',rubi:'hide'}],
          [1280,{mode:'fixed',rubi:'show'}],[390,{mode:'responsive',rubi:'hide'}],[390,{mode:'responsive',rubi:'show'}]]){
          if(page.viewportSize().width!==width)await page.setViewportSize({width,height:900});
          const found=await page.evaluate(collect,{markup:layout?null:markup,roles,layout});
          const bindings=new Map(roles);
          if(bindings.get('Body')==='1bca3052abd0e355-0.woff2'){
            for(const [role,font] of roles){
              if(!font.startsWith('86e2572e8b691610-'))continue;
              if(!['BodyLatin','OptionNumeral'].includes(role))throw Error('Unexpected Ryumin role '+role);
              const key=path.relative(site,file).replaceAll('\\','/');
              narrow[key]=[...new Set((narrow[key]||'')+(found[font]||''))].sort().join('');
            }
          }
          for(const [file,chars] of Object.entries(found)){
            const target=sets[file]??=new Set();
            for(const c of chars)target.add(c);
          }
        }
      }
    }
    await Promise.all([scan(),scan()]);
    const characters=Object.fromEntries(Object.entries(sets).sort().map(([file,set])=>[file,[...set].sort().join('')]));
    const profiles=work.map(({file})=>path.relative(site,file).replaceAll('\\','/')).sort();
    console.log(JSON.stringify({pages:work.length,profiles,characters,narrow}));
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});

