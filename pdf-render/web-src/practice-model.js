/* Deterministic practice rules, shared with the regression checks. */
globalThis.AstraPractice = (() => {
  'use strict';
  const finite = (v, fallback=0) => typeof v==='number'&&Number.isFinite(v)&&v>=0?v:fallback;
  const direction = value => value==='up'?'up':'down';
  class Timer {
    constructor(saved, limitSeconds, now, mode='down', frozen=saved?.frozen===true, legacyOffset=0) {
      // The frozen flag identifies a current timer saved in the old slot.
      // Earlier compatible saves also supplied the wall clock and pause flag.
      if(saved?.version===1&&(typeof saved.frozen==='boolean'||
        (Number.isFinite(saved.wallStartedAt)&&typeof saved.manualRunning==='boolean'))){
        saved={...saved,version:2,startedAt:saved.wallStartedAt??saved.startedAt,running:saved.manualRunning??saved.running};
      }
      const legacy=saved?.version===1;
      if(!legacy&&saved?.version!==2)saved=null;
      const limit=finite(saved?.limit,limitSeconds*1000);
      let elapsed=finite(saved?.elapsed);
      // Old timestamps excluded intervals when the timer was disabled.
      const clockNow=legacy?now-legacyOffset:now;
      const away=saved?.running?Math.max(0,clockNow-finite(saved.startedAt,clockNow)):0;
      if(!frozen&&!saved?.frozen){
        elapsed+=legacy&&saved.direction==='down'?Math.min(away,Math.max(0,limit-elapsed)):away;
      }
      // Older completed saves contain no record of the time spent reviewing.
      let realElapsed=finite(saved?.realElapsed,null);
      if(realElapsed!==null)realElapsed+=away;
      else if(saved?.realElapsed===undefined&&!frozen&&!saved?.frozen)realElapsed=elapsed;
      const stoppedAtDeadline=legacy&&saved.direction==='down'&&saved.expired===true&&elapsed>=limit;
      this.state={version:2,limit,elapsed,realElapsed,startedAt:now,direction:direction(mode),frozen,
        running:!saved||saved.running===true||stoppedAtDeadline,
        notified:saved?.notified===true,revision:finite(saved?.revision)};
      if(saved?.listeningAway===true&&saved.frozen&&!this.state.running){
        if(frozen)this.state.listeningAway=true;
        else this.state.running=true;
      }
    }
    legacyRecord(offset=0,version=1){
      const record={...this.state,version};
      // Leave room for in-place saves near quota when both times can be restored from elapsed.
      if(!record.frozen&&record.realElapsed===record.elapsed)delete record.realElapsed;
      // Both readers default to countdown and an unannounced deadline.
      if(record.direction==='down')delete record.direction;
      if(!record.notified)delete record.notified;
      if(version===2)return record;
      const running=this.advancing&&!this.expired;
      if(running!==record.running||this.expired){
        record.manualRunning=record.running;
        record.running=running;
        if(this.expired)record.expired=true;
      }
      // A paused clock needs no offset. When the two clocks or their running
      // states differ, older readers use startedAt and the new reader uses wallStartedAt.
      if((running&&offset)||record.manualRunning!==undefined){
        record.wallStartedAt=record.startedAt;
        record.startedAt-=offset;
      }
      return record;
    }
    get advancing(){return this.state.running&&!this.state.frozen;}
    get expired(){return this.state.direction==='down'&&this.state.elapsed>=this.state.limit;}
    tick(now, mode=this.state.direction) {
      const s=this.state;
      const delta=Math.max(0,now-s.startedAt);
      if(this.advancing)s.elapsed+=delta;
      if(s.running&&s.realElapsed!==null)s.realElapsed+=delta;
      s.startedAt=now;s.direction=direction(mode);
      return this.seconds();
    }
    seconds() {
      const s=this.state;
      return s.direction==='up'?Math.floor(s.elapsed/1000):Math.max(0,Math.ceil((s.limit-s.elapsed)/1000));
    }
    // A trip is a durable pause. Only a running, completed review resumes
    // automatically, since its frozen clock has no manual resume control.
    leaveForListening(now){
      this.tick(now);
      if(this.state.frozen&&this.state.running)this.state.listeningAway=true;
      this.state.running=false;
    }
    returnFromListening(now){
      if(!this.state.listeningAway)return false;
      this.tick(now);
      delete this.state.listeningAway;
      this.state.running=true;
      return true;
    }
    setFrozen(frozen,now){this.returnFromListening(now);this.tick(now);this.state.frozen=frozen;}
    pause(now){if(!this.state.frozen){this.tick(now);this.state.running=false;}}
    resume(now){if(!this.state.frozen){this.tick(now);this.state.running=true;}}
    reset(now){const s=this.state;s.elapsed=0;s.realElapsed=0;s.startedAt=now;s.notified=false;}
    setLimit(seconds, now){this.tick(now);this.state.limit=seconds*1000;this.state.notified=false;}
    setCurrent(seconds, now){
      this.tick(now);const s=this.state;
      if(s.direction==='down'){s.limit=Math.max(s.limit,seconds*1000);s.elapsed=s.limit-seconds*1000;}
      else s.elapsed=seconds*1000;
      s.realElapsed=s.elapsed;
      s.notified=false;
    }
  }
  function format(seconds) {
    seconds=Math.max(0,Math.floor(seconds));
    return Math.floor(seconds/3600)+':'+String(Math.floor(seconds/60)%60).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
  }
  function parse(value) {
    const match=/^(\d{1,6}):([0-5]\d):([0-5]\d)$/.exec(value.trim());
    return match?Number(match[1])*3600+Number(match[2])*60+Number(match[3]):null;
  }
  const option=value=>Number.isInteger(value)&&value>=1&&value<=4;
  function restoreAnswer(saved) {
    const next={selected:saved.selected};
    if(typeof saved.firstCorrect==='boolean')next.firstCorrect=saved.firstCorrect;
    if(option(saved.firstSelected))next.firstSelected=saved.firstSelected;
    if(saved.firstUnknown===true)next.firstUnknown=true;
    return next;
  }
  // Keep the string map usable by older tabs. Their writes can change an
  // answer without updating its history, so bind metadata to the saved choice.
  function listeningAnswers(questions,saved){
    const result={},history=saved.history?.version===1?saved.history.fields:null;
    for(const {id,key,count} of questions){
      const value=saved.answers?.[id];
      if(typeof value!=='string'||!(/^[1-4]$/).test(value)||Number(value)>count)continue;
      const selected=Number(value),prior=history?.[id];
      const record=result[id]={selected};
      if(!key)continue;
      if(prior?.selected!==selected||prior.firstUnknown)record.firstUnknown=true;
      else if(option(prior.firstSelected)&&prior.firstSelected<=count){
        record.firstSelected=prior.firstSelected;
        record.firstCorrect=prior.firstSelected===key;
      }else if(typeof prior.firstCorrect==='boolean')record.firstCorrect=prior.firstCorrect;
    }
    return result;
  }
  function restoreBoundAnswer(saved, binding, question) {
    if(!question||!option(saved?.selected))return null;
    const current=binding===question.binding;
    const prior=question.previous;
    if(!current&&(!prior||binding!==prior.binding||!option(prior.key)))return null;
    const next=restoreAnswer(saved);
    // An unchanged key leaves even a boolean-only first verdict valid.
    const regrade=prior&&prior.key!==question.key;
    if(regrade&&!current&&!option(next.firstSelected)&&next.firstCorrect===true)next.firstSelected=prior.key;
    if(option(next.firstSelected))next.firstCorrect=next.firstSelected===question.key;
    else if(regrade&&typeof next.firstCorrect==='boolean'){
      // A cached runtime could write its old verdict under the corrected binding.
      delete next.firstCorrect;
      next.firstUnknown=true;
    }
    return next;
  }
  function firstFeedback(record, key) {
    if(!record||record.firstUnknown||typeof record.firstCorrect==='boolean'||!option(record.selected))return false;
    record.firstCorrect=record.selected===key;
    record.firstSelected=record.selected;
    return true;
  }
  function answer(previous, selected, key, feedbackVisible) {
    const next=previous?restoreAnswer(previous):{};
    next.selected=selected;
    if(feedbackVisible)firstFeedback(next,key);
    return next;
  }
  function recordFirstFeedback(questions, answers) {
    let changed=false;
    for(const q of questions)if(firstFeedback(answers[q.id],q.key))changed=true;
    return changed;
  }
  function progress(questions, answers) {
    const counts={total:questions.length,answered:0,correct:0,firstCorrect:0,firstTotal:0};
    for(const q of questions){
      const record=answers[q.id];
      if(!option(record?.selected))continue;
      counts.answered++;
      if(record.selected===q.key)counts.correct++;
      if(typeof record.firstCorrect==='boolean'){
        counts.firstTotal++;
        if(record.firstCorrect)counts.firstCorrect++;
      }
    }
    return counts;
  }
  function exportAnswer(question, record, firstTry, firstTryNote) {
    let selected=record?.selected ?? null;
    if(firstTry)question={...question,current_answer:selected};
    if(firstTry&&record?.firstUnknown)return {...question,user_answer:null,result:'unknown',answer_note:firstTryNote};
    if(firstTry && typeof record?.firstCorrect==='boolean'){
      // An older first-try miss has no recoverable option, even if the current choice is wrong.
      selected=record.firstSelected ?? (record.firstCorrect ? question.key : null);
      if(selected===null)return {...question,user_answer:null,result:'wrong',answer_note:firstTryNote};
    }
    const result=selected===null?'unanswered':selected===question.key?'correct':'wrong';
    return {...question,user_answer:selected,result};
  }
  function exportPaper(unit,title,sections,answers,firstTry,scope,firstTryNote='The original first-try choice was not recorded.') {
    const exported=[];
    let correctAnswers=0,totalQuestions=0;
    for(const section of sections){
      const groups=[];
      for(const group of section.groups){
        const questions=[];
        totalQuestions+=group.questions.length;
        for(const question of group.questions){
          const row=exportAnswer(question,answers[question.id],firstTry,firstTryNote);
          if(row.result==='correct')correctAnswers++;
          if(scope==='full'||row.result==='wrong')questions.push(row);
        }
        if(!questions.length && scope!=='full')continue;
        const context=group.context.filter(item=>scope==='full'||item.type!=='example');
        groups.push(context.length?{context,questions}:{questions});
      }
      if(groups.length)exported.push({...section,groups});
    }
    return {unit,title,export_scope:scope,option_numbering:'1-based',answer_basis:firstTry?'first_graded_choice':'grade_now_snapshot',
      correct_answers:correctAnswers,total_questions:totalQuestions,sections:exported};
  }
  function exportListening(unit,title,sections,answers,firstTry,scope) {
    const exported=[];
    let correct=0,total=0;
    for(const section of sections){
      const groups=[];
      for(const group of section.groups){
        const questions=[];
        for(const question of group.questions){
          const record=answers[question.id];
          if(!option(question.key)){
            if(scope==='full')questions.push({...question,user_answer:record?.selected??null,result:'ungraded'});
            continue;
          }
          total++;
          const row=exportAnswer(question,record,firstTry,'first_choice_not_recorded');
          if(row.result==='correct')correct++;
          if(scope==='full'||row.result==='wrong')questions.push(row);
        }
        if(questions.length)groups.push({...group,questions});
      }
      if(groups.length)exported.push({...section,groups});
    }
    return {unit,title,component:'listening',export_scope:scope,option_numbering:'1-based',
      answer_basis:firstTry?'first_graded_choice':'grade_now_snapshot',
      correct_answers:correct,total_questions:total,sections:exported};
  }
  function score(questions, answers, paper) {
    const old=paper.generation?.startsWith('historical');
    const combined=!old&&['N4','N5'].includes(paper.level);
    const definitions=old?[
      ['vocabulary','文字・語彙',100,q=>q.domain==='vocab'],
      ['reading_grammar','読解・文法',200,q=>q.domain!=='vocab']
    ]:combined?[
      ['written','語彙・文法・読解',120,()=>true]
    ]:[
      ['knowledge','語彙・文法',60,q=>q.domain!=='reading'],
      ['reading','読解',60,q=>q.domain==='reading']
    ];
    const sections=definitions.map(([id,label,maximum,belongs])=>{
      const rows=questions.filter(belongs);
      const profile=paper.scoring?.sections?.[id];
      const weighted=Boolean(profile&&rows.every(q=>finite(profile.weights[q.id])>0));
      const weight=q=>weighted?profile.weights[q.id]:1;
      const denominator=rows.reduce((n,q)=>n+weight(q),0);
      const correct=rows.filter(q=>answers[q.id]?.selected===q.key);
      const earned=correct.reduce((n,q)=>n+weight(q),0);
      return {id,label,maximum,total:rows.length,correct:correct.length,
        answered:rows.filter(q=>option(answers[q.id]?.selected)).length,
        weighted,denominator,earned,
        exact:weighted&&!paper.partial&&denominator===profile.raw_maximum,
        score:denominator?Math.round(earned/denominator*maximum):null};
    });
    const available=sections.filter(s=>s.score!==null);
    const subjects=old?[]:[['vocab','語彙'],['grammar','文法']];
    if(combined)subjects.push(['reading','読解']);
    // JLPT reference bands use raw correct responses per subject, including blanks in the denominator.
    const letters=subjects.map(([domain,label])=>{
      const rows=questions.filter(q=>q.domain===domain);
      const correct=rows.filter(q=>answers[q.id]?.selected===q.key).length;
      let grade='—';
      if(rows.length)grade=correct*100>=67*rows.length?'A':correct*100>=34*rows.length?'B':'C';
      return label+' '+grade;
    });
    return {sections,letters,old,combined,total:available.reduce((n,s)=>n+s.score,0),
      maximum:available.reduce((n,s)=>n+s.maximum,0),expectedMaximum:sections.reduce((n,s)=>n+s.maximum,0),
      correct:available.reduce((n,s)=>n+s.correct,0),answered:available.reduce((n,s)=>n+s.answered,0),
      questions:available.reduce((n,s)=>n+s.total,0),
      exact:available.length===sections.length&&available.every(s=>s.exact)};
  }
  function compare(a,b,mode) {
    if(mode==='newest'||mode==='oldest'){
      const order=(Number(a.year)-Number(b.year))||(Number(a.month||0)-Number(b.month||0));
      if(order)return mode==='newest'?-order:order;
    }
    return Number(a.rank)-Number(b.rank);
  }
  return {Timer,format,parse,answer,restoreAnswer,restoreBoundAnswer,listeningAnswers,recordFirstFeedback,progress,score,exportPaper,exportListening,compare};
})();
