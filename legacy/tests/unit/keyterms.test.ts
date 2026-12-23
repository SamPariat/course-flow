// A written answer compared with the model answer (or your notes): which points it may have left out. Words only, never a grade.
import { comparePoints } from '../../src/lib/keyterms'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const model = `Deadlock needs four conditions:

- **Mutual exclusion**: a resource is held by only one process at a time.
- Hold and wait: a process holds one resource while waiting for another.
- No preemption: resources cannot be forcibly taken away.
- Circular wait: processes form a cycle, each waiting on the next.`

const half = comparePoints(model, 'Mutual exclusion means only one process can hold a resource. In hold and wait a process is holding resources and waits for others.')!
ok(half.total === 4, `the heading line is not a point; the four bullets are (${half.total})`)
ok(half.missing.length === 2 && half.missing[0].text.startsWith('No preemption') && half.missing[1].text.startsWith('Circular wait'), `the two points not written about are listed (${half.missing.map((p) => p.text.slice(0, 12))})`)
ok(half.missing[0].words.includes('preemption'), 'with the words not found')
ok(!half.missing[0].text.includes('**'), 'shown as plain text')

const all = comparePoints(model, 'mutual exclusion: one process holds a resource at a time. hold and wait: holding one and waiting for another. no preemption, a resource cannot be forcibly taken. circular wait is a cycle of processes waiting on the next')!
ok(all.missing.length === 0, `an answer covering every point, in other word forms, has nothing listed (${all.missing.map((p) => p.words)})`)

const prose = comparePoints('A page table maps virtual pages to physical frames. The translation lookaside buffer caches recent translations to avoid extra memory accesses.', 'The page table maps each virtual page onto a physical frame.')!
ok(prose.total === 2 && prose.missing.length === 1 && prose.missing[0].text.startsWith('The translation'), 'sentences of a paragraph are points too')

ok(comparePoints(model, 'yes') === null, 'too little written to compare')
ok(comparePoints('42', 'a long enough answer about deadlock conditions') === null, 'nothing in the reference to compare with')
ok(comparePoints('', 'a long enough answer about deadlock conditions') === null, 'no reference')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
