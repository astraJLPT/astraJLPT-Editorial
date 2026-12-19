"""Listening sessions have sitting IDs even when the old written URLs are aliases."""
from functools import lru_cache
import json
from pathlib import Path

KEYS = Path(__file__).resolve().parents[1] / 'web-src/listening-keys.json'
STANDALONE = {f'N{n}_{date}' for n in (1, 2, 3) for date in ('07_2011', '12_2016')}


@lru_cache(maxsize=1)
def sessions_by_id():
    return json.loads(KEYS.read_bytes())


def listening_link(unit, *, catalog=False, button=False):
    if unit in STANDALONE or unit not in sessions_by_id():
        return ''
    style = 'start-link ' if catalog else 'grade-button ' if button else ''
    return f'<a class="{style}listening-link" href="../listening/{unit}.html">Listening →</a>'


def unmatched_links(level):
    links = []
    for unit in sorted(STANDALONE):
        if unit.startswith(level + '_'):
            _, month, year = unit.split('_')
            when = ('July' if month == '07' else 'December') + ' ' + year
            links.append(f'<a href="../listening/{unit}.html">{when} →</a>')
    if not links:
        return ''
    return ('<section class="historical listening-only"><h2>Listening only</h2><p>' +
            ' · '.join(links) + '</p></section>')
