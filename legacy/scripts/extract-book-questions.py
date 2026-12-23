"""Builds src/data/bookQuestions.json: every question printed in the owner's books for OS, CN, DAA and ADC,
as references (book, number, chapter, section, PDF page), never the question text.

Source: the working data behind the read-and-try plan PDFs (/home/claude/{alltex,cn,daa,adc}), which parsed each
book's question lists and assigned every question to the section it practises. The syllabus link (unit) comes from
the same plans: a question is "in the syllabus" when its section is a MAIN or OPTIONAL row of a syllabus topic.

Run: python3 scripts/extract-book-questions.py  (only where that working data exists)
"""
import importlib.util
import json
import os
import re
import sys
from collections import Counter, OrderedDict

OUT = os.path.join(os.path.dirname(__file__), '..', 'src', 'data', 'bookQuestions.json')
UNIT = {'I': 1, 'II': 2, 'III': 3, 'IV': 4, 'V': 5}


def plain(s):
    """LaTeX bits used in the plan data -> plain text."""
    s = re.sub(r'\\textit\{([^}]*)\}', r'\1', s)
    # the few section titles with mathematics in them
    s = s.replace('$\\epsilon$', 'ε').replace('\\mathrm{Sa}', 'Sa').replace('$D_n$', 'Dₙ').replace('$', '')
    s = s.replace('\\S', '§').replace('--', '–').replace('\\,', ' ').replace('\\&', '&').replace('{}', '')
    s = s.replace("``", '“').replace("''", '”').replace('\\', '')
    return re.sub(r'\s+', ' ', s).strip()


def load_topics(path, name):
    spec = importlib.util.spec_from_file_location(name, path)
    m = importlib.util.module_from_spec(spec)
    sys.path.insert(0, os.path.dirname(path))
    spec.loader.exec_module(m)
    return m.TOPICS


def mark_units(topics, qs_of):
    """question key -> (unit, in syllabus). MAIN rows win over OPTIONAL ones; 'beyond' rows do not count."""
    unit = {}
    for tag in ('main', 'opt'):
        for t in topics:
            u = UNIT.get(t[0])
            if not u:
                continue
            for it in t[2]:
                if it[2] != tag:
                    continue
                for q in qs_of(it[0], it[1]):
                    unit.setdefault(q, u)
    return unit


def book(key, short, title, file, chapters, sections):
    return OrderedDict(key=key, short=short, title=title, file=file, chapters=chapters, sections=sections, questions=[])


