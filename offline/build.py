"""Build the four offline ZIPs from the installed reader and its companion checkouts."""
import argparse
import hashlib
import html
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
from urllib.parse import unquote, urlsplit
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'pdf-render/web-tools'))
import hosted_assets as hosted
from listening_catalog import sessions_by_id
from listening_import import MEDIA, REPO, REV

EDITORIAL = 'https://github.com/astraJLPT/astraJLPT-Editorial'
BOOKS = f'https://github.com/{REPO}/tree/{REV}/'
TRACKS = MEDIA + REV + '/'
HOSTED_URL = re.compile(re.escape(hosted.BASE) + r'[a-f0-9]{40}/[\w-]+/[\w.-]+')
MIRROR = re.compile(re.escape(EDITORIAL) + r'/(blob|tree)/main/(additional-assets/[\w./-]+)')
WORKBOOK = re.compile(r'https://www\.jlpt\.jp/samples/sample(20\d\d)/pdf/(N[1-5])(\w+\.pdf)')
LEVELS = ('N1', 'N2', 'N3')


def localize(name, text):
    # Question scripts contain HTML for the paper's clipboard export. Its URLs
    # are relative to the paper, not to assets/questions/.
    prefix = '' if '/' not in name else '../'
    text = HOSTED_URL.sub(lambda m: prefix + hosted.logical(m[0]), text)
    text = text.replace('https://astrajlpt.github.io/astraJLPT-Editorial/', prefix)
    if name == 'pdf.html':
        # Keep bookmarked viewer URLs working with the original validated file parameter.
        text = text.replace(f"'{hosted.BASE}' + file", "'assets/' + file.slice(41)")
    if name.endswith('.html'):
        # AstraPdfLink resolves scoring metadata against the site root.
        text = text.replace('"source_path":"../assets/', '"source_path":"assets/')
        text = MIRROR.sub(lambda m: prefix + m[2] + ('/index.html' if m[1] == 'tree' else ''), text)
        text = text.replace('Open GitHub principal source', 'Open principal source')
        text = WORKBOOK.sub(prefix + r'additional-assets/OfficialDownloads/\1/\2/\2\3', text)
        text = text.replace('https://www.jlpt.jp/samples/sample09.html', prefix + 'samples.html')
        text = text.replace(TRACKS, prefix)
        text = re.sub(re.escape(BOOKS) + r'(exams/N[123]/\d{4}-\d{2})', prefix + r'\1/index.html', text)
        if hosted.BASE in text or MEDIA in text or REPO in text or EDITORIAL + '/' in text:
            raise ValueError(f'Unresolved companion URL in {name}')
    return text


def index(path, title, files):
    links = ''.join(f'<li><a href="{html.escape(f)}">{html.escape(Path(f).name)}</a></li>' for f in files)
    path.write_text('<!doctype html><html lang="en"><meta charset="utf-8">'
                    '<meta name="viewport" content="width=device-width,initial-scale=1">'
                    f'<title>{html.escape(title)} · astraJLPT</title>'
                    '<style>body{font:1.1rem/2 system-ui;max-width:48rem;margin:2rem auto;'
                    'padding:0 1rem;color-scheme:light dark}h1{font-size:1.4rem}</style>'
                    f'<h1>{html.escape(title)}</h1><ul>{links}</ul></html>', encoding='utf-8')


def install_site(site):
    inventory = json.loads((ROOT / 'pdf-render/contracts/package-files.json').read_bytes())['files']
    directories = set()
    for name, record in inventory.items():
        if name.startswith('astraJLPT/'):
            relative = name.removeprefix('astraJLPT/')
        elif name.startswith(('additional-assets/principals/', 'additional-assets/OfficialDownloads/')):
            relative = name
            directories.add((site / relative).parent)
        else:
            continue
        raw = (ROOT / name).read_bytes()
        if hashlib.sha256(raw).hexdigest() != record['sha256']:
            raise ValueError('Stale package record: ' + name)
        target = site / relative
        target.parent.mkdir(exist_ok=True, parents=True)
        if target.suffix in ('.html', '.js'):
            raw = localize(relative, raw.decode()).encode()
        target.write_bytes(raw)
    for name in hosted.records():
        target = site / name
        target.parent.mkdir(exist_ok=True, parents=True)
        # asset_file verifies the size and SHA-256 against hosted-assets.json.
        shutil.copyfile(hosted.asset_file(name), target)
    for folder in directories:
        files = sorted(p.name for p in folder.iterdir() if p.suffix.lower() in ('.jpg', '.pdf'))
        index(folder / 'index.html', folder.relative_to(site / 'additional-assets').as_posix(), files)
    index(site / 'samples.html', 'Official sample questions',
          [f'assets/principals/N{n}_2009_Sample.pdf' for n in range(1, 6)])


