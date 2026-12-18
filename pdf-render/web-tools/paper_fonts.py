"""Build the shared web faces from their pinned native programs in an empty staging directory."""
import argparse
import json
import re
from io import BytesIO
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

from font_subsets import ROOT, SITE, TARGETS, digest, subset_payload
from shared_font_roles import CONTRACT, demand, han, scan_pages

RYUMIN = '86e2572e8b691610-0.woff2'
KYOKASHO = '1bca3052abd0e355-0.woff2'
LATIN = '86e2572e8b691610-0-latin.woff2'
NARROW = {'OptionNumeral', 'BodyLatin'}
EXTENSIONS = CONTRACT.with_name('reader-font-extensions.json')


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + '\n').encode()


def characters(points):
    return ''.join(map(chr, sorted(points)))


def sources():
    """A physical web face may have more than one independently verified native program."""
    from package_paths import mappings
    manifest = json.loads((ROOT / 'pdf-render/fonts/manifest.json').read_bytes())
    by_id = {row['sha256'][:16]: row for row in manifest['fonts']}
    result = {name: [] for name in TARGETS}
    for logical, target in mappings().items():
        match = re.fullmatch(r'astraJLPT/assets/fonts/([a-f0-9]{16})-(\d+)\.woff', logical)
        if match:
            name = Path(target).name
            if target != 'astraJLPT/assets/fonts/' + name:
                raise ValueError('Unexpected font mapping ' + target)
            result[name].append((by_id[match[1]], int(match[2])))
    if not all(result.values()):
        raise ValueError('Incomplete native font bindings')
    return result


def native(row):
    data = (ROOT / row['path']).read_bytes()
    if digest(data) != row['sha256']:
        raise ValueError('Changed native font ' + row['path'])
    return data


def reserved():
    """Retain even the previously declared but never downloaded supplement characters."""
    from package_paths import mappings
    prior = json.loads(CONTRACT.read_bytes()).get('reserved', {})
    result = {name: set(map(ord, text)) for name, text in prior.items()}
    for rows in json.loads(EXTENSIONS.read_bytes()).values():
        for logical, row in rows.items():
            physical = mappings()['astraJLPT/' + logical]
            if physical not in {'astraJLPT/assets/fonts/' + name for name in TARGETS}:
                raise ValueError('Unregistered extension source ' + logical)
            result.setdefault(Path(physical).name, set()).update(row['codepoints'])
    return result


def corpus():
    # Let rebuild select the web adapter before the PDF renderer of the same name.
    from rebuild import prepare, web
    from public_paths import html_path
    from release_contract import contract
    from ruby_core import Projection, iter_fields

    documents, authored = {}, set()
    previous = json.loads(CONTRACT.read_bytes())['documents']
    for unit in sorted(contract()['owners']):
        document = web.compose(unit)['document']
        documents[unit] = digest(json.dumps(document, ensure_ascii=False, sort_keys=True,
                                            separators=(',', ':')).encode())
        if documents[unit] != previous.get(unit):
            # Never seal omissions from stale HTML against a newly composed document.
            # The scoped projection checks text, ruby, stable IDs and the current profile.
            changes, _ = prepare([unit])
            if html_path(unit) in changes:
                raise ValueError('Refresh the changed reader before consolidation: ' + unit)
        for field in iter_fields(document):
            value = Projection(field['value'])
            text = value.text + ''.join(r['reading'] for r in value.ruby)
            authored.update(ord(ch) for ch in text if not ch.isspace())
    return documents, authored


def requirements(scan):
    keep = reserved()
    shared = demand(SITE, {'characters': {}})
    common = next(iter(shared.values())) | set(map(ord, '【】（）１２３４・★'))
    required = {}
    for name in TARGETS:
        required[name] = common | set(map(ord, scan['characters'].get(name, ''))) | keep.get(name, set())
    narrow = set(map(ord, ''.join(scan['narrow'].values())))
    required[LATIN] = narrow
    required[RYUMIN] |= narrow
    return required


def generate(inputs, points):
    data = None
    for row, index in inputs:
        source = native(row)
        options = subset.Options()
        options.notdef_outline = True
        # Expand Type 2 subroutines before standard WOFF2 compression. Brotli
        # sees repeated drawing operations directly. Verify their hints too.
        options.desubroutinize = True
        candidate, _ = subset_payload(source, points, index=index, options=options)
        if data is not None and data != candidate:
            raise ValueError('Reviewed alias no longer identical: ' + row['path'])
        with TTFont(BytesIO(candidate)) as font:
            if font.flavor != 'woff2' or set(font.getBestCmap()) != points:
                raise ValueError('Unexpected character map ' + row['path'])
        data = candidate
    return data


def build(scan, destination, documents, authored, experiments=False):
    destination.mkdir(parents=True, exist_ok=False)
    required = requirements(scan)
    inputs = sources()
    reserves = reserved()
    plan = {'documents': documents, 'reserved': {k: characters(v) for k, v in sorted(reserves.items())},
            'removed': {}, 'other_removed': {}, 'faces': {}}
    for name, bindings in inputs.items():
        row, index = bindings[0]
        with TTFont(BytesIO(native(row)), fontNumber=index) as font:
            supported = set(font.getBestCmap())
        points = supported & required[name]
        if not reserves.get(name,set()) <= points:
            raise ValueError('Source cannot cover reserved characters in ' + name)
        omitted = (authored & supported) - points
        if any(map(han, omitted)):
            plan['removed'][name] = characters(cp for cp in omitted if han(cp))
        plan['other_removed'][name] = characters(cp for cp in omitted if not han(cp))
        data = generate(bindings, points)
        (destination / name).write_bytes(data)
        plan['faces'][name] = dict(sources=[dict(sha256=r['sha256'], index=i) for r, i in bindings],
                                   characters=characters(points), sha256=digest(data))
        print(name, len(points), len(data), flush=True)
    if experiments:
        narrow = required[LATIN]
        full = set(map(ord, plan['faces'][RYUMIN]['characters']))
        if not narrow or not narrow < full or any(han(cp) for cp in narrow):
            raise ValueError('Review changed narrow role assignments')
        (destination / LATIN).write_bytes(generate(inputs[RYUMIN], narrow))
        large = full - narrow
        (destination / 'complement.woff2').write_bytes(generate(inputs[RYUMIN], large))
    (destination / CONTRACT.name).write_bytes(encoded(plan))
    return plan


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('destination', type=Path)
    parser.add_argument('--experiments', action='store_true', help='Also build the experimental Ryumin split')
    parser.add_argument('--check', action='store_true', help='Compare all native derivatives and the role contract')
    args = parser.parse_args()
    if args.destination.resolve().is_relative_to(SITE.resolve()):
        parser.error('Stage outside the installed site')
    build(scan_pages(SITE), args.destination, *corpus(), experiments=args.experiments)
    if args.check:
        for target in [CONTRACT, *(SITE / 'assets/fonts' / name for name in TARGETS)]:
            if target.read_bytes() != (args.destination / target.name).read_bytes():
                raise ValueError('Different native rebuild: ' + target.name)


if __name__ == '__main__':
    main()
