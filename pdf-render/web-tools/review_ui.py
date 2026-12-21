"""Human-readable views of the existing registers. Never writes audit data."""
import base64
import binascii
import difflib
import hashlib
import html
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from public_paths import html_path
from review_json import json_text
from source_links import IMAGE_TYPES

SITE = Path(__file__).resolve().parents[2] / 'astraJLPT'
import hosted_assets as hosted
ILLUSTRATIONS = hosted.CHECKOUT / 'illustrations'
IMAGE_DATA=re.compile(r"""data:image/[a-zA-Z0-9.+-]+;base64,([A-Za-z0-9+/=]+)(?=[\s\\"'&<>)]|$)""")

def link_evidence_images(escaped,illustrations=ILLUSTRATIONS):
    """Replace complete data URLs in escaped evidence text only when the published bytes match."""
    def link(match):
        try:
            data=base64.b64decode(match[1],validate=True)
        except binascii.Error:
            return match[0]
        digest=hashlib.sha256(data).hexdigest()
        for path in illustrations.glob(digest[:20]+'.*'):
            if path.is_file() and path.read_bytes()==data:
                return f'<a href="../assets/illustrations/{html.escape(path.name)}">image SHA-256 {digest}</a>'
        return match[0]
    return IMAGE_DATA.sub(link,escaped)

def esc(value):return html.escape(str(value),quote=True)
def evidence_text(value):return link_evidence_images(esc(value))
def value_text(value):
    if value is None:return 'Not recorded'
    if isinstance(value,dict) and 'html'in value:return value['html']
    return value if isinstance(value,str) else json.dumps(value,ensure_ascii=False,indent=2)

def case_preview(row, rows):
    """Keep a wording preview on its own change when later underlines share the field."""
    before, after = row.get('before'), row.get('current_value')
    fallback = before, after
    if row.get('status') != 'provisional_fix' or not all(
            isinstance(v, dict) and isinstance(v.get('html'), str) for v in fallback):
        return fallback
    linked = [d for kind, d in rows if kind == 'principal_differences'
              and row['case_id'] in d.get('linked_case_ids', [])
              and d.get('field') == row.get('field') and d.get('current_value') == after]
    if len(linked) != 1 or 'wording' not in linked[0].get('categories', []):
        return fallback
    old, new = linked[0]['principal'].get('reading'), linked[0].get('editorial_reading')
    if not all(isinstance(s, str) and s for s in (old, new)):
        return fallback
    a, b = before['html'], after['html']
    if a.count(old) == b.count(new) == 1:
        replaced = a.replace(old, new)
        if replaced != b and re.sub('</?u>', '', replaced) == re.sub('</?u>', '', b):
            return old, new
    return fallback

def comparison(before,after):
    a,b=value_text(before),value_text(after); ops=difflib.SequenceMatcher(None,a,b,autojunk=False).get_opcodes()
    changed=[op for op in ops if op[0]!='equal'];first=changed[0] if changed else ('equal',0,120,0,120)
    def excerpt(old):
        text=a if old else b;begin=max(0,first[1 if old else 3]-90);end=min(len(text),first[2 if old else 4]+140)
        out='…' if begin else ''
        for kind,i,j,k,l in ops:
            start,stop=(i,j) if old else (k,l);s=evidence_text(text[max(begin,start):min(end,stop)]) if min(end,stop)>max(begin,start) else ''
            out+=f'<mark class="diff-{"old"if old else"new"}">{s}</mark>' if kind!='equal' and s else s
        return out+('…' if end<len(text) else '')
    return excerpt(True),excerpt(False)

def evidence_label(e,source_links):
    """A citation does not inherit the principal of the surrounding case."""
    label=esc(e.get('source_label','Source'))
    url=e.get('url')
    pages=e.get('physical_pages',[])
    if e.get('sha256'):
        selected=source_links.get(e['sha256'])
    else:
        selected=source_links.get(e.get('witness_id')) or source_links.get(e.get('path'))
    image=selected and Path(selected).suffix.lower() in IMAGE_TYPES
    if image and pages:
        raise ValueError('A principal image cannot have physical pages')
    if url and url.startswith(('https://','http://')) and not (image and e.get('availability')!='reference_only'):
        return f'<a href="{esc(url)}" target="_blank" rel="noopener">{label}</a>'
    if selected and e.get('availability')!='reference_only':
        href=selected+('#page='+str(pages[0]) if pages else '')
        return f'<a href="{esc(href)}" target="_blank" rel="noopener">{label}</a>'
    if pages:
        label+=' · physical '+('page ' if len(pages)==1 else 'pages ')+esc(', '.join(map(str,pages)))
    return label

