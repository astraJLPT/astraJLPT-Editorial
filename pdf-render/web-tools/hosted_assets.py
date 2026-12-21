"""Resolve only reviewed files from the published astraJLPT-Assets Git revisions."""
import hashlib
import json
import os
import re
import subprocess
from contextlib import ExitStack, contextmanager
from functools import lru_cache
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
CHECKOUT = Path(os.environ.get('ASTRAJLPT_ASSETS', ROOT.parent / 'astraJLPT-Assets')).resolve()
LOCK = ROOT / 'pdf-render/contracts/hosted-assets.json'
CACHE = ROOT / 'pdf-render/work/hosted-assets'
BASE = 'https://raw.githubusercontent.com/astraJLPT/astraJLPT-Assets/'
NOTES = 'assets/explanations/'
# Match resource attributes, embedded paper metadata and clipboard image links.
# Other principal files are repository sources and keep their own links.
LINK = re.compile(
    r'(?<=["\'])(?:https://astrajlpt\.github\.io/astraJLPT-Editorial/|(?:\.\./)*)'
    r'(assets/(?:covers|illustrations|(?:listening|llm)-figures|(?:listening-)?pdfs(?:-norubi)?|principals)'
    r'/[\w.-]+)(?=["\'#?])')


@lru_cache(maxsize=1)
def records():
    data = json.loads(LOCK.read_bytes())
    for name, entry in data.items():
        if (not re.fullmatch(r'assets/[a-z-]+/[\w-][\w.-]*', name)
                or not re.fullmatch('[0-9a-f]{40}', entry['revision'])
                or not re.fullmatch('[0-9a-f]{64}', entry['sha256']) or entry['bytes'] <= 0):
            raise ValueError('Invalid hosted file record for ' + name)
    return data


def url(name):
    return BASE + records()[name]['revision'] + '/' + name.removeprefix('assets/')


def logical(link):
    """Return a logical name only for an exact URL in the lock, allowing page anchors."""
    link = link.partition('#')[0]
    if not link.startswith(BASE):
        return None
    name = 'assets/' + link[len(BASE):].partition('/')[2]
    if name not in records() or url(name) != link:
        raise ValueError('Unknown or stale published resource: ' + link)
    return name


def rewrite(markup):
    def replace(match):
        return url(match[1]) if match[1] in records() else match[0]
    return LINK.sub(replace, markup)


def check(raw, name):
    record = records()[name]
    if len(raw) != record['bytes'] or hashlib.sha256(raw).hexdigest() != record['sha256']:
        raise ValueError('Content differs from the pinned release: ' + name)


def asset_file(name):
    """Use a sibling checkout for full builds. Cache individual downloads for sparse builds."""
    record = records()[name]
    relative = name.removeprefix('assets/')
    path = CHECKOUT / relative
    if not path.is_file():
        path = CACHE / record['revision'] / relative
        if not path.is_file():
            with urlopen(url(name), timeout=90) as response:
                raw = response.read(record['bytes'] + 1)
            check(raw, name)
            path.parent.mkdir(parents=True, exist_ok=True)
            with NamedTemporaryFile(dir=path.parent, delete=False) as temp:
                temp.write(raw)
            os.replace(temp.name, path)
            return path
    check(path.read_bytes(), name)
    return path


def pin_notes():
    """Stage changes from the companion repository's fetched origin/main in memory."""
    def git(*args):
        return subprocess.check_output(['git', '-C', CHECKOUT, *args])
    revision = git('rev-parse', 'origin/main').decode().strip()
    remote = git('ls-tree', '-r', revision, '--', 'explanations').decode().splitlines()
    published = set()
    for line in remote:
        mode, kind, blob, path = line.split()
        if path == 'explanations/explaintions.md' and mode == '100644' and kind == 'blob':
            continue  # Human handoff, never a reader payload.
        if (mode != '100644' or kind != 'blob'
                or not re.fullmatch(r'explanations/N[1-5]_[A-Za-z0-9_]+(?:\.listening)?\.json', path)):
            raise ValueError('Unexpected explanation file: ' + path)
        name = 'assets/' + path
        published.add(name)
        raw = (CHECKOUT / path).read_bytes()
        digest = hashlib.sha256(raw).hexdigest()
        if hashlib.sha1(f'blob {len(raw)}\0'.encode() + raw).hexdigest() != blob:
            raise ValueError('Publish the edited explanation before pinning it: ' + path)
        if records().get(name, {}).get('sha256') != digest:
            records()[name] = dict(revision=revision, sha256=digest, bytes=len(raw))
    missing = {name for name in records() if name.startswith(NOTES)} - published
    if missing:
        raise ValueError('Missing published explanations: ' + str(sorted(missing)))


@contextmanager
def native_sources(units):
    """Give the sealed renderer its original source paths during a selected build."""
    from unit_identity import canonical_unit
    bindings = json.loads(LOCK.with_name('principal-assets.json').read_bytes())
    names = {row['path'] for unit in units for row in bindings[canonical_unit(unit)]}
    with ExitStack() as cleanup:
        for name in sorted(names & records().keys()):
            path = ROOT / 'astraJLPT' / name
            if path.exists():
                check(path.read_bytes(), name)
                continue
            source = asset_file(name)
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open('xb') as output:
                cleanup.callback(path.unlink, missing_ok=True)
                output.write(source.read_bytes())
        yield
