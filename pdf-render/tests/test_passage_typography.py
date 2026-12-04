"""Checks for native word boundaries and HTML passage typography."""
from pathlib import Path
import sys
import unittest

from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'pdf-render/web-tools'), str(ROOT / 'pdf-render/tools')]
from richtex import unbox_adjacent_commas
from semantic_html import paired_frames, wrap_tail
from tex_html import render_heading


class PassageTypography(unittest.TestCase):
    def test_scene_and_continuation_have_different_line_starts(self):
        for unit, question in [('N1_07_2025','vocab-q039'), ('N3_12_2022','reading-q001')]:
            with self.subTest(unit=unit):
                page=BeautifulSoup((ROOT/f'astraJLPT/papers/{unit}.html').read_text('utf-8'),'html.parser')
                markers=page.select(f'#{question} .question-content > br + .stem-paragraph-indent')
                self.assertEqual(len(markers),1)
                self.assertEqual(markers[0]['aria-hidden'],'true')
        page=BeautifulSoup((ROOT/'astraJLPT/papers/N2_12_2020.html').read_text('utf-8'),'html.parser')
        for question in ('vocab-q035','vocab-q039'):
            self.assertIsNotNone(page.select_one(f'#{question} .question-content > br + [data-answer-blank]'))

    def test_original_notice_and_letter_geometry(self):
        notice=BeautifulSoup((ROOT/'astraJLPT/papers/N3_12_2020.html').read_text('utf-8'),'html.parser')
        panel=notice.select_one('#reading-b004 .notice-frame')
        self.assertIsNotNone(panel)
        self.assertEqual([n.get_text()[:3] for n in panel.select('.printed-instruction-line')],['ゴミ袋'])
        self.assertEqual(len(panel.select('.document-metadata-row')),5)
        letter=BeautifulSoup((ROOT/'astraJLPT/papers/N3_12_2021.html').read_text('utf-8'),'html.parser')
        block=letter.select_one('#reading-b004')
        self.assertIsNotNone(block.select_one(':scope > .passage-label'))
        self.assertEqual(len(block.select('.notice-frame [data-document-group="body"]')),1)

    def test_vertical_soft_wraps_stay_inside_their_paragraph(self):
        from model import digest
        from semantic_html import prepare_semantic_value
        from vertical_flow import prepare

        source = {'html': '（4）<br><br>記憶を含<br>んだ。<br><br>次の段落。'}
        marked = prepare(source, {'content_sha256': digest(source), 'join_br_indices': [2]})
        value = prepare_semantic_value(marked, {}, {}, 'passage')
        paragraphs = BeautifulSoup(value['html'], 'html.parser').find_all('p')
        self.assertEqual([p.get_text() for p in paragraphs], ['（4）', '記憶を含んだ。', '次の段落。'])
        self.assertIsNotNone(paragraphs[1].select_one('br[data-vertical-soft-break="true"]'))

    def test_july_2022_n1_reader_passage_endings(self):
        reader = ROOT / 'astraJLPT/papers/N1_07_2022.html'
        soup = BeautifulSoup(reader.read_text(encoding='utf-8'), 'html.parser')
        vertical = soup.select('#reading-b004 .vertical-frame > p')
        self.assertEqual(len(vertical), 1)
        self.assertIn('含んだ「私の記憶」', vertical[0].get_text())
        self.assertEqual(len(vertical[0].select('br.source-joined-break')), 8)
        horizontal = soup.select('#reading-b010 > p')
        self.assertIn('それに対して人間はきちんと責任を取らなければならない。', horizontal[-1].get_text())
        self.assertTrue(horizontal[-2].get_text().endswith('共生関係とも呼べる。'))
        self.assertIsNotNone(soup.select_one('#reading-b010 > .reading-notes'))

    def test_n4_cloze_matches_printed_height_and_depth_in_both_editions(self):
        import fitz
        from public_paths import site_pdf

        # In the 2018 N4 grammar reference, the five inline frames on physical
        # page 8 are 19.05 PDF points high and descend 4.67 points below text.
        for variant in ('regular', 'norubi'):
            with self.subTest(variant=variant), fitz.open(ROOT/'astraJLPT'/site_pdf('N4_workbook_2018',variant)) as doc:
                page=next(p for p in doc if p.search_for('水泳'))
                glyphs=page.get_text('rawdict')['blocks']
                baselines=[c['origin'] for b in glyphs for line in b.get('lines',[]) for span in line['spans']
                           if 10<span['size']<17 for c in span['chars'] if 'ぁ'<=c['c']<='ヿ' or '一'<=c['c']<='龯']
                rules=[d for d in page.get_drawings() if 35<d['rect'].width<38 and d['rect'].height<.02 and d['rect'].y0>155]
                self.assertEqual(len(rules),10)
                depths=[]
                for top,bottom in zip(rules[::2],rules[1::2]):
                    box=top['rect']
                    edge=bottom['rect'].y0+bottom['width']/2
                    self.assertAlmostEqual(edge-(box.y0-top['width']/2),19.05,delta=.03)
                    nearby=[(min(abs(x-box.x0),abs(x-box.x1)),y) for x,y in baselines
                            if not box.x0<x<box.x1 and edge-8<y<edge]
                    if nearby:depths.append(edge-min(nearby)[1])
                self.assertGreaterEqual(len(depths),3)
                for depth in depths:self.assertAlmostEqual(depth,4.67,delta=.04)

    def test_measured_gaps_and_natural_corner_brackets_reach_both_formats(self):
        from inline_layout import prepare_inline
        from model import compose, digest
        from richtex import RichTeX
        from tex_html import render_inline

        source = 'に「こま屋」に。午後3時'
        value = prepare_inline(source, {
            'content_sha256': digest(source),
            'fullwidth_corner_quotes': ['「こま屋」'],
            'measured_gaps': [{'text': '午後3時', 'after': '午後', 'width_em': 0.8}],
        })
        soup = BeautifulSoup(render_inline(value, compose('N4_07_2021')), 'html.parser')
        gap = soup.select_one('[data-inline-gap-em]')
        self.assertIn('display:inline-block', gap['style'])
        self.assertIn('width:0.8em', gap['style'])
        brackets = soup.select('[data-fullwidth-bracket]')
        self.assertEqual([b.get_text() for b in brackets], ['「', '」'])
        for bracket in brackets:
            self.assertIn('font-feature-settings:"palt" 0', bracket['style'])
        native = RichTeX(ROOT).value(value)
        self.assertEqual(native.count(r'\addjfontfeatures{RawFeature={-palt}}'), 2)
        self.assertIn(r'\hspace{0.8em}', native)

    def test_framed_word_groups_keep_natural_pitch_and_authored_alignment(self):
        from section_html import present

        soup = BeautifulSoup(
            '<section class="reading-passage"><h3>お知らせ</h3><p><span class="wakachi">'
            'きょうしつに</span></p><p class="passage-author">アリ</p></section>'
            '<section class="reading-passage"><p>連続した文章。</p></section>', 'html.parser')
        present(soup, {'section_count': 2, 'frame_style': 'box'}, {})
        spaced, continuous = soup.select('.document-section')
        self.assertIn('text-align:start', spaced['style'])
        self.assertNotIn('text-align:', continuous['style'])
        self.assertIn('text-align:center', spaced.h3['style'])
        self.assertIn('text-align:right', spaced.select_one('.passage-author')['style'])

    def test_unboxed_example_choices_leave_the_answer_table_intact(self):
        from example_layout import prepare_ordinary_choices
        from model import compose
        from tex_html import render_inline

        model = compose('N4_07_2021')
        model['modern_wakachi'] = True
        value = prepare_ordinary_choices('（れい）\n1 あ\n2 い\n3 う\n4 え', [1, 2, 3, 4])
        value['html'] += '<table><tr><td>（れい）</td><td>①②③●</td></tr></table>'
        soup = BeautifulSoup(render_inline(value, model, 'example'), 'html.parser')
        cells = soup.select('.example-native-options > span')
        self.assertEqual([''.join(c.get_text().split()) for c in cells], ['1あ', '2い', '3う', '4え'])
        self.assertEqual([table.get_text() for table in soup.find_all('table')], ['（れい）①②③●'])
        for cell in cells:
            gap = cell.select_one('.mixed-word-space.wakachi-gap')
            self.assertEqual(gap['data-native-space-em'], '0.4')
            self.assertIn('calc(var(--nominal-em) * 0.4)', gap['style'])

    def test_numbered_example_columns_keep_only_their_own_spaces(self):
        from richtex import RichTeX

        renderer = RichTeX(ROOT, word_space_em=0.4)
        renderer.modern_wakachi = renderer.keep_spaced_words = renderer.passage_word_flow = True
        renderer.example_choice_numerals = True
        choices = ['1　スプーン　です', '2　ストーブ', '3　デパート', '4　ニュース']
        row = renderer.example('　　'.join(choices), 'ordinary')
        self.assertEqual(row.count(r'\ExampleChoiceNumber{'), 4)
        self.assertIn(r'\mbox{スプーン}\hskip 1em\relax \mbox{です}', row)
        self.assertNotIn(r'\hskip 2.0em', row)

    def test_native_word_final_commas_keep_japanese_spacing(self):
        pairs = [
            (r'\mbox{て、}\mbox{下}', r'\mbox{て}、\mbox{下}'),
            (r'\mbox{て、}\allowbreak{}\ruby{下}{した}', r'\mbox{て}、\allowbreak{}\ruby{下}{した}'),
            (r'\mbox{から、}い', r'\mbox{から}、い'),
            (r'\mbox{、}1', '、1'),
            (r'\mbox{て、}\hspace{.3em}下', r'\mbox{て、}\hspace{.3em}下'),
            (r'\mbox{て、}\par', r'\mbox{て、}\par'),
        ]
        for source, expected in pairs:
            with self.subTest(source=source):
                self.assertEqual(unbox_adjacent_commas(source), expected)
                self.assertEqual(unbox_adjacent_commas(expected), expected)

    def test_comma_before_ruby_and_selector_uses_normal_heading_text(self):
        from model import compose
        model = compose('N5_12_2025')
        value = {'html': '見て、<ruby>下<rt>した</rt></ruby>。答えは、1・2・3・4から、いちばん'}
        soup = BeautifulSoup(render_heading(value, model, 'reading-s06', prepared=True), 'html.parser')
        self.assertEqual(soup.get_text().count('、'), 3)
        self.assertTrue(soup.find('rt', string='した'))
        self.assertFalse(soup.find('span', class_='heading-punctuation', string='、'))

    def test_quoted_underlines_cover_the_same_words_in_the_passage_and_question(self):
        from model import compose, Projection
        cases = [
            ('N1_2002', 'reading-b001', 'reading-q003', '演劇を創るということは、ラブレターを書くようなものだ'),
            ('N2_12_2013', 'reading-b005', 'reading-q005', 'この2タイプ'),
            ('N2_07_2025', 'reading-b011', 'reading-q016', '「分かる」とは「分ける」ことだ'),
            ('N2_07_2026', 'reading-b009', 'reading-q064', 'おすすめだ'),
        ]
        for unit, passage, question, phrase in cases:
            with self.subTest(unit=unit):
                sections = compose(unit)['canonical_editorial']['sections']
                items = {item['id']: item for section in sections for item in section['items']}
                for field in (items[passage]['content'], items[question]['stem']):
                    soup = BeautifulSoup(field['html'], 'html.parser')
                    marked = [Projection({'html': str(n)}).text.replace(' ', '') for n in soup.find_all('u')]
                    self.assertIn(phrase, marked)

    def test_passage_uses_existing_border_and_excludes_citation(self):
        soup = BeautifulSoup(
            '<p class="context-intro">導入</p><div class="source-native-frame" data-native-frame="box">'
            '<p>本文</p></div><p><span data-paragraph-role="citation">出典</span></p>', 'html.parser')
        frame = wrap_tail(soup, 'cloze-frame')
        self.assertEqual(frame.get_text(), '本文')
        self.assertEqual(len(soup.select('.cloze-frame, .source-native-frame')), 1)
        self.assertIn('text-align:right', soup.select_one('[data-paragraph-role]').parent['style'])

    def test_paired_passages_each_keep_their_own_frame_shape(self):
        soup = BeautifulSoup(
            '<p>A</p><div data-native-frame="rules"><p>甲</p></div><p></p>'
            '<p>B</p><div data-native-frame="box"><p>乙</p></div><p></p>', 'html.parser')
        paired_frames(soup, {})
        frames = soup.select('.paired-frame')
        self.assertEqual([f['data-frame-style'] for f in frames], ['horizontal_rules', 'box'])
        self.assertEqual([f.get_text() for f in frames], ['甲', '乙'])
        self.assertFalse(soup.select('[data-native-frame]'))


if __name__ == '__main__':
    unittest.main()
