"""Build separate listening papers and their catalog and written-paper links, without fetching audio."""
import argparse
import calendar
import hashlib
import io
import json
import re
from html import escape, unescape
from pathlib import Path

from PIL import Image, ImageChops
from listening_catalog import PDF_ONLY, STANDALONE, listening_link, pdf_link, sessions_by_id, unmatched_links
from listening_import import REPO, REV, replay_cues, require, sessions

ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / 'astraJLPT'
SRC = ROOT / 'pdf-render/web-src'


def digest(data):
    return hashlib.sha256(data).hexdigest()[:16]


# Non-white margins or extra printed material require a reviewed rectangle.
# Use the scan digest and Pillow's (left, top, right, bottom) coordinates.
FIGURE_FRAMES = {
    # N3 July 2014 問題4 repeats the question number above each border.
    '46992efaa39cf3b4': (85, 43, 813, 605),
    '98160e74f2f289ab': (78, 51, 793, 605),
    '7df626574dd29aeb': (81, 48, 798, 601),
    '9232f93706b59924': (77, 53, 791, 601),
    # N3 July 2017 問題1 2番 has gray margins around the four callouts.
    '4b296df413dca82c': (71, 16, 417, 360),
    # N3 December 2020 問題4 2番 and 4番 share scans with the previous
    # question. The office return and the factory are the right panels.
    '35c6882f3f2a1a68': (249, 0, 465, 169),
    '90a469cb8182fed4': (254, 0, 475, 173),
    # N3 July 2023 問題1 3–4番 include a repeated row of printed answers.
    # 問題4 3番 includes a fragment of text above the frame.
    '3a24e229ca3e6e70': (0, 0, 305, 243),
    'efbcafc73e937c1f': (0, 0, 302, 243),
    'f4b46a24deac3852': (0, 7, 369, 296),
    # N3 July 2025 問題4 2番 and 4番 include page numbers and footers.
    '7a2a553db407766a': (0, 0, 544, 424),
    'e11c786db9a97f63': (0, 0, 541, 423),
    # N3 July 2026 問題4. Keep the complete picture borders and arrows.
    '54ee45de6166cb2c': (46, 41, 912, 757),
    'af4ca8d2acd8c358': (115, 302, 965, 969),
    '46960693e3c85dc6': (5, 53, 876, 587),
    'eafe4ff5031ddb53': (5, 33, 857, 592),
}


def figure_frame(image, image_id):
    """Trim only solid white outer margins unless this exact scan was reviewed."""
    if image_id in FIGURE_FRAMES:
        return FIGURE_FRAMES[image_id]
    width, height = image.size
    full = (0, 0, width, height)
    bounds = ImageChops.invert(image.convert('RGB')).getbbox()
    if not bounds:
        return full
    left, top, right, bottom = bounds
    pad = max(8, round(min(width, height) / 40))
    left, top = max(0, left - pad), max(0, top - pad)
    right, bottom = min(width, right + pad), min(height, bottom + pad)
    # Leave modest margins intact when the padded crop would save less than 7%.
    if (right - left) * (bottom - top) > .93 * width * height:
        return full
    return left, top, right, bottom


def illustration(path, data, alt, *, scene):
    """Reserve the visible size before lazy loading and keep the source for exports."""
    with Image.open(io.BytesIO(data)) as image:
        image.load()
        width, height = image.size
        left, top, right, bottom = figure_frame(image, Path(path).stem)
    require(0 <= left < right <= width and 0 <= top < bottom <= height, f'Invalid frame: {path}')
    w, h = right - left, bottom - top
    # Cap height at the paper's reference zoom. Single-scene questions also
    # share a width limit. Wide rows of answer choices can use the full column.
    scale = min(1, 350 / h, 420 / w if scene else 1)
    display_width = round(w * scale)
    img = f'<img src="../{path}" loading="lazy"'
    if (w, h) == (width, height):
        return (f'{img} width="{display_width}" height="{round(h * scale)}" '
                f'lang="ja" dir="ltr" alt="{escape(alt)}">')
    return (f'<figure class="listen-crop" data-src="../{path}" lang="ja" dir="ltr" '
            f'aria-label="{escape(alt)}" style="width:{display_width}px;aspect-ratio:{w}/{h}">'
            f'{img} width="{width}" height="{height}" alt="" style="width:{100*width/w:.5f}%;'
            f'left:{-100*left/w:.5f}%;top:{-100*top/h:.5f}%"></figure>')


