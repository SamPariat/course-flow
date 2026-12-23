import type { SubjectId } from '../types/models'

/**
 * Lecture playlists the owner sent, to be added to their Learning Resources once per account (they asked for them, 11 Dec
 * 2026). Titles, lengths and links are from the playlist export they sent (playlistlengths.xlsx). Each lecture is
 * placed under the syllabus topics its title names (topic numbers of the received syllabus, "2.3" = Unit 2, topic 3);
 * practice-question lectures go under the unit they follow; lectures on subjects the syllabus does not list (random
 * variables, random processes, conditional entropy, linear block codes) have no topic. Placement can be changed in the app.
 */
export interface LectureSpec {
  yt: string
  title: string
  sec: number
  /** Syllabus topic numbers ("2.3"). */
  topics: string[]
  /** A unit number when the lecture belongs to a unit but no single topic (practice questions). */
  unit?: number
}

export interface PlaylistSpec {
  id: string
  subjectId: SubjectId
  /** The received syllabus whose topic numbers are used. */
  docId: string
  title: string
  channel: string
  playlistId: string
  added: string
  lectures: LectureSpec[]
}

export const LECTURE_PLAYLISTS: PlaylistSpec[] = [
  {
    id: 'res-adc-gate-academy-comm',
    subjectId: 'adc',
    docId: 'adc-chat',
    title: 'Communication Systems | Crash course',
    channel: 'GATE ACADEMY GLOBAL by Umesh Dhande',
    playlistId: 'PLb2wGSuEdRG_cYGoxBqtjiA3GuDNc89Xz',
    added: 'lectures-adc-gate-academy-2026-12-11',
    lectures: [
    { yt: 'J2ifneIg3Zs', title: "Lect 01| Modulation | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO", sec: 7066, topics: ["1.7"] },
    { yt: 'fTDuDxDLgME', title: "Lect 02 | Amplitude Modulation | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO", sec: 6005, topics: ["2.1"] },
    { yt: 'WHFZ_PC3fMA', title: "Lect 03|Power calculation of AM| Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO |", sec: 5759, topics: ["2.2"] },
    { yt: 'PVN59TyJ5-k', title: "Lect 04| Generation and Detection of AM| Communication System | Saket Sir | EE/EC/IN | GATE/ESE/ISRO", sec: 7918, topics: ["2.3"] },
    { yt: '52H7Ugtu_xs', title: "Lect 05| Hilbert transform| Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO |", sec: 6240, topics: ["1.6"] },
    { yt: '87iQxRiNTR0', title: "Lect 06|Generation & Detection of SSB-SC|Communication System | By Saket Sir |EE/EC/IN|GATE/ESE/ISRO", sec: 7941, topics: ["2.6"] },
    { yt: 'xgitH-85LW0', title: "Lect 07| Angle Modulation (part-1)| Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO", sec: 7631, topics: ["2.7"] },
    { yt: 'V6E753Qw_yU', title: "Lect 08| Angle Modulation (part-2)| Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO", sec: 7256, topics: ["2.8"] },
    { yt: 'MGn3ISSKbY0', title: "Lect 09| Types of Angle Modulation | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO", sec: 5095, topics: ["2.9"] },
    { yt: '87WDy9Vrf_g', title: "Lect 10| Generation of FM| Communication System | By Saket Sir | EE/EC/IN |GATE/ESE/ISRO", sec: 7760, topics: ["2.10"] },
    { yt: 'ey-D3isEYCc', title: "Lect 11| Random variable | CDF | PDF | Communication System | By Saket Sir | EE/EC/IN |GATE/ESE/ISRO", sec: 4183, topics: [] },
    { yt: 'ndaSrMS44KQ', title: "Lect 12| Mean and variance |Communication System | By Saket Sir | EE/EC/IN |GATE/ESE/ISRO", sec: 6600, topics: [] },
    { yt: 'oVPXRGG8lwU', title: "Lect 13| Error function | Gaussian RV |  Communication System | By Saket Sir |EE/EC/IN|GATE/ESE/ISRO", sec: 6375, topics: [] },
    { yt: 'Ajg6nkgmRK8', title: "Lect 14| Central Limit Theorem | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO", sec: 5457, topics: [] },
    { yt: 'V4g-eU9np40', title: "Lect 15| Random Process | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO", sec: 7045, topics: [] },
    { yt: 'JX-SVLAVkG4', title: "Lect 16| Sampling | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO", sec: 7119, topics: ["3.1"] },
    { yt: 'UTLbpDsdtQA', title: "Lect 17| Questions on Sampling| Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO", sec: 5841, topics: ["3.1"] },
    { yt: '2MZdov79-e8', title: "Lect 18| Quantization and SQNR | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO", sec: 3869, topics: ["3.3"] },
    { yt: 'NA8wEvuexaY', title: "Lect 19 | ISI and bandwidth | Communication System | By Saket Sir | EE/EC/IN |GATE/ESE/ISRO", sec: 7893, topics: ["3.3"] },
    { yt: 'Z3Z4OvtFX-Q', title: "Lect 20 | Practice Questions |Communication System |CRASH COURSE By Saket Sir |GATE/ESE/ISRO", sec: 7743, topics: [], unit: 3 },
    { yt: 'HoW4ivAHOvE', title: "Lect 21| DPCM and DM |Communication System | By Saket Sir | EE/EC/IN |GATE/ESE/ISRO", sec: 6793, topics: ["3.4", "3.5"] },
    { yt: 'pMMUiyJ9p7o', title: "Lect 22| Disadvantages of DM and TDM|Communication System | By Saket Sir | EE/EC/IN |GATE/ESE/ISRO", sec: 8211, topics: ["3.5", "3.2"] },
    { yt: 'h8oHehkCMdo', title: "Lect 23 | Digital Modulation|Communication System |CRASH COURSE By Saket Sir|EE/EC/IN|GATE/ESE/ISRO", sec: 16777, topics: ["5.1", "5.2", "5.3", "5.4"] },
    { yt: 'v6q1Ok2ctjA', title: "Lect 24 |Practice Question|Communication System |CRASH COURSE By Saket Sir| EE/EC/IN |GATE/ESE/ISRO", sec: 5871, topics: [], unit: 5 },
    { yt: '6bImSBK6uWc', title: "Lect 25 | Matched Filter |Communication System | CRASH COURSE By Saket Sir | EE/EC/IN |GATE/ESE/ISRO", sec: 7275, topics: ["4.6"] },
    { yt: 'yYtL_9xNGC8', title: "Lect 26| Probability of error |Communication System|  CRASH COURSE By Saket Sir  |EC|GATE/ESE/ISRO", sec: 5949, topics: ["4.5", "5.5"] },
    { yt: 'XK7n83car3g', title: "Lect 27 | Practice Questions|Communication System | CRASH COURSE By Saket Sir | EE/EC |GATE/ESE/ISRO", sec: 7342, topics: [], unit: 4 },
    { yt: 'dHOZaEoyXb4', title: "Lect 28 | Practice Questions|Communication System | CRASH COURSE By Saket Sir | EE/EC |GATE/ESE/ISRO", sec: 6589, topics: [], unit: 4 },
    { yt: '9hEnANIvcGs', title: "Lect 29 | Information Theory|Communication System | CRASH COURSE By Saket Sir | EE/EC |GATE/ESE/ISRO", sec: 3826, topics: ["5.6"] },
    { yt: 'p9-LUcLsTLc', title: "Lect 30 | Conditional Entropy|Communication System | CRASH COURSE By Saket Sir |EE/EC|GATE/ESE/ISRO", sec: 4675, topics: [] },
    { yt: 'sQPWALYe77M', title: "Lect 31 | Linear block code|Communication System | Crash Course by Saket Verma Sir |EC| GATE 2021", sec: 5451, topics: [] },
    ],
  },
]

export const videoUrl = (p: PlaylistSpec, l: LectureSpec, i: number) => `https://www.youtube.com/watch?v=${l.yt}&list=${p.playlistId}&index=${i + 1}`
export const playlistUrl = (p: PlaylistSpec) => `https://www.youtube.com/playlist?list=${p.playlistId}`
/** "2.3" → the topic id in the received syllabus doc. */
export const topicIdOf = (docId: string, n: string) => `${docId}-u${n.split('.')[0]}-t${n.split('.')[1]}`
