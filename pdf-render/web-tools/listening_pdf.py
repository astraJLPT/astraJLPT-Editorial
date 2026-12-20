"""Rebuild the regular and no-rubi listening papers offline from the installed readers."""
import argparse
import calendar
from itertools import chain
import re
import sys

import pymupdf as pdf

from listening import ROOT, RUBI, SITE, require
from listening_catalog import PDF_FOLDERS, PDF_ONLY, sessions_by_id
from listening_paper import EXAMPLES, SCAN_FIGURES, read
from listening_typeset import MID, W, Sheet, booklet, programs, width

# Hard line breaks and first-line indents follow the printed directions.
INTRO = {
    1: [
        '　[問題|もんだい]１では、まず[質問|しつもん]を[聞|き]いてください。それから[話|はなし]を[聞|き]いて、[問題用紙|もんだいようし]の１から４の[中|なか]から、',
        '[最|もっと]もよいものを[一|ひと]つ[選|えら]んでください。'],
    2: [
        '　[問題|もんだい]２では、まず[質問|しつもん]を[聞|き]いてください。そのあと、[問題用紙|もんだいようし]のせんたくしを[読|よ]んでください。',
        '[読|よ]む[時間|じかん]があります。それから[話|はなし]を[聞|き]いて、[問題用紙|もんだいようし]の１から４の[中|なか]から、[最|もっと]もよいものを[一|ひと]つ',
        '[選|えら]んでください。'],
    3: [
        '　[問題|もんだい]３では、[問題用紙|もんだいようし]に[何|なに]も[印刷|いんさつ]されていません。この[問題|もんだい]は、[全体|ぜんたい]としてどんな[内容|ないよう]かを',
        '[聞|き]く[問題|もんだい]です。[話|はなし]の[前|まえ]に[質問|しつもん]はありません。まず[話|はなし]を[聞|き]いてください。それから、[質問|しつもん]と',
        'せんたくしを[聞|き]いて、１から４の[中|なか]から、[最|もっと]もよいものを[一|ひと]つ[選|えら]んでください。'],
    4: [
        '　[問題|もんだい]４では、[問題用紙|もんだいようし]に[何|なに]も[印刷|いんさつ]されていません。まず[文|ぶん]を[聞|き]いてください。それから、',
        'それに[対|たい]する[返事|へんじ]を[聞|き]いて、１から３の[中|なか]から、[最|もっと]もよいものを[一|ひと]つ[選|えら]んでください。'],
    5: [
        '　[問題|もんだい]５では、[長|なが]めの[話|はなし]を[聞|き]きます。この[問題|もんだい]には[練習|れんしゅう]はありません。',
        '　[問題用紙|もんだいようし]にメモをとってもかまいません。'],
}
N3_INTRO = {
    1: [line.replace('[一|ひと]つ[選|えら]んで', '[一|ひと]つえらんで') for line in INTRO[1]],
    2: [
        '　[問題|もんだい]２では、まず[質問|しつもん]を[聞|き]いてください。そのあと、[問題用紙|もんだいようし]を[見|み]てください。[読|よ]む[時間|じかん]が',
        'あります。それから[話|はなし]を[聞|き]いて、[問題用紙|もんだいようし]の１から４の[中|なか]から、[最|もっと]もよいものを[一|ひと]つえらんで',
        'ください。'],
    3: [
        '　[問題|もんだい]３では、[問題用紙|もんだいようし]に[何|なに]もいんさつされていません。この[問題|もんだい]は、ぜんたいとしてどんな',
        'ないようかを[聞|き]く[問題|もんだい]です。[話|はなし]の[前|まえ]に[質問|しつもん]はありません。まず[話|はなし]を[聞|き]いてください。それから、',
        '[質問|しつもん]とせんたくしを[聞|き]いて、１から４の[中|なか]から、[最|もっと]もよいものを[一|ひと]つえらんでください。'],
    4: [
        '　[問題|もんだい]４では、えを[見|み]ながら[質問|しつもん]を[聞|き]いてください。やじるし（➡）の[人|ひと]は[何|なん]と[言|い]いますか。',
        '１から３の[中|なか]から、[最|もっと]もよいものを[一|ひと]つえらんでください。'],
    5: [
        '　[問題|もんだい]５では、[問題用紙|もんだいようし]に[何|なに]もいんさつされていません。まず[文|ぶん]を[聞|き]いてください。それから、',
        'そのへんじを[聞|き]いて、１から３の[中|なか]から、[最|もっと]もよいものを[一|ひと]つえらんでください。'],
}
LONG = [
    '　[問題用紙|もんだいようし]に[何|なに]も[印刷|いんさつ]されていません。まず[話|はなし]を[聞|き]いてください。それから、[質問|しつもん]とせんたくしを',
    '[聞|き]いて、１から４の[中|なか]から、[最|もっと]もよいものを[一|ひと]つ[選|えら]んでください。']
