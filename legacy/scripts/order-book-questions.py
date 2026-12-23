"""Adds to src/data/bookQuestions.json each book's reading order: per book an `ord` list (one number per question row)
giving the question's place when the book is read section by section, as in the whole-books read-and-try plan PDFs:
chapter by chapter, section by section in the book's order, each section's questions as the plan lists them
(Silberschatz: Practice Exercises, then Exercises; Stallings: Review Questions, then Problems). Questions that belong
to no section (programming problems) come after the last section of their chapter.

Run after extract-book-questions.py and locate-book-questions.py, where the plan data is
(/home/claude/{alltex,cn,daa,adc}).
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, '..', 'src', 'data', 'bookQuestions.json')


def load_gen(subj):
    base = f'/home/claude/{subj}'
    os.chdir(base)
    sys.path.insert(0, base)
    g = {}
    src = open(f'{base}/gen_{subj}.py').read()
    exec(src[:src.index('# ======================= syllabus file')], g)
    return g


def os_order(book):
    """The OS rows were written section by section already; Stallings lists Review Questions before Problems."""
    rows = book['questions']
    if book['key'] != 'W':
        return list(range(len(rows)))
    groups = []
    for i in range(len(rows)):
        if groups and rows[groups[-1][0]][3] == rows[i][3]:
            groups[-1].append(i)
        else:
            groups.append([i])
    out = []
    for gr in groups:
        out += [i for i in gr if rows[i][0].startswith('R')] + [i for i in gr if not rows[i][0].startswith('R')]
    pos = [0] * len(rows)
    for n, i in enumerate(out):
        pos[i] = n
    return pos


def generic_order(g, b, book):
    rows = book['questions']
    at = {r[0]: i for i, r in enumerate(rows)}
    secs = [k for (bb, k) in g['SEC'] if bb == b]  # the book's sections, in the book's order
    seq, seen, last_of_chapter = [], set(), {}
    for k in secs:
        for q in g['QOF'].get((b, k), []):
            if q in at and q not in seen:
                seq.append(q)
                seen.add(q)
        last_of_chapter[str(g['SEC'][(b, k)]['chapter'])] = len(seq)
    # questions in no section: after the last section of their chapter
    for r in reversed([r for r in rows if r[0] not in seen]):
        seq.insert(last_of_chapter.get(r[2], len(seq)), r[0])
    pos = [0] * len(rows)
    for n, q in enumerate(seq):
        pos[at[q]] = n
    return pos


def split_sections(book, pos):
    """Sections whose questions do not come as one run in the reading order (should be none)."""
    secs = [book['questions'][i][3] for i in sorted(range(len(pos)), key=lambda i: pos[i])]
    runs = [s for n, s in enumerate(secs) if n == 0 or s != secs[n - 1]]
    return sorted({s for s in runs if s and runs.count(s) > 1})


def main():
    cat = json.load(open(DATA))
    for s in cat['subjects']:
        g = None if s['subjectId'] == 'os' else load_gen(s['subjectId'])
        for bk in s['books']:
            pos = os_order(bk) if g is None else generic_order(g, bk['key'], bk)
            assert sorted(pos) == list(range(len(pos))), (s['subjectId'], bk['key'])
            bk['ord'] = pos
            split = split_sections(bk, pos)
            print(f"{s['subjectId']:4} {bk['short']:20} {len(pos)} in reading order; sections not in one run: {split[:6]}", file=sys.stderr)
    with open(DATA, 'w', encoding='utf-8') as f:
        json.dump(cat, f, ensure_ascii=False, separators=(',', ':'))
    print('wrote', os.path.abspath(DATA), os.path.getsize(DATA), 'bytes', file=sys.stderr)


if __name__ == '__main__':
    main()
