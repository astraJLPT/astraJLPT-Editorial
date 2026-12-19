/* Storage behavior with two clients, including writes before event delivery. */
const assert=require('node:assert/strict');
require('../web-src/browser-memory.js');
const Memory=globalThis.AstraBrowserMemory,prefix='astraJLPT:test:';
class Store {
  constructor(){this.rows=new Map();this.writes=0;}
  get length(){return this.rows.size;}
  key(i){return [...this.rows.keys()][i]??null;}
  getItem(k){return this.rows.get(k)??null;}
  setItem(k,v){this.rows.set(k,String(v));this.writes++;}
  removeItem(k){this.rows.delete(k);}
}
let checks=0;
function check(name,fn){fn();checks++;console.log('PASS '+name);}
const store=new Store(),a=new Memory(()=>store,prefix),b=new Memory(()=>store,prefix);
const defaults={theme:'dark',line:90,spacingVersion:2};
check('new visitors remember without a prior record',()=>{
  assert.equal(a.preferences().remember,true);
  a.savePreferences(defaults);
  assert.deepEqual(b.preferences().values,defaults);
});
check('different fields changed in stale tabs are retained',()=>{
  a.savePreferences({...defaults,theme:'light'},defaults);
  b.savePreferences({...defaults,line:80},defaults);
  assert.deepEqual(a.preferences().values,{theme:'light',line:80,spacingVersion:2});
});
check('reset can replace saved custom settings',()=>{
  a.savePreferences({...defaults,customColors:{light:{bg:'#eeeeee'}}});
  a.savePreferences(defaults);
  assert.deepEqual(b.preferences().values,defaults);
});
const paper={answers:{'vocab-q001':{selected:2,completed:true,firstCorrect:true,attempts:1}},position:1432,bindings:{'vocab-q001':'frozen-binding'}};
check('paper and rendition records remain independent',()=>{
  assert.ok(a.savePaper('paper:N1_07_2011',paper,0));
  assert.ok(b.savePaper('paper:N3_07_2011',{...paper,position:42},0));
  assert.ok(b.savePaper('paper:N1_07_2011:norubi',{...paper,answers:{}},0));
  assert.deepEqual(b.read('paper:N1_07_2011'),paper);
  assert.equal(a.read('paper:N3_07_2011').position,42);
  assert.deepEqual(a.read('paper:N1_07_2011:norubi').answers,{});
});
check('current readers import the active old unit and ignore stale writes and forgotten epochs',()=>{
  let epoch=0;
  const unit={unit:'new-name',storage_unit:'N1_07_2011'},open=variant=>a.openPractice('paper',{...unit,variant},true,()=>epoch);
  const before=store.writes,ruby=open('rubi'),plain=open('norubi');
  assert.equal(store.writes,before);assert.deepEqual(ruby.read(),paper);assert.deepEqual(plain.read().answers,{});
  a.savePaper(ruby.key,{answers:{}},epoch);
  b.savePaper('paper:N1_07_2011',paper,epoch);assert.deepEqual(open('rubi').read(),{answers:{}});
  epoch++;assert.equal(plain.read(),null);
});
check('timers import the latest existing clock and keep review time when a previous reader closes',()=>{
  const store=new Store(),m=new Memory(()=>store,prefix),unit={unit:'test'};
  const previous={version:2,elapsed:35000,frozen:true,running:true};
  m.savePaper('timer:test',{version:1,elapsed:1000},0);
  m.savePaper('timer2:test',previous,0);
  const current=m.openPractice('timer',unit,true,()=>0);
  assert.deepEqual(current.read(),previous);
  const graded={...previous,realElapsed:39000};
  assert.ok(current.save(graded,0));
  m.savePaper('timer2:test',{...previous,revision:999999},0);
  assert.deepEqual(m.openPractice('timer',unit,true,()=>0).read(),graded);
});
check('only the matching frozen review survives an old tab dropping the departure flag',()=>{
  const store=new Store(),m=new Memory(()=>store,prefix),unit={unit:'test'};
  const timer=m.openPractice('timer',unit,true,()=>0);
  const paused={version:2,limit:60000,frozen:true,running:false,elapsed:10000,realElapsed:13000,revision:4};
  const departure={...paused,listeningAway:true};
  const write=store.setItem.bind(store);
  store.setItem=(k,v)=>{
    if(k===prefix+timer.key)throw new DOMException('Full','QuotaExceededError');
    write(k,v);
  };
  assert.equal(timer.save(departure,0),false);
  assert.equal(store.length,0);
  store.setItem=write;
  assert.equal(timer.save(departure,0),true);
  const rewritten={...paused,revision:5,startedAt:90000};
  for(const change of [{elapsed:0},{realElapsed:0},{running:true},{frozen:false},{limit:1000},{revision:3}]){
    m.savePaper(timer.key,{...rewritten,...change},0);
    assert.equal(timer.read().listeningAway,undefined);
  }
  m.savePaper(timer.key,rewritten,0);
  assert.equal(m.openPractice('timer',unit,true,()=>1).read().listeningAway,undefined);
  assert.equal(m.openPractice('timer',unit,true,()=>0).read().listeningAway,true);
  assert.ok(timer.save({...rewritten,running:true,revision:6},0));
  assert.equal(store.length,1);
  m.savePaper(timer.key,{...rewritten,revision:7},0);
  assert.equal(timer.read().listeningAway,undefined);
});
check('a failed in-place save or stale import preserves the last good paper',()=>{
  const store=new Store(),m=new Memory(()=>store,prefix),unit={unit:'test'},key=prefix+'paper:test';
  m.savePaper('paper:test',paper,0);
  const imported=m.openPractice('paper',unit,true,()=>0);
  store.setItem=()=>{throw new DOMException('Storage full','QuotaExceededError');};
  assert.equal(imported.save({...paper,position:50},0),false);
  assert.deepEqual(JSON.parse(store.getItem(key)),paper);
  const other={...paper,position:99};store.rows.set(key,JSON.stringify(other));
  store.setItem=(name,value)=>{
    if(name!==key)throw new DOMException('Storage full','QuotaExceededError');
    store.rows.set(name,value);
  };
  assert.equal(imported.save({...paper,position:10},0),false);
  assert.deepEqual(JSON.parse(store.getItem(key)),other);
});
check('paper2 is retired only after an isolated paper3 save succeeds',()=>{
  const store=new Store(),memory=new Memory(()=>store,prefix);
  const older=prefix+'paper2:test',current=prefix+'paper3:test',original=JSON.stringify(paper,null,2);
  store.setItem(older,original);
  const setItem=store.setItem.bind(store);
  store.setItem=()=>{throw new DOMException('Storage full','QuotaExceededError');};
  const record=memory.openPractice('paper',{unit:'test'},true,()=>0);
  assert.deepEqual(record.read(),paper);assert.equal(store.getItem(older),original);
  const edited={...paper,position:700};
  assert.equal(record.save(edited,0),false);assert.deepEqual(record.read(),edited);
  assert.equal(record.unsaved,true);assert.equal(store.getItem(current),null);assert.equal(store.getItem(older),original);
  store.setItem=setItem;
  assert.equal(record.save(edited,0),true);assert.equal(record.unsaved,false);
  assert.equal(store.getItem(older),null);assert.deepEqual(JSON.parse(store.getItem(current)),edited);
  setItem(older,original);
  assert.deepEqual(memory.openPractice('paper',{unit:'test'},true,()=>0).read(),edited);
  assert.equal(store.getItem(older),null);
  store.setItem=()=>{throw new DOMException('Storage full','QuotaExceededError');};
  const more={...edited,position:850};
  assert.equal(record.save(more,0),false);assert.deepEqual(record.read(),more);
  setItem(current,JSON.stringify(paper));
  assert.deepEqual(record.read(),paper,'A newer durable save wins over an unsaved local edit');
});
check('a paper3 save can reclaim a paper2 copy left after the reader opened',()=>{
  const store=new Store(),memory=new Memory(()=>store,prefix);
  const current='paper3:test',older=prefix+'paper2:test',original=JSON.stringify(paper,null,2);
  const saved={...paper,position:60},edited={...saved,answers:{...saved.answers,q2:{selected:3}}};
  memory.savePaper(current,saved,0);
  const record=memory.openPractice('paper',{unit:'test'},true,()=>0);
  store.setItem(older,original);
  const write=store.setItem.bind(store);
  let stillFull=true;
  store.setItem=(key,value)=>{
    if(key===prefix+current&&(stillFull||store.getItem(older)!==null))throw new DOMException('Full','QuotaExceededError');
    write(key,value);
  };
  assert.deepEqual(record.read(),saved);
  assert.equal(record.save(edited,0),false);
  assert.equal(store.getItem(older),original);assert.deepEqual(memory.read(current),saved);
  stillFull=false;
  assert.ok(record.save(record.read(),0));assert.equal(record.unsaved,false);
  assert.deepEqual(memory.read(current),edited);assert.equal(store.getItem(older),null);
});
check('pending answer edits survive peer bookmarks, peer answers and repeated failed writes',()=>{
  const store=new Store(),memory=new Memory(()=>store,prefix),id='paper3:test';
  const initial={answers:{a:{selected:1},b:{selected:2}},bindings:{a:'A',b:'B'},position:0};
  memory.savePaper(id,initial,0);
  const record=memory.openPractice('paper',{unit:'test'},true,()=>0),set=store.setItem.bind(store);
  store.setItem=()=>{throw new DOMException('Full','QuotaExceededError');};
  const local={...initial,answers:{a:{selected:4,firstSelected:1,firstCorrect:false}},bindings:{a:'A'}};
  assert.equal(record.save(local,0),false);
  const peer={...initial,position:60,positionUpdatedAt:20,anchor:{id:'c',offset:4},
    answers:{...initial.answers,c:{selected:3}},bindings:{...initial.bindings,c:'C'}};
  set(prefix+id,JSON.stringify(peer));
  const expected={...peer,answers:{...local.answers,c:peer.answers.c},bindings:{a:'A',c:'C'}};
  assert.deepEqual(record.read(),expected);
  assert.equal(record.save(record.read(),0),false);
  assert.equal(record.unsaved,true);
  assert.deepEqual(memory.read(id),peer);
  store.setItem=set;
  assert.ok(record.save({...record.read(),position:80,positionUpdatedAt:30},0));
  assert.equal(record.unsaved,false);
  assert.deepEqual(memory.read(id),{...expected,position:80,positionUpdatedAt:30});
});
check('a reopened timer3 reclaims its redundant timer2 copy only on a successful quota retry',()=>{
  const store=new Store(),memory=new Memory(()=>store,prefix),unit={unit:'test'};
  const older={version:2,elapsed:1000},current={...older,elapsed:30000},paused={...current,running:false};
  memory.savePaper('timer2:test',older,0);memory.savePaper('timer3:test',current,0);
  const timer=memory.openPractice('timer',unit,true,()=>0),set=store.setItem.bind(store);
  assert.deepEqual(timer.read(),current);
  let deny=true;
  store.setItem=(key,value)=>{
    if(key===prefix+timer.key&&(deny||store.getItem(prefix+'timer2:test')!==null))throw new DOMException('Full','QuotaExceededError');
    set(key,value);
  };
  assert.equal(timer.save(paused,0),false);assert.deepEqual(memory.read('timer2:test'),older);
  assert.deepEqual(timer.read(),current);deny=false;
  assert.ok(timer.save(paused,0));assert.deepEqual(timer.read(),paused);assert.equal(memory.read('timer2:test'),null);
});
check('forget requires a confirmed opt-out before deleting progress',()=>{
  for(const silent of [false,true]){
    const store=new Store(),memory=new Memory(()=>store,prefix);
    memory.savePreferences({llmPrompt:'custom'});
    memory.savePaper('paper3:test',paper,0);
    store.setItem=()=>{if(!silent)throw new DOMException('Denied','SecurityError');};
    assert.equal(memory.forget(),false);
    assert.equal(memory.preferences().remember,true);
    assert.equal(memory.preferences().values.llmPrompt,'custom');
    assert.deepEqual(memory.read('paper3:test'),paper);
  }
});
check('forget reports failed removal and supports retry while opted out',()=>{
  for(const silent of [false,true]){
    const store=new Store(),memory=new Memory(()=>store,prefix);
    memory.savePaper('paper3:test',paper,0);
    store.removeItem=()=>{if(!silent)throw new DOMException('Denied','SecurityError');};
    assert.equal(memory.forget(),false);
    assert.equal(memory.preferences().remember,false);
    assert.deepEqual(memory.read('paper3:test'),paper);
    delete store.removeItem;
    assert.equal(memory.forget(),true);
    assert.equal(memory.read('paper3:test'),null);
  }
});
check('forget keeps unrelated storage and prevents stale writes',()=>{
  store.setItem('unrelated','keep');assert.equal(a.forget(),true);
  assert.equal(store.getItem('unrelated'),'keep');
  assert.equal(b.preferences().remember,false);
  assert.equal(b.read('paper:N1_07_2011'),null);
  assert.equal(b.savePaper('paper:N1_07_2011',paper,0),false);
  assert.equal(b.savePreferences(defaults),null);
  assert.equal(b.preferences().remember,false);
});
check('explicit re-enable cannot revive another tab’s pending old records',()=>{
  const current=a.savePreferences(defaults,null,true);
  assert.equal(current.epoch,1);
  assert.equal(b.savePaper('paper:N1_07_2011',paper,0),false);
  assert.ok(a.savePaper('paper:N1_07_2011',paper,current.epoch));
});
check('legacy opt-out survives a new visit',()=>{
  store.setItem(prefix+'preferences',JSON.stringify({remember:false}));
  const fresh=new Memory(()=>store,prefix);
  assert.equal(fresh.preferences().remember,false);
  assert.equal(fresh.savePreferences(defaults),null);
});
check('legacy remembered preferences and progress need no migration',()=>{
  store.setItem(prefix+'preferences',JSON.stringify({remember:true,values:defaults}));
  assert.deepEqual(b.preferences(),{remember:true,values:defaults,epoch:0});
  assert.deepEqual(b.read('paper:N1_07_2011'),paper);
});
check('denied storage does not throw or disable in-memory use',()=>{
  const denied=new Memory(()=>{throw Error('SecurityError');},prefix);
  assert.equal(denied.preferences().remember,true);
  assert.equal(denied.available,false);
  assert.equal(denied.savePreferences(defaults),null);
  assert.equal(denied.savePaper('paper:a',paper,0),false);
  assert.equal(denied.forget(),false);
});
check('quota failure and malformed records are handled',()=>{
  const full=new Memory(()=>({getItem(){return null;},setItem(){throw Error('QuotaExceededError');}}),prefix);
  assert.equal(full.savePreferences(defaults),null);assert.equal(full.available,false);
  store.setItem(prefix+'preferences','{invalid');
  assert.equal(b.preferences().remember,true);assert.equal(b.available,true);
  assert.ok(b.savePreferences(defaults));
});
console.log(JSON.stringify({status:'pass',checks}));
