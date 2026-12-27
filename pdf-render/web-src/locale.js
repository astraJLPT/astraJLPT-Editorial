/* Shared interface language. Only the registry and English are part of the bundle. */
globalThis.AstraLocale = (() => {
  'use strict';
  const {languages,english,optional={}}=globalThis.AstraMessages;
  const known=code=>typeof code==='string' && Object.hasOwn(languages,code);
  const direction=code=>languages[code].dir||'ltr';
  // Accept Arabic-Indic and extended Arabic-Indic input with any interface language.
  // The low four bits are the digit in both ranges. A pasted percent may include U+061C.
  function normalizeNumber(value){
    return value.replace(/[٠-٩۰-۹]/g,digit=>digit.charCodeAt(0)&15)
      .replace(/٫/g,'.').replace(/٪\u061c?$/,'%');
  }
  let active='en', messages=english;
  const t=(key,values={})=>{
    const template=messages[key]??english[key];
    if(template===undefined&&Object.hasOwn(optional,key))return '';
    if(template===undefined)throw new Error('Unknown translation key '+key);
    // A literal {unit_name} in a prompt or its help belongs to the export editor.
    return template.replace(/\{(\w+)\}/g,(token,name)=>Object.hasOwn(values,name)?values[name]:token);
  };
  function validate(data){
    if(!data || typeof data!=='object' || Array.isArray(data))throw new Error('Invalid dictionary');
    const valid=Object.create(null);
    const tokens=value=>(value.match(/\{\w+\}|[{}]/g)||[]).sort().join();
    for(const [key,value] of Object.entries(data)){
      const source=Object.hasOwn(optional,key)?optional[key]:key;
      if(Object.hasOwn(english,source) && typeof value==='string' && value.trim() && tokens(value)===tokens(english[source]))valid[key]=value;
    }
    if(!Object.keys(valid).length)throw new Error('Empty dictionary');
    return valid;
  }

  // Keep the original text nodes, input controls, inline samples and event handlers.
  // Bind only known interface elements, never arbitrary examination text or records.
  const bindings=[];
  function bind(node,key,attr){
    if(!node)return;
    const get=typeof key==='function'?key:()=>t(key);
    if(attr){
      bindings.push(()=>node.setAttribute(attr,get()));
      return;
    }
    const text=node.nodeType===Node.TEXT_NODE?node:[...node.childNodes].find(n=>n.nodeType===Node.TEXT_NODE&&n.data.trim());
    if(!text)return;
    const prefix=text.data.match(/^\s*/)[0],suffix=text.data.match(/\s*$/)[0];
    bindings.push(()=>{text.data=prefix+get()+suffix;});
  }
  function all(selector,key,attr,root=document){
    for(const node of root.querySelectorAll(selector))bind(node,key,attr);
  }
  function group(root,prefix,map){
    if(!root)return;
    for(const [name,selector] of Object.entries(map))all(selector,prefix+'.'+name,null,root);
  }
  // Keep dictionaries plain text. Only the existing markup in these two settings
  // supplies tags and colors. A translator can reorder the words or omit a term.
  const coloredWords={
    'unclick-click':{id:'klik',vi:'click',ja:'クリック','zh-Hans':'点','zh-Hant':'點',ar:'اضغط'},
    'unclick-clear':{id:'unclick',vi:'bỏ chọn',ja:'選択解除','zh-Hans':'取消选择','zh-Hant':'取消選取',ar:'لإلغاء الاختيار'},
    'score-wrong':{id:'salah',vi:'sai',ja:'誤答','zh-Hans':'错题','zh-Hant':'錯題',ar:'الأخطاء'},
    'score-correct':{id:'benar',vi:'đúng',ja:'正解','zh-Hans':'答对','zh-Hant':'答對',ar:'الصحيحة'}
  };
  function bindColored(node,key){
    if(!node)return;
    const original=[...node.childNodes],marks=[...node.children];
    bindings.push(()=>{
      if(active==='en'||!Object.hasOwn(messages,key)){
        node.replaceChildren(...original);
        return;
      }
      const text=t(key),matches=[];
      for(const mark of marks){
        const word=mark.className==='score-unanswered'?t('export.unanswered'):coloredWords[mark.className]?.[active];
        if(!word)continue;
        const index=text.indexOf(word);
        if(index>=0&&index===text.lastIndexOf(word))matches.push({index,word,mark});
      }
      const parts=[];
      let offset=0;
      for(const {index,word,mark} of matches.sort((a,b)=>a.index-b.index)){
        if(index<offset)continue;
        const span=mark.cloneNode(false);
        span.textContent=word;
        parts.push(text.slice(offset,index),span);
        offset=index+word.length;
      }
      node.replaceChildren(...parts,text.slice(offset));
    });
  }
  function bindSettings(){
    const panel=document.querySelector('#settings');
    if(!panel)return;
    const section=name=>panel.querySelector('[data-settings="'+name+'"]');
    const nameOf=value=>value.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
    function row(selector,prefix,heading,help,labels={}){
      const root=panel.querySelector(selector)?.closest('.setting-row');
      if(!root)return;
      const key=slug=>slug.includes('.')?slug:prefix+'.'+slug;
      if(heading){
        bind(root.querySelector('h3'),key(heading));
        all('.segmented[aria-label]',key(heading),'aria-label',root);
      }
      if(help)bind(root.querySelector('p'),key(help));
      for(const input of root.querySelectorAll('input[type=radio]')){
        bind(input.nextElementSibling,key(labels[input.value]||nameOf(input.value)));
      }
    }
    all('#settings>summary','settings.panel.openSettings','aria-label');
    all('#settings>summary','settings.panel.settings','title');
    all('#close-settings','settings.panel.closeSettings','aria-label');
    all('.settings-tabs','settings.panel.settingsCategories','aria-label');
    all('.settings-label-text,.settings-title h2','settings.panel.panelHeading');
    for(const input of panel.querySelectorAll('[name=settings-view]')){
      const tab={reading:'paper',appearance:'theme'}[input.value]||input.value;
      bind(input.nextElementSibling,tab==='llm'?'export.tab':'settings.panel.'+tab);
    }
    group(section('appearance'),'settings.appearance',{
      theme:'.theme-picker .setting-heading h3',threeRandomPicks:'.settings-label',findAPalette:'.theme-search',
      readingTextColor:'#monkeytype-text-source h3',autoChoosesTheMoreReadablePalette:'#monkeytype-text-source p:first-of-type'
    });
    all('.theme-picker details>summary',()=>t('settings.appearance.allPalettes',{count:globalThis.AstraThemes?.monkeytype.length??0}));
    all('#theme-search','settings.appearance.searchThemes','placeholder');
    all('#monkeytype-text-source .segmented','settings.appearance.monkeytypeReadingTextColor','aria-label');
    for(const input of panel.querySelectorAll('[name=text-source]'))bind(input.nextElementSibling,'settings.appearance.'+input.value);
    group(section('appearance'),'theme',{
      colors:'.color-editor-heading h3',reset:'#reset-theme-colors',chooseASwatchOrEnterHex:'#color-format-help',
      moreColors:'.advanced-colors>summary',fillOpacity:'.fill-opacity-controls h4',
      appliesToCorrectWrongAndGradeless:'.fill-opacity-controls p',opacity:'.color-opacity'
    });
    all('.theme-editor','theme.customize','aria-label');
    all('#reset-theme-colors','theme.resetThis','aria-label');
    const colors={bg:'background',text:'readingText',muted:'secondaryText',accent:'interfaceAccent',
      correct:'correct',wrong:'wrong',neutral:'gradelessAnswer',raised:'buttonsControls',
      'correct-ink':'correctTextNumbers',edge:'paperOutline','edge-soft':'softDividers',
      'edge-strong':'strongBorders','logo-secondary':'wordmarkJlpt','cell-fill':'cellFill',fill:'fillStyle'};
    for(const control of panel.querySelectorAll('.color-row,.fill-opacity-row')){
      const id=control.dataset.colorRow||control.querySelector('[data-fill-opacity]').dataset.fillOpacity;
      const key='theme.'+colors[id];
      bind(control.querySelector('label'),key);
      for(const [attr,role] of Object.entries({'color-hex':'hex','color-swatch':'swatch','color-alpha':'opacityName',
          'fill-opacity':'opacityName','color-reset':'resetColor','fill-reset':'resetOpacity'})){
        const target=control.querySelector('[data-'+attr+']');
        const label=()=>t('theme.'+role,{color:t(key)});
        bind(target,label,'aria-label');
        if(target?.hasAttribute('title'))bind(target,label,'title');
      }
    }
    const reading='settings.reading';
    const listening=!!document.querySelector('#listening');
    row('#rubi-heading',reading,null,'displayFurigana');
    row('#text-size',reading,'textSize',listening?'listen.textHelp':'100UsesThePdfSType');
    row('#paper-zoom',reading,'paperZoom',listening?'listen.zoomHelp':'autoAdaptsToYourScreenEnlarging');
    row('#visible-paper',reading,'paperBorder','showAnOutlineAroundThePaper');
    row('[name=spacing]',reading,'spacing','adjustLineSpacingAndGapsBetween',{original:listening?'listen.original':'originalPdf'});
    all('.fine-adjustment>p',listening?'listen.spacingHelp':reading+'.100MatchesThePdfSpacingAdjusting');
    group(section('reading'),reading,{
      textSize:'label[for=text-size]',paperZoom:'label[for=paper-zoom]',auto:'#auto-text,[data-zoom=auto]',
      fitWidth:'[data-zoom=fit]',showPaperBorder:'label:has(#visible-paper)',fineSpacingAdjustments:'.fine-adjustment>summary',
      lineSpacing:'label:has(#line-adjust)',blockGaps:'label:has(#block-adjust)'
    });
    for(const input of panel.querySelectorAll('[name=spacing]')){
      const sample=input.nextElementSibling.querySelector('small');
      const [line,gap]=sample.textContent.match(/\d+/g);
      bind(sample,()=>t('settings.reading.spacingPreview',{line,gap}));
    }
    all('#rubi-show','reader.showFurigana','aria-label');
    all('#rubi-hide','reader.hideFurigana','aria-label');
    all('#text-percent','reader.textPercent','aria-label');
    all('#zoom-percent','reader.zoomPercent','aria-label');
    all('#zoom-percent,#text-percent','reader.percentHint','title');
    row('[name=auto-grade]','settings.behavior','answerMode','autoGradeImmediatelyShowsWhetherYour',{show:'autoGrade',hide:'examMode'});
    row('#show-star-order','settings.behavior','starBehavior','showTheFullOrderWhenYou');
    row('[name=explanations]','settings.behavior','explanations','explanationsHelp');
    all('[name=star-behavior][value=show]+span small:not(.star-sample)','settings.behavior.showTheFullOrderWhenYou');
    all('[name=star-behavior][value=hide]+span small','settings.behavior.keepTheOrderHidden');
    all('.grade-button.sample-button:not(.llm-export-button)','grade.gradeNow');
    row('[name=unclick-answer]','practice','unclick','unclickHelp');
    all('[name=unclick-answer][value=disable]+span small','practice.disablePreview');
    bindColored(panel.querySelector('[name=unclick-answer][value=allow]+span small'),'practice.allowPreview');
    for(const [name,label] of [['auto-spoil','autoSpoil'],['spoil-all','spoilAll']])
      row('[name='+name+']','practice',label,label+'Help',{yes:'spoil',no:'dont'});
    all('[name=auto-spoil][value=no]+span small','practice.tryAgain');
    all('.paper-button-sample,[data-paper-action=spoil]','practice.spoilAll');
    all('#clear-answers,[data-paper-action=clear]','practice.clearAnswers');
    row('[name=circle-correct]','settings.marking','circleCorrectQuestions','putACircleOnTheQuestion');
    row('[name=cross-wrong]','settings.marking','crossWrongQuestions','putACrossOnTheQuestion');
    all('.marking-heading h3','settings.marking.answerMarking');
    for(const choice of panel.querySelectorAll('.mark-choice'))bind(choice.querySelector('.mark-name'),'settings.marking.'+nameOf(choice.dataset.marking));
    const timer='settings.timer';
    row('[name=timer-enabled]',timer,'timer','showThePaperTimerTimeUsed',{yes:'enabled',no:'disabled'});
    row('[name=timer-controls]',timer,'bannerControls','showPauseResumeAndResetBeside');
    row('[name=timer-direction]',timer,'timerBehavior','countDownFromTheTimeLimit',{up:'countUp',down:'countDown'});
    row('.timer-adjust',timer,'adjustTimer','setAShorterChallengeOrAdjust');
    group(section('timer'),timer,{timeLimit:'[for=timer-limit]',currentTime:'[for=timer-current]',
      enterHoursMinutesSeconds:'#timer-format-help',applyLimit:'#timer-limit-form button',applyTime:'#timer-current-form button',
      useExamLimit:'[data-timer-action=exam]',pause:'.timer-controls-preview b:first-child'});
    for(const [name,heading,off] of [['timer-reset-warning','warnReset','resetImmediately'],['clear-spoil-warning','warnClear','clearImmediately']]){
      row('[name='+name+']',timer,'practice.'+heading,'practice.'+heading+'Help');
      all('[name='+name+'][value=show]+span small','practice.showWarning');
      all('[name='+name+'][value=hide]+span small','practice.'+off);
    }
    bind(panel.querySelector('[name=timer-reset-warning]')?.closest('.segmented'),'practice.warnResetName','aria-label');
    all('.timer-controls-preview b:last-child','practice.resetPreview');
    for(const preview of panel.querySelectorAll('.clock-preview')){
      if(preview.textContent===english['practice.paperLimit'])bind(preview,'practice.paperLimit');
    }
    all('[data-timer-action=reset] .timer-action-label,#confirm-timer-reset','settings.timer.resetTimer');
    for(const attr of ['title','aria-label'])all('[data-timer-action=reset]','grade.resetTimer',attr);
    row('#remember','settings.browser','dangerZoneRememberThisBrowser',null);
    group(section('browser'),'settings.browser',{
      saveSettingsAnswersTimersAndPosition:'label:has(#remember)',resetSettings:'#reset-preferences',
      forgetAllSavedData:'#forget',developerMode:'.developer-settings h3',hideDeveloperTools:'#disable-dev'
    });
    const explanation=panel.querySelector('.developer-settings p');
    if(explanation)explanation.lang='en';
    all('.practice-confirm h2','practice.confirm');
    all('.practice-confirm .warning-cancel:not(#cancel-paper-action)','practice.cancelLower');
    all('.reset-warning-choice','practice.skipWarning');
    all('#reset-preferences-dialog .warning-confirm','settings.browser.resetSettings');
    all('#reset-preferences-dialog p','browser.resetConfirm');
    all('#forget-dialog .warning-confirm','settings.browser.forgetAllSavedData');
    all('#forget-dialog p','browser.forgetConfirm');
  }

  function bindExport(){
    function choices(name,label,help,labels,previews={}){
      const inputs=document.querySelectorAll('[name=llm-'+name+']');
      const row=inputs[0]?.closest('.setting-row');
      if(!row)return;
      bind(row.querySelector('h3'),'export.'+label);
      bind(row.querySelector('.segmented'),'export.'+label,'aria-label');
      const paragraph=row.querySelector('p');
      if(name==='scope')bindColored(paragraph,'export.'+help);
      else bind(paragraph,'export.'+help);
      for(const input of inputs){
        const value=labels[input.value]||'export.'+input.value;
        bind(input.nextElementSibling,value);
        if(previews[input.value])bind(input.nextElementSibling.querySelector('small'),'export.'+previews[input.value]);
      }
    }
    choices('enabled','tab','showHelp',{yes:'settings.timer.enabled',no:'settings.timer.disabled'});
    choices('scope','scope','scopeHelp',{});
    choices('position','position','positionHelp',{},{beginning:'beforePreview',end:'afterPreview'});
    all('.score-unanswered[title]','export.unanswered','title');
    group(document,'export',{
      action:'.llm-export-button',prompt:'[for=llm-default-prompt]',paperPrompt:'[for=llm-paper-prompt]',
      paperHelp:'#llm-paper-help',globalHelp:'.llm-settings-editor p',save:'#llm-save',saveError:'#llm-save-error',
      resetFromSettings:'#llm-reset-paper',resetWebsite:'#llm-reset-default,#llm-reset-paper-website',
      resetError:'#llm-paper-reset-error',showPrompt:'#llm-disclosure summary'
    });
  }

  function sitting(value){
    const plain=value.replace(/\u00a0/g,' ');
    let m=plain.match(/^(July|December) (\d+)$/);
    if(m)return t('paper.calendarSitting',{month:t('paper.month'+m[1]),year:m[2]});
    m=plain.match(/^(\d+) official sample$/);
    if(m)return t('paper.officialSample',{year:m[1]});
    m=plain.match(/^Exam (.+) · Workbook$/);
    if(m)return t('paper.practiceSet',{years:m[1]});
    m=plain.match(/^(\d+) · Official Practice Workbook(?: Vol\. (\d+))?$/);
    if(m)return t('paper.publicationSitting',{year:m[1],
      publication:m[2]?t('paper.workbook',{volume:m[2]}):t('paper.workbookFirst')});
    return value;
  }
  function readerTitle(paper,hide){
    return t(hide?'reader.tabTitleNoRubi':'reader.tabTitle',{level:paper.level,sitting:sitting(paper.sitting)});
  }
  function section(value,lower=false){
    const key={vocabulary:'coverage.vocabulary','grammar/reading':'coverage.grammarReading',
      grammar:'paper.grammar',reading:'paper.reading'}[value.toLowerCase()];
    return key?t(key+(lower?'Lower':'')):value;
  }
  const usesCjkPunctuation=()=>active==='ja'||active.startsWith('zh-');
  const joinList=items=>items.join(active==='ar'?'، ':usesCjkPunctuation()?'、':', ');
  function numbers(list){
    return joinList(list.split(', ').map(part=>{
      const [first,last]=part.slice(1).split('–');
      return last?t('coverage.range',{first,last}):t('coverage.number',{number:first});
    }));
  }
  function bindCoverage(card){
    const summary=card.querySelector('.scope');
    const parts=summary?.textContent.match(/^(\d+)(?: of (\d+))? questions(?: available)? · (.+?)(\.?)$/);
    if(parts){
      const [,count,total,domains,end]=parts;
      bind(summary,()=>t(total?'coverage.partialSummary':'coverage.summary',
        {count,total,domains:joinList(domains.split(', ').map(v=>section(v)))})+(end&&usesCjkPunctuation()?'。':end));
    }
    for(const warning of card.querySelectorAll('.catalog-warning strong')){
      const label=warning.textContent;
      const missing=label.match(/^WARNING: (\d+) (vocabulary|grammar\/reading) questions? missing \((.+)\)\.$/);
      const total=label.match(/^WARNING: (\d+) questions missing\.$/);
      const omitted=label.match(/^WARNING: Official Download does not have (Vocabulary )?Q(.+)\.$/);
      if(missing)bind(warning,()=>t(missing[1]==='1'?'coverage.missingOne':'coverage.missingOther',
        {count:missing[1],section:section(missing[2],true),questions:numbers(missing[3])}));
      if(total){
        bind(warning,()=>t('coverage.missingTotal',{count:total[1]}));
        bind(warning.nextSibling,'coverage.noReading');
      }
      if(omitted)bind(warning,()=>{
        const refs=omitted[2].split(', ');
        const questions=t('coverage.questions',{numbers:active==='vi'?new Intl.ListFormat('vi').format(refs):joinList(refs)});
        const references=omitted[1]?t('coverage.sectionQuestions',{section:t('coverage.vocabulary'),questions}):questions;
        return t('coverage.officialOmission',{references});
      });
    }
    for(const item of card.querySelectorAll('.missing-questions li')){
      const m=item.textContent.match(/^(.+) \((\d+) missing\) — (.+)\.$/);
      if(m)bind(item,()=>t('coverage.missingBySection',{section:section(m[1]),count:m[2],questions:numbers(m[3])}));
    }
  }
  function bindCatalog(){
    all('.listening-link','listen.link');
    all('[data-rubi-only] > .listen-pdf','listen.pdf');
    all('.listening-only h2','listen.only');
    all('.listen-written','listen.written');
    for(const node of document.querySelectorAll('.listening-only a,#listen-date')){
      const date=node.textContent.replace(/ →$/,'');
      bind(node,()=>sitting(date)+(node.matches('a')?' →':''));
      if(node.id==='listen-date'){
        const title=document.title;
        bind(document.querySelector('title'),()=>title.replace(date,sitting(date)));
      }
    }
    group(document,'catalog',{
      choose:'.entrance h1',written:'.entrance-foot>span',
      older:'#historical h2',olderDescription:'#historical p',allLevels:'.catalog .back-link',
      sort:'.catalog-sort',recommended:'#catalog-sort [value=recommended]',newest:'#catalog-sort [value=newest]',
      oldest:'#catalog-sort [value=oldest]',sample:'.metadata .source-name',partial:'.metadata .badge',
      cases:'a.review',empty:'.empty-state h2',chooseAnother:'.empty-state a',principalPdfs:'.source-page h2',
      workbookParts:'.source-page>p:not(:has(a))'
    });
    if(document.querySelector('.entrance'))bind(document.querySelector('title'),'catalog.homeTitle');
    const note=document.querySelector('.entrance-foot p'),readme=note?.querySelector('a');
    if(readme)bindings.push(()=>{
      const [before,after]=t('catalog.collectionNote').split('{readme}');
      readme.textContent=t('catalog.readme');
      note.replaceChildren(before,readme,after);
    });
    for(const card of document.querySelectorAll('.level-card')){
      const level=card.querySelector('.card-label text').textContent;
      bind(card,()=>t('catalog.chooseLevel',{level}),'aria-label');
      const caption=card.querySelector('.level-card-caption');
      // The arrow stays in its own decorative span.
      bind(caption,()=>t('catalog.explore',{level}).replace(/\s*↗$/,''));
    }
    for(const item of document.querySelectorAll('#historical li')){
      const link=item.querySelector('a'),level=link.textContent.split(' ').pop();
      const count=item.lastChild.data.match(/\d+/)?.[0];
      bind(link,()=>t('catalog.oldLevel',{level}));
      bind(item,()=>'· '+(count?t('catalog.paperCount',{count}):t('catalog.noPapers')));
    }
    const heading=document.querySelector('.catalog-heading h1');
    if(heading){
      const level=heading.textContent,old=level.startsWith('Old ');
      const levelName=()=>old?t('catalog.oldLevel',{level:level.slice(4)}):level;
      bind(heading,levelName);
      bind(document.querySelector('title'),()=>t('catalog.tabTitle',{level:levelName()}));
      const scope=document.querySelector('.catalog-heading p'),years=scope.textContent.split(' ')[0];
      bind(scope,()=>t(old?'catalog.oldScope':'catalog.scope',{years}));
      if(old)all('.collection-note','catalog.oldNote');
    }
    for(const card of document.querySelectorAll('.paper-card')){
      const image=card.querySelector('.paper-cover img'),title=card.querySelector('h2 a');
      const cover=image.alt.match(/^((?:Old )?\S+) (.+) PDF cover$/);
      if(cover){
        const [,level,date]=cover;
        bind(image,()=>t('catalog.coverAlt',{level:level.startsWith('Old ')?t('catalog.oldLevel',{level:level.slice(4)}):level,sitting:sitting(date)}),'alt');
        const sample=!!card.querySelector('.source-name');
        bind(title,()=>sample?t('paper.displayTitle',{level,sitting:sitting(date)}):sitting(date));
      }
      const index=card.querySelector('.metrics span:first-child');
      if(index){
        const value=index.textContent.split(': ')[1];
        bind(index,()=>t('catalog.uncertainty',{value:value==='Unassessed'?t('catalog.unassessed'):value}));
      }
      const restored=card.querySelector('[data-ruby-stat=restored]');
      if(restored){
        const count=restored.textContent.split(': ')[1];
        bind(restored,()=>t('catalog.restored',{count}));
      }
      bindCoverage(card);
    }
    all('.missing-questions summary','coverage.showMissing');
    for(const [stat,key] of [['original','rubiHint'],['restored','restoredHint'],['kanji-coverage','kanjiHint']])
      all('[data-ruby-stat="'+stat+'"]','catalog.'+key,'title');
    const source=document.querySelector('.source-page h1,.review-content>h1');
    if(source){
      const [level,...parts]=source.textContent.split(' · ');
      const name=()=>t('paper.displayTitle',{level,sitting:sitting(parts.join(' · '))});
      bind(source,name);
      if(source.closest('.source-page'))bind(document.querySelector('title'),()=>t('catalog.sourceTitle',{paper:name()}));
      else bindings.push(()=>{source.lang=active;});
      for(const a of document.querySelectorAll('.source-page li a')){
        const part=a.textContent.split(' PDF')[0];
        bind(a,()=>t('catalog.partPdf',{section:section(part)}));
      }
    }
    for(const link of document.querySelectorAll('.paper-launch-links a,.paper-nav a,.source-page>a,.source-page>p a,.review-content>a')){
      const label=link.textContent,back=label.match(/^← (.+) papers$/);
      if(link.matches('.review-content>a'))bindings.push(()=>{link.lang=active;});
      if(back)bind(link,()=>t('catalog.back',{level:back[1]}));
      else if(link.hasAttribute('data-rubi-only'))bind(link,'reader.pdf');
      else if(label===english['reader.review'])bind(link,'reader.review');
      else for(const key of ['start','official','principal','githubPrincipal','principalSection']){
        if(label===english['catalog.'+key])bind(link,'catalog.'+key);
      }
      if(link.title===english['catalog.officialMirrorHint'])bind(link,'catalog.officialMirrorHint','title');
    }
  }

  function bindPaperLabel(node,attr,key,values){
    // The region name belongs to the interface. Its tables and passages stay Japanese.
    for(const child of node.children){
      if(!child.hasAttribute('lang'))child.lang='ja';
    }
    const update=()=>{
      node.lang=Object.hasOwn(messages,key)?active:'en';
      node.setAttribute(attr,t(key,values));
    };
    update();
    bindings.push(update);
  }
  function bindReader(paper){
    for(const clock of document.querySelectorAll('[name=timer-direction]+span .clock-preview')){
      const before=clock.previousSibling,after=document.createTextNode('');
      clock.after(after);
      bindings.push(()=>{[before.data,after.data]=t('practice.countFrom').split('{time}');});
    }
    const date=document.querySelector('.paper-nav .muted')?.nextSibling;
    if(date)bind(date,()=>sitting(paper.sitting));
    all('.rendition-label',()=>'· '+t('reader.noRubi'));
    all('.section-nav','reader.subjects','aria-label');
    for(const link of document.querySelectorAll('.section-nav a'))link.lang='ja';
    all('.return-top-label','reader.top');
    for(const attr of ['title','aria-label'])all('.return-top','reader.topHint',attr);
    const note=document.querySelector('.coverage-notice'),key='paperNote.'+paper.unit;
    if(note&&english[key]){
      note.textContent=english[key];
      bind(note,key);
    }
    all('.paper a[href*="/reviews/"]','catalog.cases');
    all('.result-correct','reader.correct');
    all('.result-wrong','reader.incorrect');
    all('.star-unavailable','reader.starUnderReview');
    const feedback=document.querySelectorAll('.paper :is(.result-text,.answer-announcement,.star-unavailable,a[href*="/reviews/"])');
    const labelFeedback=()=>{for(const el of feedback)el.lang=active;};
    labelFeedback();
    bindings.push(labelFeedback);
    all('#time-up-title','grade.timeUp');
    all('#time-up-dialog p','grade.timeUpBody');
    all('dialog button[data-dialog-close]:not(.warning-cancel)','grade.close');
    all('#score-dialog caption','grade.tableCaption');
    const columns=['section','score','answers','method'];
    document.querySelectorAll('#score-dialog thead th').forEach((th,i)=>bind(th,'grade.'+columns[i]));
    const title=document.querySelector('#score-title'),original=[...title.childNodes];
    // Focusing Close can scroll the results out of view even on the initial English page.
    document.querySelector('#score-dialog [data-dialog-close]').autofocus=false;
    title.tabIndex=-1;
    title.autofocus=true;
    bindings.push(()=>{
      if(active==='en')title.replaceChildren(...original);
      else title.textContent=t('grade.paperTitle',{level:paper.level,sitting:sitting(paper.sitting)});
    });
    all('#timer-frozen-title','practice.frozen');
    // Keep time values live while allowing the translated label to follow the time.
    for(const [id,key] of [['score-time','timeUsed'],['score-real-time','realTime'],['timer-frozen-time','timeUsed']]){
      const value=document.getElementById(id);
      if(!value)continue;
      const before=value.previousSibling,after=document.createTextNode('');
      value.after(after);
      bindings.push(()=>{[before.data,after.data]=t('practice.'+key).split('{time}');});
    }
    for(const node of document.querySelectorAll('.paper [aria-label],.paper img[alt]')){
      const attr=node.hasAttribute('aria-label')?'aria-label':'alt',label=node.getAttribute(attr);
      const fixed=['starOrder','decisionDiagram','table','verticalPassage','verticalPassageWithDiagram','workedExample','ruledVerticalLetter'];
      const key=fixed.find(k=>english['reader.'+k]===label);
      if(key){bindPaperLabel(node,attr,'reader.'+key);continue;}
      for(const [slug,pattern] of [
        ['printedSpelling',/^Printed spelling choice (?<question>.+)-(?<option>\d+)$/],
        ['printedKanjiGlyph',/^printed kanji glyph, question (?<question>\d+), choice (?<option>\d+)$/],
        ['sourceOrthographyGlyph',/^source orthography glyph Q(?<question>\d+) option (?<option>\d+)$/],
        ['originalSpellingForWord',/^Unaltered original spelling choice *(?<option>\d+) for *(?<word>.+)$/],
        ['printedOrthographicGlyph',/^(?<item>\S+) option *(?<option>\d+) printed orthographic glyph$/]
      ]){
        const m=label.match(pattern);
        if(m){
          bindPaperLabel(node,attr,'reader.'+slug,m.groups);
          break;
        }
      }
    }
  }

  function mount(data,preferredLanguage,commit,refresh){
    const base=new URL('../locale/',document.currentScript?.src || document.querySelector('#theme-data')?.src || document.baseURI);
    const bar=document.querySelector('.topbar');
    if(!bar)return;
    const control=document.createElement('div');
    control.className='language-picker';
    control.innerHTML='<label class="language-control"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.2" ry="9.5"/><path d="M2.5 12h19"/></svg><select id="language"></select></label><div class="language-status" role="status"><span hidden></span><button type="button" hidden></button></div>';
    const select=control.querySelector('select');
    const status=control.querySelector('[role=status] span'),retry=control.querySelector('button');
    const keep=document.createElement('button');
    keep.type='button';keep.hidden=true;keep.id='language-keep';
    retry.id='language-retry';
    retry.after(keep);
    for(const [code,item] of Object.entries(languages)){
      const option=new Option(item.name,code);
      option.lang=code;
      option.dir=direction(code);
      select.add(option);
      const name=document.createElement('span');
      name.setAttribute('aria-hidden','true');
      name.lang=code;
      name.textContent=item.name;
      select.before(name);
    }
    bar.insertBefore(control,bar.querySelector(':scope > .settings'));
    function label(code=active){
      select.value=code;
      select.setAttribute('aria-label',t('language.label'));
    }
    bindSettings();
    bindExport();
    bindCatalog();
    if(data.paper){
      document.querySelector('.paper').dir='ltr';
      bindReader(data.paper);
    }
    if(data.review){
      const review=document.querySelector('main');
      review.lang='en';
      review.dir='ltr';
      for(const node of document.querySelectorAll('.review-content [data-review-msg]')){
        const key='caseReview.'+node.dataset.reviewMsg;
        if(Object.hasOwn(english,key)){
          bind(node,key);
          bindings.push(()=>{node.lang=active;});
        }
      }
    }
    all('.skip-link','reader.skip');
    all('#boar','reader.toggleDeveloper','aria-label');
    all('.site-footer .developer-only','reader.developerMode');
    const pending=window.astraLocaleRequest;
    let startup=pending,serial=0,retryRequest;
    async function choose(code,save=false,force=false){
      const request=++serial;
      retry.hidden=true;
      keep.hidden=true;
      status.hidden=true;
      if(!known(code))code='en';
      label(code);
      if(code!==active){
        let next=english;
        if(code!=='en'){
          status.textContent=t('language.loading');
          status.hidden=false;
          try{
            const early=startup;
            startup=null;
            const response=early?.code===code && !force?await early.response:
              await fetch(new URL(code+'.json?v='+languages[code].version,base),{cache:force?'no-cache':'default'});
            if(!response?.ok)throw new Error('Unavailable language');
            next=validate(await response.json());
          }catch{
            if(serial!==request)return;
            status.hidden=true;
            label();
            retry.textContent=t('language.loadError');
            retry.hidden=false;
            // The picker already displays the fallback, so selecting it again fires no change.
            if(active!==(preferredLanguage()||'en')){
              keep.textContent=t('language.useCurrent',{language:languages[active].name});
              keep.hidden=false;
            }
            retryRequest=()=>choose(code,save,true);
            return;
          }
        }
        if(serial!==request)return;
        messages=next;
        active=code;
        document.documentElement.lang=code;
        document.documentElement.dir=direction(code);
        for(const update of bindings)update();
        status.hidden=true;
        label();
        refresh();
      }
      if(save)commit(code);
    }
    select.addEventListener('change',()=>choose(select.value,true));
    retry.addEventListener('click',()=>{select.focus({preventScroll:true});retryRequest();});
    keep.addEventListener('click',()=>{select.focus({preventScroll:true});choose(active,true);});
    choose(preferredLanguage());
    return code=>choose(code);
  }
  // A mismatched grading script stops the reader before settings can be mounted.
  async function localizeReload(){
    const notice=document.getElementById('question-reload'),pending=window.astraLocaleRequest;
    if(!notice||!pending)return;
    try{
      const response=await pending.response;
      if(!response?.ok)return;
      messages=validate(await response.json());
      notice.lang=pending.code;
      notice.dir=direction(pending.code);
      notice.firstChild.data=t('reader.versionMismatch')+' ';
      notice.querySelector('button').textContent=t('reader.reload');
    }catch{} // Keep the existing English recovery message available.
  }
  return {t,known,mount,normalizeNumber,readerTitle,localizeReload,get language(){return active;}};
})();