def japanese_label(label):
    """Space only generated counters. Keep the underlying Japanese text intact."""
    def number(match):
        style = 'before-ban' if label[match.end():].startswith('番') else 'after-label'
        return f'<span class="listen-number {style}">{match[0]}</span>'
    return re.sub(r'[0-9]+', number, label)


HAN = re.compile(r'[\u3400-\u9fff々]')
RUBI = re.compile(r'\[([0-9０-９]*[\u3400-\u9fff々]+)\|([ぁ-ゖー]+)\]')


def load_readings():
    """Bind each reviewed line to one corrected field, including the part of a pair."""
    readings = {}
    for line in (SRC / 'listening-rubi.txt').read_text('utf8').splitlines():
        unit, field, marked = line.split(' ', 2)
        key = unit, 'listen-' + field
        require(key not in readings, f'Duplicate listening reading: {key}')
        readings[key] = marked
    return readings


def printed(readings, unit, field, text):
    """Validate the exact base and every intervening plain run before emitting HTML."""
    if not HAN.search(text):
        return escape(text)
    key = unit, field
    marked = readings.pop(key, '')
    require(RUBI.sub(r'\1', marked) == text, f'Missing or stale reading: {key} {text}')
    # The matched alphabet is unchanged by escape().
    return rubi_html(escape(marked), key)


def rubi_html(marked, key):
    """Expand readings in escaped paper text or a local diagram template."""
    plain = RUBI.sub('', marked)
    require(not HAN.search(plain) and not re.search(r'[\[\]|]', plain),
            f'Invalid or incomplete reading: {key} {marked}')
    # The radio's label already contains the Japanese base. Keep its accessible
    # name stable and give Gecko a break between adjacent, indivisible words.
    html = RUBI.sub(r'<ruby>\1<rt aria-hidden="true">\2</rt></ruby>', marked)
    return re.sub(r'(</ruby>|[、。：])(?=<ruby>)', r'\1<wbr>', html)


def choices(group, key, label, answers, readings, unit):
    rows = group['printed'] or [[''] * (group['spoken'] or 4)]
    result = []
    for part, row in enumerate(rows, 1):
        title = f'質問{part}' if len(rows) > 1 else ''
        style = 'printed options-grid' if row[0] else 'numbers'
        answer = next(answers)
        require(answer == '?' or answer in '1234'[:len(row)], f'Invalid answer for {key}-{part}')
        attr = '' if answer == '?' else f' data-answer="{answer}"'
        name = f'{key}-{part}'
        result.append(f'<fieldset class="listen-choices {style} question" id="{name}" lang="ja" dir="ltr"{attr}>'
                      f'<legend><span class="sr-only"><span class="listen-label">{japanese_label(label)}</span> </span>{japanese_label(title)}</legend>')
        for i, option in enumerate(row, 1):
            value = printed(readings, unit, f'{name}-{i}', option)
            text = f'<span class="option-text">{value}</span>' if option else ''
            result.append(f'<span class="option-item"><input class="answer-radio" type="radio" name="{name}" value="{i}" id="{name}-{i}">'
                          f'<label class="option" for="{name}-{i}"><span class="option-number">{i}</span>{text}'
                          '<span class="option-feedback" aria-hidden="true"></span></label></span>')
        result.append('<span class="margin-answer" aria-hidden="true"></span>'
                      '<span class="listen-feedback sr-only" dir="auto" role="status"></span></fieldset>')
    return ''.join(result)


def transcript(cues):
    # Dictionary scanners skip native buttons or read their entire label.
    # Keep the text directly scannable and handle keyboard replay in listening.js.
    lines = []
    for start, end, words in cues:
        lines.append(f'<div role="button" tabindex="0" data-cue="{start}" data-end="{end}" lang="ja" dir="ltr">{escape(words)}</div>')
    return ('<details class="listen-transcript"><summary>Transcript</summary>'
            '<div>' + ''.join(lines) + '</div></details>')


PLAYER = """
<div class="listen-player js-only">
  <div class="listen-transport">
    <button type="button" id="listen-toggle"><span aria-hidden="true">▶</span><span>Play</span></button>
    <button type="button" id="listen-replay" aria-label="Replay current question" title="Replay current question">
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6">
        <path d="M3 9a7 7 0 1 1 2 6M3 3v6h6"/>
      </svg>
    </button>
    <a id="listen-current" href="#listen-1-1" lang="ja" dir="ltr"></a>
  </div>
  <div class="listen-timeline" dir="ltr">
    <span id="listen-time">0:00</span>
    <input id="listen-seek" type="range" min="0" value="0" step="0.1" aria-label="Recording position">
    <span id="listen-duration"></span>
  </div>
  <label class="listen-continuous"><input type="checkbox" id="listen-continuous"> <span>Continuous</span></label>
  <select dir="ltr" id="listen-speed" aria-label="Playback speed">
    <option value="0.75">0.75×</option><option value="1" selected>1×</option>
    <option value="1.25">1.25×</option><option value="1.5">1.5×</option>
  </select>
</div>
<audio preload="none" id="listen-audio"></audio>
"""


