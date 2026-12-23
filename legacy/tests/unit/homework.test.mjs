// Checks that each textbook homework unit is attached to the lectures that actually teach its topic.
// It reads the real lecture titles (ENG_LEC_DATA) and each unit's lecture ranges straight from CourseFlow.tsx.
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../../src/courseplanner/CourseFlow.tsx', import.meta.url), 'utf8')
const start = src.indexOf('const ENG_LEC_DATA = ') + 'const ENG_LEC_DATA = '.length
const LEC = JSON.parse(src.slice(start, src.indexOf(';\n', start)))

function units(listName) {
  const i = src.indexOf(`const ${listName} = [`)
  const block = src.slice(i, src.indexOf('\n];', i))
  const out = {}
  for (const m of block.matchAll(/id: '([^']+)',\s*lec: \d+,\s*startLec: (\d+),\s*endLec: (\d+),(?:\s*ranges: (\[[^\n]*\]),)?/g)) {
    out[m[1]] = m[4] ? JSON.parse(m[4]) : [[Number(m[2]), Number(m[3])]]
  }
  return out
}

let fails = 0
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg) } }

// For each playlist: title words that must land in a given unit.
const CASES = {
  se: {
    list: 'SE_ASSIGNMENT_SYNC',
    rules: [
      [/waterfall|spiral|prototyping|incremental|evolutionary|agile|scrum|RAD/i, 'se_1'],
      [/requirement|SRS|DFD/i, 'se_2'],
      [/UML|use case|sequence diagram|activity diagram|class diagram|object diagram|cohesion|aggregation/i, 'se_3'],
      [/testing|white box|coverage|boundary value|cyclomatic|verification/i, 'se_4'],
      [/COCOMO|function point|risk|maintenance|reverse|CASE tools|MTBF|SPM|CPM/i, 'se_5'],
    ],
  },
  cn_full: {
    list: 'CN_ASSIGNMENT_SYNC',
    rules: [
      [/OSI|TCP\/IP Protocol Suite|topology|latency|round trip|bandwidth delay/i, 'cn_1'],
      [/physical layer|switching techniques/i, 'cn_2'],
      [/framing|HDLC|bit stuffing|CRC|redundancy check|error detection/i, 'cn_3'],
      [/stop-and-wait|go-back-n|selective repeat|sliding window protocol/i, 'cn_4'],
      [/aloha|CSMA|ethernet|wi-fi|bluetooth|VLAN|spanning tree/i, 'cn_5'],
      [/subnetting|classful|classless|ARP|DHCP|ICMP|fragmentation|IPv6|NAT/i, 'cn_6'],
      [/distance vector|link state|\bRIP\b|OSPF|BGP|dijkstra/, 'cn_7'],
      [/\bUDP\b|\bTCP\b(?!\/IP)|congestion|DNS|HTTP|e-mail|SNMP|QoS/i, 'cn_8'],
    ],
  },
  os_full: {
    list: 'OS_ASSIGNMENT_SYNC',
    rules: [
      [/^(types of )?system calls$|operating system structure|virtual machines/i, 'os_1'],
      [/process state|process control block|context switch|interprocess|message passing|RPC/i, 'os_2'],
      [/^(?!process management).*thread/i, 'os_3'],
      [/scheduling (algorithms|criteria)|round robin|shortest job|FCFS|first come/i, 'os_4'],
      [/semaphore|critical-section|peterson|dining|readers writers|monitors|bounded buffer/i, 'os_5'],
      [/deadlock|banker/i, 'os_6'],
      [/paging|page table|segmentation|fragmentation|swapping|address binding/i, 'os_7'],
      [/page replacement|demand paging|thrashing|belady|LRU|page fault/i, 'os_8'],
      [/directory|file allocation|inode|disk scheduling|RAID|SSTF|SCAN|LOOK/i, 'os_9'],
    ],
  },
}

for (const [pl, { list, rules }] of Object.entries(CASES)) {
  const u = units(list)
  const titles = LEC[pl].t
  const unitsFor = n => Object.keys(u).filter(id => u[id].some(([a, b]) => n >= a && n <= b))
  for (let n = 1; n <= titles.length; n++) ok(unitsFor(n).length > 0, `${pl} L${n} has no homework unit: ${titles[n - 1]}`)
  // Rules are tried in order; the first match decides. Titles like "Page Replacement" match the virtual-memory rule
  // even though "page" also appears earlier, so more specific rules sit later and win when listed later.
  titles.forEach((t, i) => {
    let want = null
    for (const [re, id] of rules) if (re.test(t)) want = id
    if (want) ok(unitsFor(i + 1).includes(want), `${pl} L${i + 1} "${t}" should get ${want}, gets ${unitsFor(i + 1).join(', ')}`)
  })
}


// Abdul Bari: units follow the real Udemy section order (Sec 1–22) and then the YouTube playlist, with no gaps,
// and every book section they cite exists in the library's DAA books.
{
  const i = src.indexOf('const DAA_ASSIGNMENT_SYNC = ') + 'const DAA_ASSIGNMENT_SYNC = '.length
  const daa = JSON.parse(src.slice(i, src.indexOf('];', i) + 1))
  const secs = JSON.parse(src.slice(src.indexOf('const AB_UDEMY_SECS = ') + 22, src.indexOf('];', src.indexOf('const AB_UDEMY_SECS = ')) + 1).replace(/'/g, '"').replace(/,\s*]$/, ']'))
  const ends = new Set(secs.slice(0, 22).reduce((a, s) => { a.push((a.at(-1) || 0) + s[1]); return a }, []))
  ok(secs.length === 28 && secs.reduce((t, s) => t + s[1], 0) === 449 && secs.reduce((t, s) => t + s[2], 0) === 274098, 'Udemy sections match the course: 449 lectures, 76:08:18')
  const udemy = daa.filter(r => r.id.startsWith('daa_u'))
  const yt = daa.filter(r => r.id.startsWith('daa_y'))
  ok(udemy[0].startLec === 1 && udemy.at(-1).endLec === 381, 'Udemy homework covers Sec 1–22 (lectures 1–381)')
  for (const r of udemy) ok(ends.has(r.endLec), `${r.id} ends where a Udemy section ends (${r.endLec})`)
  ok(yt[0].startLec === 401 && yt.at(-1).endLec === 477, 'YouTube homework covers videos 1–77 (78–84 are bonus)')
  for (const list of [udemy, yt]) for (let k = 1; k < list.length; k++) ok(list[k].startLec === list[k - 1].endLec + 1, `${list[k].id} starts right after ${list[k - 1].id}`)
  const books = JSON.parse(readFileSync(new URL('../../src/data/bookQuestions.json', import.meta.url), 'utf8'))
  const daaBooks = Object.fromEntries(books.subjects.find(s => s.subjectId === 'daa').books.map(b => [b.short.split(' ')[0].replace('Cormen', 'CLRS'), b]))
  for (const r of daa) {
    for (const m of `${r.mainRead}; ${r.mainProblems}`.matchAll(/(Horowitz–Sahni|CLRS) §?([\d.]+)(?:–([\d.]+))?/g)) {
      const b = daaBooks[m[1]]
      ok(b && b.sections[m[2]] && (!m[3] || b.sections[m[3]]), `${r.id}: ${m[1]} §${m[2]}${m[3] ? '–' + m[3] : ''} is in the book`)
    }
  }
}

if (fails) { console.log(`${fails} problems`); process.exit(1) }
console.log('ALL PASSED')
