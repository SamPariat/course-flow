/** The problem log: kept on the device, small, and free of anything the person wrote. */
import { clearErrors, readErrors, recordError, reportText, routeOf, scrub } from '../../src/lib/errorLog'

let fails = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) fails++ }
const mem = new Map<string, string>()
;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) }

ok(scrub('Unexpected token in "my secret note about exams" at position 3') === 'Unexpected token in … at position 3', 'quoted text is removed')
ok(scrub("Cannot read properties of undefined (reading 'title')").includes("reading 'title'"), 'a property name stays: it says where the fault is')
ok(!scrub('failed for someone@example.com at https://x.test/a?token=abc123').match(/someone|abc123/), 'addresses and query strings are removed')
ok(scrub("can't open 'My private file'") === "can't open …", 'an apostrophe is not mistaken for a quote')
ok(scrub('x'.repeat(900)).length <= 201, 'long messages are cut')
ok(routeOf('#/topics/t_81ab/edit') === '/topics/:id/edit' && routeOf('#/search?q=deadlock') === '/search' && routeOf('#/subjects/os?tab=marks') === '/subjects/:id' && routeOf('') === '/', 'the page type is kept, not ids or search words')

const boom = new TypeError("Cannot read properties of undefined (reading 'x') in 'Deadlock notes'")
boom.stack = `TypeError: Deadlock notes\n    at Foo (https://site.test/assets/index-ab12.js:3:104)\n    at bar (https://site.test/assets/vendor-9.js:1:2)`
recordError(boom, '#/topics/abc')
recordError(boom, '#/topics/abc')
ok(readErrors().length === 1 && readErrors()[0].count === 2, 'a repeat is counted, not added again')
const text = reportText()
ok(text.includes('index-ab12.js:3:104') && text.includes('TypeError') && text.includes('/topics/:id'), 'the report says what, where in the code and which page')
ok(!text.includes('Deadlock') && !text.includes('site.test') && !text.includes('abc'), 'and holds none of the person’s words or ids')
for (let i = 0; i < 40; i++) recordError(new Error(`problem ${i}`), '#/')
ok(readErrors().length === 20 && readErrors()[0].message === 'problem 39', 'only the latest twenty are kept, newest first')
recordError('a plain string rejection', '#/')
ok(readErrors()[0].message === 'a plain string rejection', 'things that are not Errors are recorded too')
clearErrors()
ok(readErrors().length === 0, 'it can be cleared')
mem.set('studyhub.errors', 'not json')
ok(readErrors().length === 0, 'a damaged log does not break anything')
if (fails) process.exit(1)
console.log('ALL PASSED')
