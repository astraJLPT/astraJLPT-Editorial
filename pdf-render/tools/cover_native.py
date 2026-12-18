"""Native covers from resolved editorial facts and level geometry; no prototype reads."""
from pathlib import Path
import re
BASE=Path(__file__).resolve().parents[1]

def escape(s):
    return ''.join({'\\':r'\textbackslash{}','{':r'\{','}':r'\}','%':r'\%','&':r'\&','#':r'\#','_':r'\_','$':r'\$','~':r'\textasciitilde{}','^':r'\textasciicircum{}'}.get(c,c)for c in s)
def generate(m, family, common, tex_path):
    kind = m.get('publication', {}).get('kind')
    if kind == 'sample':
        from h28_publication_cover import generate as generate_publication
        return generate_publication(m, common, tex_path)
    if m.get('coverage') == 'partial_available_written':
        return generate_partial(m, common, tex_path)
    if kind in ('workbook', 'practice_set'):
        heading, minutes, reading = workbook_heading(m)
        m['printed_minutes'] = minutes
    else:
        heading, minutes, reading = None, m['minutes'], m['minute_reading']
    fam=family['native']
    g=family['geometry']
    # Vector frame is identified by area. All rule coordinates are in PDF bp.
    frame=max([r['rect_pt']for r in fam['rules']if r['kind']=='rect'],key=lambda r:(r[2]-r[0])*(r[3]-r[1]))
    a,b,c,d=frame;left,top,right,bottom=g['frame_mm'];sx=(right-left)/(c-a);sy=(bottom-top)/(d-b)
    def X(x):return left+(x-a)*sx
    fieldsrc=sorted(set(round(r['points'][0][1],2)for r in fam['rules']if r['kind']=='line'and abs(r['points'][0][1]-r['points'][1][1])<.01 and r['points'][0][1]>d))
    fielddst=g['field_line_y_mm']
    def Y(y):
        knots=[(b,top),(d,bottom)]+list(zip(fieldsrc,fielddst))
        for (y0,v0),(y1,v1) in zip(knots,knots[1:]):
            if y0<=y<=y1:return v0+(y-y0)*(v1-v0)/(y1-y0)
        if y<b:return top+(y-b)*25.4/72
        return knots[-1][1]+(y-knots[-1][0])*25.4/72
    def scaleY(y):return sy/(25.4/72)if b<=y<=d else 1
    lines=[]
    def run(x,y,w,size,font,t):
        lines.append('\\Run{%.5f}{%.5f}{%.5f}{%.5f}{%s}{%s}'%(x,y,w,size,font,escape(t)))
    spans=fam['spans']
    if m.get('rendition',{}).get('variant')=='norubi':
        from norubi_covers import spans as norubi_spans
        spans,removed=norubi_spans(fam)
        m['removed_cover_reading_spans']=removed
    if kind == 'practice_set':
        spans = without_time(spans)
    for s in spans:
        # Replace row 4 English as one native sentence to preserve word spaces across split source runs.
        if 585<s['y_pt']<598 and (s['text'].isascii() or s['role']=='page_count'):
            if s['text']=='This':
                run(X(s['x_pt']),Y(s['y_pt']),58,9.2,'Latin',f'This question booklet has {m["displayed_body_folios"]} pages.')
            continue
        t=s['text'].replace('{pages}',str(m['displayed_body_folios'])).replace('{minutes}',str(minutes)).replace('{minute_reading}',reading)
        t=re.sub(r'has(\d+)pages\.',r'has \1 pages.',t)
        # Standardize item and field numerals to actual text; retain their native rule boxes separately.
        if s['role']=='page_count' and t.isdigit():t=str(m['displayed_body_folios'])
        run(X(s['x_pt']),Y(s['y_pt']),s['width_pt']*sx,(g['level_cap_height_mm']*72/25.4/.716 if s['text']==m['level'] else s['size_bp']*scaleY(s['y_pt'])),('SansBold' if s['font']=='Heavy' and t.isascii() else s['font']),t)
    for r in fam['rules']:
        if r['kind']=='rect':
            x0,y0,x1,y1=r['rect_pt'];lines.append('\\RuleRect{%.5f}{%.5f}{%.5f}{%.5f}{%.5f}'%(X(x0),Y(y0),X(x1)-X(x0),Y(y1)-Y(y0),r['width_bp']))
        else:
            (x0,y0),(x1,y1)=r['points'];lines.append('\\RuleLine{%.5f}{%.5f}{%.5f}{%.5f}{%.5f}'%(X(x0),Y(y0),X(x1),Y(y1),r['width_bp']))
    if heading:
        lines.append(centered(47.5, 20, 'Date', heading))
        if kind == 'practice_set':
            lines.append(centered(121, 19, 'Date', f'({m["question_count"]} questions in the full set)'))
            from public_paths import CONTAINED
            year, count = CONTAINED[m['unit']]
            extra = m['question_count'] - count
            lines.append(centered(285, 10, 'Latin',
                                  f'This practice set includes all {count} scored questions from the {year} workbook and {extra} additional questions.'))
    else:
        datew=88 if m['measurement_family']=='exam_2018_N2'else 58
        run(105-datew/2,47.5,datew,(34 if m['measurement_family']=='exam_2018_N2' else 26),'Date',f'( {" ".join(m["date_label"])} )')
    if m['code']:
        lines.append('\\CodeCircle{14.5}{13.8}{%s}'%m['code'])
    if m['copyright_year']:
        run(18.5,284.7,173,8,'Latin',f'Copyright ©{m["copyright_year"]} The Japan Foundation, and Japan Educational Exchanges and Services. All Rights Reserved.')
        run(18.5,288.3,140,8,'Latin','Any reproduction or representation by any means, in whole or in part, is strictly prohibited.')
    lines.append(r'\EditorialMark')
    p=Path(tex_path)
    p.write_text('\\def\\CoverMarkOpacity{'+str(common['mark']['opacity'])+'}\n'+'\\def\\CoverMarkSize{'+str(common['mark']['size_bp'])+'}\n'+r'\documentclass[a4paper]{article}'+'\n'+r'\input{'+(BASE/'tex/cover-components.tex').as_posix()+'}\n'+r'\begin{document}\null'+'\n'+r'\AddToShipoutPictureFG*{\AtPageUpperLeft{\setlength{\unitlength}{1mm}'+'\n'+'\n'.join(lines)+'\n}}\n'+r'\end{document}'+'\n',encoding='utf-8')
    return p


