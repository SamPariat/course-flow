// A syllabus topic that is only a piece of its heading is shown with the heading.
import { topicLabel } from '../../src/lib/derive'
import { topicTitle } from '../../src/lib/workload'
import { RECEIVED_SYLLABI } from '../../src/data/receivedSyllabi'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const all = RECEIVED_SYLLABI.flatMap((d: any) => d.units.flatMap((u: any) => u.topics.map((t: any) => ({ ...t, subject: d.subjectId }))))
const find = (subject: string, group: string, title: string) => all.find((t: any) => t.subject === subject && t.group === group && t.title === title) as any
const name = (s: string, g: string, t: string) => topicLabel(find(s, g, t))

ok(name('os', 'Overview of Operating systems', 'structure') === 'Operating systems: structure', `OS structure says what it is (${name('os', 'Overview of Operating systems', 'structure')})`)
ok(name('os', 'Deadlocks', 'prevention') === 'Deadlocks: prevention' && name('os', 'Virtual memory concept', 'demand paging') === 'Virtual memory: demand paging', 'so do the other fragments')
ok(name('daa', 'Performance Analysis', 'Efficiency') === 'Performance Analysis: Efficiency', 'a single word gets its heading too')
ok(name('os', 'Deadlocks', 'deadlock prevention') === 'Deadlock prevention' && topicLabel(all.find((t: any) => t.title === 'system boot') as any) === 'System boot', 'a name with the word in it, or with no heading, just starts with a capital')
ok(name('os', 'Process synchronization', 'classic synchronization problems').startsWith('Process synchronization: '), 'even a long fragment')
ok(name('cn', 'The Data Link Layer', 'Data Link Layer Design Issues') === 'Data Link Layer Design Issues' && name('cn', 'Physical Layer', 'The Physical Layer') === 'The Physical Layer', 'a name that already says it is left alone')
ok(name('daa', 'Dynamic programming', 'Matrix chain multiplication') === 'Matrix chain multiplication', 'and so is a full name')
const bare = all.filter((t: any) => /^[a-z]{2,}/.test(topicLabel(t)))
ok(!bare.length, `no topic name starts in mid-sentence (${bare.map((t: any) => t.title).join(', ')})`)
ok(topicTitle(find('os', 'Overview of Operating systems', 'operations')) === 'Operating systems: operations', 'the planner uses the same heading')

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