def written_link(unit, *, button=False):
    if unit in STANDALONE:
        return ''
    style = 'grade-button ' if button else ''
    return f'<a class="{style}listen-written" href="../papers/{unit}.html">Written paper →</a>'


def render(session, outputs, keys, settings, readings):
    unit, sections, cues = session['unit'], session['sections'], session['cues']
    level, month, year = unit.split('_')
    title = f'{level} · {calendar.month_name[int(month)]} {year}'
    counts = [sum(len(g['printed']) or 1 for g in s['groups']) for s in sections]
    total = sum(counts)
    require(len(keys) == len(counts) and all(isinstance(k, str) and len(k) == n
            for k, n in zip(keys, counts)), f'Wrong answer counts for {unit}, expected {counts}')
    reviewed = sum(c != '?' for row in keys for c in row)
    check = '<button type="button" class="listen-check grade-button js-only">Grade now</button>'
    nav = (f'<div class="paper-nav"><a href="../levels/{level}.html">← {level} papers</a>'
           f'<span><bdi>{level}</bdi> <span class="muted">/</span> '
           f'<span id="listen-date">{calendar.month_name[int(month)]} {year}</span></span>'
           f'{pdf_link(unit)}{written_link(unit)}</div>')
    parts = [f'<div id="listening" data-level="{level}"><div class="listen-bar"><div class="listen-toolbar">',
             '<a href="#page-top" class="return-top" id="listen-top" aria-label="Return to top" title="Return to top">↑<span class="return-top-label">top</span></a>',
             '<nav class="listen-nav" lang="ja" dir="ltr" aria-label="Listening sections">']
    for i in range(1, len(sections) + 1):
        parts.append(f'<a href="#listen-{i}">{japanese_label(f"問{i}")}</a>')
    parts.extend(['</nav>', PLAYER, f'<span class="js-only" id="listen-count">0 / {total}</span>',
                  settings, '</div><div id="listen-message" class="toast" role="status"></div></div>',
                  '<div class="listen-stage paper-stage"><main id="content" class="listen-paper">',
                  '<div class="listen-heading"><h1 lang="ja" dir="ltr">聴解</h1>', check, '</div>',
                  '<p class="listen-note" id="listen-hint">Select any transcript line to replay it.</p>',
                  f'<p class="listen-note"><a href="{escape(session["audio"])}" id="listen-source" target="_blank" rel="noopener">Open audio ↗</a>'
                  f' · <a id="listen-book" href="https://github.com/{REPO}/tree/{REV}/exams/{level}/{session["date"]}" target="_blank" rel="noopener">Audiobook source ↗</a></p>'])
    if reviewed < total:
        parts.append(f'<p class="listen-note" id="listen-partial">{reviewed} of {total} answers verified. Only verified items count.</p>')
    for i, section in enumerate(sections, 1):
        # Flatten only within a section. The final conversation may have two answers.
        answers = iter(keys[i-1])
        parts.append(f'<h2 lang="ja" dir="ltr" id="listen-{i}">{japanese_label(f"問題{i}")}　{escape(section["title"])}</h2>')
        for group in section['groups']:
            q = group['number']
            label = f'問題{i} · {q}番'
            key = f'listen-{i}-{q}'
            ids = (section['intro'] if q == 1 else []) + group['ids']
            replay = replay_cues(unit, cues, ids)
            start, end = replay[0][0], replay[-1][1]
            parts.append(f'<article class="listen-item" id="{key}" data-start="{start}" data-stop="{end}" data-label="{label}">'
                         f'<h3><span class="inline-question-no" lang="ja" dir="ltr">{q}</span><button type="button" class="listen-play js-only" aria-label="Play {label}" >▶ Play</button></h3>')
            for filename, alt, data in group['pictures']:
                # Four truncated EPUB figures are restored from the corresponding paper.
                replacement = SRC / 'listening-figures' / f'{unit}-{i}-{q}.png'
                if replacement.is_file():
                    require(len(group['pictures']) == 1, 'Ambiguous figure replacement')
                    data = replacement.read_bytes()
                    filename = replacement.name
                path = 'assets/listening-figures/' + digest(data) + Path(filename).suffix
                outputs[path] = data
                # Typeset the two tables without printed readings so their kana
                # follow the rubi setting. Exports keep the original figure.
                diagram = replacement.with_suffix('.html')
                if diagram.is_file():
                    require(len(group['pictures']) == 1, 'Ambiguous typeset figure')
                    body = rubi_html(diagram.read_text('utf8').strip(), (unit, key))
                    parts.append(f'<figure class="listen-diagram" data-src="../{path}" lang="ja" dir="ltr" '
                                 f'aria-label="{escape(alt)}">{body}</figure>')
                    continue
                parts.append(illustration(path, data, alt, scene=i == 4))
            for n, note in enumerate(group['notes'], 1):
                value = printed(readings, unit, f'{key}-n{n}', note)
                parts.append(f'<p lang="ja" dir="ltr">{value}</p>')
            parts.append(choices(group, key, label, answers, readings, unit))
            if (unit, i, q) == ('N3_07_2026', 1, 1) and keys[0][0] == '?':
                # The spoken tasks are clear, but the missing diagram prevents scoring.
                tasks = ('男の学生は教室の窓を全部閉めて、黒板を消します。'
                         '宿題のノートは先生が自分で運びます。')
                value = printed(readings, unit, key + '-check', tasks)
                parts.append('<details class="listen-self-check"><summary>Check the two tasks</summary>'
                             f'<div lang="ja" dir="ltr">{value}</div></details>')
            parts.append(transcript(replay))
            parts.append('</article>')
    parts.append(f'<div class="listen-end">{check}<button id="listen-clear" class="js-only" type="button">Clear answers</button>'
                 f'{written_link(unit, button=True)}</div></main></div></div>'
                 '<dialog class="practice-dialog" id="listen-score" aria-labelledby="listen-score-title">'
                 '<h2 id="listen-score-title">Listening score</h2><p id="listen-total"></p><p id="listen-first"></p>'
                 '<div id="listen-breakdown"></div><p id="listen-history-note"></p><p id="listen-excluded"></p>'
                 '<button type="button" data-dialog-close autofocus>Close</button></dialog>')
    return title + ' · 聴解', nav, '\n'.join(parts)


