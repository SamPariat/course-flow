// A topic's page finds its lectures and questions by name, and repeated topics can be merged without losing anything.
import { getState, setSlice } from '../../src/store/store'
import { mergeTopics } from '../../src/store/actions'
import { aboutTopic, repeatedTopics } from '../../src/lib/topicWork'
import { sourceName } from '../../src/lib/text'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const found = (title: string, group: string | undefined, titles: string[]) => aboutTopic({ title, group }, titles).map((i) => titles[i]).join(' + ')
const eq = (got: string, want: string, m: string) => ok(got === want, `${m}${got === want ? '' : ` (got ${JSON.stringify(got)})`}`)
eq(found('Deadlock Prevention', undefined, ['Deadlock Prevention (Part 1)', 'Deadlock Avoidance']), 'Deadlock Prevention (Part 1)', 'a lecture that names the topic is found, one about something near it is not')
eq(found('thrashing', 'Virtual memory', ['Virtual Memory', 'Thrashing']), 'Thrashing', 'the heading above a topic does not have to be in the title')
eq(found('structure', 'Disk', ['Operating System Structure', 'Disk Structure']), 'Disk Structure', 'but a vague word needs it')
eq(found('services', 'Physical Layer', ['Link Layer Services', 'Operating System Services']), '', 'and without it nothing is offered')
eq(found('IP addressing (Classful and Classless)', undefined, ['Basics of IP Addressing', 'Classful Addressing', 'Port Numbers']), 'Basics of IP Addressing + Classful Addressing', 'words in brackets count as names too')
eq(found('Go-back-N', 'Data Link Layer', ['Go-Back-N ARQ', 'Copy Back']), 'Go-Back-N ARQ', 'hyphens and capitals do not matter')
eq(found('Introduction', undefined, ['Introduction to Trees']), '', 'a name with no word that matters finds nothing')
eq(found('Case studies of latest operating systems', undefined, ['Operating System Structure', 'Sockets in Operating System']), '', 'nor does one with only the course\'s own name in it')
eq(found('scheduling', 'Disk', ['Disk Scheduling', ...Array.from({ length: 9 }, (_, i) => `CPU Scheduling ${i}`)]), 'Disk Scheduling', 'or the ones under the topic\'s heading')
const many = Array.from({ length: 10 }, (_, i) => `Subnetting (Example ${i})`)
eq(found('subnetting', 'Network Layer', [...many, '112. Subnetting']), '112. Subnetting', 'when half the course mentions a word, only the lecture that is just about it')
ok(sourceName('DAA syllabus (image you sent)') === 'DAA syllabus' && sourceName('ADC syllabus you typed in the chat') === 'ADC syllabus', 'sources are named plainly')

const t = (id: string, title: string) => ({ id, title, subtopics: [] })
setSlice('syllabi', () => ({ os: { subjectId: 'os', units: [{ id: 'u1', label: 'Unit I', topics: [t('a', 'Deadlock prevention'), t('b', 'Paging'), t('c', 'Deadlock Prevention')] }, { id: 'u2', label: 'Unit II', topics: [t('d', 'Paging')] }] } }) as any)
setSlice('progress', () => ({ c: { topicId: 'c', status: 'completed' } }) as any)
setSlice('notes', () => ({ a: { topicId: 'a', text: 'one' }, c: { topicId: 'c', text: 'two' } }) as any)
setSlice('sessions', () => [{ id: 's', topicId: 'c', date: '2026-12-01', minutes: 5, source: 'manual', createdAt: '' }] as any)
const twice = repeatedTopics(getState().syllabi.os)
ok(twice.length === 1 && twice[0].keep.id === 'a' && twice[0].extra[0].id === 'c', 'a topic listed twice in one unit is found; the same name in another unit is left')
const undo = mergeTopics('os', 'a', ['c'])
const s = getState()
ok(s.syllabi.os.units[0].topics.map((x) => x.id).join() === 'a,b', 'one is left')
ok(s.progress.a?.status === 'completed' && !s.progress.c, 'with the tick')
ok((s.notes.a as any).text === 'one\n\ntwo', 'both notes')
ok(s.sessions[0].topicId === 'a', 'and the study time')
undo()
ok(getState().syllabi.os.units[0].topics.length === 3 && getState().progress.c?.status === 'completed' && (getState().notes.a as any).text === 'one', 'Undo puts it all back')
if (fails) { console.log(`${fails} FAILED`); process.exit(1) }
console.log('ALL PASSED')