# ============================================================================ OS
def extract_os():
    os.chdir('/home/claude/alltex')
    sys.path.insert(0, '/home/claude/alltex')
    g = {}
    src = open('gen_all.py').read()
    exec(src[:src.index('# ======================= rendering')], g)
    topics = load_topics('/home/claude/alltex/all_data.py', 'os_data')
    SD, TD, WD = g['SD'], g['TD'], g['WD']

    def qs_of(b, key):
        if key.startswith('prog:'):
            n = int(key.split(':')[1])
            return [(x[0][0], x[1]) for x in {'S': g['S_prog'], 'T': g['T_prog'], 'W': g['W_prog']}[b](n)['qs'] if x[0] != 'Wp']
        d = {'S': g['S_row'], 'T': g['T_row'], 'W': g['W_row']}[b](key)
        return [(x[0], x[1]) for x in d['qs']]

    unit = mark_units(topics, lambda b, k: qs_of(b, k))

    # --- Silberschatz
    S = book('S', 'Silberschatz 10e', 'Operating System Concepts, 10th ed. (Silberschatz, Galvin, Gagne)',
             'operating-system-concepts-10th-edition-by-abraham-silberschatz-and-peter-baer-galvin.pdf',
             {str(n): g['S_chap'][n] for n in sorted(g['S_chap'])}, {})
    practice = {q for n in SD.CH for r in SD.CH[n] for q in r[2]}
    for n in range(1, 22):
        for (k, nm, p) in g['S_secs'][n]:
            if 'Summary' in nm:
                continue
            S['sections'][k] = plain(nm)
            for (_, q) in qs_of('S', k):
                kind = 'Practice exercise' if q in practice else 'Exercise'
                row = [q, f'{kind} {q}', str(n), k, g['S_qp'].get(q), *unit_of(unit, ('S', q))]
                if row[4] is None:  # Practice Exercises 17.1-17.6 (see SD.NOTES[17])
                    row.append('Not printed in your PDF: the book publishes it, with its answer, on os-book.com.')
                S['questions'].append(row)
        for q in SD.PPLIST.get(n, []):
            S['questions'].append([q, f'Programming problem {q}', str(n), '', g['S_qp'].get(q), *unit_of(unit, ('S', q))])

    # --- Tanenbaum MOS
    T = book('T', 'Tanenbaum MOS 4e', 'Modern Operating Systems, 4th ed. (Tanenbaum, Bos)',
             'tanenbaum-modern-operating-systems-4th-edition.pdf', {str(n): g['T_chap'][n] for n in sorted(g['T_chap'])}, {})
    shown = {'2.3x': '2.3', '3.3o': '3.3', '3.3r': '3.3', '5.4x': '5.4', '8.1a': '8.1', '10.4x': '10.4'}
    for n in range(1, 13):
        for r in TD.CH[n]:
            k = r[0]
            if k in g['T_SPLIT']:
                sec, title = shown.get(k, k), plain(g['T_SPLIT'][k][0])
            else:
                sec, title = k, plain(g['T_secrange'](n, k)[0])
            T['sections'].setdefault(sec, re.sub(r',? except §.*$', '', title))
            for (_, q) in qs_of('T', k):
                T['questions'].append([q, f'Problem {q}', str(n), sec, g['T_probs'][q][0], *unit_of(unit, ('T', q))])
        if n in TD.PROG:
            for (_, q) in qs_of('T', f'prog:{n}'):
                T['questions'].append([q, f'Problem {q} (programming)', str(n), '', g['T_probs'][q][0], *unit_of(unit, ('T', q))])

    # --- Stallings
    W = book('W', 'Stallings 6e', 'Operating Systems: Internals and Design Principles, 6th ed. (Stallings)',
             '1667720358Operating_systems_internals_and_design_principles_William_Stallings_z-lib.org.pdf',
             {str(n): g['W_chap'][n] for n in sorted(g['W_chap'])}, {})
    W['chapters']['A'] = 'Topics in Concurrency'
    probs = g['W_probs']
    for n in range(1, 17):
        for (k, *_) in WD.CH[n]:
            if k in g['W_SECT']:
                W['sections'][k] = plain(g['W_SECT'][k][0])
            d = g['W_row'](k)
            for (tag, q) in d['qs']:
                c, num = q.split('.', 1)
                if tag == 'Wr':
                    page = probs.get(c, {}).get('rq', {}).get(num, [None])[0]
                    W['questions'].append([f'R{q}', f'Review question {q}', c, k, page, *unit_of(unit, ('Wr', q))])
                else:
                    page = probs.get(c, {}).get('p', {}).get(num, [None])[0]
                    if c == 'A':
                        page = 783  # Problems A.1-A.5 of Appendix A are printed on p. 783 (gen_stal.py)
                    W['questions'].append([q, f'Problem {q}', c, k, page, *unit_of(unit, ('W', q))])
    return dict(subjectId='os', docId='os-pdf', books=[S, T, W])


def unit_of(unit, key):
    u = unit.get(key)
    return [u or 0, 1 if u else 0]


# ================================================================= CN, DAA, ADC
def load_gen(subj):
    base = f'/home/claude/{subj}'
    os.chdir(base)
    sys.path.insert(0, base)
    g = {}
    src = open(f'{base}/gen_{subj}.py').read()
    exec(src[:src.index('# ======================= syllabus file')], g)
    return g, load_topics(f'{base}/{subj}_data.py', f'{subj}_data')


def generic(subj, doc, meta, label, chapter_title):
    g, topics = load_gen(subj)

    def qs_of(b, key):
        if str(key).startswith('prog:'):
            return [(x[0], x[1]) for x in g['prog_data'](b, int(str(key).split(':')[1]))['qs']]
        return [(x[0], x[1]) for x in g['row_data'](b, key)['qs']]

    unit = mark_units(topics, qs_of)
    sec_of = {}
    for (b, k), qs in g['QOF'].items():
        for q in qs:
            sec_of[(b, q)] = k
    books = []
    for b, (short, title, file) in meta.items():
        bk = book(b, short, title, file, {}, {})
        for c, v in g['CHAP'][b].items():
            bk['chapters'][str(c)] = chapter_title(v)
        for (bb, k), s in g['SEC'].items():
            if bb == b:
                bk['sections'][k] = plain(s['title'])
        for q in g['QALL'][b]:
            info = g['QINFO'][(b, q)]
            sec = sec_of.get((b, q), '')
            ch = str(info.get('chapter') or (g['SEC'][(b, sec)]['chapter'] if sec else '') or re.split(r'[.\-#]', q.lstrip('RCP-'))[0])
            qid, lab = label(b, q, info, ch, sec)
            bk['questions'].append([qid, lab, ch, sec, info.get('page'), *unit_of(unit, (b, q))])
        books.append(bk)
    return dict(subjectId=subj, docId=doc, books=books)


