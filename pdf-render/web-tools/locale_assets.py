"""Build the shared UI and prime only a remembered language, including on deep links."""
import argparse
from collections import Counter
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import re

from locale_review import OPTIONAL, registry, validate

ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / 'astraJLPT'
SOURCE = ROOT / 'pdf-render/web-src'
SCRIPTS = ('locale.js', 'theme-colors.js', 'reader-sizing.js', 'browser-memory.js',
           'practice-model.js', 'llm-export.js', 'practice-ui.js', 'question-version.js', 'app.js')
STYLES = ('interface-fonts.css', 'site.css', 'reader-options.css', 'practice.css', 'locale.css')
START = re.compile(r'<script id="locale-startup">.*?</script>', re.S)
CATALOG = re.compile(r'(<div class="theme-grid theme-catalog">)((?:<label class="theme-card [^>]+><input [^>]+><span>[^<]+</span></label>)+)(</div>)')


@lru_cache(maxsize=1)
def languages():
    entries = registry()
    for code, entry in entries.items():
        if code != 'en':
            content = (SITE / 'locale' / (code + '.json')).read_bytes()
            entry['version'] = hashlib.sha256(content).hexdigest()[:12]
    return entries


def literal(data):
    return json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')


def app_sources():
    """Keep component names available to the paper font checker in bundle order."""
    data = dict(languages=languages(), english=validate(), optional=OPTIONAL)
    messages = ('globalThis.AstraMessages = ' + literal(data) + ';').encode()
    return {'AstraMessages': messages, **{name: (SOURCE / name).read_bytes() for name in SCRIPTS}}


def bundles():
    def version(match):
        path = SITE / 'assets' / match[1].decode()
        return b'url("' + match[1] + b'?v=' + hashlib.sha256(path.read_bytes()).hexdigest()[:12].encode() + b'")'

    styles = b'\n'.join((SOURCE / s).read_bytes() for s in STYLES)
    return {'app.js': b'\n'.join(app_sources().values()),
            'site.css': re.sub(rb'url\("(fonts/[\w-]+\.woff2)"\)', version, styles)}


def prime(markup):
    """Request in parallel with CSS/JS. Never depend on storage or fetch to read a paper."""
    # The standalone PDF viewer opts in with a startup tag but has no app bundle.
    if not START.search(markup) and ('assets/app.js' not in markup or '</title>' not in markup):
        return markup
    # Upgrade existing shells without reserializing settings or paper content.
    markup = CATALOG.sub(r'\1\3', markup, count=1)
    prefix = '../' if '../assets/app.js' in markup else ''
    versions = {code: entry['version'] for code, entry in languages().items() if code != 'en'}
    startup = ('<script id="locale-startup">try{'
               "const p=JSON.parse(localStorage.getItem('astraJLPT:web:v1:preferences')),"
               "code=p?.remember===true?p.values?.language:null,"
               f"v={literal(versions)};"
               "if(typeof code==='string'&&Object.hasOwn(v,code))window.astraLocaleRequest="
               "{code,response:fetch('" + prefix + "locale/'+code+'.json?v='+v[code]).catch(()=>null)}"
               '}catch{}</script>')
    if START.search(markup):
        return START.sub(lambda _: startup, markup)
    return markup.replace('</title>', '</title>' + startup, 1)


def changes():
    assets = bundles()
    for name, content in assets.items():
        path = SITE / 'assets' / name
        if path.read_bytes() != content:
            yield path, content
    versions = {name: hashlib.sha256(body).hexdigest()[:12] for name, body in assets.items()}
    for page in SITE.rglob('*.html'):
        before = page.read_bytes()
        text = prime(before.decode('utf-8'))
        text = re.sub(r'(assets/)(app\.js|site\.css)(?:\?v=[0-9a-f]+)?(?=")',
                      lambda m: m[1] + m[2] + '?v=' + versions[m[2]], text)
        if text.encode() != before:
            yield page, text.encode()


