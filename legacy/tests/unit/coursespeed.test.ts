// Course Planner plans at your real speed: every quarter step to 4x, set for all courses or for one.
import { setToday } from './fakeDate'
setToday(2026, 12, 22)
const mem = new Map<string, string>()
;(globalThis as any).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k), key: () => null, length: 0 }
;(globalThis as any).window = (globalThis as any).window ?? { location: { hash: '' }, addEventListener: () => {}, removeEventListener: () => {} }
;(globalThis as any).document = { addEventListener: () => {}, visibilityState: 'visible' }

const CF = await import('../../src/courseplanner/CourseFlow')
const { getState } = await import('../../src/store/store')

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const near = (a: number, b: number, tol = 0.02) => Math.abs(a - b) <= tol

ok(CF.SPEEDS.join() === '1,1.25,1.5,1.75,2,2.25,2.5,2.75,3,3.25,3.5,3.75,4', `every quarter step from 1x to 4x (${CF.SPEEDS})`)

const base = CF.createDefaultState()
const two = { ...base, engLibrary: base.engLibrary.map((p: any) => ({ ...p, active: p.id === 'os_full' || p.id === 'cn_full' })) }
const state = { ...two, settings: { ...two.settings, engStartDate: '2026-12-22', courseSpeeds: { os_full: 3 } } }
const os = state.engLibrary.find((p: any) => p.id === 'os_full')
const cn = state.engLibrary.find((p: any) => p.id === 'cn_full')

ok(CF.speedOf(state.settings, 'os_full') === 3 && CF.speedOf(state.settings, 'cn_full') === 1 && CF.speedOf({ engSpeed: 1.5 }, 'cn_full') === 1.5, 'a course has its own speed, or the one for all')

const sim = CF.simulateEngineering(state)
const items = sim.days.flatMap((d: any) => d.items)
ok(near(sim.totalWatchHrs, os.hrs / 3 + cn.hrs, 0.05), `the total is each course at its speed (${sim.totalWatchHrs.toFixed(2)} h)`)
ok(items.filter((x: any) => x.id === 'os_full').every((x: any) => near(x.rawHrs, x.watchHrs * 3)), 'a day of the 3x course holds three times the video')
ok(items.filter((x: any) => x.id === 'cn_full').every((x: any) => near(x.rawHrs, x.watchHrs)), 'and the other course stays at 1x')
ok(near(items.filter((x: any) => x.id === 'os_full').reduce((a: number, x: any) => a + x.rawHrs, 0), os.hrs, 0.05), 'every lecture of it is still planned')
ok(sim.days.length < CF.simulateEngineering(two).days.length, 'so the plan ends sooner')

const inputs = CF.buildSectionPlanInputs(state)
const hours = (id: string) => inputs.courses.find((c: any) => c.id === id).sections.reduce((a: number, x: any) => a + x.lecHours, 0)
ok(near(hours('os_full'), os.hrs / 3, 0.3) && near(hours('cn_full'), cn.hrs, 0.3), `sections use the same speeds (${hours('os_full').toFixed(1)}, ${hours('cn_full').toFixed(1)})`)

const ticked = CF.applyVideoWatched(state, 'plan:os_full', { id: 'L1' } as any, true, '2026-12-22')
const raw = Object.values(ticked.watched.os_full).length ? Object.keys(ticked.watched.os_full).reduce((a, k) => a + (Number(k.split(':')[1]) - Number(k.split(':')[0])), 0) : 0
CF.reconcileStudyLog(ticked)
const session = getState().sessions.find((s) => s.id === 'cp:2026-12-22:e-os_full')
ok(!!session && session.minutes === Math.round((raw / 3) * 60), `the study log records the time it took at 3x (${session?.minutes} of ${(raw * 60).toFixed(0)} video minutes)`)

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
