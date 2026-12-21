"""Reviewed reader illustrations shared by the clipboard and offline level downloads."""
import hosted_assets as hosted
import base64
import hashlib
from pathlib import Path
import re

SITE = Path(__file__).resolve().parents[2] / 'astraJLPT'
FIGURES = {
    'N1_1994': {
        'reading-b002': ('b026832b5ab19e24663bb374f9d17f6abc453efc35902d0af0ec734b2aa21497',
                         'assets/llm-figures/n1-1994-ship.png'),
    },
}


def install_corrected_figures(compose):
    from PIL import Image, ImageDraw, ImageFont
    from package_paths import resource
    from rendition_assets import illustration_readings

    readings = illustration_readings()
    for unit, figures in FIGURES.items():
        body_font = resource(compose(unit)['style']['fonts']['body'])
        for digest, target in figures.values():
            label = readings[digest]
            source = hosted.asset_file('assets/illustrations/' + digest[:20] + '.png')
            if hashlib.sha256(source.read_bytes()).hexdigest() != digest:
                raise ValueError(f'Changed illustration for {unit}')
            with Image.open(source) as original:
                image = original.convert('L')
            left, top, right, bottom = label['box']
            width, height = right - left, bottom - top
            # Rasterize only the reader's kana overlay. Preserve the scan outside its box.
            patch = Image.new('L', (width * 4, height * 4), 255)
            font = ImageFont.truetype(str(body_font), label['font_size'] * 4)
            ImageDraw.Draw(patch).text((width * 2, (label['baseline'] - top) * 4),
                                       label['text'], font=font, anchor='ms', fill=0)
            image.paste(patch.resize((width, height), Image.Resampling.LANCZOS), (left, top))
            from io import BytesIO
            output = BytesIO()
            image.save(output, format='PNG', optimize=True)
            hosted.check(output.getvalue(), target)


def embed_corrected_figures(unit):
    figures = FIGURES.get(unit['unit'])
    if not figures:
        return
    items = {item['id']: item for section in unit['sections'] for item in section['items']}
    for owner, (source_digest, path) in figures.items():
        content = items[owner]['content']
        html = content['html']
        for match in re.finditer(r'(?<=src=")data:image/png;base64,([^"]+)', html):
            if hashlib.sha256(base64.b64decode(match[1], validate=True)).hexdigest() == source_digest:
                image = base64.b64encode(hosted.asset_file(path).read_bytes()).decode('ascii')
                items[owner]['content'] = {**content, 'html': html.replace(match[0], 'data:image/png;base64,' + image)}
                break
        else:
            raise ValueError(f"Corrected figure source changed in {unit['unit']}/{owner}")
