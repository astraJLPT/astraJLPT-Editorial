"""Verify practice rankings, AI-ready exports, packaged inventory, installed PDFs and website."""
from pathlib import Path
from collections import Counter
from html.parser import HTMLParser
from urllib.parse import urlsplit,unquote
import gzip,hashlib,json,re,sys
from build_ai_ready_json import check_exports
ROOT=Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / 'pdf-render/web-tools'))
sys.path.insert(0, str(ROOT / 'pdf-render/tools'))
import hosted_assets as hosted
from practice_rankings import ranking_changes
SITE=ROOT/'astraJLPT'
MANIFEST=ROOT/'pdf-render/contracts/package-files.json'
def digest(p):
    with p.open('rb') as stream:return hashlib.file_digest(stream,'sha256').hexdigest()

def check_size_records(files, website_bytes):
    contracts = MANIFEST.parent
    size_path = contracts/'package-size.json'
    validation_path = contracts/'package-validation.json'
    size = json.loads(size_path.read_text('utf-8'))
    final = json.loads(validation_path.read_text('utf-8'))['final_package_verification']
    groups = Counter()
    for name, record in files.items():
        groups[name.partition('/')[0]] += record['bytes']
    # The four release records count toward the payload but are outside the hash inventory.
    records = (MANIFEST, size_path, validation_path, contracts/'package-state.json')
    groups['pdf-render'] += sum(path.stat().st_size for path in records)
    total = sum(groups.values())
    saved = size['baseline_payload_bytes'] - total
    expected = {
        'files': len(files) + len(records), 'groups': dict(groups), 'payload_bytes': total,
        'largest_files': [{'path': name, 'bytes': row['bytes']} for name, row in
                          sorted(files.items(), key=lambda item: -item[1]['bytes'])[:12]],
        'website_bytes': website_bytes, 'payload_bytes_saved': saved,
        'folder_bytes_saved_excluding_git': saved + size['preexisting_ignored_output_bytes_archived'],
        'maintenance_payload_bytes_saved': size['maintenance_baseline_payload_bytes'] - total,
    }
    failures = ['Stale package-size.json field: '+key for key, value in expected.items() if size.get(key) != value]
    if groups['astraJLPT'] != website_bytes:
        failures.append('Website byte count differs from the package inventory')
    if final.get('website_bytes') != website_bytes:
        failures.append('Stale package-validation.json final_package_verification.website_bytes')
    if final.get('packaged_files') != len(files):
        failures.append('Stale package-validation.json final_package_verification.packaged_files')
    return failures


def check_workbook_downloads(files):
    """Check the GitHub destinations that the local HTML link walk cannot follow."""
    from release_contract import registered_workbooks
    from source_links import MIRROR_WORKBOOKS
    if not MIRROR_WORKBOOKS:
        return []
    folder = ROOT/'additional-assets/OfficialDownloads'
    failures, expected = [], set()
    for book in registered_workbooks().values():
        level = book['level']
        directory = folder/str(book['publication_year'])/level
        expected.update(directory/(level+suffix+'.pdf') for suffix in ('V', 'G', 'R', 'sheet', 'answer'))
        for source in book['publication_sources']:
            target = directory/Path(source['path']).name
            name = target.relative_to(ROOT).as_posix()
            if files.get(name, {}).get('sha256') != source['sha256']:
                failures.append('Mirror differs from the publication registry: '+name)
    inventory = {ROOT/name for name in files if name.startswith('additional-assets/OfficialDownloads/')
                 and name.lower().endswith('.pdf')}
    if len(expected) != 50 or inventory != expected or set(folder.rglob('*.pdf')) != expected:
        failures.append('Expected five original written workbook PDFs per edition and level')
    return failures

def check_principal_locations(files):
    """Check both sides of the deployment boundary, including repository-only sets."""
    from package_paths import mappings
    from public_paths import CONTAINED
    from release_contract import contract
    from source_links import installed_principals
    owners, bindings = contract()['owners'], installed_principals()
    if owners.keys() != bindings.keys():
        return ['Principal bindings differ from the accepted roster']
    failures, expected = [], set()
    paths = mappings()
    for unit, assets in bindings.items():
        repository = owners[unit]['public_output']['class'] == 'restored' or unit in CONTAINED
        folder = 'additional-assets/principals/' if repository else 'astraJLPT/assets/principals/'
        if not assets:
            failures.append('Empty principal set: ' + unit)
        for asset in assets:
            if not asset['path'].startswith('assets/principals/'):
                failures.append('Invalid principal path: ' + unit + ' -> ' + asset['path'])
                continue
            logical = 'astraJLPT/' + asset['path']
            name = folder + asset['path'].removeprefix('assets/principals/')
            expected.add(name)
            if paths.get(logical) != name or any(files.get(name, {}).get(k) != asset[k] for k in ('bytes', 'sha256')):
                failures.append('Incorrect principal location or hash: ' + unit + ' -> ' + name)
    present = {p.relative_to(ROOT).as_posix() for folder in (SITE/'assets', ROOT/'additional-assets')
               for p in (folder/'principals').rglob('*') if p.is_file() and p.name != 'README.md'}
    present.update('astraJLPT/' + name for name in hosted.records() if name.startswith('assets/principals/'))
    if present != expected:
        failures.append(f'Principal inventory differs: missing={sorted(expected-present)}, extra={sorted(present-expected)}')
    return failures


