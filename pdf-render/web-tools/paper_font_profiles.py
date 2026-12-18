"""Stage font-only site overlays. Never write the installed site in this module."""
import argparse
import json
import re
from pathlib import Path

from fontTools.ttLib import TTFont
from font_subsets import SITE, TARGETS, digest
from paper_fonts import EXTENSIONS, KYOKASHO, LATIN, NARROW, RYUMIN, encoded

FACE = re.compile(r'font-family:"([^"]+)";src:url\("fonts/([^"?]+\.woff2)\?v=[a-f0-9]+"\)')
PROFILE = re.compile(rb'assets/(fonts(?:-[a-f0-9]+)?\.css)\?v=[a-f0-9]+')
DESIGNS = ('whole', 'derivative', 'split')


def ranges(points):
    result = []
    for cp in sorted(points):
        if result and result[-1][1] + 1 == cp:
            result[-1][1] = cp
        else:
            result.append([cp, cp])
    return ','.join(f'U+{a:X}' if a == b else f'U+{a:X}-{b:X}' for a, b in result)


def stage(directory, output, design):
    if design not in DESIGNS or output.resolve().is_relative_to(SITE.resolve()):
        raise ValueError('Expected design and a staging directory outside the website')
    assets = output / 'assets'
    fonts = assets / 'fonts'
    fonts.mkdir(parents=True, exist_ok=False)
    extension_files = {row['path'] for group in json.loads(EXTENSIONS.read_bytes()).values()
                       for row in group.values()}
    retired = set(extension_files)
    versions = {}
    for name in (*TARGETS, LATIN):
        if name == LATIN and design == 'whole':
            continue
        source = 'complement.woff2' if name == RYUMIN and design == 'split' else name
        data = (directory / source).read_bytes()
        versions[name] = digest(data)[:12]
        (fonts / name).write_bytes(data)
    if design == 'split':
        with TTFont(fonts / RYUMIN) as large, TTFont(fonts / LATIN) as small, TTFont(directory / RYUMIN) as full:
            left, right = set(large.getBestCmap()), set(small.getBestCmap())
            if left & right or left | right != set(full.getBestCmap()):
                raise ValueError('Incomplete or overlapping Ryumin split')
            subsets = {RYUMIN: ranges(left), LATIN: ranges(right)}

    def transform(lines):
        body = dict(FACE.findall('\n'.join(lines)))['Body']
        for line in lines:
            role, original = FACE.search(line).groups()
            if 'assets/fonts/' + original in extension_files:
                continue
            if role == 'Roboto Mono':
                yield line
                continue
            name = RYUMIN if original == LATIN else original
            shared = body == KYOKASHO and name == RYUMIN
            if shared and role not in NARROW:
                raise ValueError('Unexpected secondary Ryumin role: ' + role)
            if shared and design != 'whole':
                name = LATIN
            split = design == 'split' and name == RYUMIN
            for target in ([RYUMIN, LATIN] if split else [name]):
                url = 'fonts/' + target + '?v=' + versions[target]
                rule = re.sub(r'fonts/[^"]+', url, line)
                if split:
                    rule = rule[:-1] + 'unicode-range:' + subsets[target] + ';}'
                yield rule

    sheets, replacements = {}, {}
    for css in sorted((SITE / 'assets').glob('fonts*.css')):
        original = css.read_text('utf8').splitlines()
        lines = list(transform(original))
        if any('unicode-range' in line for line in original):
            # Resolve after reading ordinary profiles, regardless of their directory order.
            replacements[css.name] = lines
        else:
            sheets[css.name] = lines
    for name, rules in replacements.items():
        matches = [other for other, value in sheets.items() if sorted(value) == sorted(rules)]
        if matches:
            replacements[name] = sorted(matches, key=len)[0]
            retired.add('assets/' + name)
        else:
            raise ValueError('New base profile needed for ' + name)
    hashes = {}
    for name, rules in sheets.items():
        data = '\n'.join(rules).encode()
        (assets / name).write_bytes(data)
        hashes[name] = digest(data)[:12]

    def version(match):
        old = match[1].decode()
        name = replacements.get(old, old)
        return ('assets/' + name + '?v=' + hashes[name]).encode()

    for page in SITE.rglob('*.html'):
        data = page.read_bytes()
        if PROFILE.search(data):
            path = output / page.relative_to(SITE)
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(PROFILE.sub(version, data))
    (output / 'retired.json').write_bytes(encoded(sorted(retired)))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('design', choices=DESIGNS)
    args = parser.parse_args()
    stage(args.directory, args.output, args.design)