FONTS = {'listening.woff2': '86e2572e8b691610-0.woff2',
         'listening-heading.woff2': '8563d912f7a90640-0.woff2'}


def supplements(pages, site=SITE):
    """Only supply missing Japanese characters, from the same pinned native faces."""
    from fontTools.ttLib import TTFont
    from paper_fonts import generate, sources
    native = sources()
    content = ''.join(page.partition('<main ')[2].partition('</main>')[0] for page in pages)
    headings = ''.join(re.findall(r'<h[12]\b[^>]*>(.*?)</h[12]>', content))
    questions = ''.join(re.findall(r'<article\b.*?</article>', content, re.S))
    body = headings + unescape(re.sub(r'<[^>]*>', '', questions))
    for (name, face), text in zip(FONTS.items(), (body, headings), strict=True):
        with TTFont(site / 'assets/fonts' / face) as installed:
            extra = {ord(c) for c in text if ord(c) > 127} - set(installed.getBestCmap())
        yield 'assets/' + name, generate(native[face], extra)


def link_written(page, unit):
    from practice_pages import grade_bar
    link = listening_link(unit)
    page = page.replace(link, '')
    anchor = ' · no rubi</span></span>'
    require(page.count(anchor) == 1, f'Unexpected written navigation: {unit}')
    page, count = re.subn(r'<div class="grade-toolbar js-only[^"]*" data-practice="bottom"[^>]*>.*?</div>',
                          grade_bar('bottom', unit), page, flags=re.S)
    require(count == 1, f'Unexpected bottom grade bar: {unit}')
    return page.replace(anchor, anchor + link)