def check_reader_metadata(installed):
    """Catch stale reader bindings even when the file inventory has been refreshed."""
    from collection import ENTRIES, RETAINED
    from practice_pages import timer_metadata
    from public_paths import html_path, site_pdf
    from question_data import PAGE_DATA
    from release_contract import check_binding, owner
    failures = []
    for unit in RETAINED:
        try:
            match = PAGE_DATA.search((SITE/html_path(unit)).read_text('utf-8'))
            if not match:
                raise ValueError('missing page data')
            paper = json.loads(match[2])['paper']
            if paper['unit'] != unit or paper['timer'] != timer_metadata(paper):
                failures.append('Incorrect reader identity or timer: '+unit)
            registry = owner(unit)['public_output'].get('approval_registry')
            if paper['public_identity'].get('approval_registry') != registry:
                failures.append('Stale reader approval registry: '+unit)
            # preprocess/ identifies historical evidence outside the live package.
            if registry and registry['path'].startswith('editorial-json/'):
                check_binding(registry)
            for mode, field in [('regular', 'release_sha256'), ('norubi', 'norubi_pdf_sha256')]:
                name = 'astraJLPT/'+site_pdf(unit, mode)
                if paper[field] != installed[name]['sha256']:
                    failures.append('Stale reader PDF hash: '+name)
            if ENTRIES[unit]['release_sha256'] != paper['release_sha256']:
                failures.append('Stale collection PDF hash: '+unit)
        except (OSError, KeyError, ValueError, TypeError) as error:
            failures.append(f'Invalid reader metadata for {unit}: {error}')
    return failures


def check_rubi_sources(files):
    """Check the packaged case bindings without requiring the scientific replay dependencies."""
    failures = []
    for name in files:
        if not name.startswith('editorial-json/private/') or '/rubi_coverage_' not in name:
            continue
        try:
            coverage = json.loads((ROOT/name).read_bytes())
            candidates = coverage['candidates']
            if candidates['path'] not in files:
                raise ValueError('Missing candidate queue')
            queue = json.loads(gzip.decompress((ROOT/candidates['path']).read_bytes()))
            for ref in [candidates, coverage['decisions'], *queue['editorial_case_sources']]:
                if files.get(ref['path'], {}).get('sha256') != ref['sha256']:
                    failures.append(f"Stale ruby input for {coverage['unit']}: {ref['path']}")
        except (OSError, EOFError, KeyError, ValueError, TypeError) as error:
            failures.append(f'Invalid ruby inputs for {name}: {error}')
    return failures


def check_listening_pdfs(files):
    """Check both editions against sitting IDs, including the workbook aliases."""
    from listening_catalog import PDF_FOLDERS, PDF_ONLY, sessions_by_id
    failures = []
    for folder in PDF_FOLDERS.values():
        expected = {f'{unit}.pdf' for unit in sessions_by_id().keys() | PDF_ONLY}
        present = {Path(n).name for n in hosted.records() if n.startswith(folder + '/') and n.endswith('.pdf')}
        recorded = {Path(name).name for name in files if name.startswith(f'astraJLPT/{folder}/')}
        if expected != present or expected != recorded:
            failures.append(f'Listening PDF roster differs in {folder}')
    return failures


class Links(HTMLParser):
    def __init__(self):super().__init__(convert_charrefs=True);self.targets=[];self.ids=set()
    def handle_starttag(self,tag,attrs):
        attrs=dict(attrs)
        if attrs.get('id'):self.ids.add(attrs['id'])
        for key in ('src','href','data-src','data-notes','xlink:href'):
            if attrs.get(key):self.targets.append(attrs[key])
