"""Regression checks for independent status, authority, evidence and implementation."""
from pathlib import Path
import json
import sys
import unittest
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'pdf-render/tools'), str(ROOT / 'pdf-render/web-tools')]
from review_contract import check_snapshot, check_unit, validate_case
from review_ui import decision


class ReviewContract(unittest.TestCase):
    def setUp(self):
        self.review = dict(resolution_authority=None, owner_review='kept_open',
                           implementation_approval='batch', proposed_by='codex',
                           note='The owner requested another review of the endpoint.')
        self.row = dict(status='provisional_fix', confidence='high', before=None,
                        remaining_uncertainty='The underline endpoint is uncertain.', review=self.review)

    def test_batch_permission_does_not_settle_a_fix(self):
        validate_case(self.row)
        with self.assertRaisesRegex(ValueError, 'authority'):
            validate_case(self.row | dict(status='resolved'))
        with self.assertRaisesRegex(ValueError, 'open case'):
            validate_case(self.row | dict(review=self.review | dict(resolution_authority='owner_decided')))
        del self.row['before']
        with self.assertRaisesRegex(ValueError, 'before'):
            validate_case(self.row)

    def test_personal_and_delegated_settlement(self):
        row = self.row | dict(status='resolved', confidence='low')
        for who, reviewer, attribution in [('owner_approved', 'individual', 'proposed_by'),
                                          ('delegated_verification', 'undocumented', 'verified_by')]:
            with self.subTest(authority=who):
                review = dict(resolution_authority=who, owner_review=reviewer, note='Scoped choice.')
                with self.assertRaises(ValueError):
                    validate_case(row | dict(review=review))
                review[attribution] = 'codex'
                validate_case(row | dict(review=review))
                with self.assertRaises(ValueError):
                    validate_case(row | dict(review=review | dict(owner_review='kept_open')))

    def test_current_value_is_typed_and_scoped(self):
        items = {'q1': {'options': ['1', {'html': '守ること'}]}}
        row = dict(item_id='q1', field='/options/1/html', current_value='守ること')
        check_snapshot(items, row)
        with self.assertRaisesRegex(ValueError, 'stale current_value'):
            check_snapshot(items, row | dict(current_value='まもること'))
        with self.assertRaisesRegex(ValueError, 'stale current_value'):
            check_snapshot(items, row | dict(field='/options/0', current_value=1))

    def test_principal_history_shows_disposition_and_rationale(self):
        unit = 'N3_07_2022'
        path = ROOT / 'editorial-json/N3' / unit / f'principal_differences_{unit}.jsonl'
        row = next(r for r in map(json.loads, path.read_text('utf-8-sig').splitlines())
                   if r['difference_id'] == unit + '-PD-021')
        entry, = row['history']
        rid = 'principal_differences-' + row['difference_id']
        installed = (ROOT / 'astraJLPT/reviews' / (unit + '.html')).read_text('utf8')
        for markup in (decision(row, 'difference', rid, []) + '</div>', installed):
            history = BeautifulSoup(markup, 'html.parser').find(id=rid).select_one('.case-history li')
            self.assertIn(entry['date'], history.text)
            self.assertIn('Supported repair', history.text)
            self.assertIn(entry['rationale'], history.text)

    def test_published_registers(self):
        # Includes identical ID strings in different registers and one-to-many links.
        for unit in ('N5_07_2025', 'N2_12_2024', 'N2_12_2026', 'N1_12_2026'):
            with self.subTest(unit=unit):
                counts = check_unit(ROOT, unit)
                self.assertEqual(counts['total'], counts['open'] + counts['resolved'])
                self.assertEqual(counts['open'], counts['provisional_fix'] + counts['unresolved'])