def update_records(paths, removed=()):
    """Update only the accepted files and the three dependent package records."""
    inventory = ROOT / 'pdf-render/contracts/package-files.json'

    def encoded(obj):
        return (json.dumps(obj, ensure_ascii=False, indent=2) + '\n').encode()

    size_path = inventory.with_name('package-size.json')
    validation_path = inventory.with_name('package-validation.json')
    manifest = json.loads(inventory.read_bytes())
    files = manifest['files']
    for name in removed:
        if (ROOT / name).exists():
            raise ValueError('Removed package file still exists: ' + name)
        files.pop(name, None)
    for path in sorted(paths):
        name = path.relative_to(ROOT).as_posix()
        content = path.read_bytes()
        files[name] = dict(sha256=hashlib.sha256(content).hexdigest(), bytes=len(content))
    groups = Counter()
    for name, row in files.items():
        groups[name.partition('/')[0]] += row['bytes']
    size = json.loads(size_path.read_bytes())
    validation = json.loads(validation_path.read_bytes())
    validation['final_package_verification'].update(
        packaged_files=len(files),
        website_bytes=groups['astraJLPT'])
    records = {inventory: encoded(manifest), validation_path: encoded(validation)}
    overhead = sum(map(len, records.values())) + inventory.with_name('package-state.json').stat().st_size
    payload = sum(groups.values())
    largest = sorted(files.items(), key=lambda item: -item[1]['bytes'])[:12]
    size.update(files=len(files) + 4, website_bytes=groups['astraJLPT'],
                largest_files=[dict(bytes=row['bytes'], path=name) for name, row in largest])
    # The byte total includes the file containing that total.
    while True:
        length = len(encoded(size))
        total = payload + overhead + length
        saved = size['baseline_payload_bytes'] - total
        size.update(groups={**groups, 'pdf-render': groups['pdf-render'] + overhead + length},
                    payload_bytes=total, payload_bytes_saved=saved,
                    folder_bytes_saved_excluding_git=saved + size['preexisting_ignored_output_bytes_archived'],
                    maintenance_payload_bytes_saved=size['maintenance_baseline_payload_bytes'] - total)
        records[size_path] = encoded(size)
        if len(records[size_path]) == length:
            break
    for path, content in records.items():
        if path.read_bytes() != content:
            path.write_bytes(content)


def release():
    """Run once per accepted batch. Leave unrelated edits for verify.py to report."""
    locale = SITE / 'locale'
    paths = {locale / 'internal/languages.json', locale / 'README.md', locale / 'REVIEW.md'}
    for code in languages():
        paths.add(locale / (code + '.json'))
        readme = ROOT / ('README_' + code.replace('-', '_') + '.md')
        if readme.is_file():
            paths.add(readme)
    # Do not absorb unrelated changes to page content in a dictionary update.
    inventory = json.loads((ROOT / 'pdf-render/contracts/package-files.json').read_bytes())['files']
    generated = list(changes())
    for path, content in generated:
        name = path.relative_to(ROOT).as_posix()
        if hashlib.sha256(path.read_bytes()).hexdigest() != inventory[name]['sha256']:
            raise ValueError(f'Already modified before the translation build: {name}')
    for path, content in generated:
        path.write_bytes(content)
        paths.add(path)
    update_records(paths)
    print(f'Updated {len(generated)} shared assets and page references, and refreshed package records.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--write', action='store_true', help='rebuild the website alone during development')
    mode.add_argument('--release', action='store_true', help='install an accepted translation batch and update package records')
    args = parser.parse_args()
    if args.release:
        release()
        raise SystemExit(0)
    count = 0
    for path, content in changes():
        count += 1
        if args.write:
            path.write_bytes(content)
    print(f'{count} shared assets and page references {"updated" if args.write else "out of date"}')
    raise SystemExit(bool(count and not args.write))
