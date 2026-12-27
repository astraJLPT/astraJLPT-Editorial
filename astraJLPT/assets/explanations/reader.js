// A paper's study notes are independent of the grading, timer and export models.
(() => {
  'use strict';
  const script = document.currentScript;
  const page = JSON.parse(document.getElementById('page-data').textContent);
  const unit = page.paper?.unit ?? page.listening;
  const questions = new Map(page.questions?.map(q => [q.id, q]));
  const text = (parent, tag, value, style) => {
    const child = document.createElement(tag);
    if (style) child.className = style;
    if (value) child.textContent = value;
    parent.append(child);
    return child;
  };
  const ja = (parent, value) => {
    text(parent, 'span', value, 'study-ja').lang = 'ja';
  };
  const toggle = parent => {
    const details = text(parent, 'details');
    text(details, 'summary');
    return details;
  };
  // Translate only interface labels. Preserve the notes, quotations and open panels.
  const captions = [];
  function caption(node, key, values) {
    node.dir = 'auto';
    const update = () => {
      node.lang = AstraLocale.language;
      node.textContent = AstraLocale.t('study.' + key, values);
    };
    update();
    captions.push(update);
  }
  function dictionary(parent, entries) {
    const group = toggle(parent);
    caption(group.firstElementChild, 'dictionary');
    for (const entry of entries) {
      const row = text(group, 'div', '', 'study-word');
      ja(row, entry.word);
      const list = text(row, 'dl');
      for (const [source, quote, translation] of entry.senses) {
        text(list, 'dt', source);
        const line = text(list, 'dd');
        if (translation) {
          ja(line, quote);
          text(list, 'dd', translation, 'study-translation');
        } else {
          line.textContent = quote;
        }
      }
    }
  }
  function render(parent, note, pack) {
    const panel = text(parent, 'div', '', 'study-body');
    panel.lang = 'en';
    panel.dir = 'ltr';
    if (note.unscored) {
      caption(text(panel, 'div', '', 'study-label study-unscored'), 'unscored');
    } else {
      const heading = text(panel, 'div', '', 'study-answer');
      caption(text(heading, 'span'), 'answer', {answer: note.answer});
      ja(heading, '　' + note.options[note.answer - 1]);
    }
    text(panel, 'div', note.summary);
    if (note.sentence) {
      const example = text(panel, 'div', '', 'study-sentence');
      if (note.order) text(example, 'div', note.order, 'study-label');
      ja(example, note.sentence);
    }
    if (note.pattern) {
      caption(text(panel, 'div', '', 'study-label'), 'pattern');
      text(panel, 'div', note.pattern);
    }
    if (note.audio) {
      caption(text(panel, 'div', '', 'study-label'), 'audio');
      text(panel, 'div', note.audio);
    }
    note.choices.forEach((choice, i) => {
      const right = i + 1 === note.answer;
      const option = text(panel, 'div', '', 'study-choice');
      const label = text(option, 'div');
      const style = note.unscored ? 'study-label' : right ? 'study-right' : 'study-wrong';
      const key = note.unscored ? 'option' : right ? 'correct' : 'incorrect';
      caption(text(label, 'span', '', style), key, {option: i + 1});
      ja(label, '　' + note.options[i]);
      if (choice.trap) text(option, 'div', choice.trap, 'study-trap');
      for (const [location, quote, translation] of choice.evidence || []) {
        const evidence = text(option, 'div', '', 'study-evidence');
        text(evidence, 'span', location + '  ', 'study-locator');
        ja(evidence, '「' + quote + '」');
        text(evidence, 'div', translation, 'study-translation');
      }
      text(option, 'div', choice.why);
    });
    if (note.words?.length) dictionary(panel, note.words.map(key => pack.dictionary[key]));
    if (note.links?.length) {
      caption(text(panel, 'div', '', 'study-label'), 'references');
      for (const [title, url, info] of note.links) {
        if (!url.startsWith('https://')) continue;
        const row = text(panel, 'div', '', 'study-reference');
        const anchor = text(row, 'a', title);
        anchor.href = url;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        if (info) row.append(' · ' + info);
      }
    }
  }
  const disclosures = [];
  function label(details) {
    const summary = details.firstElementChild;
    summary.lang = AstraLocale.language;
    summary.dir = 'auto';
    summary.textContent = AstraLocale.t(details.open ? 'reader.hideExplanation' : 'reader.showExplanation');
  }
  function mount(pack) {
    if (pack.unit !== unit) return;
    for (const [id, note] of Object.entries(pack.questions)) {
      const host = document.getElementById(id);
      if (!host) continue;
      const question = questions.get(id);
      const listening = host.matches('.listen-choices');
      if (note.unscored) {
        if (!listening || note.unscored !== true || note.answer !== null ||
            host.hasAttribute('data-answer')) continue;
      } else if (listening) {
        if (Number(host.dataset.answer) !== note.answer) continue;
      } else if (!host.matches('.worked-example') &&
                 (question?.key !== note.answer || question.binding !== note.binding)) continue;
      const details = toggle(host);
      // A listening fieldset is an option grid. Keep its notes outside it.
      if (listening) host.after(details);
      details.className = 'study-explanation';
      details.dataset.for = id;
      details.addEventListener('toggle', () => {
        label(details);
        if (details.open && details.childElementCount === 1) render(details, note, pack);
      });
      label(details);
      disclosures.push(details);
    }
  }
  async function download(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const response = await fetch(url, {
        signal: controller.signal, integrity: script.dataset.notesIntegrity, referrerPolicy: 'no-referrer'
      });
      if (!response.ok) throw new Error(response.statusText);
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }
  async function loadNotes() {
    const embedded = document.getElementById('study-data');
    if (embedded) return JSON.parse(embedded.textContent);
    const url = script.dataset.notes;
    try {
      return await download(url);
    } catch (error) {
      // Some networks block raw GitHub. Only try the same pinned file and digest.
      const base = 'https://raw.githubusercontent.com/astraJLPT/astraJLPT-Assets/';
      if (!url.startsWith(base) || !script.dataset.notesIntegrity) throw error;
      return download('https://cdn.jsdelivr.net/gh/astraJLPT/astraJLPT-Assets@' + url.slice(base.length));
    }
  }
  let started = false, retry;
  function labelRetry() {
    if (retry) retry.textContent = AstraLocale.t(retry.disabled ? 'reader.loadingExplanations' : 'reader.retryExplanations');
  }
  async function load() {
    if (retry) {
      retry.disabled = true;
      labelRetry();
    }
    try {
      const pack = await loadNotes();
      retry?.remove();
      retry = null;
      mount(pack);
    } catch (error) {
      console.warn('Could not load study notes', unit, error);
      if (!retry) {
        retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'study-explanation study-retry';
        retry.addEventListener('click', load);
        document.getElementById('content').prepend(retry);
      }
      retry.disabled = false;
      labelRetry();
    }
  }
  function syncVisibility() {
    if (document.body.dataset.gradesHidden !== 'false' || document.body.dataset.explanationsHidden === 'true') {
      for (const details of disclosures) if (details.open) details.open = false;
    } else if (!started) {
      started = true;
      load();
    }
  }
  new MutationObserver(() => {
    disclosures.forEach(label);
    captions.forEach(update => update());
    labelRetry();
  }).observe(document.documentElement, {attributeFilter: ['lang']});
  new MutationObserver(syncVisibility).observe(document.body, {
    attributeFilter: ['data-grades-hidden', 'data-explanations-hidden']
  });
  syncVisibility();
})();