# The printed durations are the same in both official workbook volumes.
# Keep these separate from the editorial's (absent) sitting and exam time.
WORKBOOK_TIMES = {
    'N1': {'combined_written': (110, 'ぷん')},
    'N2': {'combined_written': (105, 'ふん')},
    'N3': {'vocabulary': (30, 'ぷん'), 'language_knowledge': (70, 'ぷん')},
    'N4': {'vocabulary': (30, 'ぷん'), 'language_knowledge': (60, 'ぷん')},
    'N5': {'vocabulary': (25, 'ふん'), 'language_knowledge': (50, 'ぷん')},
}


def workbook_heading(m):
    from public_paths import publication
    pub = m['publication']
    expected = publication(m['unit'])
    if (not expected or expected['level'] != m['level']
            or any(pub.get(k) != expected[k] for k in ('kind', 'id', 'year', 'title', 'sitting'))):
        raise ValueError('Workbook cover requires the exact admitted registry identity')
    if any(m.get(k) is not None for k in ('minutes', 'date_label', 'code', 'copyright_year')):
        raise ValueError('Workbook front must not inherit sitting details')
    if pub['kind'] == 'practice_set':
        from h28_publication_cover import validate_front
        validate_front(m)
        return '2011/2012 · Expanded Practice Set', None, ''
    minutes, reading = WORKBOOK_TIMES[m['level']][m['booklet_id']]
    return f'{pub["year"]} · {pub["title"]}', minutes, reading


