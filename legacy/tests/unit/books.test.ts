// Questions from the owner's books: the catalogue is complete and consistent, ids are unique and stable, unit
// links follow the received syllabi, adding is idempotent, removing takes attempts and bookmarks with it, and a
// browser that cannot store the new size keeps the bank exactly as it was.
import { readFileSync } from 'node:fs'
import { getState, setSlice, storage } from '../../src/store/store'
import { addQuestions, deleteQuestions, recordAttempt, setQuestionsDone } from '../../src/store/actions'
import { lastAttemptByQuestion } from '../../src/lib/questions'
import { questionStats } from '../../src/lib/analytics'
import { ADDED_LATER, addLecturesOnce, addBookQuestionsOnce, BOOK_ADDITIONS, BOOK_QUESTIONS, getBookSeed, importReceivedSyllabi } from '../../src/store/seed'
import { StorageError } from '../../src/lib/storage'
import { bookIdPrefix, bookIndex, bookQuestionId, byBook, parseBookQuestionId, primeBookCatalog, rowsInScope, sectionId, sectionText, toQuestion, type BookCatalog } from '../../src/lib/bookQuestions'
import { planningItems, workItems } from '../../src/lib/workload'
import { canEmbedVideos, embedUrl, youTubeId } from '../../src/lib/embed'
import * as P from '../../src/store/planActions'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }

const cat = JSON.parse(readFileSync('src/data/bookQuestions.json', 'utf8')) as BookCatalog
const books = cat.subjects.flatMap((s) => s.books.map((b) => ({ s, b })))
const all = books.flatMap(({ s, b }) => b.questions.map((r) => ({ s, b, r })))

/* ------------------------------------------------------------- catalogue */
ok(cat.subjects.map((s) => s.subjectId).join() === 'os,cn,daa,adc,se', 'five subjects with books: OS, CN, DAA, ADC, SE')
const perSubject = Object.fromEntries(cat.subjects.map((s) => [s.subjectId, s.books.reduce((n, b) => n + b.questions.length, 0)]))
ok(perSubject.os === 1480 && perSubject.cn === 1734 && perSubject.daa === 2599 && perSubject.adc === 1245 && perSubject.se === 385, `question counts match the read-and-try plans: ${JSON.stringify(perSubject)}`)
const ids = all.map(({ s, b, r }) => bookQuestionId(s.subjectId, b.key, r[0]))
ok(new Set(ids).size === ids.length, `${ids.length} ids, all unique`)
ok(ids.every((id, i) => { const p = parseBookQuestionId(id); return !!p && p.subjectId === all[i].s.subjectId && p.bookKey === all[i].b.key && p.qid === all[i].r[0] }), 'every id parses back to its subject, book and number')
ok(parseBookQuestionId('q-abc123') === undefined, 'ordinary question ids are not book questions')
ok(all.every(({ r }) => (r[6] === 1 ? r[5] >= 1 && r[5] <= 5 : r[5] === 0)), 'syllabus questions carry a unit 1-5; the rest carry none')
ok(all.every(({ r }) => (typeof r[4] === 'number' && r[4] > 0) || !!r[8]), 'every question has a PDF page, or a note saying why not')
ok(all.filter(({ r }) => !r[4]).length === 14, 'only 14 lack a page: Silberschatz 17.1-17.10 and Horowitz-Sahni §1.4 Exercises 1-4 (not in the PDFs)')
ok(all.every(({ b, r }) => !r[3] || r[3] in b.sections), 'every section a question points to is in its book')
ok(all.every(({ b, r }) => r[2] in b.chapters), 'every chapter a question points to is in its book')
ok(all.every(({ r }) => r.length <= 9 && r[1].length < 50 && r.every((x) => typeof x !== 'string' || x.length < 100)), 'rows hold short references only, never question text')
const located = all.filter(({ r }) => r[7])
// Pressman's PDF was never sent, so its questions open at the right page without a marked box
const searchable = all.filter(({ s }) => s.subjectId !== 'se')
ok(located.length > 0.97 * searchable.length, `${located.length} of ${searchable.length} questions located on their page`)
ok(located.every(({ r }) => { const [x0, y0, x1, y1] = r[7]!; return 0 <= x0 && x0 < x1 && x1 <= 1 && 0 <= y0 && y0 < y1 && y1 <= 1 }), 'every box lies inside its page')
ok(books.every(({ b }) => b.pages > 0 && b.questions.every((r) => !r[4] || r[4] <= b.pages)), 'every page number is within its PDF')

