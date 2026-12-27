"""Check per-question study notes and version the two reader resources on covered pages."""
import argparse
import base64
import hashlib
import json
import re
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

import hosted_assets as hosted
from locale_assets import ROOT, SITE, update_records
from locale_review import unique
from question_data import read_page_data

NOTES = SITE / 'assets/explanations'
TAG = re.compile(r'<(?:link|script)\b(?=[^>]*\bid="study-(?:style|reader)")[^>]*>(?:</script>)?')


def version(path):
    return '../assets/explanations/' + path.name + '?v=' + hashlib.sha256(path.read_bytes()).hexdigest()[:12]


def attach(markup, path):
    """Only change the two tags owned by this feature, preserving all paper text."""
    markup = TAG.sub('', markup)
    if path.as_posix() not in hosted.records():
        return markup
    link = f'<link id="study-style" rel="stylesheet" href="{version(NOTES / "reader.css")}">'
    digest = bytes.fromhex(hosted.records()[path.as_posix()]['sha256'])
    integrity = 'sha256-' + base64.b64encode(digest).decode('ascii')
    script = (f'<script id="study-reader" defer src="{version(NOTES / "reader.js")}" '
              f'data-notes="{hosted.url(path.as_posix())}" data-notes-integrity="{integrity}"></script>')
    return markup.replace('</head>', link + '</head>', 1).replace('</body>', script + '</body>', 1)


def validate_recording(field, note, label):
    """Match each evidence quotation to its own transcript and cue time."""
    article = field.find_parent('article')
    if not note.get('audio', '').strip() or not note.get('sentence', '').strip():
        raise ValueError('Missing audio review or spoken prompt at ' + label)
    cues = set()
    for cue in article.select('[data-cue]'):
        seconds, ms = divmod(int(cue['data-cue']), 1000)
        stamp = f'[{seconds // 60:02}:{seconds % 60:02}.{ms:03}]'
        cues.add((stamp, cue.get_text()))
    for line in note['sentence'].splitlines():
        location, _, japanese = line.partition('　')
        if (location.partition(' ')[0], japanese) not in cues:
            raise ValueError('Prompt or timestamp differs at ' + label)
    for choice in note['choices']:
        for location, quote, translation in choice.get('evidence', []):
            stamp, _, speaker = location.partition(' ')
            if (stamp, quote) not in cues or not speaker.strip() or not translation.strip():
                raise ValueError('Missing or mismatched transcript evidence at ' + label)


def matches_star_order(star, order, summary):
    if star['order'] is not None:
        return order == star['order']
    # A printed worked solution can support practice without establishing
    # where the star appeared on the original blank paper. Keep that hold.
    reviews = star.get('order_evidence', [])
    if (star['status'] != 'held' or 'practice' not in summary.lower()
            or not star.get('question_sha256')
            or len({r.get('reviewer') for r in reviews if r.get('reviewer')}) < 2):
        return False
    return all(r.get('method') == 'independent_linguistic_review'
               and r.get('reviewed_question_sha256') == star['question_sha256']
               and r.get('reviewed_order') == order for r in reviews) and any(
        p.get('position_scope') == 'worked_constituent'
        and p.get('observed_position') == star['star_position']
        for p in star.get('position_evidence', []))


def validate_unscored(field, html, unit, note, label):
    """Bind a listening explanation to a confirmed gap in the numbered key."""
    key = json.loads((ROOT / 'pdf-render/web-src/listening-keys.json').read_bytes())[unit]
    fields = html.select('fieldset.listen-choices')
    indexed = dict(zip((row['id'] for row in fields), ''.join(key), strict=True))
    if (field.has_attr('data-answer') or indexed.get(field['id']) != '?'
            or note['answer'] is not None or not note.get('source', '').strip()):
        raise ValueError('Unscored note requires a missing key and a source at ' + label)
    options = [item.get_text() for item in field.select('.option-text')]
    if (not options or options != note['options'] or not note.get('words')
            or any('trap' in c for c in note['choices'])):
        raise ValueError('Unscored choices require the original labels and neutral analysis at ' + label)


