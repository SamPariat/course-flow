// Saved data that cannot be read is kept aside and reported. It is never taken for "no data" and written over.
const mem = new Map<string, string>()
const ls = {
  getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)), removeItem: (k: string) => void mem.delete(k),
  key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size },
}
;(globalThis as any).localStorage = ls
;(globalThis as any).window = { localStorage: ls, addEventListener: () => {}, removeEventListener: () => {}, location: { hash: '' } }
;(globalThis as any).document = { addEventListener: () => {}, visibilityState: 'visible' }
const P = 'studyhub.v1.'
const cut = '{"engLibrary":[{"id":"os_full","active":tr'
mem.set(`${P}schema`, '2')
mem.set(`${P}coursePlan`, cut)
mem.set(`${P}sessions`, '{"not":"a list"}')
mem.set(`${P}notes`, '{"t1":{"topicId":"t1","text":"kept"}}')

const s = await import('../../src/store/store')
let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const parts = s.damagedParts()
ok(parts.map((p) => p.slice).sort().join() === 'coursePlan,sessions', `both damaged parts are found (${parts.map((p) => p.slice)})`)
ok(s.getState().coursePlan === null && Array.isArray(s.getState().sessions), 'the app opens with those parts empty, not broken')
ok((s.getState().notes.t1 as any).text === 'kept', 'and the rest as it was')
s.setSlice('coursePlan', () => ({ engLibrary: [], fresh: true }) as any)
s.setSlice('sessions', () => [])
await new Promise((r) => setTimeout(r, 400))
ok(JSON.parse(mem.get(`${P}coursePlan`)!).fresh === true, 'new work is saved')
ok(s.storage.load(parts.find((p) => p.slice === 'coursePlan')!.key) === cut, 'and the damaged plan is still there, character for character')
ok(s.damagedText().includes('os_full') && JSON.parse(s.damagedText()).parts.length === 2, 'it can be downloaded')
s.forgetDamaged()
ok(s.damagedParts().length === 0 && ![...mem.keys()].some((k) => k.includes('damaged')), 'and removed when you say so')
if (fails) { console.log(`${fails} FAILED`); process.exit(1) }
console.log('ALL PASSED')
process.exit(0)