def without_time(spans):
    """Remove the parenthesized time as a unit, including the kana suffix on N3V."""
    index, = (i for i, span in enumerate(spans) if span['role'] == 'time')
    if spans[index-1]['text'] != '（' or spans[index+1]['text'] not in ('分）', '{minute_reading}）'):
        raise ValueError('Unexpected practice set timing row')
    return spans[:index-1] + spans[index+2:]


def centered(y, size, font, text):
    return (r'\put(105,-%s){\makebox(0,0)[b]{\%s\fontsize{%sbp}{%sbp}\selectfont %s}}'
            % (y, font, size, size, escape(text)))


def generate_partial(m, common, tex_path):
    """Explicit untimed fronts for the two bounded N3 recoveries."""
    december = m['unit'] == 'N3_12_2026'
    expected = {'vocabulary': 5, 'language_knowledge': 5} if december else {'vocabulary': 6, 'language_knowledge': 14}
    if (m['unit'] not in ('N3_07_2026', 'N3_12_2026') or m['level'] != 'N3'
            or m['booklet_id'] not in expected or m['recovered_questions'] != expected[m['booklet_id']]
            or m['minutes'] is not None or not m.get('partial_warning') or m.get('publication')):
        raise ValueError('Partial front requires the exact untimed N3 recovery')
    vocabulary = m['booklet_id'] == 'vocabulary'
    title = '言語知識（文字・語彙）' if vocabulary else '言語知識（文法）'
    english = 'Vocabulary: 6 recovered questions' if vocabulary else 'Grammar: 14 recovered questions'
    date = 'July 2026 · available recovered content'
    scope = 'One recovered worked example is included in Grammar.'
    if december:
        date = 'December 2026 · reconstructed practice questions'
        english = ('5 vocabulary questions reconstructed from Chinese translations' if vocabulary
                   else '5 grammar questions reconstructed from worked solutions')
        scope = 'Full N3 timing for reference only · 30 min vocabulary / 70 min grammar and reading'
    def run(y, size, font, text):
        return '\\put(105,-%s){\\makebox(0,0){\\%s\\fontsize{%sbp}{%sbp}\\selectfont %s}}' % (y, font, size, size, escape(text))
    lines = [run(40, 19, 'SansBold', '日本語能力試験 N3'),
             run(64, 23, 'Heavy', '部分復元・練習用'),
             run(86, 21, 'SansBold', 'PARTIAL PRACTICE'),
             run(106, 15, 'Latin', date),
             r'\RuleLine{27}{127}{183}{127}{0.7}',
             run(146, 18, 'SansBold', title), run(165, 14, 'Latin', english),
             run(188, 12, 'SansBold', '問題番号の欠番は原資料の復元状況によるものです。'),
             run(205, 11, 'Latin', 'Original numbering gaps are preserved.'),
             run(219, 11, 'Latin', 'No recovered reading passages. This is not a complete paper.'),
             run(233, 11, 'Latin', scope),
             run(251, 11, 'Latin', f'This editorial booklet: {m["displayed_body_folios"]} body page' + ('s' if m['displayed_body_folios'] != 1 else '')),
             r'\EditorialMark']
    p = Path(tex_path)
    p.write_text('\\def\\CoverMarkOpacity{' + str(common['mark']['opacity']) + '}\n'
        + '\\def\\CoverMarkSize{' + str(common['mark']['size_bp']) + '}\n'
        + r'\documentclass[a4paper]{article}' + '\n'
        + r'\input{' + (BASE / 'tex/cover-components.tex').as_posix() + '}\n'
        + r'\begin{document}\null' + '\n'
        + r'\AddToShipoutPictureFG*{\AtPageUpperLeft{\setlength{\unitlength}{1mm}' + '\n'
        + '\n'.join(lines) + '\n}}\n' + r'\end{document}' + '\n', encoding='utf-8')
    return p
