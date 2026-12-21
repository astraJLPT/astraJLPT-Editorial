"""Bind review scores and source links to a file or an explicit written set."""
from pathlib import Path
import json


def assessment(m, entry):
    from package_paths import source_identity
    witness = m['input']
    result = dict(entry or {})
    source_set = result.get('principal_source_set', {})
    bound = ((source_identity(result.get('principal_path')), result.get('principal_sha256')) == (witness['source_path'], witness['source_sha256'])
             or (source_identity(source_set.get('manifest_path')), source_set.get('manifest_sha256')) == (witness['source_path'], witness['source_sha256']))
    if not bound or result.get('review_status') != 'complete_written_review':
        result['uncertainty_index'] = None
        result['web_assessment_note'] = 'Unassessed for the selected source; missing or unmatched review evidence is not a zero-concern score.'
    result['principal_path'] = witness['source_path']
    result['principal_sha256'] = witness['source_sha256']
    return result


def members(m):
    return [{'witness_id': r['witness_id'], **r['principal'], 'pages': r['written_body_physical_pages']}
            for r in m['input'].get('source_set_members', [])]


def bundle(m,hub,copy,sha):
    from package_paths import BASE,ROOT
    from source_links import repository_image_links
    assets=json.loads((BASE/'contracts/principal-assets.json').read_text('utf-8'))[m['unit']]
    links = repository_image_links(m['unit'], assets)
    if links:
        witnesses = m['input']['source_set_members']
        by_id = {a['role']: a for a in assets}
        if (len(witnesses) != len(assets) or {w['witness_id'] for w in witnesses} != by_id.keys()
                or len({w['principal']['path'] for w in witnesses}) != len(assets)):
            raise ValueError('Principal images do not match the selected source set')
        for witness in witnesses:
            asset = by_id[witness['witness_id']]
            source = witness['principal']
            if (not witness.get('locator') or witness['written_body_physical_pages'] != []
                    or not source['path'] or source['sha256'] != asset['sha256']):
                raise ValueError('Invalid principal image witness: ' + witness['witness_id'])
            links[source['path']] = links[asset['role']]
        m['web_principal_assets'] = assets
        return links
    links={'default':'../'+assets[0]['path']}
    for asset in assets:
        import hosted_assets as hosted
        target=hosted.asset_file(asset['path']) if asset['path'] in hosted.records() else ROOT/'astraJLPT'/asset['path']
        if not target.is_file():target=ROOT/'additional-assets/principals'/Path(asset['path']).name
        if sha(target)!=asset['sha256']:raise ValueError('Changed packaged principal')
        links[asset['role']]='../'+asset['path']
    for member in members(m):
        match=next(a for a in assets if a['sha256']==member['sha256'])
        links[member['path']]=links[member['witness_id']]='../'+match['path']
    m['web_principal_assets']=assets
    return links
