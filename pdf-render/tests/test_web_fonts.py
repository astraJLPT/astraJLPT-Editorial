"""Font source identity, WOFF2 generation, and full-program preservation."""
from pathlib import Path
import copy,hashlib,json,re,sys,tempfile,unittest
from unittest.mock import patch
from fontTools.ttLib import TTFont
ROOT=Path(__file__).resolve().parents[2]
sys.path[:0]=[str(ROOT/'pdf-render/web-tools'),str(ROOT/'pdf-render/tools')]
import rebuild
import font_profiles as fonts
from release_contract import contract
SITE=ROOT/'astraJLPT'


class WebFonts(unittest.TestCase):
    def test_reviewed_source_keeps_identity_and_uses_explicit_shared_payload(self):
        model=rebuild.web.compose('N2_workbook_2018')
        spec=fonts.role_specs(model)['WorkbookKyokaIcaProMediumReviewed']
        source=fonts.resource(spec['path'])
        self.assertEqual(source.name,'4de9dcf655bb-kyoka_ica_pro_medium_reviewed.otf')
        self.assertEqual(fonts.font_digest(source),spec['sha256'])
        logical=fonts.logical_font_target(spec['sha256'])
        self.assertEqual(logical,'assets/fonts/4de9dcf655bbf938-0.woff')
        self.assertEqual(fonts.installed_asset(logical,SITE),'assets/fonts/959cec1c93044516-0.woff2')
        name,data=fonts.installed_profile(model,SITE)
        self.assertEqual(name,'assets/fonts-ee4ad3289fbbce9b.css')
        self.assertEqual(data,(SITE/name).read_bytes())
        self.assertIn(b'font-family:"WorkbookKyokaIcaProMediumReviewed";src:url("fonts/959cec1c93044516-0.woff2?',data)

    def test_all_owner_profiles_resolve_without_writing(self):
        from reader_font_extensions import scanned_plan
        with patch.object(Path,'write_bytes',side_effect=AssertionError('Unexpected write')),patch.object(Path,'write_text',side_effect=AssertionError('Unexpected write')):
            for unit in contract()['owners']:
                with self.subTest(unit=unit):
                    model=rebuild.web.compose(unit)
                    self.assertTrue(scanned_plan(model), 'Stale font role scan for '+unit)
                    name,data=fonts.installed_profile(model,SITE)
                    self.assertEqual((SITE/name).read_bytes(),data)

    def test_unknown_missing_escaping_and_corrupt_assets_fail_closed(self):
        with self.assertRaisesRegex(ValueError,'Unregistered WOFF2'):
            fonts.installed_asset('assets/fonts/'+'0'*16+'-0.woff',SITE)
        logical='assets/fonts/4de9dcf655bbf938-0.woff'
        with patch.object(fonts,'resource',return_value=ROOT/'outside.woff2'):
            with self.assertRaisesRegex(ValueError,'escapes website'):
                fonts.installed_asset(logical,SITE)
        work=ROOT/'pdf-render/work';work.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=work) as folder:
            site=Path(folder)
            with self.assertRaisesRegex(ValueError,'Missing installed'):
                fonts.installed_asset(logical,site)
            target='assets/fonts/959cec1c93044516-0.woff2';p=site/target;p.parent.mkdir(parents=True)
            payload=(SITE/target).read_bytes();p.write_bytes(payload[:-1]+bytes([payload[-1]^1]))
            with self.assertRaisesRegex(ValueError,'Changed installed'):
                fonts.installed_asset(logical,site)

    def test_changed_reviewed_source_binding_is_rejected(self):
        model=copy.deepcopy(rebuild.web.compose('N2_workbook_2018'))
        role=next(k for k,v in model['style']['font_roles'].items() if v.get('sha256','').startswith('4de9dcf655bb'))
        model['style']['font_roles'][role]['sha256']='0'*64
        with self.assertRaisesRegex(ValueError,'Font binding changed'):
            fonts.installed_profile(model,SITE)

    def test_full_programs_include_heros_and_both_type1_faces(self):
        manifest=json.loads((ROOT/'pdf-render/fonts/manifest.json').read_text('utf-8'))
        entries={Path(row['path']).name:row for row in manifest['fonts']}
        for name,face,size in [('791b31aa1db8-cmex10.pfb',b'CMEX10',30251),('503d59829700-lcircle1.pfb',b'LCIRCLE10',10594)]:
            row=entries[name];payload=(ROOT/row['path']).read_bytes()
            self.assertEqual(len(payload),size)
            self.assertEqual(hashlib.sha256(payload).hexdigest(),row['sha256'])
            self.assertIn(b'/FontName /'+face,payload)
            self.assertTrue(payload.startswith(b'\x80\x01'))
        heros=entries['b170162835f4-heros_bold_retained.otf']
        self.assertEqual(heros['sha256'],'b170162835f4efc288886dd4231406dc47e19b614cf4416836635599d44a7d60')
        for row in manifest['fonts']:
            self.assertEqual(fonts.font_digest(ROOT/row['path']),row['sha256'])

    def test_builder_emits_woff2_deduplicates_and_keeps_logical_profile_identity(self):
        import image_html
        work=ROOT/'pdf-render/work';work.mkdir(exist_ok=True)
        sources={
            'Canonical':{'path':'pdf-render/fonts/959cec1c9304-1738154915_A-OTF-KyokaICAPro-Medium.otf'},
            'Reviewed':{'path':'pdf-render/fonts/4de9dcf655bb-kyoka_ica_pro_medium_reviewed.otf'}}
        model={'unit':'font-fixture','document':{},'style':{'fonts':{}}}
        with tempfile.TemporaryDirectory(dir=work) as folder:
            site=Path(folder);(site/'work').mkdir();(site/'build-manifest.json').write_text('{"outputs":[]}',encoding='utf-8')
            with patch.object(rebuild.web,'SITE',site),patch.object(rebuild.web,'GENERATED',[]),patch.object(rebuild.web,'INPUTS',{}),patch.object(fonts,'role_specs',return_value=sources),patch.object(image_html,'artwork',return_value={}):
                first=rebuild.web.font_assets([model])
                before={p.relative_to(site).as_posix():p.read_bytes() for p in (site/'assets').rglob('*') if p.is_file()}
                second=rebuild.web.font_assets([model])
                self.assertEqual(first,second)
                self.assertEqual(before,{p.relative_to(site).as_posix():p.read_bytes() for p in (site/'assets').rglob('*') if p.is_file()})
            registry=json.loads((site/'data/font-assets.json').read_text('utf-8'))
            self.assertEqual(len(registry['fonts']),1)
            self.assertEqual(len(next(iter(registry['fonts'].values()))['derived_sources']),2)
            identities=registry['profile_source_targets']['assets/fonts.css']
            self.assertEqual(identities['Reviewed'],'assets/fonts/4de9dcf655bbf938-0.woff')
            self.assertEqual(len(list((site/'assets/fonts').glob('*.woff2'))),2)
            self.assertFalse(list((site/'assets/fonts').glob('*.woff')))
            for p in (site/'assets/fonts').glob('*.woff2'):
                with TTFont(p) as font:self.assertEqual(font.flavor,'woff2')
            self.assertIn('format("woff2")',(site/'assets/fonts.css').read_text('utf-8'))
            self.assertTrue(all(':all-layout-woff2-v1' in key for key in json.loads((site/'work/font-subsets.json').read_text('utf-8'))))


