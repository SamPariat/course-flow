// Matching a section's assigned problems to the question catalogue: exact numbers, right book, right edition.
import { assignedQuestions, problemRanges } from '../../src/lib/lectureMaterial'
import type { CatalogSubject } from '../../src/lib/bookQuestions'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const row = (qid: string, page = 10) => [qid, `Problem ${qid}`, qid.split('.')[0], '', page, 1, 1]
const subject = { subjectId: 'x', docId: 'd', books: [
  { key: 'L', short: 'Lathi 3e', title: 'Lathi', chapters: {}, sections: {}, questions: ['2.1-1', '2.1-2', '2.1-3', '2.1-9', '4.3-1', '4.3-2'].map((q) => row(q)) },
  { key: 'S', short: 'Silberschatz 10e', title: 'S', chapters: {}, sections: {}, questions: ['1.1', '1.2', '1.12', '1.13', '1.14', '2.1'].map((q) => row(q)) },
  { key: 'F', short: 'Forouzan 4e', title: 'F', chapters: {}, sections: {}, questions: ['1.1', '3.1'].map((q) => row(q)) },
] } as unknown as CatalogSubject
const ids = (problems: string, read = '') => assignedQuestions(subject, { problems, read }).matched.map((m) => `${m.book.key}${m.row[0]}`).join()

ok(ids('Lathi Prob 2.1-1–2.1-3, 4.3-2') === 'L2.1-1,L2.1-2,L2.1-3,L4.3-2', 'ranges and single numbers, in the book named')
ok(ids('Galvin Practice Exercises 1.1–1.12; End-of-Chapter Problems 1.13–1.14') === 'S1.1,S1.2,S1.12,S1.13,S1.14', 'Galvin is the Silberschatz book, and 1.1–1.12 counts in whole numbers')
ok(ids('Lathi Prob 2.1-1; Couch Prob 2-1–2-45') === 'L2.1-1', 'a book with no question list is passed over')
ok(ids('Lathi Prob 4.3-1; Prob 4.3-2') === 'L4.3-1,L4.3-2', 'a book named once covers the lists that follow it')
ok(ids('Forouzan Ch. 1 Practice Set Q1–Q25 (pp. 29–32)', 'Forouzan (5th ed.) Ch. 1') === '', 'page numbers are not problem numbers')
const f = assignedQuestions(subject, { problems: 'Forouzan Problems 1.1, 3.1', read: 'Forouzan (5th ed.) Ch. 1' })
ok(f.matched.length === 0 && f.mismatched.join() === 'Forouzan 4e (the reading follows the 5th edition)', 'another edition is not matched, and it says so')
ok(assignedQuestions(subject, { problems: 'Lathi Prob 2.1-1', read: 'Lathi (3rd ed.) §2.1' }).matched.length === 1, 'the same edition matches')
ok(ids('Galvin Ch. 1 Problems 12–13, Ch. 2 Problems 1') === 'S1.12,S1.13,S2.1', 'numbers given by chapter: "Ch. 1 Problems 12–13" is 1.12 and 1.13')
const q = assignedQuestions(subject, { problems: 'Forouzan Ch. 1 Practice Set Q1–Q25, Ch. 3 Practice Set Q1', read: 'Forouzan (5th ed.) Ch. 1' })
ok(q.matched.length === 0 && q.mismatched.length === 1, 'the same for a practice set of another edition')
const shuffled = { ...subject, books: [{ ...subject.books[1], questions: ['1.13', '1.2', '1.12', '1.1'].map((x) => row(x)) }] } as CatalogSubject
ok(assignedQuestions(shuffled, { problems: 'Galvin Exercises 1.1–1.13', read: '' }).matched.map((m) => m.row[0]).join() === '1.1,1.2,1.12,1.13', 'listed in number order, however the book prints them')
ok(assignedQuestions(subject, { problems: '', read: '' }).matched.length === 0, 'nothing assigned: nothing')
ok(assignedQuestions(subject, { ids: ['1.2', '2.1'], book: 'Silberschatz' }).matched.map((m) => m.row[0]).join() === '1.2,2.1', 'a list of numbers for one book')
ok(problemRanges('Prob 2.1-1–2.1-3').length === 0, 'numbers with no book named are ignored')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