def validate(pack, path, markup):
    data = read_page_data(markup)
    listening = 'listening' in data
    unit = data['listening'] if listening else data['paper']['unit']
    if unit != pack['unit'] or not pack['questions'] or not pack['source'].strip():
        raise ValueError(f'Invalid or empty study file {path}')
    questions = {q['id']: q for q in data.get('questions', [])}
    if listening:
        from bs4 import BeautifulSoup
        html = BeautifulSoup(markup, 'html.parser')
        for annotation in html.select('[data-cue] rt, [data-cue] rp'):
            annotation.decompose()
    else:
        src = ROOT / 'editorial-json' / unit[:2] / unit / ('editorial_' + unit + '.json')
        items = {i['id']: i for s in json.loads(src.read_bytes())['sections'] for i in s['items']}
    for qid, note in pack['questions'].items():
        label = f'{unit}/{qid}'
        question = questions.get(qid)
        unscored = note.get('unscored') is True
        if 'unscored' in note and not (listening and unscored):
            raise ValueError('Invalid unscored flag at ' + label)
        if listening:
            field = html.find('fieldset', id=qid)
            if not field:
                raise ValueError('Missing listening field at ' + label)
            if unscored:
                validate_unscored(field, html, unit, note, label)
            elif not field.get('data-answer') or int(field['data-answer']) != note['answer']:
                raise ValueError('Listening answer differs at ' + label)
            count = len(field.select('.answer-radio'))
            validate_recording(field, note, label)
        else:
            item = items[qid]
            if question:
                if question['binding'] != note.get('binding') or question['key'] != note['answer']:
                    raise ValueError('Question binding or key differs at ' + label)
                if question['domain'] == 'grammar' and not (note.get('pattern') and note.get('links')):
                    raise ValueError('Missing grammar or sources at ' + label)
            elif item.get('type') != 'example' or f'id="{qid}"' not in markup:
                raise ValueError('Unknown question ' + label)
            if item.get('key', note['answer']) != note['answer']:
                raise ValueError('Editorial answer differs at ' + label)
            count = len(item.get('options', note['options']))
            if 'star' in item:
                star = item['star']
                parts = re.findall(r'(★?)\s*(\d+)', note.get('order', ''))
                order = [int(n) for _, n in parts]
                stars = [i for i, (mark, _) in enumerate(parts, 1) if mark]
                if (not note.get('sentence') or sorted(order) != list(range(1, count + 1))
                        or stars != [star['star_position']] or order[stars[0] - 1] != note['answer']
                        or not matches_star_order(star, order, note['summary'])):
                    raise ValueError('Incorrect reconstruction or star position at ' + label)
        if not len(note['options']) == len(note['choices']) == count:
            raise ValueError('Incomplete choices at ' + label)
        if not unscored and (type(note['answer']) is not int or not 1 <= note['answer'] <= count):
            raise ValueError('Numbered answer required at ' + label)
        if not note['summary'].strip() or any(not c['why'].strip() for c in note['choices']):
            raise ValueError('Missing explanation at ' + label)
        if listening or (question and question['domain'] == 'reading'):
            if any(not c.get('evidence') for c in note['choices']):
                raise ValueError('Missing evidence at ' + label)
        for word in note.get('words', []):
            senses = pack['dictionary'][word]['senses']
            if len(senses) != 3 or any(len(entry) != 3 or not entry[1] for entry in senses):
                raise ValueError('Incomplete dictionary entry at ' + label)
        for title, url, info in note.get('links', []):
            if not title or not info or urlsplit(url).scheme != 'https' or not urlsplit(url).hostname:
                raise ValueError('Invalid reference at ' + label)
    return set(questions) if not listening else {f['id'] for f in html.select('.listen-choices')}


def catalog():
    """Read the modern level pages. The separate historical archive is out of scope."""
    from bs4 import BeautifulSoup
    levels = {}
    for number in range(5, 0, -1):
        level = 'N' + str(number)
        page = SITE / 'levels' / (level + '.html')
        soup = BeautifulSoup(page.read_bytes(), 'html.parser')
        sections = {'papers': set(), 'listening': set()}
        for anchor in soup.select('.paper-card a[href], .listening-only a[href]'):
            url = urlsplit(anchor['href'])
            match = re.fullmatch(r'\.\./(papers|listening)/(N[1-5]_[A-Za-z0-9_]+)\.html', url.path)
            if match and not url.netloc:
                section, unit = match.groups()
                if not (SITE / section / (unit + '.html')).is_file():
                    raise ValueError(f'Missing {section} reader for {unit} on {page.name}')
                sections[section].add(unit)
        from listening_catalog import STANDALONE
        if not sections['papers'] or sections['listening'] - sections['papers'] != {u for u in STANDALONE if u.startswith(level + '_')}:
            raise ValueError('Check the paper and listening links on ' + page.name)
        levels[level] = sections
    return levels