class FontSubsets(unittest.TestCase):
    def test_interface_fonts_match_local_names_weights_and_versioned_urls(self):
        from interface_fonts import FACES
        from locale_assets import bundles
        from web_assets import local_resource, native_reader_options

        assets = SITE / 'assets'
        sheet = assets / 'site.css'
        self.assertEqual(sheet.read_bytes(), bundles()['site.css'])
        self.assertEqual((assets / 'answer-marking.css').read_bytes(), rebuild.answer_marking_css())
        self.assertTrue((assets / 'themes-no-script.css').read_text('utf8').endswith(native_reader_options()))
        rules = re.findall(r'@font-face\s*\{([^}]+)\}', sheet.read_text('utf8'))
        installed = set()
        for rule in rules:
            fields = dict(re.findall(r'([\w-]+):\s*([^;]+);', rule))
            if not fields['font-family'].startswith('AstraUI'):
                continue
            src = fields['src']
            url, = re.findall(r'url\("([^"]+)"\)', src)
            path = local_resource(sheet, url)
            installed.add(path.name)
            with self.subTest(family=fields['font-family']), TTFont(path) as font:
                self.assertEqual(font.flavor, 'woff2')
                self.assertEqual(url, f'fonts/{path.name}?v={fonts.font_digest(path)[:12]}')
                self.assertEqual(set(font.getBestCmap()), set(map(ord, FACES[path.name][2])))
                self.assertEqual(fields['font-weight'], str(font['OS/2'].usWeightClass))
                self.assertEqual(fields['font-style'], 'italic' if font['OS/2'].fsSelection & 1 else 'normal')
                self.assertEqual(fields['font-display'], 'swap')
                for key in (0, 7, 13):
                    self.assertTrue(font['name'].getDebugName(key))
                names = dict.fromkeys(font['name'].getDebugName(key) for key in (4, 6))
                local = ''.join(f'local("{name}"), ' for name in names)
                if fields['font-family'] == 'AstraUIVietnamese':
                    self.assertEqual(path.name, 'TimesNewRoman-Regular.woff2')
                    local = ''  # Missing glyphs have already failed the primary local face.
                self.assertEqual(src, local + f'url("{url}") format("woff2")')
        self.assertEqual(installed, set(FACES))

    def test_interface_names_and_translated_heading_templates_are_covered(self):
        from interface_fonts import FACES
        from locale_review import registry

        keys = ('catalog.choose', 'catalog.older', 'catalog.empty', 'catalog.oldLevel', 'listen.only',
                'paper.calendarSitting', 'paper.displayTitle', 'paper.monthDecember', 'paper.monthJuly',
                'paper.officialSample', 'paper.practiceSet', 'paper.publicationSitting',
                'paper.workbook', 'paper.workbookFirst')
        english = json.loads((SITE / 'locale/en.json').read_bytes())
        for code, language in registry().items():
            with self.subTest(code=code):
                messages = {**english, **json.loads((SITE / f'locale/{code}.json').read_bytes())}
                text = language['name'] + ''.join(messages[k] for k in keys) + 'astraJLPT 0123456789/·\u00a0'
                # Han and CJK punctuation retain the browser's existing serif fallback.
                text = re.sub(r'[\u3000-\u303f\u3400-\u9fff]', '', text)
                if code == 'ar':
                    # The platform shapes Arabic. LRI and PDI are invisible bidi controls.
                    # Keep testing all Latin text and dates against the packaged face.
                    text = re.sub(r'[\u0600-\u06ff\u2066\u2069]', '', text)
                family = 'TimesNewRoman' if code == 'vi' else 'Georgia'
                self.assertFalse(set(text) - set(FACES[family + '-Regular.woff2'][2]))

    def test_shared_faces_ignore_ui_literals_but_keep_reader_and_role_demand(self):
        import shared_font_roles as roles
        parts={'AstraMessages':'{"name":"繁體中文"}'.encode(),
               'locale.js':'const label="取消選取";'.encode(),
               'app.js':r'const marker="橋\u68ee";'.encode()}
        with tempfile.TemporaryDirectory() as folder, patch.object(roles,'app_sources',return_value=parts):
            site=Path(folder);assets=site/'assets';assets.mkdir()
            bundle=assets/'app.js'
            bundle.write_bytes(b'\n'.join(parts.values()))
            (assets/'other.js').write_text('const label="空";','utf8')
            (assets/'shared.css').write_text(r'.mark::before{content:"\5C71"}','utf8')
            # A translated character can still be needed by a particular paper role.
            scan={'characters':{roles.FACES[0]:'中'}}
            demand=roles.demand(site,scan)
            for name in roles.FACES:
                with self.subTest(name=name):
                    needed=demand[name]
                    self.assertTrue(set(map(ord,'橋森空山問'))<=needed)
                    self.assertTrue(set(map(ord,'繁體取消選取')).isdisjoint(needed))
                    self.assertEqual(ord('中') in needed,name==roles.FACES[0])
            bundle.write_bytes(bundle.read_bytes()+'未知'.encode())
            with self.assertRaisesRegex(ValueError,'Installed app.js differs'):
                roles.demand(site,scan)

    def test_installed_shared_literals_respect_font_omissions(self):
        import shared_font_roles as roles
        removed=json.loads(roles.CONTRACT.read_bytes())['removed']
        for name,needed in roles.demand(SITE,{'characters':{}}).items():
            with self.subTest(name=name):
                self.assertEqual(set(removed[name])&set(map(chr,needed)),set())

    def test_role_omissions_are_limited_to_unchanged_papers(self):
        from reader_font_extensions import unused_han
        from shared_font_roles import FACES,han
        model=rebuild.web.compose('N1_12_2026')
        omissions=unused_han(model)
        self.assertEqual(set(omissions),set(FACES))
        for name,chars in omissions.items():
            with self.subTest(name=name), TTFont(SITE/'assets/fonts'/name) as font:
                self.assertTrue(chars and all(han(ord(ch)) for ch in chars))
                self.assertTrue(set(map(ord,chars)).isdisjoint(font.getBestCmap()))
        self.assertEqual(unused_han(dict(model,unit='future')), {})
        self.assertEqual(unused_han(dict(model,document={'sections':[]})), {})

    def test_all_paper_faces_are_covered_and_ui_font_is_not_trimmed(self):
        import font_subsets as optimize
        from reader_font_extensions import CONTRACT

        shared = set(optimize.TARGETS)
        supplemental = set()
        for unit, bindings in json.loads(CONTRACT.read_bytes()).items():
            self.assertIn(unit, contract()['owners'])
            for logical, row in bindings.items():
                with self.subTest(unit=unit, logical=logical):
                    self.assertEqual(logical, fonts.logical_font_target(row['source_sha256'], row['font_index']))
                    base = Path(fonts.installed_asset(logical, SITE))
                    self.assertIn(base.name, shared)
                    extension = Path(row['path'])
                    self.assertEqual(extension.parent, Path('assets/fonts'))
                    self.assertEqual(fonts.font_digest(SITE/extension), row['sha256'])
                    with TTFont(SITE/base) as original, TTFont(SITE/extension) as extra:
                        self.assertEqual(extra.flavor, 'woff2')
                        self.assertEqual(sorted(extra.getBestCmap()), row['codepoints'])
                        self.assertTrue(set(row['codepoints']).isdisjoint(original.getBestCmap()))
                    supplemental.add(extension.name)

        from interface_fonts import FACES
        ui = {'RobotoMono-Regular.woff2', *FACES}
        self.assertTrue(ui.isdisjoint(shared | supplemental))
        self.assertTrue(shared.isdisjoint(supplemental))
        installed = {p.name for p in (SITE/'assets/fonts').glob('*.woff2')}
        self.assertEqual(shared | supplemental | ui, installed)

    def test_uncovered_character_is_detected_after_consolidation(self):
        import first_reader
        from reader_font_extensions import unused_han
        from paper_fonts import RYUMIN, sources
        unit='N3_12_2026'
        model=copy.deepcopy(rebuild.web.compose(unit))
        self.assertTrue(unused_han(model))
        row,index=sources()[RYUMIN][0]
        with TTFont(ROOT/row['path'],fontNumber=index) as native, TTFont(SITE/'assets/fonts'/RYUMIN) as web:
            cp=next(c for c in native.getBestCmap() if 0x4e00<=c<=0x9fff and c not in web.getBestCmap())
        section=model['document']['sections'][0]
        model['document']['sections']=[dict(section,heading=chr(cp),items=[])]
        self.assertEqual(unused_han(model),{})
        with patch.object(first_reader.web,'compose',return_value=model):
            with self.assertRaisesRegex(ValueError,'Web font supplements differ'):
                first_reader.check_fonts([unit])

    def test_secondary_ryumin_uses_the_shared_cache_url(self):
        from paper_fonts import RYUMIN, KYOKASHO
        from paper_font_profiles import FACE
        large=fonts.installed_profile(rebuild.web.compose('N1_12_2026'),SITE)[1]
        url=re.search(rb'font-family:"Body";src:url\(("[^"]+")',large)[1]
        expected={'N4_workbook_2018':{'BodyLatin','OptionNumeral'},
                  'N5_07_2025':{'OptionNumeral'},'N5_workbook_2018':{'OptionNumeral'},
                  'N3_1991':set(),'N4_1991':set()}
        for unit,roles in expected.items():
            with self.subTest(unit=unit):
                name,data=fonts.installed_profile(rebuild.web.compose(unit),SITE)
                faces=dict(FACE.findall(data.decode()))
                self.assertEqual((faces['Body'],faces['Choice']),(KYOKASHO,KYOKASHO))
                self.assertEqual({key for key,value in faces.items() if value==RYUMIN},roles)
                for role in roles:
                    self.assertIn(b'font-family:"'+role.encode()+b'";src:url('+url,data)

    def test_supplement_codepoints_and_layout_are_kept_in_native_faces(self):
        from shared_font_roles import CONTRACT
        plan=json.loads(CONTRACT.read_bytes())
        self.assertEqual(set(plan['documents']),set(contract()['owners']))
        self.assertTrue(plan['reserved'])
        for name,face in plan['faces'].items():
            with self.subTest(name=name), TTFont(SITE/'assets/fonts'/name) as font:
                self.assertEqual(font.flavor,'woff2')
                self.assertEqual(set(font.getBestCmap()),set(map(ord,face['characters'])))
                self.assertTrue(set(map(ord,plan['reserved'].get(name,'')))<=set(font.getBestCmap()))

    def test_corpus_includes_linked_scripts_css_and_all_declaring_pages(self):
        import font_subsets as optimize
        work=ROOT/'pdf-render/work';work.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=work) as folder:
            site=Path(folder);(site/'assets').mkdir();(site/'papers').mkdir()
            (site/'assets/fonts.css').write_text('@font-face{src:url("fonts/fixture.woff2")} .mark::before{content:"\\4E09"}','utf-8')
            (site/'assets/questions.js').write_text('const text="\\u4e8c";','utf-8')
            markup='<link href="../assets/fonts.css" rel="stylesheet"/><script src="../assets/questions.js"></script>'
            (site/'papers/a.html').write_text(markup+'一','utf-8');(site/'papers/b.html').write_text(markup+'四&#x4e94;','utf-8')
            (site/'unrelated.html').write_text('🧬','utf-8')
            result=optimize.corpora(site,['fixture.woff2'])['fixture.woff2']
            self.assertTrue(set(map(ord,'一二三四五'))<=result['characters'])
            self.assertNotIn(ord('🧬'),result['characters'])
            self.assertEqual(len(result['pages']),2)

    def test_trim_prepares_in_memory_and_is_repeatable(self):
        import font_subsets as optimize
        work=ROOT/'pdf-render/work';work.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=work) as folder:
            site=Path(folder);(site/'assets/fonts').mkdir(parents=True);(site/'papers').mkdir()
            name='RobotoMono-Regular.woff2';payload=(SITE/'assets/fonts'/name).read_bytes()
            (site/'assets/fonts'/name).write_bytes(payload)
            css='@font-face{font-family:"UI";src:url("fonts/'+name+'?v='+hashlib.sha256(payload).hexdigest()[:12]+'")}';(site/'assets/fonts.css').write_text(css,'utf-8')
            html='<link href="../assets/fonts.css?v='+hashlib.sha256(css.encode()).hexdigest()[:12]+'" rel="stylesheet"><p>ABCD 1234</p>'
            (site/'papers/a.html').write_text(html,'utf-8')
            with patch.object(Path,'write_bytes',side_effect=AssertionError('Unexpected write')),patch.object(Path,'write_text',side_effect=AssertionError('Unexpected write')):
                outputs,report=optimize.prepare(site,[name])
            self.assertLess(report['after_bytes'],report['before_bytes'])
            self.assertEqual(set(outputs),{'assets/fonts/'+name,'assets/fonts.css','papers/a.html'})
            for key,data in outputs.items():(site/key).write_bytes(data)
            repeated,second=optimize.prepare(site,[name]);self.assertEqual(repeated,{})
            self.assertTrue(second['fonts'][0]['outlines_advances_and_line_metrics_equal'])

    def test_removed_required_glyph_and_changed_advance_are_rejected(self):
        from io import BytesIO
        import font_subsets as optimize
        original=(SITE/'assets/fonts/RobotoMono-Regular.woff2').read_bytes()
        candidate,proof=optimize.subset_payload(original,{ord('A')})
        with self.assertRaisesRegex(ValueError,'coverage lost'):
            optimize.verify_subset(original,candidate,{ord('A'),ord('B')})
        font=TTFont(BytesIO(candidate));glyph=font.getBestCmap()[ord('A')]
        advance,bearing=font['hmtx'][glyph];font['hmtx'][glyph]=(advance+1,bearing)
        out=BytesIO();font.save(out);font.close()
        with self.assertRaisesRegex(ValueError,'advance changed'):
            optimize.verify_subset(original,out.getvalue(),{ord('A')})


if __name__=='__main__':unittest.main()
