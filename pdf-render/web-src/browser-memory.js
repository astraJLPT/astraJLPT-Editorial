/* Origin-wide preferences and per-paper progress. */
globalThis.AstraBrowserMemory = class {
  constructor(getStorage, prefix) {
    this.getStorage=getStorage;this.prefix=prefix;this.available=true;
  }
  read(key) {
    let raw;
    try {raw=this.getStorage().getItem(this.prefix+key);this.readable=true;}
    catch (_) {this.readable=false;this.available=false;return null;}
    try {return JSON.parse(raw);} catch (_) {return null;}
  }
  write(key, value, onQuota) {
    try {
      const store=this.getStorage(),encoded=JSON.stringify(value);
      try {store.setItem(this.prefix+key,encoded);}
      catch (error) {
        if(error.name!=='QuotaExceededError'||!onQuota?.(store,encoded))throw error;
      }
      this.available=true;
      return true;
    } catch (_) {this.available=false;return false;}
  }
  preferences() {
    const saved=this.read('preferences');
    return {remember:saved?.remember!==false,
      values:saved?.remember===true&&saved.values&&typeof saved.values==='object'&&!Array.isArray(saved.values)?saved.values:{},
      epoch:Number.isSafeInteger(saved?.epoch)?saved.epoch:0};
  }
  savePreferences(values, previous=null, enable=false) {
    const latest=this.preferences();
    // Check the current flag at write time, even before another tab's event arrives.
    if(!enable&&!latest.remember)return null;
    const merged=previous?{...latest.values}:{...values};
    if(previous)for(const key of new Set([...Object.keys(previous),...Object.keys(values)])) {
      if(JSON.stringify(previous[key])===JSON.stringify(values[key]))continue;
      if(Object.hasOwn(values,key))merged[key]=values[key];else delete merged[key];
    }
    const record={remember:true,values:merged,epoch:latest.epoch};
    return this.write('preferences',record)?record:null;
  }
  openPractice(kind, paper, remember, epoch) {
    if(!paper)return null;
    const suffix=':'+(paper.storage_unit||paper.unit)+(paper.variant==='norubi'?':norubi':'');
    const key=kind+'3'+suffix,previousKey=kind+'2'+suffix,openedEpoch=epoch();
    const existing=remember?this.read(key):null;
    const previous=remember&&(existing===null||kind==='timer')?this.read(previousKey):null;
    const fromPrevious=kind==='timer'?[1,2].includes(previous?.version):Boolean(previous?.answers||Number.isFinite(previous?.position));
    const legacyKey=fromPrevious?previousKey:kind+suffix;
    let legacy=remember&&existing===null?(fromPrevious?previous:this.read(legacyKey)):null;
    let wroteLegacy=false,pending=null;
    const retirePaper=()=>{
      try{
        const store=this.getStorage();
        store.removeItem(this.prefix+previousKey);
        store.removeItem(this.prefix+kind+suffix);
      }catch{this.available=false;}
    };
    const recoverQuota=(store,encoded,legacyValue)=>{
      if(paper.variant==='norubi'||epoch()!==openedEpoch||(kind!=='paper'&&kind!=='timer'))return false;
      const target=this.prefix+key,current=store.getItem(target);
      const redundantPaper=kind==='paper'&&current!==null?store.getItem(this.prefix+previousKey):null;
      const source=this.prefix+(redundantPaper===null?legacyKey:previousKey),original=redundantPaper??store.getItem(source);
      if(original===null)return false;
      if(redundantPaper===null&&legacy&&JSON.stringify(JSON.parse(original))!==JSON.stringify(legacy))return false;
      if(current!==null){
        // A successful migration can leave two copies. The current save stays
        // durable throughout the retry, including after reopening the reader.
        const saved=JSON.parse(current);
        const hasProgress=kind==='timer'?[1,2].includes(saved?.version):saved?.answers||Number.isFinite(saved?.position);
        if(!hasProgress)return false;
        store.removeItem(source);
        try {store.setItem(target,encoded);}
        catch (error) {
          if(store.getItem(source)===null)store.setItem(source,original);
          throw error;
        }
        legacy=null;
      }else{
        // Without a current copy, replace the imported record atomically.
        // Stable tabs can rewrite paper2 at any time. Keep their last good
        // record until a separate paper3 write fits.
        if(!legacy||(kind==='paper'&&fromPrevious))return false;
        const replacement=legacyValue?JSON.stringify(legacyValue(fromPrevious?2:1)):encoded;
        store.setItem(source,replacement);
        legacy=JSON.parse(replacement);
        wroteLegacy=true;
      }
      return true;
    };
    // A tab running the previous reader can write a fresh timer on pagehide
    // without preserving listeningAway. Remember which frozen pause belongs
    // to a listening visit, independently of that tab's revision and timestamp.
    const reviewKey='listeningReview'+suffix;
    const save=(value,expectedEpoch,legacyValue)=>{
      wroteLegacy=false;
      const leaving=kind==='timer'&&value.listeningAway===true;
      if(leaving){
        const {limit,elapsed,realElapsed,revision}=value;
        if(!this.savePaper(reviewKey,{epoch:expectedEpoch,limit,elapsed,realElapsed,revision},expectedEpoch))return false;
      }
      const stored=this.savePaper(key,value,expectedEpoch,(store,encoded)=>recoverQuota(store,encoded,legacyValue));
      // Discard a failed departure or retire the marker after a successful return.
      if(kind==='timer'&&leaving!==stored){
        const review=this.read(reviewKey);
        if(review?.epoch===expectedEpoch&&review.revision<=value.revision){
          try{this.getStorage().removeItem(this.prefix+reviewKey);}catch{this.available=false;}
        }
      }
      if(kind==='paper'){
        pending=!stored&&!this.available?{
          value:JSON.stringify(value),epoch:expectedEpoch,base:this.read(key)??legacy
        }:null;
        if(stored&&!wroteLegacy){
          legacy=null;
          retirePaper();
        }
      }
      return stored;
    };
    if(kind==='paper'&&fromPrevious)save(previous,openedEpoch);
    else if(kind==='paper'&&(existing?.answers||Number.isFinite(existing?.position)))retirePaper();
    const read=()=>{
      const current=this.read(key)??(epoch()===openedEpoch?legacy:null);
      if(kind==='timer'&&current?.frozen&&!current.running&&!current.listeningAway){
        const review=this.read(reviewKey);
        if(review?.epoch===epoch()&&review.revision<current.revision&&review.limit===current.limit&&
            review.elapsed===current.elapsed&&review.realElapsed===current.realElapsed){
          return {...current,listeningAway:true};
        }
      }
      if(pending?.epoch!==epoch())return current;
      const draft=JSON.parse(pending.value),base=pending.base;
      if(!current||JSON.stringify(current)===JSON.stringify(base))return draft;
      // A bookmark and an answer can be edited independently in different tabs.
      const sameBookmark=current.position===base?.position&&current.positionUpdatedAt===base?.positionUpdatedAt
        &&JSON.stringify(current.anchor)===JSON.stringify(base?.anchor);
      const bookmark=sameBookmark||(draft.positionUpdatedAt??0)>(current.positionUpdatedAt??0)?draft:current;
      const merged={...bookmark,answers:{...current.answers},bindings:{...current.bindings}};
      for(const id of new Set([...Object.keys(base?.answers||{}),...Object.keys(draft.answers||{})])){
        if(JSON.stringify(base?.answers?.[id])===JSON.stringify(draft.answers?.[id])&&
            base?.bindings?.[id]===draft.bindings?.[id])continue;
        if(draft.answers?.[id])merged.answers[id]=draft.answers[id];else delete merged.answers[id];
        if(draft.bindings?.[id])merged.bindings[id]=draft.bindings[id];else delete merged.bindings[id];
      }
      return merged;
    };
    return {key,save,read,get unsaved(){return pending?.epoch===epoch();}};
  }
  savePaper(key, value, epoch, onQuota) {
    const current=this.preferences();
    return current.remember&&current.epoch===epoch&&this.write(key,value,onQuota);
  }
  removeKeys(matches) {
    try {
      const store=this.getStorage(),keys=[];
      // Removing an entry can reorder the remaining storage keys.
      for(let i=0;i<store.length;i++) {
        const key=store.key(i);
        if(key?.startsWith(this.prefix)&&matches(key.slice(this.prefix.length)))keys.push(key);
      }
      for(const key of keys)store.removeItem(key);
      return keys.every(key=>store.getItem(key)===null);
    } catch (_) {this.available=false;return false;}
  }
  forget() {
    const epoch=this.preferences().epoch+1;
    // Publish opt-out before clearing records so open tabs cannot recreate them.
    if(!this.readable||!this.write('preferences',{remember:false,epoch}))return false;
    const saved=this.read('preferences');
    if(saved?.remember!==false||saved.epoch!==epoch||Object.hasOwn(saved,'values'))return false;
    return this.removeKeys(key=>key!=='preferences');
  }
};
