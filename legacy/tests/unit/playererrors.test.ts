// Every reason YouTube gives for not playing a lecture has its own words and a way on.
import { blockedTrouble, errorCode, playerTrouble, silentPlayer } from '../../src/lib/playerErrors'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const all = [2, 5, 100, 101, 153].map(playerTrouble)
ok(new Set(all.map((t) => t.title)).size === 5 && all.every((t) => t.help.length > 20), 'each documented code has its own message')
ok(playerTrouble(150).help === playerTrouble(101).help && !playerTrouble(150).retry && /private or gone/.test(playerTrouble(150).help), '150 is 101 again, may also mean the video is gone, and trying again is not offered')
ok(playerTrouble(153).retry && /153/.test(playerTrouble(153).title), '153 can be tried again')
ok(/999/.test(playerTrouble(999).title), 'a code nobody knows is still shown')
ok(errorCode({ event: 'onError', info: 150 }) === 150 && errorCode({ event: 'onError', data: '101' }) === 101 && errorCode({ event: 'onError', info: { errorCode: 5 } }) === 5, 'the code is read however it is wrapped')
ok([undefined, { event: 'infoDelivery', info: 150 }, { event: 'onError' }, { event: 'onError', info: {} }].every((m) => errorCode(m) === undefined), 'and only from an error')
ok(/other sites/.test(blockedTrouble('embed').title) && blockedTrouble('gone').title === playerTrouble(100).title && /country/.test(blockedTrouble('region').title), 'what is known beforehand says the same')
ok(silentPlayer(false).title.includes('offline') && silentPlayer(true).help.includes('153'), 'a silent player is explained too')
console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
