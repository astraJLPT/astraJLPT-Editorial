"""Check assigned characters, derivatives and profile URLs without writing the site."""
import argparse, json, re, subprocess, sys
from pathlib import Path
from io import BytesIO
from fontTools.ttLib import TTFont
from font_subsets import SITE, ROOT, TARGETS
from locale_assets import app_sources

sys.path.insert(0,str(ROOT/'pdf-render/tools'))
CONTRACT=ROOT/'pdf-render/contracts/reader-font-roles.json'
# Only Japanese faces have Han omissions. The Latin-only sources still
# participate in the native repertoire and script coverage checks below.
FACES=tuple(n for n in TARGETS if n[:16] not in {
    '2fc6ff3c5253dca9','6c4a4b643461def5','766f06ac8761f82f',
    '9e8a6af516706030','cad552553cf2a75a'})

def han(cp):
    return 0x3400<=cp<=0x9fff or 0xf900<=cp<=0xfaff or 0x20000<=cp<=0x323af

def reader_literals(path):
    """Exclude interface translations only from the global paper-font requirements."""
    if path.name!='app.js':
        return path.read_text('utf8')
    parts=app_sources()
    # Only trust the source boundaries when they reconstruct the installed script.
    if b'\n'.join(parts.values())!=path.read_bytes():
        raise ValueError('Installed app.js differs from its sources. Check locale_assets.py before scanning fonts.')
    return b'\n'.join(data for name,data in parts.items()
                      if name not in ('AstraMessages','locale.js')).decode('utf8')

def demand(site,scan):
    assets=site/'assets'
    # Keep generated labels and script literals in every general-purpose face.
    common='国語文法読解一二三四五六七八九十百千問題練習例答注正誤番号第年月日分終了時間'
    for pattern in ('*.js','*.css'):
        for path in assets.glob(pattern):
            text=reader_literals(path)
            common+=text+''.join(chr(int(m[1],16)) for m in re.finditer(
                r'\\(?:u([0-9a-fA-F]{4}))' if pattern=='*.js' else r'\\([0-9a-fA-F]{1,6})',text)
                if int(m[1],16)<=0x10ffff)
    shared=set(map(ord,common))
    return {name:shared|set(map(ord,scan['characters'].get(name,''))) for name in FACES}

def scan_pages(site):
    from release_contract import contract
    from listening_catalog import sessions_by_id
    from public_paths import html_path
    script=Path(__file__).with_name('font_roles.cjs')
    result=json.loads(subprocess.check_output(['node',str(script),str(site)]))
    expected={'index.html'}
    expected.update('listening/'+unit+'.html' for unit in sessions_by_id())
    for unit in contract()['owners']:
        expected.update((html_path(unit),'reviews/'+unit+'.html'))
    for directory in ('levels','sources'):
        expected.update(p.relative_to(site).as_posix() for p in (site/directory).glob('*.html'))
    linked={p.relative_to(site).as_posix() for p in site.rglob('*.html') if 'assets/fonts' in p.read_text('utf8')}
    if result['profiles']!=sorted(expected) or linked!=expected or result['pages']!=len(expected):
        raise ValueError('Incomplete font profile scan')
    return result

