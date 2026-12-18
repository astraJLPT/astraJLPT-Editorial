"""Rebuild the local-first interface WOFF2 files from separately licensed originals."""
import argparse
from io import BytesIO
import unicodedata

from fontTools import subset
from fontTools.ttLib import TTFont

from font_subsets import ROOT, SITE, digest, subset_payload

SOURCES = ROOT / 'additional-assets/fallback-fonts'
# Include the entire printable ASCII range for dates, review identifiers and templates.
LATIN = ''.join(map(chr, range(32, 127))) + '\N{NO-BREAK SPACE}·–—‘’“”…'
VOWELS = 'aăâeêioôơuưy'
VIETNAMESE = 'đĐ' + ''.join(
    unicodedata.normalize('NFC', vowel + tone)
    for vowel in VOWELS + VOWELS.upper()
    for tone in ('', '\u0300', '\u0301', '\u0303', '\u0309', '\u0323'))
FACES = {
    'Georgia-Regular.woff2': (
        'georgia.ttf', '38dffcaf1fac89492f7c56c600a14daf36ae42f7c21985cd4134ae113124a58f', LATIN),
    'Georgia-BoldItalic.woff2': (
        'georgiaz.ttf', '3f9e512f82eaf6f1b7869b82013fb79f6eaf1a41e75a0e7b96f31f35b1022ae4', ' 0123456789\u00a0'),
    'TimesNewRoman-Regular.woff2': (
        'times.ttf', '2cff2a03d8034801979dd6d16f09b9a825c3d710fcf068f2ebfbf0e1425c87cf',
        LATIN + VIETNAMESE + unicodedata.normalize('NFD', VIETNAMESE)),
}


def prepare():
    outputs = {}
    for name, (source, sha, text) in FACES.items():
        payload = (SOURCES / source).read_bytes()
        if digest(payload) != sha:
            raise ValueError(f'Check the source version and web rights before replacing {source}')
        characters = set(map(ord, text))
        options = subset.Options()
        options.notdef_outline = True
        options.drop_tables.append('meta')  # Full-font language tags do not describe a subset.
        options.name_IDs.extend([7, 8, 9, 13, 14])  # Trademark, attribution and licence.
        data, proof = subset_payload(payload, characters, options=options)
        with TTFont(BytesIO(payload)) as original, TTFont(BytesIO(data)) as font:
            if font.flavor != 'woff2' or not characters <= font.getBestCmap().keys():
                raise ValueError(f'Incomplete WOFF2 coverage for {name}')
            # Compare the same English record. Mac and Windows line breaks differ.
            for key in options.name_IDs:
                record = original['name'].getName(key, 3, 1, 0x409)
                retained = font['name'].getName(key, 3, 1, 0x409)
                if record and (not retained or record.string != retained.string):
                    raise ValueError(f'Changed name or licence record {key} for {name}')
        print(f"{name}: {proof['retained_characters']} characters, {len(data)} bytes, {digest(data)[:12]}")
        target = 'assets/fonts/' + name
        if not (SITE / target).exists() or (SITE / target).read_bytes() != data:
            outputs[target] = data
    return outputs


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write', action='store_true', help='install verified WOFF2 files before rebuilding CSS')
    args = parser.parse_args()
    changes = prepare()
    if changes and args.write:
        from rebuild import install
        install(changes)
    print(f'{len(changes)} interface fonts {"updated" if args.write else "out of date"}')
    raise SystemExit(bool(changes and not args.write))
