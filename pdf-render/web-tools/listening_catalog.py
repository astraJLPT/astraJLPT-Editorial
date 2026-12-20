"""Listening sessions have sitting IDs even when the old written URLs are aliases."""
from functools import lru_cache
import json
from pathlib import Path

KEYS = Path(__file__).resolve().parents[1] / 'web-src/listening-keys.json'
STANDALONE = {f'N{n}_{date}' for n in (1, 2, 3) for date in ('07_2011', '12_2016')}
PDF_ONLY = {'N1_07_2025'}
PDF_FOLDERS = {'show': 'assets/listening-pdfs', 'hide': 'assets/listening-pdfs-norubi'}


@lru_cache(maxsize=1)
def sessions_by_id():
    return json.loads(KEYS.read_bytes())


def pdf_link(unit, *, catalog=False, named=False):
    """Keep the two editions usable on file URLs and without JavaScript."""
    style = 'start-link ' if catalog else ''
    links = []
    for mode, folder in PDF_FOLDERS.items():
        attr = f'data-rubi-only="{mode}"'
        # The locale binder translates a[data-rubi-only] to the bare "PDF".
        # Keep the listening label distinct beside the written paper's PDF.
        link = (f'<a class="{style}listen-pdf" href="../{folder}/{unit}.pdf" '
                f'target="_blank" rel="noopener"')
        if named:
            links.append(f'<span {attr}>{link}>Listening PDF ↗</a></span>')
        else:
            links.append(f'{link} {attr}>PDF ↗</a>')
    return ''.join(links)


def listening_link(unit, *, catalog=False, button=False):
    if unit in PDF_ONLY and not button:
        return pdf_link(unit, catalog=catalog, named=True)
    if unit in STANDALONE or unit not in sessions_by_id():
        return ''
    style = 'start-link ' if catalog else 'grade-button ' if button else ''
    link = f'<a class="{style}listening-link" href="../listening/{unit}.html">Listening →</a>'
    return link + (pdf_link(unit, catalog=True, named=True) if catalog else '')


def unmatched_links(level):
    links = []
    for unit in sorted(STANDALONE):
        if unit.startswith(level + '_'):
            _, month, year = unit.split('_')
            when = ('July' if month == '07' else 'December') + ' ' + year
            links.append(f'<span><a href="../listening/{unit}.html">{when} →</a> '
                         + pdf_link(unit) + '</span>')
    if not links:
        return ''
    return ('<section class="historical listening-only"><h2>Listening only</h2>'
            '<p class="paper-launch-links">' + ''.join(links) + '</p></section>')