MESSAGES = json.loads((SITE / 'locale/en.json').read_bytes())
AUTHORITIES = ('owner_decided', 'owner_approved', 'delegated_verification', 'undocumented')
STATUS = ('open', 'unresolved', 'provisional_fix', 'resolved', 'difference')


def label(key, tag='span', attrs=''):
    """Static English also works offline. Only these interface labels are translated."""
    text = esc(MESSAGES['caseReview.' + key])
    return f'<{tag} data-review-msg="{key}"{attrs}>{text}</{tag}>'


def controls(registers):
    cases = registers.get('unresolved_cases', [])
    counts = Counter(r.get('status', 'unresolved') for r in cases)
    counts.update(r['review']['resolution_authority'] for r in cases if r.get('status') == 'resolved')
    counts.update(total=len(cases), open=counts['unresolved'] + counts['provisional_fix'],
                  difference=len(registers.get('principal_differences', [])))

    def metrics(keys):
        return ''.join(f'<span>{label(k)} <b data-review-total="{k}">{counts[k]}</b></span>'
                       for k in keys)

    def select(name, key, options):
        choices = ''.join(label(k, 'option', f' value="{k}"') for k in ('all', *options))
        return f'<label>{label(key)}<select id="review-{name}">{choices}</select></label>'

    return (
        '<div class="review-overview">'
        f'<div>{metrics(("total", *STATUS))}</div>'
        f'<div>{metrics([k for k in AUTHORITIES if counts[k]])}</div>'
        f'<p class="control-help">{label("guide")}</p></div>'
        '<div class="review-controls">'
        + select('filter', 'status', STATUS)
        + select('authority', 'authority', AUTHORITIES)
        + select('owner', 'owner', ('individual', 'reviewed', 'kept_open', 'endorsed', 'unknown', 'batch'))
        + select('confidence', 'support', ('high', 'medium', 'low'))
        + f'<label>{label("find")}<input id="review-search" type="search"></label>'
        + label("clear", "button", ' type="button" id="review-clear"')
        + '</div><p id="review-count" class="control-help" role="status"></p>')


def decision(row, status, rid, related):
    review = row.get('review', {})
    authority = review.get('resolution_authority') or ''
    owner = review.get('owner_review', '')
    if owner == 'undocumented':
        owner = 'unknown'
    batch = review.get('implementation_approval') == 'batch'
    confidence = row.get('comparison_confidence', row.get('confidence'))
    measure = 'comparison' if status == 'difference' else 'confidence'
    opening = (f'<div class="review-record" id="{esc(rid)}" data-status="{esc(status)}" '
               f'data-authority="{esc(authority)}" data-owner="{esc(owner)}" '
               f'data-batch="{int(batch)}" data-confidence="{esc(confidence)}">')
    tags = [label(status), esc(row.get('field', '')), label(measure) + ' · ' + label(confidence) if confidence else '']
    if authority:
        tags.append(label(authority))
    if review.get('proposed_by') == 'codex':
        tags.append(label('proposed'))
    if owner and owner != 'individual':
        tags.append(label(owner))
    if batch:
        tags.append(label('batch'))
    date = review.get('decision_date') or review.get('review_date')
    if date:
        tags.append(f'<time>{esc(date)}</time>')
    note = f'<p>{esc(review["note"])}</p>' if review.get('note') else ''
    history = []
    for entry in row.get('history', []):
        previous = entry.get('previous_status')
        transition = label(previous) + ' → ' + label(entry['status']) if previous else ''
        text = entry.get('event') or entry.get('decision')
        if not text:
            disposition = entry.get('disposition', '').replace('_', ' ').capitalize()
            text = ' · '.join(filter(None, (disposition, entry.get('rationale'))))
        history.append(f'<li>{esc(entry["date"])} {transition} {esc(text)}</li>')
    if history:
        note += (f'<details class="case-history"><summary>{label("history")}</summary>'
                 f'<ol>{"".join(history)}</ol></details>')
    if related:
        prefix, title = (('unresolved_cases', 'linked') if status == 'difference'
                         else ('principal_differences', 'related'))
        links = ' · '.join(f'<a href="#{prefix}-{esc(k)}">{esc(k)}</a>' for k in related)
        note += f'<div class="review-links">{label(title)} · {links}</div>'
    return opening + '<div class="review-label">' + ' · '.join(tags) + '</div>' + note