def cn_label(b, q, info, ch, sec):
    k = info.get('kind')
    if b == 'F':
        return q, {'Q': 'Review question', 'E': 'Exercise', 'RA': 'Research activity'}[k] + f' {q}'
    if b == 'T':
        return q, f'Problem {q}'
    num = q.split('.', 1)[1]  # Kurose numbers restart in every chapter: R1.., P1..
    return q, ('Review question' if k == 'R' else 'Problem') + f' {num}, Chapter {ch}'


def daa_label(b, q, info, ch, sec):
    k = info.get('kind')
    if b == 'H':
        return q, f'Exercise {info["n"]}'  # numbered within its section, which the app shows next to it
    if b == 'C':
        return q, ('Exercise' if k == 'E' else 'Problem') + f' {q}'
    if b == 'G':
        return q, {'R': 'Reinforcement', 'C': 'Creativity', 'P': 'Project'}[k] + f' {q}'
    return q, f'Exercise {q}'


def adc_label(b, q, info, ch, sec):
    return q, f'Problem {q}'


def main():
    out = OrderedDict(
        note='References only: the question text stays in the books. Generated by scripts/extract-book-questions.py.',
        subjects=[])
    out['subjects'].append(extract_os())
    out['subjects'].append(generic('cn', 'cn-img', OrderedDict(
        F=('Forouzan 4e', 'Data Communications and Networking, 4th ed. (Forouzan)', 'Data_Communications_and_Networking_By_Behrouz_A.Forouzan.pdf'),
        T=('Tanenbaum CN 5e', 'Computer Networks, 5th ed. (Tanenbaum, Wetherall)', 'computer-networks-tanenbaum-5th-edition.pdf'),
        K=('Kurose–Ross 8e', 'Computer Networking: A Top-Down Approach, 8th ed. (Kurose, Ross)', 'computer-networking-8th-edition_compressed.pdf'),
    ), cn_label, lambda v: v))
    out['subjects'].append(generic('daa', 'daa-img', OrderedDict(
        H=('Horowitz–Sahni 2e', 'Fundamentals of Computer Algorithms, 2nd ed. (Horowitz, Sahni, Rajasekaran)', 'horowitz-and-sahani-fundamentals-of-computer-algorithms-2nd-edition.pdf'),
        C=('Cormen 3e', 'Introduction to Algorithms, 3rd ed. (Cormen, Leiserson, Rivest, Stein)', 'Cormen_Introduction_to_Algorithms.pdf'),
        G=('Goodrich–Tamassia', 'Algorithm Design: Foundations, Analysis, and Internet Examples (Goodrich, Tamassia)', 'Michael_T__Goodrich__Roberto_Tamassia_Algorithm_Design__Foundations__Analysis__and_Internet_Examples__2001.pdf'),
        K=('Kleinberg–Tardos', 'Algorithm Design (Kleinberg, Tardos)', 'Algorithm_Design_by_Jon_Kleinberg__Eva_Tardos.pdf'),
    ), daa_label, lambda v: v['title']))
    out['subjects'].append(generic('adc', 'adc-chat', OrderedDict(
        L=('Lathi 3e', 'Modern Digital and Analog Communication Systems, 3rd ed. (Lathi)', 'modern-digital-analog-communication-system-b_p-lathi-3e.pdf'),
        C=('Couch 8e', 'Digital and Analog Communication Systems, 8th ed. (Couch)', 'Digital_and_analog_communication_systems.pdf'),
        H=('Haykin', 'Digital Communication Systems (Haykin)', 'Digital-Communication-Systems-Simon-S.-Haykin.pdf'),
    ), adc_label, lambda v: v['title']))

    # checks: unique ids per book, pages present, counts
    for s in out['subjects']:
        for bk in s['books']:
            ids = Counter(q[0] for q in bk['questions'])
            dup = [k for k, v in ids.items() if v > 1]
            assert not dup, (s['subjectId'], bk['key'], dup[:5])
            nopage = [q[0] for q in bk['questions'] if not q[4]]
            insyl = sum(q[6] for q in bk['questions'])
            print(f"{s['subjectId']:4} {bk['key']} {bk['short']:20} {len(bk['questions']):5} questions, {insyl:5} in syllabus, "
                  f"{len(bk['sections'])} sections, no page: {len(nopage)} {nopage[:4]}")
    path = os.path.abspath(OUT)
    with open(path, 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, separators=(',', ':'))
    print('wrote', path, os.path.getsize(path), 'bytes')


if __name__ == '__main__':
    main()
