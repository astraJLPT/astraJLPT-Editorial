"""Validate a translation locally and show a contributor's proposed changes."""
import argparse
import json
from pathlib import Path
import re

LOCALE = Path(__file__).resolve().parents[2] / 'astraJLPT/locale'
OPTIONAL = {'reader.firstTryShort': 'reader.firstTry'}
TOKENS = re.compile(r'\{[a-zA-Z0-9_]+\}|[{}]|SHIFT\+CLICK|ALT\+SHIFT\+D|astraJLPT|来年')
CODE = re.compile(r'[a-z]{2,3}(?:-[a-zA-Z0-9]{2,8})*')


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f'Duplicate key {key}')
        result[key] = value
    return result


def registry():
    entries = json.loads((LOCALE / 'internal/languages.json').read_text('utf-8'), object_pairs_hook=unique)
    if not isinstance(entries, dict) or next(iter(entries), None) != 'en':
        raise ValueError('Expected a registry with English first')
    for code, entry in entries.items():
        if (not CODE.fullmatch(code) or not isinstance(entry, dict) or
                set(entry) - {'name', 'dir'} or entry.get('dir', 'ltr') not in ('ltr', 'rtl')):
            raise ValueError(f'Invalid language entry for {code}')
        if not isinstance(entry.get('name'), str) or not entry['name'].strip():
            raise ValueError(f'Invalid language name for {code}')
    return entries


def read_dictionary(path, english=None):
    try:
        values = json.loads(path.read_text('utf-8'), object_pairs_hook=unique)
        if not isinstance(values, dict) or not values:
            raise ValueError('Expected a nonempty object of messages')
        for key, text in values.items():
            if not isinstance(text, str) or not text.strip() or "[DON'T TRANSLATE]" in text:
                raise ValueError(f'{key} must be nonempty text')
            if english is None:
                continue
            source = OPTIONAL.get(key, key)
            if source not in english:
                raise ValueError(f'Unknown or protected key {key}')
            if sorted(TOKENS.findall(text)) != sorted(TOKENS.findall(english[source])):
                raise ValueError(f'Placeholder or protected text mismatch in {key}')
            if key in ('catalog.restored', 'reader.noRubi', 'reader.tabTitleNoRubi') and 'rubi' not in text:
                raise ValueError(f'Keep the spelling rubi in {key}')
            if ((key == 'export.beforePreview' and not text.endswith('→ { … }')) or
                    (key == 'export.afterPreview' and not text.startswith('{ … } →'))):
                raise ValueError(f'Keep the preview order in {key}')
        return values
    except ValueError as error:
        raise ValueError(f'{path}: {error}') from error


def validate():
    english = read_dictionary(LOCALE / 'en.json')
    fixed = read_dictionary(LOCALE / 'internal/english-only.json')
    if fixed.keys() & english.keys() or any(key.startswith('review.') for key in english):
        raise ValueError('Keep internal messages separate from English interface messages')
    for code in registry():
        if code != 'en':
            read_dictionary(LOCALE / (code + '.json'), english)
    return english


def compare(code, incoming):
    if not CODE.fullmatch(code) or code == 'en':
        raise ValueError('Specify the code of a translation, for example vi')
    english = read_dictionary(LOCALE / 'en.json')
    target = LOCALE / (code + '.json')
    before = read_dictionary(target, english) if target.exists() else {}
    after = read_dictionary(incoming, english)
    changes = {key: dict(english=english[OPTIONAL.get(key, key)], before=before.get(key), proposed=after.get(key))
               for key in (*english, *OPTIONAL) if before.get(key) != after.get(key)}
    return dict(language=code, added=len(after.keys() - before.keys()),
                changed=sum(k in before and before[k] != v for k, v in after.items()),
                removed=len(before.keys() - after.keys()), missing=len(english.keys() - after.keys()),
                changes=changes)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('language')
    parser.add_argument('file', type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(compare(args.language, args.file), ensure_ascii=False, indent=2))
    except (OSError, ValueError) as error:
        parser.error(str(error))
