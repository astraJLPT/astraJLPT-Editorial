"""Check the translation boundary and the review builder without a browser."""
from pathlib import Path
import html
import json
import tempfile
import sys
import unittest

ROOT = Path(__file__).resolve().parents[2]
LOCALE = ROOT / 'astraJLPT/locale'
sys.path[:0] = [str(ROOT / 'pdf-render/web-tools'), str(ROOT / 'pdf-render/tools')]
from review_ui import registers
from locale_review import compare, read_dictionary, registry, validate


class LocaleTest(unittest.TestCase):
    def test_english_scope(self):
        en = read_dictionary(LOCALE / 'en.json')
        fixed = read_dictionary(LOCALE / 'internal/english-only.json')
        self.assertFalse(en.keys() & fixed.keys())
        self.assertFalse(any(key.startswith('review.') for key in en))
        self.assertEqual(fixed['catalog.cardArt'], '{level} hanafuda')
        for key in ('catalog.rubi', 'catalog.kanjiCoverage', 'settings.reading.rubi',
                    'reader.reviewCount', 'settings.browser.principalDifferencesAndEditorialCasesAre'):
            self.assertIn(key, fixed)
        for key in ('catalog.rubiHint', 'catalog.kanjiHint', 'catalog.restoredHint',
                    'catalog.officialMirrorHint', 'reader.review', 'catalog.cases'):
            self.assertIn(key, en)

    def test_translations(self):
        en = validate()
        self.assertEqual({key for key in en if key.startswith('language.')},
                         {'language.label', 'language.loading', 'language.loadError', 'language.useCurrent'})
        self.assertEqual(next(iter(registry())), 'en')
        for path in LOCALE.glob('*.json'):
            if path.name != 'en.json':
                with self.subTest(language=path.stem):
                    read_dictionary(path, en)

    def test_contributor_comparison(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'incoming.json'
            path.write_text(json.dumps({'catalog.choose': 'Example'}), encoding='utf-8')
            report = compare('vi', path)
            self.assertEqual(report['changed'], 1)
            self.assertEqual(report['removed'], len(read_dictionary(LOCALE / 'vi.json')) - 1)
            for invalid in ('{}', '{"catalog.choose":""}', '{"reader.reviewCount":"fixed"}',
                            '{"catalog.choose":"a","catalog.choose":"b"}', '{"catalog.chooseLevel":"missing"}',
                            '{"catalog.choose":{"html":"x"}}', '{"export.beforePreview":"reversed"}'):
                with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                    path.write_text(invalid, encoding='utf-8')
                    compare('vi', path)

    def test_optional_first_try_label(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'id.json'
            messages = read_dictionary(LOCALE / 'id.json')
            key = 'reader.firstTryShort'
            messages.pop(key)
            path.write_text(json.dumps(messages), encoding='utf-8')
            report = compare('id', path)
            self.assertEqual(report['missing'], 0)
            self.assertEqual(report['removed'], 1)
            self.assertEqual(report['changes'][key]['english'], read_dictionary(LOCALE / 'en.json')['reader.firstTry'])
            messages[key] = 'pertama {correct}'
            path.write_text(json.dumps(messages), encoding='utf-8')
            with self.assertRaisesRegex(ValueError, key):
                compare('id', path)

    def test_review_coverage_notes(self):
        fixed = read_dictionary(LOCALE / 'internal/english-only.json')
        for unit in ('N1_2002', 'N3_2000', 'N3_2002'):
            with self.subTest(unit=unit):
                markup, _ = registers({'unit': unit, 'document': {'sections': []}},
                                      {'unresolved_cases': [{'case_id': 'test'}]}, 'source.pdf', str)
                if unit == 'N3_2002':  # This paper has only a learner-facing notice.
                    self.assertNotIn('class="coverage-notice"', markup)
                else:
                    text = html.escape(fixed['review.paperNote.' + unit])
                    self.assertIn(f'<p class="coverage-notice">{text}</p>', markup)


if __name__ == '__main__':
    unittest.main()
