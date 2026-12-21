"""The listening reader supplies the reviewed choices, readings, figures and keys."""
from dataclasses import dataclass, field
from functools import cache
import json
import re

from bs4 import BeautifulSoup

from listening import SITE, SRC, require, rubi_html
from listening_catalog import PDF_ONLY, sessions_by_id

DATA = SRC / 'listening-pdf'
EXAMPLES = json.loads((DATA / 'examples.json').read_bytes())
VARIANTS = json.loads((DATA / 'print-variants.json').read_bytes())
# The scan has drawings where the EPUB describes them in words. Coordinates
# are upright PDF points, page indices count the cover from zero.
N3_SCAN = 'N3_12_2023'
SCAN_FIGURES = {
    '1-1': (N3_SCAN, 2, (85, 96, 492, 416)),
    '1-4': (N3_SCAN, 3, (91, 456, 505, 781)),
    '4-0': (N3_SCAN, 10, (82, 213, 490, 535)),
}
# Text equivalents of the four numbered panels are useful in the HTML
# reader. On paper, print the numbered figure itself, as in N1 Dec 2025.
NUMBERED = {
    'N1_07_2012': (1, 3, 6), 'N1_12_2018': (1,), 'N1_12_2025': (2,),
    'N2_07_2012': (3,), 'N2_07_2014': (4,), 'N2_07_2021': (2,),
    'N2_12_2012': (4,), 'N2_12_2018': (1,), 'N2_12_2021': (5,),
    'N2_12_2022': (2,), 'N2_12_2025': (2,),
    'N3_12_2019': (1, 3, 6), 'N3_12_2023': (4,),
}


@dataclass
class Paper:
    unit: str
    keys: list
    choices: dict = field(default_factory=dict)
    figures: dict = field(default_factory=dict)
    notes: dict = field(default_factory=dict)

    @property
    def level(self):
        return self.unit[:2]

    @property
    def paired(self):
        return len(self.keys[4]) - 1 if self.level != 'N3' else None


def from_reader(unit):
    content = (SITE / 'listening' / (unit + '.html')).read_text('utf8')
    main = content.split('<main id="content" class="listen-paper">')[1].split('</main>')[0]
    # Transcripts and the optional self-check must never enter the question pages.
    page = BeautifulSoup(re.sub(r'<details .*?</details>', '', main, flags=re.S), 'html.parser')
    for ruby in page.select('ruby'):
        reading = ruby.rt.extract().get_text()
        ruby.replace_with(f'[{ruby.get_text()}|{reading}]')
    paper = Paper(unit, sessions_by_id()[unit])
    overrides = VARIANTS.get(unit, {}).copy()
    answers = [''] * 5
    for article in page.select('article'):
        key = article['id'].removeprefix('listen-')
        section, number = map(int, key.split('-'))
        image = article.find('figure') or article.find('img')
        if unit == N3_SCAN and key in SCAN_FIGURES:
            paper.figures[key] = SCAN_FIGURES[key]
        elif image:
            import hosted_assets as hosted
            source = image.get('data-src') or image['src']
            path = hosted.logical(source) or source.removeprefix('../')
            require(path.startswith('assets/listening-figures/'), f'Unexpected figure: {path}')
            paper.figures[key] = hosted.asset_file(path)
        note = article.find('p', recursive=False)
        if note and key not in paper.figures:
            paper.notes[key] = note.get_text()
        rows = article.select('fieldset')
        for part, row in enumerate(rows, 1):
            answers[section - 1] += row.get('data-answer', '?')
            options = row.select('.option-text')
            if section == 1 and number in NUMBERED.get(unit, ()):
                require(key in paper.figures, f'Missing numbered picture: {unit} {key}')
                continue
            if options:
                label = key + (f'-{part}' if len(rows) == 2 else '')
                paper.choices[label] = [
                    overrides.pop(f'{label}-{i}', option.get_text().removesuffix('。'))
                    for i, option in enumerate(options, 1)]
    require(not overrides and answers == paper.keys, f'Stale keys or print variants: {unit} {overrides}')
    return paper


@cache
def read(unit):
    if unit in PDF_ONLY:
        data = json.loads((DATA / (unit + '.json')).read_bytes())
        paper = Paper(unit, data.pop('answers'), data)
    else:
        paper = from_reader(unit)
    require(len(paper.keys) == 5 and all(re.fullmatch('[1-4?]+', row) for row in paper.keys), unit)
    for key, options in paper.choices.items():
        require(len(options) == 4, f'{unit} {key} requires four choices')
        for option in options:
            rubi_html(option, (unit, key))
    for section in (1, 2):
        for number in range(1, len(paper.keys[section-1]) + 1):
            key = f'{section}-{number}'
            require(key in paper.choices or key in paper.figures, f'Missing {unit} {key}')
    return paper