PAIRED = [
    '　まず[話|はなし]を[聞|き]いてください。それから、[二|ふた]つの[質問|しつもん]を[聞|き]いて、それぞれ[問題用紙|もんだいようし]の１から４の',
    '[中|なか]から、[最|もっと]もよいものを[一|ひと]つ[選|えら]んでください。']


def box(sheet, x, y, w, h):
    sheet.rules.extend([(x, y, x+w, y), (x+w, y, x+w, y+h),
                        (x, y+h, x+w, y+h), (x, y, x, y+h)])


def cover(paper, rubi):
    sheet = Sheet(rubi, '表紙')
    level, month, year = paper.unit.split('_')
    n3 = level == 'N3'
    # The July 2025 N1 witness has an undated cover and prints 60 minutes.
    undated = paper.unit == 'N1_07_2025'
    minutes = 60 if undated else {'N1': 55 if int(year) >= 2022 else 60, 'N2': 50, 'N3': 40}[level]
    sheet.put(MID, 30, 'astraJLPT Editorial', 'Bold', 24, center=True, gray=.7)
    if not undated:
        sheet.rules.append((38, 33, 14.5))
        sheet.put(38, 41, {'N1': 'B', 'N2': 'D', 'N3': 'G'}[level], 'Latin', 23, center=True)
        date = '( ' + ' '.join(year) + (' - 1 )' if month == '07' else ' - 2 )')
        sheet.put(MID, 126, date, 'Date', 27.5, length=172, center=True)
    sheet.put(41, 74, 'Listening', 'Bold', 14.5)
    sheet.put(453, 73, '問題用紙', 'Guide', 26.5)
    sheet.put(MID, 218, level, 'Title', 69, length=110, center=True)
    if n3 and rubi:
        sheet.put(MID, 250, 'ちょう かい', 'Guide', 12, length=66, center=True)
    sheet.put(MID, 282, '聴解', 'Title', 35, center=True)
    sheet.put(MID-66, 345, '（', 'Guide', 33)
    sheet.put(MID-18, 345, str(minutes), 'Number', 42, length=34, center=True)
    sheet.put(MID-1, 345, '分）', 'Guide', 33)
    x = MID - 218
    box(sheet, x, 363, 436, 335)
    sheet.put(MID, 396, '注　　意', 'Guide', 19.5, center=True)
    sheet.put(MID, 405, 'Notes', 'Bold', 9.5, center=True)
    reg = '[受験番号|じゅけんばんごう]' if n3 else '受験番号'
    ticket = '[受験票|じゅけんひょう]' if n3 else '受験票'
    total = '[全部|ぜんぶ]' if n3 else '全部'
    rows = [
        (427, '試験が始まるまで、この問題用紙を開けないでください。', 'Do not open this question booklet until the test begins.'),
        (478, 'この問題用紙を持って帰ることはできません。', 'Do not take this question booklet with you after the test.'),
        (529, reg+'と名前を下の[欄|らん]に、'+ticket+'と同じように書いて', 'Write your examinee registration number and name clearly in each box below as'),
        (614, 'この問題用紙は、'+total+'で13ページあります。', 'This question booklet has 13 pages.'),
        (665, 'この問題用紙にメモをとってもかまいません。', 'You may make notes in this question booklet.'),
    ]
    for number, (y, ja, en) in enumerate(rows, 1):
        sheet.put(x+26, y, f'{number}.', 'Latin', 15)
        sheet.line(x+55, y, ja, size=14.2, ruby_size=6)
        if number == 3:
            y += 23
            sheet.put(x+42, y, 'ください。')
            sheet.put(x+55, y+25, 'written on your test voucher.', 'Latin', 10.2)
        sheet.put(x+55, y+14, en, 'Latin', 10.2, length=358 if number == 3 else None)
    for y, split, ja, en in [(710, 228, reg, 'Examinee  Registration  Number'), (756, 78, '名　前', 'Name')]:
        box(sheet, x+4, y, 428, 33)
        sheet.rules.append((x+4+split, y, x+4+split, y+33))
        sheet.line(x+10, y+21, ja, size=10.4)
        sheet.put(x+(62 if y == 710 else 46), y+21, en, 'Latin', 11.7)
    if not undated:
        sheet.put(MID, 812, f'Copyright ©{year} The Japan Foundation, and Japan Educational Exchanges and Services. All Rights Reserved.',
                  'Latin', 10, length=470, center=True)
        sheet.put(MID-235, 824, 'Any reproduction or representation by any means, in whole or in part, is strictly prohibited.',
                  'Latin', 10, length=380)
    return sheet


