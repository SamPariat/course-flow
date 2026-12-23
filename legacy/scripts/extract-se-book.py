import pdfplumber, re, json, collections

SYL='/mnt/user-data/uploads/aab6e21e-SE_1_Books_1_Syllabus_Plan.pdf'
FULL='/mnt/user-data/uploads/5af7195c-SE_1_Books_2_Full_Books_Plan.pdf'
BLACK=(0.0,)
PAGES_END=re.compile(r'(?:,\s*)?pp?\.\s*(\d+)(?:\s*[–-]\s*(\d+))?\s*$')
N=lambda s:int(s)

def words(pg):
    return pg.extract_words(extra_attrs=['fontname','non_stroking_color','size'], keep_blank_chars=False, use_text_flow=False, x_tolerance=1.4)

def lines_of(ws):
    ws=sorted(ws,key=lambda w:(round(w['top']),w['x0']))
    out=[];cur=[];top=None
    for w in ws:
        if top is None or abs(w['top']-top)>2.5:
            if cur: out.append(cur)
            cur=[w];top=w['top']
        else: cur.append(w)
    if cur: out.append(cur)
    return [sorted(l,key=lambda w:w['x0']) for l in out]

def is_black_regular(w):
    return w['non_stroking_color']==BLACK and 'Bold' not in w['fontname']

def parse_problems(s):
    s=s.strip()
    if not s.startswith('Problems'): return []
    s=s[len('Problems'):]
    out=[]
    for tok in re.split(r'\s*,\s*',s.strip()):
        tok=tok.strip()
        if not tok: continue
        m=re.fullmatch(r'(\d+)\.(\d+)\s*[–-]\s*(?:(\d+)\.)?(\d+)',tok)
        if m:
            c=m.group(1);a=int(m.group(2));b=int(m.group(4))
            out+= [f'{c}.{i}' for i in range(a,b+1)]
            continue
        m=re.fullmatch(r'(\d+)\.(\d+)',tok)
        if m: out.append(tok); continue
        raise ValueError('problem token '+repr(tok)+' in '+repr(s))
    return out

def parse_rows(pg_list, stop_text=None):
    """Yield events: ('row', dict) in order, ('topic', id, title, terms) / ('chapter', ...) markers."""
    events=[]
    cur=None
    def finish():
        nonlocal cur
        if cur:
            c1=' '.join(cur['c1']).strip()
            m=PAGES_END.search(c1)
            if not m: raise ValueError('row without pages: '+c1)
            a=N(m.group(1)); b=N(m.group(2)) if m.group(2) else a
            title=re.sub(r'\s+',' ',c1[:m.start()]).strip().rstrip(',').strip()
            ex=[t for t in cur['c2b'] if re.fullmatch(r'[A-Z]?\d+\.[A-Z]',t)]
            pr=parse_problems(' '.join(cur['c3']))
            events.append(('row',dict(title=title,pages=[a,b],examples=ex,problems=pr)))
        cur=None
    for pn,pg in pg_list:
        ws=words(pg)
        # headings (blue, size >= 11): topic numbers or chapter lines
        ev=[]
        hl=[l for l in lines_of([w for w in ws if w['size']>=11 and 'Bold' in w['fontname'] and w['non_stroking_color']!=BLACK])]
        heads=[(l[0]['top'],l) for l in hl]
        body=[w for w in ws if w['size']<11.5 and w['non_stroking_color']==BLACK and ('Bold' not in w['fontname'] or re.fullmatch(r'[A-Z]?\d+\.[A-Z]',w['text']))]
        bl=lines_of(body)
        # interleave headings and body lines by top
        gray=[w for w in ws if w['non_stroking_color']==(0.4,0.447,0.498) and 'Bold' not in w['fontname'] and abs(w['size']-9)<0.3]
        nl=[l for l in lines_of(gray) if l[0]['x0']<100 and not l[0]['text'].startswith('(')]
        items=[(l[0]['top'],'body',l) for l in bl]+[(t,'head',l) for t,l in heads]+[(l[0]['top'],'note',l) for l in nl]
        items.sort(key=lambda x:x[0])
        for top,kind,l in items:
            if kind=='note':
                finish(); events.append(('note',' '.join(w['text'] for w in l))); continue
            if kind=='head':
                txt=' '.join(w['text'] for w in l)
                finish()
                events.append(('head',pn,top,txt,l))
                continue
            col1=[w for w in l if w['x0']<208]
            col2=[w for w in l if 208<=w['x0']<408]
            col3=[w for w in l if w['x0']>=408]
            # skip page header lines
            if col1:
                complete = cur is not None and PAGES_END.search(' '.join(cur['c1']))
                if cur is None or complete:
                    finish(); cur=dict(c1=[],c2=[],c2b=[],c3=[])
            if cur is None: continue
            cur['c1']+= [w['text'] for w in col1]
            cur['c2']+= [w['text'] for w in col2]
            cur['c2b']+= [w['text'] for w in col2]
            cur['c3']+= [w['text'] for w in col3]
        finish()
    return events