const os = cat.subjects[0]
const S = os.books.find((b) => b.key === 'S')!
ok(sectionText(S, '5', '5.3') === '§5.3 Scheduling Algorithms', 'section text: §5.3 Scheduling Algorithms')
const W = os.books.find((b) => b.key === 'W')!
ok(sectionText(W, '1', 'App 1A').startsWith('Appendix 1A: '), 'Stallings appendix sections read as "Appendix 1A: …"')
const G = cat.subjects[2].books.find((b) => b.key === 'G')!
ok(sectionText(G, '1', '1.0') === 'Chapter 1: Opening pages of the chapter', 'unnumbered opening pages read as "Chapter 1: …"')

/* -------------------------------------------------------- building records */
const now = '2027-01-04T09:00:00.000Z'
const noSyllabus = toQuestion(os, S, S.questions.find((r) => r[0] === '5.13')!, getState(), now)
ok(noSyllabus.unitId === undefined, 'with no syllabus imported, no unit is linked')
ok(noSyllabus.statement === 'Silberschatz 10e — Exercise 5.13 · §5.3 Scheduling Algorithms · PDF page 317', `statement: ${noSyllabus.statement}`)
ok(noSyllabus.type === 'book' && noSyllabus.difficulty === undefined && noSyllabus.source === S.title, 'type "book", not rated, source = the book')

