"""Repository verification failures and the preview URL use real local fixtures."""
from contextlib import redirect_stdout
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
spec = importlib.util.spec_from_file_location('repository_verify', ROOT / 'verify.py')
verify = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verify)


class RepositoryVerification(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        self.site = self.root / 'astraJLPT'
        self.site.mkdir()
        contracts = self.root / 'pdf-render/contracts'
        contracts.mkdir(parents=True)
        payload = b'PDF fixture'
        record = {'sha256': hashlib.sha256(payload).hexdigest()}
        installed = {}
        for index in range(402):
            name = f'astraJLPT/{index}.pdf'
            (self.root / name).write_bytes(payload)
            installed[name] = record
        (contracts / 'installed-pdfs.json').write_text(json.dumps(installed), 'utf-8')
        manifest = contracts / 'package-files.json'
        manifest.write_text(json.dumps({'files': installed}), 'utf-8')
        for name, value in [('ROOT', self.root), ('SITE', self.site), ('MANIFEST', manifest)]:
            binding = patch.object(verify, name, value)
            binding.start()
            self.addCleanup(binding.stop)

    def run_verifier(self):
        output = io.StringIO()
        with redirect_stdout(output):
            failed = verify.main()
        result = json.loads(output.getvalue())
        self.assertEqual(failed, result['result'] == 'fail')
        return result

    def test_missing_pdf_is_reported_and_verification_continues(self):
        (self.site / '0.pdf').unlink()
        (self.site / 'index.html').write_text('<a href="missing.html">Missing</a>', 'utf-8')
        result = self.run_verifier()
        self.assertIn('Changed/missing package file: astraJLPT/0.pdf', result['failures'])
        self.assertIn('Installed PDF differs: astraJLPT/0.pdf', result['failures'])
        self.assertIn('Broken site link: index.html -> missing.html', result['failures'])

    def test_changed_pdf_is_still_rejected(self):
        (self.site / '0.pdf').write_bytes(b'Changed PDF')
        self.assertIn('Installed PDF differs: astraJLPT/0.pdf', self.run_verifier()['failures'])

    def test_css_assets_must_exist_inside_the_site(self):
        styles = self.site / 'styles'
        styles.mkdir()
        (self.site / 'image one.png').write_bytes(b'Image')
        (self.root / 'outside.png').write_bytes(b'Outside image')
        for url, valid in [('../image%20one.png?v=1#image', True),
                           ('../../outside.png', False), ('../../%6futside.png', False),
                           ('missing.png', False), ('https://example.com/image.png', True),
                           ('data:image/png;base64,eA==', True), ('#mask', True)]:
            with self.subTest(url=url):
                (styles / 'test.css').write_text(f'body {{background: url("{url}")}}', 'utf-8')
                result = self.run_verifier()
                self.assertEqual(result['result'], 'pass' if valid else 'fail')
                if not valid:
                    self.assertIn('Broken CSS asset: ' + url, result['failures'])


class RepositoryPreview(unittest.TestCase):
    def test_assigned_port_url_serves_the_repository_homepage(self):
        with tempfile.TemporaryDirectory() as directory:
            process = subprocess.Popen([sys.executable, '-B', '-u', str(ROOT / 'serve.py'), '--port', '0'],
                                       cwd=directory, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                       text=True)
            try:
                url = process.stdout.readline().strip()
                self.assertEqual(urlsplit(url).hostname, '127.0.0.1')
                self.assertGreater(urlsplit(url).port, 0)
                with urlopen(url, timeout=5) as response:
                    self.assertEqual(response.status, 200)
                    self.assertEqual(response.read(), (ROOT / 'astraJLPT/index.html').read_bytes())
            finally:
                process.terminate()
                process.communicate(timeout=5)


if __name__ == '__main__':
    unittest.main()
