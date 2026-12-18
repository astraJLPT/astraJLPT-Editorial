"""Restored images live in the repository and retain their identity across the reader."""
from pathlib import Path
import json
import re
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import quote

from bs4 import BeautifulSoup
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'pdf-render/web-tools'), str(ROOT / 'pdf-render/tools')]
import package_paths
import review_sources
import review_ui
import source_links

UNIT = 'N3_12_2026'
ROW = dict(unit=UNIT, level='N3', catalog_level='N3', sitting='December 2026', public_class='restored')
FOLDER = Path('additional-assets/principals') / UNIT
REPO = 'https://github.com/astraJLPT/astraJLPT-Editorial'
LANDING = f'{REPO}/tree/main/{FOLDER.as_posix()}'


def image_url(asset):
    return f'{REPO}/blob/main/{FOLDER.as_posix()}/' + quote(Path(asset['path']).name)


class NativePrincipals(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(source_links, 'ROOT', self.root))
        self.enterContext(patch.object(package_paths, 'ROOT', self.root))
        self.enterContext(patch.object(package_paths, 'BASE', self.root))
        self.mapping = {}
        self.enterContext(patch.object(package_paths, 'mappings', return_value=self.mapping))
        self.site = self.root / 'astraJLPT'
        self.assets = []
        self.witnesses = []
        for n, (ext, label) in enumerate([('jpg', 'Vocabulary & grammar'), ('webp', 'Reading')], 1):
            name = f'assets/principals/{UNIT}/member {n}.{ext}'
            path = self.root / FOLDER / Path(name).name
            self.mapping['astraJLPT/' + name] = path.relative_to(self.root).as_posix()
            path.parent.mkdir(parents=True, exist_ok=True)
            Image.new('RGB', (4, 4), (100 * n, 0, 0)).save(path)
            digest = package_paths.digest_file(path)
            role = f'hujiang_{n}'
            self.assets.append(dict(role=role, label=label, path=name, bytes=path.stat().st_size, sha256=digest))
            self.witnesses.append(dict(witness_id=role, principal=dict(path=f'src/{n}.{ext}', sha256=digest),
                                       written_body_physical_pages=[], locator=label))
        self.bindings = {UNIT: self.assets}
        (self.root / 'contracts').mkdir()
        (self.root / 'contracts/principal-assets.json').write_text(json.dumps(self.bindings), 'utf8')
        self.model = dict(unit=UNIT, input=dict(source_set_members=self.witnesses), document=dict(sections=[]))

    def bundle(self):
        return review_sources.bundle(self.model, None, None, package_paths.digest_file)

    def test_catalog_and_reader_open_github_without_a_deployed_gallery(self):
        with patch.object(source_links, 'installed_principals', return_value=self.bindings), \
             patch.object(source_links, 'source_row', return_value=ROW):
            reader = source_links.paper_navigation(UNIT, ROW)
        for markup in (source_links.launch_links(ROW, self.bindings), reader):
            source, = [a for a in BeautifulSoup(markup, 'html.parser').select('a') if 'principal' in a.text]
            self.assertEqual(source['href'], LANDING)
            self.assertIn('GitHub', source.text)
        pages = {}
        source_links.source_pages([ROW], self.bindings, {}, lambda title, body, *a, **kw: body, pages.__setitem__)
        self.assertEqual(pages, {})
        with self.assertRaises(ValueError):
            source_links.principal_target(dict(ROW, public_class='base'), self.bindings)

    def test_difference_and_evidence_link_to_their_own_images(self):
        self.witnesses.reverse()  # A display position is not an identity.
        links = self.bundle()
        self.assertEqual(links['default'], LANDING)
        first, second = self.assets
        citation = dict(witness_id=second['role'], sha256=second['sha256'], locator='Reading, line 2')
        evidence = dict(sha256=first['sha256'], url='https://example.org/archive', locator='Q3')
        row = dict(difference_id='D1', principal=citation, evidence=[evidence])

        def render():
            markup, _ = review_ui.registers(self.model, {'principal_differences': [row]}, links['default'], str, links)
            return BeautifulSoup(markup, 'html.parser').select('.review-record a')

        self.assertEqual([a['href'] for a in render()], [image_url(second), image_url(first)])
        for change in [dict(witness_id='missing'), dict(sha256=first['sha256']), dict(locator=''),
                       dict(physical_pages=[1]), dict(path='src/1.jpg')]:
            with self.subTest(change=change), patch.dict(citation, change), self.assertRaises(ValueError):
                render()
        with patch.dict(evidence, physical_pages=[1]), self.assertRaises(ValueError):
            render()

    def test_ambiguous_or_unbound_images_are_rejected(self):
        first, second = self.assets
        for change in [dict(role=second['role']), dict(path=second['path']), dict(sha256=second['sha256']),
                       dict(path='assets/other.jpg'), dict(bytes=1), dict(label='')]:
            with self.subTest(change=change), patch.dict(first, change), self.assertRaises(ValueError):
                source_links.principal_target(ROW, self.bindings)
        for change in [dict(witness_id=second['role']), dict(written_body_physical_pages=[2]), dict(locator=''),
                       dict(principal=dict(path='src/1.jpg', sha256=second['sha256']))]:
            with self.subTest(change=change), patch.dict(self.witnesses[0], change), self.assertRaises(ValueError):
                self.bundle()
        (self.root / FOLDER / Path(first['path']).name).write_bytes(b'x' * first['bytes'])
        with self.assertRaises(ValueError):
            self.bundle()

    def test_stale_mapping_or_duplicate_site_copy_is_rejected(self):
        row = self.assets[0]
        logical = 'astraJLPT/' + row['path']
        with patch.dict(self.mapping, {logical: logical}), self.assertRaises(ValueError):
            self.bundle()
        target = self.site / row['path']
        target.parent.mkdir(parents=True)
        target.write_bytes((self.root / self.mapping[logical]).read_bytes())
        with self.assertRaises(ValueError):
            self.bundle()


