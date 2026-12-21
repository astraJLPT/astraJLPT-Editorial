"""Public source links, using the already installed principal bindings."""
import html
import json
from functools import cache
from pathlib import Path
from urllib.parse import quote
from h28_identity import SAMPLES
from package_paths import ROOT, digest_file, resource
from public_paths import stem, html_path, site_pdf
from release_contract import owner, registered_workbooks
from settings_ui import preview_font_stylesheet
from unit_identity import canonical_unit

OFFICIAL_DOWNLOAD = 'https://www.jlpt.jp/samples/sampleindex.html'
OFFICIAL_SAMPLE_DOWNLOAD = 'https://www.jlpt.jp/samples/sample09.html'
MIRROR_WORKBOOKS = True
MIRROR_ROOT = 'https://github.com/astraJLPT/astraJLPT-Editorial/tree/main/additional-assets/OfficialDownloads'
MIRROR_TITLE = "The JLPT website is PWNED lol, when they're back up this will hyperlink them"
REPOSITORY = 'https://github.com/astraJLPT/astraJLPT-Editorial'
PRINCIPALS = Path('additional-assets/principals')
IMAGE_TYPES = {'.jpg', '.jpeg', '.webp', '.png'}


def repository_image_links(unit, bindings):
    """Resolve logical bindings to the Restored set and its individual GitHub files."""
    if not any(Path(a['path']).suffix.lower() in IMAGE_TYPES for a in bindings):
        return None
    for key in ('role', 'path', 'sha256'):
        if len({a[key] for a in bindings}) != len(bindings):
            raise ValueError('Duplicate principal image ' + key + ': ' + unit)
    folder = PRINCIPALS / unit
    links = {}
    for asset in bindings:
        name = Path(asset['path']).name
        logical = 'astraJLPT/' + asset['path']
        path = ROOT / folder / name
        if (not asset['role'] or asset['role'] == 'default' or not asset.get('label', '').strip()
                or asset['path'] != f'assets/principals/{unit}/{name}' or path.suffix.lower() not in IMAGE_TYPES
                or resource(logical) != path or (ROOT / logical).exists()
                or not path.is_file() or path.stat().st_size != asset['bytes']
                or digest_file(path) != asset['sha256']):
            raise ValueError('Invalid packaged principal image: ' + asset['path'])
        links[asset['role']] = REPOSITORY + '/blob/main/' + quote((folder / name).as_posix())
    links['default'] = repository_principal_url(bindings)
    return links


def official_url(unit):
    unit = canonical_unit(unit)
    if unit in SAMPLES:
        return OFFICIAL_SAMPLE_DOWNLOAD
    book = registered_workbooks().get(unit)
    if book:
        if MIRROR_WORKBOOKS:
            return f"{MIRROR_ROOT}/{book['publication_year']}/{book['level']}"
        return OFFICIAL_DOWNLOAD
    return None


def official_link(unit, css_class=''):
    url = official_url(unit)
    if not url:
        return ''
    cls = f' class="{css_class}"' if css_class else ''
    title = f' title="{html.escape(MIRROR_TITLE, quote=True)}"' if url.startswith(MIRROR_ROOT + '/') else ''
    return f'<a{cls} href="{url}" target="_blank" rel="noopener"{title}>Official Download ↗</a>'


def principal_target(row, assets):
    """Return a deployed path, or None for a repository principal."""
    unit = row['unit']
    if repository_image_links(unit, assets[unit]):
        if row['public_class'] != 'restored':
            raise ValueError('Unexpected class for a repository image set: ' + unit)
        return None
    from hosted_assets import records
    pdfs = [a['path'] for a in assets[unit] if a['path'].lower().endswith('.pdf')]
    if pdfs and all(path in records() for path in pdfs):
        return pdfs[0] if len(pdfs) == 1 else 'sources/' + stem(unit) + '.html'
    if len(pdfs) == 1 and (ROOT/PRINCIPALS/Path(pdfs[0]).name).is_file():
        return None
    raise ValueError('Missing or incomplete principal PDFs: ' + unit)


