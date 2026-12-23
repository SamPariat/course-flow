#!/usr/bin/env python3
"""Adds Pressman's end-of-chapter problems to src/data/bookQuestions.json as references (number, chapter, section, page; no text).

Sections, problem numbers and syllabus units come from src/data/seBook.json; the pages each chapter prints its questions on
come from the "Where each book prints its questions" table of the SE plan PDF, passed as `pdftotext -layout` output.

    pdftotext -layout SE_1_Books_1_Syllabus_Plan.pdf plan.txt && python3 scripts/add-se-questions.py plan.txt
"""
import json
import re
import sys

SPLIT = 400  # the owner's Pressman is two files: pages 1-400 and 401-930
ROOT = __file__.rsplit('/', 2)[0]
se = json.load(open(f'{ROOT}/src/data/seBook.json'))
plan = open(sys.argv[1], encoding='utf-8').read()

printed = {}
for m in re.finditer(r'Problems (\d+)\.1–\d+\.\d+\s+pp?\. (\d+)(?:–(\d+))?', plan):
    printed[m[1]] = (int(m[2]), int(m[3] or m[2]))

unit_of = {}
for t in se['topics']:
    for r in t['rows']:
        for p in r['problems']:
            unit_of.setdefault(p, t['unit'])

chapters = {str(c['num']): c['title'] for c in se['chapters'] if c['kind'] == 'chapter'}
sections, found = {}, []
for c in se['chapters']:
    for order, r in enumerate(c['rows']):
        if not r['problems']:
            continue
        key = r['id']
        sections[key] = re.sub(r'^§[\d.]+\s+', '', r['title'])
        for p in r['problems']:
            ch, n = p.split('.')
            found.append((int(ch), order, int(n), p, key))

books = []
for key, part, first, pages in (('P', 1, 1, SPLIT), ('Q', 2, SPLIT + 1, 930 - SPLIT)):
    mine = [f for f in found if (printed[str(f[0])][0] <= SPLIT) == (part == 1)]
    rows = []
    for ch, order, n, p, sec in sorted(mine, key=lambda f: (f[0], f[2])):
        a, b = (x - first + 1 for x in printed[str(ch)])
        unit = unit_of.get(p, 0)
        row = [p, f'Problem {p}', str(ch), sec, a, unit, 1 if unit else 0, None]
        if b != a:
            row.append(f'Chapter {ch} prints its problems on PDF pages {a}–{b}.')
        rows.append(row)
    reading = sorted(mine, key=lambda f: f[:3])
    place = {f[3]: i for i, f in enumerate(reading)}
    used = {r[2] for r in rows}
    books.append({
        'key': key,
        'short': f'Pressman 7e, part {part}',
        'title': "Software Engineering: A Practitioner's Approach, 7th ed. (Pressman)" + f', PDF pages {first}-{first + pages - 1}',
        'file': f'pressman-7th-ed-{first}-{first + pages - 1}.pdf',
        'pages': pages,
        'chapters': {k: v for k, v in chapters.items() if k in used},
        'sections': {r[3]: sections[r[3]] for r in rows},
        'ord': [place[r[0]] for r in rows],
        'questions': rows,
    })

path = f'{ROOT}/src/data/bookQuestions.json'
cat = json.load(open(path, encoding='utf-8'))
cat['subjects'] = [s for s in cat['subjects'] if s['subjectId'] != 'se'] + [{'subjectId': 'se', 'docId': 'se-plan', 'books': books}]
json.dump(cat, open(path, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(sum(len(b['questions']) for b in books), 'problems:', [(b['key'], len(b['questions'])) for b in books])
