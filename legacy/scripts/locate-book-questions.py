"""Adds to src/data/bookQuestions.json where each question sits on its PDF page: a box [x0, y0, x1, y1] in fractions
of the page (0-1), from the question's number to the start of the next question (or the end of the page). Only the
position is stored, never the text. The app uses it to scroll the owner's own PDF to the question and outline it.

Text comes from each PDF's text layer (PyMuPDF); the two scans without one (Horowitz-Sahni, Lathi) were read with
Tesseract (word boxes in /tmp/bq/ocr, made by an OCR pass over their question pages).

Run: python3 scripts/locate-book-questions.py  (only where the owner's PDFs are, in /mnt/user-data/uploads)
Row layout after this: [id, label, chapter, section, page, unit, in syllabus, box | null, note?]
"""
import glob
import json
import os
import re
import sys

import fitz

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'src', 'data', 'bookQuestions.json')
UP = glob.glob('/mnt/user-data/uploads/*.pdf')
OCR = '/tmp/bq/ocr'
PLAIN = {('os', 'T'), ('cn', 'F'), ('cn', 'T'), ('daa', 'H'), ('daa', 'K')}  # printed as bare numbers "13."


def printed(subj, book, qid):
    """The question's number as the book prints it."""
    if (subj, book) == ('os', 'W') and re.match(r'^R\d', qid):
        return qid[1:]  # Stallings review questions: stored as R9.1, printed 9.1
    if (subj, book) in PLAIN:
        return re.split(r'[.#]', qid)[-1]
    if (subj, book) == ('cn', 'K'):
        return qid.split('.', 1)[1]  # R1, P25
    return qid


STOP = {'Exercises', 'EXERCISES', 'Problems', 'PROBLEMS', 'Further', 'FURTHER', 'Bibliographical', 'BIBLIOGRAPHICAL', 'References',
        'REFERENCES', 'Notes', 'Programming', 'Review', 'Research', 'Wireshark', 'Socket', 'Practice', 'Summary', 'SUMMARY'}
DASH = str.maketrans({'–': '-', '—': '-', '‐': '-', '−': '-'})
CONF = str.maketrans({'l': '1', 'I': '1', '|': '1', 'i': '1', 'O': '0', 'o': '0', 'S': '5', 'A': '4', 'B': '8', 'Z': '2'})


def clean(t):
    return t.translate(DASH).strip().lstrip('([★☆*•✱').rstrip('.,:;)')  # Couch stars some problems: ★2-1


def numeric(t, keep_prefix):
    """OCR confusions fixed in the numeric part (a leading 'R-', 'C-', 'P-', 'R', 'P' prefix is kept)."""
    m = re.match(r'^([A-Z]-?)(.*)$', t) if keep_prefix else None
    head, tail = (m.group(1), m.group(2)) if m else ('', t)
    return head + tail.translate(CONF)


def matches(word, label, fuzzy):
    w = clean(word)
    if w == label:
        return True
    if not fuzzy:
        return False
    pre = bool(re.match(r'^[A-Z]', label))
    a, b = numeric(w, pre), label
    return a == b or a.replace('.', '').replace('-', '') == b.replace('.', '').replace('-', '')


def order_key(subj, book, qid, label, row_index):
    if (subj, book) == ('daa', 'H'):
        return (row_index,)
    rank = {'R': 0, 'C': 1, 'P': 2}.get(label[:1], 0) if label[:1].isalpha() else 0
    if (subj, book) == ('os', 'W'):
        rank = 0 if qid.startswith('R') else 1  # Review Questions are printed before Problems
    if (subj, book) == ('daa', 'C'):
        rank = 0 if '.' in label else 1  # section exercises (15.2-3) come before chapter problems (15-1)
    return (rank, *([int(x) for x in re.findall(r'\d+', label)] or [0]))


def page_words(subj, book, doc, p):
    """Words in reading order: [x0, y0, x1, y1, text, line_start]."""
    if (subj, book) in (('daa', 'H'), ('adc', 'L')):
        f = f'{OCR}/{subj}-{book}-{p}.json'
        if not os.path.exists(f):
            return []
        ws = json.load(open(f))
        return [[w[0], w[1], w[2], w[3], w[4], w[8] == 1] for w in ws]
    pg = doc[p - 1]
    W, H = pg.rect.width, pg.rect.height
    return [[w[0] / W, w[1] / H, w[2] / W, w[3] / H, w[4], w[7] == 0] for w in pg.get_text('words')]