importReceivedSyllabi()
const linked = toQuestion(os, S, S.questions.find((r) => r[0] === '5.13')!, getState(), now)
ok(linked.unitId === 'os-pdf-u2', `with the received OS syllabus, Exercise 5.13 (CPU scheduling) links to Unit II (${linked.unitId})`)
const built = all.map(({ s, b, r }) => toQuestion(s, b, r, getState(), now))
const units = new Set(Object.values(getState().syllabi).flatMap((y) => y!.units.map((u) => u.id)))
ok(built.every((q) => !q.unitId || units.has(q.unitId)), 'every linked unit exists in the imported syllabi')
ok(built.filter((q) => q.unitId).length === all.filter(({ r }) => r[6] === 1).length, 'every syllabus question is linked to a unit')
ok(built.every((q) => !/[$*_`<>[\]\\]/.test(q.statement)), 'statements have no characters that Markdown or KaTeX would reinterpret')
const longest = Math.max(...built.map((q) => JSON.stringify(q).length))
ok(longest < 400, `each record is small (largest ${longest} characters as JSON)`)

/* ---------------------------------------------------------- add / remove */
const sylOS = os.books.flatMap((b) => rowsInScope(b, 'syllabus').map((r) => toQuestion(os, b, r, getState(), now)))
const a1 = addQuestions(sylOS)
ok('added' in a1 && a1.added === 420 + 442 + 314, `OS syllabus questions added (${JSON.stringify(a1)})`)
const a2 = addQuestions(sylOS)
ok('added' in a2 && a2.added === 0 && getState().questions.length === 1176, 'adding the same questions again adds nothing')
const wholeS = rowsInScope(S, 'all').map((r) => toQuestion(os, S, r, getState(), now))
const a3 = addQuestions(wholeS)
ok('added' in a3 && a3.added === 513 - 420, 'switching Silberschatz to the whole book adds only the questions not already there')

const someId = bookQuestionId('os', 'S', '5.13')
recordAttempt({ questionId: someId, response: '', result: 'correct', mode: 'bank' })
setSlice('bookmarks', (b) => [...b, { kind: 'question', id: someId, at: now }])
const sIds = getState().questions.filter((q) => q.id.startsWith(bookIdPrefix('os', 'S'))).map((q) => q.id)
ok(deleteQuestions(sIds) === 513, 'removing a book deletes its 513 questions')
ok(!getState().attempts.some((x) => x.questionId === someId) && !getState().bookmarks.some((x) => x.id === someId), 'their attempts and bookmarks go with them')
ok(getState().questions.length === 442 + 314, 'the other books stay')

// A browser that cannot hold the new size: nothing is added and the bank is saved as it was.
const before = getState().questions
const save = storage.save
storage.save = (k: string, v: unknown) => {
  if (k === 'questions' && Array.isArray(v) && v.length > before.length) throw new StorageError('Storage is full.')
  return save.call(storage, k, v)
}
const a4 = addQuestions(cat.subjects[2].books.flatMap((b) => rowsInScope(b, 'all').map((r) => toQuestion(cat.subjects[2], b, r, getState(), now))))
storage.save = save
ok('error' in a4 && getState().questions === before, `when storage is full nothing is added (${JSON.stringify(a4)})`)

/* ------------------------------------------- added once per account, automatically */
primeBookCatalog(cat)
const reset = () => {
  setSlice('questions', () => [])
  setSlice('prefs', (p) => ({ ...p, added: undefined }))
}
reset()
await addBookQuestionsOnce()
ok(getState().questions.length === 7443 && getState().prefs.added?.includes(BOOK_QUESTIONS) === true, `once: all ${getState().questions.length} questions from the 15 books, and the account is marked`)
ok(getState().questions.filter((q) => q.unitId).length === 3825, 'the 3,825 syllabus questions are linked to their units')
const st = getBookSeed()
ok(st.phase === 'done' && st.scope === 'all' && st.added === 7443, `seed state: ${JSON.stringify(st)}`)
const lathi = getState().questions.filter((q) => q.id.startsWith(bookIdPrefix('adc', 'L'))).map((q) => q.id)
deleteQuestions(lathi)
await addBookQuestionsOnce()
ok(getState().questions.length === 7443 - 362, 'running again adds nothing: a removed book stays removed')

// A browser that can hold the syllabus questions but not every book: the syllabus ones go in.
reset()
const save2 = storage.save
storage.save = (k: string, v: unknown) => {
  if (k === 'questions' && Array.isArray(v) && v.length > 4000) throw new StorageError('Storage is full.')
  return save2.call(storage, k, v)
}
await addBookQuestionsOnce()
const st2 = getBookSeed()
ok(getState().questions.length === 3825 && st2.phase === 'done' && st2.scope === 'syllabus', `limited storage: the 3,825 syllabus questions instead (${getState().questions.length}, ${JSON.stringify(st2)})`)
// A browser that can hold none of them: nothing added, not marked, so it is tried again next time.
reset()
storage.save = (k: string, v: unknown) => {
  if (k === 'questions' && Array.isArray(v) && v.length > 0) throw new StorageError('Storage is full.')
  return save2.call(storage, k, v)
}
await addBookQuestionsOnce()
storage.save = save2
ok(getState().questions.length === 0 && getBookSeed().phase === 'failed' && !getState().prefs.added?.includes(BOOK_QUESTIONS), 'no room at all: nothing added and the account is not marked')
await addBookQuestionsOnce()
ok(getState().questions.length === 7443, 'with room again, the next start adds them')

/* ------------------------------------------- book reading order and planning */
ok(books.every(({ b }) => b.ord.length === b.questions.length && [...b.ord].sort((x, y) => x - y).every((v, i) => v === i)), 'every book has a reading order covering each question once')
ok(books.every(({ b }) => {
  const secs = b.questions.map((r, i) => [b.ord[i], r[3]] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1])
  const runs = secs.filter((s, i) => i === 0 || s !== secs[i - 1])
  return runs.filter((s) => s).length === new Set(runs.filter((s) => s)).size
}), 'in reading order, each section\'s questions come together')
const idx = bookIndex()!
const sorted = [...getState().questions].sort(byBook(idx)).map((q) => q.id)
ok(sorted.slice(0, 6).join() === 'bk-os-S-1.1,bk-os-S-1.2,bk-os-S-1.4,bk-os-S-1.14,bk-os-S-1.16,bk-os-S-1.19', `"As in your books" starts with Silberschatz §1.1 then §1.2: ${sorted.slice(0, 6).join(' ')}`)
const wIdx = sorted.indexOf('bk-os-W-R1.1')
ok(sorted[wIdx + 1] === 'bk-os-W-1.4' && sorted[wIdx - 1].startsWith('bk-os-T-'), 'Stallings follows Tanenbaum; in §1.1 the review question comes before the problems')

ok(!workItems(getState()).some((i) => i.book), 'the overall workload (dashboard, analytics) does not count book questions')
const bq = planningItems(getState()).filter((i) => i.book)
const sections = new Set(all.map(({ s, b, r }) => sectionId({ subject: s, book: b, row: r }) + (r[6] ? '' : '~')))
ok(bq.length === sections.size, `one planning item per book section (${bq.length})`)
ok(bq.reduce((n, i) => n + i.book!.questionIds.length, 0) === 7443 && bq.every((i) => i.estimateMin === i.book!.questionIds.length * 10), 'they hold all 7,443 questions, 10 minutes each by default')
const s53 = bq.find((i) => i.key === 'bq:os-S:5.3')!
ok(s53 && s53.title === 'Silberschatz 10e · §5.3 Scheduling Algorithms' && s53.unitId === 'os-pdf-u2', `§5.3 is one item in Unit II: ${s53?.title}`)
const s53ids = s53.book!.questionIds
recordAttempt({ questionId: s53ids[0], response: '', result: 'correct', mode: 'bank' })
const after = planningItems(getState()).find((i) => i.key === 'bq:os-S:5.3')!
ok(after.doneMin === 10, 'a question tried counts as done in its section')
setSlice('prefs', (p) => ({ ...p, bookQuestionMin: 15 }))
ok(planningItems(getState()).find((i) => i.key === 'bq:os-S:5.3')!.estimateMin === s53ids.length * 15, 'minutes per question can be changed')
setSlice('prefs', (p) => ({ ...p, bookQuestionMin: undefined }))

const scope = (books: Record<string, 'syllabus' | 'all'>) => ({ subjects: {}, kinds: ['reading', 'lecture', 'practice', 'revision', 'custom'] as const, books })
const inSyl = P.itemsInScope(getState(), { ...scope({ 'os-S': 'syllabus' }), kinds: [...scope({}).kinds] })
ok(inSyl.length > 0 && inSyl.every((i) => i.book?.bookId === 'os-S' && i.book.inSyllabus) && inSyl.reduce((n, i) => n + i.book!.questionIds.length, 0) === 420, 'a plan with Silberschatz "Syllabus" takes its 420 syllabus questions')
const whole = P.itemsInScope(getState(), { ...scope({ 'os-S': 'all' }), kinds: [...scope({}).kinds] })
ok(whole.reduce((n, i) => n + i.book!.questionIds.length, 0) === 513, '"Whole book" takes all 513')
ok(P.itemsInScope(getState(), { subjects: { os: 'all' }, kinds: [...scope({}).kinds] }).every((i) => !i.book), 'without a book chosen, a plan has no book questions')
const av = { weekdayMin: [180, 180, 180, 180, 180, 180, 180], sessionMin: 60, bufferDays: 0 }
const pid = P.createPlan({ name: 'Kleinberg', scope: { subjects: {}, kinds: [...scope({}).kinds], books: { 'daa-K': 'all' } }, start: '2027-01-04', durationDays: 30, availability: av, prefs: { ...P.DEFAULT_SCHEDULE_PREFS, revision: { ...P.DEFAULT_SCHEDULE_PREFS.revision, enabled: false } } })
const tasks = getState().planTasks.filter((t) => t.planId === pid)
ok(tasks.length > 0 && tasks.every((t) => t.itemKey?.startsWith('bq:daa-K:')), `the plan schedules Kleinberg section by section (${tasks.length} sessions)`)
const firstDays = [...new Set(tasks.sort((a, b) => a.date.localeCompare(b.date)).map((t) => t.itemKey!.replace(/~$/, '')))].slice(0, 3)
ok(firstDays.join() === 'bq:daa-K:1.1,bq:daa-K:2.1,bq:daa-K:2.2', `in reading order: ${firstDays.join(', ')}`)

/* ------------------------------------- a planned book section and its questions stay in step */
const kTask = (key: string) => getState().planTasks.filter((t) => t.planId === pid && t.itemKey === key)
const keyOf = (sec: string) => tasks.find((t) => t.itemKey!.replace(/~$/, '') === `bq:daa-K:${sec}`)!.itemKey!
const k11 = planningItems(getState()).find((i) => i.key === keyOf('1.1'))!
const k11ids = k11.book!.questionIds
ok(kTask(k11.key).length > 0 && kTask(k11.key).every((t) => t.status === 'pending'), 'Kleinberg 1.1 is planned and open')
setQuestionsDone(k11ids.slice(0, -1), true)
ok(kTask(k11.key).every((t) => t.status === 'pending'), 'with one question left, its session stays open')
setQuestionsDone(k11ids.slice(-1), true)
ok(kTask(k11.key).every((t) => t.status === 'done' && t.doneElsewhere), 'ticking the last question in the Question Bank ticks off the planned section')
setQuestionsDone(k11ids.slice(0, 1), false)
ok(kTask(k11.key).every((t) => t.status === 'pending' && t.doneMin === 0), 'clearing a tick reopens it')
setQuestionsDone(k11ids, false)
const k21 = planningItems(getState()).find((i) => i.key === keyOf('2.1'))!
recordAttempt({ questionId: k21.book!.questionIds[0], response: 'x', result: 'correct', mode: 'bank' })
for (const t of kTask(k21.key)) P.completeTask(t.id)
const doneK = () => lastAttemptByQuestion(getState().attempts)
ok(k21.book!.questionIds.every((id) => doneK().has(id)), 'finishing the section in the planner ticks all its questions')
ok(planningItems(getState()).find((i) => i.key === k21.key)!.doneMin === k21.estimateMin, 'and it is counted once')
P.recordTaskProgress(kTask(k21.key)[0].id, 0)
ok(k21.book!.questionIds.slice(1).every((id) => !doneK().has(id)), 'reopening it in the planner clears the ticks it added')
ok(doneK().get(k21.book!.questionIds[0])?.mode === 'bank', 'but keeps the question you answered')

/* ------------------------------------------------------------- tick boxes */
const sec11 = getState().questions.filter((q) => q.id.startsWith('bk-os-S-1.')).slice(0, 3).map((q) => q.id)
const doneNow = () => lastAttemptByQuestion(getState().attempts)
const before2 = getState().attempts.length
ok(setQuestionsDone(sec11, true) === 3 && sec11.every((id) => doneNow().get(id)?.mode === 'mark'), 'ticking three questions marks them done')
ok(setQuestionsDone(sec11, true) === 0, 'ticking them again changes nothing')
ok(setQuestionsDone([sec11[0]], false) === 1 && !doneNow().has(sec11[0]) && doneNow().has(sec11[1]), 'clearing one tick makes it not done again; the others stay done')
ok(getState().attempts.length === before2 + 4, 'every tick is kept in the history; answers are never deleted')
recordAttempt({ questionId: sec11[0], response: 'x', result: 'incorrect', mode: 'bank' })
ok(doneNow().get(sec11[0])?.mode === 'bank', 'answering it again makes it done again')
const qst = questionStats(getState().questions.filter((q) => sec11.includes(q.id)), getState().attempts)
ok(qst.attempted === 3 && qst.attempts === 1 && qst.correct === 0, `ticks count as done but not as answers in accuracy (${JSON.stringify(qst)})`)
const bq11 = planningItems(getState()).find((i) => i.book?.questionIds.includes(sec11[1]))!
ok(bq11.doneMin >= 10, 'a ticked question counts as done in its planned book section')
setQuestionsDone(sec11, false)
ok(sec11.every((id) => !doneNow().has(id)), 'clearing all three')

/* ------------------------------------------------- questions found missing later */
const laterIds = Object.entries(ADDED_LATER).flatMap(([b, qs]) => qs.map((q) => bookQuestionId(b.split('-')[0], b.split('-')[1], q)))
ok(laterIds.length === 11 && laterIds.every((id) => getState().questions.some((q) => q.id === id)), 'a new bank gets the 11 questions found missing too')
ok(getState().prefs.added?.includes(BOOK_ADDITIONS) === true, 'and is marked so they are not added twice')
// A bank filled before the audit: without them, and with Haykin removed.
deleteQuestions(laterIds)
deleteQuestions(getState().questions.filter((q) => q.id.startsWith(bookIdPrefix('adc', 'H'))).map((q) => q.id))
setSlice('prefs', (p) => ({ ...p, added: (p.added ?? []).filter((x) => x !== BOOK_ADDITIONS) }))
const n0 = getState().questions.length
await addBookQuestionsOnce()
const got = getState().questions.length - n0
ok(got === 8 && !getState().questions.some((q) => q.id.startsWith(bookIdPrefix('adc', 'H'))), `an older bank gets the missing questions of its books (${got}); a removed book stays removed`)
await addBookQuestionsOnce()
ok(getState().questions.length - n0 === 8, 'only once')

/* ------------------------------------------------------------ lecture playlists */
const pl = getState().resources.find((r) => r.id === 'res-adc-gate-academy-comm')!
ok(!!pl && pl.type === 'playlist' && pl.subjectId === 'adc' && pl.videos!.length === 31, 'the ADC playlist you sent is in Learning Resources with its 31 lectures')
ok(pl.videos!.reduce((n, v) => n + v.sec, 0) === 209555 && pl.videos!.every((v) => v.url?.startsWith('https://www.youtube.com/watch?v=') && v.url.includes('list=PLb2wGSuEdRG_cYGoxBqtjiA3GuDNc89Xz')), 'lengths (58 h 13 min in all) and links as in your export')
const v2 = pl.videos!.find((v) => v.title.startsWith('Lect 02'))!
ok(v2.topicIds?.[0] === 'adc-chat-u2-t1' && v2.unitId === 'adc-chat-u2', 'Lecture 2 (Amplitude Modulation) is under Unit 2, topic 2.1')
ok(pl.videos!.filter((v) => !v.topicIds && !v.unitId).length === 7, 'the 7 lectures on things your syllabus does not list have no topic')
const lec2 = workItems(getState()).find((i) => i.key === `vid:${pl.id}:${v2.id}`)!
ok(lec2.topicId === 'adc-chat-u2-t1' && lec2.kind === 'lecture' && lec2.estimateMin === 100, 'a placed lecture is planned with its topic (100 min)')
const tOrder = workItems(getState()).find((i) => i.key === 'topic:adc-chat-u2-t1')!.order
ok(lec2.order > tOrder && lec2.order < workItems(getState()).find((i) => i.key === 'topic:adc-chat-u2-t2')!.order, 'right after reading that topic')
setSlice('resources', (l) => l.filter((r) => r.id !== pl.id))
addLecturesOnce()
ok(!getState().resources.some((r) => r.id === pl.id), 'added once: a deleted playlist is not added back')

/* -------------------------------------------------------------- playing in place */
ok(!canEmbedVideos('abc123.claudeusercontent.com', undefined) && !canEmbedVideos('claude.ai', undefined) && !canEmbedVideos('x.claude.site', undefined), 'no player on Claude pages (embedding is blocked there): the YouTube link stays')
ok(canEmbedVideos('semester-garden.vercel.app', undefined) && canEmbedVideos('localhost', undefined), 'the player shows on a copy you host yourself')
ok(!canEmbedVideos('localhost', '0') && canEmbedVideos('claude.ai', '1'), 'VITE_EMBED_VIDEOS=0/1 overrides the check')
ok(youTubeId('https://www.youtube.com/watch?v=fTDuDxDLgME&list=PLb2wGSuEdRG_cYGoxBqtjiA3GuDNc89Xz&index=2') === 'fTDuDxDLgME' && youTubeId('https://youtu.be/J2ifneIg3Zs') === 'J2ifneIg3Zs' && youTubeId('https://example.com/v=1') === undefined, 'the video id is read from watch, youtu.be and embed links')
ok(embedUrl('fTDuDxDLgME').startsWith('https://www.youtube-nocookie.com/embed/fTDuDxDLgME?'), 'the privacy-enhanced player is used')
ok(JSON.parse(readFileSync('vercel.json', 'utf8')).headers[0].headers.find((h: { key: string }) => h.key === 'Content-Security-Policy').value.includes('frame-src https://www.youtube-nocookie.com'), 'the Vercel settings allow that player and nothing else')

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