def build(cache):
    import build as web
    import hosted_assets as hosted
    from explanations import attach
    from practice_pages import settings_templates
    from shared_styles import reuse_site_styles
    from web_assets import THEME_PREFIX
    from catalog_html import COLLECTION_NOTE

    outputs = {}
    books = sessions(cache)
    rows = json.loads((SRC / 'collection.json').read_bytes())['units']
    by_date = {(r['public_level'], r['sitting']['year'], r['sitting']['month']): r['unit']
               for r in rows if r['status'] == 'included' and r['content_kind'] == 'calendar'}
    keys = sessions_by_id()
    require(set(keys) == {b['unit'] for b in books}, 'Missing or unknown exam in listening keys')
    themes = json.loads((SITE / 'assets/theme-data.js').read_text('utf8').removeprefix(THEME_PREFIX).rstrip().removesuffix(';'))
    settings = settings_templates(themes)['listening']
    readings = load_readings()
    pages = {b['unit']: render(b, outputs, keys[b['unit']], settings, readings) for b in books}
    require(not readings, f'Unused listening readings: {list(readings)[:5]}')
    groups = [g for b in books for s in b['sections'] for g in s['groups']]
    require(len(pages) == len(books) == 94 and len(groups) == 2861 and
            sum(len(b['cues']) for b in books) == 40984, 'Review changed listening inventory')
    require(set(pages) - set(by_date.values()) == STANDALONE, 'Review unmatched dates')
    css = (SRC / 'listening.css').read_text('utf8')
    from theme_editor import STATE_ROLES
    css = css.replace('/* neutral shades */', ''.join(f'--state-{key}:var(--neutral-{key});' for key, *_ in STATE_ROLES))
    for path, font in supplements(body for _, _, body in pages.values()):
        outputs[path] = font
        name = Path(path).name
        css = css.replace(name, name + '?v=' + digest(font)[:12])
    js = (SRC / 'listening.js').read_bytes()
    outputs.update({'assets/listening.css': css.encode(), 'assets/listening.js': js})
    style = f'<link rel="stylesheet" href="../assets/listening.css?v={digest(css.encode())[:12]}">'
    script = f'<script src="../assets/listening.js?v={digest(js)[:12]}" defer></script>'
    for unit, (title, nav, body) in pages.items():
        path = f'listening/{unit}.html'
        page = web.shell(title, body, themes, '../', True, {'listening': unit}, nav)
        page = reuse_site_styles(SITE, path, page).replace('</head>', style + '</head>')
        page = attach(page, Path(hosted.NOTES + unit + '.listening.json'))
        app = '<script src="../assets/app.js'
        require(page.count(app) == 1, 'Missing app')
        outputs[path] = page.replace(app, script + app).replace('class="reader-page"', 'class="reader-page listening-page"').encode()

    index = (SITE / 'index.html').read_text('utf8').replace('WRITTEN COLLECTION', 'PRACTICE PAPERS')
    index = re.sub(r'Written components only, check .*? for Listening\.', COLLECTION_NOTE, index)
    outputs['index.html'] = index.encode()
    for level in ('N1', 'N2', 'N3'):
        catalog = f'levels/{level}.html'
        shell = (SITE / catalog).read_text('utf8')
        for unit in sorted(pages.keys() | PDF_ONLY):
            if not unit.startswith(level) or unit in STANDALONE:
                continue
            _, month, year = unit.split('_')
            require(by_date[level, int(year), int(month)] == unit, 'Wrong exam identity')
            path = f'papers/{unit}.html'
            outputs[path] = link_written((SITE / path).read_text('utf8'), unit).encode()
            start = f'<a class="start-link" href="../{path}">Start paper →</a>'
            require(shell.count(start) == 1, f'Missing catalog card: {unit}')
            link = listening_link(unit, catalog=True)
            audio = f'<a class="start-link listening-link" href="../listening/{unit}.html">Listening →</a>'
            shell = shell.replace(hosted.rewrite(link), '').replace(link, '').replace(audio, '').replace(start, start + link)
        links = unmatched_links(level)
        marker = '<section class="historical"'
        shell = re.sub(r'<section class="historical listening-only">.*?</section>', '', shell, flags=re.S)
        require(shell.count(marker) == 1, 'Unexpected level page')
        outputs[catalog] = shell.replace(marker, links + marker).encode()
    for name, data in list(outputs.items()):
        if name.endswith('.html'):
            outputs[name] = hosted.rewrite(data.decode()).encode()
        elif name.startswith('assets/listening-figures/'):
            hosted.check(data, name)
            del outputs[name]
    return outputs


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, help='Offline folder of map.json and flat EPUB/SRT pairs')
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    outputs = build(args.cache)
    changed = {SITE / name: data for name, data in outputs.items()
               if not (SITE / name).is_file() or (SITE / name).read_bytes() != data}
    if args.write:
        for path, data in changed.items():
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)
    print(f'94 sessions, 88 matched papers, {len(changed)} files {"updated" if args.write else "stale"}')
    raise SystemExit(bool(changed and not args.write))
