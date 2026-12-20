"""Read back both installed editions, including the selectable text and scoring tables."""
from collections import Counter
from pathlib import Path
import sys
import unittest

import pymupdf as pdf

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'pdf-render/web-tools'))
from listening import RUBI, SITE
from listening_catalog import PDF_FOLDERS, PDF_ONLY, sessions_by_id
from listening_paper import read


def clean(text):
    return ''.join(text.split())


def spans(page):
    for block in page.get_text('dict', flags=pdf.TEXT_INHIBIT_SPACES)['blocks']:
        for line in block.get('lines', ()):
            yield from line['spans']


class ListeningBooklets(unittest.TestCase):
    def test_installed_pairs(self):
        units = sessions_by_id().keys() | PDF_ONLY
        self.assertEqual(len(units), 95)
        for unit in sorted(units):
            paper = read(unit)
            choices = Counter(clean(RUBI.sub(r'\1', text))
                              for row in paper.choices.values() for text in row)
            for mode, folder in PDF_FOLDERS.items():
                with self.subTest(unit=unit, mode=mode), pdf.open(SITE / folder / (unit+'.pdf')) as doc:
                    n3 = paper.level == 'N3'
                    self.assertEqual(len(doc), 15 if n3 or len(paper.keys[1]) == 7 else 14)
                    self.assertEqual([e[1] for e in doc.get_toc()][1:-1],
                                     [f'問題{i}' for i in range(1, 6)])
                    self.assertIn(paper.level, doc[0].get_text())
                    self.assertEqual('もんだい' in doc[1].get_text(), mode == 'show')
                    self.assertIn('聴解正解表', doc[-1].get_text())
                    for i, key in enumerate(paper.keys):
                        top = 137 + 92*i
                        actual = doc[-1].get_text(clip=(112, top+27, 559, top+58))
                        self.assertEqual(clean(actual), key.replace('?', '－'))
                    printed = Counter()
                    images = 0
                    for index, page in enumerate(doc):
                        self.assertEqual((round(page.rect.width), round(page.rect.height)), (595, 842))
                        self.assertEqual(page.rotation, 0)
                        if index in (0, len(doc)-1):
                            continue
                        images += len(page.get_images())
                        for run in spans(page):
                            self.assertNotIn('正解表', run['text'])
                            self.assertNotRegex(run['text'], '[\x00\ufffd]')
                            if run['font'] == 'RyuminPr5-Regular' and run['size'] > 11:
                                printed[clean(run['text'])] += 1
                    self.assertEqual(images, len(paper.figures) + n3)
                    self.assertFalse(choices - printed, choices - printed)

    def test_scan_specific_material(self):
        # The July 2025 reference corrects the printed key on its last page.
        self.assertEqual(read('N1_07_2025').keys[1], '433214')
        self.assertEqual(read('N3_07_2026').keys[0][0], '?')
        with pdf.open(SITE / PDF_FOLDERS['show'] / 'N3_12_2023.pdf') as doc:
            for index in (2, 3, 10):
                self.assertEqual(len(doc[index].get_images()), 1)
        with pdf.open(SITE / PDF_FOLDERS['show'] / 'N2_07_2018.pdf') as doc:
            # The supplied replacement leaf uses a different font and spacing.
            for index in (6, 7, 8):
                rows = [run for run in spans(doc[index]) if run['font'] == 'ArialNarrow']
                self.assertEqual([r['text'] for r in rows[:4]], list('1234'))
                for run, baseline in zip(rows, (111, 139.35, 167.7, 196.05)):
                    self.assertAlmostEqual(run['origin'][1], baseline, places=2)


if __name__ == '__main__':
    unittest.main()