def body_page(paper, rubi, page, section=None):
    sheet = Sheet(rubi, f'問題{section}' if section else None)
    level, month, year = paper.unit.split('_')
    turn = 1 if month == '07' else 2
    roman = 'ⅠⅡⅢ'[int(level[1])-1]
    code = f'{year[2:]}－{turn}－{roman}－聴－{page}'
    sheet.put(W-117 if page % 2 else 19, 19, code, 'Body', 9.8, length=84)
    sheet.put(MID, 812, str(page), 'Bold', 14, length=10 * len(str(page)), center=True)
    gap = 13 + 4 * (page > 9)
    for x in (MID-gap-13, MID+gap):
        sheet.rules.append((x, 807, x+13, 807))
    return sheet


def guide(sheet, x, y, lines):
    for i, line in enumerate(lines):
        plain = RUBI.sub(r'\1', line)
        measure = min(484, width(plain, 'Guide', 11.35))
        sheet.line(x, y+25.5*i, line, 'Guide', 11.35, length=measure, ruby_size=5.45)
    return y+25.5*(len(lines)-1)


def label(sheet, x, y, number, *, n3=False, paired=False):
    if paired:
        sheet.line(x, y, '[質問|しつもん]', 'Title', 19.8)
        sheet.put(x+43, y, str(number), 'Number', 23.6)
    else:
        sheet.put(x, y, str(number), 'Number', 23.6)
        sheet.line(x+16, y, 'ばん' if n3 else '[番|ばん]', 'Title', 19.8)


def options(sheet, x, y, choices):
    for i, text in enumerate(choices):
        base = RUBI.sub(r'\1', text)
        if re.fullmatch('[アイウエオ]{2,4}', base):
            text = ' '.join(base)
        text = text.replace('　', ' ') if re.fullmatch('[アイウエオ　]+', text) else text
        measure = min(width(RUBI.sub(r'\1', text), 'Body', 14.2), 465)
        sheet.put(x, y+i*28.35, str(i+1), 'Option', 15.4, length=8)
        sheet.line(x+20, y+i*28.35, text, length=measure)


