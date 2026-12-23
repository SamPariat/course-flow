// The Classroom plays the planner's courses, and "watched" there is the same tick as in the planner.
import { setToday } from './fakeDate'
import {
  applyBlockTick, applyVideoWatched, classroomPlaylists, createDefaultState, mirrorTicks, saveVideoWatched, lectureWatched, migrateTicks, plannerPlaylists, simulateEngineering, watchOf,
} from '../../src/courseplanner/CourseFlow'
import { atSpeed, continueAcross, resumeIn, SPEEDS, speedStep } from '../../src/lib/classroom'
import { hoursByDate } from '../../src/courseplanner/coverage'
import { getState, setSlice } from '../../src/store/store'
import { setVideoDone } from '../../src/store/actions'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
setToday(2026, 12, 22)
;(globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
;(globalThis as any).window = (globalThis as any).window ?? { location: { hash: '' } }
const TODAY = '2026-12-22'

const start = createDefaultState()
const lists = plannerPlaylists(start)
ok(lists.map((l: any) => l.id).join() === 'plan:se_nptel,plan:cn_full,plan:os_full,plan:adc_ef,plan:ab_dsa_algo', `a playlist for each of the five active courses (${lists.map((l: any) => l.id)})`)
const se = lists[0]
ok(se.type === 'playlist' && se.subjectId === 'se' && se.videos!.length === 60 && se.videos!.every((v: any) => /youtube\.com\/watch\?v=/.test(v.url) && v.sec > 0 && !v.done), 'with every lecture, its link and length, none watched')
const [, cn, os, ef, ab] = lists
const paid = (l: any) => l.videos.filter((v: any) => v.paid)
const CN_PAGE = 'https://www.nesoacademy.org/cs/06-computer-networks'
ok(cn.videos!.length === 248 && paid(cn).length === 118 && paid(cn)[0].id === 'L131' && paid(cn).every((v: any) => v.url === CN_PAGE && v.sec > 0 && v.title), `Computer Networks: chapters 4-8 are paid, keep name and length, and open the course page (${paid(cn).length})`)
ok(os.videos!.length === 216 && paid(os).length === 145 && paid(os)[0].id === 'L72', `Operating Systems: chapters 7-12 are paid (${paid(os).length})`)
ok(paid(se).length === 0 && paid(ef).length === 0 && ef.videos!.length === 218, 'nothing is paid in Software Engineering or Engineering Funda')
ok(cn.videos![0].url === 'https://www.youtube.com/watch?v=VwN91x5i25g' && os.videos![70].url === 'https://www.youtube.com/watch?v=LlnBI2yjvlg' && !os.videos![71].url!.includes('youtube'), 'a free Neso lecture plays its own YouTube video')
ok(ef.videos!.length === 218 && ef.videos!.every((v: any) => v.url.startsWith('https://www.youtube.com/watch?v=') && !v.list) && ef.videos![98].url!.endsWith('=Z0Ylnk8zXRo'), 'Engineering Funda: all 218, analog then digital, each its own video')
ok(cn.videos![0].section === 'Chapter 1: Introduction to Computer Networks' && cn.videos![130].section === 'Chapter 4: Network Layer Protocols' && os.videos![215].section === 'Chapter 12: Mass Storage Structure', 'lectures are grouped by chapter')
ok(se.videos![0].section === 'Week 1' && se.videos![59].section === 'Week 12', 'NPTEL lectures are grouped by week')

const udemy = ab.videos!.filter((v: any) => v.id.startsWith('U'))
const tube = ab.videos!.filter((v: any) => v.id.startsWith('Y'))
ok(udemy.length === 381 && udemy.every((v: any) => v.paid && !v.approx && v.sec > 0 && v.url === 'https://www.udemy.com/course/datastructurescncpp/'), `Abdul Bari: Udemy sections 1-22 are all paid (${udemy.length})`)
ok(tube.length === 84 && tube.every((v: any) => !v.paid && v.url.startsWith('https://www.youtube.com/watch?v=') && v.sec > 0) && tube[0].title.includes('Introduction to Algorithms'), `and the 84 YouTube lectures are free (${tube.length})`)
ok(udemy[0].id === 'U1-1' && udemy[0].section === 'Udemy 1. Before we Start' && tube[17].section.startsWith('YouTube'), 'by Udemy section, then by YouTube unit')
const named = (id: string) => udemy.find((v: any) => v.id === id)?.title
ok(named('U1-1') === "1. Instructor's Note" && named('U5-1') && named('U22-n1') === '381. Disjoint Subsets' && udemy.every((v: any) => !/, lecture \d+$/.test(v.title)), `Udemy lectures carry the names of the owner's sheet (${named('U1-1')}, ${named('U22-15')})`)
ok(udemy.filter((v: any) => v.section.startsWith('Udemy 22.')).length === 9 && udemy.filter((v: any) => v.section.startsWith('Udemy 16.')).length === 11, 'with as many lectures in a section as the sheet lists')

// Abdul Bari ticks are planner hours like any other
let a = applyVideoWatched(createDefaultState(), 'plan:ab_dsa_algo', udemy[0] as any, true, TODAY)
ok(plannerPlaylists(a)[4].videos!.filter((v: any) => v.done).map((v: any) => v.id).join() === 'U1-1', 'a ticked Udemy lecture reads as watched, and only it')
a = applyVideoWatched(a, 'plan:ab_dsa_algo', tube[0] as any, true, TODAY)
ok(plannerPlaylists(a)[4].videos!.filter((v: any) => v.done).map((v: any) => v.id).join() === 'U1-1,Y1' && watchOf(a, 'ab_dsa_algo').spans.length === 2, 'so does a YouTube lecture')
const skip = plannerPlaylists({ ...a, abToggles: { ...a.abToggles, skipBasics: true, skipBonus: true } })[4].videos!
ok(skip[0].id === 'U4-1' && skip.filter((v: any) => v.id.startsWith('Y')).length === 77, `the planner's skip choices apply, and lectures keep their ids (${skip[0].id})`)
const abDay = simulateEngineering(createDefaultState()).days.find((d: any) => d.items.some((i: any) => i.id === 'ab_dsa_algo'))!
const abTicked = plannerPlaylists(applyBlockTick(createDefaultState(), abDay.iso, 'ab_dsa_algo', true, TODAY))[4].videos!.filter((v: any) => v.done)
ok(abTicked.length > 0 && abTicked[0].id === 'U1-1', `a block ticked in the planner reads as watched here (${abTicked.length})`)

// where Resume goes
const list = { id: 'x', type: 'playlist', videos: [{ id: 'a', done: true }, { id: 'b', done: false, paid: true }, { id: 'c', done: false }, { id: 'd', done: false }] } as any
const at = (videoId: string, updatedAt = '2026-12-21T10:00:00Z', resourceId = 'x') => ({ resourceId, videoId, posSec: 90, updatedAt, notes: [], bookmarks: [], checkpoints: [] })
ok(resumeIn(list, {}).id === 'b', 'Resume: the first lecture not ticked, paid or free')
ok(resumeIn(list, { 'x:c': at('c') }).id === 'c', 'the lecture you were last in, while it is not ticked')
ok(resumeIn(list, { 'x:a': at('a') }).id === 'b', 'after a ticked one, the next not ticked')
ok(resumeIn({ ...list, videos: list.videos.map((v: any) => ({ ...v, done: true })) }, {}).id === 'a', 'all ticked: from the start')
const two = [list, { ...list, id: 'y' }]
ok(continueAcross(two, { 'x:c': at('c'), 'y:d': at('d', '2026-12-22T10:00:00Z', 'y') })?.video.id === 'd' && continueAcross(two, {}) === undefined, 'Continue: the lecture played most recently, in any course')

// speeds
ok(SPEEDS.join() === '1,1.25,1.5,1.75,2,2.25,2.5,2.75,3,3.25,3.5,3.75,4', 'every quarter step from 1x to 4x')
ok(speedStep(1.75, 1, 2) === 2 && speedStep(2, 1, 2) === 2 && speedStep(2, -1, 2) === 1.75 && speedStep(1, -1, 4) === 1 && speedStep(3.75, 1, 4) === 4, '< and > go one step and stop at what the player offers')
ok(atSpeed(1740, 3) === '29 min, 10 min at 3x' && atSpeed(1740, 1) === '29 min' && atSpeed(600, 2, true) === 'about 10 min, 5 min at 2x', 'a length, and what it takes at the speed')

// watched in the Classroom -> done in the planner
let s = applyVideoWatched(start, 'plan:se_nptel', se.videos![0], true, TODAY)
ok(plannerPlaylists(s)[0].videos![0].done && !plannerPlaylists(s)[0].videos![1].done, 'the lecture reads as watched, and only it')
ok([...hoursByDate(watchOf(s, 'se_nptel'))].map(([d]) => d).join() === TODAY, 'its time is logged today')
s = applyVideoWatched(s, 'plan:se_nptel', se.videos![0], false, TODAY)
ok(!plannerPlaylists(s)[0].videos![0].done, 'and can be unticked')

// ticked in the planner -> watched in the Classroom
const day = simulateEngineering(start).days[0]
const block = day.items.find((i: any) => i.id === 'cn_full')!
const t = applyBlockTick(start, day.iso, 'cn_full', true, TODAY)
const watched = plannerPlaylists(t)[1].videos!.filter((v: any) => v.done).length
ok(watched > 0 && watched <= block.lectureList!.length, `the block's lectures read as watched (${watched})`)

// one of your own playlists that has the same video counts too
const adc = createDefaultState()
const saket = { url: 'https://www.youtube.com/watch?v=' + plannerPlaylists({ ...adc, engLibrary: adc.engLibrary.map((p: any) => ({ ...p, active: p.id === 'adc' })) })[0].videos![0].url!.split('v=')[1] }
const u = applyVideoWatched(adc, 'my-playlist', saket as any, true, TODAY)
ok(lectureWatched(u, saket.url) === true && watchOf(u, 'adc').spans.length === 1, 'a tick in your own playlist reaches the planner course with that video')
ok(applyVideoWatched(adc, 'my-playlist', { url: 'https://example.com/x' } as any, true, TODAY) === adc, 'a video no course has changes nothing')

// lectures already marked watched in a playlist before this existed are carried over
setSlice('resources', () => [{ id: 'r1', type: 'playlist', videos: [{ id: 'v1', url: saket.url, done: true, doneAt: '2026-12-20T10:00:00.000Z' }] }] as any)
const moved = migrateTicks(createDefaultState())
ok(lectureWatched(moved, saket.url) === true && [...hoursByDate(watchOf(moved, 'adc'))][0]?.[0] === '2026-12-20', 'earlier Classroom ticks are kept, on the day they were made')

// what the Classroom page lists and saves
setSlice('coursePlan', () => null)
const mine = { id: 'mine', type: 'playlist', title: 'My ADC', videos: [{ id: 'v1', url: saket.url, done: false }] } as any
ok(classroomPlaylists([mine]).length === 6 && classroomPlaylists([mine]).at(-1).id === 'mine', 'before the planner is set up every course is listed, then your own playlists')
setSlice('coursePlan', () => createDefaultState() as any)
let shown = classroomPlaylists([mine])
ok(shown.length === 6 && shown[0].id === 'plan:se_nptel' && shown[5].id === 'mine', 'your courses first, then your own playlists')
saveVideoWatched('plan:se_nptel', shown[0].videos[0], true)
ok(classroomPlaylists([])[0].videos[0].done, 'a tick is saved into the plan')
ok(getState().sessions.some((x: any) => x.id === `cp:${TODAY}:e-se_nptel`), "and counted in today's study time")
saveVideoWatched('mine', mine.videos[0], true)
ok(classroomPlaylists([mine]).at(-1)!.videos![0].done && !mine.videos[0].done, 'your own playlist shows a tick the course record has, without changing what you saved')

// a tick in the planner reaches your own playlist with the same video, and the other way round
setSlice('resources', () => [{ id: 'mine', type: 'playlist', title: 'My ADC', videos: [{ id: 'v1', url: saket.url, done: false }] }] as any)
const before = createDefaultState()
const after = applyVideoWatched(before, 'x', saket as any, true, TODAY)
const own = () => getState().resources.find((r: any) => r.id === 'mine')!.videos![0]
mirrorTicks(before, after)
ok(own().done === true, 'ticked in the planner, ticked in your playlist')
mirrorTicks(after, applyVideoWatched(after, 'x', saket as any, false, TODAY))
ok(own().done === false, 'unticked there too')
mirrorTicks(before, before)
ok(own().done === false, 'nothing changes when the record did not')

setSlice('coursePlan', () => createDefaultState() as any)
setVideoDone('mine', 'v1', true)
setTimeout(() => {
  ok(lectureWatched(getState().coursePlan, saket.url) === true, 'ticking in your playlist (any screen) reaches the planner')
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
  if (fails) process.exit(1)
}, 300)