class InstalledImageSet(unittest.TestCase):
    def test_repository_index_and_installed_citations_match_originals(self):
        assets = source_links.installed_principals()[UNIT]
        members = json.loads((ROOT / 'editorial-json/private/N3' / UNIT /
                              f'principal_source_set_{UNIT}.json').read_bytes())['members']
        directory = ROOT / FOLDER
        index = (directory / 'README.md').read_text('utf8')
        self.assertIn('Hujiang', index)
        self.assertIn('reconstruction', index)
        names = [Path(a['path']).name for a in assets]
        self.assertEqual(re.findall(r'\]\(([^()]+\.jpg)\)', index), names)
        self.assertEqual({p.name for p in directory.glob('*.jpg')}, set(names))
        self.assertEqual(len(names), 25)
        site = ROOT / 'astraJLPT'
        self.assertFalse((site / 'sources' / f'{UNIT}.html').exists())
        self.assertFalse((site / 'assets/principals' / UNIT).exists())
        for member, asset in zip(members, assets, strict=True):
            path = directory / Path(asset['path']).name
            self.assertEqual(package_paths.resource(member['principal']['path']), path)
            self.assertEqual(member['witness_id'], asset['role'])
            self.assertEqual(member['principal']['sha256'], package_paths.digest_file(path))
        for path in ('levels/N3.html', f'papers/{UNIT}.html', f'reviews/{UNIT}.html'):
            markup = (site / path).read_text('utf8')
            self.assertIn(f'href="{LANDING}"', markup)
            self.assertNotIn(f'../assets/principals/{UNIT}/', markup)
        review = BeautifulSoup(markup, 'html.parser')
        by_hash = {a['sha256']: image_url(a) for a in assets}
        for kind in ('principal_differences', 'unresolved_cases'):
            rows = ROOT / 'editorial-json/N3' / UNIT / f'{kind}_{UNIT}.jsonl'
            for row in map(json.loads, rows.read_bytes().splitlines()):
                record = review.find(id=kind + '-' + (row.get('case_id') or row['difference_id']))
                expected = [by_hash[row['principal']['sha256']] if 'principal' in row else LANDING]
                expected.extend(by_hash[e['sha256']] for e in row.get('evidence', [])
                                if e.get('sha256') in by_hash and e.get('availability') != 'reference_only')
                self.assertEqual([a['href'] for a in record.select('a[href]') if FOLDER.as_posix() in a['href']],
                                 expected)


if __name__ == '__main__':
    unittest.main()