def intro(paper, rubi, section, page):
    n3 = paper.level == 'N3'
    sheet = body_page(paper, rubi, page, section)
    x = 54 if page % 2 else 47
    sheet.put(x, 99, '問題', 'Title', 35.5)
    if rubi:
        sheet.put(x, 63, 'もんだい', 'Guide', 17.6)
    sheet.put(x+76, 99, str(section), 'Number', 42.5)
    y = guide(sheet, x, 126, (N3_INTRO if n3 else INTRO)[section])
    if section in (1, 2) or (n3 and section == 4):
        y += 57
        sheet.line(x, y, 'れい' if n3 else '[例|れい]', 'Title', 19.8)
        if section == 4:
            sheet.figures.append((SCAN_FIGURES['4-0'], pdf.Rect(x+37, y+5, x+444, y+326)))
        else:
            options(sheet, x, y+27, EXAMPLES[paper.level][section-1])
    else:
        if section == 5 and not n3:
            y += 58
            label(sheet, x, y, 1)
            if paper.paired == 3:
                sheet.put(x+36, y, '、', 'Title', 19.8)
                label(sheet, x+58, y, 2)
            y = guide(sheet, x, y+22, LONG)
        sheet.put(MID, y+39, '－ メ モ －', 'Body', 13, length=62, center=True)
    return sheet


def questions(paper, rubi, section, first, page):
    sheet = body_page(paper, rubi, page)
    x = 54 if page % 2 else 47
    numbers = range(first, min(first+2, len(paper.keys[section-1])+1))
    ids = [f'{section}-{n}' for n in numbers]
    # The measured half-page origin moves for a picture followed by text.
    # Reserve the whole four-line answer column with its own illustration.
    illustrated = [key in paper.figures and key in paper.choices for key in ids]
    for slot, (number, key) in enumerate(zip(numbers, ids)):
        y = 84 + slot * 369
        if slot and illustrated[0] and ids[1] not in paper.figures:
            y = 639
        elif slot and illustrated[1] and ids[0] not in paper.figures:
            y = 302
        label(sheet, x, y, number, n3=paper.level == 'N3')
        if key in paper.figures:
            height = 316
            if illustrated[slot] and len(ids) == 2 and ids[1-slot] in paper.figures:
                height = 193
            box = pdf.Rect(x+38, y+7, x+443, y+7+height)
            if (paper.unit, key) in {('N2_12_2018', '1-1'), ('N3_07_2013', '1-1')}:
                for k in range(4):
                    sheet.put(box.x0 + (k+.5)*box.width/4, y+103, str(k+1), 'Option', 15, center=True)
            sheet.figures.append((paper.figures[key], box))
            y += height + 17
        elif key in paper.notes:
            for note in paper.notes[key].split('　'):
                y += 25
                sheet.line(x+19, y, note, size=12.5)
        if key in paper.choices:
            require(y+27+3*28.35 < 787, f'Question overflow: {paper.unit} {key}')
            options(sheet, x, y+27, paper.choices[key])
    return sheet


def final_pair(paper, rubi):
    sheet = body_page(paper, rubi, 13)
    x = 54
    label(sheet, x, 84, paper.paired)
    guide(sheet, x, 105, PAIRED)
    key = f'5-{paper.paired}'
    for n, y in enumerate((187, 355), 1):
        label(sheet, x, y, n, paired=True)
        options(sheet, x, y+27, paper.choices[f'{key}-{n}'])
    if key in paper.notes:
        sheet.line(x, 519, paper.notes[key], size=11.35)
    return sheet