def verify_faces(site,scan,plan,baseline=None):
    """Check actual profiles, retained text, native bindings and complete character maps."""
    from paper_fonts import KYOKASHO, RYUMIN, NARROW, EXTENSIONS, native, requirements, sources, generate
    from font_subsets import digest
    from paper_font_profiles import FACE, PROFILE
    inputs=sources()
    required=requirements(scan)
    from listening import FONTS
    for supplement,face in FONTS.items():
        text=scan['characters']['listening/'+face]
        row,index=inputs[face][0]
        with TTFont(BytesIO(native(row)),fontNumber=index) as original, TTFont(site/'assets/fonts'/face) as installed:
            missing=(set(map(ord,text))&set(original.getBestCmap()))-set(installed.getBestCmap())
        path=site/'assets'/supplement
        with TTFont(path) as font:
            points=set(font.getBestCmap())
        if missing-points:
            raise ValueError(supplement+' lacks '+''.join(map(chr,sorted(missing-points))))
        if generate(inputs[face],points)!=path.read_bytes():
            raise ValueError('Different listening font rebuild '+supplement)
    if set(plan['faces'])!=set(inputs):
        raise ValueError('Unregistered paper font payloads')
    for name,rows in inputs.items():
        row,index=rows[0]
        record=plan['faces'][name]
        if record['sources']!=[dict(sha256=r['sha256'],index=i) for r,i in rows]:
            raise ValueError('Changed source binding '+name)
        path=site/'assets/fonts'/name
        if digest(path.read_bytes())!=record['sha256']:
            raise ValueError('Changed web face '+name)
        with TTFont(BytesIO(native(row)),fontNumber=index) as original,TTFont(path) as installed:
            supported=set(original.getBestCmap())
            points=set(installed.getBestCmap())
            missing=(required[name]&supported)-points
            if missing:
                raise ValueError(f'{name} lacks '+''.join(map(chr,sorted(missing))))
            if points!=set(map(ord,record['characters'])) or not points<=supported:
                raise ValueError('Unexpected repertoire '+name)
            removed=plan['removed'].get(name,'')+plan['other_removed'].get(name,'')
            if set(map(ord,removed))&points:
                raise ValueError('Stale documented omissions '+name)
        if baseline:
            old=subprocess.check_output(['git','show',baseline+':astraJLPT/assets/fonts/'+name],cwd=ROOT)
            with TTFont(BytesIO(old)) as prior:
                # A former mapping must not silently turn into an unsupported character.
                if (set(prior.getBestCmap())&required[name])-points:
                    raise ValueError('Lost prior role coverage '+name)
            if generate(rows,points)!=path.read_bytes():
                raise ValueError('Different native rebuild '+name)
    sheets={}
    for relative in scan['profiles']:
        page=site/relative
        match,=PROFILE.finditer(page.read_bytes())
        name=match[1].decode()
        css=(site/'assets'/name).read_bytes()
        if not match[0].endswith(digest(css)[:12].encode()):
            raise ValueError('Stale profile version '+str(page))
        sheets[name]=css.decode()
    extras={Path(r['path']).name:r['sha256'] for group in json.loads(EXTENSIONS.read_bytes()).values()
            for r in group.values()}
    if set(sheets)!={p.name for p in (site/'assets').glob('fonts*.css')}:
        raise ValueError('Unreferenced font profiles')
    for name,css in sheets.items():
        bindings={}
        for line in css.splitlines():
            match=FACE.search(line)
            if not match or line.count('@font-face')!=1:
                raise ValueError('Invalid font rule in '+name)
            role,file=match.groups()
            expected=digest((site/'assets/fonts'/file).read_bytes())[:12]
            if not match[0].endswith('?v='+expected+'")'):
                raise ValueError('Stale font version '+file+' in '+name)
            if file in extras and 'unicode-range:' in line:
                if digest((site/'assets/fonts'/file).read_bytes())!=extras[file]:
                    raise ValueError('Changed web font extension '+file)
                continue
            if role in bindings:
                raise ValueError('Duplicate role '+role+' in '+name)
            bindings[role]=file
            if role=='Roboto Mono' and file=='RobotoMono-Regular.woff2':continue
            if file not in inputs:
                raise ValueError('Unknown paper face '+file)
        for role,file in bindings.items():
            if file==RYUMIN and bindings['Body']==KYOKASHO and role not in NARROW:
                raise ValueError('Unexpected secondary Ryumin role '+name)


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--baseline',help='Also verify retained coverage against this earlier Git revision')
    args=parser.parse_args()
    if args.baseline and not re.fullmatch('[a-f0-9]{7,40}',args.baseline):
        parser.error('Expected a commit hash')
    plan=json.loads(CONTRACT.read_bytes())
    scan=scan_pages(SITE)
    verify_faces(SITE,scan,plan,args.baseline)
    print(scan['pages'],'pages checked,',len(plan['faces']),'paper faces verified')


if __name__=='__main__':main()

