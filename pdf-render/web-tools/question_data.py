"""One question payload per unit, shared by both reader editions."""
from pathlib import Path
import hashlib,json,re

SITE=Path(__file__).resolve().parents[2]/'astraJLPT'
PAGE_DATA=re.compile(r'(<script\b[^>]*\bid="page-data"[^>]*>)(.*?)(</script>)',re.S)
QUESTION_SCRIPT=re.compile(r'<script\b[^>]*\bid="question-data"[^>]*>.*?</script>',re.S)
VERSION_SCRIPT=re.compile(r'<script\b[^>]*\bid="question-version"[^>]*>.*?</script>',re.S)
PREFIX='globalThis.AstraQuestions = '
VERSION_CHECK=Path(__file__).resolve().parents[1]/'web-src/question-version.js'


def asset_path(unit):
    if not re.fullmatch(r'[A-Za-z0-9_.-]+',unit):
        raise ValueError('Invalid question asset unit: '+unit)
    return 'assets/questions/'+unit+'.js'


def encode(value):
    return json.dumps(value,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')


def answer_key(unit, question, option_count=4):
    key = question.get('key')
    if type(key) is not int or not 1 <= key <= min(4, option_count):
        raise ValueError(f"{unit}/{question['id']}: invalid answer key {key!r} (expected an integer from 1 to 4 selecting an available option)")
    return key


def validate_answer_keys(unit, document):
    for section in document['sections']:
        for item in section['items']:
            if 'stem' in item or 'key' in item:
                options = item.get('options')
                answer_key(unit, item, len(options) if isinstance(options, list) else 0)


def read_playable_editorial(unit):
    from current_editorial import editorial_path
    from unit_identity import canonical_unit
    document = json.loads(editorial_path(canonical_unit(unit)).read_bytes())
    validate_answer_keys(unit, document)
    return document


def question_version(unit,questions):
    # Bind the cached shell to the ordered answer identities, choices and keys.
    tokens=[[q['id'],q['binding'],q['key']] for q in questions]
    return hashlib.sha256(encode([unit,tokens]).encode('utf-8')).hexdigest()


def question_script(unit,questions):
    from llm_paper import export_sections
    shared={'unit':unit,'version':question_version(unit,questions),'questions':questions,'sections':export_sections(unit,questions)}
    return PREFIX+encode(shared)+';\n'+VERSION_CHECK.read_text('utf-8')


def read_page_data(markup,site=SITE):
    data=json.loads(PAGE_DATA.search(markup)[2])
    if 'paper' in data and 'questions' not in data:
        unit=data['paper']['unit']
        text=(site/asset_path(unit)).read_text('utf8').partition('\n')[0]
        if not text.startswith(PREFIX) or not text.endswith(';'):
            raise ValueError('Invalid shared question data: '+unit)
        shared=json.loads(text[len(PREFIX):-1])
        if shared['unit']!=unit or not isinstance(shared['questions'],list):
            raise ValueError('Shared question identity differs: '+unit)
        data['questions']=shared['questions']
    if 'paper' in data:
        for question in data['questions']:
            answer_key(data['paper']['unit'], question)
    return data


def bind_question_script(markup,unit,questions):
    version=question_version(unit,questions)
    def bind(match):
        script=re.sub(r' data-question-version="[^"]*"', '', match[0])
        script=script.replace('id="question-data"', f'id="question-data" data-question-version="{version}"',1)
        return script+'<script defer="" id="question-version" src="../assets/question-version.js"></script>'
    return QUESTION_SCRIPT.sub(bind,VERSION_SCRIPT.sub('',markup))


def shared_page_data(markup,data):
    local={key:value for key,value in data.items() if key!='questions'}
    script='<script id="question-data" src="../'+asset_path(data['paper']['unit'])+'" defer></script>'
    markup=QUESTION_SCRIPT.sub('',markup)
    return bind_question_script(PAGE_DATA.sub(lambda m:m[1]+encode(local)+m[3]+script,markup),
                                data['paper']['unit'],data['questions'])
