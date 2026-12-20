/* Loaded only by the listening reader. A sitting can also be a legacy workbook URL. */
globalThis.AstraListening = function(context) {
  'use strict';
  const {$, $$, data, storage, prefix, remember, epoch, prefs, toast, status, setText} = context;
  const {t} = AstraLocale;
  const root = $('#listening'), audio = $('#listen-audio'), bar = $('.listen-bar');
  const toggle = $('#listen-toggle'), replay = $('#listen-replay'), current = $('#listen-current');
  const seek = $('#listen-seek'), speed = $('#listen-speed'), continuous = $('#listen-continuous');
  const timeLabel = $('#listen-time'), durationLabel = $('#listen-duration');
  const message = $('#listen-message'), count = $('#listen-count'), clear = $('#listen-clear');
  const source = $('#listen-source');
  const score = $('#listen-score'), checks = $$('.listen-check');
  const sections = $$('.listen-nav a'), headings = $$('.listen-paper h2');
  // Keep section jumps available when the five links give way to the seek bar.
  const jump = document.createElement('select');
  jump.id = 'listen-jump';
  jump.dir = 'ltr';
  // Native pickers use plain text and lose the number span's CSS margin.
  for (const link of sections) jump.add(new Option(link.textContent.replace(/^問(?=\d)/,'問 '),link.hash));
  jump.addEventListener('change', () => sections[jump.selectedIndex].click());
  $('.listen-nav').after(jump);
  const items = $$('.listen-item'), lines = $$('[data-cue]'), fields = $$('.listen-choices');
  const model = AstraPractice;
  const questions = fields.map(field => {
    const inputs = $$('.answer-radio',field);
    return {field, inputs, count:inputs.length, id:field.id, key:Number(field.dataset.answer) || null,
      section:Number(field.id.split('-')[1])};
  });
  const gradable = questions.filter(q => q.key), graded = gradable.length;
  const byName = new Map(questions.map(q => [q.id,q]));
  let records = {}, report = null;
  const key = 'listening:' + data.listening;
  const start = node => Number(node.dataset.start ?? node.dataset.cue) / 1000;
  const end = node => Number(node.dataset.stop ?? node.dataset.end) / 1000;
  const clock = sec => Math.floor(sec / 60) + ':' + String(Math.floor(sec % 60)).padStart(2, '0');
  const lastCue = end(items.at(-1));
  const validDuration = value => Number.isFinite(value) && value > 0;
  let recordedDuration, item, line, position = 0, stopAt = Infinity, clipEnd = null;
  let pendingSeek = null, frame, lastSave = 0;
  let recovery, localAudio, playRequest;
  let revealed = false, auto, audioMessage = '', language;
  let changes = {}, edits = {}, clearing = false, unsaved = false, bookmarkTimer, attempt;
  const copy = name => t('listen.' + name);

  const transcriptSetting = document.createElement('div');
  transcriptSetting.className = 'setting-row';
  transcriptSetting.innerHTML = `
    <div><h3 id="listen-transcript-heading"></h3><p></p></div>
    <div class="segmented" role="group" aria-labelledby="listen-transcript-heading">
      <label><input type="radio" name="listen-transcripts" value="show"><span></span></label>
      <label><input type="radio" name="listen-transcripts" value="hide"><span></span></label>
    </div>`;
  // The shared practice UI adds auto-spoil later in the same startup task.
  queueMicrotask(() => $('[data-settings=behavior]').append(transcriptSetting));
  const transcriptOptions = $$('input',transcriptSetting);
  for (const input of transcriptOptions) input.addEventListener('change', () => {
    if (input.value === 'hide') prefs().listenTranscripts = false;
    else delete prefs().listenTranscripts;
    sizePaper();
    context.persist();
  });

  // Merge edits with the last saved visit. A player tick must never replace another
  // tab's answers. Keep failed writes in memory, bounded by the current opt-in epoch.
  function record() {
    const value = remember() && storage.read(key);
    // A clear can be followed by another selection before our storage event
    // runs. Retire the old report and any failed edits even in that case.
    if (value && typeof value === 'object' && value.attempt !== attempt) {
      attempt = value.attempt;
      edits = {};
      clearing = revealed = false;
      report = null;
      score.close();
    }
    return value && typeof value === 'object' ? value : {};
  }
  function answers(saved) {
    const merged = clearing ? {} : model.listeningAnswers(questions,saved);
    for (const [id,edit] of Object.entries(edits)) {
      if (edit) merged[id] = edit;
      else delete merged[id];
    }
    return merged;
  }
  function readChoices(saved) {
    records = answers(saved);
    progress();
  }
  function save(patch = {}) {
    if (!remember()) return;
    Object.assign(changes, patch);
    if ('position' in patch && validDuration(audio.duration)) changes.duration = audio.duration;
    const saved = record(), next = {...saved, ...changes};
    // Transport-only writes pass the latest answer map and history through untouched.
    if (clearing || Object.keys(edits).length) {
      const fields = answers(saved);
      next.answers = Object.fromEntries(Object.entries(fields).map(([id,r]) => [id,String(r.selected)]));
      next.history = {version:1, fields};
      if (clearing) next.attempt = (Number.isSafeInteger(saved.attempt) ? saved.attempt : 0) + 1;
    }
    const ok = storage.readable && storage.savePaper(key, next, epoch());
    if (ok) {
      attempt = next.attempt;
      changes = {};
      edits = {};
      clearing = false;
    } else if (!unsaved) toast(t('browser.progressError'));
    unsaved = !ok;
    status();
    return ok;
  }
  function saveVisit() {
    attempt = undefined;
    edits = {...records};
    clearing = true;
    save({position, speed: speed.value, continuous: continuous.checked, anchor: anchor()});
  }
  function restore() {
    const saved = record();
    changes = {};
    edits = {};
    clearing = unsaved = revealed = false;
    report = null;
    clearTimeout(bookmarkTimer);
    bookmarkTimer = null;
    score.close();
    pausePlayback();
    pendingSeek = null;
    clipEnd = null;
    stopAt = Infinity;
    speed.value = [...speed.options].some(o => o.value === saved.speed) ? saved.speed : '1';
    continuous.checked = saved.continuous === true;
    // Older visits have no duration. The recording can continue past its last cue.
    recordedDuration = validDuration(audio.duration) ? audio.duration :
      validDuration(saved.duration) ? saved.duration : null;
    show(Number.isFinite(saved.position) && saved.position >= 0 &&
      (!recordedDuration || saved.position <= recordedDuration) ? saved.position : 0);
    if (audio.readyState) audio.currentTime = position;
    readChoices(saved);
    return saved.anchor;
  }
  function sync() {
    if (!remember()) return;
    const session = storage.preferences();
    if (!session.remember || session.epoch !== epoch()) return;
    const saved = record();
    if (storage.readable) readChoices(saved);
  }
  window.addEventListener('storage', e => { if (e.key === prefix + key) sync(); });
  window.addEventListener('focus', sync);
  window.addEventListener('pageshow', sync);

  function progress(cleared) {
    const answered = Object.keys(records).length;
    if (auto !== prefs().autoGrade || !answered) {
      auto = prefs().autoGrade;
      revealed = false;
      report = null;
      score.close();
    }
    const checking = auto || revealed;
    document.body.dataset.gradesHidden = String(!checking);
    document.body.dataset.autoSpoil = String(checking && !!prefs().autoSpoil);
    let changed = false;
    for (const q of questions) {
      const {field,id,key,inputs} = q, record = records[id], selected = record?.selected;
      if (key && checking && record && model.recordFirstFeedback([q],records)) {
        edits[id] = record;
        changed = true;
      }
      const show = !!(key && checking && selected);
      for (const input of inputs) {
        const value = Number(input.value);
        if (input.checked !== (selected === value)) input.checked = selected === value;
        if (show) {
          if (input.dataset.correct === undefined) input.dataset.correct = String(value === key);
        } else if (input.dataset.correct !== undefined) delete input.dataset.correct;
      }
      context.markSpoiledChoice(field, selected, key, checking && prefs().autoSpoil === true);
      const feedback = $('.listen-feedback', field);
      if (feedback.lang !== AstraLocale.language) feedback.lang = AstraLocale.language;
      feedback.classList.toggle('sr-only', !!key);
      setText(feedback, !key ? copy('ungraded') : id === cleared ? t('reader.answerCleared') :
        !selected ? '' : !checking ? t('reader.selected') :
        selected === key ? t('reader.correctAnnouncement') :
          prefs().autoSpoil ? t('reader.reveal', {answer:key}) : t('reader.wrongAnnouncement'));
    }
    if (changed && remember()) save();
    const label = t('reader.answered', {answered, total: fields.length});
    setText(count, label);
    count.title = label;
    count.setAttribute('aria-label',label);
    count.dataset.short = answered + '/' + fields.length;
    clear.disabled = !answered;
    for (const button of checks) {
      setText(button, t(!auto && revealed ? 'practice.hideGrade' : 'grade.gradeNow'));
      button.disabled = !answered && !revealed;
    }
    if (!checking) report = null;
    if (!report) {
      setText($('#listen-total'), '');
      setText($('#listen-first'), '');
      setText($('#listen-history-note'), '');
      $('#listen-breakdown').replaceChildren();
      return;
    }
    const totals = model.progress(gradable,report);
    const first = totals.firstTotal ? t('reader.firstTry',{correct:totals.firstCorrect,total:totals.firstTotal}) : '';
    setText($('#listen-first'), first);
    const missing = Object.values(report).some(r=>r.firstUnknown || (r.firstCorrect===false && !r.firstSelected));
    setText($('#listen-history-note'),missing ? t('export.firstTryNotRecorded') : '');
    setText($('#listen-total'), t('listen.correct', totals) + ' · ' +
      t('reader.answered', {answered:Object.keys(report).length,total:fields.length}));
    $('#listen-breakdown').replaceChildren(...sections.map((section, i) => {
      const p = document.createElement('p'), name = document.createElement('bdi');
      name.lang = 'ja';
      name.dir = 'ltr';
      name.append(...section.cloneNode(true).childNodes);
      p.append(name, t('listen.correct', model.progress(gradable.filter(q => q.section === i+1),report)));
      return p;
    }));
  }
  function change(input,clear = false) {
    const {id,key} = byName.get(input.name), selected = Number(input.value);
    if (remember()) records = answers(record());
    if (clear) {
      if (records[id]?.selected !== selected) return progress();
      delete records[id];
      edits[id] = null;
    } else {
      records[id] = edits[id] = model.answer(records[id],selected,key,!!key && (auto || revealed));
    }
    progress(clear ? id : null);
    save();
  }
  // Compare with the model, since the browser checks a radio before click.
  const reselect = input => input.matches('.answer-radio:checked') && prefs().allowUnclick &&
    records[input.name]?.selected === Number(input.value);
  root.addEventListener('click', event => {
    if (reselect(event.target)) change(event.target,true);
  });
  let spaceSelection;
  root.addEventListener('keydown', e => {
    if (e.key !== ' ') return;
    if (!e.repeat) spaceSelection = reselect(e.target) ? e.target : null;
    if (spaceSelection === e.target) e.preventDefault();
  });
  root.addEventListener('keyup', e => {
    if (e.key !== ' ' || spaceSelection !== e.target) return;
    e.preventDefault();
    spaceSelection = null;
    if (reselect(e.target)) change(e.target,true);
  });
  root.addEventListener('change', e => {
    if (e.target.matches('.answer-radio:checked')) change(e.target);
  });
  for (const button of checks) button.addEventListener('click', () => {
    sync();
    if (button.disabled) return;
    if (!auto) revealed = !revealed;
    report = auto || revealed ? structuredClone(records) : null;
    if (report) model.recordFirstFeedback(gradable,report);
    progress();
    if (report) score.showModal();
  });
  clear.addEventListener('click', () => {
    if (!confirm(copy('confirm'))) return;
    revealed = false;
    clearing = true;
    edits = {};
    readChoices({});
    save();
  });

  function printedText(node) {
    const copy = node.cloneNode(true);
    for (const reading of $$('rt,rp',copy)) reading.remove();
    return copy.textContent;
  }
  // Keep collapsed transcripts in place and export the same printed text in both modes.
  function exportSections() {
    const recording = $('#listen-source').getAttribute('href');
    return headings.map((heading,index) => ({
      number:index+1, title:heading.textContent,
      groups:items.filter(article=>article.id.startsWith(heading.id+'-')).map(article => ({
        number:Number(article.id.split('-')[2]),
        start_ms:Number(article.dataset.start), end_ms:Number(article.dataset.stop),
        recording_url:recording,
        transcript:$$('[data-cue]',article).map(cue => ({
          start_ms:Number(cue.dataset.cue), end_ms:Number(cue.dataset.end), text:cue.textContent
        })),
        notes:$$(':scope > p',article).map(printedText),
        figures:$$(':scope > img, :scope > figure[data-src]',article).map(figure=>({
          path:(figure.dataset.src || figure.getAttribute('src')).replace(/^\.\.\//,''),
          alt:figure.getAttribute('aria-label') || figure.alt
        })),
        questions:$$('.listen-choices',article).map(field => {
          const {id,key,count} = byName.get(field.id);
          const options = $$('.option-text',field).map(printedText);
          return {id,subquestion:Number(id.split('-')[3]),choice_count:count,
            choice_format:options.length?'printed':'spoken',
            ...(options.length?{options}:{}),...(key?{key}:{})};
        })
      }))
    }));
  }
  const exportProvider = {
    title:document.title.split(' · astraJLPT')[0], bottom:$('.listen-end'),
    dialog:score, explanation:$('#listen-excluded'), close:$('#listen-score [data-dialog-close]'),
    payload(firstTry,scope) {
      if (!firstTry && (!score.open || !report)) return null;
      return model.exportListening(data.listening,this.title,exportSections(),firstTry?records:report,firstTry,scope);
    }
  };

  function byTime(nodes, time) {
    let lo = 0, hi = nodes.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (start(nodes[mid]) <= time) lo = mid + 1;
      else hi = mid;
    }
    return nodes[Math.max(0, lo - 1)];
  }
  function show(time) {
    position = time;
    const length = recordedDuration ?? Math.max(lastCue, time);
    if (seek.max !== String(length)) seek.max = String(length);
    seek.value = String(time);
    const elapsed = clock(time);
    if (seek.getAttribute('aria-valuetext') !== elapsed) seek.setAttribute('aria-valuetext', elapsed);
    setText(timeLabel, elapsed);
    setText(durationLabel, (recordedDuration ? '' : '~') + clock(length));
    const previous = byTime(items, time);
    // A seek into the silent interval belongs to the upcoming question.
    const next = time >= end(previous) ? items[items.indexOf(previous) + 1] || previous : previous;
    if (next !== item) {
      item?.removeAttribute('aria-current');
      item = next;
      item.setAttribute('aria-current', 'true');
      current.href = '#' + item.id;
      current.replaceChildren($('.listen-label',item).cloneNode(true));
    }
    const cue = byTime(lines, time);
    const active = time >= start(cue) && time < end(cue) ? cue : null;
    if (active !== line) {
      line?.removeAttribute('aria-current');
      line = active;
      line?.setAttribute('aria-current', 'true');
    }
  }
  function transport(state) {
    audioMessage = state;
    message.textContent = state === 'loading' ? copy(state) : '';
    if (state === 'failed') {
      // Offer the original M4A even if the player cannot decode blob URLs.
      const link = source.cloneNode(false);
      link.removeAttribute('id');
      link.textContent = copy('source') + ' · ' + clock(position);
      if (localAudio) {
        link.href = localAudio;
        link.download = source.pathname.split('/').pop();
      } else link.hash = 't=' + position;
      const close = document.createElement('button');
      close.type = 'button';
      close.textContent = '×';
      close.setAttribute('aria-label',t('grade.close'));
      close.addEventListener('click', () => transport(''));
      message.append(copy('failed'), ' ', link, ' ', close);
    }
    const paused = audio.paused && !recovery;
    const action = copy(paused ? 'play' : 'pause');
    toggle.setAttribute('aria-label',action);
    toggle.title = action;
    setText(toggle.firstElementChild,paused ? '▶' : 'Ⅱ');
    setText(toggle.lastElementChild,action);
  }
  function failed() {
    playRequest = null;
    cancelAnimationFrame(frame);
    pendingSeek = null;
    audio.pause();
    transport('failed');
  }
  function pausePlayback() {
    playRequest = null;
    audio.pause();
    if (!recovery) return;
    recovery.abort();
    recovery = null;
    pendingSeek = null;
    transport('');
  }
  async function playbackError(error) {
    if (!playRequest) return;
    // Prefer native M4A range streaming. Retry a rejected source once as
    // a local audio/mp4 blob and share the download across clip clicks.
    if (localAudio || (audio.error?.code !== 4 && error.name !== 'NotSupportedError')) return failed();
    const controller = recovery = new AbortController();
    playRequest = null;
    audio.removeAttribute('src');
    audio.load();
    transport('loading');
    try {
      const response = await fetch(source.href, {signal:controller.signal});
      if (response.status !== 200) throw Error('Incomplete recording');
      const data = await response.blob();
      if (controller.signal.aborted) return;
      localAudio = URL.createObjectURL(data.slice(0, data.size, 'audio/mp4'));
      recovery = null;
      play(position, clipEnd);
    } catch {
      if (controller.signal.aborted) return;
      recovery = null;
      failed();
    }
  }
  function update() {
    if (pendingSeek !== null || audio.seeking || audio.paused) return;
    if (audio.currentTime >= stopAt) {
      // At a shared boundary keep the replay control on the just-finished question.
      show(Math.max(0, stopAt - 0.001));
      clipEnd = null;
      stopAt = Infinity;
      pausePlayback();
      return;
    }
    show(audio.currentTime);
    if (Date.now() - lastSave >= 3000) {
      save({position});
      lastSave = Date.now();
    }
  }
  function tick() {
    update();
    if (!audio.paused) frame = requestAnimationFrame(tick);
  }
  function seekTo(time) {
    show(time);
    pendingSeek = time;
    if (audio.readyState) {
      audio.currentTime = time;
      pendingSeek = null;
    }
  }
  // A transcript replay owns its boundary, even through pause and resume.
  function updateBoundary() {
    stopAt = clipEnd ?? (continuous.checked || position > end(item) ? Infinity : end(item));
  }
  function play(time, clip = null) {
    if (!recovery && (!audio.hasAttribute('src') || audio.error)) audio.src = localAudio || source.href;
    clipEnd = clip;
    seekTo(time);
    updateBoundary();
    if (recovery) return;
    const request = playRequest = {};
    audio.playbackRate = Number(speed.value);
    transport('loading');
    audio.play().catch(error => {
      if (request === playRequest && error.name !== 'AbortError') playbackError(error);
    });
  }
  function playItem(target) {
    play(start(target));
  }
  audio.addEventListener('loadedmetadata', () => {
    if (validDuration(audio.duration)) recordedDuration = audio.duration;
    const requested = pendingSeek ?? position;
    seekTo(recordedDuration && requested > recordedDuration ? 0 : requested);
    updateBoundary();
    audio.playbackRate = Number(speed.value);
    save({position});
  });
  audio.addEventListener('durationchange', () => {
    // Some streams acquire a finite duration only after metadata has loaded.
    if (!audio.readyState || !validDuration(audio.duration) || recordedDuration === audio.duration) return;
    recordedDuration = audio.duration;
    show(Math.min(position, recordedDuration));
  });
  audio.addEventListener('play', () => transport(audioMessage));
  audio.addEventListener('waiting', () => transport('loading'));
  audio.addEventListener('playing', () => {
    transport('');
    cancelAnimationFrame(frame);
    tick();
  });
  audio.addEventListener('timeupdate', update);
  audio.addEventListener('pause', () => {
    cancelAnimationFrame(frame);
    if (recovery || audio.error) return;
    if (audio.ended && validDuration(audio.duration)) show(audio.duration);
    transport(audioMessage === 'failed' ? 'failed' : '');
    save({position});
  });
  audio.addEventListener('error', event => { if (audio.error) playbackError(event); });
  toggle.addEventListener('click', () => {
    if (recovery) { pausePlayback(); save({position}); return; }
    if (!audio.paused) return pausePlayback();
    if (recordedDuration && position >= recordedDuration - 0.05) return playItem(items[0]);
    if (!continuous.checked && !clipEnd && Math.abs(position - end(item)) < 0.005) return playItem(item);
    play(position, clipEnd);
  });
  replay.addEventListener('click', () => playItem(item));
  seek.addEventListener('input', () => {
    clipEnd = null;
    seekTo(Number(seek.value));
    updateBoundary();
    if (audioMessage === 'failed') transport('failed');
  });
  seek.addEventListener('change', () => save({position}));
  speed.addEventListener('change', () => {
    audio.playbackRate = Number(speed.value);
    save({speed: speed.value});
  });
  continuous.addEventListener('change', () => {
    updateBoundary();
    save({continuous: continuous.checked});
  });
  root.addEventListener('click', event => {
    const button = event.target.closest('.listen-play');
    if (button) return playItem(button.closest('article'));
    const cue = event.target.closest('[data-cue]');
    if (!cue || event.defaultPrevented) return;
    // Leave modified clicks and drag selections to dictionary lookups.
    if (event.detail) {
      if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && selection.containsNode(cue, true)) return;
    }
    play(start(cue), end(cue));
  });
  root.addEventListener('keydown', event => {
    if (!event.target.matches('[data-cue]') || event.defaultPrevented) return;
    if (event.key === ' ') event.preventDefault();
    if (event.key === 'Enter' && !event.repeat) event.target.click();
  });
  root.addEventListener('keyup', event => {
    if (event.key === ' ' && event.target.matches('[data-cue]') && !event.defaultPrevented) event.target.click();
  });

  // The page bookmark follows the reader, independently of the recording.
  const anchors = $$('.listen-paper h2, .listen-item');
  const readingEdge = () => Math.max(0, bar.getBoundingClientRect().bottom) + 24;
  function anchor() {
    const top = readingEdge();
    return anchors.findLast(node => node.getBoundingClientRect().top <= top)?.id || '';
  }
  function section() {
    const top = readingEdge();
    const active = Math.max(0, headings.findLastIndex(h => h.getBoundingClientRect().top <= top));
    if (jump.selectedIndex !== active) jump.selectedIndex = active;
    sections.forEach((link, i) => {
      if (i === active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  function bookmark() {
    clearTimeout(bookmarkTimer);
    bookmarkTimer = null;
    save({anchor: anchor()});
  }
  window.addEventListener('scroll', () => {
    section();
    if (!remember()) return;
    clearTimeout(bookmarkTimer);
    bookmarkTimer = setTimeout(bookmark, 350);
  }, {passive:true});
  function pauseForWritten(separate) {
    const patch = {};
    if (bookmarkTimer) {
      clearTimeout(bookmarkTimer);
      bookmarkTimer = null;
      patch.anchor = anchor();
    }
    if (recovery || !audio.paused) {
      pausePlayback();
      patch.position = position;
    }
    return separate || (!unsaved && !Object.keys(patch).length) || save(patch);
  }
  window.addEventListener('pagehide', () => {
    pauseForWritten(!remember());
    if (localAudio) {
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(localAudio);
      localAudio = null;
      transport('');
    }
  });
  const toolbar = $('.listen-toolbar'), player = $('.listen-player'), transportRow = $('.listen-transport');
  const stage = $('.listen-stage'), paper = $('.listen-paper');
  let sizingKey;
  function sizePaper() {
    const available = context.availableWidth();
    const layout = AstraReaderSizing.listening(prefs(),available);
    context.reflectSizing(available,layout);
    const hideTranscripts = prefs().listenTranscripts === false;
    const key = [available,layout.width,layout.margins,layout.zoom,layout.scale,prefs().line,prefs().block,prefs().rubi,hideTranscripts].join('/');
    if (sizingKey === key) return;
    // Follow the question (or the line in an open transcript) while changing
    // the reading surface. The player has its own entirely independent cursor.
    const active = sizingKey && document.getElementById(anchor());
    const edge = readingEdge();
    const cue = active && $$('details[open] [data-cue]',active).findLast(n=>n.getBoundingClientRect().top<=edge);
    const node = cue && !hideTranscripts ? cue : active;
    // If the line we're reading disappears, bring its question back into view.
    const top = cue && hideTranscripts ? edge : node?.getBoundingClientRect().top;
    sizingKey = key;
    // Apply the shared preference between the two measurements so the same
    // question stays in view even when the rows above it shrink.
    document.body.dataset.rubi = prefs().rubi;
    for (const input of transcriptOptions) input.checked = input.value === (hideTranscripts ? 'hide' : 'show');
    paper.toggleAttribute('data-hide-transcripts',hideTranscripts);
    if (hideTranscripts) for (const details of $$('.listen-transcript[open]',paper)) details.open = false;
    context.setSheetLayout(layout);
    paper.style.setProperty('--listen-scale',layout.scale);
    for (const key of ['line','block']) paper.style.setProperty('--'+key+'-adjust',prefs()[key]/100);
    context.sizePaperFrame();
    if (node) window.scrollBy(0,node.getBoundingClientRect().top - top);
    section();
  }
  let measuredWidth;
  function fitToolbar() {
    // Test from the same starting point each time. Shrinking the seek track
    // below its usable minimum is what triggers the next layout.
    measuredWidth = bar.clientWidth;
    for (const layout of ['wide','compact','stack','split','icons']) {
      bar.dataset.layout = layout;
      if (transportRow.scrollWidth > transportRow.clientWidth) continue;
      if (toolbar.scrollWidth <= toolbar.clientWidth && player.scrollWidth <= player.clientWidth &&
          seek.getBoundingClientRect().width >= 112) break;
    }
  }
  function measure() {
    if (measuredWidth !== bar.clientWidth) fitToolbar();
    root.style.setProperty('--listen-controls', bar.offsetHeight + 'px');
    section();
  }
  // Fitting controls can change the bar's own height. Expanding a transcript
  // or loading a figure also resizes the enclosing stage. Apply those changes
  // together, outside the observer's delivery cycle.
  let resizeFrame;
  const observer = new ResizeObserver(() => {
    if (resizeFrame) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = null;
      measure();
      sizePaper();
      context.sizePaperFrame();
    });
  });
  for (const node of [bar, stage, paper]) observer.observe(node);
  function refresh() {
    if (language !== AstraLocale.language) {
      language = AstraLocale.language;
      setText($('h3',transcriptSetting),copy('transcript'));
      setText($('p',transcriptSetting),copy('hint'));
      for (const input of transcriptOptions) setText(input.nextElementSibling,t('settings.behavior.' + input.value));
      for (const [selector, key] of [
        ['#listen-hint','hint'], ['#listen-source','source'], ['#listen-book','book'],
        ['.listen-transcript summary','transcript'], ['.listen-self-check summary','tasks'],
        ['.listen-continuous span','continuous'], ['#listen-score-title','score']
      ]) for (const node of $$(selector)) node.textContent = copy(key);
      for (const [node, label] of [[speed,'speed'], [replay,'replay'], [seek,'seek'], [continuous,'continuous'], [$('.listen-nav'),'sections'], [jump,'sections']]) {
        node.setAttribute('aria-label', copy(label));
        node.title = copy(label);
      }
      for (const button of $$('.listen-play')) {
        button.setAttribute('aria-label', copy('play') + ' ' + button.closest('article').dataset.label);
        button.textContent = '▶ ' + copy('play');
      }
      const top = $('#listen-top');
      top.setAttribute('aria-label', t('reader.topHint'));
      top.title = t('reader.topHint');
      setText($('.return-top-label', top), t('reader.top'));
      clear.textContent = t('practice.clearAnswers');
      exportProvider.close.textContent = t('grade.close');
      if (graded < fields.length) {
        $('#listen-partial').textContent = $('#listen-excluded').textContent =
          t('listen.partial', {graded, total: fields.length});
      }
      toggle.dataset.play = copy('play');
      continuous.title = continuous.parentElement.title = copy('continuousHelp');
      toggle.dataset.pause = copy('pause');
      transport(audioMessage);
      measuredWidth = null;
    }
    sizePaper();
    progress();
    measure();
  }
  const savedAnchor = restore();
  refresh();
  // Fonts can finish between observer deliveries, during a viewport change.
  document.fonts.ready.then(() => requestAnimationFrame(() => {
    measuredWidth = null;
    measure();
    if (location.hash && performance.getEntriesByType('navigation')[0]?.type === 'navigate') {
      anchors.find(node => '#'+node.id === location.hash)?.scrollIntoView();
    } else if (!window.scrollY && !location.hash && savedAnchor) {
      anchors.find(node => node.id === savedAnchor)?.scrollIntoView();
    }
  }));
  return {restore, refresh, sizePaper, saveVisit, pauseForWritten, exportProvider, get unsaved() { return unsaved; }};
};