def repository_principal_url(assets):
    for asset in assets:
        source = Path(asset['path'])
        if source.suffix.lower() in IMAGE_TYPES:
            folder = PRINCIPALS / source.parent.name
            if (ROOT / folder / source.name).is_file():
                return REPOSITORY + '/tree/main/' + quote(folder.as_posix())
        if asset['role'] == 'principal' and source.suffix.lower() == '.pdf':
            path = PRINCIPALS / source.name
            if (ROOT / path).is_file():
                return REPOSITORY + '/blob/main/' + quote(path.as_posix())
    raise ValueError(f'Missing repository principal: {assets}')


@cache
def installed_principals():
    return json.loads((ROOT/'pdf-render/contracts/principal-assets.json').read_bytes())


def source_row(unit):
    return {'unit': unit, 'public_class': owner(unit)['public_output']['class']}


def principal_link(url, css_class=''):
    label = 'Open GitHub principal source' if url.startswith(REPOSITORY + '/') else 'Open principal source'
    cls = f' class="{css_class}"' if css_class else ''
    return f'<a{cls} href="{html.escape(url, quote=True)}" target="_blank" rel="noopener">{label} ↗</a>'


def document_links(row, assets, *, catalog):
    """Use identical PDF and witness destinations in both navigation surfaces."""
    unit = row['unit']
    pdf_class = ' class="start-link"' if catalog else ''
    source_class = 'start-link developer-only' if catalog else ''
    links = ''.join(
        f'<a{pdf_class} data-rubi-only="{mode}" href="../{site_pdf(unit, edition)}" '
        'target="_blank" rel="noopener">PDF ↗</a>'
        for mode, edition in [('show', 'regular'), ('hide', 'norubi')])
    links += official_link(unit, source_class)
    target = principal_target(row, assets)
    url = '../' + target if target else repository_principal_url(assets[unit])
    return links + principal_link(url, source_class)


def launch_links(row, assets):
    from listening_catalog import listening_link
    return ('<div class="paper-launch-links">'
            f'<a class="start-link" href="../{html_path(row["unit"])}">Start paper →</a>'
            + listening_link(row['unit'], catalog=True)
            + document_links(row, assets, catalog=True) + '</div>')


def paper_navigation(unit, date):
    from listening_catalog import listening_link
    label = '<span class="rendition-label" data-rubi-only="hide"> · no rubi</span>'
    return ('<div class="paper-nav"><a href="../levels/'+date['catalog_level']+'.html">← '+date['level']+' papers</a><span>'
            + date['level']+' <span class="muted">/</span> '+date['sitting']+label+'</span>'
            + listening_link(unit) + document_links(source_row(unit), installed_principals(), catalog=False)
            + f'<a class="developer-only" href="../reviews/{unit}.html">Review</a></div>')


def source_pages(catalog, assets, themes, shell, write):
    labels = {'vocabulary_questions': 'Vocabulary', 'grammar_questions': 'Grammar',
              'reading_questions': 'Reading', 'principal': 'Principal source'}
    for row in catalog:
        target = principal_target(row, assets)
        if not target or not target.startswith('sources/'):
            continue
        title = row['level'] + ' · ' + row['sitting']
        body = ('<main id="content" class="source-page"><a class="back-link" href="../levels/'
                + row['catalog_level'] + '.html">← ' + row['level'] + ' papers</a><h1>'
                + html.escape(title) + '</h1>')
        links = ''.join('<li><a href="../' + html.escape(a['path'], quote=True)
                        + '" target="_blank" rel="noopener">'
                        + html.escape(labels.get(a['role'], a['role'].replace('_', ' ').title()))
                        + ' PDF ↗</a></li>' for a in assets[row['unit']]
                        if a['path'].lower().endswith('.pdf'))
        body += ('<h2>Principal source PDFs</h2>'
                 + '<p>This workbook has separate written-section PDFs.</p><ul>' + links
                 + '</ul><p>' + official_link(row['unit']) + '</p></main>')
        write(target, shell('Principal sources · ' + title, body, themes, '../',
                            font_stylesheet=preview_font_stylesheet(row['catalog_level'])))
