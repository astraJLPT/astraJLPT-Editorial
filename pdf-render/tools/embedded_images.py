"""Hash-bound glyph and illustration roles; asset bytes are never transformed."""
import base64
import hashlib
from bs4 import BeautifulSoup
from model import iter_fields

def configure(document,styles):
    hashes=set()
    for f in iter_fields(document):
        value=f['value']
        if not isinstance(value,dict):continue
        for image in BeautifulSoup(value['html'],'html.parser').find_all('img'):
            src=image.get('src','')
            if src.startswith('data:image/'):
                hashes.add(hashlib.sha256(base64.b64decode(src.split(',',1)[1])).hexdigest())
    if not isinstance(styles,dict) or set(styles)-hashes:raise ValueError('Unknown or stale embedded image selector')
    for style in styles.values():
        role=style.get('role')
        allowed={'role','basis','height_em','raise_em'} if role=='glyph' else {'role','basis','width_fraction'}
        if role not in ['glyph','illustration'] or set(style)-allowed or not style.get('basis'):
            raise ValueError('Invalid embedded image role/control')
        if any(type(value) not in [int,float] for key,value in style.items() if key in ['height_em','raise_em','width_fraction']):
            raise ValueError('Image dimensions must be numbers, not booleans')
        if role=='glyph':
            if not .5<=style.get('height_em',0)<=2.5 or not -.5<=style.get('raise_em',0)<=.5:raise ValueError('Invalid glyph dimensions')
        elif not .1<=style.get('width_fraction',0)<=1:raise ValueError('Invalid illustration width')
    return styles

def render(path,style,reading=None):
    if style['role']=='glyph':
        return r'\raisebox{'+str(style.get('raise_em',0))+r'em}{\includegraphics[height='+str(style['height_em'])+'em]{'+path.as_posix()+'}}'
    graphic=r'\includegraphics[width='+str(style['width_fraction'])+r'\linewidth]{'+path.as_posix()+'}'
    if reading:
        w,h=reading['canvas'];x0,y0,x1,y1=reading['box']
        size=reading['font_size'];baseline=reading['baseline']
        # Draw over the existing box without changing its width, height or baseline.
        graphic=(r'{\sbox0{'+graphic+r'}\usebox0\llap{\smash{\makebox[\wd0][l]{'
                 +rf'\setlength{{\unitlength}}{{\dimexpr\wd0/{w}\relax}}\begin{{picture}}(0,0)'
                 +rf'\put({x0},{h-y1}){{\color{{white}}\rule{{{x1-x0}\unitlength}}{{{y1-y0}\unitlength}}}}'
                 +rf'\put({(x0+x1)/2:g},{h-baseline}){{\makebox(0,0)[b]{{\rmfamily\mcfamily'
                 +rf'\fontsize{{\dimexpr{size}\unitlength\relax}}{{\dimexpr{size}\unitlength\relax}}\selectfont '
                 +reading['text']+r'}}\end{picture}}}}}')
    return r'\par\addvspace{8pt}\noindent'+graphic+r'\par\addvspace{8pt}'
