// The study timer with a length you choose: it stops counting at the end, takes extra minutes and breaks, and records right.
import { advance, setToday } from './fakeDate'
import { getState, setSlice } from '../../src/store/store'
import * as T from '../../src/store/timer'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
setToday(2027, 1, 4)
const mins = () => Math.round(T.elapsedMs(getState().timer!) / 60000)

ok(T.parseLength('25') === 25 && T.parseLength('1:30') === 90 && T.parseLength('12:00') === 720 && T.parseLength('720') === 720, 'a typed length is minutes, or hours:minutes, up to 12 h')
ok([T.parseLength(''), T.parseLength('0'), T.parseLength('721'), T.parseLength('12:01'), T.parseLength('ten'), T.parseLength('1:75')].every((x) => x === undefined), 'and anything else is refused')

// A 25-minute round stops at 25, however long you are away.
T.startTimer({ label: 'Study session' }, { minutes: 25, breakMin: 0 })
advance(10)
ok(mins() === 10 && !T.hasEnded(getState().timer!) && T.remainingMs(getState().timer!) === 15 * 60000, 'it counts down')
advance(30)
ok(mins() === 25 && T.hasEnded(getState().timer!) && T.remainingMs(getState().timer!) === 0, 'it ends at its length')
ok(T.finishTimer()!.minutes === 25 && getState().timer === null, 'and records exactly that')

// Adding time counts from when you add it.
T.startTimer({ label: 'Study session' }, { minutes: 25, breakMin: 0 })
advance(40)
T.addMinutes(5)
ok(!T.hasEnded(getState().timer!) && mins() === 25, 'five more minutes starts from the end of the round, not from the time away')
advance(3)
T.pauseTimer(); advance(60); T.resumeTimer()
advance(9)
ok(mins() === 30 && T.hasEnded(getState().timer!), 'pausing still stops the clock, and it ends again at 30')
ok(T.finishTimer({ minutes: 28 })!.minutes === 28, 'you can still correct the minutes')

// No limit is as before.
T.startTimer({ label: 'Study session' })
advance(200)
ok(mins() === 200 && !T.hasEnded(getState().timer!) && T.remainingMs(getState().timer!) === undefined, 'with no limit it just counts')
T.discardTimer()

// A timer saved by the earlier version keeps running.
setSlice('timer', () => ({ id: 'ses-old', label: 'Study session', startedAt: new Date().toISOString(), runningSince: Date.now(), accumulatedMs: 120000 }))
advance(5)
ok(mins() === 7 && !T.hasEnded(getState().timer!), 'a running timer from before this change carries on')
T.discardTimer()

// Break, then the next round only when asked.
const before = getState().sessions.length
T.startTimer({ label: 'OS study', subjectId: 'os' }, { minutes: 45, breakMin: 10 })
advance(50)
T.startBreak()
let t = getState().timer!
ok(getState().sessions.length === before + 1 && getState().sessions.at(-1)!.minutes === 45 && getState().sessions.at(-1)!.subjectId === 'os', 'starting the break records the round on its subject')
ok(T.roundOf(t)?.phase === 'break' && T.remainingMs(t) === 10 * 60000, 'and runs the break')
// The account stores a fixed set of timer fields, so the length is kept in your settings, not on the timer.
ok(Object.keys(t).every((k) => ['id', 'planId', 'taskId', 'subjectId', 'topicId', 'label', 'startedAt', 'runningSince', 'accumulatedMs'].includes(k)) && getState().prefs.timerRound?.timerId === t.id, 'nothing new is asked of the database')
advance(25)
ok(T.hasEnded(getState().timer!) && T.roundOf(getState().timer!)?.phase === 'break', 'the break ends and waits')
T.nextRound()
t = getState().timer!
ok(!T.roundOf(t)?.phase && t.label === 'OS study' && t.subjectId === 'os' && T.roundOf(t)?.limitMs === 45 * 60000 && T.roundOf(t)?.breakMin === 10 && mins() === 0, 'the next round is the same length and subject')
advance(45)
T.startBreak()
advance(2)
ok(T.finishTimer() === undefined && getState().timer === null && getState().sessions.length === before + 2, 'stopping in a break records nothing more')
T.startTimer({ label: 'x' }, { minutes: 1, breakMin: 5 }); advance(1); T.startBreak()
ok(T.startTimer({ label: 'A planned task' }) && getState().timer!.label === 'A planned task' && !T.roundOf(getState().timer!), 'starting something else ends a break')
ok(!T.startTimer({ label: 'another' }), 'but never replaces a study round')
T.discardTimer()

// The last choice is remembered, and Alt T uses it.
T.rememberChoice({ minutes: 45, breakMin: 5, subjectId: 'cn' })
T.toggleTimerFromKeyboard()
t = getState().timer!
ok(T.roundOf(t)?.limitMs === 45 * 60000 && T.roundOf(t)?.breakMin === 5 && t.subjectId === 'cn', 'Alt T starts straight away with the last choice')
T.toggleTimerFromKeyboard()
ok(!getState().timer!.runningSince, 'and then pauses it')

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