def locate(subj, book, doc, rows):
    by_page = {}
    for i, r in enumerate(rows):
        if r[4]:
            by_page.setdefault(r[4], []).append(i)
    boxes = {}
    fuzzy = (subj, book) in (('daa', 'G'), ('cn', 'F'), ('daa', 'H'), ('adc', 'L'))
    for p, idxs in by_page.items():
        words = page_words(subj, book, doc, p)
        if not words:
            continue
        body = [k for k, w in enumerate(words) if 0.04 < w[1] < 0.955]  # leave out running heads and page numbers
        qs = sorted(idxs, key=lambda i: order_key(subj, book, rows[i][0], printed(subj, book, rows[i][0]), i))
        found, pos = [], 0
        for i in qs:
            lab = printed(subj, book, rows[i][0])
            hit = None
            for strict in (True, False):
                for k in body:
                    if k < pos:
                        continue
                    w = words[k]
                    if strict and not w[5]:
                        continue
                    if matches(w[4], lab, fuzzy):
                        hit = k
                        break
                if hit is not None or (subj, book) in PLAIN:
                    break  # bare numbers only count at the start of a line
            if hit is not None:
                found.append((hit, i))
                pos = hit + 1
        if (subj, book) == ('daa', 'G'):
            # The scan's text has OCR slips (R-1.2S for R-1.28): a missing number takes the next unused label of the
            # same kind (R-, C-, P-) at the start of a line between its found neighbours.
            got = dict((i, k) for k, i in found)
            used = set(got.values())
            for n, i in enumerate(qs):
                if i in got:
                    continue
                lo = max([got[j] for j in qs[:n] if j in got] or [-1])
                hi = min([got[j] for j in qs[n + 1:] if j in got] or [len(words)])
                lab = printed(subj, book, rows[i][0])
                for k in body:
                    if lo < k < hi and k not in used and words[k][5] and clean(words[k][4]).startswith(lab[:2]):
                        got[i] = k
                        used.add(k)
                        break
            found = [(k, i) for i, k in got.items()]
        found.sort()
        starts = [j for j in range(len(words)) if words[j][5]] + [len(words)]
        headings = []
        for a, z in zip(starts, starts[1:]):
            first, n_words = clean(words[a][4]), z - a
            nxt_word = words[a + 1][4] if a + 1 < len(words) else ''
            if (first in STOP and n_words <= 3) or (re.fullmatch(r'\d+\.\d+', first) and nxt_word.isupper() and len(nxt_word) > 2 and n_words <= 6):
                headings.append(a)
        heights = sorted(words[j][3] - words[j][1] for j in body) or [0.012]
        line = heights[len(heights) // 2]
        for n, (k, i) in enumerate(found):
            top = words[k][1]
            nxt = words[found[n + 1][0]][1] if n + 1 < len(found) else None
            if nxt is not None and nxt > top:
                # The question is the band of the page from its number down to the next number (text layers do not
                # always list equations and figures in reading order, so the band is taken by position).
                ks = [j for j in body if top - 0.003 <= words[j][1] < nxt - 0.002]
            elif nxt is not None:
                ks = [j for j in body if k <= j < found[n + 1][0]]  # next number is higher up: a new column
            else:
                # Last question on the page: down to the end of the page's text, stopping at a wide gap
                # (a heading such as "Further Reading" after the exercises).
                ks, last = [], None
                for j in sorted((j for j in body if words[j][1] >= top - 0.003), key=lambda j: words[j][1]):
                    if last is not None and words[j][1] - last > max(0.035, 2.5 * line):
                        break
                    ks.append(j)
                    last = max(last or 0, words[j][3])
            # Stop at a heading that follows the question ("Exercises", "Further Reading", "2.7 REFERENCES …").
            cut = [words[h][1] for h in headings if words[h][1] > top + 0.5 * line]
            if cut:
                ks = [j for j in ks if words[j][1] < min(cut) - 0.002]
            if not ks:
                continue
            x0 = min(words[j][0] for j in ks); y0 = min(words[j][1] for j in ks)
            x1 = max(words[j][2] for j in ks); y1 = max(words[j][3] for j in ks)
            pad = 0.006
            boxes[i] = [round(max(0, x0 - pad), 3), round(max(0, y0 - pad), 3), round(min(1, x1 + pad), 3), round(min(1, y1 + pad), 3)]
    return boxes


def main():
    cat = json.load(open(DATA))
    for s in cat['subjects']:
        for b in s['books']:
            doc = fitz.open([f for f in UP if f.endswith(b['file'])][0])
            b['pages'] = doc.page_count
            rows = b['questions']
            boxes = locate(s['subjectId'], b['key'], doc, rows)
            new = []
            for i, r in enumerate(rows):
                note = r[8] if len(r) > 8 else (r[7] if len(r) == 8 and isinstance(r[7], str) else None)
                row = r[:7] + [boxes.get(i)]
                if note:
                    row.append(note)
                new.append(row)
            b['questions'] = new
            n = sum(1 for r in new if r[7])
            print(f"{s['subjectId']:4} {b['short']:20} located {n}/{len(new)}", file=sys.stderr)
    with open(DATA, 'w', encoding='utf-8') as f:
        json.dump(cat, f, ensure_ascii=False, separators=(',', ':'))
    print('wrote', os.path.abspath(DATA), os.path.getsize(DATA), 'bytes', file=sys.stderr)


if __name__ == '__main__':
    main()