def answer_key(paper, rubi):
    sheet = Sheet(rubi, '聴解　正解表')
    level, month, year = paper.unit.split('_')
    sheet.put(MID, 90, f'{year}年{int(month)}月　{level}　聴解正解表', 'Guide', 19, center=True)
    x = 48
    cell = (W-2*x-65) / max(map(len, paper.keys))
    for i, answers in enumerate(paper.keys):
        y = 137 + 92*i
        box(sheet, x, y, 65 + len(answers)*cell, 57)
        sheet.put(x+32.5, y+33, f'問題 {i+1}', 'Guide', 13.5, center=True)
        sheet.rules.append((x+65, y+27, x+65+len(answers)*cell, y+27))
        for col, digit in enumerate(answers):
            left = x+65 + col*cell
            sheet.rules.append((left, y, left, y+57))
            q = str(col+1)
            if i == 4 and paper.paired and col+1 >= paper.paired:
                q = f'{paper.paired}({col+2-paper.paired})'
            sheet.put(left+cell/2, y+18, q, 'Latin', 13, center=True)
            sheet.put(left+cell/2, y+48, '－' if digit == '?' else digit, 'Body', 16, center=True)
    if paper.unit == 'N1_07_2025':
        sheet.put(x, 638, '問題２　４番', 'Guide', 13)
        sheet.put(x, 664, 'The printed key gives 1. The correction on the reference sheet gives 2.', 'Latin', 12.5)
        sheet.put(x, 683, 'The audience calling out surprised the man most.', 'Latin', 12.5)
    elif paper.unit == 'N3_07_2026':
        sheet.put(x, 638, '問題１　１ばん', 'Guide', 13)
        sheet.put(x, 664, '図がないため、採点の対象外です。', size=12.5)
        sheet.put(x, 688, '男の学生は教室の窓を全部閉めて、黒板を消します。', size=12.5)
        sheet.put(x, 712, '宿題のノートは先生が自分で運びます。', size=12.5)
    return sheet


def layout(paper, rubi):
    yield cover(paper, rubi)
    for section, start in ((1, 1), (2, 5)):
        yield intro(paper, rubi, section, start)
        for first in range(1, len(paper.keys[section-1])+1, 2):
            yield questions(paper, rubi, section, first, start+1+first//2)
    # The N1/N2 scans omit the blank p. 9 after six questions in section 2.
    n3 = paper.level == 'N3'
    yield intro(paper, rubi, 3, 9 if n3 else 10)
    yield intro(paper, rubi, 4, 10 if n3 else 11)
    if n3:
        yield questions(paper, rubi, 4, 1, 11)
        yield questions(paper, rubi, 4, 3, 12)
        yield intro(paper, rubi, 5, 13)
    else:
        yield intro(paper, rubi, 5, 12)
        yield final_pair(paper, rubi)
    yield answer_key(paper, rubi)


def build(units):
    jobs = {(unit, mode): list(layout(read(unit), mode == 'show'))
            for unit in units for mode in PDF_FOLDERS}
    sources = programs(chain.from_iterable(jobs.values()))
    for (unit, mode), sheets in jobs.items():
        level, month, year = unit.split('_')
        title = f'{level} · {calendar.month_name[int(month)]} {year} · 聴解'
        if mode == 'hide':
            title += ' · no rubi'
        data = booklet(sheets, title, sources)
        with pdf.open(stream=data, filetype='pdf') as doc:
            require(len(doc) == len(sheets) and len(doc.get_toc()) == 7, f'Incomplete PDF: {unit}')
            for page in doc:
                text = page.get_text()
                require(text.strip() and not re.search('[\x00\ufffd]', text), f'Broken text: {unit} {page.number}')
        yield SITE / PDF_FOLDERS[mode] / (unit+'.pdf'), data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--unit', action='append', help='Limit to this sitting (repeatable)')
    parser.add_argument('--write', action='store_true', help='Install both editions')
    args = parser.parse_args()
    ids = sessions_by_id().keys() | PDF_ONLY
    units = sorted(set(args.unit or ids))
    require(set(units) <= ids, 'Unknown listening unit')
    outputs = dict(build(units))
    if args.write:
        sys.path.insert(0, str(ROOT))
        from generated_files import write_changed_files
        for directory in PDF_FOLDERS.values():
            (SITE / directory).mkdir(parents=True, exist_ok=True)
        changed = write_changed_files(outputs)
    else:
        changed = [path for path, data in outputs.items() if not path.is_file() or path.read_bytes() != data]
        for path in changed:
            print('Stale:', path)
    total = sum(map(len, outputs.values()))
    print(f'{len(units)} units, {total:,} bytes, {len(changed)} files {"updated" if args.write else "stale"}')
    raise SystemExit(bool(changed and not args.write))


if __name__ == '__main__':
    main()
