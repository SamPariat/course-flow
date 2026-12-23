"""Adds the questions an audit of the books found missing from src/data/bookQuestions.json (11 Dec 2026).

The audit compared each book's numbering in the catalogue (gaps inside a chapter's run) and its PDF (a number printed
after the last listed one). Confirmed against the pages:
- Haykin, Problems 4.29, 9.33 and 9.34: printed in the PDF (pages 225 and 595) but not listed.
- Horowitz-Sahni, §1.4 Exercises 1-4: the scan goes from printed page 63 to 66; pages 64-65 are not in the PDF.
- Silberschatz 10e, 17.7-17.10: numbering goes from 17.6 to 17.11; not in the PDF (like Practice Exercises 17.1-17.6).
Only references are stored (number, chapter, section, page), never the text. Run locate-book-questions.py and
order-book-questions.py afterwards for boxes and reading order.
"""
import json, os

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'data', 'bookQuestions.json')
NOT_IN_SCAN = 'Not in your PDF: your scan is missing printed pages 64-65, where this exercise is.'
NOT_IN_PDF = 'Not in your PDF, which skips from 17.6 to 17.11 (likely online, like 17.1-17.6).'
ADD = {
    ('adc', 'H'): [('4.28', ['4.29', 'Problem 4.29', '4', '4.14', 225, 0, 0, None]),
                   ('9.32', ['9.33', 'Problem 9.33', '9', '9.12', 595, 0, 0, None]),
                   ('9.33', ['9.34', 'Problem 9.34', '9', '9.13', 595, 0, 0, None])],
    ('daa', 'H'): [(None, ['1.4#%d' % n, 'Exercise %d' % n, '1', '1.4', None, 0, 0, None, NOT_IN_SCAN]) for n in (1, 2, 3, 4)],
    ('os', 'S'): [(None, ['17.%d' % n, 'Exercise 17.%d' % n, '17', '', None, 0, 0, None, NOT_IN_PDF]) for n in (7, 8, 9, 10)],
}
cat = json.load(open(DATA))
added = 0
for s in cat['subjects']:
    for b in s['books']:
        for after, row in ADD.get((s['subjectId'], b['key']), []):
            ids = [r[0] for r in b['questions']]
            if row[0] in ids:
                continue
            if after:
                i = ids.index(after) + 1
            elif b['key'] == 'H':
                i = ids.index('1.4#5')  # before Exercise 5 of the same section
            else:
                i = ids.index('17.11') if '17.11' in ids else len(ids)
            b['questions'].insert(i + (0 if after else sum(1 for r in b['questions'][:0])), row)
            added += 1
with open(DATA, 'w', encoding='utf-8') as f:
    json.dump(cat, f, ensure_ascii=False, separators=(',', ':'))
print('added', added)