def registers(m,registers,principal,decorate,source_links=None):
    # Keep digest lookups private to citations. The page lists public source roles.
    source_links=dict(source_links or {})
    images={}
    for asset in m.get('web_principal_assets',[]):
        source_links[asset['sha256']]=source_links[asset['role']]
        if Path(asset['path']).suffix.lower() in IMAGE_TYPES:
            images[asset['role']]=asset['sha256']
    english_only = json.loads((SITE / 'locale/internal/english-only.json').read_bytes())
    coverage_note = english_only.get('review.paperNote.' + m['unit'])
    by_item=defaultdict(list);mapping={};order=[];allitems={}
    for section in m['document']['sections']:
        order.append(section['id']);allitems[section['id']]=section
        for item in section['items']:order.append(item['id']);allitems[item['id']]=item
    for kind,rows in registers.items():
        for row in rows:by_item[row.get('item_id')].append((kind,row))
    related = defaultdict(list)
    for diff in registers.get('principal_differences', []):
        for case_id in diff.get('linked_case_ids', []):
            related[case_id].append(diff['difference_id'])
    groups=[]
    for target in sorted(by_item,key=lambda k:order.index(k) if k in order else -1):
        rows=by_item[target];anchor='review-'+(target or 'coverage');mapping[target]=anchor
        flags=set();blocks=[]
        for kind,row in rows:
            difference=kind=='principal_differences';status='difference' if difference else row.get('status','unresolved');flags.add(status)
            rid=kind+'-'+row.get('difference_id',row.get('case_id'));p=row.get('principal',{})
            old,new=(p.get('reading'),row.get('editorial_reading')) if difference else case_preview(row,rows)
            old_label='Principal' if difference else 'Before'
            if not difference and (old is None or old == new):
                old_label='Alternative'
                old=next((a['value'] for a in row.get('alternatives',[]) if 'value' in a and a['value'] != new),None)
            left,right=comparison(old,new)
            if old is None:left='No alternative recorded';right=evidence_text(value_text(new))
            where=p.get('locator',row.get('context',''));pages=p.get('physical_pages',[])
            selected=source_links.get(p.get('witness_id'),source_links.get(p.get('path'),principal))
            if images and difference:
                if (not where or pages or p.get('witness_id') not in images
                        or images[p['witness_id']]!=p.get('sha256')
                        or ('path' in p and source_links.get(p['path'])!=selected)):
                    raise ValueError('Invalid principal image citation: '+rid)
            link=selected+('#page='+str(pages[0]) if pages else '')
            evidence=''
            for e in row.get('evidence',[]):
                citation=evidence_label(e,source_links)
                evidence+=f'<li>{citation} · {esc(e.get("locator",""))}<p>{evidence_text(e.get("reading",""))}</p></li>'
            uncertainty=f'<p class="remaining"><strong>{label("remaining")}</strong><br>{esc(row["remaining_uncertainty"])}</p>' if row.get('remaining_uncertainty') else ''
            links = row.get('linked_case_ids', []) if difference else related[row['case_id']]
            blocks.append(
                decision(row, status, rid, links)
                + f'<div class="comparison"><div><h4>{label(old_label.lower())}</h4><pre>{left}</pre></div>'
                + f'<div><h4>{label("editorial")}</h4><pre>{right}</pre></div></div>'
                + f'<p>{esc(row.get("rationale", ""))}</p>{uncertainty}'
                + f'<a href="{esc(link)}" target="_blank" rel="noopener">Source ↗</a> '
                + f'<span class="control-help">{esc(where)}</span>'
                + ('<ul class="evidence-list">'+evidence+'</ul>' if evidence else '')
                + f'<details><summary>Full published record · {esc(rid)}</summary>'
                + f'<pre>{link_evidence_images(json_text(row))}</pre></details></div>')
        item=allitems.get(target);preview=''
        if target is None and coverage_note:
            preview = f'<p class="coverage-notice">{esc(coverage_note)}</p>'
        if item:
            preview=decorate(item.get('stem',item.get('content',item.get('heading',''))))
            if 'stem'in item:preview+='<ol>'+''.join('<li>'+decorate(o)+'</li>' for o in item['options'])+'</ol><p>Editorial key: '+str(item['key'])+'</p>'
            preview='<details class="review-context"><summary>'+label('context')+'</summary><div lang="ja">'+preview+'</div></details>'
        # Historical listening records have no destination in the written reader.
        paper_link = (f'<a href="../{html_path(m["unit"])}#{esc(target or "content")}">{label("paper")}</a>'
                      if item or target is None else '')
        groups.append(f'<section class="review-group" id="{anchor}" data-kinds="{" ".join(sorted(flags))}"><div class="review-group-heading"><h2>{esc(target or "Paper coverage")}</h2>{paper_link}</div>{preview}{"".join(blocks)}</section>')
    return controls(registers) + ''.join(groups), mapping
