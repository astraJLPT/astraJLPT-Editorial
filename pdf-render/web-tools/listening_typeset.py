"""PDF point coordinates, native paper fonts and small independent booklets."""
from collections import defaultdict
from functools import cache, lru_cache
from io import BytesIO

from fontTools import subset
from fontTools.ttLib import TTFont
import pymupdf as pdf
from PIL import Image

from listening import ROOT, RUBI, figure_frame, require

W, H = 210 * 72 / 25.4, 297 * 72 / 25.4
MID = W / 2
FACES = {
    'Body': '86e2572e8b69',     # Ryumin Pr5
    'Guide': '8563d912f7a9',    # Futo Go B101
    'Title': '0a314d5e5f29',    # Shin Go Pro Bold
    'Number': '9e8a6af51670',   # Tw Cen MT Condensed Extra Bold
    'Option': 'cad552553cf2',   # Arial Narrow
    'Latin': '2cff2a03d803',    # Times New Roman
    'Bold': '766f06ac8761',     # Arial Bold
    'Date': 'c9b76220a5be',     # Arial
}


@cache
def source(face):
    font, = (ROOT / 'pdf-render/fonts').glob(FACES[face] + '-*')
    return font


@cache
def metrics(face):
    return pdf.Font(fontfile=str(source(face)))


@cache
def width(text, face, size):
    return metrics(face).text_length(text, fontsize=size)


def subset_font(path, alphabet):
    font = TTFont(path, recalcTimestamp=False, recalcBBoxes=False)
    cmap = font.getBestCmap()
    missing = {c for c in alphabet if ord(c) not in cmap}
    require(not missing, f'Missing glyphs in {font["name"].getDebugName(6)}: {missing}')
    opts = subset.Options(layout_features=[], hinting=False, desubroutinize=not isinstance(path, BytesIO))
    opts.drop_tables += ['meta', 'TSIV', 'JSTF', 'BASE', 'vhea', 'vmtx', 'VORG']
    sub = subset.Subsetter(options=opts)
    sub.populate(text=alphabet)
    sub.subset(font)
    buf = BytesIO()
    font.save(buf)
    return buf.getvalue()


@lru_cache(maxsize=48)
def pdf_font(program, alphabet):
    data = subset_font(BytesIO(program), alphabet)
    # The paper OTFs use Adobe-Japan1 CIDs. After subsetting, Identity-H text
    # indexes glyphs consecutively. Make the subset's CFF charset agree.
    if not data.startswith(b'OTTO'):
        return data
    font = TTFont(BytesIO(data), recalcTimestamp=False, recalcBBoxes=False)
    top = font['CFF '].cff.topDictIndex[0]
    names = ['.notdef'] + [f'cid{i:05}' for i in range(1, len(top.charset))]
    strings = top.CharStrings.charStrings
    top.CharStrings.charStrings = {new: strings[old] for old, new in zip(top.charset, names)}
    top.ROS = ('Adobe', 'Identity', 0)
    top.CIDCount = len(names)
    top.charset = names
    font.setGlyphOrder(names)
    buf = BytesIO()
    font.save(buf)
    return buf.getvalue()


def alphabets(sheets):
    used = defaultdict(set)
    for sheet in sheets:
        for _, _, text, face, *_ in sheet.runs:
            used[face].update(text)
    return {face: ''.join(sorted(chars)) for face, chars in used.items()}


def programs(sheets):
    # Resolve CFF subroutines only once for the whole collection.
    return {face: subset_font(source(face), text) for face, text in alphabets(sheets).items()}


@cache
def frame(path):
    with Image.open(path) as image:
        return image.size, pdf.Rect(figure_frame(image, path.stem))


@cache
def scan_panel(unit, index, clip):
    # Render only the printed figure. Reuse the example at the same print
    # resolution as the scan without embedding the surrounding question page.
    with pdf.open(ROOT / 'additional-assets/listening' / (unit + '.pdf')) as original:
        panel = original[index].get_pixmap(clip=pdf.Rect(clip), dpi=300, colorspace=pdf.csGRAY)
        return panel.tobytes('jpg', jpg_quality=93)


