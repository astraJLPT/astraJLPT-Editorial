"""Refresh only the progress block of the AI handoff from validated and pinned JSON."""
import argparse
from collections import Counter
import json
import re

from bs4 import BeautifulSoup

from explanations import ROOT, SITE, catalog, read_page_data, unique, validate
import hosted_assets as hosted
from listening_catalog import PDF_ONLY, sessions_by_id

START = '<!-- BEGIN READER PROGRESS -->'
END = '<!-- END READER PROGRESS -->'
HANDOFF = hosted.CHECKOUT / 'explanations/explaintions.md'


def by_date(unit):
    _, kind, year, *_ = unit.split('_')
    return int(unit.split('_')[-1]), kind, year


def snapshot():
    levels, keys = catalog(), sessions_by_id()
    packs = {}
    revisions = set()
    for name, record in hosted.records().items():
        if not name.startswith(hosted.NOTES):
            continue
        raw = hosted.asset_file(name).read_bytes()
        note = json.loads(raw, object_pairs_hook=unique)
        unit = note['unit']
        section = 'listening' if name.endswith('.listening.json') else 'papers'
        suffix = '.listening.json' if section == 'listening' else '.json'
        if name != hosted.NOTES + unit + suffix or unit not in levels[unit[:2]][section]:
            raise ValueError('Not a live reader: ' + name)
        page = SITE / section / (unit + '.html')
        markup = page.read_text('utf8')
        validate(note, page, markup)
        if f'data-notes="{hosted.url(name)}"' not in markup:
            raise ValueError('Stale explanation URL: ' + unit)
        packs[section, unit] = note
        revisions.add(record['revision'])

    rows, flags, lines = [], [], []
    summary = ['| Level | Written papers | Scored questions | Examples | Listening sessions | Listening responses | All linked reader sections on a written card |',
               '|---|---:|---:|---:|---:|---:|---:|']
    total = Counter()
    for level, data in levels.items():
        counts = Counter()
        rows += ['', '#### ' + level, '',
                 '| Reader ID | Written questions | Examples | Listening responses | First missing written ID | First missing listening ID |',
                 '|---|---:|---:|---:|---|---|']
        for unit in sorted(data['papers'] | data['listening'], key=by_date):
            w, a = packs.get(('papers', unit), {}), packs.get(('listening', unit), {})
            ww, aa = w.get('questions', {}), a.get('questions', {})
            written, listen, examples, first_w, first_a = ['—'] * 5
            written_done = audio_done = False
            if unit in data['papers']:
                text = (SITE/'papers'/(unit + '.html')).read_text('utf8')
                ids = {q['id'] for q in read_page_data(text)['questions']}
                doc = json.loads((ROOT/'editorial-json'/level/unit/('editorial_'+unit+'.json')).read_bytes())
                ordered = [i['id'] for s in doc['sections'] for i in s['items']
                           if i['id'] in ids or (i.get('type') == 'example' and f'id="{i["id"]}"' in text)]
                assert ids <= set(ordered) and set(ww) <= set(ordered)
                extra = set(ordered) - ids
                missing = [k for k in ordered if k not in ww]
                written_done = bool(ids) and not missing
                covered, worked = len(ids & ww.keys()), len(extra & ww.keys())
                written = f'{covered}/{len(ids)}'
                if ww:
                    written = f'[{written}](./{unit}.json)'
                examples = f'{worked}/{len(extra)}' if extra else '—'
                first_w = f'`{missing[0]}`' if missing else 'Done'
                counts.update(w=1, wd=int(written_done), q=len(ids), qd=covered, e=len(extra), ed=worked)
            if unit in data['listening']:
                size = sum(map(len, keys[unit]))
                listen = f'{len(aa)}/{size}'
                if aa:
                    listen = f'[{listen}](./{unit}.listening.json)'
                audio_done = len(aa) == size
                if audio_done:
                    first_a = 'Done'
                else:
                    html = (SITE/'listening'/(unit+'.html')).read_text('utf8')
                    fields = re.findall(r'<fieldset\b[^>]*?\bid="(listen-[\d-]+)"', html)
                    if len(fields) != size:
                        fields = [f['id'] for f in BeautifulSoup(html, 'html.parser').select('fieldset.listen-choices')]
                    assert len(fields) == size and set(aa) <= set(fields), unit
                    first_a = '`' + next(k for k in fields if k not in aa) + '`'
                counts.update(a=1, ad=int(audio_done), r=size, rd=len(aa),
                              standalone=int(unit not in data['papers']), partial=int(bool(aa) and not audio_done))
            elif unit in PDF_ONLY:
                listen = 'PDF only'
                first_a = 'No online audio'
            if written_done and (unit not in data['listening'] or audio_done):
                counts.update(whole=1)
            for pack, suffix in [(w,''), (a,'.listening')]:
                if not pack:
                    continue
                choices = [c for n in pack['questions'].values() for c in n['choices']]
                counts.update(options=len(choices), entries=len(pack['dictionary']),
                              unscored=sum(n.get('unscored') is True for n in pack['questions'].values()),
                              unavailable=sum('[Unavailable' in sense[1] for word in pack['dictionary'].values()
                                              for sense in word['senses']),
                              links=sum(len(n.get('links', [])) for n in pack['questions'].values()),
                              excerpts=sum(len(c.get('evidence', [])) for c in choices))
                issues = [qid for qid,n in pack['questions'].items() if n.get('discrepancy') or re.search(r'key (?:conflict|discrepancy)', n.get('source', ''), re.I)]
                if issues:
                    flags.append(f'- [{unit}{suffix}](./{unit}{suffix}.json) — ' + ', '.join(f'`{q}`' for q in issues))
            rows.append(f'| `{unit}` | {written} | {examples} | {listen} | {first_w} | {first_a} |')
        total.update(counts)
        summary.append(summary_row(level, counts))
    summary.append(summary_row('**Total**', total))
    t = total
    lines += [START, '', '## Saved progress', '',
              f"**{t['wd']} of {t['w']} written papers** have explanations for every served question and example. "
              f"Online listening has **{t['ad']} complete out of {t['a']} sessions**, with {t['partial']} partially covered. "
              f"**{t['whole']} of {t['w']} paper cards** have every available interactive section covered.",
              '', *summary, '',
              f"Remaining work includes {t['w']-t['wd']} written papers, {t['q']-t['qd']:,} scored written questions, "
              f"{t['e']-t['ed']} worked examples and {t['r']-t['rd']:,} listening responses. "
              f"{t['a']-t['standalone']} online listening sessions have a corresponding written card and "
              f"{t['standalone']} have separate Listening only links. A dash means no such item is served.",
              '',
              f"The **{len(packs)} pinned JSON files** contain {t['options']:,} individual choice analyses, "
              f"{t['entries']:,} contextual dictionary records, {t['links']:,} grammar reference links and "
              f"{t['excerpts']:,} reading or listening evidence rows. Counts include repeated citations and senses used by different papers. "
              f"{t['unavailable']:,} dictionary source fields contain an explicit unavailable marker. "
              'Completion measures question coverage. It does not imply an independent official answer grid exists or that unavailable sources were verified.',
              *(['', f"Listening coverage includes {t['unscored']} unscored "
                 f"{'item' if t['unscored'] == 1 else 'items'} with audio explanations. "
                 'These notes describe the recorded evidence and leave the numbered choices ungraded.']
                if t['unscored'] else []),
              '', '### Questions with explicit discrepancy notes', '',
              *(flags or ['No discrepancy flags in the current files.']), '',
              'Read each flag in its own JSON before editing. Some concern interpretation or printing. Preserve the distinction between the site’s scoring key and an independently justified answer.',
              '', '### Checklist by level and sitting', '',
              'The fractions count explained items over available items. Click a fraction to open its JSON. The first missing ID follows the order in the original paper, including worked examples. Listening IDs give the problem, question and subquestion. A completely blank exam starts with its first listed ID.',
              *rows, '', '### Data revisions used for this snapshot', '',
              *[f'- [`{rev[:12]}`](https://github.com/astraJLPT/astraJLPT-Assets/commit/{rev})' for rev in sorted(revisions)],
              '', END]
    return '\n'.join(lines)


def summary_row(label, c):
    return '| ' + label + ' | ' + ' | '.join(
        f'{c[num]:,}/{c[den]:,}' if c[den] else '—'
        for num, den in [('wd','w'),('qd','q'),('ed','e'),('ad','a'),('rd','r'),('whole','w')]) + ' |'


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true', help='Replace only the marked progress table in the asset checkout')
    args = parser.parse_args()
    old = HANDOFF.read_text('utf8')
    if old.count(START) != 1 or old.count(END) != 1 or old.index(END) < old.index(START):
        parser.error('Expected exactly one marked progress block')
    new = old.split(START)[0] + snapshot() + old.split(END)[1]
    if old != new and not args.write:
        parser.error('Progress changed. Run with --write and review the handoff.')
    if old != new:
        HANDOFF.write_text(new, encoding='utf8')
    print('Verified', HANDOFF)
