// Matching your own video files to a course's lectures: by number and name, then the length decides what to flag.
import { lengthDiffers, matchFiles } from '../../src/lib/lectureMatch'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }

const os = [
  { id: 'L1', title: '1. Introduction to Operating System', sec: 1020 },
  { id: 'L2', title: '2. Basics of OS (Computer System Operation)', sec: 1080 },
  { id: 'L3', title: '3. Basics of OS (Storage Structure)', sec: 602 },
  { id: 'L4', title: '4. Basics of OS (I/O Structure)', sec: 780 },
  { id: 'L90', title: '90. Deadlocks (Solved Problems) - Part 4', sec: 601 },
  { id: 'L91', title: '91. Deadlocks (Solved Problems) - Part 5', sec: 480 },
]
const m = (paths: string[]) => matchFiles(os, paths)

let r = m(['001 - Introduction to Operating System.mp4', '002 - Basics of OS (Computer System Operation).mp4', '003 - Basics of OS (Storage Structure).mp4'])
ok(r.L1?.startsWith('001') && r.L2?.startsWith('002') && r.L3?.startsWith('003') && !r.L4, 'numbered and named files find their lectures, and nothing else is given one')
r = m(['Basics of OS (I_O Structure) - Neso Academy 720p.mp4', 'Basics of OS (Storage Structure).mkv'])
ok(r.L4?.includes('I_O') && r.L3?.endsWith('.mkv') && !r.L2, 'by name alone, whatever is added to it')
r = m(['Lecture 90.mp4', 'L91.webm'])
ok(r.L90 === 'Lecture 90.mp4' && r.L91 === 'L91.webm', 'by number alone when the name says nothing')
r = m(['005 Deadlocks Solved Problems Part 5.mp4', '004 Deadlocks Solved Problems Part 4.mp4'])
ok(r.L91?.startsWith('005') && r.L90?.startsWith('004'), 'the name wins over a number that counts something else (part 4 is not lecture 4)')
r = m(['notes.pdf', '001 Introduction to Operating System.srt', 'cover.jpg'])
ok(Object.keys(r).length === 0, 'only video files are matched')
r = m(['Holiday.mp4', 'Cooking with Amma.mp4'])
ok(Object.keys(r).length === 0, 'unrelated videos are left alone')
r = m(['1. Introduction to Operating System.mp4', 'copy of 1. Introduction to Operating System.mp4'])
ok(Object.values(r).length === 1 && r.L1 === '1. Introduction to Operating System.mp4', 'a file is used once, and a lecture gets one file')

// Udemy: names are not known, so the section folder and the order in it decide
const ud = [
  { id: 'U1-1', title: 'Before we Start, lecture 1', sec: 300, approx: true },
  { id: 'U1-2', title: 'Before we Start, lecture 2', sec: 300, approx: true },
  { id: 'U4-1', title: 'Recursion, lecture 1', sec: 600, approx: true },
  { id: 'U4-2', title: 'Recursion, lecture 2', sec: 600, approx: true },
]
r = matchFiles(ud, ['04 Recursion/012 Tail recursion.mp4', '04 Recursion/011 How recursion works.mp4', '01 - Before we Start/001 Welcome.mp4', 'Section 1/notes.txt'])
ok(r['U4-1'] === '04 Recursion/011 How recursion works.mp4' && r['U4-2'] === '04 Recursion/012 Tail recursion.mp4' && r['U1-1'] === '01 - Before we Start/001 Welcome.mp4' && !r['U1-2'], 'Udemy files go by their section folder and order in it')

ok(!lengthDiffers(602, 640) && lengthDiffers(602, 1500) && !lengthDiffers(3600, 3800) && lengthDiffers(3600, 4200), 'a length is flagged when it is over 75 s and over 8% out')
// with the names of the owner's sheet: a name in its section's folder decides, whatever the order or the count
const shelf = [
  { id: 'U5-1', title: '46. How Recursion Works (Tracing)', section: 'Udemy 5. Recursion', sec: 555, approx: true },
  { id: 'U5-2', title: '47. Generalising Recursion', section: 'Udemy 5. Recursion', sec: 555, approx: true },
  { id: 'U5-3', title: '48. How Recursion uses Stack', section: 'Udemy 5. Recursion', sec: 555, approx: true },
  { id: 'U14-1', title: '255. Queue ADT', section: 'Udemy 14. Queues', sec: 300, approx: true },
]
const g = matchFiles(shelf, ['c/Recursion/1. Welcome to recursion section notes.mp4', 'c/Recursion/2. How recursion works (tracing).mp4', 'c/Recursion/3. Generalising recursion.mp4', 'c/Recursion/4. How recursion uses stack.mp4', 'c/Queues/1. Queue ADT.mp4'])
ok(g['U5-1']?.includes('2. How') && g['U5-2']?.includes('3. Gen') && g['U5-3']?.includes('4. How') && g['U14-1'] === 'c/Queues/1. Queue ADT.mp4', `Udemy files are matched by name inside their section (${JSON.stringify(g)})`)
ok(!lengthDiffers(300, 900, true), 'a Udemy length is a section average, so it flags nothing')

// Udemy lectures with real lengths: still by section folder, and by place in the list, whatever their ids are.
const real = [
  { id: 'U1-1', title: "1. Instructor's Note", sec: 142, section: 'Udemy 1. Before we Start' },
  { id: 'U1-4', title: '2. Introduction', sec: 802, section: 'Udemy 1. Before we Start' },
  { id: 'U22-8', title: "380. Let's Code BFS & DFS", sec: 747, section: 'Udemy 22. Graphs' },
  { id: 'U22-n1', title: '381. Disjoint Subsets', sec: 831, section: 'Udemy 22. Graphs' },
]
const byPlace = matchFiles(real, ['C/01 - Before we Start/2 b.mp4', 'C/01 - Before we Start/1 a.mp4', 'C/22 - Graphs/9 Disjoint Subsets.mp4'])
ok(byPlace['U1-1']?.endsWith('1 a.mp4') && byPlace['U1-4']?.endsWith('2 b.mp4') && byPlace['U22-n1']?.endsWith('Disjoint Subsets.mp4') && !byPlace['U22-8'], `real Udemy lengths change nothing about the matching (${JSON.stringify(byPlace)})`)

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
process.exit(fails ? 1 : 0)
