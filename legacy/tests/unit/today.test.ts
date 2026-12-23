/** Today's lectures as one list, what plays next in it, and which animation level applies. */
import { firstLeft, nextLeft, playToday, todayQueue } from '../../src/lib/today'
import { levelFor } from '../../src/lib/motion'

let failed = 0
const ok = (c: boolean, m: string) => { console.log(`${c ? 'ok  ' : 'FAIL'} ${m}`); if (!c) failed++ }
const l = (resId: string, videoId: string, done = false) => ({ resId, videoId, title: videoId, sec: 60, done })
const cf = (blocks: ReturnType<typeof l>[][]) => ({ todayItems: blocks.map((lectures) => ({ lectures })) }) as never

const q = todayQueue(cf([[l('a', '1', true), l('a', '2')], [l('b', '1')], [l('b', '1'), l('b', '2', true)]]))
ok(q.map((x) => `${x.resId}${x.videoId}`).join() === 'a1,a2,b1,b2', 'every lecture once, in the planner’s order')
ok(firstLeft(q)?.videoId === '2', 'play starts at the first not watched')
ok(nextLeft(q, 'a:2')?.resId === 'b', 'the next one may be in another course')
ok(nextLeft(q, 'b:1')?.videoId === '2' && nextLeft(q, 'b:1')?.resId === 'a', 'after the last, one skipped earlier')
ok(nextLeft([l('a', '1', true), l('a', '2')], 'a:2') === undefined, 'nothing after the only one left')
ok(todayQueue(null).length === 0 && todayQueue(undefined).length === 0, 'no plan, no list')
ok(playToday(l('plan:os', 'L1')) === '/classroom?r=plan%3Aos&v=L1&day=today', 'the address carries the list')
ok(levelFor(undefined, false) === 'full' && levelFor(undefined, true) === 'off', 'without a choice the device decides')
ok(levelFor('full', true) === 'full' && levelFor('calm', false) === 'calm' && levelFor('nonsense', true) === 'off', 'a choice wins, and only a real one counts')
console.log(failed ? `${failed} FAILED` : 'ALL PASSED')
process.exit(failed ? 1 : 0)
