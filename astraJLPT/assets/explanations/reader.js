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
  const toggle = (parent, title) => {
    const details = text(parent, 'details');
    text(details, 'summary', title);
    return details;
  };
  function dictionary(parent, entries) {
    const group = toggle(parent, 'Dictionary entries · 辞書');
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
      text(panel, 'div', 'Unscored listening question', 'study-label study-unscored');
    } else {
      const heading = text(panel, 'div', 'Correct answer  ' + note.answer + '　', 'study-answer');
      ja(heading, note.options[note.answer - 1]);
    }
    if (note.discrepancy) {
      const warning = text(panel, 'div', '', 'study-discrepancy');
      text(warning, 'div', 'Key discrepancy', 'study-wrong');
      text(warning, 'div', note.discrepancy);
    }
    text(panel, 'div', note.summary);
    if (note.sentence) {
      const example = text(panel, 'div', '', 'study-sentence');
      if (note.order) text(example, 'div', note.order, 'study-label');
      ja(example, note.sentence);
    }
    if (note.pattern) {
      text(panel, 'div', 'Grammar and connection · 接続', 'study-label');
      text(panel, 'div', note.pattern);
    }
    if (note.audio) {
      text(panel, 'div', 'What to listen for', 'study-label');
      text(panel, 'div', note.audio);
    }
    note.choices.forEach((choice, i) => {
      const right = i + 1 === note.answer;
      const option = text(panel, 'div', '', 'study-choice');
      const label = text(option, 'div');
      if (note.unscored) {
        text(label, 'span', 'Option ' + (i + 1), 'study-label');
      } else {
        text(label, 'span', (i + 1) + (right ? ' · Correct' : ' · Incorrect'),
          right ? 'study-right' : 'study-wrong');
      }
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
      text(panel, 'div', 'References', 'study-label');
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
    text(panel, 'div', note.source || pack.source, 'study-source');
  }
  const translations = {
    en: ['Show explanation', 'Hide explanation'],
    id: ['Tampilkan penjelasan', 'Sembunyikan penjelasan'],
    vi: ['Hiện giải thích', 'Ẩn giải thích'],
    'zh-Hans': ['显示解析', '隐藏解析'],
    'zh-Hant': ['顯示解析', '隱藏解析'],
    ar: ['عرض الشرح', 'إخفاء الشرح']
  };
  const disclosures = [];
  function label(details) {
    const lang = document.documentElement.lang;
    const summary = details.firstElementChild;
    summary.lang = translations[lang] ? lang : 'en';
    summary.dir = 'auto';
    summary.textContent = translations[summary.lang][Number(details.open)];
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
      const details = toggle(host, '');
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
    new MutationObserver(() => disclosures.forEach(label))
      .observe(document.documentElement, {attributes: true, attributeFilter: ['lang']});
    new MutationObserver(() => {
      if (document.body.dataset.gradesHidden === 'true')
        for (const details of disclosures) details.open = false;
    }).observe(document.body, {attributes: true, attributeFilter: ['data-grades-hidden']});
  }
  async function loadNotes() {
    const embedded = document.getElementById('study-data');
    if (embedded) return JSON.parse(embedded.textContent);
    const response = await fetch(script.dataset.notes);
    if (!response.ok) throw new Error(response.statusText);
    return response.json();
  }
  // A network failure must never interfere with taking the test.
  loadNotes().then(mount).catch(error => console.warn('Could not load study notes', unit, error));
})();
