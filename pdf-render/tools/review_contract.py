"""Check the public registers separately from the provenance and scoring contracts."""
from collections import Counter
from datetime import date
from html import unescape
from html.parser import HTMLParser
import json

AUTHORITIES = {'owner_decided', 'owner_approved', 'delegated_verification', 'undocumented'}
REVIEW = {'individual', 'reviewed', 'kept_open', 'undocumented'}
CONFIDENCE = {'high', 'medium', 'low'}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate_case(row):
    status = row['status']
    review = row['review']
    authority = review['resolution_authority']
    owner = review['owner_review']
    require(status in {'unresolved', 'provisional_fix', 'resolved'}, 'unknown status')
    require(row['confidence'] in CONFIDENCE, 'unknown confidence')
    require(owner in REVIEW, 'unknown owner review')
    require(review.get('implementation_approval') in (None, 'batch'), 'unknown implementation approval')
    for field in ('decision_date', 'review_date'):
        if field in review:
            date.fromisoformat(review[field])
    if status == 'resolved':
        require(authority in AUTHORITIES, 'missing closure authority')
        require(owner != 'kept_open', 'closure conflicts with owner review')
    else:
        require(authority is None and 'decision_date' not in review, 'open case claims closure')
        require(row['remaining_uncertainty'].strip(), 'open case lacks remaining uncertainty')
    require((owner == 'individual') == (authority in {'owner_decided', 'owner_approved'}),
            'owner decision requires individual review')
    if status == 'provisional_fix':
        require('before' in row, 'provisional fix lacks before value')
    if authority or owner != 'undocumented' or review.get('implementation_approval'):
        require(review.get('note', '').strip(), 'attribution lacks public explanation')
    if authority == 'owner_approved':
        require(review.get('proposed_by') == 'codex', 'missing proposal attribution')
    if authority == 'delegated_verification':
        require(review.get('verified_by') == 'codex', 'missing verifier')
    for entry in row.get('history', []):
        date.fromisoformat(entry['date'])
    if row.get('history') and 'status' in row['history'][-1]:
        require(row['history'][-1]['status'] == status, 'stale history')


def check_snapshot(items, row):
    target, pointer = row['item_id'], row['field']
    if target is None:
        require(not pointer and row['current_value'] is None, 'invalid unit gap')
        return
    # Historical listening scripts are outside the written editorial.
    if target not in items and ('-ls-' in target or target.endswith((':listening_script', ':listening_questions'))):
        return
    current = items[target]
    require(not pointer or pointer.startswith('/'), 'invalid pointer')
    for part in pointer.split('/')[1:]:
        key = part.replace('~1', '/').replace('~0', '~')
        current = current[int(key) if isinstance(current, list) else key]
    recorded = row['current_value']
    if not pointer and isinstance(recorded, dict):
        # Whole-item records can predate removal of three layout fields and addition of STAR.
        recorded = dict(recorded)
        for key in ('line', 'source_type', 'points'):
            if key not in current:
                recorded.pop(key, None)
        if 'star' in current and 'star' not in recorded:
            recorded['star'] = current['star']
    require(recorded == current, 'stale current_value')


class ReviewPage(HTMLParser):
    def __init__(self):
        super().__init__()
        self.records = {}
        self.totals = {}
        self.metric = None
        self.links = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('class') == 'review-record':
            key = attrs['id']
            require(key not in self.records, 'duplicate review anchor ' + key)
            self.records[key] = tuple(attrs.get('data-' + name) for name in
                                      ('status', 'authority', 'owner', 'batch', 'confidence'))
        if 'data-review-total' in attrs:
            self.metric = attrs['data-review-total']
        if tag == 'a' and attrs.get('href', '').startswith(('#principal_differences-', '#unresolved_cases-')):
            self.links.add(attrs['href'][1:])

    def handle_data(self, text):
        if self.metric:
            self.totals[self.metric] = int(text)
            self.metric = None


def check_unit(root, unit, site=True):
    folder = root / 'editorial-json' / unit[:2] / unit
    document = json.loads((folder / f'editorial_{unit}.json').read_bytes())
    items = {item['id']: item for section in document['sections'] for item in [section, *section['items']]}
    records = {}
    published = {}
    counts = Counter(total=0, open=0, unresolved=0, provisional_fix=0, resolved=0, difference=0)
    for kind, identity in (('unresolved_cases', 'case_id'), ('principal_differences', 'difference_id')):
        path = folder / f'{kind}_{unit}.jsonl'
        for line, text in enumerate(path.read_text('utf-8-sig').splitlines(), 1):
            if not text.strip():
                continue
            try:
                row = json.loads(text)
                key = kind + '-' + row[identity]
                require(row['unit'] == unit and key not in records, 'invalid identity')
                check_snapshot(items, row)
                review = row.get('review', {})
                if identity == 'case_id':
                    validate_case(row)
                    status = row['status']
                    confidence = row['confidence']
                    counts['total'] += 1
                    if status == 'resolved':
                        counts[review['resolution_authority']] += 1
                    else:
                        counts['open'] += 1
                else:
                    status = 'difference'
                    confidence = row['comparison_confidence']
                    require(confidence in CONFIDENCE, 'invalid comparison confidence')
                    require('resolution_authority' not in review, 'difference claims case authority')
                    for linked in row['linked_case_ids']:
                        require('unresolved_cases-' + linked in records, 'unknown case ' + linked)
                published[key] = row
                counts[status] += 1
                owner = review.get('owner_review', '')
                records[key] = (status, review.get('resolution_authority') or '',
                                'unknown' if owner == 'undocumented' else owner,
                                '1' if review.get('implementation_approval') == 'batch' else '0', confidence)
            except (IndexError, KeyError, TypeError, ValueError, AttributeError) as error:
                raise ValueError(f'{path.name}:{line} {error}') from error
    if site:
        page = ReviewPage()
        markup = (root / 'astraJLPT' / 'reviews' / (unit + '.html')).read_text('utf-8')
        page.feed(markup)
        page.close()
        require(page.records == records, 'stale review filters or record IDs')
        require(page.totals == dict(counts), 'stale review counts')
        require(page.links <= records.keys(), 'broken linked review record')
        # Compare the evidence and decision text too, including the canonical illustration links.
        from review_json import DETAIL, IMAGE_LINK, json_text
        from review_ui import link_evidence_images
        for match in DETAIL.finditer(markup):
            if not match[2].startswith('Full published record · '):
                continue
            key = unescape(match[2].split(' · ', 1)[1])
            require(key in published, 'unexpected record ' + key)
            expected = published.pop(key)
            if IMAGE_LINK.search(match[3]):
                expected = json.loads(unescape(IMAGE_LINK.sub(r'\1', link_evidence_images(json_text(expected)))))
            actual = json.loads(unescape(IMAGE_LINK.sub(r'\1', match[3])))
            require(actual == expected, 'stale published evidence ' + key)
        require(not published, 'missing full published records')
    return counts


def check_registers(root, units):
    failures = []
    for unit in units:
        try:
            check_unit(root, unit)
        except (OSError, TypeError, KeyError, ValueError) as error:
            failures.append(f'{unit} review register: {error}')
    return failures