def main():
    manifest=json.loads(MANIFEST.read_text('utf-8'))
    export_failures = check_exports(ROOT)
    try:
        ranking_failures = ['Stale practice ranking: '+p.relative_to(ROOT).as_posix() for p in ranking_changes(ROOT)]
    except (OSError, KeyError, ValueError, TypeError) as error:
        ranking_failures = [f'Invalid practice rankings: {error}']
    failures = ranking_failures + export_failures
    failures.extend(check_workbook_downloads(manifest['files']))
    published = {}
    for name, record in hosted.records().items():
        if (SITE / name).exists() or 'astraJLPT/' + name in manifest['files']:
            failures.append('Duplicate hosted asset in website: ' + name)
        try:
            hosted.asset_file(name)
        except (OSError, ValueError) as error:
            failures.append(f'Cannot verify {name}: {error}')
        published['astraJLPT/' + name] = record
    files = manifest['files'] | published
    failures.extend(check_principal_locations(files))
    failures.extend(check_listening_pdfs(files))
    failures.extend(check_rubi_sources(manifest['files']))
    if (SITE/'papers-norubi').exists():failures.append('Retired papers-norubi HTML directory is present')
    for name,record in manifest['files'].items():
        target=ROOT/name
        if not target.is_file() or target.stat().st_size!=record['bytes'] or digest(target)!=record['sha256']:
            failures.append('Changed/missing package file: '+name)
    installed=json.loads((ROOT/'pdf-render/contracts/installed-pdfs.json').read_text('utf-8'))
    failures.extend(check_reader_metadata(installed))
    from public_paths import site_pdf
    from release_contract import contract
    from review_contract import check_registers
    failures.extend(check_registers(ROOT, contract()['owners']))
    expected={'astraJLPT/'+site_pdf(unit,mode) for unit in contract()['owners']
              for mode in ('regular','norubi')}
    present={name for name in published if name.startswith(('astraJLPT/assets/pdfs/', 'astraJLPT/assets/pdfs-norubi/'))}
    if len(expected)!=408:failures.append('Expected 408 distinct written PDF paths from the accepted roster')
    for label,names in [('inventory',set(installed)),('installation',present)]:
        if names!=expected:
            failures.append(f'PDF {label} differs from the roster: missing={sorted(expected-names)}, extra={sorted(names-expected)}')
    for name,record in installed.items():
        if any(published.get(name, {}).get(k) != record[k] for k in ('bytes', 'sha256')):
            failures.append('Installed PDF differs: '+name)
    links=hosted_links=0
    anchors, fragments = {}, []
    for path in SITE.rglob('*.html'):
        parser=Links();parser.feed(path.read_text('utf-8'))
        anchors[path] = parser.ids
        for href in parser.targets:
            if href.startswith(hosted.BASE):
                try:
                    hosted.logical(href)
                    hosted_links += 1
                except ValueError as error:
                    failures.append(str(error))
                continue
            u=urlsplit(href)
            if u.scheme or u.netloc:continue
            if u.fragment and (not u.path or u.path.endswith('.html')):
                target = (path.parent/unquote(u.path)).resolve() if u.path else path
                fragments.append((path, href, target, unquote(u.fragment)))
            if not u.path:continue
            target=(path.parent/unquote(u.path)).resolve()
            if not target.is_relative_to(SITE) or not target.is_file():failures.append('Broken site link: '+path.relative_to(SITE).as_posix()+' -> '+href)
            links+=1
    for path, href, target, fragment in fragments:
        if fragment not in anchors.get(target, set()):
            failures.append('Broken site anchor: '+path.relative_to(SITE).as_posix()+' -> '+href)
    for path in SITE.rglob('*.css'):
        for href in re.findall(r'url\([\"\']?([^\)\"\']+)',path.read_text('utf-8')):
            u=urlsplit(href)
            if u.scheme or u.netloc or not u.path:continue
            if not (path.parent/unquote(u.path)).resolve().is_file():failures.append('Broken CSS asset: '+href)
    size=sum(p.stat().st_size for p in SITE.rglob('*') if p.is_file())
    if size>1_000_000_000:failures.append('Website exceeds the conservative 1 GB budget')
    failures.extend(check_size_records(manifest['files'], size))
    result = {
        'result': 'fail' if failures else 'pass',
        'practice_rankings': 'fail' if ranking_failures else 'pass',
        'ai_ready_json': 'fail' if export_failures else 'pass',
        'packaged_files': len(manifest['files']),
        'paired_pdf_files': len(installed),
        'listening_pdf_files': sum(n.startswith('astraJLPT/assets/listening-pdfs') for n in published),
        'hosted_assets': len(published),
        'hosted_html_links': hosted_links,
        'local_html_links': links,
        'website_bytes': size,
        'failures': failures[:30],
    }
    print(json.dumps(result,indent=2))
    return bool(failures)
if __name__=='__main__':raise SystemExit(main())
