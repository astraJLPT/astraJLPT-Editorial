"""Prepare one reader's clipboard material from the editorial that owns its answers."""
from pathlib import Path

from bs4 import BeautifulSoup
from historical_label_answers import label_parts
from image_html import asset
import hosted_assets as hosted
from llm_figures import FIGURES
from question_data import answer_key, read_playable_editorial

ROOT = Path(__file__).resolve().parents[2]
PUBLIC_SITE = 'https://astrajlpt.github.io/astraJLPT-Editorial/'


def export_text(value, unit, owner):
    if isinstance(value, str):
        return value
    markup = value['html']
    if '<img' not in markup:
        return markup
    # Keep pasted figures addressable without expanding image bytes into LLM tokens.
    soup = BeautifulSoup(markup, 'html.parser')
    for image in soup.find_all('img'):
        digest, path, _ = asset(image['src'])
        correction = FIGURES.get(unit, {}).get(owner)
        if correction and digest == correction[0]:
            path = correction[1]
        label = image.get('alt') or 'Figure'
        if path in hosted.records():
            image.attrs = {'src': hosted.url(path), 'alt': label}
        else:
            # Some historical figures are rendered as native diagrams within the paper.
            image.name = 'a'
            image.attrs = {'href': f'{PUBLIC_SITE}papers/{unit}.html#{owner}'}
            image.string = label
    return soup.decode_contents()


def add_markers(record, styles, owner):
    for kind, fields in [('underline_references', ('label', 'text')),
                         ('inline_cloze_boxes', ('token', 'label', 'display_label', 'question_id'))]:
        if binding := styles.get(kind, {}).get(owner):
            record[kind] = [{k: marker[k] for k in fields if k in marker} for marker in binding['markers']]


def export_sections(unit, questions):
    document = read_playable_editorial(unit)
    layout = document['layout']
    styles = document.get('render_overrides', {})
    sections = []
    keys = {}
    for section in document['sections']:
        sid = section['id']
        shared_document = layout['sections'][sid]['task'] == 'information_retrieval'
        groups = []
        context, rows = [], []
        for item in section['items']:
            owner = item['id']
            record = {'id': owner}
            meta = layout['items'][owner]
            if 'stem' in item:
                keys[owner] = item['key']
                record['number'] = meta['printed_label']['value']
                record['stem'] = export_text(item['stem'], unit, owner)
                if meta.get('historical_label_answer', {}).get('shared_instruction'):
                    record['stem'], instruction = label_parts(item, meta['historical_label_answer'])
                    context.append({'type': 'instruction', 'content': instruction})
                rows.append(record)
            else:
                if meta.get('content_role') == 'administrative':
                    continue
                if rows and not shared_document:
                    groups.append({'context': context, 'questions': rows})
                    context, rows = [], []
                record.update(type=item['type'], content=export_text(item['content'], unit, owner))
                context.append(record)
            if 'options' in item:
                record['options'] = [export_text(o, unit, owner) for o in item['options']]
                record['key'] = item.get('key')
            if item.get('star'):
                record['star'] = {k: item['star'][k] for k in ('order', 'star_position')}
            add_markers(record, styles, owner)
        if rows or not groups:
            groups.append({'context': context, 'questions': rows})
        else:
            groups[-1]['context'].extend(context)
        if any(g['questions'] or g['context'] for g in groups):
            section_data = {'id': sid, 'instructions': export_text(section['heading'], unit, sid)}
            add_markers(section_data, styles, sid)
            sections.append({**section_data, 'groups': groups})
    if keys != {q['id']: answer_key(unit, q) for q in questions} or len(keys) != len(questions):
        raise ValueError(f'Clipboard questions differ from the reader in {unit}')
    return sections