def toc_topics():
    import subprocess
    txt=subprocess.run(['pdftotext','-f','3','-l','3','-layout',SYL,'-'],capture_output=True,text=True).stdout
    txt=re.sub(r'(?:\s*\.\s){3,}\.?\s*\d*','\n',txt)   # dot leaders and page numbers
    lines=[l.strip() for l in txt.split('\n')]
    topics=collections.OrderedDict(); cur=None
    for l in lines:
        m=re.match(r'^(\d)\.(\d)\s+(.*)$',l)
        if m:
            cur=f'{m.group(1)}.{m.group(2)}'; topics[cur]=m.group(3)
        elif cur and l and not l.startswith(('Unit','Contents','How to use','Reference','Syllabus terms','Where each','Index')) :
            topics[cur]+=' '+l
        elif not l: pass
    out={}
    for k,v in topics.items():
        v=re.sub(r'\s+',' ',v).replace('- ','-') if False else re.sub(r'\s+',' ',v)
        v=v.replace('engineer- ing','engineering')
        title,_,terms=v.partition(': ')
        out[k]=(title.strip(),terms.strip())
    return out

def parse_syllabus():
    pdf=pdfplumber.open(SYL)
    end=next(i for i in range(3,len(pdf.pages)) if 'Every syllabus term' in (pdf.pages[i].extract_text() or ''))
    pg_list=[(i,pdf.pages[i]) for i in range(3,end)]
    toc=toc_topics()
    events=parse_rows(pg_list)
    topics=[];cur=None
    for e in events:
        if e[0]=='head':
            t=e[3].split()[0]
            if t.startswith('Reference'): break
            if re.fullmatch(r'\d\.\d',t):
                cur=dict(id=t,unit=int(t[0]),title=toc[t][0],terms=toc[t][1],rows=[]); topics.append(cur)
        elif e[0]=='row' and cur is not None:
            cur['rows'].append(e[1])
        elif e[0]=='note' and cur is not None:
            cur['note']=(cur.get('note','')+' '+e[1]).strip()
    return topics

def full_toc():
    import subprocess
    txt=subprocess.run(['pdftotext','-f','3','-l','3','-layout',FULL,'-'],capture_output=True,text=True).stdout
    out={}
    for m in re.finditer(r'(Chapter|Appendix)\s+(\d+):\s+(.*?)\s+\(pp\.\s*(\d+)\s*[–-]\s*(\d+)\)',txt):
        out[(m.group(1).lower(),int(m.group(2)))]=(m.group(3),[int(m.group(4)),int(m.group(5))])
    return out

def parse_full():
    pdf=pdfplumber.open(FULL)
    end=next(i for i in range(3,len(pdf.pages)) if re.search(r'Where each chapter prints its\s+questions',(pdf.pages[i].extract_text() or '')) and 'Chapter' not in (pdf.pages[i].extract_text() or '')[:80])
    pg_list=[(i,pdf.pages[i]) for i in range(3,end)]
    toc=full_toc()
    events=parse_rows(pg_list)
    chapters=[];cur=None
    for e in events:
        if e[0]=='head':
            m=re.match(r'^(Chapter|Appendix)\s+(\d+)\b',e[3])
            if m:
                k=(m.group(1).lower(),int(m.group(2)))
                cur=dict(kind=k[0],num=k[1],title=toc[k][0],pages=toc[k][1],rows=[]); chapters.append(cur)
        elif e[0]=='row' and cur is not None:
            cur['rows'].append(e[1])
    return chapters


if __name__ == '__main__':
    """Builds src/data/seBook.json from the two Software Engineering plan PDFs (the syllabus plan and the full-book plan).
    Edit SYL and FULL at the top to point at the PDFs, then: python3 scripts/extract-se-book.py"""
    import os
    t = parse_syllabus()
    c = parse_full()
    secid = lambda title: (re.search(r'§(\d+(?:\.\d+)*)', title) or [None, ''])[1] if re.search(r'§(\d+(?:\.\d+)*)', title) else ''
    out = {
        'note': 'References only: page ranges, example labels and problem numbers from the Pressman study plans. No book text. Built by scripts/extract-se-book.py from the two SE plan PDFs.',
        'book': {'short': 'Pressman 7e', 'title': "Software Engineering: A Practitioner's Approach, 7th ed. (Roger S. Pressman)", 'pdfPages': 930,
                 'pageNote': 'Pages are PDF pages: pp. 1-400 are Part 1 of the split PDF and pp. 401-930 are Part 2 (split page = listed page - 400). Printed page + 29 = PDF page from Chapter 1 on.'},
        'topics': [{'id': x['id'], 'unit': x['unit'], 'title': x['title'], 'terms': x['terms'], 'note': x.get('note', ''),
                    'rows': [{'title': r['title'], 'pages': r['pages'], 'examples': r['examples'], 'problems': r['problems']} for r in x['rows']]} for x in t],
        'chapters': [{'kind': x['kind'], 'num': x['num'], 'title': x['title'], 'pages': x['pages'],
                      'rows': [{'id': secid(r['title']), 'title': r['title'], 'pages': r['pages'], 'examples': r['examples'], 'problems': r['problems']} for r in x['rows']]} for x in c],
    }
    path = os.path.join(os.path.dirname(__file__), '..', 'src', 'data', 'seBook.json')
    json.dump(out, open(path, 'w'), ensure_ascii=False, separators=(',', ':'))
    print('wrote', path)