def install_exams(site, audio):
    if subprocess.check_output(['git', '-C', audio, 'rev-parse', 'HEAD'], text=True).strip() != REV:
        raise ValueError('Check out the audiobook revision from listening_import.py')
    for unit in sessions_by_id():
        level, month, year = unit.split('_')
        date = f'{year}-{month}'
        folder = Path('exams', level, date)
        target = site / folder
        target.mkdir(parents=True)
        files = []
        for ext in ('m4a', 'epub', 'srt'):
            name = f'JLPT-{level}-{date}.{ext}'
            source = audio / folder / name
            if ext == 'm4a':
                # Check the actual bytes against the committed Git LFS pointer.
                pointer = subprocess.check_output(['git', '-C', audio, 'show', f'HEAD:{folder}/{name}'])
                if b'oid sha256:' + hashlib.sha256(source.read_bytes()).hexdigest().encode() not in pointer:
                    raise ValueError(f'Missing or corrupt audio: {name}. Run git lfs pull.')
            # Avoid a second 3 GB working copy on the Actions runner.
            try:
                (target / name).hardlink_to(source)
            except OSError:
                shutil.copyfile(source, target / name)
            files.append(name)
        index(target / 'index.html', f'{level} · {date}', files)


class Links(HTMLParser):
    def __init__(self, site, page):
        super().__init__()
        self.site, self.page = site, page

    def check(self, value, citation=False):
        url = urlsplit(value)
        if url.scheme == 'data':
            return
        if url.scheme or url.netloc:
            if citation and url.scheme in ('http', 'https'):
                return
            raise ValueError(f'Remote dependency in {self.page}: {value}')
        if not url.path:
            return
        target = (self.page.parent / unquote(url.path)).resolve()
        if url.path.startswith('/') or not target.is_relative_to(self.site) or not target.is_file():
            raise ValueError(f'Broken link in {self.page}: {value}')

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if value and key in ('src', 'href', 'data-notes', 'data-src', 'xlink:href', 'poster'):
                self.check(value, citation=tag == 'a' and key == 'href')


def check_site(site):
    for page in site.rglob('*.html'):
        parser = Links(site, page)
        parser.feed(page.read_text('utf-8'))
        parser.close()
    for css in site.rglob('*.css'):
        links = Links(site, css)
        for value in re.findall(r'''url\(["']?([^)"']+)''', css.read_text('utf-8')):
            links.check(value)


def package(folder, output):
    output.mkdir()
    groups = {'site': [], **{level: [] for level in LEVELS}}
    for path in sorted(folder.rglob('*')):
        if path.is_file():
            group = path.relative_to(folder).parts[2] if path.suffix == '.m4a' else 'site'
            groups[group].append(path)
    sums = []
    for number, (group, paths) in enumerate(groups.items(), 1):
        archive = output / f'astraJLPT-part{number}-{group}.zip'
        with ZipFile(archive, 'x') as z:
            for path in paths:
                method = ZIP_DEFLATED if path.suffix in ('.html', '.js', '.css', '.json', '.txt', '.srt') else ZIP_STORED
                z.write(path, path.relative_to(folder), compress_type=method)
        size = archive.stat().st_size
        if not paths or size >= 2**31:
            raise ValueError(f'Invalid release asset: {archive} ({size} bytes)')
        with archive.open('rb') as stream:
            digest = hashlib.file_digest(stream, 'sha256').hexdigest()
        sums.append(f'{digest}  {archive.name}\n')
        print(f'{archive.name} · {len(paths)} files · {size:,} bytes', flush=True)
    (output / 'SHA256SUMS.txt').write_text(''.join(sums), encoding='ascii')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path)
    parser.add_argument('--audio', type=Path, default=ROOT.parent / 'JLPT-Choukai-audiobook')
    args = parser.parse_args()
    folder = args.destination.resolve() / 'unpacked'
    site = folder / 'astraJLPT'
    site.mkdir(parents=True)
    install_site(site)
    install_exams(site, args.audio)
    check_site(site)
    shutil.copyfile(ROOT / 'serve.py', folder / 'serve.py')
    shutil.copyfile(ROOT / 'offline/README.md', folder / 'README.txt')
    package(folder, args.destination / 'dist')