def place_figure(page, path, box):
    if isinstance(path, tuple):
        page.insert_image(box, stream=scan_panel(*path))
        return
    (w, h), clip = frame(path)
    if clip == (0, 0, w, h):
        page.insert_image(box, filename=str(path))
        return
    with pdf.open() as original:
        src = original.new_page(width=w, height=h)
        src.insert_image(src.rect, filename=str(path))
        page.show_pdf_page(box, original, 0, clip=clip)


class Sheet:
    def __init__(self, rubi, title=None):
        self.rubi = rubi
        self.title = title
        self.runs = []
        self.rules = []
        self.figures = []

    def put(self, x, y, text, face='Body', size=14.2, *, length=None, center=False, gray=0):
        natural = width(text, face, size)
        length = length or natural
        if center:
            x -= length / 2
        require(0 <= x < x + length <= W and 0 < y < H, f'Off page: {x} {y} {text}')
        self.runs.append((x, y, text, face, size, length / natural, gray))

    def line(self, x, y, text, face='Body', size=14.2, *, length=None, ruby_size=None):
        """Keep the exact base measure and baseline in the two rubi editions."""
        plain = RUBI.sub(r'\1', text)
        require(not any(c in plain for c in '[]|'), f'Invalid reading markup: {text}')
        natural = width(plain, face, size)
        length = length or natural
        self.put(x, y, plain, face, size, length=length)
        if not self.rubi or '[' not in text:
            return
        scale = length / natural
        rs = ruby_size or size * .46
        ruby_face = 'Guide' if face == 'Title' else face
        last = offset = 0
        for match in RUBI.finditer(text):
            base, reading = match.groups()
            offset += width(text[last:match.start()], face, size) * scale
            span = width(base, face, size) * scale
            # Permit half a kana of overhang on an open side only.
            left = rs / 2 if match.start() and text[match.start()-1] != ']' else 0
            right = rs / 2 if match.end() < len(text) and text[match.end()] != '[' else 0
            measure = min(span + 2 * min(left, right), width(reading, ruby_face, rs))
            self.put(x + offset + span / 2, y - size * .91, reading, ruby_face, rs,
                     length=measure, center=True)
            last = match.end()
            offset += span

    def render(self, doc, fonts, glyphs):
        page = doc.new_page(width=W, height=H)
        for path, box in self.figures:
            place_figure(page, path, box)
        for face in sorted({run[3] for run in self.runs}):
            page.insert_font(fontname=face, fontbuffer=fonts[face])
        shape = page.new_shape()
        for item in self.rules:
            if len(item) == 3:
                shape.draw_circle(item[:2], item[2])
            else:
                shape.draw_line(item[:2], item[2:])
        if self.rules:
            shape.finish(width=.55, color=(0,))
        # Emit a single Identity-H text object per page. Shape.insert_text
        # otherwise builds a 65k Unicode lookup table for each small ruby run.
        chunks = ['q BT']
        for x, y, text, face, size, scale, gray in self.runs:
            codes = ''.join(glyphs[face][c] for c in text)
            chunks.append(f'/{face} {size:g} Tf {gray:g} g {scale:.6f} 0 0 1 '
                          f'{x:.4f} {H-y:.4f} Tm <{codes}> Tj')
        shape.text_cont = '\n'.join(chunks) + '\nET Q\n'
        shape.commit()


def booklet(sheets, title, sources):
    fonts, glyphs = {}, {}
    for face, chars in alphabets(sheets).items():
        fonts[face] = pdf_font(sources[face], chars)
        font = pdf.Font(fontbuffer=fonts[face])
        glyphs[face] = {c: f'{font.has_glyph(ord(c)):04x}' for c in chars}
        require('0000' not in glyphs[face].values(), f'Missing glyph in {face}')
    with pdf.open() as doc:
        for sheet in sheets:
            sheet.render(doc, fonts, glyphs)
        doc.set_toc([[1, s.title, i] for i, s in enumerate(sheets, 1) if s.title])
        doc.set_metadata(dict(title=title, author='astraJLPT Editorial', subject='聴解'))
        return doc.tobytes(garbage=4, deflate=True, no_new_id=True, use_objstms=1)