def coverage(checked, levels):
    """Count current N5 through N1 cards and the separate listening-only links."""
    total = Counter()
    keys = json.loads((ROOT / 'pdf-render/web-src/listening-keys.json').read_bytes())
    for level, readers in levels.items():
        counts = Counter()
        for unit in readers['papers']:
            path = SITE / 'papers' / (unit + '.html')
            markup = path.read_text(encoding='utf8')
            written = {q['id'] for q in read_page_data(markup)['questions']}
            src = ROOT / 'editorial-json' / unit[:2] / unit / ('editorial_' + unit + '.json')
            examples = {i['id'] for section in json.loads(src.read_bytes())['sections']
                        for i in section['items'] if i.get('type') == 'example' and f'id="{i["id"]}"' in markup}
            notes = checked.get(unit, set())
            counts.update(papers=1, explained=len(written & notes), questions=len(written),
                          examples=len(examples), worked=len(examples & notes),
                          complete=int(bool(written) and (written | examples) <= notes))
        for unit in readers['listening']:
            size = sum(map(len, keys[unit]))
            heard = len(checked.get(unit + '.listening', set()))
            counts.update(listening=size, heard=heard, sessions=1, complete_sessions=int(size == heard))
        print(level, f"{counts['complete']}/{counts['papers']} written papers, "
              f"{counts['explained']}/{counts['questions']} questions, "
              f"{counts['worked']}/{counts['examples']} examples, "
              f"{counts['complete_sessions']}/{counts['sessions']} listening sessions, "
              f"{counts['heard']}/{counts['listening']} online listening items")
        total.update(counts)
    print(f"All levels  {total['complete']}/{total['papers']} written papers, "
          f"{total['explained']}/{total['questions']} questions, "
          f"{total['worked']}/{total['examples']} examples, "
          f"{total['complete_sessions']}/{total['sessions']} listening sessions, "
          f"{total['heard']}/{total['listening']} online listening items")
    print('Listening totals include unscored online items. PDF-only booklets are outside this count.')


def check_file(source, levels):
    """Validate one candidate without changing the site, the lock or either repository."""
    pack = json.loads(source.read_bytes(), object_pairs_hook=unique)
    unit = pack['unit']
    if not re.fullmatch(r'N[1-5]_[A-Za-z0-9_]+', unit) or source.stem not in (unit, unit + '.listening'):
        raise ValueError('Invalid unit name ' + source.name)
    section = 'listening' if source.stem.endswith('.listening') else 'papers'
    if not any(unit in readers[section] for readers in levels.values()):
        raise ValueError(f'{source.name} has no matching reader on the N5–N1 level pages')
    page = SITE / section / (unit + '.html')
    before = page.read_bytes().decode()
    identifiers = validate(pack, source, before)
    return pack, page, before, identifiers


def install(write=False, report=False, pin=False):
    if pin:
        hosted.pin_notes()
    edits = {}
    checked = {}
    levels = catalog()
    paths = {Path(__file__).resolve(), NOTES / 'reader.css', NOTES / 'reader.js',
             Path(__file__).with_name('test_explanations.cjs').resolve(),
             Path(__file__).with_name('explanations.md').resolve(),
             Path(__file__).with_name('web_assets.py').resolve(),
             Path(__file__).with_name('explanation_progress.py').resolve(),
             Path(hosted.__file__).resolve()}
    for name in sorted(hosted.records()):
        if not name.startswith(hosted.NOTES):
            continue
        path = Path(name)
        pack, page, before, identifiers = check_file(hosted.asset_file(name), levels)
        checked[path.stem] = set(pack['questions'])
        scored = len(identifiers & checked[path.stem])
        print(path.stem, f'{scored}/{len(identifiers)} questions and {len(pack["questions"]) - scored} examples')
        after = attach(before, path)
        if after != before:
            edits[page] = after
    if not write and edits:
        raise ValueError('Run explanations.py --write to update ' + ', '.join(p.name for p in edits))
    if write:
        if pin:
            hosted.LOCK.write_text(json.dumps(hosted.records(), indent=2, sort_keys=True) + '\n', encoding='utf8')
            paths.add(hosted.LOCK)
        for page, content in edits.items():
            page.write_bytes(content.encode())
        update_records(paths | set(edits))
    if report:
        coverage(checked, levels)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true', help='Install the notes and refresh the package inventory')
    parser.add_argument('--coverage', action='store_true', help='Report completion against the full reader catalog')
    parser.add_argument('--pin', action='store_true', help='Read published notes from the asset checkout origin/main')
    parser.add_argument('--check-file', type=Path, help='Validate a candidate JSON file before publishing it')
    args = parser.parse_args()
    if args.check_file:
        if args.pin or args.write or args.coverage:
            parser.error('--check-file runs by itself')
        if args.check_file.suffix != '.json':
            parser.error('Expected an explanation JSON file')
        pack, page, _, ids = check_file(args.check_file, catalog())
        done = pack['questions'].keys()
        print(f'{args.check_file.name} verified {len(ids & done)}/{len(ids)} questions and {len(done - ids)} examples')
        raise SystemExit(0)
    if args.pin and not args.write:
        parser.error('--pin requires --write')
    install(args.write, args.coverage, args.pin)
