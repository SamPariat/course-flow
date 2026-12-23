// Every homework unit that lists exercises finds them in the question bank, in the edition the bank has.
import catalog from '../../src/data/bookQuestions.json'
import { assignedQuestions } from '../../src/lib/lectureMaterial'
import { homeworkUnits, loadSavedState } from '../../src/courseplanner/CourseFlow'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
for (const id of ['se_nptel', 'cn_full', 'os_full', 'adc_ef', 'ab_dsa_algo', 'striver', 'adc']) {
  const units = homeworkUnits(id) as any[]
  let total = 0
  for (const u of units) {
    const subject = (catalog as any).subjects.find((s: any) => s.subjectId === u.subjectId)
    const { matched, mismatched } = assignedQuestions(subject, u.ids ? { ids: u.ids, book: u.book } : u)
    total += matched.length
    if (mismatched.length) ok(false, `${id} ${u.id} follows another edition: ${mismatched.join(', ')}`)
    const lists = u.ids ? u.ids.length > 0 : /\d/.test(u.problems)
    if (lists && !matched.length) ok(false, `${id} ${u.id} lists exercises and none is found: ${u.problems}`)
  }
  ok(units.length > 0 && total > 0, `${id}: ${units.length} units, ${total} questions`)
}
const mem = new Map<string, string>()
;(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) }
void loadSavedState
if (fails) { console.log(`${fails} FAILED`); process.exit(1) }
console.log('ALL PASSED')
