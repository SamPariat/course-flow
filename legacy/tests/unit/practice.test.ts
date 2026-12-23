// A practice session survives a reload: it is kept on this device, offered again where you left off, and
// never records the same question twice.
import { storage } from '../../src/store/store'
import { loadPractice, savePractice, type PracticeSession } from '../../src/lib/practiceSession'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const all = new Set(['a', 'b', 'c', 'd'])
const s = (p: Partial<PracticeSession> = {}): PracticeSession => ({ ids: ['a', 'b', 'c', 'd'], i: 0, results: {}, done: false, ...p })

ok(loadPractice(all) === null, 'nothing to resume at first')
savePractice(s({ i: 2, results: { a: 'correct', b: 'skipped' } }))
let got = loadPractice(all)!
ok(got.i === 2 && got.results.a === 'correct' && got.ids.length === 4, 'the session comes back where it was')

savePractice(s({ i: 1, results: { a: 'correct', b: 'incorrect' } }))
ok(loadPractice(all)!.i === 2, 'a question already answered is not asked again')
savePractice(s({ i: 3, results: { d: 'correct' } }))
ok(loadPractice(all) === null, 'if the last one was answered there is nothing left to resume')

savePractice(s({ i: 2, results: { a: 'correct' } }))
got = loadPractice(new Set(['b', 'c', 'd']))!
ok(got.ids.join() === 'b,c,d' && got.ids[got.i] === 'c', 'deleted questions drop out and you stay on the same one')
savePractice(s({ i: 0 }))
ok(loadPractice(new Set()) === null, 'no questions left, nothing to resume')

savePractice(s({ done: true }))
ok(loadPractice(all) === null, 'a finished session is not offered')
savePractice(s({ i: 1 }))
savePractice(null)
ok(loadPractice(all) === null, 'discarding removes it')
storage.save('practice', { ids: 'nonsense' })
ok(loadPractice(all) === null, 'damaged data is ignored')

if (fails) { console.log(`${fails} FAILED`); process.exit(1) }
console.log('ALL PASSED')
