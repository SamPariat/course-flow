// @ts-nocheck
/* eslint-disable */
import React, { useState, useEffect, useMemo, useRef, useCallback, useContext, createContext, Component, lazy, Suspense } from 'react';
import { getState, setSlice, useSlice } from '../store/store';
import { courseLectures, teacherOf, daaUnitOf } from './catalog';
import { AB_YT_UNITS } from './abYoutube';
import { exactTicks, udemyPlaces } from './abTicks';
import { unitsOfLabel } from '../lib/subjectNumbers';
import { fmtDay, todayKey } from '../lib/dates';
import { studyDays, studyStreak } from '../lib/analytics';
import { markVideo, setQuestionsDone } from '../store/actions';
import { lastAttemptByQuestion } from '../lib/questions';
import { unitQuestions } from '../lib/lectureMaterial';
import { logActivity } from '../store/actions';
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Clock,
  Download,
  FileText,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  Upload,
  X,
  AlertTriangle,
  BookOpen,
  Code2,
  Play,
  Pause,
  Flame,
  Bookmark,
  ExternalLink,
  Share2,
  BarChart3,
  Undo2,
  History,
  FastForward,
  Copy,
} from 'lucide-react';
import { defaultSectionPrefs, isSectionDone, normalizeSectionPrefs, scheduleSections, sectionKey } from './sections';
import SectionPlanner from './SectionPlanner'
import { Dialog } from '../components/ui/Dialog'
import SetupWizard from './SetupWizard'
import { CourseLine, DayNotice, HoursTry, Tabs } from './PlanParts'
import { courseName, lectureSpan as spanWords, lectureTitle } from '../lib/planWords'
import { ResetDialog } from '../components/data/ResetDialog'
import { useBackup } from '../components/data/Backup'
import { replaceWithCopy } from '../store/cleared'
import { PlanSwitch, SectionsToday } from './PlanSwitch'
import { buildSeSections, seProblemIds, SE_TOPIC_LECTURES } from './seSections';
import seBook from '../data/seBook.json';
import { coveredHrs, hoursByDate, isCovered, markDone, markNotDone } from './coverage';
import { youTubeId } from '../lib/embed';
import { gaps, joined, keepOnly } from './syllabusOnly';

// ============================================================================
// 1. CONSTANTS & VERIFIED CURRICULUM DATA
// ============================================================================
const STORAGE_KEY = 'courseflow_dual_v5';
const PREV_STORAGE_KEY = 'courseflow_dual_v4';
const GOOGLE_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1ASrr85IGnY4n24HHBQ9-xEYLPmAjTmSF_GR_84ukWPA/edit';
const ALGOCAMP_PORTAL_URL = 'https://courses.algocamp.io/learn/home/Advanced-Frontend-Dev-with-React-and-Next-JS---Elite-2-0';
const EPS = 1e-4;
const MAX_SIM_DAYS = 1500;
const SPEEDS = Array.from({ length: 13 }, (_, i) => 1 + i * 0.25); // every quarter step from 1x to 4x
/** The speed a course is planned at: its own if you set one, else the one for all courses. */
export const speedOf = (settings, courseId) => Number(settings?.courseSpeeds?.[courseId]) || Number(settings?.engSpeed) || 1;
const FLEX_OPTIONS = [
  { val: 0, label: 'Exact (0m)' },
  { val: 10 / 60, label: '±10m' },
  { val: 15 / 60, label: '±15m' },
  { val: 20 / 60, label: '±20m' },
  { val: 30 / 60, label: '±30m' },
];
const WEEKDAYS = [
  { day: 1, label: 'Mon' },
  { day: 2, label: 'Tue' },
  { day: 3, label: 'Wed' },
  { day: 4, label: 'Thu' },
  { day: 5, label: 'Fri' },
  { day: 6, label: 'Sat' },
  { day: 0, label: 'Sun' },
];

const ENG_DEFAULT = [
  { id: 'se_nptel', active: true, name: 'Software Engineering (NPTEL · Prof. Rajib Mall)', source: 'NPTEL IIT Kharagpur · 60 lectures, 12 weeks (Lec 1–60)', color: '#d28e05', lecs: 60, hrs: 28.17, customWeight: 1.0, doneHrs: 0, isNptelSE: true, url: 'https://www.youtube.com/playlist?list=PLbRMhDVUMngf8oZR3DpKMvYhZKga90JVt' },
  { id: 'cn_full', active: true, name: 'Computer Networks (Neso Full - 8 Ch)', source: 'Neso Academy (Prabhu Subramanian)', color: '#e24d8b', lecs: 248, hrs: 36.54, customWeight: 1.0, doneHrs: 0, url: 'https://www.nesoacademy.org/cs/06-computer-networks' },
  { id: 'os_full', active: true, name: 'Operating System (Neso Full - 12 Ch)', source: 'Neso Academy (Jaison Joshy)', color: '#e76624', lecs: 216, hrs: 46.44, customWeight: 1.0, doneHrs: 0, url: 'https://www.nesoacademy.org/cs/03-operating-system' },
  {
    id: 'adc_ef',
    active: true,
    name: 'Analog & Digital Comm (Engineering Funda)',
    source: 'Prof. Hitesh Dholakiya · Analog (98 Lecs, 18.42h) + Digital (120 Lecs, 26.15h)',
    color: '#00a888',
    lecs: 218,
    hrs: 44.57,
    customWeight: 1.0,
    doneHrs: 0,
    isEngFundaADC: true,
    url: 'https://youtube.com/playlist?list=PLgwJf8NK-2e7uyUYrpgUUQowmRuKxRdwp',
    secondaryUrl: 'https://youtube.com/playlist?list=PLgwJf8NK-2e5PngHbdEadEun5XPvnn00N',
  },
  { id: 'ab_dsa_algo', active: true, name: 'DAA — Abdul Bari C++ DSA → Algorithms', source: 'Udemy Sec 1–22 (56.85h) → YT Algo M1–M11 (24.06h)', color: '#338ced', lecs: 465, hrs: 80.91, customWeight: 1.0, doneHrs: 0, isAbdulBari: true, url: 'https://www.udemy.com/course/datastructurescncpp/' },
  { id: 'adc', active: false, name: 'Analog & Digital Communication (Saket Sir)', source: 'GATE ACADEMY GLOBAL (Saket Sir · 31 Lecs)', color: '#00a888', lecs: 31, hrs: 58.21, customWeight: 1.0, doneHrs: 0, url: 'https://www.youtube.com/playlist?list=PLb2wGSuEdRG_cYGoxBqtjiA3GuDNc89Xz' },
  { id: 'os_gate', active: false, name: 'Operating System (GATE 2022)', source: 'Unacademy (Vishavdeep Sir)', color: '#e76624', lecs: 62, hrs: 52.66, customWeight: 1.0, doneHrs: 0, url: 'https://www.youtube.com/results?search_query=vishvadeep+gothi+operating+system' },
  { id: 'os_yt', active: false, name: 'Operating System (YouTube Free)', source: 'Neso Academy YT', color: '#e76624', lecs: 77, hrs: 16.89, customWeight: 1.0, doneHrs: 0, url: 'https://www.youtube.com/playlist?list=PLBlnK6fEyqRiVhbXDGLXDk_OQAeuVcp2O' },
  { id: 'cn_yt', active: false, name: 'Computer Networks (YouTube Free)', source: 'Neso Academy YT', color: '#e24d8b', lecs: 135, hrs: 18.77, customWeight: 1.0, doneHrs: 0, url: 'https://www.youtube.com/playlist?list=PLBlnK6fEyqRgMCUAG0XRw78UA8qnv6jEx' },
  { id: 'striver', active: false, name: "DAA — Striver's A2Z-DSA Playlist", source: 'take U forward', color: '#338ced', lecs: 315, hrs: 114.54, customWeight: 1.0, doneHrs: 0, url: 'https://www.youtube.com/playlist?list=PLgUwDviBIf0oF6QL8m22w1hIDC1vJ_BHz' },
  { id: 'ab_yt_only', active: false, name: 'DAA — Abdul Bari Algorithms Only (YT)', source: 'Abdul Bari YouTube (84 Lecs)', color: '#338ced', lecs: 84, hrs: 24.06, customWeight: 1.0, doneHrs: 0, url: 'https://www.youtube.com/playlist?list=PLDN4rrl48XKpZkf03iYFl-O29szjTrs_O' },
];

const DEFAULT_ENG_IDS = new Set(ENG_DEFAULT.map(x => x.id));

// Exact A1:K10 Playlist Summary metadata matching Google Sheet (doc_id: 1ASrr85IGnY4n24HHBQ9-xEYLPmAjTmSF_GR_84ukWPA)
const PLAYLIST_SUMMARY_HEADERS = [
  'Subject Name',
  'Playlist Name',
  'Channel / Instructor',
  'Listed Videos',
  'Visible Lectures',
  'Playlist Duration',
  'Total Hours',
  'Avg Lecture (Min)',
  'Last Updated',
  'Playlist Link',
  'Notes',
];

const PLAYLIST_SUMMARY_ROWS = [
  ['Analog and Digital Communication', 'Communication Systems | Crash course', 'GATE ACADEMY GLOBAL by Umesh Dhande', 31, 31, '58:12:35', 58.21, 112.66, 'Not shown', 'https://www.youtube.com/playlist?list=PLb2wGSuEdRG_cYGoxBqtjiA3GuDNc89Xz', 'Crash course (31 lectures); complete direct video URLs included'],
  ['Operating System', 'Operating System', 'Neso Academy', 77, 77, '16:53:20', 16.89, 13.16, 'Not shown', 'https://www.youtube.com/playlist?list=PLBlnK6fEyqRiVhbXDGLXDk_OQAeuVcp2O', '77 free lectures on YouTube; complete 216-lecture course on Neso Academy platform'],
  ['Operating System', 'Operating System | GATE 2022 | Vishavdeep Sir', 'Unacademy Computer Science', 62, 62, '52:39:47', 52.66, 50.96, 'Not shown', 'https://www.youtube.com/results?search_query=vishvadeep+gothi+operating+system', '62 in-depth GATE 2022 lectures; includes marathon & problem solving sessions'],
  ['Design and Analysis of Algorithms', 'Strivers A2Z-DSA Course | DSA Playlist | Placements', 'take U forward', 316, 315, '114:32:30', 114.54, 21.82, '25 Jan 2025', 'https://www.youtube.com/playlist?list=PLgUwDviBIf0oF6QL8m22w1hIDC1vJ_BHz', '315 visible lectures (1 hidden/unavailable in 316-video playlist); search links added'],
  ['Computer Networks', 'Computer Networks', 'Neso Academy', 135, 135, '18:46:19', 18.77, 8.34, '7 Sept 2022', 'https://www.youtube.com/playlist?list=PLBlnK6fEyqRgMCUAG0XRw78UA8qnv6jEx', '135 free lectures on YouTube; complete 248-lecture course on Neso Academy platform'],
  ['Analog and Digital Communication', 'Analog Communication', 'Engineering Funda (Prof. Hitesh Dholakiya)', 98, 98, '18:25:24', 18.42, 11.28, 'Not shown', 'https://youtube.com/playlist?list=PLgwJf8NK-2e7uyUYrpgUUQowmRuKxRdwp', 'All 98 lectures & durations included in separate section'],
  ['Analog and Digital Communication', 'Digital Communication', 'Engineering Funda (Prof. Hitesh Dholakiya)', 120, 120, '26:08:52', 26.15, 13.07, 'Not shown', 'https://youtube.com/playlist?list=PLgwJf8NK-2e5PngHbdEadEun5XPvnn00N', 'All 120 lectures & durations included in separate section'],
  ['Analog and Digital Communication', 'Analog + Digital Communication (Combined)', 'Engineering Funda (Prof. Hitesh Dholakiya)', 218, 218, '44:34:16', 44.57, 12.27, 'Not shown', 'https://youtube.com/playlist?list=PLgwJf8NK-2e7uyUYrpgUUQowmRuKxRdwp', 'Both Engineering Funda playlists combined (98 Analog + 120 Digital)'],
  ['Software Engineering', 'NPTEL Software Engineering (Prof. Rajib Mall)', 'NPTEL IIT Kharagpur', 60, 60, '28:10:17', 28.17, 28.17, 'Jul 2018', 'https://www.youtube.com/playlist?list=PLbRMhDVUMngf8oZR3DpKMvYhZKga90JVt', '12 weeks, 60 lectures (SDLC, requirements, structured and object-oriented design, UML, testing); no estimation or maintenance lectures'],
];

/**
 * Reliable iframe-safe clipboard helper using document.execCommand('copy')
 */
function copyTextSafe(text) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-9999px';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

// Exhaustive Lecture & Module Assignment Plans mapped to standard textbooks (MAIN + OPTIONAL)
// 1. Analog & Digital Communication (31 individual lectures — Lathi, Couch, Haykin)
const ADC_LECTURE_SYNC = [
  {
    id: 'adc_1',
    lec: 1,
    startLec: 1,
    endLec: 1,
    unit: 'Unit I',
    title: 'Lect 01: Modulation | Communication System (1h 58m)',
    topics: 'I.1–I.3, I.5 · Syllabus 1.1–1.5, 1.7 (Channels, Signal Ops, Fourier Transform & Need for Modulation)',
    mainRead: 'Lathi Ch. 1: Communication System (pp. 17–19), Analog & Digital Messages (pp. 19–24), SNR/BW/Rate (pp. 24–26), Modulation (pp. 26–28), Randomness/Coding (pp. 28–29); §9.3 Transmission Media (pp. 432–443); §§2.1–2.4 Signals & Impulse (pp. 30–46); §§3.1–3.3 Fourier Transform & Properties (pp. 87–117)',
    mainExamples: 'Lathi Ex 2.1 (p. 33), 2.2 (p. 34), 2.3 (p. 42), 2.4 (p. 43); Ex 3.1 (p. 91), 3.2 (p. 96), 3.3 (p. 98), 3.4 (p. 98), 3.5 (p. 99), 3.6 (p. 99), 3.7 (p. 100), 3.8 (p. 103), 3.9 (p. 105), 3.10 (p. 107), 3.11 (p. 108), 3.12 (p. 109), 3.13 (p. 112), 3.14 (p. 114), 3.15 (p. 116)',
    mainProblems: 'Lathi Prob 2.1-1–2.1-8, 2.2-1, 2.3-1–2.3-4, 2.4-1–2.4-3; Prob 3.1-1–3.1-8, 3.2-1–3.2-5, 3.3-1–3.3-10',
    optRead: 'Lathi §3.6 Channel Distortion (pp. 126–131), §§2.8–2.9 Fourier Series (pp. 60–76), §4.1 (pp. 167–168); Couch §§1-2, 1-6, 1-8 (pp. 28–40), §§2-1, 2-2, 2-5, 2-11 (pp. 57–104, 136–140); Haykin §1.2 (pp. 22–24), §§2.2–2.6 (pp. 33–56)',
    optExamples: 'Lathi Ex 2.7–2.12, 3.17–3.18; Couch Ex 1-1, 2-1–2-10, 2-13–2-16, Study-Aid SA2-1–SA2-9; Haykin Ex 2.1–2.4',
    optProblems: 'Lathi Prob 2.8-1–2.9-4, 3.6-1–3.6-2; Couch Prob 1-1–1-5, 2-1–2-45, 2-57–2-74; Haykin Prob 2.1–2.8',
    note: 'PDF page numbers shown (Lathi print = PDF − 16; Couch print = PDF − 1; Haykin print = PDF − 20).',
  },
  {
    id: 'adc_2',
    lec: 2,
    startLec: 2,
    endLec: 2,
    unit: 'Unit II',
    title: 'Lect 02: Amplitude Modulation | Communication System (1h 40m)',
    topics: 'II.1 · Syllabus 2.1–2.2 (AM Time/Frequency Description, Single-Tone AM & Modulation Index)',
    mainRead: 'Lathi §4.3 Amplitude Modulation (AM): opening & tone modulation (pp. 178–181)',
    mainExamples: 'Lathi Ex 4.4 AM waves for modulation indices μ = 0.5 and 1 (p. 180)',
    mainProblems: 'Lathi Prob 4.3-1, 4.3-2, 4.3-3, 4.3-4',
    optRead: 'Couch Ch. 5 opening & §5-1 Amplitude Modulation (pp. 336–340); Couch §4-19 Study-Aid Examples (pp. 322–323)',
    optExamples: 'Couch Ex 5-1 AM signal with 50% and 100% modulation (p. 338), Ex 5-2 AM signal with 150% overmodulation (p. 339), Study-Aid SA4-1 Voltage spectrum for AM (p. 322)',
    optProblems: 'Couch Prob 5-1, 5-2, 5-3, 5-4, 5-5',
    note: 'Lathi explains DSB-SC (§4.2) before AM (§4.3) and builds §4.3 on it.',
  },
  {
    id: 'adc_3',
    lec: 3,
    startLec: 3,
    endLec: 3,
    unit: 'Unit II',
    title: 'Lect 03: Power Calculation of AM | Communication System (1h 36m)',
    topics: 'II.1 · Syllabus 2.2 (Carrier Power, Sideband Power, Total Power & Modulation Efficiency)',
    mainRead: 'Lathi §4.3 Amplitude Modulation: sideband and carrier power & efficiency (pp. 181–182)',
    mainExamples: 'Lathi Ex 4.5 Power efficiency of AM with tone modulation (p. 182)',
    mainProblems: 'Lathi Prob 4.3-5, 4.3-6',
    optRead: 'Couch §5-1 Power of AM (pp. 340–342); Couch §4-4 Evaluation of Power (pp. 268–270); Couch §4-19 Study-Aid Examples (pp. 322–324)',
    optExamples: 'Couch Ex 5-3 Power of an AM signal (p. 341), Ex 4-3 Amplitude-modulated signal power (p. 269), Study-Aid SA4-2 PSD for AM (p. 322), SA4-3 Average power for AM (p. 323), SA4-4 PEP for AM (p. 324)',
    optProblems: 'Couch Prob 5-6, 5-7, 5-8, 5-9; Prob 4-5, 4-6, 4-13',
    note: 'Focus on multi-tone modulation index μ_eff = √(μ₁² + μ₂² + …) and carrier power saving.',
  },
  {
    id: 'adc_4',
    lec: 4,
    startLec: 4,
    endLec: 4,
    unit: 'Unit II',
    title: 'Lect 04: Generation and Detection of AM & DSB-SC (2h 12m)',
    topics: 'II.1–II.2 · Syllabus 2.1, 2.3–2.4 (Square-Law, Switching, Ring Modulators, Envelope Detector, PLL & Costas Loop)',
    mainRead: 'Lathi §4.2 DSB-SC: modulators & switching demodulator (pp. 168–178); §4.3 AM generation & envelope detector (pp. 182–186); §4.7 Carrier Acquisition: PLL & Costas loop (pp. 199–205)',
    mainExamples: 'Lathi Ex 4.1 DSB-SC signal & spectrum (p. 170), Ex 4.2 Frequency mixer/converter (p. 176), Ex 4.3 Switching demodulator for DSB-SC (p. 177), Ex 4.6 Envelope detector: upper limit on RC (p. 185)',
    mainProblems: 'Lathi Prob 4.2-1–4.2-10; Prob 4.3-7, 4.3-8',
    optRead: 'Couch §4-13 Detector Circuits: Envelope & Product Detector (pp. 297–300); §5-3 DSB-SC (pp. 344–345); §5-4 Costas Loop & Squaring Loop (pp. 345–347); Haykin §2.14 Linear Modulation Theory: DSB-SC (pp. 78–81)',
    optExamples: 'Couch Study-Aid SA4-6 Frequency synthesizer design for a receiver LO (p. 327)',
    optProblems: 'Couch Prob 4-27, 4-28, 4-29; Prob 5-10, 5-11, 5-12, 5-22, 5-60',
    note: 'Pay special attention to diagonal clipping condition 1/ω_c ≪ RC ≪ 1/(ω_m · μ) in Lathi Ex 4.6.',
  },
  {
    id: 'adc_5',
    lec: 5,
    startLec: 5,
    endLec: 5,
    unit: 'Unit I & II',
    title: 'Lect 05: Hilbert Transform & Bandpass Signals (1h 44m)',
    topics: 'I.4 · Syllabus 1.6 (Hilbert Transform, Pre-envelope/Analytic Signal, Complex Envelope & Canonical Bandpass Rep.)',
    mainRead: 'Haykin §2.8 Hilbert Transform (pp. 62–64), §2.9 Pre-envelopes (pp. 65–66), §2.10 Complex Envelopes of Band-Pass Signals (pp. 67–68), §2.11 Canonical Representation of Band-Pass Signals (pp. 69–72)',
    mainExamples: 'Haykin Ex 2.5 Hilbert transform of low-pass signal (p. 64), Ex 2.6 Pre-envelopes of low-pass signal (p. 67)',
    mainProblems: 'Haykin Prob 2.11, 2.12, 2.13, 2.14, 2.15, 2.16, 2.17, 2.18, 2.19, 2.20, 2.21, 2.22',
    optRead: 'Couch Ch. 4 opening & §4-1 Complex Envelope Representation (pp. 260–264), §4-2 Representation of Modulated Signals (p. 264), §4-3 Spectrum of Bandpass Signals (pp. 264–268); Haykin §§2.12–2.13 Complex Low-Pass Systems (pp. 72–78)',
    optExamples: 'Couch Ex 4-1 In-phase and quadrature modulated signaling (p. 263), Ex 4-2 Spectrum for a quadrature modulated signal (p. 267)',
    optProblems: 'Couch Prob 4-1, 4-2, 4-3, 4-4, 4-12, 4-14, 4-15, 4-16; Haykin Prob 2.23, 2.24, 2.25, 2.26',
    note: 'Haykin is MAIN here because Lathi has no dedicated section on pre-envelopes/complex envelopes.',
  },
  {
    id: 'adc_6',
    lec: 6,
    startLec: 6,
    endLec: 6,
    unit: 'Unit II',
    title: 'Lect 06: Generation & Detection of SSB-SC & VSB (2h 12m)',
    topics: 'II.4 · Syllabus 2.6 (SSB Time/Freq Description, Phase-Shift & Selective-Filtering Generation, Coherent Demodulation)',
    mainRead: 'Lathi §4.5 Amplitude Modulation: Single Sideband (SSB) (pp. 187–195)',
    mainExamples: 'Lathi Ex 4.7 SSB signal for tone modulation (p. 190)',
    mainProblems: 'Lathi Prob 4.5-1, 4.5-2, 4.5-3, 4.5-4, 4.5-5, 4.5-6',
    optRead: 'Couch §5-5 Asymmetric Sideband Signals: opening & Single Sideband (pp. 347–351); §5-15 Study-Aid Examples (pp. 420–423); Haykin §2.14 SSB Modulation & Summary of Linear Modulation (pp. 84–86)',
    optExamples: 'Couch Ex 5-4 USSB signaling (p. 349), Study-Aid SA5-1 Formula for SSB power (p. 420), SA5-2 Evaluation of SSB power (p. 421), SA5-4 Using an SSB transmitter to translate baseband data to RF (p. 423)',
    optProblems: 'Couch Prob 5-13, 5-14, 5-15, 5-16, 5-17, 5-18, 5-19, 5-20, 5-21',
    note: 'Marks the completion of Amplitude Modulation (AM, DSB-SC, SSB-SC, VSB) before Angle Modulation.',
  },
  {
    id: 'adc_7',
    lec: 7,
    startLec: 7,
    endLec: 7,
    unit: 'Unit II',
    title: 'Lect 07: Angle Modulation Part-1 — Instantaneous Freq, FM & PM (2h 07m)',
    topics: 'II.5 · Syllabus 2.7 (Instantaneous Phase/Frequency, Relationship Between FM & PM, Waveforms)',
    mainRead: 'Lathi Ch. 5 opening & §5.1 Concept of Instantaneous Frequency (pp. 224–231)',
    mainExamples: 'Lathi Ex 5.1 Sketching FM and PM waves (p. 228), Ex 5.2 FM and PM waves for a digital message (p. 229)',
    mainProblems: 'Lathi Prob 5.1-1, 5.1-2, 5.1-3',
    optRead: 'Couch §5-6 Phase Modulation and Frequency Modulation: opening & Representation of PM and FM Signals (pp. 354–359)',
    optExamples: 'Couch Ex 5-5 FM signal with sinusoidal modulation (p. 358)',
    optProblems: 'Couch Prob 5-23, 5-24, 5-25, 5-26, 5-27, 5-28, 5-30, 5-31, 5-32, 5-33, 5-41',
    note: 'Compare peak frequency deviation Δf = k_f m_p / (2π) for FM vs Δf = k_p m\'_p / (2π) for PM.',
  },
  {
    id: 'adc_8',
    lec: 8,
    startLec: 8,
    endLec: 8,
    unit: 'Unit II',
    title: 'Lect 08: Angle Modulation Part-2 — FM Spectrum & Bessel Functions (2h 01m)',
    topics: 'II.6 · Syllabus 2.8 (Single-Tone FM Spectrum, Modulation Index β & Bessel Function Sidebands)',
    mainRead: 'Lathi §5.2 Bandwidth of Angle-Modulated Waves: tone modulation & Bessel functions (pp. 231–238)',
    mainExamples: 'Lathi Ex 5.3 FM and PM bandwidths by Carson’s rule (p. 238)',
    mainProblems: 'Lathi Prob 5.2-1, 5.2-2, 5.2-3',
    optRead: 'Couch §5-6 Spectra of Angle-Modulated Signals (pp. 359–364); Haykin App. C opening, §C.1 Series Solution of Bessel’s Equation (pp. 733–734), §C.2 Properties of the Bessel Function (pp. 734–736)',
    optExamples: 'Couch Ex 5-6 Spectrum of a PM or FM signal with sinusoidal modulation (p. 359)',
    optProblems: 'Couch Prob 5-29, 5-34, 5-35, 5-36, 5-37, 5-38, 5-39, 5-40',
    note: 'Verify carrier null points J_0(β) = 0 (first null at β ≈ 2.405) used for measuring frequency deviation.',
  },
  {
    id: 'adc_9',
    lec: 9,
    startLec: 9,
    endLec: 9,
    unit: 'Unit II',
    title: 'Lect 09: Types of Angle Modulation — NBFM, WBFM & Carson’s Rule (1h 25m)',
    topics: 'II.6 · Syllabus 2.9 (Narrowband FM vs Wideband FM, Carson’s Bandwidth Rule & Time-Scaling Effects)',
    mainRead: 'Lathi §5.2 Bandwidth of Angle-Modulated Waves: NBFM, WBFM & Carson’s rule (pp. 238–245)',
    mainExamples: 'Lathi Ex 5.4 Example 5.3 with the message expanded in time (p. 240), Ex 5.5 Power, deviation and bandwidth of an angle-modulated wave (p. 241)',
    mainProblems: 'Lathi Prob 5.2-4, 5.2-5, 5.2-6, 5.2-7',
    optRead: 'Couch §5-6 Narrowband Angle Modulation & Wideband FM (pp. 364–369)',
    optExamples: 'Couch Ex 5-7 Narrowband approximation of a PM signal with sinusoidal modulation (p. 365), Ex 5-8 Spectrum for WBFM with triangular modulation (p. 367)',
    optProblems: 'Couch Prob 5-42, 5-43, 5-44, 5-45, 5-46, 5-47, 5-48, 5-49',
    note: 'Notice how time-scaling m(at) changes FM vs PM bandwidth differently (Ex 5.4).',
  },
  {
    id: 'adc_10',
    lec: 10,
    startLec: 10,
    endLec: 10,
    unit: 'Unit II',
    title: 'Lect 10: Generation & Demodulation of FM (2h 09m)',
    topics: 'II.7 · Syllabus 2.10 (Direct VCO, Armstrong Indirect FM Generator, Frequency Discriminators & PLL Demod)',
    mainRead: 'Lathi §5.3 Generation of FM Waves (pp. 245–248); §5.4 Demodulation of FM (pp. 249–257)',
    mainExamples: 'Lathi Ex 5.6 Distortion in the Armstrong indirect FM generator (p. 246)',
    mainProblems: 'Lathi Prob 5.3-1, 5.3-2; Prob 5.4-1, 5.4-2, 5.4-3',
    optRead: 'Couch §4-13 Frequency Modulation Detector (pp. 300–305); §4-14 Phase-Locked Loops and Frequency Synthesizers (pp. 305–313); Couch §5-6 Fig. 5-8 VCO (p. 356) & Fig. 5-12 Armstrong (p. 365); §5-15 Study-Aid Examples (p. 422)',
    optExamples: 'Couch Study-Aid SA5-3 FM transmitter with frequency multipliers (p. 422)',
    optProblems: 'Couch Prob 4-30, 4-31, 4-32, 4-33, 4-34, 4-35, 4-36, 4-37',
    note: 'Remember: frequency multipliers multiply both f_c and Δf (hence β), whereas mixers shift f_c only!',
  },
  {
    id: 'adc_11',
    lec: 11,
    startLec: 11,
    endLec: 11,
    unit: 'Unit II (Math)',
    title: 'Lect 11: Random Variable | CDF | PDF (1h 10m)',
    topics: 'II.3 & II.8 Foundation · Probability Space, Discrete/Continuous RVs, CDF & PDF Properties',
    mainRead: 'Lathi Ch. 10 (Probability foundation for Ch. 11–12): §§10.1–10.3 (pp. 453–474)',
    mainExamples: 'Lathi Ex 10.7–10.11 (CDF & PDF evaluations, pp. 466–474)',
    mainProblems: 'Lathi Prob 10.2-1–10.3-6 (p. 497)',
    optRead: 'Couch App. B Probability and Random Variables (pp. 719–730); Haykin Ch. 3 Probability Theory §§3.1–3.4 (pp. 107–125)',
    optExamples: 'Couch App. B worked examples; Haykin Ex 3.1–3.4',
    optProblems: 'Couch Prob B-1–B-20 (pp. 739–741); Haykin Prob 3.1–3.10 (pp. 156–157)',
    note: 'Builds probability tools needed for AWGN noise analysis in AM, FM, PCM & Digital Modulation.',
  },
  {
    id: 'adc_12',
    lec: 12,
    startLec: 12,
    endLec: 12,
    unit: 'Unit II (Math)',
    title: 'Lect 12: Mean and Variance (1h 50m)',
    topics: 'II.3 & II.8 Foundation · Expectation E[X], Moments, Variance, Covariance & Correlation',
    mainRead: 'Lathi §10.4 Statistical Averages (Mean, Variance & Moments, pp. 475–486)',
    mainExamples: 'Lathi Ex 10.12–10.16 (Mean, variance & Chebyshev inequality, pp. 476–482)',
    mainProblems: 'Lathi Prob 10.4-1–10.4-8 (pp. 499–500)',
    optRead: 'Couch App. B Moments & Expectation (pp. 725–732); Haykin §3.5 Expectation & Moments (pp. 125–132)',
    optExamples: 'Haykin Ex 3.5–3.8',
    optProblems: 'Couch Prob B-21–B-36 (pp. 741–743); Haykin Prob 3.11–3.20 (pp. 158–159)',
    note: 'Focus on Var(aX + bY) = a²Var(X) + b²Var(Y) + 2ab·Cov(X,Y).',
  },
  {
    id: 'adc_13',
    lec: 13,
    startLec: 13,
    endLec: 13,
    unit: 'Unit II (Math)',
    title: 'Lect 13: Error Function | Gaussian RV (1h 46m)',
    topics: 'II.3, II.8 & IV.3 Foundation · Gaussian PDF, Q-Function, erf(x) & erfc(x) Tail Probabilities',
    mainRead: 'Lathi §10.3 Gaussian Distribution & Q-function (pp. 470–474) & Table 10.2 Q(x)',
    mainExamples: 'Lathi Ex 10.10–10.11 (Gaussian tail probabilities using Q-function, pp. 472–474)',
    mainProblems: 'Lathi Prob 10.3-4, 10.3-5, 10.3-6 (p. 498)',
    optRead: 'Couch App. B Gaussian Distribution & Q-function (pp. 732–736); Haykin §3.7 Gaussian Distribution (pp. 136–142)',
    optExamples: 'Haykin Ex 3.10–3.12',
    optProblems: 'Couch Prob B-37–B-48 (pp. 743–744); Haykin Prob 3.25–3.34 (pp. 160–161)',
    note: 'Master Q(x) = ½ erfc(x/√2) — directly governs BER formulas in Units IV and V.',
  },
  {
    id: 'adc_14',
    lec: 14,
    startLec: 14,
    endLec: 14,
    unit: 'Unit II (Math)',
    title: 'Lect 14: Central Limit Theorem (1h 31m)',
    topics: 'II.3 & IV.3 Foundation · Sum of Independent RVs, Convolution of PDFs & Central Limit Theorem',
    mainRead: 'Lathi §10.5 Central Limit Theorem (pp. 486–489)',
    mainExamples: 'Lathi Ex 10.20 (Sum of independent random variables & CLT approximation, p. 488)',
    mainProblems: 'Lathi Prob 10.5-1–10.5-3 (p. 501)',
    optRead: 'Couch App. B Sum of Random Variables & CLT (pp. 736–738); Haykin §3.8 Central Limit Theorem (pp. 142–145)',
    optExamples: 'Haykin Ex 3.13',
    optProblems: 'Couch Prob B-49–B-56 (pp. 744–745); Haykin Prob 3.35–3.42 (pp. 162–163)',
    note: 'Explains why thermal/channel noise in communication receivers is modeled as Gaussian.',
  },
  {
    id: 'adc_15',
    lec: 15,
    startLec: 15,
    endLec: 15,
    unit: 'Unit II',
    title: 'Lect 15: Random Process & Noise in AM / FM Receivers (1h 57m)',
    topics: 'II.3 & II.8 · Syllabus 2.5, 2.11 (WSS Processes, PSD, Bandpass Noise, AM/DSB-SC/SSB/FM SNR & Pre-emphasis)',
    mainRead: 'Lathi §11.5 Bandpass Random Processes (pp. 530–538); Ch. 12 opening & §12.1 Baseband Systems (pp. 548–550); §12.2 AM Systems (pp. 550–557); §12.3 Angle-Modulated Systems (pp. 557–573); §12.5 Optimum Preemphasis-Deemphasis (pp. 583–588)',
    mainExamples: 'Lathi Ex 11.11 (p. 533), 11.12 (p. 534); Ex 12.1 (p. 552), 12.2 (p. 556); Ex 12.3 (p. 563), 12.4 (p. 566), 12.5 (p. 566), 12.6 (p. 568), 12.7 (p. 571); Ex 12.11 (p. 585)',
    mainProblems: 'Lathi Prob 11.5-1–11.5-5; Prob 12.1-1–12.1-2; Prob 12.2-1–12.2-7; Prob 12.3-1–12.3-11; Prob 12.5-1–12.5-3',
    optRead: 'Lathi §5.5 Interference in Angle-Modulated Systems (pp. 257–261); Couch §7-8 Output SNR for Analog Systems (pp. 553–570), §5-6 Preemphasis & Deemphasis (pp. 369–371), §7-9 Comparison of Analog Systems (pp. 571–573), §7-11 Study-Aid SA7-4 (p. 582); Haykin §4.13 Narrowband Noise (pp. 203–212)',
    optExamples: 'Couch Ex 7-9 (p. 565), Ex 7-10 (p. 565), Study-Aid SA7-4 Output S/N improvement for FM with preemphasis (p. 582); Haykin Ex 4.12 Ideal band-pass filtered white noise (p. 209)',
    optProblems: 'Couch Prob 5-50, 7-36–7-40, 7-41–7-54; Haykin Prob 4.26, 4.27',
    note: 'Completes Unit II! Compare SNR_o/γ = 1 (DSB/SSB), μ²/(2+μ²) (AM), and 3β² (WBFM).',
  },
  {
    id: 'adc_16',
    lec: 16,
    startLec: 16,
    endLec: 16,
    unit: 'Unit III',
    title: 'Lect 16: Sampling | Communication System (1h 59m)',
    topics: 'III.1 · Syllabus 3.1 (Nyquist Sampling Theorem, Impulse/Natural/Flat-Top Sampling & Signal Reconstruction)',
    mainRead: 'Lathi Ch. 6 opening & §6.1 Sampling Theorem (pp. 267–278)',
    mainExamples: 'Lathi Ex 6.1 Band-limited signal from its Nyquist samples (p. 272)',
    mainProblems: 'Lathi Prob 6.1-1, 6.1-2, 6.1-3, 6.1-4',
    optRead: 'Couch §2-7 Bandlimited Signals and Noise (pp. 112–120); Couch §3-2 Pulse Amplitude Modulation (pp. 156–164); Haykin §6.2 Sampling Theory (pp. 288–294); Haykin §6.3 Pulse-Amplitude Modulation (pp. 294–298)',
    optExamples: 'Couch Ex 2-19 Sampling theorem for a rectangular pulse (p. 114), Ex 3-1 Spectrum of a naturally sampled PAM signal (p. 159), Ex 3-2 Spectrum of flat-top PAM (p. 164), Study-Aid SA3-1 (p. 247), SA4-5 Bandpass sampling (p. 324); Haykin Ex 6.1 Sampling of voice signals (p. 293)',
    optProblems: 'Couch Prob 2-89, 2-90; Prob 3-1–3-7; Haykin Prob 6.1–6.8, 6.36',
    note: 'Check bandpass sampling rate formula f_s = 2f_H / k where k = ⌊f_H / B⌋.',
  },
  {
    id: 'adc_17',
    lec: 17,
    startLec: 17,
    endLec: 17,
    unit: 'Unit III',
    title: 'Lect 17: Questions on Sampling | Communication System (1h 37m)',
    topics: 'III.1 · Syllabus 3.1 (Aliasing, Guard Bands, Practical Anti-Aliasing Filters & Multi-Signal Sampling)',
    mainRead: 'Lathi §6.1 Practical difficulties in sampling & reconstruction (pp. 272–278)',
    mainExamples: 'Redo Lathi Ex 6.1 (p. 272) with non-ideal reconstruction filter & folded spectral replicas',
    mainProblems: 'Lathi Prob 6.1-5, 6.1-6, 6.1-7, 6.1-8',
    optRead: 'Haykin §6.2 Aliasing & Practical Reconstruction (pp. 291–294); Couch §3-13 Study-Aid Examples (p. 247)',
    optExamples: 'Couch Study-Aid SA3-1 PAM signal spectrum and bandwidth (p. 247)',
    optProblems: 'Couch Prob 3-4, 3-5, 3-6, 3-7; Haykin Prob 6.2, 6.3, 6.36',
    note: 'Practice finding Nyquist rate for products x(t)·y(t) (f_max = f_x + f_y) and convolutions (min(f_x, f_y)).',
  },
  {
    id: 'adc_18',
    lec: 18,
    startLec: 18,
    endLec: 18,
    unit: 'Unit III',
    title: 'Lect 18: Quantization and SQNR | Communication System (1h 04m)',
    topics: 'III.3 & III.6 · Syllabus 3.3, 3.8 (Uniform/Non-Uniform Quantization, Companding μ-Law/A-Law, PCM & Quantization SNR)',
    mainRead: 'Lathi §6.2 Pulse-Code Modulation (PCM) (pp. 278–294); §12.4 Pulse-Modulated Systems: PCM noise & companding (pp. 573–583)',
    mainExamples: 'Lathi Ex 6.2 Bits per sample and bandwidth of a PCM system (p. 287), Ex 6.3 Companded PCM: L=64 vs L=256 (p. 289); Ex 12.8 Output SNR of PCM for Gaussian message (p. 577), Ex 12.9 Companded PCM for voice/Laplace (p. 581), Ex 12.10 Ex 12.9 for Gaussian message (p. 583); Ex 10.17–10.19 Quantization & channel-noise errors (pp. 483–486)',
    mainProblems: 'Lathi Prob 6.2-1–6.2-10; Prob 12.4-1–12.4-5',
    optRead: 'Couch §3-3 Pulse Code Modulation (pp. 164–178), §3-13 Study-Aid SA3-2 (p. 248), §7-7 Output SNR for PCM Systems (pp. 548–553); Haykin §6.4 Quantization (pp. 298–304), §6.5 PCM (pp. 305–310), §6.6 Noise Considerations in PCM (pp. 310–314)',
    optExamples: 'Couch Ex 3-3 Average SNR for recovered analog signal (p. 172), Ex 3-4 PCM design for telephone (p. 174), Ex 3-5 μ-law compression (p. 176), Ex 7-8 (S/N) at PCM output (p. 552), SA3-2 PCM bandwidth & SNR (p. 248); Haykin Ex 6.2 Sinusoidal modulating signal (p. 301)',
    optProblems: 'Couch Prob 3-8–3-16, 3-18–3-20, 7-34; Haykin Prob 6.9–6.17, 6.37',
    note: 'Remember the 6 dB/bit rule: SQNR_dB = 1.76 + 6.02n for full-scale sinusoidal input.',
  },
  {
    id: 'adc_19',
    lec: 19,
    startLec: 19,
    endLec: 19,
    unit: 'Unit IV',
    title: 'Lect 19: ISI and Bandwidth | Line Coding & Baseband Pulse Shaping (2h 12m)',
    topics: 'IV.1 & IV.4 · Syllabus 4.1, 4.7–4.8 (Digital Comm Model, Nyquist Zero-ISI Criterion, Raised Cosine & Line Codes)',
    mainRead: 'Lathi Ch. 7 opening & §7.1 A Digital Communication System (pp. 310–313); §7.2 Line Coding: unipolar, polar, bipolar & Manchester (pp. 313–325)',
    mainExamples: 'Lathi §7.2 PSD derivations for polar, unipolar, bipolar & split-phase (Manchester) line codes (pp. 315–323)',
    mainProblems: 'Lathi Prob 7.2-1, 7.2-2, 7.2-3, 7.2-4',
    optRead: 'Couch §3-5 Line Codes and Spectra (pp. 187–208), §3-13 Study-Aid SA3-3 & SA3-4 (pp. 249–250); Haykin §1.5 Digital Communications (pp. 29–30), Ch. 7 opening & §7.1 (pp. 343–344), §6.10 Line Codes (pp. 329–332)',
    optExamples: 'Couch Ex 3-9 PSD for bipolar RZ line code (p. 195), Ex 3-10 Plot PSD for bipolar RZ (p. 196), Ex 3-11 Plot PSD for multilevel NRZ (p. 206), Ex 3-12 Maximum spectral efficiency (p. 207), SA3-3 Properties of NRZ line codes (p. 249), SA3-4 Bandwidth of RS-232 signals (p. 250)',
    optProblems: 'Couch Prob 3-17, 3-24–3-38, 3-41; Haykin Prob 6.33–6.35',
    note: 'Compare DC null, clock recovery, and first-null bandwidth across Polar NRZ/RZ, AMI Bipolar, and Manchester.',
  },
  {
    id: 'adc_20',
    lec: 20,
    startLec: 20,
    endLec: 20,
    unit: 'Unit III & IV',
    title: 'Lect 20: Practice Questions — Sampling, PCM & Baseband (2h 09m)',
    topics: 'III.1, III.3, III.6 & IV.4 · Mixed GATE/ESE Numerical Practice on Sampling, PCM, SQNR & Line Coding',
    mainRead: 'Review Lathi §6.1 (pp. 267–278), §6.2 (pp. 278–294), §7.2 (pp. 313–325), §12.4 (pp. 573–583)',
    mainExamples: 'Redo Lathi Ex 6.1 (p. 272), Ex 6.2 (p. 287), Ex 6.3 (p. 289), Ex 12.8–12.10 (pp. 577–583)',
    mainProblems: 'Solve remaining problems from Lathi Prob 6.1-1–6.2-10, 7.2-1–7.2-4, 12.4-1–12.4-5',
    optRead: 'Couch §3-13 Study-Aid Examples SA3-1 to SA3-4 (pp. 247–250)',
    optExamples: 'Redo Couch SA3-1, SA3-2, SA3-3, SA3-4 (pp. 247–250)',
    optProblems: 'Couch Prob 3-18, 3-19, 3-20, 3-36, 3-37, 3-38',
    note: 'Checkpoint consolidation day before DPCM, Delta Modulation, and TDM.',
  },
  {
    id: 'adc_21',
    lec: 21,
    startLec: 21,
    endLec: 21,
    unit: 'Unit III',
    title: 'Lect 21: DPCM and Delta Modulation (1h 53m)',
    topics: 'III.4–III.5 · Syllabus 3.4–3.6 (Differential PCM, Delta Modulation, Slope Overload, Granular Noise & ADM)',
    mainRead: 'Lathi §6.3 Differential Pulse Code Modulation (DPCM) (pp. 294–297); §6.4 Delta Modulation & Adaptive DM (pp. 297–302)',
    mainExamples: 'Lathi §6.4 Slope-overload distortion condition Δ·f_s ≥ max|dm(t)/dt| & granular noise analysis (pp. 299–302)',
    mainProblems: 'Lathi Prob 6.4-1',
    optRead: 'Couch §3-7 Differential Pulse Code Modulation (pp. 217–221); Couch §3-8 Delta Modulation (pp. 221–229); Haykin §§6.7–6.8 Prediction-Error Filtering & DPCM (pp. 314–324); Haykin §6.9 Delta Modulation (pp. 325–328)',
    optExamples: 'Couch Ex 3-16 Design of a DM system (p. 223)',
    optProblems: 'Couch Prob 3-53, 3-54, 3-55, 3-56, 3-57, 3-58, 3-59; Haykin Prob 6.18–6.32, 6.38, 6.39',
    note: 'For sinusoidal m(t) = A_m sin(2πf_m t), no slope overload requires Δ · f_s ≥ 2π f_m A_m.',
  },
  {
    id: 'adc_22',
    lec: 22,
    startLec: 22,
    endLec: 22,
    unit: 'Unit III & IV',
    title: 'Lect 22: Disadvantages of DM, TDM & Digital Subscriber Lines (2h 17m)',
    topics: 'III.2, III.5 & IV.5 · Syllabus 3.2, 3.7, 4.9 (PCM vs DM Comparison, TDM Multiplexing, T1 Carrier, HDSL & ADSL)',
    mainRead: 'Lathi §6.4 DM compared with PCM (pp. 303–304); §7.9 Digital Multiplexing (pp. 358–364) & §6.2.4 T1 carrier (pp. 290–293); §8.1.7 High-Bit-Rate DSL (HDSL) (pp. 380–381); §8.5.3 Asymmetric DSL (ADSL) (pp. 409–411)',
    mainExamples: 'Lathi §6.1.4 TDM of two PAM signals (pp. 276–277) & §6.2.4 Bell T1 24-channel framing (pp. 290–293)',
    mainProblems: 'Lathi Prob 7.9-1, 7.9-2, 7.9-3',
    optRead: 'Couch §3-9 Time-Division Multiplexing (pp. 229–242); Couch §8-3 Digital Subscriber Lines (DSL) (pp. 600–605); Haykin §8.11 Digital Subscriber Lines (pp. 495–496)',
    optExamples: 'Couch Ex 3-17 Design of a time-division multiplexer (p. 234)',
    optProblems: 'Couch Prob 3-60, 3-61, 3-62, 3-63, 3-64, 3-65, 3-66, 3-67; Prob 8-1; Haykin Prob 6.7, 6.8 (pp. 333–334)',
    note: 'Completes Unit III and Unit IV.5 (DSL).',
  },
  {
    id: 'adc_23',
    lec: 23,
    startLec: 23,
    endLec: 23,
    unit: 'Unit V',
    title: 'Lect 23: Digital Modulation — ASK, BPSK, BFSK, QPSK & DPSK (4h 40m)',
    topics: 'V.1–V.4 · Syllabus 5.1–5.5 (Digital Carrier Formats, Coherent BPSK/BFSK, BER of BPSK, QPSK & Non-Coherent DPSK)',
    mainRead: 'Lathi §7.8 Digital Carrier Systems (pp. 353–358); §13.3 opening & §13.3.1 Coherent Detection: ASK, PSK, FSK & BER of BPSK (pp. 606–610); §13.3.2 Noncoherent Detection: ASK, FSK, DPSK (pp. 610–616); §13.5 M-ary Communication: MPSK & QPSK (pp. 627–630)',
    mainExamples: 'Lathi Ex 14.4 Error probability of MPSK (p. 671), Ex 14.6 Error probability of QPSK (p. 679)',
    mainProblems: 'Lathi Prob 7.8-1, 7.8-2, 7.8-3; Prob 13.5-4',
    optRead: 'Couch §5-9 Binary Modulated Bandpass Signaling (pp. 376–389), §5-10 QPSK & MPSK (pp. 389–393), §7-3 Coherent Detection (pp. 527–534), §7-4 Noncoherent Detection (pp. 534–541), §7-5 QPSK & MSK (pp. 542–543); Haykin §7.6 BPSK & QPSK (pp. 372–387), §7.8 BFSK (pp. 395–402), §7.13 DPSK (pp. 431–434), §7.14 BER Comparison (pp. 435–438)',
    optExamples: 'Couch Ex 5-9 Bell-type 103 FSK modem (p. 384), Ex 5-10 PSD for FSK (p. 389), Ex 7-4 BER for BPSK (p. 530), Ex 7-5 BER for coherent FSK (p. 534), Ex 7-6 BER for OOK noncoherent (p. 537), Ex 7-7 BER for noncoherent FSK (p. 539); Haykin Ex 7.6 QPSK waveforms (p. 379), Ex 7.9 Illustration of DPSK (p. 432)',
    optProblems: 'Couch Prob 5-53–5-59, 5-61–5-70, 7-19–7-31, 7-35; Haykin Prob 7.20–7.23, 7.25, 7.29–7.33, 7.42–7.45',
    note: 'Longest single lecture (4h 40m) — covers all of Unit V digital modulation schemes!',
  },
  {
    id: 'adc_24',
    lec: 24,
    startLec: 24,
    endLec: 24,
    unit: 'Unit V',
    title: 'Lect 24: Practice Questions — Digital Modulation (1h 38m)',
    topics: 'V.1–V.4 · Syllabus 5.1–5.5 (Constellation Diagrams, Bandwidth Efficiency & BER Numericals)',
    mainRead: 'Review Lathi §7.8 (pp. 353–358), §13.3.1–13.3.2 (pp. 606–616), §13.5 (pp. 627–630)',
    mainExamples: 'Redo Lathi Ex 14.4 (p. 671) & Ex 14.6 (p. 679)',
    mainProblems: 'Lathi Prob 13.3-1–13.3-6 (p. 640) & Prob 13.5-4 (p. 641)',
    optRead: 'Haykin §7.14 BER Comparison of Signaling Schemes over AWGN Channels (pp. 435–438)',
    optExamples: 'Redo Couch Ex 7-4, 7-5, 7-6, 7-7 (pp. 530–539) & Haykin Ex 7.6, 7.9',
    optProblems: 'Haykin Prob 7.43, 7.44, 7.45 (p. 460)',
    note: 'Compare Pe: BPSK = Q(√(2Eb/N0)), Coherent BFSK = Q(√(Eb/N0)), DPSK = ½ exp(−Eb/N0), Noncoherent BFSK = ½ exp(−Eb/2N0).',
  },
  {
    id: 'adc_25',
    lec: 25,
    startLec: 25,
    endLec: 25,
    unit: 'Unit IV',
    title: 'Lect 25: Matched Filter & Correlation Receivers (2h 01m)',
    topics: 'IV.2–IV.3 · Syllabus 4.2–4.6 (Gram-Schmidt Orthogonalization, Signal Space, Matched Filter & Correlator)',
    mainRead: 'Lathi Ch. 14 opening & §14.1 Signal Space (pp. 642–648); App. C Gram-Schmidt Orthogonalization (pp. 784–786); Ch. 13 opening & §13.1 Optimum Threshold Detection (pp. 593–598); §13.2 Optimum Binary Receiver (pp. 598–605)',
    mainExamples: 'Lathi Ex 14.1 Basis signals for a four-signal space (p. 647), Ex C.1 Gram-Schmidt orthogonalization of exponential signals (p. 786)',
    mainProblems: 'Lathi Prob 14.1-1, 14.1-2, 14.1-3, 14.1-4; Prob 13.1-1, 13.1-2; Prob 13.2-1, 13.2-2, 13.2-3',
    optRead: 'Lathi §§2.5–2.7 Signal Vectors & Correlation (pp. 46–60); Couch §2-4 (pp. 90–93), §3-4 Digital Signaling (pp. 178–187), §6-8 Matched Filters (pp. 487–497); Haykin §§7.2–7.4 Vector Channel & Optimum Receivers (pp. 344–364)',
    optExamples: 'Lathi Ex 2.5 (p. 49), 2.6 (p. 53); Couch Ex 2-12 (p. 91), 3-6–3-8 (pp. 181–185), 6-14 Integrate-and-dump matched filter (p. 490), 6-15 Matched filter for BPSK (p. 494); Haykin Ex 7.1 (p. 348), 7.2 (p. 351)',
    optProblems: 'Lathi Prob 2.5-1–2.6-1; Couch Prob 2-48–2-56, 3-21–3-23, 3-39, 6-55–6-59; Haykin Prob 7.1–7.11, 7.14',
    note: 'Matched filter impulse response h(t) = s(T − t) maximizes output SNR = 2E / N0 at t = T.',
  },
  {
    id: 'adc_26',
    lec: 26,
    startLec: 26,
    endLec: 26,
    unit: 'Unit IV',
    title: 'Lect 26: Probability of Error & Optimum Receiver in Signal Space (1h 39m)',
    topics: 'IV.3 · Syllabus 4.4–4.6 (Detection-Error Probability, Union Bound, M-ary QAM & MPSK Error Analysis)',
    mainRead: 'Lathi §7.6 Detection-Error Probability (pp. 345–350); §14.3 Optimum Receiver (pp. 653–677)',
    mainExamples: 'Lathi Ex 7.4 Error probability of polar threshold detection (p. 349), Ex 14.2 Optimum receiver for polar signaling (p. 666), Ex 14.3 16-point QAM optimum receiver & error probability (p. 668), Ex 14.4 Error probability of MPSK (p. 671), Ex 14.5 Orthogonal signal set (p. 674)',
    mainProblems: 'Lathi Prob 7.6-1, 7.6-2, 7.6-3; Prob 14.3-1, 14.3-2, 14.3-3, 14.3-4, 14.3-5, 14.3-6, 14.3-7, 14.3-8, 14.3-9',
    optRead: 'Lathi §14.2 Gaussian Random Process (pp. 648–653); Couch Ch. 7 opening & §7-1 Error Probabilities (pp. 515–522), §7-2 Performance of Baseband Binary Systems (pp. 522–527), §7-11 Study-Aid SA7-1–SA7-3 (pp. 574–579); Haykin §7.5 Probability of Error (pp. 364–372), §8.2 Error Rate in Matched-Filter Receiver (p. 466)',
    optExamples: 'Couch Ex 7-1 (p. 520), Ex 7-2 & 7-3 BER for polar/unipolar/bipolar NRZ with MF vs LPF (p. 527), Study-Aid SA7-1–SA7-3 (pp. 574–579); Haykin Ex 7.3 Rotational invariance (p. 366), Ex 7.4 Translation of constellation (p. 367), Ex 7.5 4-point constellation (p. 368)',
    optProblems: 'Lathi Prob 14.2-1; Couch Prob 7-1–7-18; Haykin Prob 7.12, 7.13, 7.15–7.18',
    note: 'Remember: translating a constellation to minimum average energy preserves pairwise distances d_ij and Pe.',
  },
  {
    id: 'adc_27',
    lec: 27,
    startLec: 27,
    endLec: 27,
    unit: 'Unit IV',
    title: 'Lect 27: Practice Questions — Matched Filter & BER Set-1 (2h 02m)',
    topics: 'IV.2–IV.3 · Syllabus 4.2–4.6 (GATE Numerical Practice on Matched Filter Output, Gram-Schmidt & Pe)',
    mainRead: 'Review Lathi §13.1–13.2 (pp. 593–605), §14.1 (pp. 642–648), §14.3 (pp. 653–677)',
    mainExamples: 'Redo Lathi Ex 14.1 (p. 647), Ex 14.2 (p. 666), Ex 14.3 (p. 668), Ex C.1 (p. 786)',
    mainProblems: 'Lathi Prob 14.3-1–14.3-5 (p. 692)',
    optRead: 'Couch §7-11 Study-Aid Examples SA7-1 to SA7-3 (pp. 574–579)',
    optExamples: 'Redo Couch SA7-1 BER for brickwall LPF receiver (p. 574), SA7-2 BER for RC LPF (p. 579), SA7-3 Comparison of RC and MF receivers (p. 579)',
    optProblems: 'Couch Prob 7-10, 7-11, 7-12, 7-13, 7-14',
    note: 'Practice computing Pe when a priori probabilities P(m₁) ≠ P(m₂) (MAP vs ML decision threshold).',
  },
  {
    id: 'adc_28',
    lec: 28,
    startLec: 28,
    endLec: 28,
    unit: 'Unit IV & V',
    title: 'Lect 28: Practice Questions — Signal Space & Error Probability Set-2 (1h 50m)',
    topics: 'IV.3 & V.2–V.3 · Syllabus 4.4–4.6, 5.2–5.5 (Non-Standard Constellations, Union Bound & Exact Pe)',
    mainRead: 'Review Lathi §7.6 (pp. 345–350) & §14.3 (pp. 653–677)',
    mainExamples: 'Redo Lathi Ex 7.4 (p. 349), Ex 14.4 (p. 671), Ex 14.5 (p. 674), Ex 14.6 (p. 679)',
    mainProblems: 'Lathi Prob 14.3-6–14.3-9 (pp. 693–694)',
    optRead: 'Haykin §7.5 Probability of Error (pp. 364–372)',
    optExamples: 'Redo Haykin Ex 7.3, 7.4, 7.5 (pp. 366–368)',
    optProblems: 'Haykin Prob 7.15, 7.16, 7.17, 7.18 (pp. 455–456)',
    note: 'Completes Unit IV (Baseband Modulation, Signal Space & Optimum Detection).',
  },
  {
    id: 'adc_29',
    lec: 29,
    startLec: 29,
    endLec: 29,
    unit: 'Unit V',
    title: 'Lect 29: Information Theory — Self-Information, Entropy & Source Coding (1h 04m)',
    topics: 'V.5 · Syllabus 5.6 (Self-Information I(x), Entropy H(X), Average Code Length & Code Efficiency)',
    mainRead: 'Lathi Ch. 15 opening & §15.1 Measure of Information (pp. 695–700)',
    mainExamples: 'Lathi §15.1 Entropy of discrete memoryless source & maximum entropy H_max = log₂ M (pp. 697–700)',
    mainProblems: 'Lathi Prob 15.1-1, 15.1-2, 15.1-3, 15.1-4, 15.1-5',
    optRead: 'Couch §1-9 Information Measure (pp. 40–42); Haykin §5.2 Entropy (pp. 227–234); Haykin §5.3 Source-coding Theorem (p. 234)',
    optExamples: 'Couch Ex 1-2 Entropy (p. 41), Ex 1-3 Evaluation of information and entropy (p. 41); Haykin Ex 5.1 Entropy of Bernoulli RV (p. 231), Ex 5.2 Entropy of extended source (p. 233)',
    optProblems: 'Couch Prob 1-6–1-13; Haykin Prob 5.1–5.9',
    note: 'Verify H(X) ≤ L_avg < H(X) + 1 and Code Efficiency η = H(X) / L_avg.',
  },
  {
    id: 'adc_30',
    lec: 30,
    startLec: 30,
    endLec: 30,
    unit: 'Unit V',
    title: 'Lect 30: Conditional Entropy, Mutual Information & Huffman / Shannon-Fano Codes (1h 18m)',
    topics: 'V.5 · Syllabus 5.6 (Joint/Conditional Entropy, Channel Capacity, Binary/Quaternary Huffman & Shannon-Fano Coding)',
    mainRead: 'Lathi §15.2 Source Encoding: Huffman Coding (pp. 700–706) · Note: Shannon-Fano procedure is not in the 3 books — use Saket Sir’s lecture notes',
    mainExamples: 'Lathi Ex 15.1 Quaternary Huffman code (p. 703), Ex 15.2 Binary Huffman code and source extensions (p. 704)',
    mainProblems: 'Lathi Prob 15.2-1, 15.2-2, 15.2-3, 15.2-4, 15.2-5, 15.2-6',
    optRead: 'Haykin §5.4 Lossless Data Compression Algorithms (pp. 235–242); Lathi §15.3–15.4 Mutual Information & Channel Capacity (pp. 706–720)',
    optExamples: 'Haykin Ex 5.3 Illustrative example of prefix coding (p. 236), Ex 5.4 Huffman tree (p. 240)',
    optProblems: 'Haykin Prob 5.10–5.17',
    note: 'Shannon-Fano coding is in none of the three books; use Lathi §15.2 for Huffman & entropy efficiency + lecture notes for Shannon-Fano.',
  },
  {
    id: 'adc_31',
    lec: 31,
    startLec: 31,
    endLec: 31,
    unit: 'Unit V+',
    title: 'Lect 31: Linear Block Code & Error Control Coding (1h 31m)',
    topics: 'Bonus / GATE Extension · Generator Matrix G, Parity-Check Matrix H, Syndrome Decoding & Hamming Distance',
    mainRead: 'Lathi Ch. 16 Error Correcting Codes: §§16.1–16.3 Linear Block Codes (pp. 744–758)',
    mainExamples: 'Lathi Ex 16.1–16.3 (Generator/Parity-check matrices, minimum distance d_min & syndrome table decoding, pp. 748–757)',
    mainProblems: 'Lathi Prob 16.1-1–16.3-4 (pp. 774–776)',
    optRead: 'Haykin Ch. 10 Error-Control Coding §§10.1–10.3 (pp. 649–668)',
    optExamples: 'Haykin Ex 10.1–10.3',
    optProblems: 'Haykin Prob 10.1–10.12 (pp. 709–710)',
    note: 'Completes all 31 lectures of Saket Sir’s Communication Systems Crash Course!',
  },
];

// 2. Operating System (Galvin 10th Ed. MAIN + Stallings 9th Ed. & OSTEP OPTIONAL)
const OS_ASSIGNMENT_SYNC = [
  {
    id: 'os_1',
    lec: 1,
    startLec: 1,
    endLec: 15,
    ranges: [[1, 15]],
    unit: 'Unit I',
    title: 'OS Mod 01 (L1–L15): Introduction, Dual-Mode, System Calls & OS Structures',
    topics: 'Ch. 1–2 · Kernel vs User Mode, Trap/Interrupts, System Calls, Monolithic, Layered, Microkernel & Virtual Machines',
    mainRead: 'Galvin (10th ed.) Ch. 1 Introduction (§§1.1–1.11, pp. 3–48) & Ch. 2 Operating-System Structures (§§2.1–2.10, pp. 55–98)',
    mainExamples: 'Galvin §1.4 Interrupt timeline & Dual-Mode bit transition (pp. 16–22); §2.3 System Call parameter passing & APIs (pp. 62–72)',
    mainProblems: 'Galvin Practice Exercises 1.1–1.12, 2.1–2.15; End-of-Chapter Problems 1.13–1.24, 2.16–2.26',
    optRead: 'Stallings (9th ed.) Ch. 1 Computer System Overview (pp. 7–50) & Ch. 2 Operating System Overview (pp. 55–104); OSTEP Ch. 2 & Ch. 6 Limited Direct Execution',
    optExamples: 'Stallings Ex 2.1–2.3 OS Execution Modes & Microkernel architecture; OSTEP Fig. 6.2 System Call trap table trace',
    optProblems: 'Stallings Review Questions & Problems 1.1–1.12, 2.1–2.14',
    note: 'Focus on privileged instructions (halt, I/O, timer set, interrupt mask) that trap if executed in user mode.',
  },
  {
    id: 'os_2',
    lec: 16,
    startLec: 16,
    endLec: 30,
    ranges: [[16, 30]],
    unit: 'Unit I',
    title: 'OS Mod 02 (L16–L30): Process Concept, PCB, Context Switch, fork() & IPC',
    topics: 'Ch. 3 · Process States (New/Ready/Running/Waiting/Terminated), PCB,fork()/exec()/wait(), Zombie/Orphan & Pipes',
    mainRead: 'Galvin (10th ed.) Ch. 3 Processes (§§3.1–3.8, pp. 105–152)',
    mainExamples: 'Galvin Fig. 3.8 C program forking a separate process (p. 117); §3.4 Shared Memory vs Message Passing & POSIX Pipes (pp. 122–138)',
    mainProblems: 'Galvin Practice Exercises 3.1–3.14; End-of-Chapter Problems 3.15–3.27',
    optRead: 'Stallings Ch. 3 Process Description and Control (§§3.1–3.4, pp. 107–148); OSTEP Ch. 4 Processes & Ch. 5 Process API',
    optExamples: 'Counting total processes & child processes created by nested fork() / && / || expressions (2^n − 1 children)',
    optProblems: 'Stallings Problems 3.1–3.16; OSTEP Ch. 5 Homework (fork/wait/exec tracing)',
    note: 'Context switch time is pure overhead; PCB stores PC, CPU registers, scheduling & memory-management info.',
  },
  {
    id: 'os_3',
    lec: 31,
    startLec: 31,
    endLec: 35,
    ranges: [[31, 35]],
    unit: 'Unit I',
    title: 'OS Mod 03 (L31–L35): Threads, Multithreading Models & Concurrency',
    topics: 'Ch. 4 · User vs Kernel Threads, Many-to-One, One-to-One, Many-to-Many, Thread Pools, Fork-Join & Implicit Threading',
    mainRead: 'Galvin (10th ed.) Ch. 4 Threads & Concurrency (§§4.1–4.7, pp. 159–196)',
    mainExamples: 'Galvin §4.2 Amdahl’s Law Speedup ≤ 1 / (S + (1−S)/N) (p. 164); §4.4 Pthreads sum program (p. 172)',
    mainProblems: 'Galvin Practice Exercises 4.1–4.10; End-of-Chapter Problems 4.11–4.21',
    optRead: 'Stallings Ch. 4 Threads (§§4.1–4.4, pp. 153–188); OSTEP Ch. 26 Concurrency & Ch. 27 Thread API',
    optExamples: 'What threads share (code, data, open files) vs keep private (thread ID, PC, register set, stack)',
    optProblems: 'Stallings Problems 4.1–4.12; OSTEP Ch. 26–27 Homework',
    note: 'In Many-to-One model, one blocking system call blocks the entire process; One-to-One solves this.',
  },
  {
    id: 'os_4',
    lec: 36,
    startLec: 36,
    endLec: 55,
    ranges: [[36, 55]],
    unit: 'Unit II',
    title: 'OS Mod 04 (L36–L55): CPU Scheduling Algorithms & Gantt Chart Analysis',
    topics: 'Ch. 5 · Preemptive vs Non-Preemptive, FCFS, SJF, SRTF, Priority, Round Robin, Multilevel Queue & MLFQ',
    mainRead: 'Galvin (10th ed.) Ch. 5 CPU Scheduling (§§5.1–5.8, pp. 199–248)',
    mainExamples: 'Galvin §5.3 FCFS Convoy Effect, SJF/SRTF optimality, Round Robin quantum selection & MLFQ aging (pp. 206–224)',
    mainProblems: 'Galvin Practice Exercises 5.1–5.14; End-of-Chapter Problems 5.15–5.30',
    optRead: 'Stallings Ch. 9 Uniprocessor Scheduling (§§9.1–9.3, pp. 397–434); OSTEP Ch. 7 Scheduling & Ch. 8 MLFQ',
    optExamples: 'Gantt chart calculations for Completion Time (CT), TAT = CT − AT, WT = TAT − BT, and Response Time',
    optProblems: 'Stallings Problems 9.1–9.15; OSTEP Ch. 7–8 Scheduling Simulations',
    note: 'SRTF minimizes average waiting time; Aging prevents indefinite starvation in Priority & SJF scheduling.',
  },
  {
    id: 'os_5',
    lec: 56,
    startLec: 56,
    endLec: 71,
    ranges: [[56, 71]],
    unit: 'Unit II',
    title: 'OS Mod 05 (L56–L71): Process Synchronization, Semaphores & Classic Problems',
    topics: 'Ch. 6–7 · Critical Section (Mutual Exclusion, Progress, Bounded Waiting), Peterson’s, Hardware Locks, Semaphores & Monitors',
    mainRead: 'Galvin (10th ed.) Ch. 6 Synchronization Tools (§§6.1–6.9, pp. 255–298) & Ch. 7 Synchronization Examples (§§7.1–7.4, pp. 305–326)',
    mainExamples: 'Galvin §6.3 Peterson’s Solution proof (p. 261); §6.4 TestAndSet & CompareAndSwap (pp. 264–268); §7.1 Bounded-Buffer, Readers-Writers & Dining Philosophers (pp. 306–316)',
    mainProblems: 'Galvin Practice Exercises 6.1–6.15, 7.1–7.8; End-of-Chapter Problems 6.16–6.32, 7.9–7.18',
    optRead: 'Stallings Ch. 5 Concurrency: Mutual Exclusion & Synchronization (§§5.1–5.5, pp. 197–246); OSTEP Ch. 28–31 Locks, Condition Variables & Semaphores',
    optExamples: 'Counting semaphore initial value S = k with m P(S) and n V(S) ops → final value S_final = k − m + n',
    optProblems: 'Stallings Problems 5.1–5.22; OSTEP Ch. 31 Semaphore Puzzles',
    note: 'Swapping wait(mutex) and wait(empty) in Bounded-Buffer causes immediate deadlock!',
  },
  {
    id: 'os_6',
    lec: 72,
    startLec: 72,
    endLec: 92,
    ranges: [[72, 92]],
    unit: 'Unit III',
    title: 'OS Mod 06 (L72–L92): Deadlocks & Banker’s Avoidance Algorithm',
    topics: 'Ch. 8 · 4 Necessary Conditions, Resource-Allocation Graph (RAG), Prevention, Banker’s Algorithm, Detection & Recovery',
    mainRead: 'Galvin (10th ed.) Ch. 8 Deadlocks (§§8.1–8.8, pp. 333–366)',
    mainExamples: 'Galvin §8.6.3 Banker’s Safety & Resource-Request Algorithm step-by-step matrices (pp. 351–355)',
    mainProblems: 'Galvin Practice Exercises 8.1–8.13; End-of-Chapter Problems 8.14–8.26',
    optRead: 'Stallings Ch. 6 Concurrency: Deadlock and Starvation (§§6.1–6.6, pp. 257–294); OSTEP Ch. 32 Common Concurrency Problems',
    optExamples: 'Minimum resources R needed to guarantee deadlock-free execution for n processes: R ≥ ∑(Max_i − 1) + 1',
    optProblems: 'Stallings Problems 6.1–6.18',
    note: 'Cycle in RAG is necessary & sufficient for deadlock when single-instance resources; only necessary if multi-instance.',
  },
  {
    id: 'os_7',
    lec: 93,
    startLec: 93,
    endLec: 119,
    ranges: [[93, 119]],
    unit: 'Unit III',
    title: 'OS Mod 07 (L93–L119): Main Memory Management, Paging, TLB & Segmentation',
    topics: 'Ch. 9 · Contiguous Allocation (First/Best/Worst Fit), Internal/External Fragmentation, Paging, TLB & Hierarchical Page Tables',
    mainRead: 'Galvin (10th ed.) Ch. 9 Main Memory (§§9.1–9.7, pp. 373–418)',
    mainExamples: 'Galvin §9.3.2 Effective Memory-Access Time EMAT = h(t_TLB + t_mem) + (1−h)(t_TLB + 2t_mem) (p. 393); §9.4 Two-Level Paging (pp. 397–401)',
    mainProblems: 'Galvin Practice Exercises 9.1–9.16; End-of-Chapter Problems 9.17–9.33',
    optRead: 'Stallings Ch. 7 Memory Management (§§7.1–7.4, pp. 307–342); OSTEP Ch. 15–20 Address Translation, Paging & TLBs',
    optExamples: 'Page table size = (2^(VAS − P)) × PTE_bytes; optimal page size P ≈ √(2 · S · e)',
    optProblems: 'Stallings Problems 7.1–7.16; OSTEP Ch. 18–20 Homework',
    note: 'Paging eliminates external fragmentation completely; internal fragmentation averages ½ page per process.',
  },
  {
    id: 'os_8',
    lec: 120,
    startLec: 120,
    endLec: 148,
    ranges: [[120, 148]],
    unit: 'Unit IV',
    title: 'OS Mod 08 (L120–L148): Virtual Memory, Page Replacement & Thrashing',
    topics: 'Ch. 10 · Demand Paging, Page Faults, FIFO, Belady’s Anomaly, Optimal, LRU, Second-Chance/Clock & Working-Set Model',
    mainRead: 'Galvin (10th ed.) Ch. 10 Virtual Memory (§§10.1–10.8, pp. 425–474)',
    mainExamples: 'Galvin §10.2 Effective Access Time EAT = (1−p)·ma + p·(Page Fault Service Time) (p. 433); §10.4 FIFO/OPT/LRU page fault traces (pp. 441–449)',
    mainProblems: 'Galvin Practice Exercises 10.1–10.18; End-of-Chapter Problems 10.19–10.38',
    optRead: 'Stallings Ch. 8 Virtual Memory (§§8.1–8.3, pp. 347–388); OSTEP Ch. 21–23 Swapping & Page Replacement',
    optExamples: 'Belady’s Anomaly trace on reference string 1, 2, 3, 4, 1, 2, 5, 1, 2, 3, 4, 5 (3 vs 4 frames in FIFO)',
    optProblems: 'Stallings Problems 8.1–8.16; OSTEP Ch. 22 Policy Simulator',
    note: 'Stack algorithms (Optimal & LRU) satisfy the inclusion property and never suffer from Belady’s Anomaly.',
  },
  {
    id: 'os_9',
    lec: 149,
    startLec: 149,
    endLec: 216,
    ranges: [[149, 216]],
    unit: 'Unit V',
    title: 'OS Mod 09 (L149–L216): Disk Scheduling & File System Implementation',
    topics: 'Ch. 11, 13–14 · FCFS, SSTF, SCAN, C-SCAN, LOOK, C-LOOK, Contiguous/Linked/Indexed Allocation & UNIX Inodes',
    mainRead: 'Galvin (10th ed.) Ch. 11 Mass-Storage Structure (§§11.1–11.4, pp. 483–504), Ch. 13 File-System Interface (§§13.1–13.4, pp. 545–572) & Ch. 14 File-System Implementation (§§14.1–14.6, pp. 579–612)',
    mainExamples: 'Galvin §11.2 Disk scheduling head-movement comparison (pp. 488–493); §14.4.3 UNIX Combined Scheme inode pointers (p. 596)',
    mainProblems: 'Galvin Practice Exercises 11.1–11.9, 14.1–14.12; End-of-Chapter Problems 11.10–11.18, 14.13–14.24',
    optRead: 'Stallings Ch. 11 I/O Management and Disk Scheduling (pp. 487–522) & Ch. 12 File Management (pp. 527–562); OSTEP Ch. 37 & Ch. 40',
    optExamples: 'Max file size calculation with D direct + S single-indirect + Db double-indirect + T triple-indirect blocks',
    optProblems: 'Stallings Problems 11.1–11.12, 12.1–12.10',
    note: 'Completes all 12 Chapters of Operating Systems!',
  },
];

// 3. Computer Networks (Forouzan 5th Ed. & Tanenbaum MAIN + Kurose-Ross OPTIONAL)
const CN_ASSIGNMENT_SYNC = [
  {
    id: 'cn_1',
    lec: 1,
    startLec: 1,
    endLec: 56,
    ranges: [[1, 11], [13, 29], [51, 56]],
    unit: 'Unit I (Ch. 1)',
    title: 'CN Ch. 01 (L1–L11, L13–L29, L51–L56): OSI & TCP/IP Layers, Topologies, Delay & Throughput',
    topics: 'Ch. 1–2 · Network Topologies (Mesh/Star/Bus/Ring), OSI 7 Layers vs TCP/IP, Propagation vs Transmission Delay & BDP',
    mainRead: "Forouzan (4th ed.) Ch. 1 Introduction (PDF pp. 39–60); Ch. 2 Network Models (PDF pp. 63–88); Tanenbaum Ch. 1 (§§1.1–1.5, pp. 1–64)",
    mainExamples: 'Worked examples in these chapters: Mesh link count n(n−1)/2 & layer encapsulation; End-to-end latency = T_prop + T_trans + T_queue + T_proc',
    mainProblems: "Forouzan Ch. 1 Practice Set Q14–Q29, Ch. 2 Practice Set Q15–Q30; Tanenbaum Ch. 1 Problems 1–28",
    optRead: 'Kurose & Ross (8th ed.) Ch. 1 Computer Networks and the Internet (§§1.1–1.6, pp. 1–68)',
    optExamples: 'Kurose & Ross §1.4 Packet-switched network delays & queuing intensity La/R (pp. 35–48)',
    optProblems: 'Kurose & Ross Ch. 1 Problems P1–P25 (pp. 71–76)',
    note: 'Bandwidth-Delay Product (BDP = Bandwidth × RTT) equals the maximum unacknowledged bits in flight.',
  },
  {
    id: 'cn_2',
    lec: 12,
    startLec: 12,
    endLec: 33,
    ranges: [[12, 12], [30, 33]],
    unit: 'Unit I (Ch. 2)',
    title: 'CN Ch. 02 (L12, L30–L33): Physical Layer, Nyquist/Shannon Limits & Switching',
    topics: 'Ch. 3, 7–8 · Nyquist Bit Rate, Shannon Channel Capacity, Guided/Unguided Media, Circuit vs Packet Switching',
    mainRead: "Forouzan (4th ed.) Ch. 3 Data and Signals (PDF pp. 92–132); Ch. 7 Transmission Media (PDF pp. 228–245); Ch. 8 Switching (PDF pp. 249–272)",
    mainExamples: 'Worked examples in these chapters: Nyquist C = 2B log₂ L vs Shannon C = B log₂(1 + SNR) & dB conversion',
    mainProblems: "Forouzan Ch. 3 Practice Set Q16–Q48, Ch. 7 Practice Set Q11–Q21, Ch. 8 Practice Set Q11–Q26",
    optRead: 'Tanenbaum Ch. 2 The Physical Layer (§§2.1–2.5, pp. 85–145)',
    optExamples: 'Tanenbaum §2.1.3 Maximum Data Rate of a Channel worked numericals (pp. 92–95)',
    optProblems: 'Tanenbaum Ch. 2 Problems 1–32 (pp. 185–191)',
    note: 'Always apply Nyquist for noiseless channels and Shannon for noisy AWGN channels; take min(Nyquist, Shannon).',
  },
  {
    id: 'cn_3',
    lec: 34,
    startLec: 34,
    endLec: 50,
    ranges: [[34, 50]],
    unit: 'Unit II (Ch. 3)',
    title: 'CN Ch. 03 (L34–L50): Framing, Hamming Distance, Checksum & CRC',
    topics: 'Ch. 10–11 · Character/Bit Stuffing, Minimum Hamming Distance d_min, Checksum, CRC Generator & Hamming Error Correction',
    mainRead: "Forouzan (4th ed.) Ch. 10 Error Detection and Correction (PDF pp. 302–339)",
    mainExamples: 'Worked examples in these chapters: CRC binary polynomial division, syndrome calculation & 1-s complement Checksum',
    mainProblems: "Forouzan Ch. 10 Practice Set Q11–Q33",
    optRead: 'Tanenbaum Ch. 3 The Data Link Layer (§§3.1–3.2, pp. 193–220)',
    optExamples: 'Hamming code redundant bit count 2^r ≥ m + r + 1 & bit-stuffing overhead examples',
    optProblems: 'Tanenbaum Ch. 3 Problems 1–18 (pp. 249–252)',
    note: 'To detect s errors: d_min ≥ s + 1; to correct t errors: d_min ≥ 2t + 1.',
  },
  {
    id: 'cn_4',
    lec: 57,
    startLec: 57,
    endLec: 68,
    ranges: [[57, 68]],
    unit: 'Unit II (Ch. 4)',
    title: 'CN Ch. 04 (L57–L68): Stop-and-Wait, Go-Back-N & Selective Repeat ARQ',
    topics: 'Ch. 11 · Flow & Error Control, Sliding Window Efficiency η = W / (1 + 2a), Window Sizes & Sequence Number Bits',
    mainRead: "Forouzan (4th ed.) Ch. 11 Data Link Control (PDF pp. 344–395); Tanenbaum Ch. 3 (§§3.3–3.4, pp. 220–248)",
    mainExamples: 'Worked examples in these chapters: Stop-and-Wait, Go-Back-N & Selective Repeat utilization numericals',
    mainProblems: "Forouzan Ch. 11 Practice Set Q13–Q32; Tanenbaum Ch. 3 Problems 19–34",
    optRead: 'Kurose & Ross §3.4 Principles of Reliable Data Transfer (pp. 206–234)',
    optExamples: 'Optimal window size W = 1 + 2a (where a = T_prop / T_trans) for 100% link utilization',
    optProblems: 'Kurose & Ross Ch. 3 Problems P22–P35 (pp. 291–295)',
    note: 'With m sequence bits: Go-Back-N max sender window = 2^m − 1; Selective Repeat max window = 2^(m−1).',
  },
  {
    id: 'cn_5',
    lec: 69,
    startLec: 69,
    endLec: 97,
    ranges: [[69, 97]],
    unit: 'Unit II (Ch. 5)',
    title: 'CN Ch. 05 (L69–L97): ALOHA, CSMA/CD, Exponential Backoff & Ethernet',
    topics: 'Ch. 12–13 · Pure & Slotted ALOHA, CSMA/CD Min Frame Length L ≥ 2·T_prop·R, Backoff Algorithm, CSMA/CA & ARP',
    mainRead: "Forouzan (4th ed.) Ch. 12 Multiple Access (PDF pp. 399–428); Ch. 13 Wired LANs: Ethernet (PDF pp. 432–454); Ch. 14 Wireless LANs (PDF pp. 457–479); Ch. 15 Connecting LANs, Backbone Networks, and Virtual LANs (PDF pp. 481–500)",
    mainExamples: 'Worked examples in these chapters: Pure ALOHA (S = G e^(−2G), max 18.4%) vs Slotted ALOHA (S = G e^(−G), max 36.8%) & CSMA/CD min frame size',
    mainProblems: "Forouzan Ch. 12 Practice Set Q11–Q27, Ch. 13 Practice Set Q12–Q20, Ch. 14 Practice Set Q11–Q12, Ch. 15 Practice Set Q12–Q22",
    optRead: 'Tanenbaum Ch. 4 The Medium Access Control Sublayer (§§4.1–4.4, pp. 255–312); Kurose & Ross Ch. 6 (§§6.1–6.4, pp. 445–496)',
    optExamples: 'Binary exponential backoff expected waiting time after k collisions: E[K] = (2^k − 1)/2 slots',
    optProblems: 'Tanenbaum Ch. 4 Problems 1–26; Kurose & Ross Ch. 6 Problems P1–P22',
    note: 'In CSMA/CD, sender must still be transmitting when the first bit of collision returns after RTT = 2·T_prop.',
  },
  {
    id: 'cn_6',
    lec: 98,
    startLec: 98,
    endLec: 202,
    ranges: [[98, 158], [193, 202]],
    unit: 'Unit III (Ch. 6)',
    title: 'CN Ch. 06 (L98–L158, L193–L202): IPv4 Addressing, Subnetting, CIDR, NAT & Fragmentation',
    topics: 'Ch. 18–19, 22 · Classful A/B/C/D/E, Subnet Masks, CIDR Supernetting, Longest Prefix Match, IPv4 Header, Fragmentation & IPv6',
    mainRead: "Forouzan (4th ed.) Ch. 19 Logical Addressing (PDF pp. 583–610); Ch. 20 Internet Protocol (PDF pp. 615–643); Ch. 21 Address Mapping, Error Reporting, and Multicasting (PDF pp. 647–679)",
    mainExamples: 'Worked examples in these chapters: CIDR block aggregation & subnet host ranges; IPv4 fragmentation offset & MF flag',
    mainProblems: "Forouzan Ch. 19 Practice Set Q11–Q42, Ch. 20 Practice Set Q11–Q25, Ch. 21 Practice Set Q13–Q34",
    optRead: 'Kurose & Ross Ch. 4 The Network Layer: Data Plane (§§4.1–4.3, pp. 305–358)',
    optExamples: 'IPv4 Fragmentation: every non-last fragment payload must be a multiple of 8 bytes (Fragment Offset = byte_offset / 8)',
    optProblems: 'Kurose & Ross Ch. 4 Problems P1–P24 (pp. 365–372)',
    note: 'For CIDR block aggregation of N contiguous /k blocks of equal size, merged prefix is /(k − log₂ N).',
  },
  {
    id: 'cn_7',
    lec: 159,
    startLec: 159,
    endLec: 192,
    ranges: [[159, 192]],
    unit: 'Unit III (Ch. 7)',
    title: 'CN Ch. 07 (L159–L192): Routing Algorithms — Distance Vector, Link State, RIP, OSPF & BGP',
    topics: 'Ch. 20 · Bellman-Ford Distance Vector, Count-to-Infinity, Split Horizon, Dijkstra Link-State, RIP, OSPF & BGP',
    mainRead: "Forouzan (4th ed.) Ch. 22 Delivery, Forwarding, and Routing (PDF pp. 683–733); Tanenbaum Ch. 5 (§5.2 Routing Algorithms, pp. 366–398)",
    mainExamples: 'Worked examples in these chapters: Distance Vector table exchange & Dijkstra shortest-path tree trace',
    mainProblems: "Forouzan Ch. 22 Practice Set Q13–Q37; Tanenbaum Ch. 5 Problems 10–26",
    optRead: 'Kurose & Ross Ch. 5 The Network Layer: Control Plane (§§5.1–5.4, pp. 377–416)',
    optExamples: 'Count-to-infinity problem on link failure in 3-node topology A–B–C',
    optProblems: 'Kurose & Ross Ch. 5 Problems P1–P18 (pp. 435–440)',
    note: 'RIP uses hop count (max 15, 16 = ∞); OSPF uses Dijkstra link-state; BGP uses path-vector routing.',
  },
  {
    id: 'cn_8',
    lec: 203,
    startLec: 203,
    endLec: 248,
    ranges: [[203, 248]],
    unit: 'Unit IV & V (Ch. 8)',
    title: 'CN Ch. 08 (L203–L248): TCP, UDP, Congestion Control & Application Layer Protocols',
    topics: 'Ch. 23–26 · Port Numbers, UDP, TCP 3-Way Handshake, Wrap-Around Time, Slow Start, AIMD, DNS, HTTP & SMTP',
    mainRead: "Forouzan (4th ed.) Ch. 23 Process-to-Process Delivery: UDP, TCP, and SCTP (PDF pp. 737–792); Ch. 24 Congestion Control and Quality of Service (PDF pp. 797–828); Ch. 25 Domain Name System (PDF pp. 831–850); Ch. 26 Remote Logging, Electronic Mail, and File Transfer (PDF pp. 853–883); Ch. 27 WWW and HTTP (PDF pp. 887–907)",
    mainExamples: 'Worked examples in these chapters: TCP Sequence/Ack numbering, cwnd Slow Start + Congestion Avoidance & RTT estimation',
    mainProblems: "Forouzan Ch. 23 Practice Set Q13–Q45, Ch. 24 Practice Set Q17–Q24, Ch. 25 Practice Set Q12–Q21, Ch. 26 Practice Set Q14–Q33, Ch. 27 Practice Set Q12–Q30",
    optRead: 'Kurose & Ross Ch. 2 Application Layer (§§2.1–2.5, pp. 85–158) & Ch. 3 TCP Congestion Control (§§3.5–3.7, pp. 235–286)',
    optExamples: 'TCP sequence number wrap-around time = 2^32 bytes / Bandwidth; Timeout → ssthresh = cwnd/2, cwnd = 1 MSS',
    optProblems: 'Kurose & Ross Ch. 2 Problems P1–P22, Ch. 3 Problems P36–P54',
    note: 'Completes all 8 Chapters of Computer Networks!',
  },
];

// 4. Software Engineering (Pressman 9th Ed. & Sommerville 10th Ed. MAIN + Rajib Mall OPTIONAL)
const SE_ASSIGNMENT_SYNC = [
  {
    id: 'se_1',
    lec: 1,
    startLec: 1,
    endLec: 58,
    ranges: [[1, 13], [57, 58]],
    unit: 'Unit I',
    title: 'SE Unit 01 (L1–L13, L57–L58): SDLC Models — Waterfall, Spiral, Prototyping, RAD & Agile Scrum',
    topics: 'Software Crisis, Classical/Iterative Waterfall, V-Model, Prototyping, Boehm’s Spiral Model, RAD, Agile Manifesto & Scrum',
    mainRead: 'Pressman (8th/9th ed.) Ch. 1–2 Process Models (§§1.1–2.5, pp. 1–52) & Ch. 3 Agile Development (pp. 55–82); Sommerville (10th ed.) Ch. 2 (pp. 29–58) & Ch. 3 Agile (pp. 59–86)',
    mainExamples: 'Pressman §2.3.3 Spiral Model 4 quadrants (Risk Analysis emphasis) & §3.4 Scrum Sprint/Backlog workflow (pp. 42–46, 68–74)',
    mainProblems: 'Pressman Ch. 2 Problems 2.1–2.12, Ch. 3 Problems 3.1–3.10; Sommerville Ch. 2 Exercises 2.1–2.10',
    optRead: 'Rajib Mall (5th ed.) Ch. 2 Software Life Cycle Models (pp. 25–68)',
    optExamples: 'Comparative selection table: Waterfall vs Iterative vs Spiral vs Agile across requirement volatility & risk',
    optProblems: 'Rajib Mall Ch. 2 Exercises 2.1–2.18 (pp. 68–70)',
    note: 'Spiral model is best for large, high-risk projects; Prototyping solves unclear user requirements.',
  },
  {
    id: 'se_2',
    lec: 14,
    startLec: 14,
    endLec: 20,
    ranges: [[14, 20]],
    unit: 'Unit II',
    title: 'SE Unit 02 (L14–L20): Requirements Engineering, IEEE 830 SRS, DFD & ER Modeling',
    topics: 'Feasibility Study, Functional vs Non-Functional Requirements, IEEE 830 SRS Characteristics, Context/Level-1/2 DFDs & Data Dictionary',
    mainRead: 'Pressman Ch. 5 Understanding Requirements (pp. 103–134) & Ch. 6–7 Requirements Modeling (pp. 137–194); Sommerville Ch. 4 Requirements Engineering (pp. 89–124)',
    mainExamples: 'Pressman §6.4 Data Flow Diagram (DFD) balancing rules & Use-Case specification template (pp. 148–164)',
    mainProblems: 'Pressman Ch. 5 Problems 5.1–5.11, Ch. 6 Problems 6.1–6.10; Sommerville Ch. 4 Exercises 4.1–4.10',
    optRead: 'Rajib Mall Ch. 4 Requirements Analysis and Specification (pp. 109–158)',
    optExamples: 'Constructing Context (Level-0) and Level-1 DFDs for Library / Hospital / ATM systems',
    optProblems: 'Rajib Mall Ch. 4 Exercises 4.1–4.20 (pp. 158–162)',
    note: 'Remember: in a DFD, data cannot flow directly between two external entities or two data stores without a process.',
  },
  {
    id: 'se_3',
    lec: 21,
    startLec: 21,
    endLec: 62,
    ranges: [[21, 21], [33, 33], [50, 56], [62, 62]],
    unit: 'Unit III',
    title: 'SE Unit 03 (L21, L33, L50–L56, L62): Software Design — Cohesion, Coupling, Modularity & UML',
    topics: 'Cohesion Hierarchy (Functional → Coincidental), Coupling Hierarchy (Data → Content), Fan-In/Fan-Out & UML Diagrams',
    mainRead: 'Pressman Ch. 8 Design Concepts (pp. 199–226) & Ch. 9 Architectural Design (pp. 229–262); Sommerville Ch. 5–6 System & Architectural Design (pp. 127–184)',
    mainExamples: 'Pressman §8.3.4–8.3.5 Functional Independence: High Cohesion & Low Coupling design refactoring (pp. 210–215)',
    mainProblems: 'Pressman Ch. 8 Problems 8.1–8.12, Ch. 9 Problems 9.1–9.10',
    optRead: 'Rajib Mall Ch. 5–7 Software Design, Function-Oriented & Object-Oriented UML Design (pp. 163–254)',
    optExamples: 'Ordering Cohesion (Functional > Sequential > Communicational > Procedural > Temporal > Logical > Coincidental) & Coupling (Data < Stamp < Control < External < Common < Content)',
    optProblems: 'Rajib Mall Ch. 5 Exercises 5.1–5.16, Ch. 7 Exercises 7.1–7.14',
    note: 'Golden rule of software design: HIGH Cohesion (best: Functional) and LOW Coupling (best: Data).',
  },
  {
    id: 'se_4',
    lec: 28,
    startLec: 28,
    endLec: 49,
    ranges: [[28, 32], [34, 43], [48, 49]],
    unit: 'Unit IV',
    title: 'SE Unit 04 (L28–L32, L34–L43, L48–L49): Software Testing — Black-Box, White-Box & Cyclomatic Complexity',
    topics: 'Verification vs Validation, Equivalence Partitioning, BVA, White-Box Coverage, McCabe Cyclomatic Complexity V(G) & Integration/System Testing',
    mainRead: 'Pressman Ch. 17 Software Testing Strategies (pp. 449–482) & Ch. 18 Testing Conventional Applications (pp. 485–516); Sommerville Ch. 8 Software Testing (pp. 211–244)',
    mainExamples: 'Pressman §18.3 Basis Path Testing: V(G) = E − N + 2P = P + 1 = Regions & Boundary Value Analysis (4n + 1 test cases) (pp. 489–504)',
    mainProblems: 'Pressman Ch. 17 Problems 17.1–17.10, Ch. 18 Problems 18.1–18.14',
    optRead: 'Rajib Mall Ch. 10 Testing (pp. 319–378)',
    optExamples: 'Drawing Control Flow Graph (CFG) from nested if-else/while code to compute V(G) & independent paths',
    optProblems: 'Rajib Mall Ch. 10 Exercises 10.1–10.24 (pp. 378–382)',
    note: 'For n input variables: BVA generates 4n + 1 test cases; Robust BVA generates 6n + 1 test cases.',
  },
  {
    id: 'se_5',
    lec: 22,
    startLec: 22,
    endLec: 61,
    ranges: [[22, 27], [44, 47], [59, 61]],
    unit: 'Unit V',
    title: 'SE Unit 05 (L22–L27, L44–L47, L59–L61): COCOMO, Function Points, Risk, CMM & Maintenance',
    topics: 'LOC vs Function Point (FP) Metrics, Basic/Intermediate COCOMO, Halstead Volume, SQA, ISO 9001, SEI-CMM Levels 1–5 & Maintenance Types',
    mainRead: 'Pressman Ch. 23–25 Project Management, Metrics & Estimation (pp. 619–698) & Ch. 29 Software Maintenance (pp. 775–796); Sommerville Ch. 22–24 (pp. 621–704)',
    mainExamples: 'Pressman §23.3 Function Point FP = UFP × [0.65 + 0.01 × ∑F_i] & §25.6 COCOMO Effort E = a(KLOC)^b, T_dev = c(E)^d (pp. 632–636, 684–690)',
    mainProblems: 'Pressman Ch. 24 Problems 24.1–24.10, Ch. 25 Problems 25.1–25.12',
    optRead: 'Rajib Mall Ch. 3 Project Management & Ch. 12–13 Reliability & Maintenance (pp. 71–106, 405–452)',
    optExamples: 'COCOMO Organic (a=2.4, b=1.05), Semi-Detached (a=3.0, b=1.12) & Embedded (a=3.6, b=1.20) effort calculations',
    optProblems: 'Rajib Mall Ch. 3 Exercises 3.1–3.15, Ch. 13 Exercises 13.1–13.12',
    note: 'Completes all 62 lectures of Software Engineering!',
  },
];

// 5. DAA — Abdul Bari: Udemy "Mastering Data Structures & Algorithms" Sec 1–22, then the YouTube Algorithms playlist.
// Homework lecture numbers: Udemy lectures 1–381 (real lecture order of Sec 1–22), YouTube video n = 400 + n.
// Readings and exercises come from the four DAA books in the library (PDF page numbers).
// Udemy sections: [title, lectures, seconds] from Udemy's own curriculum (449 lectures, 76:08:18).
const AB_UDEMY_SECS = [
  ['Before we Start', 2, 944], ['Essential C and C++ Concepts', 28, 15334], ['Required Setup for Programming', 8, 3029],
  ['Introduction', 7, 5082], ['Recursion', 33, 18325], ['Arrays Representations', 15, 6822], ['Array ADT', 37, 21968],
  ['Strings', 11, 9121], ['Matrices', 17, 8287], ['Sparse Matrix and Polynomial Representation', 12, 7996],
  ['Linked List', 57, 24799], ['Sparse Matrix and Polynomial using Linked List', 3, 1523], ['Stack', 22, 11773],
  ['Queues', 14, 5525], ['Trees', 33, 14627], ['Binary Search Trees', 11, 5677], ['AVL Trees', 8, 5491],
  ['Search Trees', 9, 7719], ['Heap', 8, 4268], ['Sorting Techniques', 29, 15189], ['Hashing Technique', 8, 5336],
  ['Graphs', 9, 5825], ['Recurrence Relations', 13, 8770], ['Asymptotic Notations', 5, 5055],
  ['Divide and Conquer', 8, 8019], ['Greedy Method', 12, 14039], ['Dynamic Programming', 20, 22081], ['Backtracking', 10, 11474],
];
const AB_UDEMY_START = AB_UDEMY_SECS.reduce((acc, sec, i) => { acc.push(i ? acc[i - 1] + AB_UDEMY_SECS[i - 1][1] : 0); return acc; }, []);
const AB_YT_BASE = 400;
const AB_HW_MAX = AB_YT_BASE + 84;
/** The Udemy part of a plan, by its real lengths: where each lecture ends, in hours, and its number in the whole course. */
const _abParts = {};
function abPart(skipBasics, overlap) {
  const key = `${!!skipBasics}|${!!overlap}`;
  if (_abParts[key]) return _abParts[key];
  const places = udemyPlaces(!!skipBasics, !!overlap);
  return (_abParts[key] = { ends: places.map(x => x.to), nums: places.map(x => AB_UDEMY_START[x.section - 1] + x.at), hrs: places[places.length - 1].to, lecs: places.length });
}
/** Lecture position after h planner hours of Abdul Bari DSA → Algorithms (2.5 = halfway through lecture 3), and the hours at lecture k. */
function abGeometry(p) {
  const part = abPart(p.abSkipBasics, p.abOverlap);
  const p2H = Math.max(0.1, p.hrs - part.hrs);
  const p2L = Math.max(1, p.lecs - part.lecs);
  return {
    part, p2L,
    pos: h => {
      if (h <= 0) return 0;
      if (h > part.hrs) return part.lecs + ((h - part.hrs) / p2H) * p2L;
      let lo = 0, hi = part.lecs - 1;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (part.ends[mid] >= h - 1e-9) hi = mid; else lo = mid + 1; }
      const from = lo ? part.ends[lo - 1] : 0;
      return lo + Math.min(1, (h - from) / (part.ends[lo] - from));
    },
    at: k => (k <= 0 ? 0 : k > part.lecs ? part.hrs + ((k - part.lecs) * p2H) / p2L : (() => { const i = Math.ceil(k) - 1; const from = i ? part.ends[i - 1] : 0; return from + (k - i) * (part.ends[i] - from); })()),
  };
}
/** Homework lecture position (Udemy lecture, or 400 + YouTube video) after h planner hours of Abdul Bari DSA → Algorithms. */
function abHwPos(p, h) {
  const g = abGeometry(p);
  const pos = g.pos(h);
  if (pos > g.part.lecs + EPS) return AB_YT_BASE + Math.min(g.p2L, pos - g.part.lecs);
  // Udemy Sec 23–28 repeat topics of the YouTube playlist and carry no homework: the position stays at the end of Sec 22.
  const i = Math.max(0, Math.ceil(pos - 1e-9) - 1);
  return Math.min(AB_UDEMY_START[22], g.part.nums[i] - 1 + (pos - i));
}
const DAA_ASSIGNMENT_SYNC = [
  {
    "id": "daa_u1",
    "lec": 1,
    "startLec": 1,
    "endLec": 78,
    "unit": "Udemy Sec 1–5",
    "title": "Udemy Sec 1–5: C/C++ essentials, Introduction & Recursion",
    "topics": "Structures, pointers, functions and classes; ADTs, time and space complexity; recursion: tracing, tail/head, tree, nested and indirect recursion, Towers of Hanoi",
    "mainRead": "Horowitz–Sahni §1.1–1.2 (PDF pp. 23–36); CLRS §2.1–2.2 (PDF pp. 36–50)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §1.1 Ex 1–3, §1.2 Ex 1–12; CLRS 2.1-1–2.1-4, 2.2-1–2.2-4",
    "optRead": "Goodrich–Tamassia §1.1 Methodologies for Analyzing Algorithms",
    "note": "Recursive algorithms in Horowitz–Sahni §1.2 include Towers of Hanoi and permutations, which this Udemy section also codes."
  },
  {
    "id": "daa_u2",
    "lec": 79,
    "startLec": 79,
    "endLec": 170,
    "unit": "Udemy Sec 6–10",
    "title": "Udemy Sec 6–10: Arrays, Array ADT, Strings, Matrices & Sparse Matrices",
    "topics": "Static and dynamic arrays, row/column-major addressing, linear and binary search, merging and set operations on arrays, string problems, special matrices, sparse matrices and polynomials",
    "mainRead": "Horowitz–Sahni §3.2 (PDF pp. 151–159); CLRS §2.3 (PDF pp. 51–60)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §3.2 Ex 1–6; CLRS 2.3-1–2.3-7",
    "optRead": "Goodrich–Tamassia §2.2 Vectors, Lists, and Sequences",
    "note": "Merging two sorted arrays here is the MERGE step that CLRS §2.3 builds merge sort on."
  },
  {
    "id": "daa_u3",
    "lec": 171,
    "startLec": 171,
    "endLec": 230,
    "unit": "Udemy Sec 11–12",
    "title": "Udemy Sec 11–12: Linked Lists",
    "topics": "Singly, circular and doubly linked lists: insert, delete, search, reverse, merge, loop detection; sparse matrices and polynomials with linked lists",
    "mainRead": "CLRS §10.2 (PDF pp. 258–262)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "CLRS 10.2-1–10.2-8",
    "optRead": "Goodrich–Tamassia §2.2 Vectors, Lists, and Sequences",
    "note": "CLRS §10.2 uses sentinels to remove the special cases at the head and tail of a list."
  },
  {
    "id": "daa_u4",
    "lec": 231,
    "startLec": 231,
    "endLec": 266,
    "unit": "Udemy Sec 13–14",
    "title": "Udemy Sec 13–14: Stacks & Queues",
    "topics": "Stacks with arrays and linked lists, parenthesis matching, infix to postfix and evaluation; queues, circular queues, deques and priority queues",
    "mainRead": "Horowitz–Sahni §2.1 (PDF pp. 88–96); CLRS §10.1 (PDF pp. 245–257)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §2.1 Ex 1–5; CLRS 10.1-1–10.1-7",
    "optRead": "Goodrich–Tamassia §2.1 Stacks and Queues"
  },
  {
    "id": "daa_u5",
    "lec": 267,
    "startLec": 267,
    "endLec": 310,
    "unit": "Udemy Sec 15–16",
    "title": "Udemy Sec 15–16: Trees & Binary Search Trees",
    "topics": "Tree terminology, binary tree representations, traversals, building a tree from traversals, counting nodes and height; BST search, insert, delete",
    "mainRead": "Horowitz–Sahni §2.2–2.3 (PDF pp. 97–111); CLRS §12.1–12.3 (PDF pp. 304–320)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §2.3 Ex 1–7; CLRS 12.1-1–12.1-5, 12.2-1–12.2-9, 12.3-1–12.3-6",
    "optRead": "Goodrich–Tamassia §2.3 Trees and §3.1 Ordered Dictionaries and Binary Search Trees",
    "note": "BST deletion has three cases: no child, one child, two children (replace with the in-order successor)."
  },
  {
    "id": "daa_u6",
    "lec": 311,
    "startLec": 311,
    "endLec": 327,
    "unit": "Udemy Sec 17–18",
    "title": "Udemy Sec 17–18: AVL Trees & Search Trees (2-3, 2-3-4, Red-Black)",
    "topics": "AVL rotations (LL, LR, RR, RL), height bounds; 2-3 and 2-3-4 trees; red-black tree insertion and deletion",
    "mainRead": "CLRS §13.1–13.3 (PDF pp. 325–343)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "CLRS 13.1-1–13.1-7, 13.2-1–13.2-5, 13.3-1–13.3-6",
    "optRead": "Goodrich–Tamassia §3.2 AVL Trees and §3.3 Bounded-Depth Search Trees",
    "note": "A red-black tree is a 2-3-4 tree drawn as a binary tree: each black node with its red children is one 2-3-4 node."
  },
  {
    "id": "daa_u7",
    "lec": 328,
    "startLec": 328,
    "endLec": 335,
    "unit": "Udemy Sec 19",
    "title": "Udemy Sec 19: Heaps",
    "topics": "Array representation of a heap, insert and delete, heap sort, heapify, priority queues",
    "mainRead": "Horowitz–Sahni §2.4 (PDF pp. 112–121); CLRS §6.1–6.5 (PDF pp. 164–187)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §2.4 Ex 1–6; CLRS 6.1-1–6.1-7, 6.2-1–6.2-6, 6.3-1–6.3-3, 6.4-1–6.4-5, 6.5-1–6.5-9",
    "optRead": "Goodrich–Tamassia §2.4 Priority Queues and Heaps",
    "note": "Building a heap with heapify takes O(n); inserting one key at a time takes O(n log n)."
  },
  {
    "id": "daa_u8",
    "lec": 336,
    "startLec": 336,
    "endLec": 364,
    "unit": "Udemy Sec 20",
    "title": "Udemy Sec 20: Sorting Techniques",
    "topics": "Bubble, insertion, selection, quick, merge, count, bucket, radix and shell sort; stability and comparison",
    "mainRead": "Horowitz–Sahni §3.4–3.5 (PDF pp. 166–185); CLRS §7.1–8.4 (PDF pp. 188–225)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §3.4 Ex 1–8, §3.5 Ex 1–10; CLRS 7.1-1–7.1-4, 7.2-1–7.2-6, 8.2-1–8.2-4, 8.3-1–8.3-5, 8.4-1–8.4-5",
    "optRead": "Goodrich–Tamassia §4.1–4.6 (sorting)",
    "note": "Comparison sorts need Ω(n log n) comparisons in the worst case (CLRS §8.1); counting and radix sort avoid that bound by not comparing."
  },
  {
    "id": "daa_u9",
    "lec": 365,
    "startLec": 365,
    "endLec": 372,
    "unit": "Udemy Sec 21",
    "title": "Udemy Sec 21: Hashing",
    "topics": "Ideal hashing, chaining, linear and quadratic probing, double hashing, hash functions",
    "mainRead": "CLRS §11.1–11.4 (PDF pp. 271–298)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "CLRS 11.1-1–11.1-4, 11.2-1–11.2-6, 11.3-1–11.3-6, 11.4-1–11.4-5",
    "optRead": "Goodrich–Tamassia §2.5 Dictionaries and Hash Tables"
  },
  {
    "id": "daa_u10",
    "lec": 373,
    "startLec": 373,
    "endLec": 381,
    "unit": "Udemy Sec 22",
    "title": "Udemy Sec 22: Graphs",
    "topics": "Graph representations, breadth-first and depth-first search",
    "mainRead": "Horowitz–Sahni §2.6 (PDF pp. 131–146); CLRS §22.1–22.3 (PDF pp. 604–633)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §2.6 Ex 1–13; CLRS 22.1-1–22.1-8, 22.2-1–22.2-9, 22.3-1–22.3-13",
    "optRead": "Kleinberg–Tardos §3.1–3.3",
    "note": "Udemy part done. Next is the YouTube Algorithms playlist."
  },
  {
    "id": "daa_y1",
    "lec": 401,
    "startLec": 401,
    "endLec": 415,
    "unit": "YT 1–15",
    "title": "YT 1–15: Introduction & Analysis of Algorithms",
    "topics": "Priori vs posteriori analysis, frequency count, time complexity of loops, classes of functions, asymptotic notations and their properties, best/worst/average case",
    "mainRead": "Horowitz–Sahni §1.3 (PDF pp. 37–74); CLRS §3.1–3.2 (PDF pp. 61–81)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §1.3 Ex 1–15; CLRS 3.1-1–3.1-8, 3.2-1–3.2-8",
    "optRead": "Kleinberg–Tardos §2.1–2.4",
    "note": "Order of growth: 1 < log n < √n < n < n log n < n² < 2ⁿ < n!."
  },
  {
    "id": "daa_y2",
    "lec": 416,
    "startLec": 416,
    "endLec": 427,
    "unit": "YT 16–27",
    "title": "YT 16–27: Recurrence Relations & Master Theorem",
    "topics": "Recurrences for decreasing and dividing functions, substitution and recursion-tree methods, Master theorem for both kinds",
    "mainRead": "CLRS §4.3–4.5 (PDF pp. 105–118)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "CLRS 4.3-1–4.3-9, 4.4-1–4.4-9, 4.5-1–4.5-5",
    "optRead": "Kleinberg–Tardos §5.1–5.2",
    "note": "Master theorem: compare f(n) with n^(log_b a)."
  },
  {
    "id": "daa_y3",
    "lec": 428,
    "startLec": 428,
    "endLec": 436,
    "unit": "YT 28–36",
    "title": "YT 28–36: Divide & Conquer: Binary Search, Heap, Merge & Quick Sort, Strassen",
    "topics": "Binary search, heaps and heap sort, two-way merge sort, quicksort and its analysis, Strassen matrix multiplication",
    "mainRead": "Horowitz–Sahni §3.1–3.5 (PDF pp. 147–185); Horowitz–Sahni §3.7 (PDF pp. 195–201); CLRS §4.2 (PDF pp. 97–104)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §3.1 Ex 1–2, §3.3 Ex 1–4, §3.5 Ex 1–10, §3.7 Ex 1–3; CLRS 4.2-1–4.2-7",
    "optRead": "Goodrich–Tamassia §5.2 Divide-and-Conquer",
    "note": "Quicksort is O(n²) when the pivot is always the smallest or largest key, as on an already sorted list with the first key as pivot."
  },
  {
    "id": "daa_y4",
    "lec": 437,
    "startLec": 437,
    "endLec": 443,
    "unit": "YT 37–43",
    "title": "YT 37–43: Greedy Method",
    "topics": "Fractional knapsack, job sequencing with deadlines, optimal merge pattern, Huffman coding, Prim and Kruskal, Dijkstra",
    "mainRead": "Horowitz–Sahni §4.1–4.8 (PDF pp. 215–263); CLRS §16.3 (PDF pp. 450–458)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §4.4 Ex 1–4, §4.5 Ex 1–8, §4.7 Ex 1–5, §4.8 Ex 1–4; CLRS 16.3-1–16.3-9",
    "optRead": "Kleinberg–Tardos §4.4–4.5 and §4.8",
    "note": "Dijkstra can give wrong answers with negative edge weights; Bellman-Ford handles them."
  },
  {
    "id": "daa_y5a",
    "lec": 444,
    "startLec": 444,
    "endLec": 450,
    "unit": "YT 44–50",
    "title": "YT 44–50: Dynamic Programming I: Multistage Graphs, All-Pairs Shortest Paths, Matrix Chain, Bellman-Ford",
    "topics": "Principle of optimality, multistage graphs, Floyd-Warshall, matrix chain multiplication, Bellman-Ford",
    "mainRead": "Horowitz–Sahni §5.1–5.4 (PDF pp. 269–291); CLRS §15.2 (PDF pp. 392–399)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §5.2 Ex 1–7, §5.3 Ex 1–3, §5.4 Ex 1–7; CLRS 15.2-1–15.2-6",
    "optRead": "Kleinberg–Tardos §6.1–6.2",
    "note": "Bellman-Ford finds a negative cycle if any edge can still be relaxed after n−1 passes."
  },
  {
    "id": "daa_y5b",
    "lec": 451,
    "startLec": 451,
    "endLec": 458,
    "unit": "YT 51–58",
    "title": "YT 51–58: Dynamic Programming II: 0/1 Knapsack, Optimal BST, TSP, Reliability Design, LCS",
    "topics": "0/1 knapsack (table and sets method), optimal binary search trees, travelling salesperson, reliability design, longest common subsequence",
    "mainRead": "Horowitz–Sahni §5.5–5.9 (PDF pp. 292–317); CLRS §15.4 (PDF pp. 412–418)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §5.5 Ex 1–3, §5.7 Ex 1–7, §5.8 Ex 1, §5.9 Ex 1; CLRS 15.4-1–15.4-6",
    "optRead": "Kleinberg–Tardos §6.4 and §6.6"
  },
  {
    "id": "daa_y6",
    "lec": 459,
    "startLec": 459,
    "endLec": 460,
    "unit": "YT 59–60",
    "title": "YT 59–60: Graph Traversals & Articulation Points",
    "topics": "BFS and DFS, articulation points and biconnected components",
    "mainRead": "Horowitz–Sahni §6.1–6.4 (PDF pp. 329–354)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §6.2 Ex 1–5, §6.3 Ex 1–13, §6.4 Ex 1–11",
    "optRead": "Kleinberg–Tardos §3.2–3.3",
    "note": "A non-root vertex u is an articulation point if some child w has L[w] ≥ dfn[u]."
  },
  {
    "id": "daa_y7",
    "lec": 461,
    "startLec": 461,
    "endLec": 465,
    "unit": "YT 61–65",
    "title": "YT 61–65: Backtracking",
    "topics": "State space trees, N-Queens, sum of subsets, graph colouring, Hamiltonian cycles",
    "mainRead": "Horowitz–Sahni §7.1–7.5 (PDF pp. 355–378)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §7.2 Ex 1–3, §7.3 Ex 1–4, §7.4 Ex 1, §7.5 Ex 1–3"
  },
  {
    "id": "daa_y8",
    "lec": 466,
    "startLec": 466,
    "endLec": 469,
    "unit": "YT 66–69",
    "title": "YT 66–69: Branch & Bound",
    "topics": "FIFO and LC branch and bound, job sequencing, 0/1 knapsack, travelling salesperson",
    "mainRead": "Horowitz–Sahni §8.1–8.3 (PDF pp. 391–424)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §8.1 Ex 1–7, §8.2 Ex 1–8, §8.3 Ex 1–5",
    "note": "Backtracking searches depth-first; branch and bound picks the next node by a cost bound."
  },
  {
    "id": "daa_y9",
    "lec": 470,
    "startLec": 470,
    "endLec": 471,
    "unit": "YT 70–71",
    "title": "YT 70–71: NP-Hard & NP-Complete",
    "topics": "P, NP, NP-hard, NP-complete, non-deterministic algorithms, reductions, satisfiability, clique decision problem",
    "mainRead": "Horowitz–Sahni §11.1–11.3 (PDF pp. 504–543); CLRS §34.1–34.3 (PDF pp. 1066–1099)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "Horowitz–Sahni §11.1 Ex 1–7, §11.3 Ex 1–20; CLRS 34.1-1–34.1-6, 34.2-1–34.2-11, 34.3-1–34.3-8",
    "optRead": "Kleinberg–Tardos Ch. 8"
  },
  {
    "id": "daa_y10",
    "lec": 472,
    "startLec": 472,
    "endLec": 477,
    "unit": "YT 72–77",
    "title": "YT 72–77: String Matching (KMP, Rabin-Karp) & Extra Topics",
    "topics": "Naive matching, Rabin-Karp rolling hash, KMP prefix table; the playlist’s extra videos before the Hindi bonus ones",
    "mainRead": "CLRS §32.1–32.2 (PDF pp. 1002–1016); CLRS §32.4 (PDF pp. 1024–1033)",
    "mainExamples": "The worked examples inside those sections",
    "mainProblems": "CLRS 32.1-1–32.1-4, 32.2-1–32.2-4, 32.4-1–32.4-8",
    "optRead": "CLRS §18.1–18.2 B-Trees",
    "note": "YouTube videos 78–84 are bonus and Hindi videos and carry no homework."
  }
];

// Engineering Funda ADC: real lecture durations (min), PL1 Analog = L1-L98, PL2 Digital = L99-L218 (overall numbering).
const ADC_EF_MINS = [12.75, 8.55, 16.45, 13.85, 8.73, 13.42, 18.0, 8.6, 12.63, 13.55, 13.85, 18.57, 11.25, 15.07, 6.45, 6.62, 16.58, 16.48, 13.85, 13.83, 20.05, 11.68, 6.1, 8.97, 9.52, 13.45, 8.03, 13.28, 11.78, 12.43, 12.55, 6.93, 9.15, 6.65, 10.18, 15.7, 11.97, 11.4, 6.6, 12.45, 6.63, 14.9, 6.18, 7.82, 9.15, 7.32, 10.75, 11.17, 16.08, 16.78, 11.52, 11.3, 10.57, 11.55, 11.62, 13.4, 10.42, 8.3, 12.37, 17.75, 8.13, 14.32, 11.05, 19.33, 6.15, 10.2, 5.85, 9.1, 10.13, 10.88, 10.2, 8.35, 10.47, 12.18, 13.55, 5.7, 13.35, 5.65, 4.92, 4.97, 8.07, 11.08, 8.78, 10.78, 10.53, 6.53, 11.22, 14.95, 13.92, 10.05, 3.83, 7.42, 14.73, 10.62, 26.75, 14.65, 15.1, 8.37, 11.88, 10.95, 14.98, 13.88, 15.22, 16.53, 13.33, 10.43, 18.23, 7.22, 25.97, 10.43, 16.03, 12.2, 11.6, 19.02, 14.3, 16.7, 10.55, 18.62, 7.2, 7.15, 7.28, 7.42, 9.1, 10.48, 7.07, 7.25, 10.82, 14.0, 12.33, 7.95, 8.47, 11.93, 8.48, 21.42, 12.47, 18.95, 15.12, 18.27, 10.98, 13.62, 11.48, 10.68, 10.22, 11.47, 11.75, 14.45, 14.23, 15.6, 7.65, 15.7, 10.87, 19.27, 17.15, 15.7, 17.35, 23.13, 15.32, 15.92, 22.0, 10.77, 16.8, 10.4, 6.7, 12.9, 21.47, 10.42, 20.37, 10.15, 16.42, 5.5, 16.97, 10.13, 7.92, 18.1, 11.92, 10.23, 14.83, 15.28, 10.85, 11.37, 14.5, 13.63, 10.38, 11.1, 16.55, 10.43, 12.2, 18.53, 12.55, 15.65, 10.72, 17.6, 14.9, 10.03, 9.48, 11.38, 12.38, 10.18, 16.53, 17.07, 16.27, 10.33, 7.22, 4.3, 19.6, 10.43, 7.65, 10.3, 10.63, 10.4, 11.23, 13.53, 16.32, 17.7, 14.72, 14.4, 14.4, 8.37];
const ADC_EF_CUM = ADC_EF_MINS.reduce((acc, m) => { acc.push((acc.length ? acc[acc.length - 1] : 0) + m); return acc; }, []);
const ADC_EF_ANALOG_H = ADC_EF_CUM[97] / 60;
// Fractional lecture position (1-based count of lectures completed) after h hours of the playlist.
function adcEfLecAt(h) {
  const m = Math.max(0, h) * 60;
  const total = ADC_EF_CUM[ADC_EF_CUM.length - 1];
  if (m >= total) return ADC_EF_MINS.length;
  const i = ADC_EF_CUM.findIndex(c => c > m);
  const before = i === 0 ? 0 : ADC_EF_CUM[i - 1];
  return i + (m - before) / ADC_EF_MINS[i];
}
// The homework list is keyed by topic, so it is re-pinned to the Engineering Funda lecture numbers (1-218) by topic.
const ADC_EF_TOPIC_MAP = {"adc_1": {"s": 1, "e": 4, "t": "Communication System, Frequency Domain & Need for Modulation", "ne": false}, "adc_5": {"s": 5, "e": 5, "t": "Baseband & Passband Signals", "ne": false}, "adc_2": {"s": 6, "e": 8, "t": "Classification of Modulation & Amplitude Modulation", "ne": false}, "adc_3": {"s": 9, "e": 10, "t": "AM Power, Efficiency & Multi-Tone AM", "ne": false}, "adc_4": {"s": 11, "e": 27, "t": "AM Modulators & Detectors, AM Examples, DSB-SC", "ne": false}, "adc_6": {"s": 28, "e": 47, "t": "SSB-SC, VSB & AM GATE Examples", "ne": false}, "adc_7": {"s": 48, "e": 51, "t": "Angle Modulation: FM & PM Basics", "ne": false}, "adc_8": {"s": 52, "e": 52, "t": "FM / PM Spectral Components", "ne": false}, "adc_9": {"s": 53, "e": 58, "t": "Carson's Rule, Power, NBFM & WBFM", "ne": false}, "adc_10": {"s": 59, "e": 75, "t": "FM Generation, Demodulation, FM Examples & PLL", "ne": false}, "adc_15": {"s": 76, "e": 98, "t": "Noise, Receivers & SNR of AM Systems", "ne": false}, "adc_12": {"s": 185, "e": 187, "t": "Probability, Random Variables, Mean & Variance", "ne": false}, "adc_11": {"s": 188, "e": 191, "t": "CDF & PDF Examples", "ne": false}, "adc_13": {"s": 191, "e": 191, "t": "Error Function & Gaussian RV", "ne": true}, "adc_14": {"s": 191, "e": 191, "t": "Central Limit Theorem", "ne": true}, "adc_23": {"s": 107, "e": 114, "t": "ASK, FSK, PSK, DPSK, QPSK & BPSK", "ne": false}, "adc_24": {"s": 115, "e": 117, "t": "MFSK, QAM & Digital Modulation Practice", "ne": false}, "adc_25": {"s": 117, "e": 117, "t": "Matched Filter & Correlation Receivers", "ne": true}, "adc_26": {"s": 117, "e": 117, "t": "Probability of Error & Optimum Receiver", "ne": true}, "adc_27": {"s": 117, "e": 117, "t": "Practice: Matched Filter & BER Set-1", "ne": true}, "adc_28": {"s": 117, "e": 117, "t": "Practice: Signal Space & Error Probability Set-2", "ne": true}, "adc_16": {"s": 118, "e": 119, "t": "Sampling Theory & Aliasing", "ne": false}, "adc_17": {"s": 120, "e": 127, "t": "Sampling Techniques, Examples & PAM / PWM / PPM", "ne": false}, "adc_18": {"s": 128, "e": 133, "t": "Quantization & SQNR", "ne": false}, "adc_20": {"s": 134, "e": 144, "t": "PCM, Companding & PCM Examples", "ne": false}, "adc_21": {"s": 145, "e": 151, "t": "DPCM & Delta Modulation", "ne": false}, "adc_22": {"s": 152, "e": 160, "t": "DM Issues, Adaptive DM & TDM", "ne": false}, "adc_19": {"s": 161, "e": 170, "t": "Line Coding & Baseband Pulse Shaping", "ne": false}, "adc_29": {"s": 171, "e": 174, "t": "Information & Entropy", "ne": false}, "adc_30": {"s": 175, "e": 184, "t": "Source Coding (Shannon-Fano, Huffman, Lempel-Ziv) & Channel Capacity", "ne": false}, "adc_31": {"s": 192, "e": 218, "t": "Block, Hamming, Cyclic & Convolutional Codes, Spread Spectrum", "ne": false}};
const efLecLabel = (a, b) => {
  const one = (x, y) => (x === y ? `L${x}` : `L${x}–L${y}`);
  if (b <= 98) return `Analog PL1 ${one(a, b)}`;
  if (a > 98) return `Digital PL2 ${one(a - 98, b - 98)}`;
  return `Analog PL1 L${a}–L98 ➔ Digital PL2 L1–L${b - 98}`;
};
// Engineering Funda lectures 99-106 (digital comm basics: scrambling, repeaters, eye diagram, bit vs baud rate) belong with
// line coding and pulse shaping.
const ADC_EF_EXTRA_RANGES = { adc_19: [[99, 106]] };
// Units whose reading covers only the first part of their stretch fall due when that part ends, not after the example
// lectures that follow: SSB reading (L28-L35, before VSB and AM examples), FM generation and demodulation (L59-L67,
// before the FM examples), linear block codes (L192-L205, before cyclic and convolutional codes and spread spectrum).
const ADC_EF_DUE = {
  adc_6: [35, 'SSB-SC Generation & Detection'],
  adc_10: [67, 'FM Generation & Demodulation'],
  adc_31: [205, 'Block, Hamming & Linear Block Codes'],
};
// AM generation and detection (L11-L19) and DSB-SC with the Costas loop (L20-L27) read different book sections, so they
// are two units, each due when its own lectures end.
const ADC_EF_SPLITS = {
  adc_4: [
    {
      id: 'adc_4a', s: 11, e: 19, t: 'AM Modulators & Detectors, AM Examples',
      topics: 'II.1 · Syllabus 2.3 (Square-Law & Switching Modulators, Square-Law, Envelope & Synchronous Detection)',
      mainRead: 'Lathi §4.3 AM generation & envelope detector (pp. 182–186)',
      mainExamples: 'Lathi Ex 4.6 Envelope detector: upper limit on RC (p. 185)',
      mainProblems: 'Lathi Prob 4.3-7, 4.3-8',
      optRead: 'Couch §4-13 Detector Circuits: Envelope & Product Detector (pp. 297–300)',
      optExamples: 'None in the optional books for this part',
      optProblems: 'Couch Prob 4-27, 4-28, 4-29',
      note: 'Pay special attention to diagonal clipping condition 1/ω_c ≪ RC ≪ 1/(ω_m · μ) in Lathi Ex 4.6.',
    },
    {
      id: 'adc_4b', s: 20, e: 27, t: 'DSB-SC Generation, Coherent Detection & Costas Loop',
      topics: 'II.2 · Syllabus 2.1, 2.4 (Ring & Balanced Modulators, Coherent Detection, PLL & Costas Loop)',
      mainRead: 'Lathi §4.2 DSB-SC: modulators & switching demodulator (pp. 168–178); §4.7 Carrier Acquisition: PLL & Costas loop (pp. 199–205)',
      mainExamples: 'Lathi Ex 4.1 DSB-SC signal & spectrum (p. 170), Ex 4.2 Frequency mixer/converter (p. 176), Ex 4.3 Switching demodulator for DSB-SC (p. 177)',
      mainProblems: 'Lathi Prob 4.2-1–4.2-10',
      optRead: 'Couch §5-3 DSB-SC (pp. 344–345); §5-4 Costas Loop & Squaring Loop (pp. 345–347); Haykin §2.14 Linear Modulation Theory: DSB-SC (pp. 78–81)',
      optExamples: 'Couch Study-Aid SA4-6 Frequency synthesizer design for a receiver LO (p. 327)',
      optProblems: 'Couch Prob 5-10, 5-11, 5-12, 5-22, 5-60',
      note: '',
    },
  ],
};
const ADC_EF_SYNC = ADC_LECTURE_SYNC.flatMap(item => {
  const m = ADC_EF_TOPIC_MAP[item.id];
  if (!m) return [item];
  if (ADC_EF_SPLITS[item.id]) {
    return ADC_EF_SPLITS[item.id].map(({ s: ps, e: pe, t, ...part }) => ({
      ...item,
      ...part,
      lec: ps,
      startLec: ps,
      endLec: pe,
      title: `${efLecLabel(ps, pe)}: ${t}`,
    }));
  }
  return [{
    ...item,
    lec: m.s,
    startLec: m.s,
    endLec: m.e,
    ...(ADC_EF_EXTRA_RANGES[item.id] ? { ranges: [...ADC_EF_EXTRA_RANGES[item.id], [m.s, m.e]] } : {}),
    // the unit is labelled with the lectures its reading covers; the practice lectures after them carry no homework
    ...(ADC_EF_DUE[item.id] ? { endLec: ADC_EF_DUE[item.id][0], due: ADC_EF_DUE[item.id][0] } : {}),
    // Topics Engineering Funda does not teach: no lecture day of their own, they wait under Homework ready
    ...(m.ne ? { bookOnly: true } : {}),
    title: ADC_EF_DUE[item.id]
      ? `${efLecLabel(m.s, ADC_EF_DUE[item.id][0])}: ${ADC_EF_DUE[item.id][1]}`
      : `${efLecLabel(m.s, m.e)}: ${m.t}${m.ne ? ' (not covered in Engineering Funda, read from the books)' : ''}`,
  }];
}).sort((x, y) => x.startLec - y.startLec || x.endLec - y.endLec);

// NPTEL Software Engineering (Prof. Rajib Mall): real lecture durations (min) for Lec 1-60.
const NPTEL_SE_MINS = [28.02, 28.13, 27.43, 31.02, 28.32, 28.02, 29.32, 31.0, 28.32, 25.78, 27.98, 29.43, 27.83, 29.13, 30.48, 28.25, 30.23, 30.65, 28.17, 27.63, 27.85, 28.32, 27.3, 33.17, 27.6, 28.88, 29.15, 28.6, 22.42, 16.58, 28.68, 28.35, 29.58, 29.4, 26.98, 29.75, 29.35, 28.95, 27.5, 29.55, 26.87, 27.2, 26.48, 27.78, 30.35, 28.8, 28.18, 28.3, 28.68, 27.85, 27.55, 28.03, 29.42, 23.0, 28.03, 27.48, 27.68, 28.42, 28.32, 28.73];
const NPTEL_SE_CUM = NPTEL_SE_MINS.reduce((acc, m) => { acc.push((acc.length ? acc[acc.length - 1] : 0) + m); return acc; }, []);
function nptelSeLecAt(h) {
  const m = Math.max(0, h) * 60;
  const total = NPTEL_SE_CUM[NPTEL_SE_CUM.length - 1];
  if (m >= total) return NPTEL_SE_MINS.length;
  const i = NPTEL_SE_CUM.findIndex(c => c > m);
  const before = i === 0 ? 0 : NPTEL_SE_CUM[i - 1];
  return i + (m - before) / NPTEL_SE_MINS[i];
}
// NPTEL SE homework: one unit per NPTEL week (12), keyed to the NPTEL lecture numbers, plus one unit for topics NPTEL does not teach.
const NPTEL_SE_SYNC = [
  { id: 'sen_w1', lec: 1, startLec: 1, endLec: 5, unit: 'Week 1', title: "Week 1 · NPTEL L1–L5: Introduction", topics: "Software crisis, why software engineering is needed, exploratory (build-and-fix) style vs an engineering approach, program vs software product, abstraction and decomposition", mainRead: "Pressman Ch. 1 Software and Software Engineering; Sommerville Ch. 1 Introduction", mainExamples: "Why build-and-fix programming breaks down as a project grows", mainProblems: "Pressman Ch. 1 and Sommerville Ch. 1 end-of-chapter questions", optRead: "Rajib Mall Ch. 1 Introduction", optExamples: "Abstraction and decomposition applied to a small system", optProblems: "Rajib Mall Ch. 1 exercises", note: "Five lectures of groundwork. Skim the reading, there is little to calculate yet." },
  { id: 'sen_w2', lec: 6, startLec: 6, endLec: 10, unit: 'Week 2', title: "Week 2 · NPTEL L6–L10: Life Cycle Models I", topics: "What a life cycle model is and why it is needed, classical waterfall, waterfall derivatives (iterative waterfall), incremental model", mainRead: "Pressman Ch. 2 Process Models; Sommerville Ch. 2 Software Processes", mainExamples: "Which phases the classical waterfall has and why the iterative version adds feedback paths", mainProblems: "Pressman Ch. 2 and Sommerville Ch. 2 end-of-chapter questions", optRead: "Rajib Mall Ch. 2 Software Life Cycle Models", optExamples: "Waterfall vs incremental: when each fits a project", optProblems: "Rajib Mall Ch. 2 exercises", note: "GATE favourite: compare the models by requirement volatility and risk." },
  { id: 'sen_w3', lec: 11, startLec: 11, endLec: 15, unit: 'Week 3', title: "Week 3 · NPTEL L11–L15: Life Cycle Models II", topics: "Evolutionary model, agile model, Extreme Programming, Scrum, introduction to requirement specification", mainRead: "Pressman Ch. 2 (evolutionary models) and Ch. 3 Agile Development; Sommerville Ch. 3 Agile Software Development", mainExamples: "A Scrum sprint: roles, backlog, daily stand-up, review and retrospective", mainProblems: "Pressman Ch. 3 and Sommerville Ch. 3 end-of-chapter questions", optRead: "Rajib Mall Ch. 2 (evolutionary, agile, XP, Scrum sections)", optExamples: "Agile principles vs the waterfall mindset", optProblems: "Rajib Mall Ch. 2 exercises", note: "L15 starts requirements, so carry that thought into week 4." },
  { id: 'sen_w4', lec: 16, startLec: 16, endLec: 20, unit: 'Week 4', title: "Week 4 · NPTEL L16–L20: Requirements analysis and specification", topics: "Requirements gathering and analysis, functional requirements, representing complex logic with decision trees and decision tables, design fundamentals, modular design", mainRead: "Pressman Ch. 5 Understanding Requirements and Ch. 8 Design Concepts; Sommerville Ch. 4 Requirements Engineering", mainExamples: "Turn a tangled business rule into a decision table", mainProblems: "Pressman Ch. 5 and Sommerville Ch. 4 end-of-chapter questions", optRead: "Rajib Mall Ch. 4 Requirements Analysis and Specification and Ch. 5 Software Design", optExamples: "Write functional requirements for a small library system", optProblems: "Rajib Mall Ch. 4 exercises", note: "Know the parts of an SRS and the difference between functional and non-functional requirements." },
  { id: 'sen_w5', lec: 21, startLec: 21, endLec: 25, unit: 'Week 5', title: "Week 5 · NPTEL L21–L25: Basics of software design", topics: "Classification of cohesion and coupling, structured analysis and structured design, basics of data flow diagrams (DFD), developing a DFD model", mainRead: "Pressman Ch. 8 Design Concepts (functional independence: cohesion and coupling) and Ch. 6 Requirements Modeling; Sommerville Ch. 5 System Modeling", mainExamples: "Rank the cohesion types and coupling types from best to worst, then draw a level-1 DFD", mainProblems: "Pressman Ch. 8 end-of-chapter questions", optRead: "Rajib Mall Ch. 5 Software Design and Ch. 6 Function-Oriented Software Design", optExamples: "Context diagram and level-1 DFD for an ATM or library system", optProblems: "Rajib Mall Ch. 5 and Ch. 6 exercises", note: "Aim for high cohesion and low coupling. In a DFD, data cannot flow directly between two external entities." },
  { id: 'sen_w6', lec: 26, startLec: 26, endLec: 30, unit: 'Week 6', title: "Week 6 · NPTEL L26–L30: Procedural design methodology", topics: "DFD worked examples, structure chart essentials, developing a structure chart from a DFD, structured design examples", mainRead: "Pressman Ch. 6 Requirements Modeling (data flow modelling); Sommerville Ch. 5 System Modeling", mainExamples: "Convert a level-1 DFD into a structure chart", mainProblems: "Pressman Ch. 6 end-of-chapter questions", optRead: "Rajib Mall Ch. 6 Function-Oriented Software Design", optExamples: "Structure chart for the DFD you drew in week 5", optProblems: "Rajib Mall Ch. 6 exercises", note: "Shorter week: L29 and L30 are 22 and 17 minutes." },
  { id: 'sen_w7', lec: 31, startLec: 31, endLec: 35, unit: 'Week 7', title: "Week 7 · NPTEL L31–L35: Object-oriented concepts", topics: "Use case modelling, factoring use cases, overview of the class diagram, inheritance relationship, association relationship", mainRead: "Pressman Ch. 6 (scenario-based modelling) and Ch. 7 (class-based modelling); Sommerville Ch. 5 System Modeling", mainExamples: "Write a use case with actors, main flow and alternate flows", mainProblems: "Pressman Ch. 6–7 and Sommerville Ch. 5 end-of-chapter questions", optRead: "Rajib Mall Ch. 7 Object Modelling Using UML", optExamples: "Class diagram with inheritance and association for a library system", optProblems: "Rajib Mall Ch. 7 exercises", note: "Factoring use cases means include, extend and generalisation between use cases." },
  { id: 'sen_w8', lec: 36, startLec: 36, endLec: 40, unit: 'Week 8', title: "Week 8 · NPTEL L36–L40: Introduction to UML: Class and Interaction Diagrams", topics: "Aggregation, composition and dependency, interaction modelling, developing sequence diagrams, state-machine diagram, the object-oriented design process", mainRead: "Pressman Ch. 7 (class-based modelling) and Ch. 9 Architectural Design; Sommerville Ch. 5 System Modeling", mainExamples: "Draw a sequence diagram and a state-machine diagram for one use case", mainProblems: "Pressman Ch. 7 and Sommerville Ch. 5 end-of-chapter questions", optRead: "Rajib Mall Ch. 7 Object Modelling Using UML and Ch. 8 Object-Oriented Software Development", optExamples: "Aggregation vs composition: which side owns the lifetime", optProblems: "Rajib Mall Ch. 7 and Ch. 8 exercises", note: "Composition means the part dies with the whole. Aggregation does not." },
  { id: 'sen_w9', lec: 41, startLec: 41, endLec: 45, unit: 'Week 9', title: "Week 9 · NPTEL L41–L45: Object-oriented analysis and design", topics: "Domain analysis, object-oriented design examples, basic concepts in testing I, II and III", mainRead: "Pressman Ch. 7 (class-based modelling) and Ch. 17 Software Testing Strategies; Sommerville Ch. 8 Software Testing", mainExamples: "Error vs fault vs failure, and verification vs validation", mainProblems: "Pressman Ch. 17 and Sommerville Ch. 8 end-of-chapter questions", optRead: "Rajib Mall Ch. 8 Object-Oriented Software Development and Ch. 10 Coding and Testing", optExamples: "Testing terminology: test case, test suite, test oracle", optProblems: "Rajib Mall Ch. 10 exercises", note: "Design ends at L42. Lectures 43 to 45 start the testing block." },
  { id: 'sen_w10', lec: 46, startLec: 46, endLec: 50, unit: 'Week 10', title: "Week 10 · NPTEL L46–L50: Testing I", topics: "Unit testing strategies, equivalence class testing, special value testing", mainRead: "Pressman Ch. 17 Software Testing Strategies and Ch. 18 Testing Conventional Applications; Sommerville Ch. 8 Software Testing", mainExamples: "Split a function input into valid and invalid equivalence classes and write one test per class", mainProblems: "Pressman Ch. 17–18 and Sommerville Ch. 8 end-of-chapter questions", optRead: "Rajib Mall Ch. 10 Coding and Testing", optExamples: "Test cases for a small function using equivalence classes, then add special values", optProblems: "Rajib Mall Ch. 10 exercises", note: "Practise on a small function. Reading alone will not stick." },
  { id: 'sen_w11', lec: 51, startLec: 51, endLec: 55, unit: 'Week 11', title: "Week 11 · NPTEL L51–L55: Testing II", topics: "Combinatorial testing, decision table testing, cause-effect graphing, pairwise testing, white-box testing", mainRead: "Pressman Ch. 18 Testing Conventional Applications; Sommerville Ch. 8 Software Testing", mainExamples: "Build a decision table, then reduce the test set with pairwise testing", mainProblems: "Pressman Ch. 18 and Sommerville Ch. 8 end-of-chapter questions", optRead: "Rajib Mall Ch. 10 Coding and Testing", optExamples: "Cause-effect graph converted to a decision table", optProblems: "Rajib Mall Ch. 10 exercises", note: "Black-box techniques end at L54. L55 begins white-box testing." },
  { id: 'sen_w12', lec: 56, startLec: 56, endLec: 60, unit: 'Week 12', title: "Week 12 · NPTEL L56–L60: Testing III", topics: "Condition testing, MC/DC coverage, MC/DC testing, path testing, dataflow testing and mutation testing", mainRead: "Pressman Ch. 18 Testing Conventional Applications (basis path testing); Sommerville Ch. 8 Software Testing", mainExamples: "Cyclomatic complexity V(G) = E − N + 2 from a control flow graph", mainProblems: "Pressman Ch. 18 and Sommerville Ch. 8 end-of-chapter questions", optRead: "Rajib Mall Ch. 10 Coding and Testing", optExamples: "Find the independent paths of a function with nested loops", optProblems: "Rajib Mall Ch. 10 exercises", note: "MC/DC needs n+1 tests for n conditions in the usual case. Work one example by hand." },
  { id: 'sen_x', bookOnly: true, lec: 60, startLec: 60, endLec: 60, unit: 'Not in NPTEL', title: "After L60: project estimation, risk, quality and maintenance (not covered in the NPTEL lectures, read from the books)", topics: "Size and effort estimation (COCOMO, function points), risk management, software quality and CMM, reliability, maintenance", mainRead: "Pressman Ch. 23–25 Project Management, Metrics and Estimation; Sommerville Ch. 22–24", mainExamples: "Basic COCOMO effort and duration for an organic project", mainProblems: "Pressman Ch. 24–25 end-of-chapter questions", optRead: "Rajib Mall Ch. 3 Software Project Management, plus the chapters on reliability and maintenance", optExamples: "Function point count for a small system", optProblems: "Rajib Mall Ch. 3 exercises", note: "The 60 NPTEL lectures end with testing, so read this unit from the books after Lecture 60." },
];
/**
 * Software Engineering's homework as the book in the question bank has it: Pressman 7th ed., one unit for each syllabus
 * topic, due with the lectures that teach it. The optional reading comes from the weekly list above.
 */
const SE_BOOK_SYNC = seBook.topics.map(t => {
  const ranges = SE_TOPIC_LECTURES[t.id] || [];
  const weeks = ranges.length ? NPTEL_SE_SYNC.filter(w => !w.bookOnly && ranges.some(([a, b]) => a <= w.endLec && b >= w.startLec)) : NPTEL_SE_SYNC.filter(w => w.bookOnly);
  const opt = k => [...new Set(weeks.map(w => w[k]).filter(Boolean))].join('; ');
  const pages = t.rows.map(r => r.pages).sort((a, b) => a[0] - b[0]).reduce((out, [a, b]) => {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
    return out;
  }, []);
  const some = (list, word) => (list.length ? `Pressman ${word} ${[...new Set(list)].join(', ')}` : 'None listed');
  return {
    id: `pr_${t.id}`,
    ...(ranges.length ? { lec: ranges[0][0], startLec: ranges[0][0], endLec: ranges[ranges.length - 1][1], ranges } : { bookOnly: true, lec: 60, startLec: 60, endLec: 60 }),
    unit: `Unit ${t.unit}`,
    title: `${t.id} ${t.title}`,
    topics: ranges.length ? `Lectures ${ranges.map(([a, b]) => `${a} to ${b}`).join(', ')}` : 'Not in the lectures: read it from the book',
    mainRead: `Pressman (7th ed.) PDF ${pages.map(([a, b]) => `pp. ${a}–${b}`).join(', ')}`,
    mainExamples: some(t.rows.flatMap(r => r.examples), 'examples'),
    mainProblems: some(t.rows.flatMap(r => r.problems), 'Problems'),
    optRead: [...new Set([...opt('mainRead').split('; ').filter(x => !x.startsWith('Pressman')), ...opt('optRead').split('; ')])].join('; '), optExamples: opt('optExamples'), optProblems: opt('optProblems'),
    note: t.note || '',
  };
});
/** A plan from before 23 Dec 2026 ticked Software Engineering homework by week. A topic is done when all of its weeks were. */
function seHomeworkByTopic(state) {
  if (!state || state.seByTopic) return state;
  const was = state.assignmentChecks || {};
  const now = { ...was };
  SE_BOOK_SYNC.forEach(u => {
    const weeks = u.bookOnly ? ['sen_x'] : NPTEL_SE_SYNC.filter(w => !w.bookOnly && u.ranges.some(([a, b]) => a <= w.endLec && b >= w.startLec)).map(w => w.id);
    if (weeks.every(id => was[id])) now[u.id] = true;
  });
  return { ...state, seByTopic: true, assignmentChecks: now };
}
// Per-lecture data (t = titles, m = minutes, u = YouTube ids when known, g = labels) for each playlist that has it.
// It lets every day name the exact lectures to watch. Subjects without an entry keep the plain range label.
const ENG_LEC_DATA = {"se":{"t":["Software Engineering Syllabus Discussion | Imp. for Competitive, College/University & Placements","What is Software Engineering and its Evolution in Hindi with examples","SDLC Life Cycle for Beginners | Software Development Life Cycle with Real life example","Classic Waterfall model in Software Engineering","Iterative Waterfall Model with example in Hindi","V Shaped Model with examples | SDLC | Software Engineering","Prototyping Model in Software Engineering","Incremental Model in Software Engineering | SDLC","Evolutionary Model with real life examples | Software Engineering","Spiral Model in Software Engineering | SDLC","Agile in Software Engineering","SCRUM Model in Software Engineering | Agile Technology","Comparison of All SDLC Models | Waterfall, Iterative, Prototype, Spiral, Increment, RAD, Agile etc.","Software Requirements | Requirement Engineering | Feasibility Study, Elicitation, SRS, Validation","Functional vs Non-functional Requirements | Requirement Engineering | Software Engineering","Software Requirements Specification (SRS) | Software Engineering","User Requirements with real life examples | User Requirement Specification | Software Engineering","What is DFD? How to design DFD, Symbols, examples full explanation","Levels of DFD | 0-Level, 1-Level, 2-Level with examples","Logical vs Physical DFD with example | How Question asked from DFD?","Function Oriented vs Object Oriented Design Approach | Software Design Approaches","SPM(Software Project Management) with real life examples","Risk Identification | Reactive vs Proactive Risk Management | |Types of Risks with real life examples","Risk Assessment with examples | Risk Management | Software Engineering","Risk Control vs Risk Mitigation with example | Software engineering","Basic COCOMO & Intermediate COCOMO with Numerical","CPM (Critical Path Method) in Software Engineering | PERT/CPM Numerical","Verification vs Validation in Software Engineering","Types of Testing in Software Engineering | Levels of Testing","Error Seeding in Software Testing | With Numerical Explanation","2 Imp. MCQs on Software Engineering | Must Watch|","Question on Cyclomatic Complexity | Software Engg.","Cohesion and Coupling in Software Engineering","Unit Testing with examples in Software Engineering","Integration Testing with examples | Software Engineering","System Testing with examples | Software Engineering","Types of System Testing | Software Engineering","White box Testing with example | Software Engineering","White Box vs Black Box Testing | Software Engineering","Statement Coverage Technique | White Box Testing | Software Engineering","Condition Coverage in White Box Testing | Software Engineering","Data Flow Testing Technique in White Box Testing | Software Engineering","Boundary Value Testing | Black 📦 Testing | Software Engineering with Real Life examples","Perfective, Preventive, Adaptive, Corrective Maintenance in Software Engineering","MTBF vs MTTR | Mean Time Between Failure | Mean Time to Repair","Reverse ◀️ Engineering 🧑‍⚕️with Real life examples🧐 | Software Engineering","CASE Tools ⚒️ in Software Engineering 👨‍⚕️","Performance Testing with Real life examples | Software Engineering","Regression Testing with Real Life Examples | Software Engineering","Introduction to UML (Unified Modelling Language🤟) with examples | Software Engineering👨‍⚕️👨‍⚕️","Use Case Diagram in UML | Software Engineering","Sequence Diagram in UML | Software Engineering","Activity Diagram in UML | Software Engineering","Class Diagram in UML | Banking System (Real Life example) | Software Engineering","Class Diagram in UML | OTT Platform (Real life example) | Easiest Explanation","Object Diagram in UML | Class vs Object UML diagram with real life examples","RAD Model #sdlc #softwareengineer #agile #software #engineering #shorts #ytshorts","RAD Model in Software Engineering | Rapid Application Development 🛠️ with Example","Function Point(FP) vs Line of Code(LOC) | Project Size Estimation","Function Point Analysis (FPA) | Function Point with Real life examples in Software Engineering","Function Point Calculation | How Project Estimation is Done using FP | Numerical Explanation","Aggregation vs Composition in UML with Examples | Software Engineering"],"m":[14.35,10.57,12.05,8.05,4.62,7.27,4.87,5.9,9.22,6.82,8.02,7.97,9.45,10.28,5.05,9.6,6.67,8.27,5.27,3.2,5.15,10.63,9.52,6.18,5.5,20.42,14.65,6.57,8.45,6.32,9.33,11.07,12.78,3.85,5.62,6.97,7.03,4.48,5.75,7.4,6.98,5.48,6.22,9.18,5.8,6.88,4.45,7.32,4.55,4.87,6.92,4.45,5.15,9.7,7.47,4.9,0.67,7.62,6.5,11.37,7.88,4.75]},"adc":{"t":["Lect 01| Modulation | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO","Lect 02 | Amplitude Modulation | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO","Lect 03|Power calculation of AM| Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO","Lect 04| Generation and Detection of AM| Communication System | Saket Sir | EE/EC/IN | GATE/ESE/ISRO","Lect 05| Hilbert transform| Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO","Lect 06|Generation & Detection of SSB-SC|Communication System | By Saket Sir |EE/EC/IN|GATE/ESE/ISRO","Lect 07| Angle Modulation (part-1)| Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO","Lect 08| Angle Modulation (part-2)| Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO","Lect 09| Types of Angle Modulation | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO","Lect 10| Generation of FM| Communication System | By Saket Sir | EE/EC/IN |GATE/ESE/ISRO","Lect 11| Random variable | CDF | PDF | Communication System | By Saket Sir | EE/EC/IN |GATE/ESE/ISRO","Lect 12| Mean and variance |Communication System | By Saket Sir | EE/EC/IN |GATE/ESE/ISRO","Lect 13| Error function | Gaussian RV | Communication System | By Saket Sir |EE/EC/IN|GATE/ESE/ISRO","Lect 14| Central Limit Theorem | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO","Lect 15| Random Process | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO","Lect 16| Sampling | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO","Lect 17| Questions on Sampling| Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO","Lect 18| Quantization and SQNR | Communication System | By Saket Sir | EE/EC/IN | GATE/ESE/ISRO","Lect 19 | ISI and bandwidth | Communication System | By Saket Sir | EE/EC/IN |GATE/ESE/ISRO","Lect 20 | Practice Questions |Communication System |CRASH COURSE By Saket Sir |GATE/ESE/ISRO","Lect 21| DPCM and DM |Communication System | By Saket Sir | EE/EC/IN |GATE/ESE/ISRO","Lect 22| Disadvantages of DM and TDM|Communication System | By Saket Sir | EE/EC/IN |GATE/ESE/ISRO","Lect 23 | Digital Modulation|Communication System |CRASH COURSE By Saket Sir|EE/EC/IN|GATE/ESE/ISRO","Lect 24 |Practice Question|Communication System |CRASH COURSE By Saket Sir| EE/EC/IN |GATE/ESE/ISRO","Lect 25 | Matched Filter |Communication System | CRASH COURSE By Saket Sir | EE/EC/IN |GATE/ESE/ISRO","Lect 26| Probability of error |Communication System| CRASH COURSE By Saket Sir |EC|GATE/ESE/ISRO","Lect 27 | Practice Questions|Communication System | CRASH COURSE By Saket Sir | EE/EC |GATE/ESE/ISRO","Lect 28 | Practice Questions|Communication System | CRASH COURSE By Saket Sir | EE/EC |GATE/ESE/ISRO","Lect 29 | Information Theory|Communication System | CRASH COURSE By Saket Sir | EE/EC |GATE/ESE/ISRO","Lect 30 | Conditional Entropy|Communication System | CRASH COURSE By Saket Sir |EE/EC|GATE/ESE/ISRO","Lect 31 | Linear block code|Communication System | Crash Course by Saket Verma Sir |EC| GATE 2021"],"m":[117.77,100.08,95.98,131.97,104.0,132.35,127.18,120.93,84.92,129.33,69.72,110.0,106.25,90.95,117.42,118.65,97.35,64.48,131.55,129.05,113.22,136.85,279.62,97.85,121.25,99.15,122.37,109.82,63.77,77.92,90.85],"u":["J2ifneIg3Zs","fTDuDxDLgME","WHFZ_PC3fMA","PVN59TyJ5-k","52H7Ugtu_xs","87iQxRiNTR0","xgitH-85LW0","V6E753Qw_yU","MGn3ISSKbY0","87WDy9Vrf_g","ey-D3isEYCc","ndaSrMS44KQ","oVPXRGG8lwU","Ajg6nkgmRK8","V4g-eU9np40","JX-SVLAVkG4","UTLbpDsdtQA","2MZdov79-e8","NA8wEvuexaY","Z3Z4OvtFX-Q","HoW4ivAHOvE","pMMUiyJ9p7o","h8oHehkCMdo","v6q1Ok2ctjA","6bImSBK6uWc","yYtL_9xNGC8","XK7n83car3g","dHOZaEoyXb4","9hEnANIvcGs","p9-LUcLsTLc","sQPWALYe77M"]},"os_full":{"t":["Introduction to Operating System","Basics of OS (Computer System Operation)","Basics of OS (Storage Structure)","Basics of OS (I/O Structure)","Computer System Architecture","Operating System Structure","Operating System Services","User Operating System Interface","System Calls","Types of System Calls","System Programs","Operating System Design & Implementation","Structures of Operating System","Virtual Machines","Operating System Generation and System Boot","Process Management (Processes and Threads)","Process State","Process Control Block","Process Scheduling","Context Switch","Operation on Processes - Process Creation","Operation on Processes - Process Termination","Interprocess Communication","Shared Memory Systems","Message Passing Systems (Part 1)","Message Passing Systems (Part 2)","Message Passing Systems (Part 3)","Sockets in Operating System","Remote Procedure Calls (RPC)","Issues in RPC & How They're Resolved","Introduction to Threads","Multithreading Models & Hyperthreading","fork() and exec() System Calls","Threading Issues [fork() & exec() System Calls]","Threading Issues (Thread Cancellation)","Introduction to CPU Scheduling","CPU and I/O Burst Cycles","Preemptive and Non-Preemptive Scheduling","Scheduling Criteria","Scheduling Algorithms - First Come First Served (FCFS)","First Come First Served Scheduling (Solved Problem 1)","First Come First Served Scheduling (Solved Problem 2)","Scheduling Algorithms - Shortest Job First (SJF)","Shortest Job First Scheduling (Solved Problem 1)","Shortest Job First Scheduling (Solved Problem 2)","Scheduling Algorithms - Priority Scheduling","Priority Scheduling (Solved Problem 1)","Priority Scheduling (Solved Problem 2)","Scheduling Algorithms - Round Robin Scheduling","Round Robin Scheduling (Turnaround Time & Waiting Time)","Round Robin Scheduling - Solved Problem (Part 1)","Round Robin Scheduling - Solved Problem (Part 2)","Multilevel Queue Scheduling Algorithm","Multilevel Feedback-Queue Scheduling Algorithm","Scheduling Algorithms - Solved Problems","Process Synchronization","The Critical-Section Problem","Peterson's Solution","Test and Set Lock","Semaphores","Disadvantages of Semaphores","The Bounded Buffer Problem","The Readers Writers Problem","The Dining Philosophers Problem","Monitors","Dining Philosophers Solution using Monitors","Process Synchronization (Problem 1)","Process Synchronization (Problem 2)","Process Synchronization (Problem 3)","Process Synchronization (Problem 4)","Process Synchronization (Problem 5)","Deadlocks","Deadlock Characterization","Resource Allocation Graph","Methods for Handling Deadlocks","Deadlock Prevention","Deadlock Avoidance","Resource Allocation Graph Algorithm","Banker's Algorithm","Example of Safety Algorithm","Example of Resource Request Algorithm","Deadlock Detection (Resource with Single Instance)","Deadlock Detection (Resource with Multiple Instances) - Part 1","Deadlock Detection (Resource with Multiple Instances) - Part 2","Recovery from Deadlock (Process Termination)","Recovery from Deadlock (Resource Preemption)","Deadlocks (Solved Problems) - Part 1","Deadlocks (Solved Problems) - Part 2","Deadlocks (Solved Problems) - Part 3","Deadlocks (Solved Problems) - Part 4","Deadlocks (Solved Problems) - Part 5","Deadlocks (Solved Problems) - Part 6","Memory Management","Main Memory (Basic Hardware)","Address Binding","Logical Versus Physical Address Space","Dynamic Loading","Dynamic Linking and Shared Libraries","Swapping","Swap Time","Memory Allocation","Dynamic Storage Allocation Problem","Fragmentation","Paging","Page Table","Hardware Implementation of Page Table","Page Table Entries","Shared Pages","Hierarchical Paging","Hashed Page Tables","Inverted Page Tables","Segmentation","Segmentation Hardware","Main Memory (Solved Problem 1)","Main Memory (Solved Problem 2)","Main Memory (Solved Problem 3)","Main Memory (Solved Problem 4)","Main Memory (Solved Problem 5)","Main Memory (Solved Problem 6)","Virtual Memory","Demand Paging","Hardware Implementation of Demand Paging","Page Fault","Performance of Demand Paging","Copy on Write","Problems of Demand Paging","Page Replacement","FIFO Page Replacement","Belady's Anomaly","Optimal Page Replacement","Least Recently Used (LRU) Page Replacement","Implementation of LRU Page Replacement","Additional Reference Bits Algorithm","Second Chance Algorithm","Enhanced Second Chance Algorithm","Counting Based Page Replacement","Page Buffering Algorithms","Allocation of Frames","Allocation Algorithms","Global vs. Local Allocation","Thrashing","Working-Set Model","Virtual Memory (Solved Problem 1)","Virtual Memory (Solved Problem 2)","Virtual Memory (Solved Problem 3)","Virtual Memory (Solved Problem 4)","Virtual Memory (Solved Problem 5)","Virtual Memory (Solved Problem 6)","Storage Management","Concept of File","File Attributes","File Operations","File Types","Access Methods","Directory Structure","Single-Level Directory","Two-Level Directory","Tree-Structured Directories","Acyclic-Graph Directories","General Graph Directory","File-System Mounting","File Sharing","Remote File Systems","The Client-Server Model","Failure Modes","Consistency Semantics","Protection (Types of Access)","Protection (Access Control)","File-System Implementation","In-Memory Structures","Virtual File Systems","Directory Implementation","Contiguous Disk Space Allocation","Linked Disk Space Allocation","File Allocation Table (FAT)","Indexed Disk Space Allocation","Performance of Disk Space Allocation Methods","The UNIX inode","Free-Space Management","File System Implementation (Solved Problem 1)","File System Implementation (Solved Problem 2)","File System Implementation (Solved Problem 3)","File System Implementation (Solved Problem 4)","File System Implementation (Solved Problem 5)","Mass-Storage Structure","Magnetic Disks","Magnetic Tapes","Disk Structure","Disk Attachment","Disk Scheduling","FCFS Disk Scheduling Algorithm","SSTF Disk Scheduling Algorithm","SCAN Disk Scheduling Algorithm","C-SCAN Disk Scheduling Algorithm","LOOK Disk Scheduling Algorithm","C-LOOK Disk Scheduling Algorithm","Selection of a Disk Scheduling Algorithm","Disk Formatting","Boot Block","Bad Blocks","Swap-Space Use","Swap-Space Location","An Example of Swap-Space Management","RAID Structure","Improvement of Reliability via Redundancy","Improvement in Performance via Parallelism","RAID Levels (Part 1)","RAID Levels (Part 2)","Stable-Storage Implementation","Tertiary-Storage","Mass-Storage Structure (Solved Problem 1)","Mass-Storage Structure (Solved Problem 2)","Mass-Storage Structure (Solved Problem 3)","Mass-Storage Structure (Solved Problem 4)","Mass-Storage Structure (Solved Problem 5)","Mass-Storage Structure (Solved Problem 6)"],"m":[16.75,18.15,10.03,12.73,13.9,12.27,13.27,13.55,12.63,11.37,12.18,13.27,19.43,11.37,12.17,7.53,8.87,7.02,11.32,10.55,12.23,9.25,12.82,14.5,10.67,22.98,13.98,11.52,14.52,18.82,14.1,17.95,20.57,10.0,10.53,10.23,8.25,18.93,13.58,17.0,18.83,9.95,28.78,11.97,11.62,17.18,15.97,13.95,15.27,19.45,19.9,6.85,14.6,14.2,21.97,21.13,13.53,21.23,18.72,22.55,10.78,15.5,15.23,19.97,13.47,14.78,9.65,13.18,8.0,9.02,3.75,14.6,8.85,22.68,13.7,26.4,18.43,18.38,22.08,18.67,14.8,11.35,10.75,16.83,17.88,10.2,17.38,22.15,14.2,10.02,8.48,10.97,7.85,21.45,12.33,9.58,7.45,10.85,13.62,10.5,12.45,13.45,12.75,10.85,14.75,12.55,12.65,10.3,9.52,10.18,13.18,12.07,9.88,14.57,7.87,6.0,6.08,11.32,17.37,14.68,9.13,11.73,15.67,12.0,8.27,11.25,15.28,17.17,13.05,12.55,11.57,9.68,9.97,8.48,7.35,9.82,9.43,9.53,13.05,11.35,13.73,14.97,17.18,16.62,12.4,10.75,11.22,21.35,9.5,8.33,7.9,18.28,12.38,10.57,10.35,9.32,14.48,13.83,12.5,10.07,10.32,10.83,8.88,10.93,12.2,10.85,12.03,16.45,10.85,15.05,13.43,21.1,17.23,14.13,10.23,14.1,14.87,13.02,15.77,13.58,10.38,9.42,7.47,11.08,7.05,15.88,9.07,13.62,14.87,10.05,9.5,12.08,12.92,11.63,10.48,9.12,10.87,9.07,8.9,14.4,9.53,10.05,7.3,7.97,9.77,12.15,15.15,15.37,11.73,8.17,6.58,10.22,12.48,9.48,8.52,9.47]},"os_gate":{"t":["Introduction & Basics of OS | L 1 | Operating System | GATE 2022 #VishvadeepGothi","Revise Operating System with Vishvadeep Gothi | #VDEEP10","Types of Operating Systems | L 2 | Operating System | GATE 2022 #VishvadeepGothi","Process Management: What is the Process? | L 3 | Operating System | GATE 2022 #VishvadeepGothi","Process Management: Process State Transition Diagram | L 4 | Operating System | GATE 2022","Process Scheduling & Types of Schedulers | L 5 | Operating System | GATE 2022","CPU Scheduling: Scheduling Times and FCFS Algorithm | L 6 | Operating System | GATE 2022","CPU Scheduling: SJF & SRTF | L 7 | Operating System | GATE 2022 #VishvadeepGothi Sir","CPU Scheduling: SRRN and Priority Based Algorithms | L 8 | Operating System | GATE 2022","CPU Scheduling: Round Robin Algorithm | L 9 | Operating System | GATE 2022 #VishvadeepGothi","Data Structure: Tree Revision | Marathon | GATE 2022 CSE #VishvadeepGothi","DPP: Scheduling Algorithms | L 10 | Operating System | GATE 2022 #VishvadeepGothi","CPU Scheduling: Multilevel Queue & Feedback Scheduling | L 11 | Operating System | GATE 2022","Threads & Multithreading | L 12 | Operating System | GATE 2022 #VishvadeepGothi","Process Synchronization: Race Condition | L 13 | Operating System | GATE 2022 #VishvadeepGothi","Process Synchronization: Solution for Critical Section Problem | L 14 | Operating System | GATE 2022","Synchronization Hardware: Test & Set, Swap | L 15 | Operating System | GATE 2022 CSE #Vishvadeep Sir","Synchronization Tool: Semaphore | L 16 | Operating System | GATE 2022 CSE #Vishvadeep Sir","Practice Questions on Semaphore | L 17 | Operating System | GATE 2022 CSE #Vishvadeep Sir","Bounded Buffer: Classical Problems on Synchronization | L 18 | Operating System | GATE 2022 CSE","Classical Problems on Synchronization: Reader-Writer | L 19 | Operating System | GATE 2022 CSE","Classical Problems on Synchronization: Dining Philosopher | L 20 | Operating System | GATE 2022 CSE","Deadlock: Introduction | L 21 | Operating System | GATE 2022 CSE #VishvadeepGothi Sir","Deadlock Prevention | L 22 | Operating System | GATE 2022 CSE #VishvadeepGothi Sir","Deadlock Avoidance & Banker's Safety Algorithm | L 23 | Operating System | GATE 2022 CSE","Banker's Algorithm: Resource Allocation | L 24 | Operating System | GATE 2022 CSE #VishvadeepGothi","Questions on Deadlock | L 25 | Operating System | GATE 2022 CSE #VishvadeepGothi","Deadlock Detection & Recovery | L 26 | Operating System | GATE 2022 CSE #VishvadeepGothi","System Calls & Fork () | L 27 | Operating System | GATE 2022 CSE #VishvadeepGothi","Memory Management: Contiguous Technique | L 28 | Operating System | GATE 2022 CSE #VishvadeepGothi","Paging: Introduction | L 29 | Operating System | GATE 2022 CSE #VishvadeepGothi","Paging: Address Translation | L 30 | Operating System | GATE 2022 CSE #VishvadeepGothi","Paging: Practice Questions | L 31 | Operating System | GATE 2022 CSE #VishvadeepGothi","Paging: Performance Improvement & TLB | L 32 | Operating System | GATE 2022 CSE #VishvadeepGothi","Paging: TLB Tags and Direct Mappings | L 33 | Operating System | GATE 2022 CSE #VishvadeepGothi","Paging: TLB Tags and Set Associative Mappings | L 34 | Operating System | GATE 2022 CSE","Multilevel Paging | L 35 | Operating System | GATE 2022 CSE #VishvadeepGothi","Segmentation | L 36 | Operating System | GATE 2022 CSE","Virtual Memory: Introduction | L 37 | Operating System | GATE 2022 CSE","Page Replacement Policies: FIFO, Optimal, LRU | L 38 | Operating System | GATE 2022 CSE","Page Replacement Policies: LFU, MFU | L 39 | Operating System | GATE 2022 CSE","Frame Allocation, Thrashing and Working Set | L 40 | Operating System | GATE 2022 CSE","Inverted Page Table, Hashed Page Table | L 41 | Operating System | GATE 2022 CSE","Segmented Paging | L 42 | Operating System | GATE 2022 CSE #VishvadeepGothi","Questions on Paging and Virtual Memory | L 43 | Operating System | GATE 2022 CSE #VishvadeepGothi","Introduction of File System | L 44 | Operating System | GATE 2022 CSE #VishvadeepGothi","File System: Disk Structure | L 45 | Operating System | GATE 2022 CSE #VishvadeepGothi","File System: Disk Formatting & Disk Blocks | L 46 | Operating System | GATE 2022 #VishvadeepGothi","File System: File Allocation Methods | L 47 | Operating System | GATE 2022 #VishvadeepGothi","Disk Scheduling | L 48 | Operating System | GATE 2022 #VishvadeepGothi","All Homework Questions | L 49 | Operating System | GATE 2022 #VishvadeepGothi","Parts of OS | Basics and Process Management | GATE 2022 | Vishvadeep Gothi","File System: File Allocation Methods-Contiguous Allocation |GATE 2022 #VishvadeepGothi","File System: File Allocation Methods-Linked Allocation | GATE 2022 #VishvadeepGothi","File System: File Allocation Methods-Operating System | GATE 2022 #VishvadeepGothi","Tree Revision Mini-Marathon: (Part-1) | GATE 2022 | Vishvadeep Gothi","Tree Revision Mini-Marathon: (Part-2) | GATE 2022 | Vishvadeep Gothi","GATE 2023 | Special Surprise for Self Study Students | Vishvadeep Gothi #gate2023","Paging | Lecture 10 | OS Brahmastra Batch | Vishvadeep Gothi","Paging -2 | Lecture 11 | OS Brahmastra Batch | Vishvadeep Gothi","File System | Lecture 14 | OS Brahmastra Batch | Vishvadeep Gothi","Disk Scheduling | Lecture 15 | OS Brahmastra Batch | Vishvadeep Gothi"],"m":[59.43,0.85,58.33,58.85,40.78,57.65,72.97,57.87,65.78,63.43,92.52,44.57,47.52,40.37,44.8,76.02,44.6,50.45,69.78,36.77,39.25,38.52,53.57,45.12,60.98,61.1,47.27,55.42,46.52,69.3,52.85,58.07,62.68,43.88,61.43,39.15,44.92,49.25,60.67,65.97,50.68,49.97,44.08,43.12,43.4,35.75,58.75,39.6,55.23,51.43,49.93,8.52,13.45,10.2,12.92,76.78,70.8,20.85,61.88,78.45,64.13,80.62]},"cn_full":{"t":["Introduction to Computer Networks","Computer Networks - Basic Characteristics","Network Protocols & Communications (Part 1)","Network Protocols & Communications (Part 2)","Components of a Computer Network","Classification of Computer Networks","Network Topology","Network Topology (Solved Questions)","Basics of IP Addressing","Basics of MAC Addressing","Basics of Port Addressing","Switching Techniques in Computer Networks","Layering in Computer Networks","The OSI Reference Model (Part 1)","The OSI Reference Model (Part 2)","The OSI Reference Model (Part 3)","The OSI Reference Model (Part 4)","Addressing in Networking","The TCP/IP Protocol Suite","Basic Networking Commands (Part 1)","Basics of Cisco Packet Tracer (Part 1)","Basics of Cisco Packet Tracer (Part 2) | Hub","Basics of Cisco Packet Tracer (Part 3) | Switch","Basics of Router","Basics of Cisco Packet Tracer (Part 4) | Router","Basics of Cisco Packet Tracer (Part 5) | Repeater","Basics of Bridge","Network Devices","Network Devices (Solved Questions)","Physical Layer and Media (Part 1)","Physical Layer and Media (Part 2)","Physical Layer and Media (Part 3)","Line Configuration","Link Layer Services","Sub-layers of the Data Link Layer","Framing (Part 1)","Framing (Part 2)","Framing (Part 3)","High-Level Data Link Control (HDLC)","Bit Stuffing","Binary Synchronous Communications Protocol (BISYNC)","Point-to-Point Protocol (PPP)","Digital Data Communications Message Protocol (DDCMP)","Error Detection","Vertical Redundancy Check (VRC)","Longitudinal Redundancy Check (LRC)","Checksum","Cyclic Redundancy Check (CRC) - Part 1","Cyclic Redundancy Check (CRC) - Part 2","Cyclic Redundancy Check (Solved Problem)","Network Performance","Latency","Latency (Simulation)","Bandwidth Delay Product","Delay (Solved Problem)","Round Trip Time (RTT)","Flow Control","Stop-and-Wait Protocol","Stop-and-Wait ARQ Protocol","Sliding Window Protocol","Go-Back-N ARQ","Go-Back-N ARQ (Solved Problem 1)","Go-Back-N ARQ (Solved Problem 2)","Selective Repeat ARQ","Selective Repeat ARQ (Solved Problem 1)","Selective Repeat ARQ (Solved Problem 2)","Sliding Window Protocol (Solved Problem 1)","Sliding Window Protocol (Solved Problem 2)","Multiple Access Protocols","Pure Aloha","Slotted Aloha","Carrier Sense Multiple Access (CSMA) – Part 1","Carrier Sense Multiple Access (CSMA) – Part 2","Controlled Access Protocol - Reservation","Controlled Access Protocol - Polling","Controlled Access Protocol – Token Passing","Channelization Protocols","Ethernet","Ethernet (Solved Questions) - Part 1","Ethernet (Solved Questions) - Part 2","Ethernet Transmitter Algorithm","Experience with Ethernet","Ethernet (Solved Question 1)","Ethernet (Solved Question 2)","Ethernet (Solved Question 3)","IEEE 802.11 Wireless Fidelity (Wi-Fi)","IEEE 802.11 Distribution System","IEEE 802.11 Wi-Fi Frame Format","Hidden Terminal Problem","Exposed Terminal Problem","Multiple Access with Collision Avoidance (MACA)","Wi-Fi (Solved Question)","IEEE 802.15.1 Bluetooth","Bluetooth Protocol Stack","Virtual LAN (VLAN)","Spanning Tree Protocol (STP)","Spanning Tree Protocol (Solved Question)","IPv4 Address (Part 1)","IPv4 Address (Part 2)","Classful Addressing (Part 1)","Classful Addressing (Part 2)","Classful Addressing (Part 3)","Classful Addressing (CPT Activity)","IPv4 Unicast, Broadcast, and Multicast","Classful Addressing (Solved Question 1)","Classful Addressing (Solved Question 2)","Classful Addressing (Solved Question 3)","Public and Private IP Addresses","Classless Addressing (Part 1)","Classless Addressing (Part 2)","Subnetting","Subnetting (Solved Problem 1)","Verifying the Subnetting (CPT Activity)","Subnetting (Solved Problem 2)","Subnetting (Solved Problem 3)","Subnetting (CPT Activity)","Subnetting (Solved Problem 4)","Subnetting (Troubleshooting 1)","Subnetting (Troubleshooting 2)","Subnetting (Solved Problem 5)","Subnetting (Solved Problem 6)","Subnetting (Solved Problem 7)","Subnetting (Solved Problem 8)","Subnetting (Solved Problem 9)","Subnetting (Solved Problem 10)","Subnetting (Solved Problem 11)","Subnetting (Solved Problem 12)","Fixed Length Subnet Masking (FLSM)","Variable Length Subnet Masking (Solved Problem 1)","Variable Length Subnet Masking (Solved Problem 2)","Address Resolution Protocol (ARP) - Part 1","ARP - A Practical View","Address Resolution Protocol (ARP) - Part 2","ARP (Solved Question)","ARP Header Format","Reverse ARP (Solved Question)","Dynamic Host Configuration Protocol (DHCP) - Part 1","DHCP - A Practical View","DHCP (CPT Activity)","Dynamic Host Configuration Protocol (DHCP) - Part 2","DHCP Operation","Internet Control Message Protocol (ICMPv4)","ICMPv4 (Solved Problem)","Internet Protocol (IPv4) - Part 1","Internet Protocol (IPv4) - Part 2","IPv4 (Solved Problem 1)","IPv4 (Solved Problem 2)","IPv4 (Solved Problem 3)","Time-To-Live (TTL) - CPT Activity","IPv4 (Solved Problem 4)","Fragmentation in IPv4 - Part 1","Fragmentation in IPv4 - Analogy","Fragmentation in IPv4 - Part 2","Fragmentation (Solved Problem 1)","Fragmentation (Solved Problem 2)","Fragmentation (Solved Problem 3)","Fragmentation (Solved Problem 4)","Internet Group Management Protocol (IGMP)","Basics of Routing (Part 1)","Basics of Routing (Part 2)","Static vs. Dynamic Routing","Static Routing (CPT Activity)","Dynamic Routing Protocols","Distance Vector Routing","Distance Vector Routing (Solved Example) - Part 1","Distance Vector Routing (Solved Example) - Part 2","Link Failure in Distance Vector Routing (DVR)","Count-to-infinity Problem in DVR","Split Horizon and Poison Reverse","Distance Vector Routing (Solved Question 1)","Distance Vector Routing (Solved Question 2)","Distance Vector Routing (Solved Question 3)","Distance Vector Routing (Solved Question 4)","Routing Information Protocol (RIP)","RIP Versions","RIP Packet Format","Configuration of RIP (CPT Activity)","Link State Routing (Part 1)","Link State Routing (Part 2)","LSR vs. DVR","Dijkstra’s Algorithm","Link State Routing (Solved Example 1)","Link State Routing (Solved Example 2)","Link State Routing (Solved Question 1)","Link State Routing (Solved Question 2)","Open Shortest Path First (OSPF) - Part 1","Open Shortest Path First (OSPF) - Part 2","Open Shortest Path First (OSPF) - Part 3","Open Shortest Path First (OSPF) - Part 4","OSPF Packet Types","Routing Protocols (Solved Questions)","Border Gateway Protocol (BGP)","Network Address Translation (NAT) - Part 1","Network Address Translation (NAT) - Part 2","IPv6 (Part 1)","IPv6 (Part 2)","IPv6 (Part 3)","IPv6 Address Configuration","EUI-64 Process","Basic IPv6 SLAAC Configuration - CPT Activity","Network Address Translation (Solved Questions)","IPv6 (Solved Questions)","Transport Layer Overview","Port Numbers","Understanding Reliability-Delay Tradeoff","User Datagram Protocol (UDP)","UDP Header Format","UDP (Solved Questions) - Part 1","UDP (Solved Questions) - Part 2","Checksum Calculation in UDP","Transmission Control Protocol (TCP) - Part 1","Transmission Control Protocol (TCP) - Part 2","TCP Header Format - Part 1","TCP Header Format - Part 2","TCP Connection","3-Way Handshaking","TCP Data Transfer","TCP Connection Termination","TCP Sliding Window - Part 1","TCP Sliding Window - Part 2","TCP Sliding Window (Solved Questions)","Congestion","Open-Loop Congestion Control","Closed-Loop Congestion Control","Congestion Control in TCP","Slow Start in TCP","Congestive Avoidance - Additive Increase","Congestive Detection - Multiplicative Decrease","Quality of Service (QoS) - Part 1","Quality of Service (QoS) - Part 2","Techniques to improve QoS - Part 1","Techniques to improve QoS - Part 2","Techniques to improve QoS - Part 3","Application Layer - An Overview","Understanding DNS","Domain Name System (DNS) - Part 1","Domain Name System (DNS) - Part 2","Domain Name System (DNS) - Part 3","DNS - A Practical View","Application Layer Protocols (Solved Questions)","Simple Network Management Protocol (SNMP) - Part 1","Simple Network Management Protocol (SNMP) - Part 2","HTTP and HTTPS","Electronic Mail (E-mail) Protocols","E-mail Protocols (Solved Questions)","Introduction to Network Security","Introduction to Cryptography","Computer Networks - Concluding Remarks"],"m":[9.73,8.93,12.42,10.53,9.92,8.87,13.6,11.95,8.4,7.32,8.33,12.58,7.08,7.9,11.75,16.42,9.22,15.38,10.15,14.18,12.43,13.73,11.95,10.23,14.58,7.0,5.3,4.77,8.37,6.82,7.78,11.03,6.37,9.23,6.68,7.18,6.47,4.27,6.27,4.57,5.98,6.2,4.6,8.13,7.15,7.42,9.52,9.12,5.73,8.95,6.53,6.23,5.02,5.37,3.82,3.55,5.25,7.43,6.35,7.9,10.9,15.35,8.15,5.12,5.32,3.67,3.73,3.7,7.63,12.17,9.38,12.78,13.02,5.42,7.6,6.65,10.72,13.47,14.1,8.05,11.72,5.73,3.18,5.25,4.43,11.22,15.07,8.77,4.22,3.82,9.88,3.82,9.63,6.88,10.77,19.9,9.23,9.72,9.07,9.83,14.38,6.32,8.7,6.9,6.4,4.78,6.52,12.05,5.82,10.03,10.0,12.83,7.53,10.57,13.1,9.67,9.6,6.27,7.83,7.8,6.58,5.02,3.65,4.28,8.77,10.75,3.45,10.63,12.5,11.62,11.87,13.25,7.5,6.48,7.02,6.37,9.03,7.07,9.77,10.53,7.3,7.95,5.4,9.08,8.48,3.02,2.77,5.12,9.03,5.92,15.0,7.97,15.42,10.03,7.0,6.5,10.15,8.98,7.03,11.65,10.13,12.1,6.18,7.92,8.5,12.85,5.42,8.45,7.77,7.3,3.4,8.18,3.4,6.25,10.45,4.05,14.82,7.97,11.43,5.08,6.52,9.77,6.53,3.5,4.22,7.27,9.68,7.55,14.67,16.38,6.1,11.12,10.37,19.23,12.8,14.73,14.5,11.0,10.1,8.67,7.62,9.95,13.2,12.53,11.68,11.83,10.32,7.55,7.13,10.42,8.32,9.17,12.3,10.48,6.32,8.77,7.3,8.03,9.17,8.15,9.37,9.8,11.0,7.23,8.22,8.6,5.77,12.83,6.32,9.25,10.08,12.98,7.88,8.18,6.92,8.43,7.93,13.43,8.65,6.42,10.6,17.12,13.55,13.87,10.4,8.2,13.12,3.85]},"striver":{"t":["Don't watch my A2Z DSA Course","How to setup VS code for DSA and CP | Input / Output split format","C++ Basics in One Shot - Strivers A2Z DSA Course - L1","Time and Space Complexity - Strivers A2Z DSA Course","Solve any Pattern Question - Trick Explained | 22 Patterns in 1 Shot | Strivers A2Z DSA Course","Complete C++ STL in 1 Video | Time Complexity and Notes","Basic Maths for DSA | Euclidean Algorithm | Strivers A2Z DSA Course","Re 1. Introduction to Recursion | Recursion Tree | Stack Space | Strivers A2Z DSA Course","Re 2. Problems on Recursion | Strivers A2Z DSA Course","Re 3. Parameterised and Functional Recursion | Strivers A2Z DSA Course","Re 4. Problems on Functional Recursion | Strivers A2Z DSA Course","Re 5. Multiple Recursion Calls | Problems | Strivers A2Z DSA Course","Hashing | Maps | Time Complexity | Collisions | Division Rule of Hashing | Strivers A2Z DSA Course","Sorting - Part 1 | Selection Sort, Bubble Sort, Insertion Sort | Strivers A2Z DSA Course","Merge Sort | Algorithm | Pseudocode | Dry Run | Code | Strivers A2Z DSA Course","Quick Sort For Beginners | Strivers A2Z DSA Course","Find Second Largest Element in Array | Remove duplicates from Sorted Array | Arrays Intro Video","Rotate Array by K places | Union, Intersection of Sorted Arrays | Move Zeros to End | Arrays Part-2","Find element that appears once | Find missing number | Max Consecutive number of 1's | Arrays Part-3","Longest Subarray with sum K | Brute - Better - Optimal | Generate Subarrays","2 Sum Problem | 2 types of the same problem for Interviews | Brute-Better-Optimal","Sort an array of 0's 1's & 2's | Intuition of Algo 🔥 | C++ Java Python | Brute-Better-Optimal","Majority Element I | Brute-Better-Optimal | Moore's Voting Algorithm | Intuition 🔥|Brute to Optimal","Kadane's Algorithm | Maximum Subarray Sum | Finding and Printing","DP 35. Best Time to Buy and Sell Stock | DP on Stocks 🔥","Rearrange Array Elements by Sign | 2 Varieties of same Problem","Next Permutation - Intuition in Detail 🔥 | Brute to Optimal","Leaders in an Array | Brute - Optimal | Strivers A2Z DSA Course","Longest Consecutive Sequence | Google Interview Question | Brute Better Optimal","Set Matrix Zeroes | O(1) Space Approach | Brute - Better - Optimal","Rotate Matrix/Image by 90 Degrees | Brute - Optimal","Spiral Traversal of a Matrix | Spiral Matrix","Count Subarray sum Equals K | Brute - Better -Optimal","Pascal Triangle | Finding nCr in minimal time","Majority Element II | Brute-Better-Optimal","3 Sum | Brute - Better - Optimal with Codes","4 Sum | Brute - Better - Optimal with Codes","Number of Subarrays with xor K | Brute - Better - Optimal","Merge Overlapping Intervals | Brute, Optimal with Precise TC analysis","Merge Sorted Arrays Without Extra Space | 2 Optimal Solution","Find the Missing and Repeating Number | 4 Approaches 🔥","Count Inversions in an Array | Brute and Optimal","Reverse Pairs | Hard Interview Question","Maximum Product Subarray - Best Intuitive Approach Discussed","BS-1. Binary Search Introduction | Real Life Example | Iterative | Recursive | Overflow Cases","BS-2. Implement Lower Bound and Upper Bound | Search Insert Position | Floor and Ceil","BS-3. First and Last Occurrences in Array | Count occurrences in Array","BS-4. Search Element in Rotated Sorted Array - I","BS-5. Search Element in Rotated Sorted Array II","BS-6. Minimum in Rotated Sorted Array","BS-7. Find out how many times array has been rotated","BS-8. Single Element in Sorted Array","BS-9. Find Peak Element","BS-10. Finding Sqrt of a number using Binary Search","BS-11. Find the Nth root of an Integer","BS-12. Koko Eating Bananas","BS-13. Minimum days to make M bouquets | Binary Search","BS-14. Find the Smallest Divisor Given a Threshold | Binary Search","BS-15. Capacity to Ship Packages within D Days","BS-16. Kth Missing Positive Number | Maths + Binary Search","BS-17. Aggressive Cows | Binary Search Hard","BS-18. Allocate Books or Book Allocation | Hard Binary Search","BS 19. Painter's Partition and Split Array - Largest Sum","BS-20. Minimise Maximum Distance between Gas Stations | 3 Approaches | Heap | Binary Search","BS 21: Median of two Sorted Arrays of Different Sizes | Brute and Better Approach","BS-21. Median of two Sorted Arrays of Different Sizes | Binary Search Approach With Intuition","Bs-22. K-th element of two sorted arrays | Binary Search Approach","BS 23. Row with maximum number of 1s | Binary Search on 2D Arrays","BS-24. Search in a 2D Matrix - I | Binary Search of 2D","BS-25. Search in a 2D Matrix - II | Binary Search on 2D","BS-26. Find Peak Element-II | Binary Search","BS-27. Median in a Row Wise Sorted Matrix","L1. Introduction to Trees | Types of Trees","L2. Binary Tree Representation in C++","L3. Binary Tree Representation in Java","L4. Binary Tree Traversals in Binary Tree | BFS | DFS","L5. Preorder Traversal of Binary Tree | C++ | Java | Code Explanation","L6. Inorder Traversal of Binary Tree | C++ | Java | Code Explanation","L7. Postorder Traversal of Binary Tree | C++ | Java | Code Explanation","L8. Level Order Traversal of Binary Tree | BFS | C++ | Java","L9. Iterative Preorder Traversal in Binary Tree | C++ | Java | Stack","L10. iterative Inorder Traversal in Binary Tree | C++ | Java | Stack","L11. Iterative Postorder Traversal using 2 Stack | C++ | Java | Binary Tree","L12. Iterative Postorder Traversal using 1 Stack | C++ | Java | Binary Trees","L13. Preorder Inorder Postorder Traversals in One Traversal | C++ | Java | Stack | Binary Trees","L14. Maximum Depth in Binary Tree | Height of Binary Tree | C++ | Java","L15. Check for Balanced Binary Tree | C++ | Java","L16. Diameter of Binary Tree","L17. Maximum Path Sum in Binary Tree","L18. Check it two trees are Identical or Not","L19. Zig-Zag or Spiral Traversal in Binary Tree | C++ | Java","L20. Boundary Traversal in Binary Tree | C++ | Java","L21. Vertical Order Traversal of Binary Tree | C++ | Java","L22. Top View of Binary Tree | C++ | Java","L23. Bottom View of Binary Tree | C++ | Java","L24. Right/Left View of Binary Tree | C++ | Java","L25. Check for Symmetrical Binary Trees | C++ | Java","L26. Print Root to Node Path in Binary Tree | C++ | Java","L27. Lowest Common Ancestor in Binary Tree | LCA | C++ | Java","L28. Maximum Width of Binary Tree | C++ | Java","L29. Children Sum Property in Binary Tree | O(N) Approach | C++ | Java","L30. Print all the Nodes at a distance of K in Binary Tree | C++ | Java","L31. Minimum time taken to BURN the Binary Tree from a Node | C++ | Java","L32. Count total Nodes in a COMPLETE Binary Tree | O(Log^2 N) Approach | C++ | Java","L33. Requirements needed to construct a Unique Binary Tree | Theory","L34. Construct a Binary Tree from Preorder and Inorder Traversal | C++ | Java","L35. Construct the Binary Tree from Postorder and Inorder Traversal | C++ | Java","L36. Serialize and De-serialize Binary Tree | C++ | Java","L37. Morris Traversal | Preorder | Inorder | C++ | Java","L38. Flatten a Binary Tree to Linked List | 3 Approaches | C++ | Java","L39. Introduction to Binary Search Tree | BST","L40. Search in a Binary Search Tree | BST | C++ | Java","L41. Ceil in a Binary Search Tree | BST | C++ | Java","L42. Floor in a Binary Search Tree | BST | C++ | Java","L43. Insert a given Node in Binary Search Tree | BST | C++ | Java","L44. Delete a Node in Binary Search Tree | BST | C++ | Java","L45. K-th Smallest/Largest Element in BST","L46. Check if a tree is a BST or BT | Validate a BST","L47. LCA in Binary Search Tree","L48. Construct a BST from a preorder traversal | 3 Methods","L49. Inorder Successor/Predecessor in BST | 3 Methods","L50. Binary Search Tree Iterator | BST | O(H) Space","L51. Two Sum In BST | Check if there exists a pair with Sum K","L52. Recover BST | Correct BST with two nodes swapped","L53. Largest BST in Binary Tree","G-1. Introduction to Graph | Types | Different Conventions Used","G-2. Graph Representation in C++ | Two Ways to Represent","G-3. Graph Representation in Java | Two Ways to Represent","G-4. What are Connected Components ?","G-5. Breadth-First Search (BFS) | C++ and Java | Traversal Technique in Graphs","G-6. Depth-First Search (DFS) | C++ and Java | Traversal Technique in Graphs","G-7. Number of Provinces | C++ | Java | Connected Components","G-8. Number of Islands | Number of Connected Components in Matrix | C++ | Java","G-9. Flood Fill Algorithm | C++ | Java","G-10. Rotten Oranges | C++ | Java","G-11. Detect a Cycle in an Undirected Graph using BFS | C++ | Java","G-12. Detect a Cycle in an Undirected Graph using DFS | C++ | Java","G-13. Distance of nearest cell having 1 | 0/1 Matrix | C++ | Java","G-14. Surrounded Regions | Replace O's with X's | C++ | Java","G-15. Number of Enclaves | Multi-source BFS | C++ | Java","G-16. Number of Distinct Islands | Constructive Thinking + DFS | C++ | Java","G-17. Bipartite Graph | BFS | C++ | Java","G-18. Bipartite Graph | DFS | C++ | Java","G-19. Detect cycle in a directed graph using DFS | Java | C++","G-20. Find Eventual Safe States - DFS","G-21. Topological Sort Algorithm | DFS","G-22. Kahn's Algorithm | Topological Sort Algorithm | BFS","G-23. Detect a Cycle in Directed Graph | Topological Sort | Kahn's Algorithm | BFS","G-24. Course Schedule I and II | Pre-requisite Tasks | Topological Sort","G-25. Find Eventual Safe States - BFS - Topological Sort","G-26. Alien Dictionary - Topological Sort","G-27. Shortest Path in Directed Acyclic Graph - Topological Sort","G-28. Shortest Path in Undirected Graph with Unit Weights","G-29. Word Ladder - I | Shortest Paths","G-30. Word Ladder - 2 | Shortest Paths","G-31. Word Ladder - 2 | Optimised Approach for Leetcode","G-32. Dijkstra's Algorithm - Using Priority Queue - C++ and Java - Part 1","G-33. Dijkstra's Algorithm - Using Set - Part 2","G-34. Dijkstra's Algorithm - Why PQ and not Q, Intuition, Time Complexity Derivation - Part 3","G-35. Print Shortest Path - Dijkstra's Algorithm","G-36. Shortest Distance in a Binary Maze","G-37. Path With Minimum Effort","G-38. Cheapest Flights Within K Stops","G-39. Minimum Multiplications to Reach End","G-40. Number of Ways to Arrive at Destination","G-41. Bellman Ford Algorithm","G-42. Floyd Warshall Algorithm","G-43. Find the City With the Smallest Number of Neighbours at a Threshold Distance","G-44. Minimum Spanning Tree - Theory","G-45. Prim's Algorithm - Minimum Spanning Tree - C++ and Java","G-46. Disjoint Set | Union by Rank | Union by Size | Path Compression","G-47. Kruskal's Algorithm - Minimum Spanning Tree - C++ and Java","G-48. Number of Provinces - Disjoint Set","G-49. Number of Operations to Make Network Connected - DSU","G-50. Accounts Merge - DSU","G-51. Number of Islands - II - Online Queries - DSU","G-52. Making a Large Island - DSU","G-53. Most Stones Removed with Same Row or Column - DSU","G-54. Strongly Connected Components - Kosaraju's Algorithm","G-55. Bridges in Graph - Using Tarjan's Algorithm of time in and low time","G-56. Articulation Point in Graph","DP 1. Introduction to Dynamic Programming | Memoization | Tabulation | Space Optimization Techniques","DP 2. Climbing Stairs | Learn How to Write 1D Recurrence Relations","DP 3. Frog Jump | Dynamic Programming | Learn to write 1D DP","DP 4. Frog Jump with K Distance | Lecture 3 Follow Up Question","DP 5. Maximum Sum of Non-Adjacent Elements | House Robber | 1-D | DP on Subsequences","DP 6. House Robber 2 | 1D DP | DP on Subsequences","DP 7. Ninja's Training | MUST WATCH for 2D CONCEPTS 🔥 | Vacation | Atcoder | 2D DP |","DP 8. Grid Unique Paths | Learn Everything about DP on Grids | ALL TECHNIQUES 🔥","DP 9. Unique Paths 2 | DP on Grid with Maze Obstacles","DP 10. Minimum Path Sum in Grid | Asked to me In Microsoft Internship Interview | DP on GRIDS","DP 11. Triangle | Fixed Starting Point and Variable Ending Point | DP on GRIDS","DP 12. Minimum/Maximum Falling Path Sum | Variable Starting and Ending Points | DP on Grids","DP 13. Cherry Pickup II | 3D DP Made Easy | DP On Grids","DP 14. Subset Sum Equals to Target | Identify DP on Subsequences and Ways to Solve them","DP 15. Partition Equal Subset Sum | DP on Subsequences","Dp 16. Partition A Set Into Two Subsets With Minimum Absolute Sum Difference | DP on Subsequences","DP 17. Counts Subsets with Sum K | Dp on Subsequences","DP 18. Count Partitions With Given Difference | Dp on Subsequences","DP 19. 0/1 Knapsack | Recursion to Single Array Space Optimised Approach | DP on Subsequences","DP 20. Minimum Coins | DP on Subsequences | Infinite Supplies Pattern","DP 21. Target Sum | DP on Subsequences","DP 22. Coin Change 2 | Infinite Supply Problems | DP on Subsequences","DP 23. Unbounded Knapsack | 1-D Array Space Optimised Approach","DP 24. Rod Cutting Problem | 1D Array Space Optimised Approach","Dp 25. Longest Common Subsequence | Top Down | Bottom-Up | Space Optimised | DP on Strings","DP 26. Print Longest Common Subsequence | Dp on Strings","DP 27. Longest Common Substring | DP on Strings 🔥","DP 28. Longest Palindromic Subsequence","DP 29. Minimum Insertions to Make String Palindrome","DP 30. Minimum Insertions/Deletions to Convert String A to String B","DP 31. Shortest Common Supersequence | DP on Strings","DP 32. Distinct Subsequences | 1D Array Optimisation Technique 🔥","DP 33. Edit Distance | Recursive to 1D Array Optimised Solution 🔥","DP 34. Wildcard Matching | Recursive to 1D Array Optimised Solution 🔥","DP 36. Buy and Sell Stock - II | Recursion to Space Optimisation","DP 37. Buy and Sell Stocks III | Recursion to Space Optimisation","DP 38. Buy and Stock Sell IV | Recursion to Space Optimisation","DP 39. Buy and Sell Stocks With Cooldown | Recursion to Space Optimisation","DP 40. Buy and Sell Stocks With Transaction Fee | Recursion to Space Optimisation","DP 41. Longest Increasing Subsequence | Memoization","DP 42. Printing Longest Increasing Subsequence | Tabulation | Algorithm","DP 43. Longest Increasing Subsequence | Binary Search | Intuition","DP 44. Largest Divisible Subset | Longest Increasing Subsequence","DP 45. Longest String Chain | Longest Increasing Subsequence | LIS","DP 46. Longest Bitonic Subsequence | LIS","DP 47. Number of Longest Increasing Subsequences","DP 48. Matrix Chain Multiplication | MCM | Partition DP Starts 🔥","DP 49. Matrix Chain Multiplication | Bottom-Up | Tabulation","DP 50. Minimum Cost to Cut the Stick","DP 51. Burst Balloons | Partition DP | Interactive G-Meet Session Update","DP 52. Evaluate Boolean Expression to True | Partition DP","DP 53. Palindrome Partitioning - II | Front Partition 🔥","DP 54. Partition Array for Maximum Sum | Front Partition 🔥","DP 55. Maximum Rectangle Area with all 1's | DP on Rectangles","DP 56. Count Square Submatrices with All Ones | DP on Rectangles 🔥","L1. Introduction to LinkedList | Traversal | Length | Search an Element","L2. Deletion and Insertion in LL | 8 Problems","L3. Introduction to Doubly LinkedList | Insertions and Deletions","L4. Reverse a DLL | Multiple Approaches","L5. Add 2 numbers in LinkedList | Dummy Node Approach","L6. Odd Even Linked List | Multiple Approaches","L7. Sort a LinkedList of 0's, 1's and 2's | Multiple Approaches","L8. Remove Nth Node from the end of the LinkedList | Multiple Approaches","L9. Reverse a LinkedList | Iterative and Recursive","L10. Check if a LinkedList is Palindrome or Not | Multiple Approaches","L11. Add 1 to a number represented by LinkedList","L12. Find the intersection point of Y LinkedList","L13. Find the middle element of the LinkedList | Multiple Approaches","L14. Detect a loop or cycle in LinkedList | With proof and Intuition","L15. Find the length of the Loop in LinkedList","L16. Delete the middle node of the LinkedList","L17. Find the starting point of the Loop/Cycle in LinkedList | Multiple Approaches","L18. Delete all occurrences of a Key in DLL","L19. Find all Pairs with given Sum in DLL","L20. Remove duplicates from sorted DLL","L21. Reverse Nodes in K Group Size of LinkedList","L22. Rotate a LinkedList","L23. Merge two sorted Linked Lists","L24. Flattening a LinkedList | Multiple Approaches with Dry Run","L25. Merge K Sorted Lists | Multiple Approaches","L26. Sort a Linked List | Merge Sort and Brute Force","L27. Clone a LinkedList with Next and Random Pointers | Copy List with Random Pointers","L28. Design a Browser History | LinkedList Implementation","L2. Print all Divisors of a Number | Maths Playlist","L3. Check if a Number if Prime or not | Maths Playlist","L4. Print all prime factors of a Number | Maths Playlist","L5. Power Exponentiation | Maths Playlist","L6. Sieve of Eratosthenes | Maths Playlist","L7. Count Prime in a range L-R | Maths Playlist","L8. Smallest Prime Factor (SPF) | Prime Factorisation | Query Based Problem | Maths Playlist","L1. Introduction to Sliding Window and 2 Pointers | Templates | Patterns","L2. Maximum Points You Can Obtain from Cards | 2 Pointers and Sliding Window Playlist","L3. Longest Substring Without Repeating Characters | 2 Pointers and Sliding Window Playlist","L4. Max Consecutive Ones III | 2 Pointers and Sliding Window Playlist","L5. Fruit Into Baskets | 2 Pointers and Sliding Window Playlist","L6. Longest Substring With At Most K Distinct Characters | 2 Pointers and Sliding Window Playlist","L7. Number of Substrings Containing All Three Characters | 2 Pointers and Sliding Window Playlist","L8. Longest Repeating Character Replacement | 2 Pointers and Sliding Window Playlist","L9. Binary Subarrays With Sum | 2 Pointers and Sliding Window Playlist","L10. Count number of Nice subarrays | 2 Pointers and Sliding Window Playlist","L11. Subarray with k different integers | 2 Pointers and Sliding Window Playlist","L12. Minimum Window Substring | 2 Pointers and Sliding Window Playlist","L1. Assign Cookies | Greedy Algorithm Playlist","L3. Shortest Job First (or SJF) CPU Scheduling","L2. Lemonade Change | Greedy Algorithm Playlist","L4. Jump Game - I | Greedy Algorithm Playlist","L5. Jump Game - II | Greedy Algorithm Playlist","L6. Job Sequencing Problem | Greedy Algorithm Playlist","L7. N Meeting in One Room | Greedy Algorithms Playlist","L8. Non Overlapping Intervals | Greedy Algorithms Playlist","L9. Insert Intervals | Greedy Algorithms Playlist","L10. Minimum number of platforms required in a railway station","L11. Valid Parenthesis String | Multiple Approaches","L13. Fractional Knapsack Algorithm","L12. Candy | Slope Approach Intuition Based","L1. Introduction to Stack and Queue | Implementation using Data Structures","L2. Check for Balanced Parentheses | Stack and Queue","L3. Prefix, Infix, and Postfix Conversion | Stack and Queue Playlist","L4. Implement Min Stack | Stack and Queue Playlist","L5. Next Greater Element | Stack and Queue Playlist","L6. Next Greater Element - II | Stack and Queue Playlist","L7. Previous Smaller Element | Stack and Queue Playlist","L8. Trapping Rainwater | 2 Approaches | Stack and Queue Playlist","L9. Sum of Subarray Minimum | Stack and Queue Playlist","L10. Sum of subarray ranges | Stack and Queue Playlist","L11. Aestroid Collisions | Stack and Queue Playlist","L12. Largest Rectangle in Histogram | Stack and Queue Playlist","L13. Maximal Rectangle | Stack and Queue Playlist","L14. Remove K Digits | Stack and Queue Playlist","L15. Stock Span Problem | Stack and Queue Playlist","L16. Sliding Window Maximum | Stack and Queue Playlist","L17. The Celebrity Problem | Stack and Queue Playlist","L18. Implement LRU Cache","Implement LFU cache in C++/Java | Leetcode(Hard)"],"m":[8.4,8.85,86.45,35.27,82.1,67.62,63.33,22.77,22.07,18.23,19.8,16.75,60.1,43.73,49.72,35.28,43.43,73.28,38.0,41.7,18.33,25.12,18.22,20.15,9.18,21.62,28.25,11.88,23.18,30.12,17.78,16.55,24.15,26.75,26.97,38.42,28.78,24.92,22.58,32.78,42.4,24.28,32.43,20.45,33.45,32.43,25.47,16.63,12.73,17.13,5.02,22.27,32.88,17.18,20.73,21.07,26.02,16.0,20.6,22.87,26.73,27.48,11.33,59.2,15.98,35.0,11.88,10.3,15.7,15.48,20.03,23.22,9.83,4.72,4.2,9.98,7.48,7.12,5.52,8.95,6.83,11.23,4.15,12.55,10.95,8.08,12.5,13.78,17.83,4.3,8.35,9.78,18.88,10.5,13.22,13.47,9.33,11.0,14.15,22.68,16.22,17.7,18.4,16.22,8.68,18.87,19.77,17.3,23.83,21.85,8.9,6.55,5.6,5.0,8.3,15.8,8.45,9.65,8.1,16.53,10.78,14.0,15.1,15.93,17.45,13.72,16.07,13.22,7.12,19.65,20.27,15.48,25.07,20.57,22.5,20.32,19.17,20.35,23.28,15.57,18.03,18.48,14.9,17.37,23.72,13.5,13.83,6.28,11.53,16.95,20.9,26.6,16.53,28.12,25.7,23.67,22.7,12.48,14.5,19.33,23.7,24.5,23.93,19.52,24.1,27.72,30.22,12.93,7.98,19.17,42.25,13.18,8.05,14.8,22.02,25.53,26.27,23.85,22.73,23.42,22.0,33.85,13.28,38.83,17.58,32.38,9.83,52.3,48.48,12.98,23.78,34.65,42.63,43.38,38.82,9.72,29.83,36.95,18.0,41.32,34.25,9.07,22.28,22.9,22.9,47.15,16.92,14.02,9.63,12.0,7.5,26.73,40.25,37.65,43.87,35.57,31.83,12.4,15.35,7.33,24.58,25.95,16.45,14.65,16.95,13.87,20.77,53.68,9.13,30.03,34.0,34.92,23.28,21.65,11.07,15.98,45.28,56.5,64.12,18.5,14.8,24.08,23.38,16.38,32.7,20.03,25.47,32.08,14.62,20.43,14.02,16.6,22.7,11.22,14.23,12.88,24.52,12.17,18.92,32.97,30.03,22.18,33.0,14.63,9.17,7.17,18.88,12.65,18.45,16.65,16.95,36.92,11.22,23.15,29.97,30.03,21.53,19.67,25.35,20.45,4.9,20.82,27.1,10.85,7.33,9.0,10.88,16.75,16.12,13.2,8.77,13.27,18.17,26.15,18.68,30.17,65.1,12.47,50.78,20.92,18.42,15.68,8.18,28.97,23.58,10.57,17.48,31.7,12.2,15.48,19.35,19.97,16.28,24.93,17.73]},"adc_ef":{"t":["Communication system (Block diagram, Basics, Working, Details & Signal Propagation) Explained","Classification of Communication System (Simplex, Half Duplex & Full Duplex) Explained","Advantages of Frequency Domain Analysis over Time Domain Analysis in Communication Engineering","Necessity of Modulation or Needs of Modulation in Analog Communication by Engineering Funda","Baseband Signals & Passband Signals (Basics, Definition, Frequency Response & Examples) Explained","Classification of Modulation Techniques in Communication Engineering by Engineering Funda","Amplitude Modulation (Definition, Basics, Derivation, Frequency Response & Waveforms) Explained","Importance of Modulation Index in Amplitude Modulation in Analog Communication by Engineering Funda","AM signal Transmitted Power | Amplitude Modulation Efficiency | Redundancy of Amplitude Modulation","Multiple Tone Amplitude Modulation (Definition, Basics, Derivation & Frequency Response) Explained","Square Law Modulator (Basics, Working, Block Diagram & Circuit) Explained | AM Modulator","Switching Modulator (Basics, Working, Derivation, Block Diagram & Circuit) Explained | AM Generator","Square Law Detector (Basics, Derivation, Working, Block Diagram & Circuit) Explained | AM detection","Envelope Detector (Basics, Derivation, Working, Block Diagram & Circuit) Explained | AM detection","Synchronous AM Detection (Basics, Derivation, Working, Block Diagram & Circuit) Explained","Comparison of Synchronous detection and Envelope detection in communication engineering","Examples on Amplitude Modulation in Analog Communication by Engineering Funda","AM examples on Multi tone AM signals in Communication Engineering by Engineering Funda","AM examples on Transmitted Power and AM efficiency in Communication Engineering by Engineering Funda","Double Sideband Suppressed Carrier DSB-SC (Basics, Working, Circuit, Waveform & Importance) Explained","Ring Modulator for DSB-SC Generation (Basics, Working, Circuit, Waveform & Importance) Explained","Balanced Modulator by FET for DSB-SC Generation (Basics, Working, Circuit, Waveform & Importance)","Balanced Modulator using AM Modulator for DSBSC Generation (Basics, Working, Circuit & Waveform)","Balanced Modulator using Non Linear Device for DSB-SC Generation in Communication Engineering","Coherent Detection of DSB-SC or DSB-SC Detection (Basics, Working, Block Diagram & Importance)","Costas Loop Receiver (Basics, Block Diagram, Working, Derivation & Advantages) Explained","Example based on DSB-SC signal in Analog Communication by Engineering Funda","Single Sideband Suppressed Carrier SSB-SC (Basics, Block Diagram, Working, Waveform & Importance)","Drawbacks and Solution of SSB-SC Single Sideband Suppressed Carrier in Analog Communication","Two Stage SSB-SC Modulator | Basics, Working, Circuit & Importance | Analog Communication","SSB-SC Modulation by Filter Method (Basics, Working, Circuit, Block Diagram & Importance) Explained","SSB-SC Generation by Phase Shift Method (Basics, Working, Circuit, Block Diagram & Importance)","Comparison of Filter Method and Phase Shift Method in SSB-SC Generation in Analog Engineering","SSB-SC Demodulation (Basics, Derivation, Circuit, Working, Block Diagram & Importance) Explained","Example on SSB-SC Single SideBand Suppressed Carrier in Analog Communication by Engineering Funda","Vestigial Sideband VSB (Basics, Working, Waveform, Circuit, Importance & Modulator) Explained","VSB Demodulation | VSB Detection (Basics, Derivation, Working, Block Diagram & Importance) Explained","VSB Filter Designing | Vestigial Sideband Demodulation | VSB Filter | Basics of VSB","Comparison of DSB-FC, DSB-SC, SSB-SC and VSB in Communication Engineering by Engineering Funda","1 AM Examples | Amplitude Modulation GATE examples in Analog Communication by Engineering Funda","2 AM Examples | Amplitude Modulation GATE examples in Analog Communication by Engineering Funda","3 AM Examples | Amplitude Modulation GATE examples in Analog Communication by Engineering Funda","4 AM Examples | Amplitude Modulation GATE examples in Analog Communication by Engineering Funda","5 AM Examples | Amplitude Modulation GATE examples in Analog Communication by Engineering Funda","6 AM Examples | Amplitude Modulation GATE examples in Analog Communication by Engineering Funda","7 AM Examples | Amplitude Modulation GATE examples in Analog Communication by Engineering Funda","8 AM Examples | Amplitude Modulation GATE examples in Analog Communication by Engineering Funda","Angle Modulation (Basics, Types, Advantages & Applications) Explained in Analog Communication","Frequency Modulation FM (Definition, Basics, Formula, Waveforms & Modulator) Explained","Phase Modulation PM (Definition, Basics, Formula, Waveforms & Modulator) Explained","Frequency Deviation and Modulation Index of Frequency Modulation FM in Analog Communication","Spectral Components for Angle Modulation | Frequency Modulation | Phase Modulation","Bandwidth requirements in Angle modulation as per Carson's rule | Carson's rule for Angle Modulation","Average Power Requirements for Angle Modulation | Frequency Modulation | Phase Modulation","Narrow Band Frequency Modulation NBFM (Basics, Derivation, Bandwidth, Formula & Importance)","NBFM generation (Basics, Working, Equation & Block Diagram) Explained in Analog Communication","NBPM Generation (Basics, Working, Equation & Block Diagram) Explained in Analog Communication","Performance comparison of NBFM and WBFM in Communication Engineering by Engineering Funda","FM Generation by Direct Method (Basics, Block Diagram, Circuit & Working) Explained","FM Generation by Indirect Method of Armstrong (Basics, Block Diagram, Circuit & Working) Explained","FM Demodulation and FM Demodulation classification in Analog Communication by Engineering Funda","FM Demodulation | Frequency Discrimination by Simple Slope Detector | Analog Communication","FM Demodulation | Frequency Discrimination by Balanced Slope Detector | Analog Communication","Foster Seeley Phase Discrimination Method for FM Demodulation in Communication Engineering","Ratio Detector with Phase Discrimination for FM Demodulation | Basics & Working of Ratio Detector","FM Demodulation by Zero Crossing Detector (Basics, Block Diagram, Working & Waveforms) Explained","FM Demodulation by Phase Lock Loop (Basics, Block Diagram, Working & Advantages) Explained","Frequency Modulation Examples | GATE FM Examples in Analog Communication by Engineering Funda","Frequency Modulation Examples | GATE FM Examples in Analog Communication by Engineering Funda","Frequency Modulation Examples | GATE FM Examples in Analog Communication by Engineering Funda","Frequency Modulation Examples | GATE FM Examples in Analog Communication by Engineering Funda","Frequency Modulation Examples | GATE FM Examples in Analog Communication by Engineering Funda","Angle Modulation Examples | FM GATE Examples in Communication Engineering by Engineering Funda","Angle Modulation Examples | FM GATE Examples in Communication Engineering by Engineering Funda","Phase Lock Loop (Basics, Need, Block Diagram, Modes, Working & Advantages) Explained","Sources of Noise in Communication Systems | Natural Sources | Man-made Sources | Fundamental Sources","Classification of Noise in Communication System | Thermal Noise, Partition Noise, Shot Noise, etc.","Signal to Noise Ratio SNR (Basics, Definition, Formula, Calculation & Units) Explained","Noise Figure (Basics, Definition, Formula, Calculation & Units) Explained in Analog Communication","Noise Temperature (Basics, Definition, Formula, Calculation & Units) Explained","Equivalent Noise Figure and Noise Temperature in Cascaded system in Analog Communication","Examples on Thermal Noise in Analog Communication by Engineering Funda","Examples on SNR, Noise Figure & Noise Temperature in Analog Communication by Engineering Funda","Examples on SNR, Noise Figure & Noise Temperature in Analog Communication by Engineering Funda","Examples on SNR, Noise Figure, Noise Temperature for Cascaded Communication system","Characteristics of Receiver & Parameters of Receiver (Selectivity, Sensitivity & Fidelity) Explained","Tuned Radio Frequency Receiver (Basics, Block Diagram, Working, Advantages & Disadvantage) Explained","Super Heterodyne Receiver (Basics, Working, Block Diagram, Image Frequency, Pros & Cons) Explained","Parameters of Super Heterodyne Receiver (Sensitivity, Selectivity, RF Amplifier & IF Frequency)","Selection of Local Oscillator Frequency in Super Heterodyne Receiver by Engineering Funda","Performance Comparison of AM Receiver and FM Receiver | Parameters of AM Receiver and FM Receiver","Local Oscillator Frequency Range & Frequency Selection in Analog Communication by Engineering Funda","Examples of Super Heterodyne Receiver | GATE Solved Examples of Super Heterodyne Receiver","SNR of Baseband System | Effect of noise on Baseband system | SNR Derivation of Baseband system","SNR of conventional AM system | Effect of Noise on Conventional AM system at Receiver","SNR of DSBSC system | Effect of noise on DSBSC receiver system | Analog Communication","SNR of SSBSC system | Effect of noise on SSBSC receiver system | Analog Communication","How to Access all the Courses of Engineering Funda?","Block Diagram of Digital Communication System | Objectives of Digital Communication System","Advantages and Disadvantages of digital communication system with detailed explanation","Scrambling (Basics, Needs, Importance, Working, Process & Example) Explained | Digital Communication","Example of Scrambling | Basics of Scrambling | Digital Communication | Engineering Funda","Regenerative Repeater (Basics, Objectives, Working, Block Diagram & Parameters) Explained","Eye Diagram (Basics, Example, Interpretation, Importance & Eye Pattern) Explained","Attenuation of Signal | Basics & Reasons of Attenuation | Significance & Example of Decibels dB","Bit Rate and Baud Rate | Relation between Bit Rate and Baud Rate | Examples of Bit Rate & Baud Rate","Amplitude Shift Keying ASK (Basics, Definition, Waveform, Bandwidth, Modulation and Demodulation)","Example of ASK Amplitude Shift Keying | Digital Communication | Engineering Funda","Frequency Shift Keying FSK (definition, waveform, multi level FSK, Bandwidth & Modulation) Explained","Examples on FSK Frequency Shift Keying | Digital Communication | Engineering Funda","Phase Shift Keying PSK (Definition, waveform, Bandwidth, Multi-level PSK, Modulation & Demodulation)","Differential Phase Shift Keying DPSK (Definition, Waveform, DPSK transmitter & DPSK receiver)","QPSK Quadrature Phase Shift Keying (Basics, Modulator, Waveforms, Demodulator & Applications)","BPSK Binary Phase Shift Keying | BPSK Transmitter | Constellation Diagram of BPSK | BPSK Signals","M Array Frequency Shift Keying MFSK (Basics, Signals, Bits Calculation, Example & Application)","QAM Quadrature Amplitude Modulation | QAM Transmitter | QAM Receiver | Constellation Diagram of QAM","Comparison of QAM and PSK | Parameters of Quadrature Amplitude Modulation and Phase Shift Keying","Sampling Theory | Nyquist Rate | Nyquist Interval | Basics, Types & Waveforms of Sampling Theory","Aliasing or Effect of Under Sampling | Generation of Aliasing | Effect and Solution of Aliasing","Examples of Nyquist rate and Sampling Theory in Digital Communication by Engineering Funda","Instantaneous Sampling or Ideal Sampling or Impulse Sampling in Digital Communication","Natural Sampling (Basics, Circuit, Working, Waveforms, Response & Derivation) Explained","Flat Top Sampling or PAM - Pulse Amplitude Modulation in Digital Communication by Engineering Funda","Performance of Sampling Techniques | Impulse Sampling | Natural Sampling | Flap Top Sampling","PWM - Pulse Width Modulation (Basics, Circuit, Working, & Waveforms) Explained","PPM - Pulse Position Modulation (Basics, Circuit, Working, Waveforms, Pros & Cons) Explained","Performance Comparison of PAM, PWM and PPM in Digital Communication by Engineering Funda","Quantization (Basics, Working Principle, Waveforms, Quantization Error & Quantization Noise)","Parameters of Quantization (Quantization Noise, Quantization Error, Bit Depth & Step Size) Explained","Dynamic Range of Quantization | Derivation of Dynamic Range of Quantization | Digital Communication","SNR of Quantization | Waveforms of Quantization | Derivation of SNR in Quantization | Quantization","Uniform Quantization | Midtread Quantization | Midriser Quantization | Uniform Quantization Error","Examples of Quantization & Calculation of Parameters based on Quantization in Digital Communication","Pulse Code Modulation PCM (Basics, Block Diagram, Process, Sampling & Quantization) Explained","PCM Receiver (Basics, Block Diagram, Working, Waveforms & Importance) Explained","Quantization Noise and SQNR for Sinusoidal and Nonsinusoidal signal in Digital Communication","PCM Examples | Pulse Code Modulation Solved Problems | Digital Communication | Engineering Funda","PCM Examples | Pulse Code Modulation Solved Problems | Digital Communication | Engineering Funda","PCM Examples | Pulse Code Modulation Solved Problems | Digital Communication | Engineering Funda","Non-uniform Quantization | Basics, Importance & Calculation | Uniform Vs Non-Uniform Quantization","Companding (Basics, Block Diagram, Working, Characteristics & Importance) Explained","μ law Companding in Non-uniform Quantization | Basics, Formula & Importance | Digital Communication","A Law Companding in Non-uniform Quantization | Basics, Formula & Importance | Digital Communication","Data rate of PCM in India and USA | Calculation of Data Rate for PCM | Digital Communication","Differential Pulse Code Modulation DPCM | Basics & Advantages of DPCM | DPCM Vs PCM","DPCM Encoder & DPCM Decoder | DPCM Transmitter | DPCM Receiver | Differential Pulse Code Modulation","Example of DPCM | Calculation of DPCM parameters | DPCM | Differential Pulse Code Modulation","Example Based on DPCM using Mid-riser Quantizer in Digital Communication by Engineering Funda","SQNR of DPCM | Derivation of SQNR for DPCM | Designing of DPCM | Basics of DPCM | Engineering Funda","Delta Modulation (Basics, Block Diagram, Working, Waveforms, Applications, Pros & Cons) Explained","Delta Modulation Receiver (Basics, Block Diagram, Working & Waveforms) Explained","Issues with Delta Modulation | Slope Overload Distortion | Granular Noise | Digital Communication","SQNR of Delta Modulation | Designing of Delta Modulation System| SQNR Derivation of Delta Modulation","Examples of Delta Modulation | Solved Problems of Delta Modulation | Digital Communication","Examples of Delta Modulation | Solved Problems of Delta Modulation | Digital Communication","Adaptive Delta Modulation (Basics, Working, Block Diagram, Waveforms & Advantages) Explained","Time Division Multiplexing TDM (Basics, Block Diagram, Working, Waveforms & Advantages) Explained","Examples of Time Division Multiplexing TDM | Digital Communication | Engineering Funda","Examples of T1 System | PCM-TDM system | Time Division Multiplexing TDM | Digital Communication","Examples of Time Division Multiplexing TDM | Digital Communication | Engineering Funda","Line Coding (Characteristics, Basics, Importance & Waveforms) Explained in Digital Communication","Pulse Shaping Techniques (Unipolar, Polar & Bipolar) in Digital Communication by Engineering Funda","Basic Pulses (NRZ, RZ & Manchester) | Line Coding | Digital Communication | Engineering Funda","Line Coding Techniques | RZ, NRZ, Unipolar, Polar, Bipolar & Manchester | Digital Communication","PSD of NRZ Unipolar Line Coding Scheme in Digital Communication by Engineering Funda","PSD of NRZ Polar Line Coding Scheme in Digital Communication by Engineering Funda","PSD of NRZ Bipolar Line Coding Scheme in Digital Communication by Engineering Funda","PSD of Manchester Polar Line Coding Scheme in Digital Communication by Engineering Funda","Comparison of Unipolar, Polar, Bipolar and Manchester Line Coding Scheme in Digital Communication","Example on Pulse Shaping in Digital Communication by Engineering Funda","Information (Basics, Definition, Uncertainty & Property) Explained in Digital Communication","Examples of Information in Digital Communication by Engineering Funda","Entropy (Basics, Definition, Calculation & Properties) Explained in Digital Communication","Entropy | Entropy source efficiency | Redundancy | Information rate | Examples of Entropy","1 Shannon Fano Encoding (Algorithm, Procedure & Example) Explained in Digital Communication","2 Shannon Fano Encoding (Algorithm, Procedure & Example) Explained in Digital Communication","3 Shannon Fano Encoding with Ambiguity (Algorithm, Procedure & Example) Explained","Huffman Coding (Basics, Algorithm, Procedure & Example) Explained in Digital Communication","Huffman Coding with Ternary Codes (Basics, Algorithm, Procedure & Example) Explained","Huffman Coding with Quaternary Codes (Basics, Algorithm, Procedure & Example) Explained","Lempel Ziv Coding (Basics, Algorithm, Procedure & Example) Explained in Digital Communication","Lempel Ziv Coding (Basics, Algorithm, Procedure & Example) Explained in Digital Communication","Channel Capacity by Shannon-Hartley | Basics, Proof & Maximum Bandwidth Condition","Example on Channel Capacity by Shannon-Hartley in Digital Communication by Engineering Funda","Probability | Probability basics | Random Variables | Probability Example | Types of Probabilities","Mean, Variance & Standard Deviation in Random Variable in Digital Communication by Engineering Funda","Example of Mean, Variance & Standard Deviation in Random Variable in Digital Communication","Cumulative Distribution Function CDF & Probability Density Function PDF in Random Variable","Examples of CDF and PDF in Random Variable in Digital Communication by Engineering Funda","Examples of CDF and PDF in Random Variable in Digital Communication by Engineering Funda","Examples of CDF and PDF in Random Variable in Digital Communication by Engineering Funda","Block Code (Basics, Parameters, Examples & Identification) Explained in Digital Communication","Block Codes for single parity check codes (Definition, Basics, Example & Decoding) Explained","Block Codes for product Codes (Basics, Example, Decoding & Identification) Explained","Block Codes for Repetition Codes (Basics, Example, Decoding & Identification) Explained","Hamming Code: Basics, Parity Bits, and Example","Hamming Code Generation: Basics, Parity Bits, and Example","Hamming Code Detection: Basics, Error Detection and Error Correction","Linear Block Code (Basics, Properties, Example, Decoding & Identification) Explained","Generator Matrix to generate code words in Linear Block Code with example in Digital Communication","Systematic Generator Matrix and Conversion of Non Systematic generator Matrix into Systematic Matrix","Parity Check Matrix in Linear Block Code with Example in Digital Communication by Engineering Funda","Error Syndromes & Error Correction in Linear Block Code in Digital Communication","Error Detection & Error Correction Capability of Linear Block Code in Digital Communication","Complete Example of Linear Block Code in Digital Communication by Engineering Funda","Cyclic Code (Basics, Properties & Example) Explained in Digital Communication by Engineering Funda","Cyclic Code for Non Systematic Codeword with Example in Digital Communication by Engineering Funda","Cyclic Code for Systematic Codeword with Example in Digital Communication by Engineering Funda","Generator Matrix of Cyclic Code with Example in Digital Communication by Engineering Funda","Cyclic Encoder Designing with Example in Digital Communication by Engineering Funda","Convolutional Codes (Basics, Designing & Parameters) Explained in Digital Communication","Convolutional Codes States and Code tree in Digital Communication by Engineering Funda","Code trellis and State Diagram of Convolutional Codes in Digital Communication by Engineering Funda","Viterbi Algorithm (Basics, Process & Example) Explained in Digital Communication","Spread Spectrum (Basics, Block Diagram, Working, Need & Types) Explained in Digital Communication","Frequency Hopping Spread Spectrum FHSS (Block Diagram, Working, Performance, Hoping & Applications)","Direct Sequence Spread Spectrum DSSS (Basics, Block Diagram, Working, Waveforms & Applications)","How to Access all the Courses of Engineering Funda?"],"m":[12.75,8.55,16.45,13.85,8.73,13.42,18.0,8.6,12.63,13.55,13.85,18.57,11.25,15.07,6.45,6.62,16.58,16.48,13.85,13.83,20.05,11.68,6.1,8.97,9.52,13.45,8.03,13.28,11.78,12.43,12.55,6.93,9.15,6.65,10.18,15.7,11.97,11.4,6.6,12.45,6.63,14.9,6.18,7.82,9.15,7.32,10.75,11.17,16.08,16.78,11.52,11.3,10.57,11.55,11.62,13.4,10.42,8.3,12.37,17.75,8.13,14.32,11.05,19.33,6.15,10.2,5.85,9.1,10.13,10.88,10.2,8.35,10.47,12.18,13.55,5.7,13.35,5.65,4.92,4.97,8.07,11.08,8.78,10.78,10.53,6.53,11.22,14.95,13.92,10.05,3.83,7.42,14.73,10.62,26.75,14.65,15.1,8.37,11.88,10.95,14.98,13.88,15.22,16.53,13.33,10.43,18.23,7.22,25.97,10.43,16.03,12.2,11.6,19.02,14.3,16.7,10.55,18.62,7.2,7.15,7.28,7.42,9.1,10.48,7.07,7.25,10.82,14.0,12.33,7.95,8.47,11.93,8.48,21.42,12.47,18.95,15.12,18.27,10.98,13.62,11.48,10.68,10.22,11.47,11.75,14.45,14.23,15.6,7.65,15.7,10.87,19.27,17.15,15.7,17.35,23.13,15.32,15.92,22.0,10.77,16.8,10.4,6.7,12.9,21.47,10.42,20.37,10.15,16.42,5.5,16.97,10.13,7.92,18.1,11.92,10.23,14.83,15.28,10.85,11.37,14.5,13.63,10.38,11.1,16.55,10.43,12.2,18.53,12.55,15.65,10.72,17.6,14.9,10.03,9.48,11.38,12.38,10.18,16.53,17.07,16.27,10.33,7.22,4.3,19.6,10.43,7.65,10.3,10.63,10.4,11.23,13.53,16.32,17.7,14.72,14.4,14.4,8.37],"g":["PL1 L1","PL1 L2","PL1 L3","PL1 L4","PL1 L5","PL1 L6","PL1 L7","PL1 L8","PL1 L9","PL1 L10","PL1 L11","PL1 L12","PL1 L13","PL1 L14","PL1 L15","PL1 L16","PL1 L17","PL1 L18","PL1 L19","PL1 L20","PL1 L21","PL1 L22","PL1 L23","PL1 L24","PL1 L25","PL1 L26","PL1 L27","PL1 L28","PL1 L29","PL1 L30","PL1 L31","PL1 L32","PL1 L33","PL1 L34","PL1 L35","PL1 L36","PL1 L37","PL1 L38","PL1 L39","PL1 L40","PL1 L41","PL1 L42","PL1 L43","PL1 L44","PL1 L45","PL1 L46","PL1 L47","PL1 L48","PL1 L49","PL1 L50","PL1 L51","PL1 L52","PL1 L53","PL1 L54","PL1 L55","PL1 L56","PL1 L57","PL1 L58","PL1 L59","PL1 L60","PL1 L61","PL1 L62","PL1 L63","PL1 L64","PL1 L65","PL1 L66","PL1 L67","PL1 L68","PL1 L69","PL1 L70","PL1 L71","PL1 L72","PL1 L73","PL1 L74","PL1 L75","PL1 L76","PL1 L77","PL1 L78","PL1 L79","PL1 L80","PL1 L81","PL1 L82","PL1 L83","PL1 L84","PL1 L85","PL1 L86","PL1 L87","PL1 L88","PL1 L89","PL1 L90","PL1 L91","PL1 L92","PL1 L93","PL1 L94","PL1 L95","PL1 L96","PL1 L97","PL1 L98","PL2 L1","PL2 L2","PL2 L3","PL2 L4","PL2 L5","PL2 L6","PL2 L7","PL2 L8","PL2 L9","PL2 L10","PL2 L11","PL2 L12","PL2 L13","PL2 L14","PL2 L15","PL2 L16","PL2 L17","PL2 L18","PL2 L19","PL2 L20","PL2 L21","PL2 L22","PL2 L23","PL2 L24","PL2 L25","PL2 L26","PL2 L27","PL2 L28","PL2 L29","PL2 L30","PL2 L31","PL2 L32","PL2 L33","PL2 L34","PL2 L35","PL2 L36","PL2 L37","PL2 L38","PL2 L39","PL2 L40","PL2 L41","PL2 L42","PL2 L43","PL2 L44","PL2 L45","PL2 L46","PL2 L47","PL2 L48","PL2 L49","PL2 L50","PL2 L51","PL2 L52","PL2 L53","PL2 L54","PL2 L55","PL2 L56","PL2 L57","PL2 L58","PL2 L59","PL2 L60","PL2 L61","PL2 L62","PL2 L63","PL2 L64","PL2 L65","PL2 L66","PL2 L67","PL2 L68","PL2 L69","PL2 L70","PL2 L71","PL2 L72","PL2 L73","PL2 L74","PL2 L75","PL2 L76","PL2 L77","PL2 L78","PL2 L79","PL2 L80","PL2 L81","PL2 L82","PL2 L83","PL2 L84","PL2 L85","PL2 L86","PL2 L87","PL2 L88","PL2 L89","PL2 L90","PL2 L91","PL2 L92","PL2 L93","PL2 L94","PL2 L95","PL2 L96","PL2 L97","PL2 L98","PL2 L99","PL2 L100","PL2 L101","PL2 L102","PL2 L103","PL2 L104","PL2 L105","PL2 L106","PL2 L107","PL2 L108","PL2 L109","PL2 L110","PL2 L111","PL2 L112","PL2 L113","PL2 L114","PL2 L115","PL2 L116","PL2 L117","PL2 L118","PL2 L119","PL2 L120"]},"se_nptel":{"t":["Introduction- I","Introduction- II","Introduction- III","Introduction- IV","Introduction- V","Life Cycle Model","Life Cycle Model (Contd.)","Waterfall Model","Waterfall Derivatives","Incremental Model","Evolutionary Model","Agile Model","Extreme Programming and Scrum","Scrum","Introduction to requirement specification","Requirement gathering and analysis","Functional requirements","Representation of complex programming logic","Design Fundamentals","Modular Design","Classification of Cohesion","Classification of Coupling","Introduction to structured analysis and structured design","Basics of Data Flow Diagrams (DFD)","Developing DFD Model","Examples of DFD Model development","DFD Model - More Examples","Essentials of Structure Chart","Structure Chart Development","Structured Design Examples","Use Case Modelling","Factoring Use Cases","Overview of Class diagram","Inheritance relationship","Association relationship","Aggregation/ Composition and dependency relations","Interaction Modelling","Development of Sequence diagrams","State-Machine diagram","An Object-Oriented design process","Domain Analysis","Examples of object-oriented design","Basic concepts in Testing-I","Basic concepts in Testing-II","Basic concepts in Testing-III","Unit testing strategies-I","Unit testing strategies-II","Equivalence Class Testing-I","Equivalence Class Testing-II","Special Value Testing","Combinatorial Testing","Decision Table Testing","Cause effect graphing","Pairwise Testing","White box Testing","Condition Testing","MC/DC Coverage","MC/DC Testing","Path Testing","Dataflow and Mutation Testing"],"m":[28.02,28.13,27.43,31.02,28.32,28.02,29.32,31.0,28.32,25.78,27.98,29.43,27.83,29.13,30.48,28.25,30.23,30.65,28.17,27.63,27.85,28.32,27.3,33.17,27.6,28.88,29.15,28.6,22.42,16.58,28.68,28.35,29.58,29.4,26.98,29.75,29.35,28.95,27.5,29.55,26.87,27.2,26.48,27.78,30.35,28.8,28.18,28.3,28.68,27.85,27.55,28.03,29.42,23.0,28.03,27.48,27.68,28.42,28.32,28.73],"u":["Ln_LP7c23WM","PM73z4SwvIQ","nM4O7S_ASSw","gvdgaJIUcMA","cNG4KuoyfiI","OT2O7uNldQk","_ziaLmfToSk","zKWeXjpFeRw","tF9Njt-XW3E","xl9Rtc4Ga1U","XKW9TWrxxPo","x90kIAFGYKE","td7mY7x_Tk0","gWYw4gKgmPk","l9XFipXoJb0","ul6nW1g3xK0","PR_ZwLfjWrA","mND1i92IBps","5q_KBeNlRFk","FTyncRpLd5g","40Du7ear5v8","OFxBjpE8mT0","69PIhEvYmm8","e6HjDcd4U6U","PvYTyXJiwuo","OAPV00_0hSk","qgWuZcnmVrk","3253sqmQ6OA","iskh2c4jAZE","rjCYo81J0rU","7wo9PHfkyik","lZMdb_RUmAQ","z5bsXJ5lnpk","wDRmM9LCLoE","7Pc5-birfmk","9KokDbcr6cM","azTLDkiqGVk","RFosHwXYLg4","RoQ__mLv1hM","Ie7qzy3SY-E","15FYNqkKfrc","AFOIMsgpJP0","_9bmWEMhGFU","Su-bw6Of-g8","TSacDWHGlWU","reTh1y7ZH_A","ZIUJDS3O0BQ","QmBmRzzD2KM","zH0zbNj1qZc","RkEEmrj5odE","BIA-kQjAkZI","ds7MIuNdJz8","QU_jI6F0ndQ","PPojYKImWG8","pXkCkRgPFrc","u43CvemmDEk","orwspdC4PC0","lazvIT0jWD4","TAFhCV721tY","rG9wQvvJHYI"]}};
const fmtLecMin = m => { const s = Math.round(m * 60); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const _engLecCache = {};
function engLecInfo(p) {
  const d = ENG_LEC_DATA[p.id];
  if (!d) return null;
  const key = `${p.id}|${p.hrs}`;
  let c = _engLecCache[key];
  if (!c) {
    const total = d.m.reduce((a, b) => a + b, 0);
    const ratio = ((Number(p.hrs) || total / 60) * 60) / total;
    const k = Math.abs(ratio - 1) > 0.01 ? ratio : 1;
    const mins = d.m.map(m => m * k);
    const cum = [];
    let acc = 0;
    mins.forEach(m => { acc += m; cum.push(acc); });
    c = { mins, cum };
    _engLecCache[key] = c;
  }
  return c;
}
// Fractional number of lectures completed after h hours of the playlist, using the real lecture lengths.
function engLecAt(p, h) {
  const c = engLecInfo(p);
  const m = Math.max(0, h) * 60;
  const n = c.cum.length;
  if (m >= c.cum[n - 1]) return n;
  const i = c.cum.findIndex(x => x > m);
  const before = i === 0 ? 0 : c.cum[i - 1];
  return i + (m - before) / c.mins[i];
}
// Tidy a YouTube title for display: no emoji, no hashtags, no channel or subject tags repeated after the topic.
const LEC_NOISE = /^(software engineering|software engg\.?|operating system|communication system|by .+ sir|ee\/ec(\/in)?|ec|gate.*|.*gate\/ese\/isro.*|crash course.*|sdlc|must watch|(l|lect|lecture) ?\d+|.*brahmastra.*|.*vishvadeep.*|.*saket.*)$/i;
function cleanLecTitle(raw) {
  const t = String(raw || '').replace(/#\S+/g, ' ').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').replace(/\s+/g, ' ');
  const parts = t.split('|').map(x => x.trim()).filter(Boolean);
  const keep = parts.filter((x, i) => i === 0 ? !LEC_NOISE.test(x) || parts.length === 1 : !LEC_NOISE.test(x));
  const out = (keep.length ? keep : parts).join(' | ').replace(/\s+([)\]])/g, '$1').replace(/([(\[])\s+/g, '$1').trim();
  return out || String(raw || '');
}
// Which lectures (and which part of the first and last one) fall inside this stretch of the playlist.
function getEngLectureList(p, startRaw, endRaw) {
  const d = ENG_LEC_DATA[p.id];
  if (!d) {
    // Abdul Bari's course: the same lectures the Classroom plays.
    const own = lecturesFor(p, { skipBasics: p.abSkipBasics, includeOverlap: p.abOverlap, skipBonus: p.abSkipBonus });
    return own && own.flatMap((l, i) => {
      const [a, b] = [Math.max(startRaw, l.from), Math.min(endRaw, l.to)];
      if (b - a < 0.005) return [];
      const part = a > l.from + 0.01 || b < l.to - 0.01;
      return [{
        n: i + 1, tag: '', title: l.title.replace(/^\d+\. /, ''), url: l.yt ? `https://www.youtube.com/watch?v=${l.yt}` : '',
        watch: `#/classroom?r=${encodeURIComponent(`plan:${p.id}`)}&v=${encodeURIComponent(l.id)}`, minutes: (l.to - l.from) * 60, part,
        span: part ? `${fmtLecMin((a - l.from) * 60)}–${fmtLecMin((b - l.from) * 60)}` : '',
      }];
    });
  }
  const c = engLecInfo(p);
  const n = d.t.length;
  const sPos = engLecAt(p, startRaw);
  const ePos = endRaw >= (Number(p.hrs) || 0) - 1e-6 ? n : engLecAt(p, endRaw); // a finished playlist ends exactly on its last lecture
  const first = Math.max(0, Math.min(n - 1, Math.floor(sPos + EPS)));
  const last = Math.max(first, Math.min(n - 1, Math.ceil(ePos - EPS) - 1));
  const out = [];
  for (let i = first; i <= last; i++) {
    const dur = c.mins[i];
    const from = i === first && sPos - first > 0.03 ? (sPos - first) * dur : 0;
    const to = i === last && ePos - last < 0.97 ? (ePos - last) * dur : dur;
    const part = from > 0 || to < dur;
    out.push({
      n: i + 1,
      tag: d.g ? d.g[i] : '',
      title: cleanLecTitle(d.t[i]),
      url: d.u && d.u[i] ? `https://www.youtube.com/watch?v=${d.u[i]}` : '',
      // lectures with their own video open in the Classroom, where watching them ticks them off
      watch: d.u && d.u[i] ? `#/classroom?r=${encodeURIComponent(`plan:${p.id}`)}&v=L${i + 1}` : '',
      minutes: dur,
      part,
      span: part ? `${fmtLecMin(from)}–${fmtLecMin(to)}` : '',
    });
  }
  return out;
}

const SUBJECT_ASSIGNMENT_MAP = {
  adc: { label: 'Lathi, Couch and Haykin', list: ADC_LECTURE_SYNC, maxLecs: 31 },
  adc_ef: { label: 'Lathi, Couch and Haykin', list: ADC_EF_SYNC, maxLecs: 218 },
  os_full: { label: 'Galvin 10th ed., with Stallings and OSTEP', list: OS_ASSIGNMENT_SYNC, maxLecs: 216 },
  os_gate: { label: 'Galvin 10th ed., with Stallings and OSTEP', list: OS_ASSIGNMENT_SYNC, maxLecs: 216 },
  os_yt: { label: 'Galvin 10th ed., with Stallings and OSTEP', list: OS_ASSIGNMENT_SYNC, maxLecs: 216 },
  cn_full: { label: 'Forouzan 4th ed., with Tanenbaum and Kurose', list: CN_ASSIGNMENT_SYNC, maxLecs: 248 },
  cn_yt: { label: 'Forouzan 4th ed., with Tanenbaum and Kurose', list: CN_ASSIGNMENT_SYNC, maxLecs: 248 },
  se: { label: 'Textbook Assignments (Pressman 9th ed. / Sommerville / Rajib Mall)', list: SE_ASSIGNMENT_SYNC, maxLecs: 62 },
  se_nptel: { label: 'Pressman 7th ed., with Sommerville and Rajib Mall', list: SE_BOOK_SYNC, maxLecs: 60 },
  ab_dsa_algo: { label: 'Horowitz–Sahni and CLRS, with Goodrich–Tamassia and Kleinberg–Tardos', list: DAA_ASSIGNMENT_SYNC, maxLecs: AB_HW_MAX },
  ab_yt_only: { label: 'Horowitz–Sahni and CLRS, with Goodrich–Tamassia and Kleinberg–Tardos', list: DAA_ASSIGNMENT_SYNC.filter(r => r.id.startsWith('daa_y')), maxLecs: AB_HW_MAX },
  striver: { label: 'Horowitz–Sahni and CLRS, with Kleinberg–Tardos', list: DAA_ASSIGNMENT_SYNC, maxLecs: 478 },
};

function getSubjectAssignmentMeta(subjId) {
  return SUBJECT_ASSIGNMENT_MAP[subjId] || null;
}

function getSubjectAssignmentsForInterval(p, startRaw, endRaw) {
  const meta = getSubjectAssignmentMeta(p.id);
  if (!meta) return [];
  let firstLec = 1;
  let lastLec = 1;

  if (p.isAbdulBari) {
    const lecAt = abGeometry(p).pos;
    firstLec = Math.min(p.lecs, Math.floor(lecAt(startRaw) + EPS) + 1);
    lastLec = Math.min(p.lecs, Math.max(firstLec, Math.ceil(lecAt(endRaw) - EPS)));
  } else if (p.id === 'adc_ef') {
    // Real lecture durations of the Engineering Funda playlists decide which lectures fall inside this interval
    firstLec = Math.max(1, Math.min(218, Math.floor(adcEfLecAt(startRaw) + EPS) + 1));
    lastLec = Math.min(218, Math.max(firstLec, Math.ceil(adcEfLecAt(endRaw) - EPS)));
  } else if (p.id === 'se_nptel') {
    // Real NPTEL lecture durations decide which lectures fall inside this interval
    firstLec = Math.max(1, Math.min(60, Math.floor(nptelSeLecAt(startRaw) + EPS) + 1));
    lastLec = Math.min(60, Math.max(firstLec, Math.ceil(nptelSeLecAt(endRaw) - EPS)));
  } else if (p.id === 'ab_yt_only') {
    const avg = p.hrs / Math.max(1, p.lecs);
    const relStart = Math.min(p.lecs, Math.floor(startRaw / avg + EPS) + 1);
    const relEnd = Math.min(p.lecs, Math.max(relStart, Math.ceil(endRaw / avg - EPS)));
    firstLec = AB_YT_BASE + relStart;
    lastLec = AB_YT_BASE + relEnd;
  } else {
    const avg = p.hrs / Math.max(1, p.lecs);
    const posAt = h => (ENG_LEC_DATA[p.id] ? engLecAt(p, h) : h / avg);
    const rawFirst = Math.min(p.lecs, Math.floor(posAt(startRaw) + EPS) + 1);
    const rawLast = Math.min(p.lecs, Math.max(rawFirst, Math.ceil(posAt(endRaw) - EPS)));
    const scale = meta.maxLecs / Math.max(1, p.lecs);
    firstLec = Math.max(1, Math.floor((rawFirst - 1) * scale) + 1);
    lastLec = Math.min(meta.maxLecs, Math.max(firstLec, Math.ceil(rawLast * scale)));
  }

  return meta.list.filter(item => (item.ranges || [[item.startLec, item.endLec]]).some(([a, b]) => b >= firstLec && a <= lastLec));
}

/** Abdul Bari's DAA homework follows his lecture order; Striver's course follows another order, so it has none. */
function homeworkIsOff(p) {
  return p.id === 'striver';
}
/** How far along the playlist h raw hours reach, counted in the homework list's lecture numbers (2.5 = halfway through lecture 3). */
function homeworkLecPos(p, h) {
  const meta = getSubjectAssignmentMeta(p.id);
  // The last block of a course can stop a hair short of its total hours (rounding); finishing the course reaches its last lecture.
  if (h >= p.hrs - 1e-3) return meta ? meta.maxLecs : p.lecs;
  if (p.isAbdulBari) return abHwPos(p, h);
  if (p.id === 'adc_ef') return adcEfLecAt(h);
  if (p.id === 'se_nptel') return nptelSeLecAt(h);
  if (p.id === 'ab_yt_only') return AB_YT_BASE + h / (p.hrs / Math.max(1, p.lecs));
  const avg = p.hrs / Math.max(1, p.lecs);
  const pos = ENG_LEC_DATA[p.id] ? engLecAt(p, h) : h / avg;
  return pos * ((meta ? meta.maxLecs : p.lecs) / Math.max(1, p.lecs));
}
/**
 * A homework unit falls due once, when the last lecture of its largest stretch is done. A unit spread over the
 * playlist (SDLC models in L1-L13 and RAD in L57-L58) does not wait for its last small stretch.
 */
function homeworkDueLec(item) {
  if (item.due) return item.due;
  const rs = item.ranges || [[item.startLec, item.endLec]];
  let best = rs[0];
  rs.forEach(r => { if (r[1] - r[0] > best[1] - best[0]) best = r; });
  return best[1];
}
/** Homework units that fall due inside one block of study: each unit belongs to exactly one block. */
function getHomeworkDueInInterval(p, startRaw, endRaw) {
  const meta = getSubjectAssignmentMeta(p.id);
  if (!meta || homeworkIsOff(p)) return [];
  const a = homeworkLecPos(p, startRaw);
  const b = homeworkLecPos(p, endRaw);
  return meta.list.filter(item => {
    if (item.bookOnly) return false;
    const d = homeworkDueLec(item);
    return a < d - EPS && b >= d - EPS;
  });
}
/** Homework units whose lectures are done once the playlist has been watched up to reachedRaw hours. */
function getHomeworkReadyBy(p, reachedRaw) {
  const meta = getSubjectAssignmentMeta(p.id);
  if (!meta || homeworkIsOff(p) || reachedRaw <= EPS) return [];
  const b = homeworkLecPos(p, reachedRaw);
  return meta.list.filter(item => homeworkDueLec(item) <= b + EPS);
}
/** Pages to read in a unit's main reading, from its page ranges ("pp. 449–482", "p. 498"). */
function homeworkPages(r) {
  let n = 0;
  String(r.mainRead || '').replace(/pp?\.\s*(\d+)(?:\s*[–-]\s*(\d+))?/g, (_m, a, b) => {
    const x = b ? Number(b) - Number(a) + 1 : 1;
    if (x > 0 && x < 500) n += x;
    return '';
  });
  return n;
}

const ENG_PRESETS = [
  { id: 'p8', title: 'Engineering Funda for ADC, Abdul Bari DSA and Algorithms for DAA', ids: ['se_nptel', 'cn_full', 'os_full', 'adc_ef', 'ab_dsa_algo'] },
  { id: 'p1', title: 'Saket Sir for ADC, Abdul Bari DSA and Algorithms for DAA', ids: ['se_nptel', 'cn_full', 'os_full', 'adc', 'ab_dsa_algo'] },
  { id: 'p2', title: 'Saket Sir for ADC, Abdul Bari on YouTube only for DAA', ids: ['se_nptel', 'cn_full', 'os_full', 'adc', 'ab_yt_only'] },
  { id: 'p3', title: 'Saket Sir for ADC, GATE lectures for OS, Abdul Bari on YouTube only for DAA', ids: ['se_nptel', 'cn_full', 'os_gate', 'adc', 'ab_yt_only'] },
  { id: 'p4', title: 'Saket Sir for ADC, Striver A2Z for DAA', ids: ['se_nptel', 'cn_full', 'os_full', 'adc', 'striver'] },
  { id: 'p5', title: 'Free YouTube playlists for every subject', ids: ['adc', 'os_yt', 'os_gate', 'se_nptel', 'striver', 'cn_yt'] },
];

const ALGO_PHASES = [
  { id: 'P1', short: 'P1', name: 'Phase 1: Setup, Linux & HTML', color: '#78B7E8' },
  { id: 'P2', short: 'P2', name: 'Phase 2: CSS, Animations, Bootstrap & Grids', color: '#9A97F0' },
  { id: 'P3', short: 'P3', name: 'Phase 3: JS Pillars, DOM, Games & Git', color: '#EBB45A' },
  { id: 'P4', short: 'P4', name: 'Phase 4: React Core, Redux, Node, Query & Testing', color: '#8CD7A0' },
  { id: 'P5', short: 'P5', name: 'Phase 5: System Design, Docker, Cloud IDE, TS & WebRTC', color: '#D98FB3' },
  { id: 'P6', short: 'P6', name: 'Phase 6: React Native, React 19, Next.js & JS LLD', color: '#B392EC' },
  { id: 'P7', short: 'P7', name: 'Phase 7: Major & Capstone Projects, CI/CD & GraphQL', color: '#E57A8E' },
  { id: 'P8', short: 'P8', name: 'Phase 8: Career Bonus & JS Interview Prep', color: '#6FD0BF' },
];
const WEB_PHASES = [
  { id: 'H1', short: 'H1', name: 'Hitesh · Intro & Web Basics', color: '#9A97F0' },
  { id: 'H2', short: 'H2', name: 'Hitesh · HTML, CSS & Tailwind', color: '#78B7E8' },
  { id: 'H3', short: 'H3', name: 'Hitesh · JavaScript', color: '#EBB45A' },
  { id: 'H4', short: 'H4', name: 'Hitesh · Git, Backend & Databases', color: '#8CD7A0' },
  { id: 'H5', short: 'H5', name: 'Hitesh · React, Next.js & Full-Stack Projects', color: '#D98FB3' },
  { id: 'H6', short: 'H6', name: 'Hitesh · Deploy, Docker & Wrap-up', color: '#6FD0BF' },
];
const ALGO_PHASE_MAP = Object.fromEntries([...ALGO_PHASES, ...WEB_PHASES].map(p => [p.id, p]));

const ALGO_DEFAULT = [
  { id: 's1', pos: 1, phase: 'P1', title: 'Information Guide | Complete this section before you start', lecs: 3, vidSec: 0, docSec: 1800, proj: false, opt: false, yt: false },
  { id: 's2', pos: 2, phase: 'P1', title: 'Linux Fundamentals', lecs: 23, vidSec: 6915, docSec: 3300, proj: false, opt: false, yt: false },
  { id: 's3', pos: 3, phase: 'P1', title: 'HTML : The Essentials', lecs: 15, vidSec: 4981, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's4', pos: 4, phase: 'P1', title: 'HTML: Forms', lecs: 8, vidSec: 2563, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's5', pos: 5, phase: 'P1', title: 'HTML : Diving Deeper and Semantics', lecs: 2, vidSec: 1373, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's6', pos: 6, phase: 'P1', title: 'HTML Advanced Concepts', lecs: 5, vidSec: 695, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's7', pos: 7, phase: 'P1', title: 'Assignment 1 - HTML', lecs: 1, vidSec: 0, docSec: 600, proj: false, opt: false, yt: false },
  { id: 's8', pos: 8, phase: 'P1', title: 'Project #- Student Registration', lecs: 6, vidSec: 2855, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's9', pos: 9, phase: 'P2', title: 'Kickstarting CSS', lecs: 20, vidSec: 6015, docSec: 1500, proj: false, opt: false, yt: false },
  { id: 's10', pos: 10, phase: 'P2', title: 'Advanced CSS', lecs: 16, vidSec: 5683, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's11', pos: 11, phase: 'P2', title: 'Project # - Making a basic portfolio (Responsive)', lecs: 18, vidSec: 6338, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's12', pos: 12, phase: 'P2', title: 'CSS Animations', lecs: 7, vidSec: 2759, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's13', pos: 13, phase: 'P2', title: 'Project # - Loaders', lecs: 6, vidSec: 2247, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's14', pos: 14, phase: 'P2', title: 'CSS Assignment', lecs: 2, vidSec: 0, docSec: 1200, proj: false, opt: false, yt: false },
  { id: 's15', pos: 15, phase: 'P2', title: 'CSS Assignment 2', lecs: 1, vidSec: 0, docSec: 600, proj: false, opt: false, yt: false },
  { id: 's16', pos: 16, phase: 'P2', title: '[Live Class] Browser Painting | Rendering & Painting Tools', lecs: 1, vidSec: 4746, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's17', pos: 17, phase: 'P2', title: 'Diving Deep Into Bootstrap', lecs: 11, vidSec: 4356, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's18', pos: 18, phase: 'P2', title: 'Project # - E-commerce Landing Page', lecs: 5, vidSec: 3719, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's19', pos: 19, phase: 'P2', title: 'CSS Grids 1', lecs: 1, vidSec: 4335, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's20', pos: 20, phase: 'P2', title: 'CSS Grids 2', lecs: 1, vidSec: 4124, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's21', pos: 21, phase: 'P2', title: 'Project # - Parallax website', lecs: 5, vidSec: 3003, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's22', pos: 22, phase: 'P2', title: 'Take Home Assignment - Google News', lecs: 2, vidSec: 79, docSec: 600, proj: false, opt: false, yt: false },
  { id: 's23', pos: 23, phase: 'P3', title: 'JS Programming Basics Refresher [Optional]', lecs: 60, vidSec: 37577, docSec: 0, proj: false, opt: true, yt: false },
  { id: 's24', pos: 24, phase: 'P3', title: 'First Pillar of Javascript - Coercion', lecs: 43, vidSec: 10881, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's25', pos: 25, phase: 'P3', title: 'Second Pillar of Javascript - Scopes', lecs: 10, vidSec: 8419, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's26', pos: 26, phase: 'P3', title: 'Third Pillar of Javascript - HOF | Functional programming', lecs: 10, vidSec: 3594, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's27', pos: 27, phase: 'P3', title: 'Fourth Pillar of Javascript - Callbacks | Promises', lecs: 22, vidSec: 10270, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's28', pos: 28, phase: 'P3', title: 'Fourth Pillar of Javascript - Advanced Promises', lecs: 26, vidSec: 9364, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's29', pos: 29, phase: 'P3', title: 'Fifth Pillar of Javascript - Generators | Iterators', lecs: 19, vidSec: 9338, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's30', pos: 30, phase: 'P3', title: 'Sixth Pillar of Javascript - Objects Classes | Prototypes', lecs: 21, vidSec: 9635, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's31', pos: 31, phase: 'P3', title: '[Live] Learn Advanced JS', lecs: 17, vidSec: 135774, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's32', pos: 32, phase: 'P3', title: 'DOM Manipulation with TODO App', lecs: 11, vidSec: 11696, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's33', pos: 33, phase: 'P3', title: 'Project # - Ping pong game', lecs: 7, vidSec: 3894, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's34', pos: 34, phase: 'P3', title: 'Project # - Snake game', lecs: 1, vidSec: 7810, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's35', pos: 35, phase: 'P3', title: 'Advanced Capstone Project - Drawing board app', lecs: 1, vidSec: 6435, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's36', pos: 36, phase: 'P3', title: 'Advanced DOM Events - Bubbling, Capture, Delegation', lecs: 7, vidSec: 3784, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's37', pos: 37, phase: 'P3', title: 'Project # - Ecommerce App', lecs: 17, vidSec: 11226, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's38', pos: 38, phase: 'P3', title: 'Git and version control systems', lecs: 7, vidSec: 28885, docSec: 0, proj: false, opt: false, yt: true },
  { id: 's39', pos: 39, phase: 'P4', title: '[Live] React Live classes', lecs: 13, vidSec: 89372, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's40', pos: 40, phase: 'P4', title: 'Reducers and redux', lecs: 1, vidSec: 10217, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's41', pos: 41, phase: 'P4', title: 'Project # - Tic Tac Toe', lecs: 5, vidSec: 4295, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's42', pos: 42, phase: 'P4', title: 'Project # - Twitter App with useMemo and useCallback', lecs: 19, vidSec: 5889, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's43', pos: 43, phase: 'P4', title: 'Introduction to refs and useRef hook', lecs: 9, vidSec: 3176, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's44', pos: 44, phase: 'P4', title: 'Project # - Form app', lecs: 10, vidSec: 6053, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's45', pos: 45, phase: 'P4', title: 'Project #- Countdown app', lecs: 1, vidSec: 3286, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's46', pos: 46, phase: 'P4', title: 'Assignment - Movie search app with Redux', lecs: 21, vidSec: 17276, docSec: 600, proj: false, opt: false, yt: false },
  { id: 's47', pos: 47, phase: 'P4', title: 'Deploying your frontend applications', lecs: 2, vidSec: 1777, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's48', pos: 48, phase: 'P4', title: 'Understanding NodeJS', lecs: 11, vidSec: 5132, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's49', pos: 49, phase: 'P4', title: 'Writing your own custom hooks', lecs: 1, vidSec: 7975, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's50', pos: 50, phase: 'P4', title: 'ReactJS Design Patterns And tracking User impressions', lecs: 1, vidSec: 6941, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's51', pos: 51, phase: 'P4', title: 'Understanding React Query and advanced use cases', lecs: 4, vidSec: 25465, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's52', pos: 52, phase: 'P4', title: 'Rendering Design Patterns for Frontend', lecs: 2, vidSec: 12262, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's53', pos: 53, phase: 'P4', title: 'Understanding useLayoutEffect, useTransition, useDeffered', lecs: 1, vidSec: 3870, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's54', pos: 54, phase: 'P4', title: 'Testing your frontend applications - An industry guide', lecs: 6, vidSec: 10741, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's55', pos: 55, phase: 'P4', title: 'Major Project # - GoodReads Clone', lecs: 20, vidSec: 16668, docSec: 3900, proj: true, opt: false, yt: false },
  { id: 's56', pos: 56, phase: 'P5', title: 'HLD of Facebook', lecs: 1, vidSec: 7005, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's57', pos: 57, phase: 'P5', title: 'Dockers & Containers', lecs: 19, vidSec: 13014, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's58', pos: 58, phase: 'P5', title: 'Major Project REPL.IT / Google IDX / CodeSandbox Cloud IDE', lecs: 8, vidSec: 60486, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's59', pos: 59, phase: 'P5', title: 'Hard Interview Question - Frontend', lecs: 6, vidSec: 0, docSec: 2700, proj: false, opt: false, yt: false },
  { id: 's60', pos: 60, phase: 'P5', title: 'TypeScript | The Crash course', lecs: 20, vidSec: 9964, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's61', pos: 61, phase: 'P5', title: 'Advanced Capstone Project - Video Calling app', lecs: 4, vidSec: 20131, docSec: 0, proj: true, opt: false, yt: true },
  { id: 's62', pos: 62, phase: 'P6', title: 'React Native - Power your mobile apps', lecs: 4, vidSec: 26931, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's63', pos: 63, phase: 'P6', title: 'React - 19 Latest Features', lecs: 2, vidSec: 10295, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's64', pos: 64, phase: 'P6', title: 'Advanced Capstone Project - Streaming App with NextJS', lecs: 2, vidSec: 11734, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's65', pos: 65, phase: 'P6', title: 'Project # - Weather App', lecs: 4, vidSec: 15095, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's66', pos: 66, phase: 'P6', title: 'More insights on Next', lecs: 13, vidSec: 6185, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's67', pos: 67, phase: 'P6', title: 'URL Shortener using NextJS', lecs: 8, vidSec: 7557, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's68', pos: 68, phase: 'P6', title: 'Capstone Project - Music app like Spotify', lecs: 3, vidSec: 14754, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's69', pos: 69, phase: 'P6', title: 'JS Low Level Design Patterns', lecs: 3, vidSec: 7297, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's70', pos: 70, phase: 'P7', title: 'Major Project # - CRM App using React', lecs: 12, vidSec: 36509, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's71', pos: 71, phase: 'P7', title: 'Major Project # - CRM App using React Part 2', lecs: 4, vidSec: 10243, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's72', pos: 72, phase: 'P7', title: 'Food Commerce App - Making Pretty UI Using tailwind', lecs: 4, vidSec: 20433, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's73', pos: 73, phase: 'P7', title: 'Capstone- Edtech Platform using React, Redux & Cloudinary', lecs: 24, vidSec: 49520, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's74', pos: 74, phase: 'P7', title: 'What is CI/CD? | Deploying FrontEnd Applications', lecs: 1, vidSec: 5910, docSec: 0, proj: false, opt: false, yt: false },
  { id: 's75', pos: 75, phase: 'P7', title: 'GraphQL', lecs: 2, vidSec: 15715, docSec: 0, proj: false, opt: false, yt: true },
  { id: 's76', pos: 76, phase: 'P7', title: 'Major Project - Slack App Project with Shadcn', lecs: 17, vidSec: 46796, docSec: 0, proj: true, opt: false, yt: false },
  { id: 's83', pos: 83, phase: 'P8', title: '[Bonus] Resume Review Session', lecs: 1, vidSec: 0, docSec: 0, proj: false, opt: true, yt: false },
  { id: 's84', pos: 84, phase: 'P8', title: '[Bonus] Mastering LinkedIn and referrals', lecs: 2, vidSec: 5071, docSec: 15600, proj: false, opt: true, yt: false },
  { id: 's85', pos: 85, phase: 'P8', title: 'JS Interview Problem Assignment', lecs: 1, vidSec: 0, docSec: 600, proj: false, opt: false, yt: false },
  { id: 's86', pos: 86, phase: 'P8', title: 'JS Interview Problems Solution', lecs: 1, vidSec: 5896, docSec: 0, proj: false, opt: false, yt: false },
];

const DEFAULT_ALGO_IDS = new Set(ALGO_DEFAULT.map(x => x.id));

// Hitesh Choudhary — Complete Web Development (Udemy), from the user's course-metadata sheet (30 sections with video, 331 lectures = videos plus articles, 99.82h; the 64 coding exercises, role-plays and quizzes are not lectures).
// Added inactive by default so the current plan is unchanged; tick sections in the Algo tab to include them.
const WEB_URL = 'https://chaicode.com/udemy/complete-web-development';
const WEB_DEFAULT = [
  { id: 'hc1', pos: 101, phase: 'H1', title: "Before web dev Journey", lecs: 6, vidSec: 3678, docSec: 0, proj: false, opt: false, yt: false },
  { id: 'hc2', pos: 102, phase: 'H1', title: "Code files - Download here", lecs: 1, vidSec: 0, docSec: 4, proj: false, opt: true, yt: false },
  { id: 'hc3', pos: 103, phase: 'H1', title: "Basics of web development", lecs: 3, vidSec: 1362, docSec: 0, proj: false, opt: false, yt: false },
  { id: 'hc4', pos: 104, phase: 'H2', title: "Learn HTML", lecs: 6, vidSec: 6235, docSec: 2, proj: false, opt: false, yt: false },
  { id: 'hc6', pos: 106, phase: 'H2', title: "Learn about CSS", lecs: 17, vidSec: 19009, docSec: 2, proj: false, opt: false, yt: false },
  { id: 'hc8', pos: 108, phase: 'H2', title: "Learn Tailwind CSS", lecs: 7, vidSec: 7276, docSec: 2, proj: false, opt: false, yt: false },
  { id: 'hc10', pos: 110, phase: 'H3', title: "Learn JS Foundation", lecs: 14, vidSec: 18519, docSec: 2, proj: false, opt: false, yt: false },
  { id: 'hc12', pos: 112, phase: 'H3', title: "Javascript - OOPS", lecs: 5, vidSec: 5799, docSec: 2, proj: false, opt: false, yt: false },
  { id: 'hc14', pos: 114, phase: 'H3', title: "Javascript in Browser - DOM and BOM", lecs: 4, vidSec: 5377, docSec: 2, proj: false, opt: false, yt: false },
  { id: 'hc15', pos: 115, phase: 'H3', title: "Advanced JS", lecs: 9, vidSec: 4656, docSec: 2, proj: false, opt: false, yt: false },
  { id: 'hc17', pos: 117, phase: 'H3', title: "Projects in JS", lecs: 14, vidSec: 10899, docSec: 2, proj: true, opt: false, yt: false },
  { id: 'hc18', pos: 118, phase: 'H4', title: "Git and Github | Master version control", lecs: 9, vidSec: 13381, docSec: 0, proj: false, opt: false, yt: false },
  { id: 'hc19', pos: 119, phase: 'H4', title: "Journey of Backend with NodeJS and Projects", lecs: 5, vidSec: 6105, docSec: 2, proj: true, opt: false, yt: false },
  { id: 'hc20', pos: 120, phase: 'H4', title: "Introduction to Databases", lecs: 3, vidSec: 1765, docSec: 0, proj: false, opt: false, yt: false },
  { id: 'hc21', pos: 121, phase: 'H4', title: "Building a complete Backend - New addition", lecs: 38, vidSec: 24234, docSec: 2, proj: false, opt: false, yt: false },
  { id: 'hc22', pos: 122, phase: 'H4', title: "Building a complete Backend - New addition (Phase 2)", lecs: 12, vidSec: 9507, docSec: 0, proj: false, opt: false, yt: false },
  { id: 'hc23', pos: 123, phase: 'H4', title: "Mega project in backend with MongoDB", lecs: 23, vidSec: 31930, docSec: 2, proj: true, opt: false, yt: false },
  { id: 'hc24', pos: 124, phase: 'H4', title: "MongoDB advance aggregation pipelines", lecs: 8, vidSec: 7091, docSec: 2, proj: false, opt: false, yt: false },
  { id: 'hc25', pos: 125, phase: 'H5', title: "A mega course on React with projects - 10 projects", lecs: 15, vidSec: 27167, docSec: 2, proj: true, opt: false, yt: false },
  { id: 'hc26', pos: 126, phase: 'H5', title: "Build a full stack Authentication system with mongoDB in NextJS", lecs: 6, vidSec: 14211, docSec: 2, proj: true, opt: false, yt: false },
  { id: 'hc27', pos: 127, phase: 'H5', title: "Build a full stack QnA system with NextJS and Appwrite", lecs: 9, vidSec: 13995, docSec: 2, proj: true, opt: false, yt: false },
  { id: 'hc28', pos: 128, phase: 'H6', title: "Deploy", lecs: 8, vidSec: 7524, docSec: 0, proj: false, opt: false, yt: false },
  { id: 'hc29', pos: 129, phase: 'H5', title: "Building AI powered SAAS with NextJS, Prisma, NeonDB", lecs: 10, vidSec: 11325, docSec: 2, proj: true, opt: false, yt: false },
  { id: 'hc30', pos: 130, phase: 'H4', title: "Master SQL for web developers | MySQL and Postgresql", lecs: 20, vidSec: 12350, docSec: 0, proj: false, opt: false, yt: false },
  { id: 'hc31', pos: 131, phase: 'H5', title: "Event Driven Architecture- Full stack Project", lecs: 9, vidSec: 15692, docSec: 8, proj: true, opt: false, yt: false },
  { id: 'hc32', pos: 132, phase: 'H4', title: "Master Fastify Framework by building a complete backend with Authentication", lecs: 7, vidSec: 10138, docSec: 2, proj: true, opt: false, yt: false },
  { id: 'hc33', pos: 133, phase: 'H5', title: "secure LMS with Payment gateway for Senior developers", lecs: 17, vidSec: 23827, docSec: 35, proj: true, opt: false, yt: false },
  { id: 'hc34', pos: 134, phase: 'H6', title: "Docker and containers for web developers", lecs: 13, vidSec: 7933, docSec: 2, proj: false, opt: false, yt: false },
  { id: 'hc35', pos: 135, phase: 'H6', title: "Farewell", lecs: 1, vidSec: 0, docSec: 13, proj: false, opt: true, yt: false },
  { id: 'hc36', pos: 136, phase: 'H5', title: "Building a Vide code editor - NextJS + AI full stack project", lecs: 32, vidSec: 38256, docSec: 2, proj: true, opt: false, yt: false },
];
const WEB_IDS = new Set(WEB_DEFAULT.map(x => x.id));
// Hitesh's sheet lists 395 items, but only 331 are lectures (videos and articles); the rest are coding exercises, role-plays and quizzes.
// Saves made before that correction hold the old counts: fix them once here (counts the user has edited are left alone).
const HC_DROP = ['hc5', 'hc7', 'hc9', 'hc11', 'hc13', 'hc16'];
const HC_LECS_FIX = {'hc3': [4, 3], 'hc4': [7, 6], 'hc6': [18, 17], 'hc8': [8, 7], 'hc10': [17, 14], 'hc12': [6, 5], 'hc15': [10, 9], 'hc17': [15, 14], 'hc18': [11, 9], 'hc21': [40, 38], 'hc22': [13, 12], 'hc23': [24, 23], 'hc25': [16, 15], 'hc28': [9, 8], 'hc33': [18, 17]};
function fixHiteshCounts(list) {
  return list
    .filter(x => !(HC_DROP.includes(x.id) && !(Number(x.doneSec) > 0)))
    .map(x => (HC_LECS_FIX[x.id] && x.lecs === HC_LECS_FIX[x.id][0] ? { ...x, lecs: HC_LECS_FIX[x.id][1] } : x));
}
const WEB_TOTAL_LECS = WEB_DEFAULT.reduce((a, x) => a + x.lecs, 0);

// Track configs let the AlgoCamp schedule/section screens also drive the Web Dev track.
// Web Dev holds two courses (AlgoCamp + Hitesh Choudhary). Sections carry no course field: it is derived from the id / phase.
const WEB_COURSES = [
  { id: 'algo', name: 'AlgoCamp Frontend Elite 2.0', by: 'AlgoCamp' },
  { id: 'hitesh', name: 'Complete Web Development', by: 'Hitesh Choudhary' },
];
const courseOfSec = sec => (WEB_IDS.has(sec.id) || String(sec.phase || '').startsWith('H') ? 'hitesh' : 'algo');
/** The Web Dev track is switched off: its screens are hidden and it schedules nothing. Saved Web Dev progress stays in storage untouched. */
const WEB_ENABLED = false;

const WEB_TRACK = {
  key: 'web', name: 'Web Dev', short: 'Web', label: 'Track B · Web Dev', jumpTab: 'web-timeline',
  phases: [...ALGO_PHASES, ...WEB_PHASES],
  defaultIds: new Set([...DEFAULT_ALGO_IDS, ...WEB_IDS]),
  url: ALGOCAMP_PORTAL_URL, totalLecs: 731 + WEB_TOTAL_LECS, isAlgo: true,
};

// The Web Dev track is stored under web* keys. The scheduling engine is written for AlgoCamp-named keys,
// so we hand it a "view" of the state with the web* data mapped onto them, and map changes back.
const WEB_SETTING_KEYS = [
  'algoStartDate', 'algoPlanMode', 'algoDailyHours', 'algoFlexHrs', 'weekdayAlgo',
  'targetAlgoDays', 'algoSpeed', 'algoCodingBuffer', 'algoBasis',
];
function defaultWebSettings() {
  return {
    algoStartDate: '2026-12-15',
    algoPlanMode: 'hours',
    algoDailyHours: 2.0,
    algoFlexHrs: 0.25,
    weekdayAlgo: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 0: 2 },
    targetAlgoDays: 190,
    algoSpeed: 1.0,
    algoCodingBuffer: 1.0,
    algoBasis: 'video',
  };
}
function toWebView(state) {
  return {
    ...state,
    algoSections: state.webSections,
    settings: { ...state.settings, ...state.webSettings },
    algoDateRules: state.webDateRules,
    algoDayOverrides: state.webDayOverrides,
    algoDayChecks: state.webDayChecks,
    algoItemChecks: state.webItemChecks,
    algoHistory: state.webHistory,
    algoDayNotes: state.webDayNotes,
  };
}
function fromWebView(prev, view) {
  const webSettings = {};
  const settings = { ...view.settings };
  WEB_SETTING_KEYS.forEach(k => {
    webSettings[k] = view.settings[k];
    settings[k] = prev.settings[k];
  });
  return {
    ...view,
    settings,
    algoSections: prev.algoSections,
    algoDateRules: prev.algoDateRules,
    algoDayOverrides: prev.algoDayOverrides,
    algoDayChecks: prev.algoDayChecks,
    algoItemChecks: prev.algoItemChecks,
    algoHistory: prev.algoHistory,
    algoDayNotes: prev.algoDayNotes,
    webSettings,
    webSections: view.algoSections,
    webDateRules: view.algoDateRules,
    webDayOverrides: view.algoDayOverrides,
    webDayChecks: view.algoDayChecks,
    webItemChecks: view.algoItemChecks,
    webHistory: view.algoHistory,
    webDayNotes: view.algoDayNotes,
  };
}
// Updater factories for ticking days / sections (used by both AlgoCamp and Web Dev).
const algoToggleDayUpdater = (iso, currentlyChecked) => prev => {
  const nextItemChecks = { ...prev.algoItemChecks };
  delete nextItemChecks[iso];
  return {
    ...prev,
    algoDayChecks: { ...prev.algoDayChecks, [iso]: !currentlyChecked },
    algoItemChecks: nextItemChecks,
  };
};
const algoToggleItemUpdater = (day, secPos) => prev => {
  const iso = day.iso;
  const prevAll = !!prev.algoDayChecks[iso];
  const currentMap = {};
  day.block.sections.forEach(sec => {
    currentMap[sec.pos] = prevAll || !!prev.algoItemChecks?.[iso]?.[sec.pos];
  });
  currentMap[secPos] = !currentMap[secPos];
  const allChecked = day.block.sections.every(sec => currentMap[sec.pos]);
  const noneChecked = day.block.sections.every(sec => !currentMap[sec.pos]);
  const nextItemChecks = { ...prev.algoItemChecks };
  if (allChecked || noneChecked) delete nextItemChecks[iso];
  else nextItemChecks[iso] = currentMap;
  return {
    ...prev,
    algoDayChecks: { ...prev.algoDayChecks, [iso]: allChecked },
    algoItemChecks: nextItemChecks,
  };
};
// Saves from earlier builds keep AlgoCamp in algo* keys and Hitesh in web* keys (or hc* ids inside algoSections).
// Fold both into the single Web Dev track: AlgoCamp first (with its saved plan and progress), then Hitesh.
function mergeWebState(p, def) {
  const empty = {
    algoSections: [], algoDateRules: [], algoDayOverrides: {}, algoDayChecks: {},
    algoItemChecks: {}, algoHistory: [], algoDayNotes: {},
  };
  const fill = (list, defaults) => {
    const have = new Set(list.map(x => x.id));
    return [
      ...list.map(x => ({ ...x, url: x.url || (courseOfSec(x) === 'hitesh' ? WEB_URL : ALGOCAMP_PORTAL_URL) })),
      ...defaults.filter(d => !have.has(d.id)).map(d => ({ ...d, active: false, doneSec: 0 })),
    ];
  };
  if (p.webMerged && Array.isArray(p.webSections)) {
    return {
      ...empty,
      webMerged: true,
      webSections: fixHiteshCounts(fill(p.webSections, def.webSections)),
      webSettings: { ...def.webSettings, ...(p.webSettings || {}) },
      webDateRules: Array.isArray(p.webDateRules) ? p.webDateRules : [],
      webDayOverrides: p.webDayOverrides || {},
      webDayChecks: p.webDayChecks || {},
      webItemChecks: p.webItemChecks || {},
      webHistory: Array.isArray(p.webHistory) ? p.webHistory : [],
      webDayNotes: p.webDayNotes || {},
    };
  }
  const oldAlgo = (p.algoSections || []).filter(x => !WEB_IDS.has(x.id));
  let hitesh;
  if (Array.isArray(p.webSections)) {
    hitesh = p.webSections.filter(x => WEB_IDS.has(x.id));
  } else {
    const hc = (p.algoSections || []).filter(x => WEB_IDS.has(x.id));
    const touched = hc.some(x => x.active || (Number(x.doneSec) || 0) > 0);
    const byId = Object.fromEntries(hc.map(x => [x.id, x]));
    hitesh = WEB_DEFAULT.map(h => ({
      ...h,
      active: touched && byId[h.id] ? !!byId[h.id].active : true,
      doneSec: touched && byId[h.id] ? Number(byId[h.id].doneSec) || 0 : 0,
    }));
  }
  const webSettings = { ...def.webSettings };
  WEB_SETTING_KEYS.forEach(k => {
    if (p.settings && p.settings[k] !== undefined) webSettings[k] = p.settings[k];
  });
  if (p.settings && p.settings.targetAlgoDays === undefined) webSettings.targetAlgoDays = def.webSettings.targetAlgoDays;
  return {
    ...empty,
    webMerged: true,
    webSections: fixHiteshCounts(fill([...oldAlgo, ...hitesh], def.webSections)),
    webSettings,
    webDateRules: Array.isArray(p.algoDateRules) ? p.algoDateRules : [],
    webDayOverrides: p.algoDayOverrides || {},
    webDayChecks: p.algoDayChecks || {},
    webItemChecks: p.algoItemChecks || {},
    webHistory: Array.isArray(p.algoHistory) ? p.algoHistory : [],
    webDayNotes: p.algoDayNotes || {},
  };
}

function createDefaultState() {
  return {
    engLibrary: ENG_DEFAULT.map(x => ({ ...x })),
    abToggles: { skipBasics: false, includeOverlap: false, skipBonus: false },
    abExact: true, // ticks are on Abdul Bari's real lecture lengths (exactAbdulBari carries over a plan from before)
    algoSections: [], // legacy (AlgoCamp now lives inside Web Dev)
    webMerged: true,
    webSections: [
      ...ALGO_DEFAULT.map(x => ({ ...x, active: true, doneSec: 0, url: ALGOCAMP_PORTAL_URL })),
      ...WEB_DEFAULT.map(x => ({ ...x, active: true, doneSec: 0, url: WEB_URL })),
    ],
    webSettings: defaultWebSettings(),
    webDateRules: [],
    webDayOverrides: {},
    webDayChecks: {},
    webItemChecks: {},
    webHistory: [],
    webDayNotes: {},
    settings: {
      engStartDate: '2026-12-15',
      engPlanMode: 'hours', // 'hours' | 'weekday' | 'target'
      engDailyHours: 5.0,
      engFlexHrs: 0.25, // ±15m default lecture-boundary flex
      weekdayEng: { 1: 5, 2: 5, 3: 5, 4: 5, 5: 5, 6: 5, 0: 5 },
      targetEngDays: 47,
      engMode: 'equal_reallocate', // 'equal_reallocate' | 'custom_weights' | 'equal_fixed' | 'parallel' | 'sequential' | 'exam_first'
      engSpeed: 1.0,

      algoStartDate: '2026-12-15',
      algoPlanMode: 'hours', // 'hours' | 'weekday' | 'target'
      algoDailyHours: 2.0,
      algoFlexHrs: 0.25, // ±15m default section-boundary flex
      weekdayAlgo: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 0: 2 },
      targetAlgoDays: 141,
      algoSpeed: 1.0,
      algoCodingBuffer: 1.0,
      algoBasis: 'video', // 'video' | 'all'
    },
    engDateRules: [],
    algoDateRules: [],
    engDayOverrides: {},
    algoDayOverrides: {},
    engDayChecks: {},
    algoDayChecks: {},
    engItemChecks: {},
    algoItemChecks: {},
    assignmentChecks: {}, // { [assignmentId]: true }
    sectionPlan: defaultSectionPrefs(), // the Sections tab: depth, typed hours, ticks and settings
    engHistory: [],
    algoHistory: [],
    bookmarks: [],
    engDayNotes: {},
    algoDayNotes: {},
    goalDates: {}, // { eng: 'YYYY-MM-DD', web: 'YYYY-MM-DD' } optional target finish dates
    daySlots: {}, // { [iso]: { [taskKey]: sectionIndex 0-7 } } which 3-hour section of the day each task is planned in
  };
}

/**
 * Encodes ONLY track configuration/hours/speeds/flex into a clean shareable hash
 * (stripping all personal checkmarks, notes, history, doneHrs, and bookmarks).
 */
function encodeCleanSetupHash(state) {
  const payload = {
    v: 1,
    settings: state.settings,
    abToggles: state.abToggles,
    engActive: state.engLibrary.filter(p => p.active).map(p => ({ id: p.id, w: p.customWeight || 1 })),
    algoDisabled: state.algoSections.filter(s => !s.active).map(s => s.id),
    webSettings: state.webSettings,
    webDisabled: state.webSections.filter(s => !s.active).map(s => s.id),
  };
  const json = JSON.stringify(payload);
  return '#cf=' + btoa(unescape(encodeURIComponent(json)));
}

function tryDecodeSharedSetupHash() {
  try {
    const hash = window.location.hash || '';
    if (!hash.startsWith('#cf=')) return null;
    const raw = decodeURIComponent(escape(atob(hash.slice(4))));
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.settings) return null;
    const def = createDefaultState();
    const activeMap = new Map((parsed.engActive || []).map(x => [x.id, x.w]));
    const disabledSet = new Set(parsed.algoDisabled || []);
    const webDisabledSet = new Set(parsed.webDisabled || []);
    return {
      ...def,
      abToggles: { ...def.abToggles, ...(parsed.abToggles || {}) },
      settings: { ...def.settings, ...(parsed.settings || {}) },
      engLibrary: def.engLibrary.map(p => ({
        ...p,
        active: activeMap.has(p.id),
        customWeight: activeMap.has(p.id) ? activeMap.get(p.id) : p.customWeight,
      })),
      algoSections: def.algoSections.map(s => ({ ...s, active: !disabledSet.has(s.id) })),
      webSections: def.webSections.map(s => ({ ...s, active: !webDisabledSet.has(s.id) })),
      webSettings: { ...def.webSettings, ...(parsed.webSettings || {}) },
    };
  } catch {
    return null;
  }
}

function loadSavedState() {
  const shared = tryDecodeSharedSetupHash();
  if (shared) return { state: shared, fromShare: true };
  try {
    // The plan lives in the app's store (so backup, restore, reset and cloud sync include it). A plan saved by an earlier
    // build in this browser's own storage is picked up once, then moved into the store.
    const stored = getState().coursePlan;
    const rawV5 = stored ? JSON.stringify(stored) : localStorage.getItem(STORAGE_KEY);
    const raw = rawV5 || localStorage.getItem(PREV_STORAGE_KEY);
    const migratingFromV4 = !rawV5 && !!raw;
    if (!raw) return { state: { ...createDefaultState(), needsSetup: true }, fromShare: false }; // a new user chooses first
    const p = seHomeworkByTopic(exactAbdulBari(JSON.parse(raw)));
    if (!p || !Array.isArray(p.engLibrary) || !Array.isArray(p.algoSections)) {
      return { state: createDefaultState(), fromShare: false };
    }
    const def = createDefaultState();
    const defaultByEngId = Object.fromEntries(ENG_DEFAULT.map(x => [x.id, x]));
    // Gate Smashers SE was removed from the library: a plan that used it switches to NPTEL SE
    const gateSe = p.engLibrary.find(item => item.id === 'se');
    if (gateSe) {
      p.engLibrary = p.engLibrary.filter(item => item.id !== 'se');
      if (gateSe.active) {
        const n = p.engLibrary.find(item => item.id === 'se_nptel');
        if (n) {
          n.active = true;
          if (gateSe.examDate && !n.examDate) n.examDate = gateSe.examDate;
        } else {
          const d0 = ENG_DEFAULT.find(x => x.id === 'se_nptel');
          if (d0) p.engLibrary.push({ ...d0, active: true, ...(gateSe.examDate ? { examDate: gateSe.examDate } : {}) });
        }
      }
    }
    const existingIds = new Set(p.engLibrary.map(item => item.id));
    const mergedEngLibrary = [
      ...p.engLibrary.map(item => {
        const d = defaultByEngId[item.id];
        let nextActive = item.active;
        // On first upgrade from v4 -> v5, switch default ADC track to Engineering Funda
        if (migratingFromV4 && item.id === 'adc' && (Number(item.doneHrs) || 0) === 0) nextActive = false;
        if (migratingFromV4 && item.id === 'adc_ef') nextActive = true;
        return {
          ...item,
          active: nextActive,
          url: item.url === 'https://www.nesoacademy.org/cs/04-computer-networks' || item.url === undefined ? (d?.url || item.url || '') : item.url,
          secondaryUrl: item.secondaryUrl !== undefined ? item.secondaryUrl : (d?.secondaryUrl || ''),
          isEngFundaADC: item.isEngFundaADC || d?.isEngFundaADC || false,
          // NPTEL SE has a single playlist: drop the second link an earlier build saved, it made the buttons read PL1/PL2
          ...(item.id === 'se_nptel' ? { secondaryUrl: '' } : {}),
          // Saved libraries from before the sheet-based correction still hold 50.63h: refresh them to the sheet total
          ...(item.id === 'adc_ef' && d && Math.abs((Number(item.hrs) || 0) - 50.63) < 1e-6
            ? { hrs: d.hrs, lecs: d.lecs, source: d.source }
            : {}),
        };
      }),
      ...ENG_DEFAULT.filter(d => !existingIds.has(d.id)).map(d => ({
        ...d,
        active: migratingFromV4 && d.id === 'adc_ef' ? true : false,
      })),
    ];
    const migratedChecks = { ...(p.assignmentChecks || {}) };
    // The Engineering Funda AM / DSB-SC unit was split in two: a tick on the old unit ticks both parts
    if (migratedChecks.adc_4) {
      migratedChecks.adc_4a = true;
      migratedChecks.adc_4b = true;
    }
    if (p.adcAssignmentChecks && typeof p.adcAssignmentChecks === 'object') {
      Object.entries(p.adcAssignmentChecks).forEach(([k, v]) => {
        if (v) migratedChecks[`adc_${k}`] = true;
      });
    }
    return {
      state: migrateTicks({
        ...def,
        ...p,
        engLibrary: mergedEngLibrary,
        abToggles: { ...def.abToggles, ...(p.abToggles || {}) },
        settings: { ...def.settings, ...(p.settings || {}) },
        engDateRules: Array.isArray(p.engDateRules) ? p.engDateRules : [],
        algoDateRules: Array.isArray(p.algoDateRules) ? p.algoDateRules : [],
        engDayOverrides: p.engDayOverrides || {},
        algoDayOverrides: p.algoDayOverrides || {},
        engDayChecks: p.engDayChecks || {},
        algoDayChecks: p.algoDayChecks || {},
        engItemChecks: p.engItemChecks || {},
        algoItemChecks: p.algoItemChecks || {},
        assignmentChecks: migratedChecks,
        sectionPlan: normalizeSectionPrefs(p.sectionPlan),
        engHistory: Array.isArray(p.engHistory) ? p.engHistory : [],
        algoHistory: Array.isArray(p.algoHistory) ? p.algoHistory : [],
        bookmarks: Array.isArray(p.bookmarks) ? p.bookmarks : [],
        engDayNotes: p.engDayNotes || {},
        algoDayNotes: p.algoDayNotes || {},
        ...mergeWebState(p, def),
      }),
      fromShare: false,
    };
  } catch {
    return { state: createDefaultState(), fromShare: false };
  }
}

// ============================================================================
// 2. FORMATTING & DATE HELPERS
// ============================================================================
function fmtHM(hours) {
  const mins = Math.round(Math.max(0, hours) * 60);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h === 0 ? `${m} min` : m ? `${h} h ${m} min` : `${h} h`;
}

function fmtHMFromSec(sec) {
  return fmtHM(sec / 3600);
}

function fmtVideoTimestamp(hours) {
  const totalSec = Math.max(0, Math.round(hours * 3600));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fmtSignedFlex(deltaHrs) {
  const mins = Math.round(deltaHrs * 60);
  if (Math.abs(mins) < 1) return '';
  return mins > 0 ? `+${mins}m flex` : `${mins}m flex`;
}

function parseISO(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return new Date(2026, 11, 15);
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function fmtISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtFullDate(d) {
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })}, ${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })}`;
}

function fmtShortDate(d) {
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function getEffectiveEngItem(p, abToggles) {
  if (!p.isAbdulBari) return { ...p, p1Hrs: p.hrs, p1Lecs: p.lecs };
  const { hrs: p1Hrs, lecs: p1Lecs } = abPart(abToggles.skipBasics, abToggles.includeOverlap);
  let p2Hrs = 24.06, p2Lecs = 84;
  if (abToggles.skipBonus) { p2Hrs -= 2.17; p2Lecs -= 7; }
  return {
    ...p,
    hrs: Number((p1Hrs + p2Hrs).toFixed(2)),
    lecs: p1Lecs + p2Lecs,
    p1Hrs,
    p1Lecs,
    abSkipBasics: !!abToggles.skipBasics,
    abOverlap: !!abToggles.includeOverlap,
    abSkipBonus: !!abToggles.skipBonus,
  };
}

function getAlgoSecRawSec(sec, basis) {
  const v = Math.max(0, Number(sec.vidSec) || 0);
  const d = basis === 'all' ? Math.max(0, Number(sec.docSec) || 0) : 0;
  return v + d;
}

function describeEngInterval(p, startRaw, endRaw, speed = 1.0) {
  const rawSpan = Math.max(0, endRaw - startRaw);
  const watchSpan = rawSpan / Math.max(0.1, speed);
  if (p.isAbdulBari) {
    const p1H = p.p1Hrs || abPart(false, false).hrs;
    const lecAt = abGeometry(p).pos;
    const hasP1 = startRaw < p1H - EPS;
    const hasP2 = endRaw > p1H + EPS;
    const stage = (hasP1 && hasP2) ? '[Part 1: DSA ➔ Part 2: YT Algo]' : (hasP2 ? '[Part 2: YT Algo]' : '[Part 1: DSA]');
    const sL = Math.min(p.lecs, Math.floor(lecAt(startRaw) + EPS) + 1);
    const eL = Math.min(p.lecs, Math.max(sL, Math.ceil(lecAt(endRaw) - EPS)));
    return `${stage} L${sL}–L${eL} · ${fmtHM(watchSpan)}`;
  }
  if (p.id === 'adc_ef' || p.isEngFundaADC) {
    const analogH = ADC_EF_ANALOG_H;
    const analogL = 98;
    const hasA = startRaw < analogH - EPS;
    const hasD = endRaw > analogH + EPS;
    const sL = Math.min(p.lecs, Math.floor(adcEfLecAt(startRaw) + EPS) + 1);
    const eL = Math.min(p.lecs, Math.max(sL, Math.ceil(adcEfLecAt(endRaw) - EPS)));
    if (hasA && hasD) {
      return `[Analog PL1 L${sL}–98 ➔ Digital PL2 L1–${Math.max(1, eL - analogL)}] · ${fmtHM(watchSpan)}`;
    }
    if (hasD) {
      const dStart = Math.max(1, sL - analogL);
      const dEnd = Math.max(dStart, eL - analogL);
      return `[Digital PL2] L${dStart}–L${dEnd} (Overall L${sL}–L${eL}) · ${fmtHM(watchSpan)}`;
    }
    return `[Analog PL1] L${sL}–L${eL} · ${fmtHM(watchSpan)}`;
  }
  if (p.id === 'se_nptel') {
    const sL = Math.min(60, Math.floor(nptelSeLecAt(startRaw) + EPS) + 1);
    const eL = Math.min(60, Math.max(sL, Math.ceil(nptelSeLecAt(endRaw) - EPS)));
    const wk = n => Math.ceil(n / 5);
    const weekTxt = wk(sL) === wk(eL) ? `Wk ${wk(sL)}` : `Wk ${wk(sL)}–${wk(eL)}`;
    return `[NPTEL ${weekTxt}] ${sL === eL ? `L${sL}` : `L${sL}–L${eL}`} · ${fmtHM(watchSpan)}`;
  }
  if (ENG_LEC_DATA[p.id] && p.id !== 'adc_ef') {
    const list = getEngLectureList(p, startRaw, endRaw);
    if (list && list.length) {
      const a = list[0];
      const z = list[list.length - 1];
      const rng = a.n === z.n ? (a.part ? `L${a.n} (${a.span})` : `L${a.n}`) : `L${a.n}–L${z.n}`;
      return `${rng} · ${fmtHM(watchSpan)}`;
    }
  }
  const avg = p.hrs / Math.max(1, p.lecs);
  const sPos = startRaw / avg;
  const ePos = endRaw / avg;
  if (ePos - sPos < 0.99) {
    const sIdx = Math.floor(sPos + EPS);
    const eIdx = Math.floor(ePos - EPS);
    const sFrac = Math.max(0, sPos - sIdx);
    if (sIdx === eIdx) {
      const eFrac = Math.min(1, Math.max(sFrac + 0.01, ePos - sIdx));
      const sp = Math.round(sFrac * 100);
      const ep = Math.min(100, Math.max(sp + 1, Math.round(eFrac * 100)));
      const tStart = fmtVideoTimestamp(sFrac * avg);
      const tEnd = fmtVideoTimestamp(eFrac * avg);
      return `L${sIdx + 1} (${tStart}–${tEnd} · ${sp}%–${ep}% · ${fmtHM(watchSpan)})`;
    } else {
      const eFrac2 = Math.min(1, Math.max(0.01, ePos - eIdx));
      const sp1 = Math.round(sFrac * 100);
      const ep2 = Math.min(100, Math.max(1, Math.round(eFrac2 * 100)));
      const tStart1 = fmtVideoTimestamp(sFrac * avg);
      const tEnd1 = fmtVideoTimestamp(avg);
      const w1 = ((1 - sFrac) * avg) / Math.max(0.1, speed);
      const tEnd2 = fmtVideoTimestamp(eFrac2 * avg);
      const w2 = (eFrac2 * avg) / Math.max(0.1, speed);
      return `L${sIdx + 1} (${tStart1}–${tEnd1} · ${sp1}%–100% · ${fmtHM(w1)}) + L${eIdx + 1} (0:00–${tEnd2} · 0%–${ep2}% · ${fmtHM(w2)})`;
    }
  }
  const sL = Math.min(p.lecs, Math.floor(sPos + EPS) + 1);
  const eL = Math.min(p.lecs, Math.max(sL, Math.ceil(ePos - EPS)));
  return sL === eL ? `L${sL} · ${fmtHM(watchSpan)}` : `L${sL}–L${eL} · ${fmtHM(watchSpan)}`;
}

// Snap a desired watch allocation toward natural lecture/section boundaries within ±flexHrs
function snapToLectureBoundary(desiredWatch, remWatch, avgLecWatch, flexHrs) {
  if (desiredWatch <= EPS || remWatch <= EPS) return 0;
  if (remWatch <= desiredWatch + flexHrs + EPS) return remWatch;
  if (flexHrs <= EPS || avgLecWatch <= EPS) return Math.min(remWatch, desiredWatch);

  const exactLecs = desiredWatch / avgLecWatch;
  const ceilWatch = Math.ceil(exactLecs - EPS) * avgLecWatch;
  const floorWatch = Math.floor(exactLecs + EPS) * avgLecWatch;

  const ceilDiff = Math.abs(ceilWatch - desiredWatch);
  const floorDiff = floorWatch > EPS ? Math.abs(desiredWatch - floorWatch) : Infinity;

  if (ceilDiff <= flexHrs + EPS && ceilWatch <= remWatch + EPS && ceilDiff <= floorDiff) {
    return Math.min(remWatch, ceilWatch);
  }
  if (floorDiff <= flexHrs + EPS && floorWatch > EPS) {
    return Math.min(remWatch, floorWatch);
  }
  return Math.min(remWatch, desiredWatch);
}


// ---- Whole lectures only: every study item ends on a lecture boundary, never part-way through a video.
// The hours we round off are carried to the next day, so the overall pace and finish date stay about the same.
function lecGeometry(p, total) {
  const c = engLecInfo(p);
  if (c) {
    const n = c.cum.length;
    return { n, at: k => (k <= 0 ? 0 : k >= n ? total : c.cum[k - 1] / 60), pos: h => engLecAt(p, h) };
  }
  const n = Math.max(1, Math.round(Number(p.lecs) || 1));
  if (p.isAbdulBari) {
    const g = abGeometry(p);
    return { n, at: k => (k <= 0 ? 0 : k >= n ? total : g.at(k)), pos: g.pos };
  }
  const L = total / n;
  return { n, at: k => (k <= 0 ? 0 : k >= n ? total : k * L), pos: h => h / L };
}
function wholeLectureEnd(p, cursor, desired, forceOne, kept) {
  const total = kept ? kept.hrs : Number(p.hrs) || 0;
  const target = cursor + Math.max(0, desired);
  if (target >= total - 1e-6) return total;
  const g = kept ? kept.geo : lecGeometry(p, total);
  const k = Math.max(0, Math.min(g.n - 1, Math.floor(g.pos(target) + 1e-9)));
  let lo = g.at(k);
  const hi = g.at(k + 1);
  if (lo <= cursor + 1e-6) lo = cursor; // already inside this lecture: stopping here would mean 0 new lectures
  let end = target - lo <= hi - target ? lo : hi;
  if (forceOne && end <= cursor + 1e-6) end = hi;
  return end;
}
function wholeWebEnd(secs, cursor, target, total, forceOne) {
  if (target >= total - 1) return total;
  let lo = cursor;
  let hi = total;
  for (const sec of secs) {
    if (sec.rawSec <= 0) continue;
    if (target >= sec.startRaw && target < sec.endRaw) {
      const n = Math.max(1, sec.lecs);
      const avg = sec.rawSec / n;
      const j = Math.min(n - 1, Math.floor((target - sec.startRaw) / avg + 1e-9));
      const a = sec.startRaw + j * avg;
      hi = j + 1 >= n ? sec.endRaw : sec.startRaw + (j + 1) * avg;
      lo = a <= cursor + 1 ? cursor : a;
      break;
    }
  }
  let end = target - lo <= hi - target ? lo : hi;
  if (forceOne && end <= cursor + 1) end = hi;
  return end;
}

// ============================================================================
// 3. INDEPENDENT SIMULATION ENGINES
// ============================================================================
// ============================================================================
// SECTIONS TAB: adapter from the planner's courses to section-wise planning (the logic is in sections.ts)
// ============================================================================
/** Raw playlist hours at which the playlist reaches lecture position x (the inverse of homeworkLecPos). */
function hoursAtLecPos(p, x) {
  if (x <= 0) return 0;
  if (homeworkLecPos(p, p.hrs) <= x + 1e-9) return p.hrs;
  let lo = 0;
  let hi = p.hrs;
  for (let i = 0; i < 42; i++) {
    const mid = (lo + hi) / 2;
    if (homeworkLecPos(p, mid) >= x) hi = mid;
    else lo = mid;
  }
  return hi;
}

/** Writes lecture ranges as "L12–L19, L40–L44". */
function lectureRangeText(ranges) {
  return ranges.map(([a, b]) => (a === b ? `L${a}` : `L${a}–L${b}`)).join(', ');
}

// ============================================================================
// COMPLETION RECORD: what has been done in each course, shared by every page of the planner (the logic is in coverage.ts)
// ============================================================================
// Saved as state.watched = { courseId: { "from:to": dayTicked } }. One entry per stretch, keyed by it, so two tabs or
// devices that tick different things both keep their ticks when the plan is merged.
function watchOf(state, id) {
  const p = state.engLibrary.find(x => x.id === id);
  const hrs = p ? getEffectiveEngItem(p, state.abToggles).hrs : Infinity;
  const spans = Object.entries(state.watched?.[id] || {}).map(([k, on]) => [...k.split(':').map(Number), on]);
  return { base: Math.min(hrs, Math.max(0, Number(p?.doneHrs) || 0)), spans };
}

/** Marks stretches of a course done (on the day `on`) or not done. */
function applySectionTick(state, courseId, spans, done, on) {
  const before = watchOf(state, courseId);
  const after = spans.reduce((w, [a, b]) => (done ? markDone(w, a, b, on) : markNotDone(w, a, b)), before);
  return {
    ...state,
    engLibrary: after.base < before.base
      ? state.engLibrary.map(p => (p.id === courseId ? { ...p, doneHrs: after.base } : p))
      : state.engLibrary,
    watched: { ...state.watched, [courseId]: Object.fromEntries(after.spans.map(([a, b, day]) => [`${a}:${b}`, day])) },
  };
}

/** Ticks or unticks one course's block of the Engineering timeline. Study time goes on the block's day, never a later one. */
/** Which stretches of a course teach which syllabus unit. */
function unitSections(p, watch) {
  if (subjectOfCourse(p.id) === 'daa') {
    const lectures = lecturesFor(p, { skipBasics: p.abSkipBasics, includeOverlap: p.abOverlap, skipBonus: p.abSkipBonus }) || [];
    return [1, 2, 3, 4, 5].map(unit => ({ label: `Unit ${unit}`, spans: lectures.filter(l => daaUnitOf(l.id) === unit).map(l => [l.from, l.to]) }));
  }
  return buildCourseSections(p, 1, { ...defaultSectionPrefs().settings, basis: 'syllabus' }, watch).map(sec => ({ label: sec.label, spans: sec.spans || [] }));
}

/** The stretches of a course that none of its syllabus units teach. */
const _untaught = {};
function untaughtSpans(p) {
  const key = [p.id, p.hrs, p.lecs, p.abSkipBasics, p.abOverlap].join('|');
  if (_untaught[key]) return _untaught[key];
  // The same rule as the Subjects page: a lecture is in the syllabus when one of the numbered units teaches it.
  const taught = unitSections(p, { base: 0, spans: [] }).filter(x => unitsOfLabel(x.label).length).flatMap(x => x.spans);
  return (_untaught[key] = taught.length ? gaps(p.hrs, taught) : []);
}
/** The course with the lectures outside the syllabus taken out, when it is planned that way and there are any. */
const _kept = {};
function keptOf(p) {
  if (!p.syllabusOnly) return null;
  const skip = untaughtSpans(p);
  if (!skip.length) return null;
  const key = [p.id, p.hrs, p.lecs, p.abSkipBasics, p.abOverlap].join('|');
  return _kept[key] || (_kept[key] = keepOnly(lecGeometry(p, p.hrs), p.hrs, skip));
}

function applyBlockTick(state, iso, courseId, done, today) {
  const item = simulateEngineering(state).days.find(d => d.iso === iso)?.items.find(i => i.id === courseId);
  if (!item) return state;
  return applySectionTick(state, courseId, item.spans, done, iso < today ? iso : today);
}

/** How far a course is done without a gap, from its starting point. Used when the schedule is rebuilt from there. */
function doneWithoutGap(state, courseId) {
  const w = watchOf(state, courseId);
  return [...w.spans].sort((a, b) => a[0] - b[0]).reduce((end, [a, b]) => (a <= end + 0.02 ? Math.max(end, b) : end), w.base);
}

/**
 * A saved plan with Abdul Bari's course at its real length. Plans from before 23 Dec 2026 held it as 90.73 h; their ticks move
 * to the same lectures on the real scale. Runs once: a plan that has been through it is returned unchanged.
 */
function exactAbdulBari(state) {
  if (!state || state.abExact || !Array.isArray(state.engLibrary)) return state;
  const now = ENG_DEFAULT.find(x => x.id === 'ab_dsa_algo');
  const item = state.engLibrary.find(p => p.id === now.id);
  if (!item) return { ...state, abExact: true };
  const t = state.abToggles || {};
  const ticks = exactTicks(
    { base: Number(item.doneHrs) || 0, spans: Object.entries(state.watched?.[now.id] || {}).map(([k, on]) => [...k.split(':').map(Number), on]) },
    !!t.skipBasics, !!t.includeOverlap, t.skipBonus ? 24.06 - 2.17 : 24.06,
  );
  return {
    ...state,
    abExact: true,
    engLibrary: state.engLibrary.map(p => (p === item ? { ...p, hrs: now.hrs, lecs: now.lecs, source: now.source, doneHrs: ticks.base } : p)),
    ...(state.watched ? { watched: { ...state.watched, ...(state.watched[now.id] || ticks.spans.length ? { [now.id]: Object.fromEntries(ticks.spans.map(([a, b, day]) => [`${a}:${b}`, day])) } : {}) } } : {}),
  };
}

/**
 * Carries the ticks of earlier versions (kept by date, and separately in the Sections tab) into the completion record.
 * The old fields are left as they were. Runs once: a plan that already has the record is returned unchanged.
 */
function migrateTicks(state) {
  if (state.watched) return state;
  const today = todayKey();
  let next = { ...state, watched: {} };
  const ticked = simulateEngineering(next).days.flatMap(d => d.items
    .filter(it => state.engDayChecks?.[d.iso] || state.engItemChecks?.[d.iso]?.[it.id])
    .map(it => ({ iso: d.iso, it })));
  const marks = normalizeSectionPrefs(state.sectionPlan).done;
  if (Object.keys(marks).length) {
    buildSectionPlanInputs(next).courses.forEach(c => c.sections.forEach(sec => {
      const mark = marks[sectionKey(c.id, sec.id)];
      if (mark !== undefined && sec.spans?.length) next = applySectionTick(next, c.id, sec.spans, mark, '');
    }));
  }
  ticked.forEach(({ iso, it }) => {
    next = applySectionTick(next, it.id, [[it.startRaw, it.endRaw]], true, iso < today ? iso : today);
  });
  (getState().resources || []).filter(r => r.type === 'playlist').forEach(r => (r.videos || []).forEach(v => {
    if (v.done) next = applyVideoWatched(next, r.id, v, true, v.doneAt ? fmtISO(new Date(v.doneAt)) : '');
  }));
  return next;
}

// The Classroom: the same lectures, played one at a time, ticking the same record.
/** Raw hours at which lecture i (from 0) of a course starts and ends. */
function lectureSpan(p, i) {
  const { cum } = engLecInfo(p);
  return [(i ? cum[i - 1] : 0) / 60, cum[i] / 60];
}

const _lectureCache = {};
/** A course's lectures with the planner's choices applied, or null when it has no lecture list. */
function lecturesFor(item, abToggles) {
  const p = getEffectiveEngItem(item, abToggles);
  if (!ENG_LEC_DATA[p.id] && !p.isAbdulBari && p.id !== 'ab_yt_only') return null;
  const key = [p.id, p.hrs, p.lecs, p.abSkipBasics, p.abOverlap, p.url].join('|');
  return _lectureCache[key] || (_lectureCache[key] = courseLectures(p, ENG_LEC_DATA[p.id], i => lectureSpan(p, i), cleanLecTitle));
}

/** Every course lecture a video is: by its place in a planner playlist, and by the YouTube video it plays. */
function lecturesOfVideo(state, resId, video) {
  const own = resId.startsWith('plan:') ? resId.slice(5) : '';
  const yt = youTubeId(video.url);
  return state.engLibrary.flatMap(item => {
    if (item.id !== own && !yt) return [];
    const lectures = lecturesFor(item, state.abToggles) || [];
    const hit = item.id === own ? lectures.find(l => l.id === video.id) : lectures.find(l => l.yt === yt);
    return hit ? [[item.id, [hit.from, hit.to]]] : [];
  });
}

/** A course's name and its lectures' titles and lengths, for `npm run videos`. */
export function lecturesToFind(courseId) {
  if (courseId === 'abdul_bari') return { name: 'Abdul Bari, Algorithms on YouTube', lectures: AB_YT_UNITS.flatMap(([, videos]) => videos.map(([title, min]) => ({ title, sec: min * 60 }))) };
  const d = ENG_LEC_DATA[courseId];
  return { name: createDefaultState().engLibrary.find(x => x.id === courseId)?.name || courseId, lectures: d.t.map((title, i) => ({ title, sec: Math.round(d.m[i] * 60) })) };
}

/** The active courses as Classroom playlists, with what the record says has been watched. */
function plannerPlaylists(state) {
  return state.engLibrary.filter(item => item.active).flatMap(item => {
    const lectures = lecturesFor(item, state.abToggles);
    if (!lectures) return [];
    const watch = watchOf(state, item.id);
    return [{
      id: `plan:${item.id}`,
      type: 'playlist',
      subjectId: subjectOfCourse(item.id) || '',
      title: item.name,
      url: item.url || '',
      notes: teacherOf(item.id),
      videos: lectures.map(({ from, to, yt, ...video }) => ({ ...video, done: isCovered(watch, from, to) })),
    }];
  });
}

/** The lectures inside the given stretches of a course, in order, each with whether its share of them has been watched. */
function lecturesWithin(state, courseId, spans) {
  const item = state.engLibrary.find(x => x.id === courseId);
  const lectures = (item && lecturesFor(item, state.abToggles)) || [];
  const watch = watchOf(state, courseId);
  const sliver = 20 / 3600; // a block that ends a few seconds into a lecture does not ask for it
  return lectures.flatMap(l => {
    const parts = spans.map(([a, b]) => [Math.max(a, l.from), Math.min(b, l.to)]).filter(([a, b]) => b - a > Math.min(sliver, (l.to - l.from) / 2));
    return parts.length
      ? [{ resId: `plan:${courseId}`, videoId: l.id, title: l.title, sec: l.sec, ...(l.yt ? { yt: l.yt } : {}), ...(l.paid ? { paid: true } : {}), done: parts.every(([a, b]) => isCovered(watch, a, b)) }]
      : [];
  });
}

/** How many of the lectures in these stretches are paid. */
function paidWithin(p, abToggles, spans) {
  const lectures = lecturesFor(p, { skipBasics: p.abSkipBasics ?? abToggles.skipBasics, includeOverlap: p.abOverlap ?? abToggles.includeOverlap, skipBonus: p.abSkipBonus ?? abToggles.skipBonus }) || [];
  return lectures.filter(l => l.paid && spans.some(([a, b]) => { const mid = (l.from + l.to) / 2; return mid > a && mid < b; })).length;
}

/** Where a planned block plays in the Classroom: its first lecture not yet watched. Empty when the course has no lectures there. */
function playLink(state, it, today = false) {
  const list = lecturesWithin(state, it.id, it.spans);
  const first = list.find(l => !l.done) || list[0];
  return first ? `#/classroom?r=${encodeURIComponent(first.resId)}&v=${encodeURIComponent(first.videoId)}${today ? '&day=today' : ''}` : '';
}

/**
 * For the Subjects pages: each active course that belongs to a subject, with its lectures, the syllabus sections that
 * place them (at normal speed, whatever the plan's speed) and what has been watched.
 */
export function plannerCourses(state) {
  return state.engLibrary.filter(item => item.active).flatMap(item => {
    const subjectId = subjectOfCourse(item.id);
    const lectures = subjectId && lecturesFor(item, state.abToggles);
    if (!lectures) return [];
    const p = getEffectiveEngItem(item, state.abToggles);
    const watch = watchOf(state, item.id);
    return [{
      id: item.id,
      subjectId,
      resId: `plan:${item.id}`,
      examDate: item.examDate || '',
      watch,
      lectures: lectures.map(l => ({ id: l.id, from: l.from, to: l.to })),
      sections: unitSections(p, watch),
      topicLectures: item.id === 'se_nptel' ? seBook.topics.map(t => ({ title: t.title, lecture: SE_TOPIC_LECTURES[t.id]?.[0]?.[0] })).filter(t => t.lecture) : [],
    }];
  });
}

/** The same, for the plan saved in this browser; nothing while the planner has not been set up. */
export function savedPlannerCourses() {
  const plan = classroomPlan();
  return plan ? plannerCourses(plan) : [];
}

/** Marks a video watched, or not, in every planner course that has it. Returns the same state when none does. */
function applyVideoWatched(state, resId, video, done, on) {
  return lecturesOfVideo(state, resId, video).reduce((next, [courseId, span]) => applySectionTick(next, courseId, [span], done, on), state);
}

/** Whether the record has this video's lecture as done (undefined when no course has it). */
function lectureWatched(state, url) {
  const found = lecturesOfVideo(state, '', { id: '', url });
  return found.length ? found.some(([courseId, [from, to]]) => isCovered(watchOf(state, courseId), from, to)) : undefined;
}

/**
 * The saved plan. Before the planner is set up this is every course of the site with nothing scheduled, so the lectures
 * can be watched and ticked at once; setting the planner up later keeps those ticks.
 */
function classroomPlan() {
  return loadSavedState().state;
}

/**
 * The plan after a reset of the given items (src/lib/reset.ts). Starting over also starts the schedule today, so no day is
 * missed at once.
 */
function resetPlan(state, items, subject, today) {
  const on = i => items.includes(i);
  let next = loadSavedStateFrom(state);
  if (on('lectures')) {
    const mine = p => !subject || subjectOfCourse(p.id) === subject;
    const ids = next.engLibrary.filter(mine).map(p => p.id);
    const homework = new Set(ids.flatMap(id => (getSubjectAssignmentMeta(id)?.list || []).map(a => a.id)));
    const prefs = normalizeSectionPrefs(next.sectionPlan);
    const keepSection = map => Object.fromEntries(Object.entries(map).filter(([key]) => !ids.some(id => key.startsWith(id))));
    next = {
      ...next,
      engLibrary: next.engLibrary.map(p => (mine(p) ? { ...p, doneHrs: 0 } : p)),
      watched: Object.fromEntries(Object.entries(next.watched || {}).filter(([id]) => !ids.includes(id))),
      assignmentChecks: subject ? Object.fromEntries(Object.entries(next.assignmentChecks).filter(([id]) => !homework.has(id))) : {},
      sectionPlan: { ...prefs, done: subject ? keepSection(prefs.done) : {}, doneOn: subject ? keepSection(prefs.doneOn) : {} },
      engDayChecks: {}, engItemChecks: {}, algoDayChecks: {}, algoItemChecks: {}, webDayChecks: {}, webItemChecks: {},
    };
    // With one subject cleared the others carry on from where they are.
    next = { ...next, engLibrary: subject ? advanceStartingPoints(next) : next.engLibrary, settings: { ...next.settings, engStartDate: today, algoStartDate: today } };
  }
  if (on('hours')) next = { ...next, engHistory: [], algoHistory: [], webHistory: [] };
  if (on('dates')) {
    next = {
      ...next, goalDates: {}, daySlots: {}, engDateRules: [], algoDateRules: [], webDateRules: [], engDayOverrides: {}, algoDayOverrides: {}, webDayOverrides: {},
      engLibrary: next.engLibrary.map(p => ({ ...p, examDate: '' })),
    };
  }
  if (on('notes')) next = { ...next, engDayNotes: {}, algoDayNotes: {}, webDayNotes: {}, bookmarks: [] };
  if (on('settings')) {
    // The courses go back to how the site came, and the planner asks again. Whatever was not cleared is carried over.
    const def = createDefaultState();
    const was = Object.fromEntries(next.engLibrary.map(p => [p.id, p]));
    next = {
      ...next, needsSetup: true, abToggles: def.abToggles, settings: def.settings, webSettings: def.webSettings, webSections: def.webSections,
      engLibrary: def.engLibrary.map(p => ({ ...p, doneHrs: was[p.id]?.doneHrs || 0, examDate: was[p.id]?.examDate || '' })),
      sectionPlan: { ...defaultSectionPrefs(), done: next.sectionPlan?.done || {}, doneOn: next.sectionPlan?.doneOn || {} },
    };
  }
  return next;
}

/** A saved plan in its current shape. */
function loadSavedStateFrom(plan) {
  const exact = seHomeworkByTopic(exactAbdulBari(plan));
  return { ...createDefaultState(), ...exact, watched: exact.watched || {} };
}

/** What the Classroom lists: your courses, then your own playlists (with any tick the course record has for them). */
function classroomPlaylists(own) {
  const plan = classroomPlan();
  if (!plan) return own;
  const planned = plannerPlaylists(plan);
  const mine = own.map(r => {
    // A playlist of yours that a planned course already has is that course: it is listed once, and opens there.
    const same = plan.needsSetup ? undefined : planned.find(c => sameLectures(plan, c.id.slice(5), r));
    return { ...r, ...(same ? { sameAs: same.id } : {}), videos: (r.videos || []).map(v => (!v.done && lectureWatched(plan, v.url) ? { ...v, done: true } : v)) };
  });
  return [...planned.map(c => ({ ...c, speed: plan.needsSetup ? undefined : speedOf(plan.settings, c.id.slice(5)) })), ...mine];
}
function sameLectures(plan, courseId, r) {
  const videos = (r.videos || []).map(v => youTubeId(v.url)).filter(Boolean);
  const lectures = lecturesFor(plan.engLibrary.find(p => p.id === courseId), plan.abToggles) || [];
  const ids = new Set(lectures.map(l => l.yt).filter(Boolean));
  return videos.length > 3 && videos.length >= lectures.length * 0.8 && videos.filter(y => ids.has(y)).length >= videos.length * 0.9;
}
/** Where a video of yours plays in the planned course that has it. */
export function lectureInCourse(courseId, url) {
  const plan = classroomPlan();
  const item = plan?.engLibrary.find(p => p.id === courseId);
  const yt = youTubeId(url);
  return (item && yt && (lecturesFor(item, plan.abToggles) || []).find(l => l.yt === yt)?.id) || undefined;
}

/** One homework unit, with what is needed to find its questions in the question bank. */
function homeworkUnit(courseId, u) {
  return {
    id: u.id, subjectId: subjectOfCourse(courseId) || '', title: u.title || u.unit || u.id, label: u.unit || '',
    read: u.mainRead || '', examples: u.mainExamples || '', problems: u.mainProblems || '',
    ...(courseId === 'se_nptel' ? { ids: seProblemIds(u.id), book: 'Pressman' } : {}),
  };
}
/** Every homework unit of a course. */
export function homeworkUnits(courseId) {
  return (getSubjectAssignmentMeta(courseId)?.list || []).map(u => homeworkUnit(courseId, u));
}
/** Ticks a homework unit, and the questions it assigns, wherever it was ticked. Returns its undo. */
export function saveHomework(courseOrSubject, unitId, done) {
  const set = on => setSlice('coursePlan', prev => {
    if (!prev) return prev;
    const checks = { ...(prev.assignmentChecks || {}) };
    if (on) checks[unitId] = true;
    else delete checks[unitId];
    return { ...prev, assignmentChecks: checks };
  });
  set(done);
  const undo = tickUnitQuestions(unitId, done);
  return () => { set(!done); undo(); };
}
/** The questions follow their unit. A question you answered is never changed, only ticks are. */
function tickUnitQuestions(unitId, done) {
  const course = Object.keys(SUBJECT_ASSIGNMENT_MAP).find(id => SUBJECT_ASSIGNMENT_MAP[id].list.some(u => u.id === unitId));
  const unit = course && homeworkUnits(course).find(u => u.id === unitId);
  if (!unit) return () => {};
  let changed = Promise.resolve([]);
  changed = unitQuestions(unit).then(ids => {
    const last = lastAttemptByQuestion(getState().attempts);
    const mine = ids.filter(id => (done ? !last.has(id) : last.get(id)?.mode === 'mark'));
    setQuestionsDone(mine, done, { onlyTicks: true });
    return mine;
  }).catch(() => []);
  return () => { void changed.then(ids => setQuestionsDone(ids, !done, { onlyTicks: true })); };
}

/**
 * What the study plan assigns alongside a lecture: the sections it teaches, with their reading, worked examples and
 * problems. Empty when the lecture is not in a course of yours, or the course lists no reading.
 */
function lectureMaterial(resId, video) {
  const plan = classroomPlan();
  if (!plan) return [];
  const found = lecturesOfVideo(plan, resId, video);
  const hit = found.find(([id]) => plan.engLibrary.some(p => p.id === id && p.active)) || found[0];
  if (!hit) return [];
  const [courseId, [from, to]] = hit;
  const p = getEffectiveEngItem(plan.engLibrary.find(x => x.id === courseId), plan.abToggles);
  const mid = (from + to) / 2;
  const subjectId = subjectOfCourse(courseId) || '';
  const meta = getSubjectAssignmentMeta(p.id);
  if (!meta || homeworkIsOff(p)) return [];
  const pos = homeworkLecPos(p, mid);
  return meta.list
    .filter(u => !u.bookOnly && (u.ranges || [[u.startLec, u.endLec]]).some(([a, b]) => pos > a - 1 && pos <= b))
    .map(u => ({ ...homeworkUnit(courseId, u), done: !!plan.assignmentChecks?.[u.id] }));
}

/** Passes what changed in the record on to your own playlists that have the same videos. Only changes: nothing else is touched. */
function mirrorTicks(prev, next) {
  if (!prev || !next || prev === next) return;
  (getState().resources || []).filter(r => r.type === 'playlist').forEach(r => (r.videos || []).forEach(v => {
    const now = lectureWatched(next, v.url);
    if (now !== undefined && now !== lectureWatched(prev, v.url) && v.done !== now) markVideo(r.id, v.id, now);
  }));
}

/** A tick made on a video, saved into the plan (your own playlist's tick is saved by the caller). */
function saveVideoWatched(resId, video, done) {
  const plan = classroomPlan();
  if (!plan) return;
  const next = applyVideoWatched(plan, resId, video, done, todayKey());
  if (next === plan) return;
  setSlice('coursePlan', () => next);
  reconcileStudyLog(next);
  mirrorTicks(plan, next);
}

/** What site search can find in the planner: the lectures, homework and sections of the courses you chose. */
function plannerSearchEntries() {
  const plan = classroomPlan();
  if (!plan) return [];
  const out = [];
  const sectionSettings = normalizeSectionPrefs(plan.sectionPlan).settings;
  const seenHomework = new Set();
  plan.engLibrary.filter(item => item.active).forEach(item => {
    const p = getEffectiveEngItem(item, plan.abToggles);
    // Udemy's extra sections have no names of their own, so there is nothing to find them by.
    (lecturesFor(item, plan.abToggles) || []).forEach((l, i) => {
      if (/, lecture \d+$/.test(l.title)) return;
      out.push({
        kind: 'lecture', key: `${p.id}:${l.id}`, title: l.title.replace(/^\d+\. /, ''), context: `${p.name} · lecture ${i + 1}`, body: '',
        to: `/classroom?r=${encodeURIComponent(`plan:${p.id}`)}&v=${l.id}`,
      });
    });
    const meta = getSubjectAssignmentMeta(p.id);
    (meta ? meta.list : []).forEach(a => {
      if (seenHomework.has(a.id)) return; // two playlists of one subject share their homework
      seenHomework.add(a.id);
      const body = [a.topics, a.mainRead, a.mainExamples, a.mainProblems, a.optRead, a.optExamples, a.optProblems, a.note, meta.label].filter(Boolean).join(' · ');
      out.push({ kind: 'homework', key: a.id, title: a.title, context: p.name, body, to: '/course-planner' });
    });
    buildCourseSections(p, speedOf(plan.settings, p.id), sectionSettings, watchOf(plan, p.id)).forEach(sec => {
      const name = p.id === 'se_nptel' && sectionSettings.basis === 'book' ? 'Software Engineering (Pressman 7th ed.)' : p.name;
      out.push({ kind: 'section', key: `${p.id}:${sec.id}`, title: sec.title, context: [name, sec.label].filter(Boolean).join(' · '), body: '', to: '/course-planner?tab=sections' });
    });
  });
  return out;
}

/**
 * The course list with each starting point moved to the end of what is done without a gap, for a schedule rebuilt from
 * there. Anything ticked further on stays ticked in the record.
 */
function advanceStartingPoints(state) {
  return state.engLibrary.map(p => {
    const end = doneWithoutGap(state, p.id);
    if (end <= watchOf(state, p.id).base + 0.001) return p;
    const eff = getEffectiveEngItem(p, state.abToggles);
    return { ...p, doneHrs: Math.min(eff.hrs, snapToLectureEdge(eff, end)) };
  }).map(p => {
    // Lectures left out of the plan are stepped over, not counted as watched: the plan goes on from `planFrom`.
    const kept = keptOf(getEffectiveEngItem(p, state.abToggles));
    if (!kept) return p;
    const w = watchOf(state, p.id);
    const done = joined([[0, w.base], ...w.spans.map(([a, b]) => [a, b])].filter(([a, b]) => b > a).map(([a, b]) => [kept.toKept(a), kept.toKept(b)]));
    const end = done.reduce((e, [a, b]) => (a <= e + 0.02 ? Math.max(e, b) : e), 0);
    const from = end > 0 ? kept.pieces(0, end).at(-1)?.[1] ?? 0 : 0;
    return from > (p.doneHrs || 0) + 0.02 ? { ...p, planFrom: from } : p;
  });
}

/**
 * Splits a course into sections, each with the hours of lectures it covers. The course's own units come first (a unit's
 * lectures are counted once, even where two units share some). Lectures that no unit teaches become "Other lectures"
 * sections, so the sections always add up to the course's hours.
 */
function buildCourseSections(p, speed, settings, watch) {
  const watched = (a, b) => isCovered(watch, a, b);
  // Software Engineering is split by the primary book's topics or chapters, not by the NPTEL weeks.
  if (p.id === 'se_nptel') {
    return buildSeSections({
      scope: settings.basis === 'book' ? settings.seScope : 'syllabus',
      lectureHours: (a, b) => (hoursAtLecPos(p, b) - hoursAtLecPos(p, a - 1)) / speed,
      span: (a, b) => [hoursAtLecPos(p, a - 1), hoursAtLecPos(p, b)],
      covered: watched,
    });
  }
  const meta = getSubjectAssignmentMeta(p.id);
  const sections = [];
  if (meta && !homeworkIsOff(p) && meta.list.length) {
    const maxPos = Math.max(meta.maxLecs, 1);
    let covered = []; // sorted, disjoint [from, to] in lecture positions
    const subtract = (a, b) => {
      let pieces = [[a, b]];
      covered.forEach(([c, d]) => {
        pieces = pieces.flatMap(([x, y]) => (d <= x || c >= y ? [[x, y]] : [...(c > x ? [[x, c]] : []), ...(d < y ? [[d, y]] : [])]));
      });
      return pieces;
    };
    const addCovered = (a, b) => {
      covered = [...covered, [a, b]].sort((u, v) => u[0] - v[0]);
      const merged = [];
      covered.forEach(r => {
        const last = merged[merged.length - 1];
        if (last && r[0] <= last[1] + 1e-9) last[1] = Math.max(last[1], r[1]);
        else merged.push([...r]);
      });
      covered = merged;
    };
    const firstStart = u => Math.min(...(u.ranges || [[u.startLec, u.endLec]]).map(r => r[0]));
    const units = [...meta.list].sort((a, b) => firstStart(a) - firstStart(b));
    units.forEach(u => {
      const rs = (u.ranges || [[u.startLec, u.endLec]]).filter(r => r[1] >= r[0]);
      let raw = 0;
      // Every lecture the unit teaches, even one an earlier unit also teaches: watching it counts for both.
      const spans = u.bookOnly ? [] : rs.map(([a, b]) => [hoursAtLecPos(p, a - 1), hoursAtLecPos(p, b)]).filter(([x, y]) => y - x > 0.001);
      if (!u.bookOnly) {
        rs.forEach(([a, b]) => {
          subtract(a - 1, b).forEach(([x, y]) => {
            raw += hoursAtLecPos(p, y) - hoursAtLecPos(p, x);
          });
          addCovered(a - 1, b);
        });
      }
      sections.push({
        order: firstStart(u),
        sec: {
          id: u.id,
          title: u.title || u.unit || u.id,
          label: u.unit || '',
          lectures: u.bookOnly ? '' : lectureRangeText(rs),
          lectureCount: u.bookOnly ? 0 : rs.reduce((n, [a, b]) => n + (b - a + 1), 0),
          lecHours: raw / speed,
          pages: homeworkPages(u),
          spans,
          autoDone: spans.length > 0 && spans.every(([a, b]) => watched(a, b)),
        },
      });
    });
    // lectures no unit teaches
    let cursor = 0;
    const gaps = [];
    covered.forEach(([a, b]) => {
      if (a > cursor + 1e-9) gaps.push([cursor, a]);
      cursor = Math.max(cursor, b);
    });
    if (cursor < maxPos - 1e-9) gaps.push([cursor, maxPos]);
    gaps.forEach(([a, b]) => {
      const raw = hoursAtLecPos(p, b) - hoursAtLecPos(p, a);
      if (raw < 0.02) return;
      sections.push({
        order: a + 0.5,
        sec: {
          id: `other_${Math.round(a)}`,
          title: 'Other lectures',
          label: 'No homework unit',
          lectures: lectureRangeText([[Math.floor(a) + 1, Math.ceil(b)]]),
          lectureCount: Math.max(1, Math.ceil(b) - Math.floor(a)),
          lecHours: raw / speed,
          pages: 0,
          spans: [[hoursAtLecPos(p, a), hoursAtLecPos(p, b)]],
          autoDone: watched(hoursAtLecPos(p, a), hoursAtLecPos(p, b)),
        },
      });
    });
    sections.sort((a, b) => a.order - b.order);
    return sections.map(x => x.sec);
  }
  // No unit list for this course: chunks of about five hours of consecutive lectures
  const n = Math.max(1, Math.round(p.hrs / 5));
  for (let i = 0; i < n; i++) {
    const a = (p.hrs * i) / n;
    const b = (p.hrs * (i + 1)) / n;
    const l1 = Math.floor((a / p.hrs) * p.lecs) + 1;
    const l2 = Math.max(l1, Math.ceil((b / p.hrs) * p.lecs));
    sections.push({
      id: `part_${i + 1}`,
      title: `Part ${i + 1} of ${n}`,
      label: `Part ${i + 1}`,
      lectures: lectureRangeText([[l1, l2]]),
      lectureCount: l2 - l1 + 1,
      lecHours: (b - a) / speed,
      pages: 0,
      spans: [[a, b]],
      autoDone: watched(a, b),
    });
  }
  return sections;
}

/** The courses, the daily hours and the first day for the Sections tab, built from the plan's settings. */
function buildSectionPlanInputs(state) {
  const s = state.settings;
  const sectionSettings = normalizeSectionPrefs(state.sectionPlan).settings;
  const eff = state.engLibrary.filter(p => p.active).map(p => getEffectiveEngItem(p, state.abToggles)).filter(p => p.hrs > 0);
  const courses = eff.map(p => ({
    id: p.id,
    name: p.id === 'se_nptel' && sectionSettings.basis === 'book' ? 'Software Engineering (Pressman 7th ed.)' : p.name,
    color: p.color,
    examDate: p.examDate || '',
    weight: Math.max(0.01, Number(p.customWeight) || 1),
    sections: buildCourseSections(p, speedOf(s, p.id), sectionSettings, watchOf(state, p.id)).filter(x => !p.syllabusOnly || !x.spans?.length || x.spans.some(([a, b]) => untaughtSpans(p).every(([c, d]) => a < c - 0.02 || b > d + 0.02))),
  }));
  const remWatch = eff.reduce((a, p) => a + Math.max(0, p.hrs - Math.min(p.hrs, Math.max(0, Number(p.doneHrs) || 0))) / speedOf(s, p.id), 0);
  const reqHrs = remWatch / Math.max(1, parseInt(s.targetEngDays, 10) || 1);
  const capacity = iso => {
    const ov = state.engDayOverrides && state.engDayOverrides[iso];
    if (ov) return ov.rest ? 0 : Math.max(0, Number(ov.hrs) || 0);
    const rules = state.engDateRules || [];
    for (let i = rules.length - 1; i >= 0; i--) {
      if (iso >= rules[i].start && iso <= rules[i].end) return Math.max(0, Number(rules[i].hrs) || 0);
    }
    if (s.engPlanMode === 'weekday') return Math.max(0, Number((s.weekdayEng || {})[parseISO(iso).getDay()]) || 0);
    if (s.engPlanMode === 'target') return reqHrs;
    return Math.max(0, Number(s.engDailyHours) || 0);
  };
  const today = todayKey();
  return { courses, capacity, today: s.engStartDate && s.engStartDate > today ? s.engStartDate : today };
}

function simulateEngineering(state) {
  const s = state.settings;
  const flexHrs = Math.max(0, Number(s.engFlexHrs) || 0);
  const activeEng = state.engLibrary
    .filter(p => p.active)
    .map(p => getEffectiveEngItem(p, state.abToggles))
    .filter(p => p.hrs > 0);
  const watches = new Map(activeEng.map(p => [p.id, watchOf(state, p.id)]));

  const tracks = activeEng
    .map(p => {
      const kept = keptOf(p);
      const done = Math.min(p.hrs, Math.max(0, Number(p.doneHrs) || 0, kept ? Number(p.planFrom) || 0 : 0));
      const speed = speedOf(s, p.id);
      // `cursor` counts the hours that are planned: the whole course's, or just the syllabus lectures'.
      const cursor = kept ? kept.toKept(done) : done;
      const total = kept ? kept.hrs : p.hrs;
      return {
        p,
        kept,
        total,
        speed,
        cursorRaw: cursor,
        carry: 0,
        remWatch: Math.max(0, total - cursor) / speed,
        avgLecWatch: total / Math.max(1, kept ? kept.lecs : p.lecs) / speed,
      };
    })
    .filter(t => t.remWatch > EPS);

  // "By exam date" order: the subject whose exam comes first is studied first (subjects with no date go last)
  if (s.engMode === 'exam_first') {
    const key = t => t.p.examDate || '9999-12-31';
    tracks.sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  }

  const totalRemWatch = tracks.reduce((a, t) => a + t.remWatch, 0);
  const reqHrs = totalRemWatch / Math.max(1, parseInt(s.targetEngDays, 10) || 1);

  const getCap = dateObj => {
    const iso = fmtISO(dateObj);
    const dow = dateObj.getDay();
    if (state.engDayOverrides[iso]) {
      const ov = state.engDayOverrides[iso];
      return ov.rest
        ? { hrs: 0, source: 'override', label: 'Rest Day' }
        : { hrs: Math.max(0, Number(ov.hrs) || 0), source: 'override', label: 'Custom Day' };
    }
    for (let i = state.engDateRules.length - 1; i >= 0; i--) {
      const r = state.engDateRules[i];
      if (iso >= r.start && iso <= r.end) {
        return { hrs: Math.max(0, Number(r.hrs) || 0), source: 'rule', label: r.label || 'Date Rule' };
      }
    }
    if (s.engPlanMode === 'weekday') return { hrs: Math.max(0, Number(s.weekdayEng[dow]) || 0), source: 'base', label: '' };
    if (s.engPlanMode === 'target') return { hrs: reqHrs, source: 'base', label: '' };
    return { hrs: Math.max(0, Number(s.engDailyHours) || 0), source: 'base', label: '' };
  };

  let curDate = parseISO(s.engStartDate);
  let weeklyCap = 0;
  for (let wd = 0; wd < 7; wd++) {
    const probe = new Date(curDate.getTime());
    probe.setDate(probe.getDate() + wd);
    weeklyCap += getCap(probe).hrs;
  }
  const zeroWarning =
    tracks.length > 0 && weeklyCap <= EPS
      ? 'Your plan has 0 hours a day. Raise the hours in Setup to plan your lectures.'
      : '';

  const days = [];
  const initialCount = tracks.length;
  let studyDayCounter = 0;

  if (!zeroWarning) {
    for (let step = 0; step < MAX_SIM_DAYS; step++) {
      if (!tracks.some(t => t.remWatch > EPS)) break;
      const iso = fmtISO(curDate);
      const cap = getCap(curDate);
      const isRest = cap.hrs <= EPS;
      if (isRest && cap.source === 'base' && s.engPlanMode !== 'weekday') break;

      const items = [];
      let used = 0;
      if (!isRest) {
        const budget = cap.hrs;
        const alloc = new Map();
        tracks.forEach(t => alloc.set(t.p.id, 0));

        if (s.engMode === 'sequential' || s.engMode === 'exam_first') {
          let remB = budget;
          for (const t of tracks) {
            if (remB <= EPS) break;
            if (t.remWatch > EPS) {
              const g = snapToLectureBoundary(remB, t.remWatch, t.avgLecWatch, flexHrs);
              alloc.set(t.p.id, g);
              remB -= g;
            }
          }
        } else if (s.engMode === 'parallel') {
          const unf = tracks.filter(t => t.remWatch > EPS);
          const sumR = unf.reduce((a, t) => a + t.remWatch, 0);
          unf.forEach(t => {
            const rawShare = (t.remWatch / sumR) * budget;
            const subFlex = flexHrs * (t.remWatch / sumR);
            alloc.set(t.p.id, snapToLectureBoundary(rawShare, t.remWatch, t.avgLecWatch, subFlex));
          });
        } else if (s.engMode === 'equal_fixed') {
          const slot = budget / Math.max(1, initialCount);
          const subFlex = flexHrs / Math.max(1, initialCount);
          tracks.forEach(t => {
            if (t.remWatch > EPS) {
              alloc.set(t.p.id, snapToLectureBoundary(slot, t.remWatch, t.avgLecWatch, subFlex));
            }
          });
        } else if (s.engMode === 'custom_weights') {
          let remB = budget, lg = 0;
          while (remB > EPS && lg < 30) {
            const unf = tracks.filter(t => t.remWatch - alloc.get(t.p.id) > EPS);
            if (!unf.length) break;
            const sumW = unf.reduce((a, t) => a + Math.max(0.05, Number(t.p.customWeight) || 1), 0);
            let u = 0;
            unf.forEach(t => {
              const wFrac = Math.max(0.05, Number(t.p.customWeight) || 1) / sumW;
              const rawShare = wFrac * remB;
              const g = snapToLectureBoundary(rawShare, t.remWatch - alloc.get(t.p.id), t.avgLecWatch, flexHrs * wFrac);
              alloc.set(t.p.id, alloc.get(t.p.id) + g);
              u += g;
            });
            remB -= u;
            if (u < EPS) break;
            lg++;
          }
        } else {
          let remB = budget, lg = 0;
          while (remB > EPS && lg < 30) {
            const unf = tracks.filter(t => t.remWatch - alloc.get(t.p.id) > EPS);
            if (!unf.length) break;
            const share = remB / unf.length;
            const subFlex = flexHrs / unf.length;
            let u = 0;
            unf.forEach(t => {
              const g = snapToLectureBoundary(share, t.remWatch - alloc.get(t.p.id), t.avgLecWatch, subFlex);
              alloc.set(t.p.id, alloc.get(t.p.id) + g);
              u += g;
            });
            remB -= u;
            if (u < EPS) break;
            lg++;
          }
        }

        // whole lectures only
        let anyWatch = false;
        let bestT = null;
        let bestD = -Infinity;
        tracks.forEach(t => {
          const w0 = alloc.get(t.p.id) || 0;
          if (w0 <= EPS) return;
          const D = w0 * t.speed + t.carry;
          const endRaw = wholeLectureEnd(t.p, t.cursorRaw, D, false, t.kept);
          alloc.set(t.p.id, Math.max(0, endRaw - t.cursorRaw) / t.speed);
          t.carry = D - (endRaw - t.cursorRaw);
          if (D > bestD) { bestD = D; bestT = t; }
          if (endRaw - t.cursorRaw > 1e-6) anyWatch = true;
        });
        if (!anyWatch && bestT) {
          const endRaw = wholeLectureEnd(bestT.p, bestT.cursorRaw, bestT.carry > -1e9 ? bestD : 0, true, bestT.kept);
          alloc.set(bestT.p.id, Math.max(0, endRaw - bestT.cursorRaw) / bestT.speed);
          bestT.carry = bestD - (endRaw - bestT.cursorRaw);
        }

        tracks.forEach(t => {
          const w = alloc.get(t.p.id);
          if (w > EPS) {
            const from = t.cursorRaw;
            const to = Math.min(t.total, from + w * t.speed);
            const spans = t.kept ? t.kept.pieces(from, to) : [[from, to]];
            const startRaw = spans[0][0];
            const endRaw = spans[spans.length - 1][1];
            const rangeLabel = spans.length === 1
              ? describeEngInterval(t.p, startRaw, endRaw, t.speed)
              : `${spans.map(([a, b]) => describeEngInterval(t.p, a, b, t.speed).replace(/ · [^·]*$/, '')).join(', ')} · ${fmtHM(w)}`;
            t.cursorRaw = to;
            t.remWatch = Math.max(0, t.remWatch - w);
            const justFinished = t.remWatch <= EPS;
            if (justFinished) t.remWatch = 0;
            used += w;
            const itemChecked = spans.every(([a, b]) => isCovered(watches.get(t.p.id), a, b));
            const syncedAssignments = getHomeworkDueInInterval(t.p, startRaw, endRaw);
            const lectureList = spans.flatMap(([a, b]) => getEngLectureList(t.p, a, b) || []);
            items.push({
              id: t.p.id,
              name: t.p.name,
              color: t.p.color,
              url: t.p.url || '',
              secondaryUrl: t.p.secondaryUrl || '',
              watchHrs: w,
              rawHrs: to - from,
              rangeLabel,
              spans,
              startRaw,
              endRaw,
              syncedAssignments,
              lectureList,
              justFinished,
              paid: paidWithin(t.p, state.abToggles, spans),
              checked: itemChecked,
            });
          }
        });
        studyDayCounter++;
      }

      const checkedItemsCount = items.filter(it => it.checked).length;
      const checked = !isRest && items.length > 0 && checkedItemsCount === items.length;
      const partialChecked = !isRest && !checked && checkedItemsCount > 0;
      const doneWatchHrs = items.reduce((a, it) => a + (it.checked ? it.watchHrs : 0), 0);
      const isFinalDay = !tracks.some(t => t.remWatch > EPS) && !isRest;
      days.push({
        dateObj: new Date(curDate.getTime()),
        iso,
        dayNumber: isRest ? 0 : studyDayCounter,
        dateFull: fmtFullDate(curDate),
        dateShort: fmtShortDate(curDate),
        isRest,
        capSource: cap.source,
        ruleLabel: cap.label,
        capHrs: cap.hrs,
        usedHrs: used,
        doneWatchHrs,
        checkedItemsCount,
        partialChecked,
        flexDeltaHrs: isRest ? 0 : (used - cap.hrs),
        rawHrs: items.reduce((a, x) => a + x.rawHrs, 0),
        items,
        checked,
        isFinal: isFinalDay,
      });
      curDate.setDate(curDate.getDate() + 1);
    }
  }

  const engStats = activeEng
    .map(p => {
      let firstD = 0, lastD = 0, lastDate = null;
      days.forEach(d => {
        if (d.items.some(x => x.id === p.id)) {
          if (!firstD) firstD = d.dayNumber;
          lastD = d.dayNumber;
          lastDate = d.dateObj;
        }
      });
      return { p: { ...p, hrs: keptOf(p)?.hrs ?? p.hrs }, firstD, lastD, lastDate, done: lastD === 0 };
    })
    .sort((a, b) => a.lastD - b.lastD);

  const totalWatchHrs = activeEng.reduce((a, p) => a + (keptOf(p)?.hrs ?? p.hrs) / speedOf(s, p.id), 0);
  const totalLecs = activeEng.reduce((a, p) => a + (keptOf(p)?.lecs ?? p.lecs), 0);
  // everything done: the starting point and what has been ticked since, wherever in the course it is
  const doneWatch = Math.min(totalWatchHrs, activeEng.reduce((a, p) => a + (keptOf(p)?.pieces(0, p.hrs) ?? [[0, p.hrs]]).reduce((n, [x, y]) => n + coveredHrs(watches.get(p.id), x, y), 0) / speedOf(s, p.id), 0));
  const studyDays = days.filter(d => !d.isRest);
  const lastStudy = studyDays.length ? studyDays[studyDays.length - 1] : null;

  return {
    days,
    engStats,
    activeCount: activeEng.length,
    totalWatchHrs,
    totalLecs,
    doneWatch,
    reqHrs,
    zeroWarning,
    startDateObj: parseISO(s.engStartDate),
    finishDayNum: lastStudy ? lastStudy.dayNumber : 0,
    finishDate: lastStudy ? lastStudy.dateObj : null,
  };
}

function simulateAlgoCamp(state) {
  const s = state.settings;
  const mult = (s.algoCodingBuffer || 1.0) / (s.algoSpeed || 1.0);
  const flexHrs = Math.max(0, Number(s.algoFlexHrs) || 0);

  let lecCursor = 0, totalRawSec = 0, priorDoneSec = 0;
  const activeSecs = [];
  state.algoSections
    .filter(x => x.active)
    .forEach(sec => {
      const rawSec = getAlgoSecRawSec(sec, s.algoBasis);
      const doneSec = Math.min(rawSec, Math.max(0, Number(sec.doneSec) || 0));
      const startRaw = totalRawSec;
      const endRaw = startRaw + rawSec;
      const startLec = lecCursor + 1;
      const endLec = lecCursor + (parseInt(sec.lecs, 10) || 1);
      totalRawSec = endRaw;
      priorDoneSec += doneSec;
      lecCursor = endLec;
      activeSecs.push({ ...sec, rawSec, doneSec, startRaw, endRaw, startLec, endLec });
    });

  let cursorRawSec = priorDoneSec;
  let remStudyHrs = Math.max(0, (totalRawSec - priorDoneSec) / 3600) * mult;
  const reqHrs = remStudyHrs / Math.max(1, parseInt(s.targetAlgoDays, 10) || 1);

  const getCap = dateObj => {
    const iso = fmtISO(dateObj);
    const dow = dateObj.getDay();
    if (state.algoDayOverrides[iso]) {
      const ov = state.algoDayOverrides[iso];
      return ov.rest
        ? { hrs: 0, source: 'override', label: 'Rest Day' }
        : { hrs: Math.max(0, Number(ov.hrs) || 0), source: 'override', label: 'Custom Day' };
    }
    for (let i = state.algoDateRules.length - 1; i >= 0; i--) {
      const r = state.algoDateRules[i];
      if (iso >= r.start && iso <= r.end) {
        return { hrs: Math.max(0, Number(r.hrs) || 0), source: 'rule', label: r.label || 'Date Rule' };
      }
    }
    if (s.algoPlanMode === 'weekday') return { hrs: Math.max(0, Number(s.weekdayAlgo[dow]) || 0), source: 'base', label: '' };
    if (s.algoPlanMode === 'target') return { hrs: reqHrs, source: 'base', label: '' };
    return { hrs: Math.max(0, Number(s.algoDailyHours) || 0), source: 'base', label: '' };
  };

  let curDate = parseISO(s.algoStartDate);
  let weeklyCap = 0;
  for (let wd = 0; wd < 7; wd++) {
    const probe = new Date(curDate.getTime());
    probe.setDate(probe.getDate() + wd);
    weeklyCap += getCap(probe).hrs;
  }
  const zeroWarning =
    remStudyHrs > EPS && weeklyCap <= EPS
      ? 'Web Dev has 0h/day allocated across the week. Increase Web Dev hours/day to generate the Web Dev timeline.'
      : '';

  const days = [];
  let studyDayCounter = 0;
  let prevPhase = null;
  let webCarry = 0; // raw seconds rounded off by whole-lecture snapping

  if (!zeroWarning) {
    for (let step = 0; step < MAX_SIM_DAYS; step++) {
      if (remStudyHrs <= EPS) break;
      const iso = fmtISO(curDate);
      const cap = getCap(curDate);
      const isRest = cap.hrs <= EPS;
      if (isRest && cap.source === 'base' && s.algoPlanMode !== 'weekday') break;

      let block = null;
      let phaseTransition = null;
      if (!isRest) {
        let studyHrs = Math.min(remStudyHrs, cap.hrs);
        if (remStudyHrs <= cap.hrs + flexHrs + EPS) {
          studyHrs = remStudyHrs;
        } else if (flexHrs > EPS) {
          const targetEndRaw = Math.min(totalRawSec, cursorRawSec + (cap.hrs / mult) * 3600);
          let bestRaw = null;
          let bestDiff = Infinity;
          for (const sec of activeSecs) {
            if (sec.rawSec <= 0) continue;
            if (sec.endRaw > cursorRawSec + 60) {
              const candStudy = ((sec.endRaw - cursorRawSec) / 3600) * mult;
              const diff = Math.abs(candStudy - cap.hrs);
              if (diff <= flexHrs + EPS && diff < bestDiff) {
                bestDiff = diff;
                bestRaw = sec.endRaw;
              }
            }
            if (sec.startRaw < targetEndRaw && sec.endRaw > targetEndRaw && sec.lecs > 1) {
              const avgSec = sec.rawSec / sec.lecs;
              const nLecs = Math.round((targetEndRaw - sec.startRaw) / avgSec);
              if (nLecs >= 1 && nLecs <= sec.lecs) {
                const candRaw = sec.startRaw + nLecs * avgSec;
                if (candRaw > cursorRawSec + 60) {
                  const candStudy = ((candRaw - cursorRawSec) / 3600) * mult;
                  const diff = Math.abs(candStudy - cap.hrs);
                  if (diff <= flexHrs + EPS && diff < bestDiff) {
                    bestDiff = diff;
                    bestRaw = candRaw;
                  }
                }
              }
            }
          }
          if (bestRaw !== null) {
            studyHrs = Math.min(remStudyHrs, ((bestRaw - cursorRawSec) / 3600) * mult);
          }
        }

        {
          // whole lectures only: end the day on a lecture boundary and carry the rounding to the next day
          const wantEnd = Math.min(totalRawSec, cursorRawSec + (studyHrs / mult) * 3600 + webCarry);
          const endW = wholeWebEnd(activeSecs, cursorRawSec, wantEnd, totalRawSec, true);
          webCarry = wantEnd - endW;
          studyHrs = Math.min(remStudyHrs, ((endW - cursorRawSec) / 3600) * mult);
          if (endW >= totalRawSec - 1) studyHrs = remStudyHrs;
        }
        const rawSpan = (studyHrs / mult) * 3600;
        const startRaw = cursorRawSec;
        const endRaw = Math.min(totalRawSec, startRaw + rawSpan);
        cursorRawSec = endRaw;
        remStudyHrs = Math.max(0, remStudyHrs - studyHrs);
        if (remStudyHrs <= EPS) remStudyHrs = 0;

        const covered = [];
        let minL = Infinity, maxL = 0;
        const phaseIds = [];
        for (const sec of activeSecs) {
          if (sec.rawSec <= 0) continue;
          const ovS = Math.max(startRaw, sec.startRaw);
          const ovE = Math.min(endRaw, sec.endRaw);
          if (ovE - ovS > 0.5) {
            const fS = (ovS - sec.startRaw) / sec.rawSec;
            const fE = (ovE - sec.startRaw) / sec.rawSec;
            const l1 = sec.startLec + Math.floor(fS * sec.lecs + EPS);
            const l2 = Math.min(sec.endLec, Math.max(l1, sec.startLec + Math.ceil(fE * sec.lecs - EPS) - 1));
            minL = Math.min(minL, l1);
            maxL = Math.max(maxL, l2);
            if (!phaseIds.includes(sec.phase)) phaseIds.push(sec.phase);
            let rangeStr = l1 === l2 ? `L${l1}` : `L${l1}–L${l2}`;
            const studySeg = ((ovE - ovS) / 3600) * mult;
            if (sec.lecs === 1 && (ovE - ovS) < sec.rawSec - 15) {
              const sp = Math.round(fS * 100);
              const ep = Math.min(100, Math.max(sp + 1, Math.round(fE * 100)));
              const tS = fmtVideoTimestamp((ovS - sec.startRaw) / 3600);
              const tE = fmtVideoTimestamp((ovE - sec.startRaw) / 3600);
              rangeStr = `L${l1} (${tS}–${tE} · ${sp}%–${ep}% · ${fmtHM(studySeg)})`;
            } else {
              rangeStr = `${rangeStr} · ${fmtHM(studySeg)}`;
            }
            covered.push({
              secId: sec.id,
              pos: sec.pos,
              title: sec.title,
              phase: sec.phase,
              url: sec.url || ALGOCAMP_PORTAL_URL,
              rawSec: ovE - ovS,
              studyHrs: ((ovE - ovS) / 3600) * mult,
              range: rangeStr,
              checked: !!state.algoDayChecks[iso] || !!state.algoItemChecks?.[iso]?.[sec.pos],
            });
          }
        }

        if (phaseIds.length > 0) {
          if (prevPhase && phaseIds[0] !== prevPhase) phaseTransition = `${prevPhase} ➔ ${phaseIds[0]}`;
          else if (phaseIds.length > 1) phaseTransition = `${phaseIds[0]} ➔ ${phaseIds[phaseIds.length - 1]}`;
          prevPhase = phaseIds[phaseIds.length - 1];
        }

        block = {
          studyHrs,
          rawSec: endRaw - startRaw,
          phaseIds,
          rangeLabel: minL <= maxL ? (minL === maxL ? `Lec ${minL}` : `Lecs ${minL}–${maxL}`) : 'Progress',
          sections: covered,
        };
        studyDayCounter++;
      }

      const secsArr = block ? block.sections : [];
      const checkedItemsCount = secsArr.filter(sc => sc.checked).length;
      const checked = !isRest && secsArr.length > 0 && checkedItemsCount === secsArr.length;
      const partialChecked = !isRest && !checked && checkedItemsCount > 0;
      const doneStudyHrs = secsArr.reduce((a, sc) => a + (sc.checked ? sc.studyHrs : 0), 0);
      const doneRawSec = secsArr.reduce((a, sc) => a + (sc.checked ? sc.rawSec : 0), 0);

      days.push({
        dateObj: new Date(curDate.getTime()),
        iso,
        dayNumber: isRest ? 0 : studyDayCounter,
        dateFull: fmtFullDate(curDate),
        dateShort: fmtShortDate(curDate),
        isRest,
        capSource: cap.source,
        ruleLabel: cap.label,
        capHrs: cap.hrs,
        studyHrs: block ? block.studyHrs : 0,
        doneStudyHrs,
        doneRawSec,
        checkedItemsCount,
        partialChecked,
        flexDeltaHrs: (!isRest && block) ? (block.studyHrs - cap.hrs) : 0,
        rawSec: block ? block.rawSec : 0,
        block,
        phaseTransition,
        checked,
        isFinal: remStudyHrs <= EPS && !isRest,
      });
      curDate.setDate(curDate.getDate() + 1);
    }
  }

  const phaseStats = [...ALGO_PHASES, ...WEB_PHASES].map(ph => {
    const secs = activeSecs.filter(x => x.phase === ph.id);
    if (!secs.length) return null;
    const rawSec = secs.reduce((a, x) => a + x.rawSec, 0);
    let firstD = 0, lastD = 0, lastDate = null;
    days.forEach(d => {
      if (d.block && d.block.phaseIds.includes(ph.id)) {
        if (!firstD) firstD = d.dayNumber;
        lastD = d.dayNumber;
        lastDate = d.dateObj;
      }
    });
    return { ph, rawSec, firstD, lastD, lastDate, done: lastD === 0 };
  }).filter(Boolean);

  const totalStudyHrs = (totalRawSec / 3600) * mult;
  const totalLecs = activeSecs.reduce((a, x) => a + x.lecs, 0);
  const priorDoneStudy = (priorDoneSec / 3600) * mult;
  const checkedStudy = days.reduce((a, d) => a + (d.doneStudyHrs || 0), 0);
  const doneStudy = Math.min(totalStudyHrs, priorDoneStudy + checkedStudy);
  const studyDays = days.filter(d => !d.isRest);
  const lastStudy = studyDays.length ? studyDays[studyDays.length - 1] : null;

  return {
    days,
    phaseStats,
    activeCount: activeSecs.length,
    totalStudyHrs,
    totalRawSec,
    totalLecs,
    doneStudy,
    reqHrs,
    zeroWarning,
    startDateObj: parseISO(s.algoStartDate),
    finishDayNum: lastStudy ? lastStudy.dayNumber : 0,
    finishDate: lastStudy ? lastStudy.dateObj : null,
  };
}

function buildCalendarOverlap(engSched, algoSched) {
  const map = new Map();
  engSched.days.forEach(d => {
    if (!map.has(d.iso)) map.set(d.iso, { iso: d.iso, dateObj: d.dateObj, eng: null, algo: null });
    map.get(d.iso).eng = d;
  });
  algoSched.days.forEach(d => {
    if (!map.has(d.iso)) map.set(d.iso, { iso: d.iso, dateObj: d.dateObj, eng: null, algo: null });
    map.get(d.iso).algo = d;
  });
  const rows = Array.from(map.values()).sort((a, b) => a.iso.localeCompare(b.iso));
  let overlapDays = 0, peakHrs = 0;
  rows.forEach(r => {
    const eh = r.eng && !r.eng.isRest ? r.eng.usedHrs : 0;
    const ah = r.algo && !r.algo.isRest ? r.algo.studyHrs : 0;
    if (eh > EPS && ah > EPS) overlapDays++;
    peakHrs = Math.max(peakHrs, eh + ah);
  });
  return { rows, overlapDays, peakHrs };
}

// ============================================================================
// DAY PLANNER: split each day into 8 sections of 3 hours and place the day's tasks in any of them
// ============================================================================
const DAY_SECTIONS = ['12–3 AM', '3–6 AM', '6–9 AM', '9 AM–12 PM', '12–3 PM', '3–6 PM', '6–9 PM', '9 PM–12 AM'];
const SECTION_HRS = 3;
const DayPlanContext = createContext(null);

function getDayPlanTasks(row) {
  if (!row) return [];
  const tasks = [];
  if (row.eng && !row.eng.isRest) {
    row.eng.items.forEach(it => tasks.push({ key: `eng:${it.id}`, name: it.name, hrs: it.watchHrs, color: it.color, done: !!it.checked }));
  }
  if (row.algo && !row.algo.isRest && row.algo.studyHrs > EPS) {
    const lab = row.algo.block?.rangeLabel ? ` · ${row.algo.block.rangeLabel}` : '';
    tasks.push({ key: 'web:day', name: `Web Dev${lab}`, hrs: row.algo.studyHrs, color: '#D98FB3', done: !!row.algo.checked });
  }
  return tasks;
}

/** The three-hour part of the day you usually start studying in, from your recorded sessions; 9 am until there are a few. */
function usualStart() {
  const hours = (getState().sessions || []).filter(x => x.start && x.source === 'timer').slice(-40).map(x => new Date(x.start).getHours()).filter(h => h >= 5).sort((a, b) => a - b);
  return hours.length < 3 ? 3 : Math.floor(hours[Math.floor(hours.length / 4)] / 3);
}

function DayPlanner({ iso, defaultOpen = false, alwaysOpen = false }) {
  const ctx = useContext(DayPlanContext);
  const [openState, setOpen] = useState(defaultOpen);
  const open = alwaysOpen || openState;
  const [dragKey, setDragKey] = useState(null);
  const usual = useMemo(usualStart, []);
  const [startSec, setStartSec] = useState(usual);
  const [night, setNight] = useState(false);
  const [repMode, setRepMode] = useState('7');
  const [repMsg, setRepMsg] = useState('');
  if (!ctx) return null;
  const tasks = getDayPlanTasks(ctx.rowMap.get(iso));
  if (tasks.length === 0) return null;
  const slots = ctx.slots[iso] || {};
  const secOf = t => (Number.isInteger(slots[t.key]) && slots[t.key] >= 0 && slots[t.key] < 8 ? slots[t.key] : -1);
  const placedCount = tasks.filter(t => secOf(t) >= 0).length;
  const bySection = DAY_SECTIONS.map((_, i) => tasks.filter(t => secOf(t) === i));
  const unplaced = tasks.filter(t => secOf(t) < 0);
  const usedHrs = i => bySection[i].reduce((a, t) => a + t.hrs, 0);
  const nowSec = iso === todayKey() ? Math.floor(new Date().getHours() / 3) : -1;

  const autoPlace = () => {
    const next = {};
    let cur = startSec;
    let used = 0;
    tasks.forEach(t => {
      if (used > 0 && used + t.hrs > SECTION_HRS + EPS) { cur = Math.min(7, cur + 1); used = 0; }
      next[t.key] = cur;
      used += t.hrs;
      if (used >= SECTION_HRS - EPS) { cur = Math.min(7, cur + 1); used = 0; }
    });
    ctx.setDay(iso, next);
  };
  const summary = bySection
    .map((list, i) => (list.length ? `${DAY_SECTIONS[i]}: ${list.map(t => t.name.split(' ')[0]).join(', ')}` : ''))
    .filter(Boolean)
    .join(' · ');
  const btn = { fontSize: 12, color: '#a9a19a', background: 'none', border: 'none', padding: 0, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 };
  const small = { fontSize: 12, background: '#090707', color: '#d0c9c0', border: '1px solid #25211e', borderRadius: 6, padding: '1px 4px' };

  const chip = t => (
    <div
      key={t.key}
      draggable
      onDragStart={() => setDragKey(t.key)}
      onDragEnd={() => setDragKey(null)}
      style={{ background: '#1c1815', border: '1px solid transparent', borderRadius: 8, padding: '6px 8px', cursor: 'grab', opacity: t.done ? 0.55 : 1 }}
    >
      <div title={t.name} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: '#e4ded5', minWidth: 0 }}>
        <span style={{ width: 3, height: 13, borderRadius: 2, background: t.color, flex: 'none' }} />
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: t.done ? 'line-through' : 'none' }}>{courseName(t.name)}</span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4, marginTop: 3 }}>
        <span className="tabular-nums" style={{ fontSize: 12, color: '#a9a19a', whiteSpace: 'nowrap' }}>{fmtHM(t.hrs)}</span>
        <select
          aria-label={`Move ${t.name} to another section`}
          value={secOf(t)}
          onChange={e => ctx.setSlot(iso, t.key, Number(e.target.value) < 0 ? null : Number(e.target.value))}
          style={{ ...small, minWidth: 96 }}
        >
          <option value={-1}>Not placed</option>
          {DAY_SECTIONS.map((s, i) => <option key={s} value={i}>{s}</option>)}
        </select>
      </div>
    </div>
  );
  const dropOn = idx => e => {
    e.preventDefault();
    if (dragKey) ctx.setSlot(iso, dragKey, idx);
    setDragKey(null);
  };

  return (
    <div style={{ paddingTop: 4 }}>
      {alwaysOpen ? (
        <div style={{ ...btn, cursor: 'default', color: '#d0c9c0', fontSize: 12 }}>
          <Clock className="w-3.5 h-3.5" />
          <span>{placedCount} of {tasks.length} placed</span>
        </div>
      ) : (
      <button type="button" onClick={() => setOpen(o => !o)} style={btn} title="Plan which 3-hour part of the day each task goes in">
        {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        <Clock className="w-3 h-3" />
        <span>Plan the day · {placedCount} of {tasks.length} placed</span>
      </button>
      )}
      {!open && summary && <div style={{ fontSize: 12, color: '#8f857d', paddingLeft: 18, paddingTop: 1 }}>{summary}</div>}
      {open && (
        <div style={{ paddingTop: 6, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12, color: '#a9a19a' }}>
            <span>Drag a course to a time, or use its menu.</span>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              Auto-place from
              <select aria-label="First section of the day" value={startSec} onChange={e => setStartSec(Number(e.target.value))} style={small}>
                {DAY_SECTIONS.map((s, i) => <option key={s} value={i}>{s}</option>)}
              </select>
            </label>
            <button type="button" onClick={autoPlace} style={{ ...small, cursor: 'pointer' }}>Auto-place</button>
            <button type="button" onClick={() => ctx.setDay(iso, {})} style={{ ...small, cursor: 'pointer' }}>Clear</button>
            <button type="button" onClick={() => setNight(n => !n)} style={{ ...small, cursor: 'pointer' }}>{night ? 'Hide the night' : 'Show the night'}</button>
            {placedCount > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                · Repeat this layout on
                <select aria-label="Days to repeat this on" value={repMode} onChange={e => { setRepMode(e.target.value); setRepMsg(''); }} style={small}>
                  <option value="7">the next 7 days</option>
                  <option value="30">the next 30 days</option>
                  <option value="all">all later days</option>
                </select>
                <button
                  type="button"
                  onClick={() => { const n = ctx.repeatLayout(iso, repMode); setRepMsg(`Applied to ${n} day${n === 1 ? '' : 's'}`); }}
                  style={{ ...small, cursor: 'pointer' }}
                >
                  Apply
                </button>
                {repMsg && <span style={{ color: '#8fb39c' }}>{repMsg}</span>}
              </span>
            )}
          </div>
          {unplaced.length > 0 && (
            <div onDragOver={e => e.preventDefault()} onDrop={dropOn(null)} style={{ border: '1px dashed #46403c', borderRadius: 10, padding: 6 }}>
              <div style={{ fontSize: 12, color: '#a9a19a', marginBottom: 4 }}>Not placed</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 6 }}>{unplaced.map(chip)}</div>
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 6 }}>
            {DAY_SECTIONS.map((label, i) => {
              const u = usedHrs(i);
              if (!night && i < Math.min(2, usual) && !bySection[i].length && i !== nowSec) return null;
              const over = u > SECTION_HRS + EPS;
              return (
                <div
                  key={label}
                  onDragOver={e => e.preventDefault()}
                  onDrop={dropOn(i)}
                  style={{ background: '#090707', border: `1px solid ${over ? '#f8717199' : i === nowSec ? '#e07a74' : '#25211e'}`, borderRadius: 10, padding: 6, minHeight: 74, display: 'flex', flexDirection: 'column', gap: 5 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#d0c9c0' }}>
                    <strong>{label}{i === nowSec ? <span style={{ color: '#e07a74', fontWeight: 500 }}> · now</span> : null}</strong>
                    <span className="tabular-nums" style={{ color: over ? '#e07a74' : '#a9a19a' }}>{u > EPS ? fmtHM(u) : ''}</span>
                  </div>
                  <div style={{ height: 3, borderRadius: 2, background: '#25211e', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.min(100, (u / SECTION_HRS) * 100)}%`, height: '100%', background: over ? '#e07a74' : '#8fb39c' }} />
                  </div>
                  {bySection[i].map(chip)}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function DayPlannerView() {
  const ctx = useContext(DayPlanContext);
  const todayISO = todayKey();
  const allIsos = ctx ? [...ctx.rowMap.keys()].sort() : [];
  const withTasks = allIsos.filter(i => getDayPlanTasks(ctx.rowMap.get(i)).length > 0);
  const firstDay = withTasks.includes(todayISO) ? todayISO : withTasks.find(i => i >= todayISO) || withTasks[0] || todayISO;
  const [iso, setIso] = useState(firstDay);
  if (!ctx) return null;
  const shift = n => {
    const d = parseISO(iso);
    d.setDate(d.getDate() + n);
    setIso(fmtISO(d));
  };
  const tasks = getDayPlanTasks(ctx.rowMap.get(iso));
  const nav = { background: '#090707', color: '#e4ded5', border: '1px solid #25211e', borderRadius: 8, padding: '4px 10px', fontSize: 12, cursor: 'pointer' };
  return (
    <section className="card p-4 sm:p-5">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div>
          <h2 className="section-title">Plan the hours</h2>
          <div style={{ fontSize: 12, color: '#a9a19a' }}>
            {iso === todayISO ? 'Today, ' : ''}{fmtFullDate(parseISO(iso))}
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className="md:min-w-7" style={nav} onClick={() => shift(-1)} aria-label="Previous day">‹</button>
          <button type="button" style={nav} onClick={() => setIso(todayISO)}>Today</button>
          <button type="button" className="md:min-w-7" style={nav} onClick={() => shift(1)} aria-label="Next day">›</button>
          <input
            type="date"
            value={iso}
            onChange={e => e.target.value && setIso(e.target.value)}
            style={{ ...nav, colorScheme: 'dark' }}
            aria-label="Pick a day"
          />
        </div>
      </div>

      {tasks.length === 0 ? (
        <div style={{ fontSize: 12, color: '#a9a19a', padding: '18px 0 4px' }}>
          Nothing is planned on this day.
        </div>
      ) : (
        <>
          <div style={{ marginTop: 14 }}>
            <DayPlanner key={iso} iso={iso} alwaysOpen />
          </div>
        </>
      )}
    </section>
  );
}

// ============================================================================
// CATCH-UP (missed days) and EXAM DATES
// ============================================================================
function diffDays(aIso, bIso) {
  return Math.round((parseISO(bIso) - parseISO(aIso)) / 86400000);
}
function nextDayISO(iso) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + 1);
  return fmtISO(d);
}
// Snap a "hours done" value onto the nearest lecture boundary so replanning never lands inside a lecture.
function snapToLectureEdge(p, h) {
  const total = Number(p.hrs) || 0;
  if (h >= total - 0.02) return total;
  const g = lecGeometry(p, total);
  const k = Math.round(g.pos(h));
  const e = g.at(k);
  return Math.abs(e - h) <= 0.03 ? Number(e.toFixed(4)) : Number(h.toFixed(3));
}

// What a replan would do for Engineering. Progress counts only the unbroken run of ticked lectures from the
// start of each subject, so a skipped day is never silently marked as watched.
function engCatchUpPlan(sched, todayISO) {
  const todayDay = sched.days.find(d => d.iso === todayISO);
  const todayTicked = !!todayDay && todayDay.doneWatchHrs > EPS;
  const missed = sched.days.filter(d => d.iso < todayISO && !d.isRest && d.items.length > 0 && !d.checked);
  const missedHrs = missed.reduce((a, d) => a + d.items.filter(i => !i.checked).reduce((x, i) => x + i.watchHrs, 0), 0);
  const broken = new Set();
  const credits = {};
  const next = {};
  const archived = [];
  let reAdded = 0;
  sched.days.forEach(d => {
    const credited = [];
    d.items.forEach(it => {
      if (broken.has(it.id)) {
        if (it.checked) reAdded++;
        return;
      }
      if (it.checked) {
        credits[it.id] = (credits[it.id] || 0) + it.rawHrs;
        credited.push(it);
      } else {
        broken.add(it.id);
        next[it.id] = { name: it.name, rangeLabel: it.rangeLabel, color: it.color };
      }
    });
    if (credited.length) {
      archived.push({
        id: `eh_${d.iso}_${Date.now()}`,
        iso: d.iso,
        dateFull: d.dateFull,
        usedHrs: credited.reduce((a, it) => a + it.watchHrs, 0),
        partial: credited.length < d.items.length,
        items: credited.map(it => ({ name: it.name, rangeLabel: it.rangeLabel, watchHrs: it.watchHrs, color: it.color })),
      });
    }
  });
  return {
    missedDays: missed.length,
    missedHrs,
    firstMissed: missed.length ? missed[0].iso : '',
    lastMissed: missed.length ? missed[missed.length - 1].iso : '',
    credits,
    next: Object.values(next),
    archived,
    reAdded,
    todayTicked,
    startISO: todayTicked ? nextDayISO(todayISO) : todayISO,
  };
}
function applyEngCatchUp(prev, startTomorrow = false) {
  const todayISO = todayKey();
  const plan = engCatchUpPlan(simulateEngineering(prev), todayISO);
  if (startTomorrow) plan.startISO = nextDayISO(todayISO);
  return {
    ...prev,
    engLibrary: advanceStartingPoints(prev),
    engHistory: [...(prev.engHistory || []), ...plan.archived],
    engDayChecks: {},
    engItemChecks: {},
    settings: { ...prev.settings, engStartDate: plan.startISO },
  };
}

// Same idea for Web Dev (works on the "algo" view of the state).
function webCatchUpPlan(sched, todayISO) {
  const todayDay = sched.days.find(d => d.iso === todayISO);
  const todayTicked = !!todayDay && todayDay.doneRawSec > 0.5;
  const missed = sched.days.filter(d => d.iso < todayISO && !d.isRest && d.block && d.block.sections.length > 0 && !d.checked);
  const missedHrs = missed.reduce((a, d) => a + d.block.sections.filter(sc => !sc.checked).reduce((x, sc) => x + sc.studyHrs, 0), 0);
  let broken = false;
  let creditSec = 0;
  let nextUp = null;
  let reAdded = 0;
  const archived = [];
  sched.days.forEach(d => {
    if (!d.block) return;
    const credited = [];
    d.block.sections.forEach(sc => {
      if (broken) {
        if (sc.checked) reAdded++;
        return;
      }
      if (sc.checked) {
        creditSec += sc.rawSec;
        credited.push(sc);
      } else {
        broken = true;
        nextUp = { name: sc.title, rangeLabel: sc.range };
      }
    });
    if (credited.length) {
      archived.push({
        id: `ah_${d.iso}_${Date.now()}`,
        iso: d.iso,
        dateFull: d.dateFull,
        studyHrs: credited.reduce((a, sc) => a + sc.studyHrs, 0),
        partial: credited.length < d.block.sections.length,
        sections: credited.map(sc => ({ pos: sc.pos, title: sc.title, range: sc.range, phase: sc.phase })),
      });
    }
  });
  return {
    missedDays: missed.length,
    missedHrs,
    firstMissed: missed.length ? missed[0].iso : '',
    lastMissed: missed.length ? missed[missed.length - 1].iso : '',
    creditSec,
    next: nextUp ? [nextUp] : [],
    archived,
    reAdded,
    todayTicked,
    startISO: todayTicked ? nextDayISO(todayISO) : todayISO,
  };
}
function applyWebCatchUp(view) {
  const todayISO = todayKey();
  const plan = webCatchUpPlan(simulateAlgoCamp(view), todayISO);
  let rem = plan.creditSec;
  const nextSecs = view.algoSections.map(sec => {
    if (!sec.active || rem <= 0.5) return sec;
    const tot = getAlgoSecRawSec(sec, view.settings.algoBasis);
    const left = Math.max(0, tot - (Number(sec.doneSec) || 0));
    const add = Math.min(left, rem);
    rem -= add;
    return { ...sec, doneSec: Math.round((Number(sec.doneSec) || 0) + add) };
  });
  return {
    ...view,
    algoSections: nextSecs,
    algoHistory: [...(view.algoHistory || []), ...plan.archived],
    algoDayChecks: {},
    algoItemChecks: {},
    settings: { ...view.settings, algoStartDate: plan.startISO },
  };
}

// Exam status for every active Engineering subject, from a schedule.
function buildExamRows(sched, todayISO) {
  const rem = {};
  sched.days.forEach(d => d.items.forEach(it => { if (!it.checked) rem[it.id] = (rem[it.id] || 0) + it.watchHrs; }));
  const rows = sched.engStats.map(st => {
    const exam = st.p.examDate || '';
    const remaining = rem[st.p.id] || 0;
    const finishISO = st.lastDate ? fmtISO(st.lastDate) : '';
    let status = 'none';
    let lateDays = 0;
    let spare = 0;
    if (exam) {
      if (remaining <= EPS) status = 'done';
      else if (exam < todayISO) status = 'passed';
      else if (finishISO && finishISO > exam) { status = 'late'; lateDays = diffDays(exam, finishISO); }
      else { status = 'ok'; spare = finishISO ? diffDays(finishISO, exam) : 0; }
    }
    return { id: st.p.id, name: st.p.name, color: st.p.color, exam, remaining, finishISO, status, lateDays, spare, daysLeft: exam ? diffDays(todayISO, exam) : null, needPerDay: 0 };
  });
  rows.forEach(r => {
    if (!r.exam || r.status === 'done' || r.status === 'passed') return;
    const need = rows.filter(o => o.exam && o.exam <= r.exam && o.status !== 'done' && o.status !== 'passed').reduce((a, o) => a + o.remaining, 0);
    r.needPerDay = need / Math.max(1, r.daysLeft + 1);
  });
  return rows;
}
const examIsBad = r => r.status === 'late' || r.status === 'passed';
const shortSubj = n => String(n).split(' (')[0].split(' — ')[0];

const cuBox = { background: '#090707', border: '1px solid #25211e', borderRadius: 12, padding: '10px 12px' };
const cuBtn = { fontSize: 12, fontWeight: 600, borderRadius: 8, padding: '5px 12px', cursor: 'pointer', border: '1px solid #46403c', background: '#1a1715', color: '#e4ded5' };

function CatchUpModal({ initial, state, engSched, webSched, engCatch, webCatch, onClose, onApply }) {
  const [useEng, setUseEng] = useState(initial !== 'web' && engCatch.missedDays > 0);
  const [useWeb, setUseWeb] = useState(initial !== 'eng' && webCatch.missedDays > 0);
  const [tomorrow, setTomorrow] = useState(false);
  const engAfter = useMemo(() => (engCatch.missedDays ? simulateEngineering(applyEngCatchUp(state, tomorrow)) : null), [state, engCatch.missedDays, tomorrow]);
  const webAfter = useMemo(() => (webCatch.missedDays ? simulateAlgoCamp(applyWebCatchUp(toWebView(state))) : null), [state, webCatch.missedDays]);
  const label = iso => fmtShortDate(parseISO(iso));
  const finish = (before, after) => {
    if (!after || !after.finishDate) return null;
    const b = before.finishDate ? fmtISO(before.finishDate) : '';
    const a = fmtISO(after.finishDate);
    const delta = b ? diffDays(b, a) : 0;
    return `${b ? label(b) : '?'} → ${label(a)}${delta ? ` (${delta > 0 ? '+' : ''}${delta} day${Math.abs(delta) === 1 ? '' : 's'})` : ''}`;
  };
  const Track = ({ title, color, plan, on, setOn, before, after }) => (
    <div style={{ ...cuBox, opacity: on ? 1 : 0.55 }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, fontWeight: 700, color }}>
        <input type="checkbox" checked={on} onChange={e => setOn(e.target.checked)} />
        {title}
      </label>
      <div style={{ fontSize: 12, color: '#d0c9c0', marginTop: 6 }}>
        {plan.missedDays} missed day{plan.missedDays === 1 ? '' : 's'} ({label(plan.firstMissed)}{plan.lastMissed !== plan.firstMissed ? ` – ${label(plan.lastMissed)}` : ''}) · {fmtHM(plan.missedHrs)} not ticked
      </div>
      {plan.next.length > 0 && (
        <div style={{ marginTop: 6 }}>
          <div style={{ fontSize: 12, color: '#a9a19a', marginBottom: 2 }}>Picks up again at</div>
          {plan.next.map(n => (
            <div key={n.name} style={{ fontSize: 12, color: '#e4ded5', display: 'flex', gap: 6, minWidth: 0 }}>
              {n.color && <span style={{ width: 3, height: 13, borderRadius: 2, background: n.color, flex: 'none', marginTop: 2 }} />}
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`${n.name}: ${n.rangeLabel}`}>{shortSubj(n.name)}: {n.rangeLabel}</span>
            </div>
          ))}
        </div>
      )}
      <div style={{ fontSize: 12, color: '#d0c9c0', marginTop: 6 }}>
        New plan starts <strong>{plan.startISO === todayKey() && !(tomorrow && title === 'Lectures') ? 'today' : 'tomorrow'}</strong>
        {plan.todayTicked ? ' (today already has ticked work)' : ''}
        {finish(before, after) ? <> · finish date {finish(before, after)}</> : null}
      </div>
      {plan.reAdded > 0 && (
        <div style={{ fontSize: 12, color: '#c59b60', marginTop: 4 }}>
          {plan.reAdded} ticked item{plan.reAdded === 1 ? '' : 's'} came after a skipped one, so {plan.reAdded === 1 ? 'it' : 'they'} will show up again to re-tick. Nothing you skipped is marked as watched.
        </div>
      )}
    </div>
  );
  return (
    <Modal open onClose={onClose} title="Replan from today" maxWidth="max-w-2xl">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ fontSize: 12, color: '#a9a19a', lineHeight: 1.5 }}>
          Everything you ticked stays done (and goes to History). The rest is spread over the coming days at your current daily hours. You can undo this right after.
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#d0c9c0' }}>
          <span>Start the new plan</span>
          <button type="button" onClick={() => setTomorrow(false)} style={{ ...cuBtn, ...(tomorrow ? {} : { background: '#759b83', border: '1px solid #759b83', color: '#090707' }) }}>Today</button>
          <button type="button" onClick={() => setTomorrow(true)} style={{ ...cuBtn, ...(tomorrow ? { background: '#759b83', border: '1px solid #759b83', color: '#090707' } : {}) }}>Tomorrow</button>
        </div>
        {engCatch.missedDays > 0 && <Track title="Lectures" color="#f4efe7" plan={engCatch} on={useEng} setOn={setUseEng} before={engSched} after={engAfter} />}
        {webCatch.missedDays > 0 && <Track title="Web Dev" color="#c59b60" plan={webCatch} on={useWeb} setOn={setUseWeb} before={webSched} after={webAfter} />}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" onClick={onClose} style={cuBtn}>Cancel</button>
          <button
            type="button"
            disabled={!useEng && !useWeb}
            onClick={() => onApply({ eng: useEng, web: useWeb, tomorrow })}
            style={{ ...cuBtn, background: '#759b83', border: '1px solid #759b83', color: '#090707', opacity: !useEng && !useWeb ? 0.4 : 1 }}
          >
            Replan selected
          </button>
        </div>
      </div>
    </Modal>
  );
}

function ExamChip({ r, todayISO }) {
  let text = '';
  let color = '#8f857d';
  if (r.status === 'done') { text = 'Finished'; color = '#8fb39c'; }
  else if (r.status === 'passed') { text = `Exam passed, ${fmtHM(r.remaining)} left`; color = '#e07a74'; }
  else if (r.status === 'late') { text = `Finishes ${r.lateDays} day${r.lateDays === 1 ? '' : 's'} after the exam`; color = '#e07a74'; }
  else if (r.status === 'ok') { text = r.spare > 0 ? `Finishes ${r.spare} day${r.spare === 1 ? '' : 's'} before` : 'Finishes on the exam day'; color = '#8fb39c'; }
  return <span style={{ fontSize: 12, fontWeight: 600, color }}>{text}</span>;
}

function ExamsCard({ state, setState, examInfo, onUseExamOrder, todayISO }) {
  const rows = examInfo.rows;
  const setExam = (id, v) => setState(prev => ({ ...prev, engLibrary: prev.engLibrary.map(p => (p.id === id ? { ...p, examDate: v } : p)) }));
  const bad = rows.filter(examIsBad);
  return (
    <CollapsibleCard
      title="Exam dates"
      badge={bad.length ? <span style={{ fontSize: 12, fontWeight: 700, color: '#e07a74', marginLeft: 8 }}>{bad.length} at risk</span> : null}
    >
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {rows.length === 0 && <div style={{ fontSize: 12, color: '#8f857d' }}>No active subjects. Turn some on in Setup.</div>}
        {rows.map(r => (
          <div key={r.id} className="border-b border-slate-800 last:border-0" style={{ padding: '9px 0', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ width: 3, height: 16, borderRadius: 2, background: r.color, flex: 'none' }} />
            <span style={{ flex: 1, minWidth: 180, fontSize: 14, color: '#f4efe7' }} title={r.name}>{shortSubj(r.name)}</span>
            <input
              type="date"
              value={r.exam}
              aria-label={`Exam date for ${shortSubj(r.name)}`}
              onChange={e => setExam(r.id, e.target.value)}
              style={{ background: '#110f0d', color: '#e4ded5', border: '1px solid #46403c', borderRadius: 6, padding: '2px 6px', fontSize: 12, colorScheme: 'dark' }}
            />
            {r.exam && (
              <button type="button" onClick={() => setExam(r.id, '')} aria-label="Clear exam date" style={{ ...cuBtn, padding: '2px 8px' }}>Clear</button>
            )}
            <div style={{ minWidth: 200, textAlign: 'right' }}>
              <ExamChip r={r} todayISO={todayISO} />
              {r.exam && r.status !== 'done' && r.daysLeft !== null && r.daysLeft >= 0 && (
                <div style={{ fontSize: 12, color: '#8f857d' }}>
                  {r.daysLeft === 0 ? 'exam is today' : `${r.daysLeft} day${r.daysLeft === 1 ? '' : 's'} to go`}
                  {r.status === 'late' ? `, needs about ${fmtHM(r.needPerDay)} a day` : ''}
                </div>
              )}
            </div>
          </div>
        ))}
        {bad.length > 0 && state.settings.engMode !== 'exam_first' && examInfo.fix && (
          <div style={{ paddingTop: 10, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 220, fontSize: 12, color: '#e4ded5' }}>
              {examInfo.fix === 'all'
                ? 'Studying the earliest exam first meets every exam, at the same hours a day.'
                : 'Studying the earliest exam first helps, but not every exam can be met at your current hours. Raise your daily hours or move a date.'}
            </div>
            <button type="button" onClick={onUseExamOrder} style={cuBtn}>Study earliest exam first</button>
          </div>
        )}
        {bad.length > 0 && state.settings.engMode !== 'exam_first' && !examInfo.fix && (
          <div style={{ fontSize: 12, color: '#c59b60' }}>
            Changing the study order won&apos;t fix this. Raise your daily hours or move an exam date.
          </div>
        )}
        {bad.length > 0 && state.settings.engMode === 'exam_first' && (
          <div style={{ fontSize: 12, color: '#c59b60' }}>
            Exam-date order is already on, so these exams can&apos;t all be met at your current hours. Raise your daily hours or move a date.
          </div>
        )}
      </div>
    </CollapsibleCard>
  );
}

// ============================================================================
// 4. ERROR BOUNDARY, STREAK & SHARED UI COMPONENTS
// ============================================================================
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMsg: '' };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, errorMsg: error?.message || 'Unexpected rendering error.' };
  }
  componentDidCatch(error) {
    // Error captured cleanly by ErrorBoundary
    if (error && console?.error) console.error('CourseFlow ErrorBoundary:', error);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex items-center justify-center p-6 text-zinc-100">
          <div className="max-w-md w-full bg-[#110f0d] border border-rose-500/40 rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-rose-400 font-bold text-sm">
              <AlertTriangle className="w-5 h-5" /> Something went wrong rendering CourseFlow
            </div>
            <p className="text-xs text-slate-400 tabular-nums bg-[#090707] p-3 rounded-lg border border-slate-800">
              {this.state.errorMsg}
            </p>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => this.setState({ hasError: false, errorMsg: '' })}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
              >
                Retry
              </button>
              <button
                onClick={() => {
                  // The plan that would not open is kept in Settings, Recently cleared.
                  replaceWithCopy({ ...getState(), coursePlan: null }, 'Course plan that would not open', '')
                    .then(() => { try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ } window.location.reload(); })
                    .catch(() => this.setState({ errorMsg: 'Your plan was not cleared, because this browser could not keep a copy of it. Download a backup in Settings first.' }));
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-accent-700 text-white text-xs font-semibold"
              >
                Keep a copy and start fresh
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

/** The site's one streak (src/lib/analytics.ts): any study counts, wherever it was done. */
function computeStreak() {
  const { activity, sessions } = getState();
  return { streak: studyStreak(activity, sessions), totalActiveDays: studyDays(activity, sessions).size };
}

function goalStatus(finishDate, target, remainingHrs) {
  if (!target) return null;
  if (remainingHrs <= 0.01) return { ok: true, text: 'Complete' };
  if (!finishDate) return null;
  const t = parseISO(target);
  const f = new Date(finishDate.getFullYear(), finishDate.getMonth(), finishDate.getDate());
  const diff = Math.round((t - f) / 86400000);
  if (diff > 0) return { ok: true, text: `Finishes ${diff} days before it` };
  if (diff === 0) return { ok: true, text: 'Finishes on that day' };
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysLeft = Math.max(1, Math.round((t - today) / 86400000) + 1);
  return { ok: false, text: `${-diff} days late, needs about ${fmtHM(remainingHrs / daysLeft)} a day` };
}
function GoalLine({ value, onChange, status }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 8, fontSize: 12, color: '#a9a19a' }}>
      <span>Your own finish date</span>
      <input
        type="date"
        value={value || ''}
        onChange={e => onChange(e.target.value)}
        aria-label="Target finish date"
        style={{ background: '#090707', color: '#e4ded5', border: '1px solid #25211e', borderRadius: 6, padding: '1px 4px', fontSize: 12, colorScheme: 'dark' }}
      />
      {status && <span style={{ color: status.ok ? '#8fb39c' : '#e07a74', fontWeight: 600 }}>{status.text}</span>}
      {!value && <span style={{ color: '#8f857d' }}>optional, to see whether you are on track</span>}
    </div>
  );
}

/**
 * Exhaustive Textbook & Problem Assignment Block for any Engineering Subject
 * (MAIN Read/Examples/Problems + expandable OPTIONAL + per-assignment checkbox)
 */
// One shared "hide lecture lists" switch, remembered in this browser, so a single click collapses every day.
const LEC_HIDE_KEY = 'courseflow_hide_lecture_lists';
function useLecturesHidden() {
  const read = () => { try { return localStorage.getItem(LEC_HIDE_KEY) !== '0'; } catch { return false; } };
  const [hidden, setHidden] = useState(read);
  useEffect(() => {
    const sync = () => setHidden(read());
    window.addEventListener('cf-lecs-toggle', sync);
    return () => window.removeEventListener('cf-lecs-toggle', sync);
  }, []);
  const toggle = () => {
    try { localStorage.setItem(LEC_HIDE_KEY, read() ? '0' : '1'); } catch { /* storage unavailable */ }
    window.dispatchEvent(new Event('cf-lecs-toggle'));
    setHidden(read());
  };
  return [hidden, toggle];
}

function EngLectureList({ list, checked }) {
  const [hidden, toggleHidden] = useLecturesHidden();
  if (!list || list.length === 0) return null;
  const titleStyle = { color: '#e4ded5', textDecoration: checked ? 'line-through' : 'none', flex: 1, minWidth: 0 };
  return (
    <div style={{ paddingLeft: 20, paddingTop: 4, opacity: checked ? 0.55 : 1 }}>
      <button
        type="button"
        onClick={toggleHidden}
        aria-expanded={!hidden}
        title={hidden ? 'Show the lecture lists on every day' : 'Hide the lecture lists on every day'}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12.5, color: '#a9a19a', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
      >
        {hidden ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        {hidden ? (list.length === 1 ? lectureTitle(list[0].title) : `${lectureTitle(list[0].title)}, and ${list.length - 1} more`) : 'Hide the list'}
      </button>
      {!hidden && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingTop: 3 }}>
          {list.map(l => (
            <div key={l.n} style={{ display: 'flex', alignItems: 'baseline', gap: 6, fontSize: 12, lineHeight: 1.35 }}>
              <span className="tabular-nums" style={{ color: '#a9a19a', minWidth: l.tag ? 54 : 30, whiteSpace: 'nowrap' }}>{l.tag || `L${l.n}`}</span>
              {l.watch ? (
                <a href={l.watch} style={titleStyle} title="Watch this lecture in the Course Classroom">
                  {l.title}
                </a>
              ) : l.url ? (
                <a href={l.url} target="_blank" rel="noopener noreferrer" style={titleStyle} title="Open this lecture on YouTube">
                  {l.title}
                </a>
              ) : (
                <span style={titleStyle}>{l.title}</span>
              )}
              <span className="tabular-nums" style={{ color: l.part ? '#c59b60' : '#a9a19a', whiteSpace: 'nowrap' }}>
                {l.part ? `watch ${l.span}` : fmtLecMin(l.minutes)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** "Lectures 9 to 11" for a planned block, with Paid said where some of them are. */
function blockLectures(it) {
  const ranges = it.rangeLabel.replace(/ · [^·]*$/, '').split(', ').map(spanWords).filter(Boolean);
  const words = ranges.length > 1 ? `lectures ${ranges.map(x => x.replace(/^lectures? /, '')).join(', ')}` : ranges[0] || it.rangeLabel;
  return `${words[0].toUpperCase()}${words.slice(1)}${it.paid ? `, ${it.paid} paid` : ''}`;
}

/** A planned block's ways to watch: here in the Classroom, and the course's own playlists on YouTube. */
function BlockLinks({ state, item, today }) {
  const here = playLink(state, item, today);
  const link = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-xs font-semibold';
  const site = /youtu/.test(item.url || '') ? 'YouTube' : 'Course site';
  const outside = [[item.url, item.secondaryUrl ? `${site} 1` : site], [item.secondaryUrl, `${site} 2`]].filter(([url]) => url);
  return (
    <>
      {here && <a href={here} aria-label={`Watch ${item.name} here`} className={`${link} bg-accent-600 hover:bg-accent-700 text-zinc-100`}><Play className="w-3 h-3" /> Watch</a>}
      {outside.map(([url, label]) => (
        <a key={url} href={url} target="_blank" rel="noopener noreferrer" aria-label={`${label} of ${item.name}, opens its own site`} className="inline-flex items-center px-1 text-xs text-slate-400 underline decoration-slate-700 underline-offset-4 hover:text-slate-100">
          {label}
        </a>
      ))}
    </>
  );
}

function SubjectAssignmentsBlock({ subjectId, assignments, checks, onToggleCheck, compact = false }) {
  const [openOpt, setOpenOpt] = useState({});
  const [blockOpen, setBlockOpen] = useState(false);
  if (!assignments || assignments.length === 0) return null;
  const meta = getSubjectAssignmentMeta(subjectId);
  const headerLabel = meta ? meta.label : 'Synced Textbook Assignments';
  const pages = assignments.reduce((a, r) => a + homeworkPages(r), 0);
  const moduleCount = `${assignments.length} ${assignments.length === 1 ? 'unit' : 'units'}${pages ? `, about ${pages} pages` : ''}`;
  if (!blockOpen) {
    return (
      <div className="pl-5 pt-1.5 border-t border-slate-800/80">
        <button
          onClick={() => setBlockOpen(true)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-pink-300 hover:text-pink-200"
        >
          <ChevronRight className="w-3 h-3" /> Homework due, {moduleCount}
        </button>
      </div>
    );
  }

  return (
    <div className={`${compact ? 'pl-5 pt-1.5' : 'pl-5 pt-2'} border-t border-slate-800/80 space-y-1.5`}>
      <div className="flex items-center justify-between flex-wrap gap-1">
        <button
          onClick={() => setBlockOpen(false)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-pink-300 hover:text-pink-200"
        >
          <ChevronDown className="w-3 h-3" /> {headerLabel}, {moduleCount}
        </button>
        {(subjectId === 'adc' || subjectId === 'adc_ef') && (
          <span className="tabular-nums text-xs text-slate-500">
            PDF pages: Lathi −16 · Couch −1 · Haykin −20
          </span>
        )}
      </div>
      {assignments.map(r => {
        const isDone = !!checks?.[r.id];
        const showOpt = !!openOpt[r.id];
        return (
          <div
            key={r.id}
            className={`bg-[#090707] border rounded-lg px-2.5 py-2 text-xs space-y-1 transition ${
              isDone ? 'border-emerald-500/40 bg-emerald-500/[0.04]' : 'border-pink-500/25'
            }`}
          >
            <div className="flex items-center justify-between flex-wrap gap-1.5">
              <label className="flex items-center gap-2 cursor-pointer min-w-0 flex-1">
                <input
                  type="checkbox"
                  checked={isDone}
                  onChange={() => onToggleCheck(r.id)}
                  className="w-3.5 h-3.5 accent-emerald-400 cursor-pointer shrink-0"
                  title="Mark this reading & problem assignment done"
                />
                <span className={`tabular-nums font-bold ${isDone ? 'line-through text-emerald-300' : 'text-pink-300'}`}>
                  {r.title}
                </span>
              </label>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="tabular-nums text-xs px-1.5 py-0.5 rounded-sm bg-pink-500/15 text-pink-200 border border-pink-500/30">
                  {r.unit}
                </span>
                {homeworkPages(r) > 0 && (
                  <span className="tabular-nums text-xs text-slate-400">{homeworkPages(r)} pages</span>
                )}
                <button
                  onClick={() => setOpenOpt(prev => ({ ...prev, [r.id]: !prev[r.id] }))}
                  className="tabular-nums text-xs px-1.5 py-0.5 rounded-sm bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300"
                >
                  {showOpt ? 'Hide optional books' : 'Optional books'}
                </button>
              </div>
            </div>

            <div className="text-xs text-slate-400 tabular-nums">{r.topics}</div>

            <div className="text-slate-200 leading-snug">
              <strong className="text-cyan-300 tabular-nums text-xs">Main read:</strong> {r.mainRead}
            </div>
            <div className="text-amber-200/90 leading-snug">
              <strong className="text-amber-400 tabular-nums text-xs">Examples:</strong> {r.mainExamples}
            </div>
            <div className="tabular-nums text-xs text-emerald-300 leading-snug">
              <strong className="text-emerald-400 text-xs">Problems:</strong> {r.mainProblems}
            </div>

            {showOpt && (
              <div className="mt-1.5 pt-1.5 border-t border-slate-800 space-y-1 text-xs text-slate-300">
                <div>
                  <strong className="text-violet-300 tabular-nums text-xs">Optional read:</strong> {r.optRead}
                </div>
                <div>
                  <strong className="text-violet-300 tabular-nums text-xs">OPT Examples:</strong> {r.optExamples}
                </div>
                <div className="tabular-nums text-slate-400">
                  <strong className="text-violet-300 text-xs">OPT Problems:</strong> {r.optProblems}
                </div>
                {r.note && <div className="text-xs text-amber-300/80 italic">{r.note}</div>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Today's Focus Hub: pinned command deck with Today/Next tasks, per-item checkboxes,
 * 1-click Watch links, built-in Pomodoro/Stopwatch timer, streak badge, and Revision Queue trigger.
 */
function TodayFocusHub({
  state,
  engSched,
  webSched,
  onToggleEngItem,
  onToggleWebItem,
  onToggleAssignment,
  onJumpToTabDay,
  onOpenBookmarks,
  onToast,
  sectionsCard,
}) {
  const todayISO = todayKey();
  const engFocus =
    engSched.days.find(d => d.iso === todayISO && !d.isRest) ||
    engSched.days.find(d => !d.isRest && !d.checked) ||
    null;
  const webFocus =
    webSched.days.find(d => d.iso === todayISO && !d.isRest) ||
    webSched.days.find(d => !d.isRest && !d.checked) ||
    null;

  const bmCount = (state.bookmarks || []).length;
  // Homework whose lectures you have watched (done hours plus ticked blocks) but have not ticked yet.
  const homeworkReady = useMemo(() => {
    const shown = new Set((engFocus?.items || []).flatMap(it => (it.syncedAssignments || []).map(r => r.id)));
    return state.engLibrary
      .filter(p => p.active)
      .map(p => getEffectiveEngItem(p, state.abToggles))
      .map(p => {
        let reached = Math.min(p.hrs, Math.max(0, Number(p.doneHrs) || 0));
        engSched.days.forEach(d =>
          d.items.forEach(it => {
            if (it.id === p.id && it.checked) reached = Math.max(reached, it.endRaw || 0);
          })
        );
        const list = getHomeworkReadyBy(p, reached).filter(r => !state.assignmentChecks?.[r.id] && !shown.has(r.id));
        return { p, list };
      })
      .filter(x => x.list.length > 0);
  }, [state, engSched, engFocus]);

  return (
    <CollapsibleCard
      title={sectionsCard ? "Today's sections" : engFocus && engFocus.iso !== todayISO ? 'Next up' : "Today's lectures"}
      badge={
        <div className="flex items-center gap-1.5 flex-wrap">
          {bmCount > 0 && (
          <button
            onClick={e => {
              e.stopPropagation();
              onOpenBookmarks();
            }}
            className="inline-flex items-center gap-1 tabular-nums text-xs font-bold px-2 py-0.5 rounded-full bg-violet-500/15 hover:bg-violet-500/25 border border-violet-500/40 text-violet-300 transition"
          >
            {bmCount} to revise
          </button>
          )}
        </div>
      }
    >
      <div className="grid gap-3" style={{ gridTemplateColumns: WEB_ENABLED ? 'repeat(auto-fit,minmax(320px,1fr))' : 'minmax(0,1fr)' }}>
        {/* Engineering Focus Card, or the section plan's list when Today follows that */}
        {sectionsCard || <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[13px] text-slate-300 tabular-nums">
                {engFocus
                  ? `${engFocus.iso === todayISO ? '' : `${fmtDay(engFocus.iso)}, `}${fmtHM(engFocus.usedHrs)} in all${engFocus.checkedItemsCount ? `, ${engFocus.checkedItemsCount} of ${engFocus.items.length} done` : ''}`
                  : 'Every lecture is watched.'}
              </span>
            </div>
            {engFocus && (
              <button
                onClick={() => onJumpToTabDay('eng-timeline', engFocus.dayNumber)}
                className="text-[13px] text-slate-400 underline decoration-slate-700 underline-offset-4 hover:text-slate-100"
              >
                Change this day
              </button>
            )}
          </div>
          {engFocus ? (
            <div className="rounded-xl border border-slate-800 bg-[#090707]">
              {engFocus.items.map(it => (
                <div
                  key={it.id}
                  className={`border-b border-slate-800 px-3 py-2.5 text-xs space-y-1 last:border-0 sm:px-4 ${it.checked ? 'opacity-60' : ''}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
                    <label className="flex items-center gap-2 min-w-0 flex-1 basis-72 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={it.checked}
                        onChange={() => onToggleEngItem(engFocus, it.id)}
                        className="w-3.5 h-3.5 accent-emerald-400 shrink-0 cursor-pointer"
                      />
                      <span className="w-[3px] h-4 rounded-sm shrink-0" style={{ backgroundColor: it.color }} />
                      <span className="min-w-0">
                        <strong className={`block text-[14px] font-medium ${it.checked ? 'line-through text-slate-400' : 'text-slate-100'}`}>{courseName(it.name)}</strong>
                        <span className="block text-[12.5px] text-slate-400 tabular-nums" title={it.rangeLabel}>{blockLectures(it)}</span>
                      </span>
                    </label>
                    <div className="flex flex-wrap items-center gap-1.5 max-sm:pl-6">
                      <span className="tabular-nums text-xs text-slate-400">{fmtHM(it.watchHrs)}</span>
                      <BlockLinks state={state} item={it} today={engFocus.iso === todayISO} />
                    </div>
                  </div>
                  <EngLectureList list={it.lectureList} checked={it.checked} />
                  {it.syncedAssignments && it.syncedAssignments.length > 0 && (
                    <SubjectAssignmentsBlock
                      subjectId={it.id}
                      assignments={it.syncedAssignments}
                      checks={state.assignmentChecks}
                      onToggleCheck={onToggleAssignment}
                      compact
                    />
                  )}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-slate-400">Nothing left to watch.</p>
          )}
        </div>}

        {homeworkReady.length > 0 && (
          <div style={{ gridColumn: '1 / -1' }} className="space-y-2 pt-1" role="group" aria-label="Homework ready">
            <h3 className="text-sm font-medium text-slate-100">Homework ready <span className="font-normal text-slate-400">from lectures you have watched</span></h3>
            {homeworkReady.map(({ p, list }) => (
              <div key={p.id} className="space-y-1">
                <div className="text-xs text-slate-300 flex items-center gap-1.5">
                  {courseName(p.name)}
                </div>
                <SubjectAssignmentsBlock
                  subjectId={p.id}
                  assignments={list}
                  checks={state.assignmentChecks}
                  onToggleCheck={onToggleAssignment}
                  compact
                />
              </div>
            ))}
          </div>
        )}
        {WEB_ENABLED && (
        <div className="track-web bg-[#090707] border border-amber-500/30 rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <strong className="text-xs text-amber-400">
                {webFocus
                  ? `${webFocus.iso === todayISO ? 'Today' : 'Next Up'} · Web Day ${webFocus.dayNumber} (${webFocus.dateShort})`
                  : 'Web Dev Complete'}
              </strong>
              {webFocus && webFocus.block && (
                <span className="tabular-nums text-xs text-slate-400">
                  {webFocus.checkedItemsCount}/{webFocus.block.sections.length} done · {fmtHM(webFocus.studyHrs)}
                </span>
              )}
            </div>
            {webFocus && (
              <button
                onClick={() => onJumpToTabDay('web-timeline', webFocus.dayNumber)}
                className="px-2 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 tabular-nums text-xs font-semibold text-amber-300"
              >
                Jump to Day →
              </button>
            )}
          </div>
          {webFocus && webFocus.block ? (
            <div className="space-y-1.5">
              {webFocus.block.sections.map(sec => (
                <div
                  key={sec.pos}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#110f0d] border text-xs ${
                    sec.checked ? 'border-emerald-500/35 opacity-60' : 'border-slate-800'
                  }`}
                >
                  <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sec.checked}
                      onChange={() => onToggleWebItem(webFocus, sec.pos)}
                      className="w-3.5 h-3.5 accent-emerald-400 shrink-0 cursor-pointer"
                    />
                    <span className="tabular-nums text-xs font-bold text-amber-400 shrink-0">#{sec.pos}</span>
                    <span className={`truncate font-semibold ${sec.checked ? 'line-through text-slate-400' : 'text-slate-100'}`}>
                      {sec.title}
                    </span>
                    <span className="tabular-nums text-xs text-slate-400 truncate">({sec.range})</span>
                  </label>
                  <a
                    href={sec.url || WEB_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-semibold shrink-0"
                  >
                    Watch <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500">All scheduled Web Dev sections completed.</p>
          )}
        </div>
        )}
      </div>
    </CollapsibleCard>
  );
}

function CollapsibleCard({ title, icon: Icon, accentClass = 'text-cyan-400', badge, defaultOpen = true, rightContent, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="card overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3.5 gap-2 flex-wrap sm:px-5">
        <button
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
          className="flex items-center gap-2.5 text-left flex-1 min-w-[200px]"
        >
          {Icon && <Icon className={`w-4 h-4 shrink-0 ${accentClass}`} />}
          <span className="section-title">{title}</span>
          {badge}
        </button>
        <div className="flex items-center gap-2">
          {rightContent}
          <button onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={`${open ? 'Close' : 'Open'} ${title}`} className="flex items-center justify-center p-1 text-slate-400 hover:text-white md:min-w-7">
            {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
      </div>
      {open && <div className="px-4 pb-5 space-y-3.5 sm:px-5">{children}</div>}
    </section>
  );
}

function WeekdayMatrix({ values, accentColor, onChange }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 mt-2.5">
      {WEEKDAYS.map(w => {
        const h = Number(values[w.day]) || 0;
        const isOff = h <= 0;
        return (
          <div
            key={w.day}
            className={`p-2.5 rounded-xl border transition ${
              isOff ? 'bg-rose-500/10 border-rose-500/40' : 'bg-[#110f0d] border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between text-xs mb-1.5">
              <strong className="text-slate-200">{w.label}</strong>
              <span className={`tabular-nums text-xs font-semibold ${isOff ? 'text-rose-400' : accentColor}`}>
                {isOff ? 'REST' : `${h}h`}
              </span>
            </div>
            <input aria-label={`Hours on ${w.label}`}
              type="number"
              min="0"
              max="16"
              step="0.25"
              value={h}
              onChange={e => onChange(w.day, Math.max(0, Math.min(16, Math.round((parseFloat(e.target.value) || 0) * 4) / 4)))}
              className="w-full bg-[#090707] border border-slate-700 rounded-md px-2 py-1 tabular-nums text-xs text-slate-100 focus:border-cyan-400 outline-none"
            />
          </div>
        );
      })}
    </div>
  );
}

function DateRulesPanel({ title, accentClass, chipClass, defaultHrs, defaultStart, rules, presets, onAdd, onDelete }) {
  const [label, setLabel] = useState('');
  const [start, setStart] = useState(defaultStart);
  const [end, setEnd] = useState(defaultStart);
  const [hrs, setHrs] = useState(defaultHrs);

  useEffect(() => {
    setStart(defaultStart);
    setEnd(defaultStart);
  }, [defaultStart]);

  const handleAdd = () => {
    if (!start || !end || end < start) return;
    onAdd({ id: 'r_' + Date.now(), label: label.trim() || 'Custom Block', start, end, hrs: Math.max(0, Number(hrs) || 0) });
    setLabel('');
  };

  return (
    <div className="bg-[#090707] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <strong className={`text-xs ${accentClass}`}>{title}</strong>
        <div className="flex gap-1.5 flex-wrap">
          {presets.map((pr, idx) => (
            <button
              key={idx}
              onClick={() => pr.apply()}
              className="px-2 py-1 rounded-md bg-[#1a1715] hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 transition"
            >
              {pr.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
        <input aria-label="Name of the date range"
          type="text"
          value={label}
          onChange={e => setLabel(e.target.value)}
          placeholder="Label (e.g., Midsem)"
          className="sm:col-span-12 bg-[#110f0d] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-400"
        />
        <input aria-label="Range start date"
          type="date"
          value={start}
          onChange={e => setStart(e.target.value)}
          className="sm:col-span-4 min-w-0 bg-[#110f0d] border border-slate-700 rounded-lg px-2 py-1.5 tabular-nums text-xs text-slate-100 outline-none focus:border-cyan-400"
        />
        <input aria-label="Range end date"
          type="date"
          value={end}
          onChange={e => setEnd(e.target.value)}
          className="sm:col-span-4 min-w-0 bg-[#110f0d] border border-slate-700 rounded-lg px-2 py-1.5 tabular-nums text-xs text-slate-100 outline-none focus:border-cyan-400"
        />
        <div className="sm:col-span-4 flex gap-1.5">
          <input aria-label="Hours per day in the range"
            type="number"
            min="0"
            max="16"
            step="0.25"
            value={hrs}
            onChange={e => setHrs(e.target.value)}
            className="w-16 bg-[#110f0d] border border-slate-700 rounded-lg px-2 py-1.5 tabular-nums text-xs text-slate-100 outline-none"
          />
          <button
            onClick={handleAdd}
            className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition shrink-0"
          >
            + Add
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5 pt-0.5">
        {rules.length === 0 ? (
          <span className="text-xs text-slate-500">None yet.</span>
        ) : (
          rules.map(r => (
            <span key={r.id} className={`inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border text-xs ${chipClass}`}>
              <strong>{r.label}</strong>
              <span className="tabular-nums text-xs opacity-80">{r.start} → {r.end}</span>
              <span className="tabular-nums font-bold">{r.hrs}h</span>
              <button onClick={() => onDelete(r.id)} className="text-rose-400 hover:text-rose-300 font-bold">×</button>
            </span>
          ))
        )}
      </div>
    </div>
  );
}

function Modal({ open, onClose, title, children, maxWidth = 'max-w-md' }) {
  const size = maxWidth === 'max-w-2xl' ? 'lg' : maxWidth === 'max-w-xl' ? 'md' : 'sm';
  return (
    <Dialog open={open} onClose={onClose} title={title} size={size}>
      <div className="space-y-4">{children}</div>
    </Dialog>
  );
}

/** The timeline card as one line, for every tab except Today. */
function PlanLine({ state, engSched, bySections }) {
  let text;
  if (bySections) {
    const inputs = buildSectionPlanInputs(state);
    const plan = scheduleSections({ courses: inputs.courses, prefs: normalizeSectionPrefs(state.sectionPlan), capacity: inputs.capacity, today: inputs.today });
    const left = plan.courses.reduce((a, c) => a + c.remainingSections, 0);
    text = `${left} sections left${plan.finish ? `, finished by ${fmtDay(plan.finish)}` : ''}`;
  } else {
    const left = Math.max(0, engSched.totalWatchHrs - engSched.doneWatch);
    text = engSched.finishDate ? `${left.toFixed(0)} of ${engSched.totalWatchHrs.toFixed(0)} h left, finished by ${fmtDay(fmtISO(engSched.finishDate))}` : 'Nothing is scheduled yet.';
  }
  return <p data-testid="plan-line" className="mt-1 text-[14px] text-zinc-400 tabular-nums">{text}</p>;
}

// ============================================================================
// 5. TAB 1: ENGINEERING TIMELINE VIEW
// ============================================================================
function EngTimelineView({
  state,
  setState,
  engSched,
  onToast,
  onSaveUndo,
  onOpenCatchUp,
  onToggleEngItem,
  onToggleEngDay,
  onToggleAssignment,
  bookmarkIds,
  onToggleBookmark,
  pendingJump,
  onClearPendingJump,
  part,
}) {
  const preview = useCallback(h => planPreview(state, h), [state]);
  const [viewMode, setViewMode] = useState('weeks'); // 'cards' | 'weeks'
  const [filter, setFilter] = useState('incomplete'); // 'all' | 'milestones' | 'incomplete'
  const [search, setSearch] = useState('');
  const [openNotes, setOpenNotes] = useState({});
  const [weekOpen, setWeekOpen] = useState({}); // week number -> open; unset = open only for this week
  const [menuOpen, setMenuOpen] = useState(false);
  const seenPending = useRef(new Set()); // days not finished at some point while this view was open
  const [dayOpen, setDayOpen] = useState({});
  const [jumpId, setJumpId] = useState(null);
  const [shown, setShown] = useState(14); // how many day cards to draw at once (the page was very long with every day open)

  const s = state.settings;
  const totalDays = engSched.days.length;

  useEffect(() => {
    if (pendingJump && pendingJump.tab === 'eng-timeline') {
      const id = `eng-day-${pendingJump.dayNum}`;
      setFilter('all');
      setShown(100000);
      setWeekOpen(prev => ({ ...prev, [weekOf(pendingJump.dayNum)]: true }));
      setDayOpen(prev => ({ ...prev, [pendingJump.dayNum]: true }));
      setTimeout(() => {
        const el = document.getElementById(id);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setJumpId(id);
          setTimeout(() => setJumpId(null), 1500);
        }
        onClearPendingJump();
      }, 160);
    }
  }, [pendingJump, onClearPendingJump]);

  const updateSettings = patch => {
    setState(prev => ({ ...prev, settings: { ...prev.settings, ...patch } }));
    // One speed for the plan and the player.
    if ('engSpeed' in patch || 'courseSpeeds' in patch) {
      const now = { ...s, ...patch };
      setSlice('prefs', p => ({ ...p, classroomSpeed: { ...p.classroomSpeed, ...Object.fromEntries(state.engLibrary.filter(x => x.active).map(x => [`plan:${x.id}`, speedOf(now, x.id)])) } }));
    }
  };

  const weeks = useMemo(() => weeksOf(engSched.days), [engSched.days]);
  const weekOf = dayNum => Math.max(1, weeks.findIndex(w => w.days.some(d => d.dayNumber === Number(dayNum))) + 1);
  const focusDay = engSched.days.find(d => d.iso >= todayKey()) || engSched.days[engSched.days.length - 1] || {};
  const thisWeek = weekOf(focusDay.dayNumber);
  const isWeekOpen = w => weekOpen[w] ?? w === thisWeek;

  const filtered = useMemo(() => {
    engSched.days.forEach(d => { if (!d.checked) seenPending.current.add(d.iso); });
    const q = search.trim().toLowerCase();
    return engSched.days.filter(d => {
      if (filter === 'milestones' && !(d.isFinal || d.items.some(x => x.justFinished))) return false;
      if (filter === 'incomplete' && d.checked && !seenPending.current.has(d.iso)) return false;
      if (q) {
        const hay = `day ${d.dayNumber} ${d.dateFull} ${d.ruleLabel} ${d.items
          .map(x => `${x.name} ${x.rangeLabel}`)
          .join(' ')} ${state.engDayNotes[d.iso] || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [engSched.days, filter, search, state.engDayNotes]);

  const jumpToDay = dayNum => {
    const id = `eng-day-${dayNum}`;
    setFilter('all');
    setShown(100000);
    setWeekOpen(prev => ({ ...prev, [weekOf(Number(dayNum))]: true }));
    setDayOpen(prev => ({ ...prev, [Number(dayNum)]: true }));
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setJumpId(id);
        setTimeout(() => setJumpId(null), 1500);
      }
    }, 160);
  };

  const handleRebalance = () => {
    let ok = false, lastD = null;
    const credits = {};
    const archived = [];
    engSched.days.forEach(d => {
      if (d.doneWatchHrs > EPS && d.items.length) {
        ok = true;
        lastD = d.dateObj;
        const checkedItems = d.items.filter(it => it.checked);
        checkedItems.forEach(it => {
          credits[it.id] = (credits[it.id] || 0) + it.rawHrs;
        });
        archived.push({
          id: `eh_${d.iso}_${Date.now()}`,
          iso: d.iso,
          dateFull: d.dateFull,
          usedHrs: d.doneWatchHrs,
          partial: !d.checked,
          items: checkedItems.map(it => ({ name: it.name, rangeLabel: it.rangeLabel, watchHrs: it.watchHrs, color: it.color })),
        });
      }
    });
    if (!ok) {
      onToast('Check off at least one Engineering subject or day first.', 'warn');
      return;
    }
    onSaveUndo(state);
    setState(prev => {
      const nextLib = advanceStartingPoints(prev);
      const nd = new Date(lastD.getTime());
      nd.setDate(nd.getDate() + 1);
      return {
        ...prev,
        engLibrary: nextLib,
        engHistory: [...(prev.engHistory || []), ...archived],
        engDayChecks: {},
        engItemChecks: {},
        settings: { ...prev.settings, engStartDate: fmtISO(nd) },
      };
    });
    onToast(`Archived ${archived.length} day(s) to History & rebalanced remaining Engineering!`, 'success', true);
  };

  const setDayOverride = (iso, hrs, rest) => {
    setState(prev => ({ ...prev, engDayOverrides: { ...prev.engDayOverrides, [iso]: { hrs, rest } } }));
  };

  const clearOrToggleRest = iso => {
    setState(prev => {
      const next = { ...prev.engDayOverrides };
      if (next[iso]?.rest) delete next[iso];
      else next[iso] = { hrs: 0, rest: true };
      return { ...prev, engDayOverrides: next };
    });
  };

  const setNote = (iso, val) => {
    setState(prev => ({ ...prev, engDayNotes: { ...prev.engDayNotes, [iso]: val } }));
  };

  const targetDateISO = useMemo(() => {
    const d = parseISO(s.engStartDate);
    d.setDate(d.getDate() + Math.max(0, (parseInt(s.targetEngDays, 10) || 48) - 1));
    return fmtISO(d);
  }, [s.engStartDate, s.targetEngDays]);

  const ovCount = Object.keys(state.engDayOverrides || {}).length;
  const isFiltered = filter !== 'all' || search.trim().length > 0;
  const maxGanttD = Math.max(1, engSched.finishDayNum);
  const totalW = Math.max(1, weeks.length);

  const renderDayCard = d => {
    const hasNote = !!(state.engDayNotes[d.iso] && state.engDayNotes[d.iso].trim());
    const showNote = hasNote || !!openNotes[d.iso];
    const isMod = d.capSource !== 'base';
    const cardId = `eng-day-${d.dayNumber}`;
    const unfolded = viewMode === 'cards' || !!search.trim() || (dayOpen[d.dayNumber] ?? d.iso === focusDay.iso);

    return (
      <React.Fragment key={`${d.iso}-${d.dayNumber}`}>
        <div
          id={cardId}
          className={`bg-[#090707] border rounded-xl p-3.5 space-y-2.5 transition ${
            d.checked
              ? 'border-emerald-500/45 bg-emerald-500/[0.04]'
              : isMod
              ? 'border-violet-500/45'
              : 'border-slate-800 hover:border-slate-700'
          } ${d.isRest ? 'opacity-60 border-dashed' : ''} ${jumpId === cardId ? 'ring-2 ring-cyan-400' : ''}`}
        >
          <div className={`flex items-center justify-between flex-wrap gap-2 ${unfolded ? 'pb-2 border-b border-slate-800/80' : ''}`}>
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`tabular-nums text-sm font-bold ${d.checked ? 'text-emerald-400' : 'text-cyan-300'}`}>
                {`${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.dateObj.getDay()]}, ${fmtDay(d.iso)}`}
              </span>
              <span className="tabular-nums text-xs text-slate-400">{d.isRest ? 'Day off' : `Day ${d.dayNumber}, ${fmtHM(d.usedHrs)}`}</span>
              {(state.engLibrary || []).filter(p => p.active && p.examDate === d.iso).map(p => (
                <span key={p.id} style={{ fontSize: 12, fontWeight: 700, color: '#f1bcb7', background: 'rgba(203,104,104,0.12)', border: '1px solid rgba(203,104,104,0.45)', borderRadius: 999, padding: '1px 8px' }}>
                  {shortSubj(p.name)} exam
                </span>
              ))}
              {isMod && (
                <span className="tabular-nums text-xs font-bold px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-500/40 text-violet-300">
                  {d.ruleLabel}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {unfolded && <div className="inline-flex items-center gap-1 bg-[#110f0d] border border-slate-800 rounded-lg px-2 py-0.5">
                <span className="text-xs text-slate-300">Hours</span>
                <button
                  onClick={() => {
                    const nxt = Math.max(0, Math.min(16, d.capHrs - 0.5));
                    setDayOverride(d.iso, nxt, nxt === 0);
                  }}
                  className="w-5 h-5 rounded-sm bg-[#1a1715] hover:bg-slate-700 tabular-nums text-xs font-bold text-slate-300"
                >
                  −
                </button>
                <input aria-label={`Hours on day ${d.dayNumber}`}
                  type="number"
                  min="0"
                  max="16"
                  step="0.25"
                  value={Number(d.capHrs.toFixed(2))}
                  onChange={e => {
                    const v = Math.max(0, Math.min(16, parseFloat(e.target.value) || 0));
                    setDayOverride(d.iso, v, v === 0);
                  }}
                  className="w-12 bg-[#090707] border border-slate-700 rounded-sm px-1 py-0.5 tabular-nums text-xs text-right text-slate-100 outline-none"
                />
                <button
                  onClick={() => {
                    const nxt = Math.max(0, Math.min(16, d.capHrs + 0.5));
                    setDayOverride(d.iso, nxt, nxt === 0);
                  }}
                  className="w-5 h-5 rounded-sm bg-[#1a1715] hover:bg-slate-700 tabular-nums text-xs font-bold text-slate-300"
                >
                  +
                </button>
                <button
                  onClick={() => clearOrToggleRest(d.iso)}
                  className={`ml-1 px-2 py-0.5 rounded-sm text-xs font-semibold ${
                    d.isRest ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40' : 'bg-[#1a1715] text-slate-400 hover:text-white'
                  }`}
                >
                  {d.isRest ? 'Study this day' : 'Take it off'}
                </button>
              </div>}

              {!d.isRest && (
                <button
                  onClick={() => onToggleEngDay(d.iso, d.checked)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                    d.checked
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                      : d.partialChecked
                      ? 'bg-cyan-500/15 border-cyan-500/45 text-cyan-300'
                      : 'bg-[#110f0d] border-slate-700 text-slate-300 hover:border-cyan-400'
                  }`}
                >
                  {d.checked && <Check className="w-3 h-3" />}
                  {d.checked ? 'Done' : d.partialChecked ? `${d.checkedItemsCount} of ${d.items.length} done` : 'Mark day done'}
                </button>
              )}

              {unfolded && <button
                onClick={() => setOpenNotes(prev => ({ ...prev, [d.iso]: !prev[d.iso] }))}
                className="p-1.5 rounded-lg bg-[#110f0d] border border-slate-800 hover:border-slate-600 text-slate-400 hover:text-white"
                title="Toggle Note"
              >
                <FileText className="w-3.5 h-3.5" />
              </button>}
              {viewMode === 'weeks' && !search.trim() && (
                <button
                  type="button"
                  aria-expanded={unfolded}
                  aria-label={`${unfolded ? 'Fold' : 'Show'} day ${d.dayNumber}`}
                  onClick={() => setDayOpen(prev => ({ ...prev, [d.dayNumber]: !unfolded }))}
                  className="p-1.5 rounded-lg bg-[#110f0d] border border-slate-800 hover:border-slate-600 text-slate-400 hover:text-white"
                >
                  {unfolded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          </div>

          {!unfolded ? null : !d.isRest ? (
            <div className="space-y-1.5">
              {d.items.map(it => {
                const bmKey = `eng:${it.id}:${d.iso}`;
                const isBm = bookmarkIds.has(bmKey);
                return (
                  <div
                    key={it.id}
                    className={`bg-[#110f0d] border rounded-lg px-3 py-2 text-xs space-y-1.5 transition ${
                      it.checked ? 'border-emerald-500/35 bg-emerald-500/[0.04]' : 'border-slate-800/90'
                    }`}
                  >
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <input
                          type="checkbox"
                          checked={it.checked}
                          onChange={() => onToggleEngItem(d, it.id)}
                          className="w-3.5 h-3.5 accent-emerald-400 cursor-pointer shrink-0"
                          title="Check off this subject for today"
                          aria-label={`${it.name} ${it.rangeLabel} done on day ${d.dayNumber}`}
                        />
                        <span className="w-[3px] h-4 rounded-sm shrink-0" style={{ backgroundColor: it.color }} />
                        <strong className={it.checked ? 'text-slate-500 line-through' : 'text-slate-100'}>
                          {courseName(it.name)}
                        </strong>
                        <span className={`tabular-nums ${it.checked ? 'line-through text-slate-500' : 'text-slate-400'}`} title={it.rangeLabel}>
                          {blockLectures(it)}
                        </span>
                        {it.justFinished && (
                          <span className="tabular-nums text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300">
                            Course ends
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="tabular-nums text-slate-400">
                          {fmtHM(it.watchHrs)}{Math.abs(it.rawHrs - it.watchHrs) > 0.01 ? `, ${fmtHM(it.rawHrs)} at 1x` : ''}
                        </span>
                        <BlockLinks state={state} item={it} today={d.iso === todayKey()} />
                        <button
                          onClick={() =>
                            onToggleBookmark({
                              id: bmKey,
                              track: 'eng',
                              title: `${it.name} · ${it.rangeLabel}`,
                              meta: `${fmtDay(d.iso)}, ${fmtHM(it.watchHrs)}`,
                              url: it.url || '',
                            })
                          }
                          className={`p-1 rounded-sm border transition ${
                            isBm
                              ? 'border-transparent text-amber-300'
                              : 'border-transparent text-slate-500 hover:text-slate-100'
                          }`}
                          title={isBm ? 'Remove from the topics to revise' : 'Add to the topics to revise'}
                        >
                          <Bookmark className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                    <EngLectureList list={it.lectureList} checked={it.checked} />
                    {it.syncedAssignments && it.syncedAssignments.length > 0 && (
                      <SubjectAssignmentsBlock
                        subjectId={it.id}
                        assignments={it.syncedAssignments}
                        checks={state.assignmentChecks}
                        onToggleCheck={onToggleAssignment}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-slate-500 text-center py-1">Nothing planned</div>
          )}

          {unfolded && showNote && (
            <input
              type="text"
              value={state.engDayNotes[d.iso] || ''}
              onChange={e => setNote(d.iso, e.target.value)}
              aria-label={`Note for ${d.dateShort}`}
              placeholder={`Note for ${fmtDay(d.iso)}`}
              className="w-full bg-[#110f0d] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-cyan-400"
            />
          )}
        </div>

        {d.isFinal && (
          <div className="rounded-xl p-3.5 border border-emerald-500/40 bg-emerald-500/10 tabular-nums text-xs font-bold text-emerald-300">
            Everything is finished on this day.
          </div>
        )}
      </React.Fragment>
    );
  };

  return (
    <div className="space-y-4">
      {part === 'setup' && (
      <CollapsibleCard title="Hours and order">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="inline-flex bg-[#090707] border border-slate-800 rounded-xl p-1 gap-1 flex-wrap">
            {[
              { id: 'hours', label: 'Same every day' },
              { id: 'weekday', label: 'By weekday' },
              { id: 'target', label: 'Finish by a date' },
            ].map(m => (
              <button
                key={m.id}
                onClick={() => updateSettings({ engPlanMode: m.id })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  s.engPlanMode === m.id ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-300">Starts on</span>
            <input aria-label="Engineering start date"
              type="date"
              value={s.engStartDate}
              onChange={e => updateSettings({ engStartDate: e.target.value || '2026-12-15' })}
              className="bg-[#090707] border border-slate-700 rounded-lg px-2.5 py-1 tabular-nums text-xs text-slate-100 outline-none focus:border-cyan-400"
            />
          </div>
        </div>

        {/* Mode 1: Hours / Day */}
        {s.engPlanMode === 'hours' && <HoursTry hours={s.engDailyHours} preview={preview} onUse={h => { onSaveUndo(state); updateSettings({ engDailyHours: h }); onToast(`Planned at ${h} hours a day.`, 'success', true); }} />}

        {/* Mode 2: Mon-Sun Matrix */}
        {s.engPlanMode === 'weekday' && (
          <div className="bg-[#090707] border border-slate-800 rounded-xl p-3.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <strong className="text-xs text-cyan-300">Hours each weekday. 0 is a day off.</strong>
              <div className="flex gap-1.5 flex-wrap">
                <button
                  onClick={() => updateSettings({ weekdayEng: { 1: 5, 2: 5, 3: 5, 4: 5, 5: 5, 6: 5, 0: 5 } })}
                  className="px-2 py-1 rounded-md bg-[#1a1715] border border-slate-700 text-xs font-semibold"
                >
                  5 h every day
                </button>
                <button
                  onClick={() => updateSettings({ weekdayEng: { 1: 3, 2: 3, 3: 3, 4: 3, 5: 3, 6: 6, 0: 6 } })}
                  className="px-2 py-1 rounded-md bg-[#1a1715] border border-slate-700 text-xs font-semibold"
                >
                  3 h, and 6 h at weekends
                </button>
                <button
                  onClick={() => updateSettings({ weekdayEng: { 1: 5, 2: 5, 3: 5, 4: 5, 5: 5, 6: 5, 0: 0 } })}
                  className="px-2 py-1 rounded-md bg-[#1a1715] border border-slate-700 text-xs font-semibold"
                >
                  5 h, Sunday off
                </button>
              </div>
            </div>
            <WeekdayMatrix
              values={s.weekdayEng}
              accentColor="text-cyan-300"
              onChange={(dow, val) => updateSettings({ weekdayEng: { ...s.weekdayEng, [dow]: val } })}
            />
          </div>
        )}

        {/* Mode 3: Target Days / Deadline */}
        {s.engPlanMode === 'target' && (
          <div className="bg-[#090707] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <strong className="text-xs text-cyan-300">Works out the hours a day for you</strong>
              <span className="tabular-nums text-xs font-bold px-2.5 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-300">
                {fmtHM(engSched.reqHrs)} a day
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Study days</label>
                <input aria-label="Target study days"
                  type="number"
                  min="1"
                  max="365"
                  value={s.targetEngDays}
                  onChange={e => updateSettings({ targetEngDays: Math.max(1, Math.min(365, parseInt(e.target.value, 10) || 48)) })}
                  className="w-full bg-[#110f0d] border border-slate-700 rounded-lg px-2.5 py-1.5 tabular-nums text-xs text-slate-100 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Or finish by</label>
                <input aria-label="Target finish date"
                  type="date"
                  value={targetDateISO}
                  onChange={e => {
                    const diff = Math.round((parseISO(e.target.value) - parseISO(s.engStartDate)) / 86400000) + 1;
                    updateSettings({ targetEngDays: Math.max(1, Math.min(365, diff)) });
                  }}
                  className="w-full bg-[#110f0d] border border-slate-700 rounded-lg px-2.5 py-1.5 tabular-nums text-xs text-slate-100 outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* Allocation + Speed + Date Rules */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="bg-[#090707] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-cyan-300">How courses share each day</div>
            <select aria-label="How subjects share each day"
              value={s.engMode}
              onChange={e => updateSettings({ engMode: e.target.value })}
              className="w-full bg-[#110f0d] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 outline-none cursor-pointer"
            >
              <option value="equal_reallocate">The same time each (finished courses give theirs away)</option>
              <option value="custom_weights">More time for some (set below)</option>
              <option value="equal_fixed">The same fixed time each</option>
              <option value="parallel">By how much is left in each</option>
              <option value="sequential">One course after another</option>
              <option value="exam_first">Earliest exam first</option>
            </select>

            {s.engMode === 'custom_weights' && (
              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                {(() => {
                  const activeEng = state.engLibrary.filter(p => p.active);
                  const sumW = activeEng.reduce((a, p) => a + Math.max(0.1, Number(p.customWeight) || 1), 0);
                  return activeEng.map(p => {
                    const pct = Math.round((Math.max(0.1, Number(p.customWeight) || 1) / sumW) * 100);
                    return (
                      <div key={p.id} className="flex items-center gap-2 text-xs">
                        <span className="w-40 truncate text-slate-200">{courseName(p.name)}</span>
                        <input aria-label={`Weight of ${p.name}`}
                          type="range"
                          min="0.1"
                          max="5"
                          step="0.1"
                          value={p.customWeight || 1}
                          onChange={e => {
                            const w = parseFloat(e.target.value) || 1;
                            setState(prev => ({
                              ...prev,
                              engLibrary: prev.engLibrary.map(x => (x.id === p.id ? { ...x, customWeight: w } : x)),
                            }));
                          }}
                          className="flex-1 accent-cyan-400"
                        />
                        <span className="tabular-nums w-9 text-right text-slate-300">{pct}%</span>
                      </div>
                    );
                  });
                })()}
              </div>
            )}

            <div className="flex items-center justify-between flex-wrap gap-2 pt-1">
              <span className="text-xs text-slate-400">Speed you watch at</span>
              <select
                aria-label="Speed for every course"
                value={(() => { const all = new Set(state.engLibrary.filter(p => p.active).map(p => speedOf(s, p.id))); return all.size === 1 ? [...all][0] : ''; })()}
                onChange={e => e.target.value && updateSettings({ engSpeed: Number(e.target.value), courseSpeeds: {} })}
                className="shrink-0 bg-[#110f0d] border border-slate-700 rounded-lg px-2 py-1 tabular-nums text-xs text-slate-100 outline-none"
              >
                <option value="">different</option>
                {SPEEDS.map(sp => <option key={sp} value={sp}>{sp}x</option>)}
              </select>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-slate-800">
              <div className="text-xs text-slate-400">Or one course at its own speed. Changing the speed in the player changes it here too. YouTube normally stops at 2x.</div>
              {state.engLibrary.filter(p => p.active).map(p => (
                <label key={p.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="min-w-0 truncate text-slate-200">{p.name}</span>
                  <select
                    aria-label={`Speed for ${p.name}`}
                    value={speedOf(s, p.id)}
                    onChange={e => {
                      const v = Number(e.target.value);
                      const own = { ...(s.courseSpeeds || {}) };
                      if (v === (Number(s.engSpeed) || 1)) delete own[p.id];
                      else own[p.id] = v;
                      updateSettings({ courseSpeeds: own });
                    }}
                    className="shrink-0 bg-[#110f0d] border border-slate-700 rounded-lg px-2 py-1 tabular-nums text-xs text-slate-100 outline-none"
                  >
                    {SPEEDS.map(sp => <option key={sp} value={sp}>{sp}x</option>)}
                  </select>
                </label>
              ))}
            </div>

          </div>

          <details open={state.engDateRules.length > 0} className="self-start"><summary className="cursor-pointer py-2 text-[13px] text-slate-300 hover:text-slate-50">Exam weeks and breaks</summary>
          <DateRulesPanel
            title="Different hours between two dates"
            accentClass="text-violet-300"
            chipClass="bg-violet-500/15 border-violet-500/40 text-violet-200"
            defaultHrs={7}
            defaultStart={s.engStartDate}
            rules={state.engDateRules}
            presets={[
              {
                label: 'Exam week, 8 h',
                apply: () => {
                  const s1 = parseISO(s.engStartDate);
                  s1.setDate(s1.getDate() + 7);
                  const e1 = new Date(s1.getTime());
                  e1.setDate(e1.getDate() + 6);
                  setState(prev => ({
                    ...prev,
                    engDateRules: [...prev.engDateRules, { id: 'er_' + Date.now(), label: 'Exam Week', start: fmtISO(s1), end: fmtISO(e1), hrs: 8 }],
                  }));
                },
              },
              {
                label: 'Two days off',
                apply: () => {
                  const s1 = parseISO(s.engStartDate);
                  s1.setDate(s1.getDate() + 7);
                  const e1 = new Date(s1.getTime());
                  e1.setDate(e1.getDate() + 1);
                  setState(prev => ({
                    ...prev,
                    engDateRules: [...prev.engDateRules, { id: 'er_' + Date.now(), label: '2d Break', start: fmtISO(s1), end: fmtISO(e1), hrs: 0 }],
                  }));
                },
              },
            ]}
            onAdd={rule => setState(prev => ({ ...prev, engDateRules: [...prev.engDateRules, rule] }))}
            onDelete={rid => setState(prev => ({ ...prev, engDateRules: prev.engDateRules.filter(r => r.id !== rid) }))}
          />
          </details>
        </div>
        <GoalLine value={state.goalDates?.eng} onChange={v => setState(prev => ({ ...prev, goalDates: { ...(prev.goalDates || {}), eng: v } }))} status={goalStatus(engSched.finishDate, state.goalDates?.eng, engSched.totalWatchHrs - engSched.doneWatch)} />
      </CollapsibleCard>
      )}

      {part === 'weeks' && (<>
      <CollapsibleCard
        title="When each course ends"
        defaultOpen={false}
        badge={<span className="tabular-nums text-xs text-slate-400">{engSched.finishDayNum} study days</span>}
      >
        <div className="space-y-2">
          {engSched.engStats.map(st => {
            const left = st.done ? 0 : ((st.firstD - 1) / maxGanttD) * 100;
            const width = st.done ? 100 : Math.max(4, ((st.lastD - st.firstD + 1) / maxGanttD) * 100);
            return (
              <div key={st.p.id} className="bg-[#090707] border border-slate-800 rounded-xl p-2.5 space-y-1.5">
                <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
                  <strong className="text-slate-100">{courseName(st.p.name)}</strong>
                  <span className="tabular-nums text-xs text-slate-400">
                    {st.done
                      ? 'Finished'
                      : `${fmtHM(st.p.hrs)}, ends ${fmtDay(fmtISO(st.lastDate))}`}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-950 rounded-full relative overflow-hidden">
                  <div
                    className="absolute top-0 h-full rounded-full transition-all duration-300"
                    style={{ left: `${left}%`, width: `${width}%`, background: 'var(--silver)' }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </CollapsibleCard>

      {/* 2B. Completed Engineering History Log (Preserved on Rebalance) */}
      {(state.engHistory || []).length > 0 && (
        <CollapsibleCard
          title="Days done before you replanned"
          defaultOpen={false}
          badge={
            <span className="tabular-nums text-xs px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300">
              {state.engHistory.length} days · {fmtHM(state.engHistory.reduce((a, h) => a + (h.usedHrs || 0), 0))} logged
            </span>
          }
        >
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {[...state.engHistory].reverse().map(h => (
              <div key={h.id} className="bg-[#090707] border border-emerald-500/30 rounded-xl p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <strong className="tabular-nums text-emerald-300">
                    ✓ {h.dateFull} {h.partial && <span className="text-cyan-300 font-normal">(Partial Day)</span>}
                  </strong>
                  <span className="tabular-nums text-slate-300 font-bold">{fmtHM(h.usedHrs)} logged</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(h.items || []).map((it, idx) => (
                    <span key={idx} className="px-2 py-0.5 rounded-sm bg-[#110f0d] border border-slate-800 tabular-nums text-xs" style={{ color: it.color }}>
                      {it.name}: {it.rangeLabel} ({fmtHM(it.watchHrs)})
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </CollapsibleCard>
      )}

      {/* 3. Complete Engineering Daily Schedule */}
      <section className="card p-4 sm:p-5 space-y-3.5">
        {engSched.zeroWarning && (
          <div className="rounded-xl p-3 bg-amber-500/15 border border-amber-500/45 text-amber-200 text-xs">
            {engSched.zeroWarning}
          </div>
        )}

        {/* Controls & Search */}
        <div className="flex items-center justify-between flex-wrap gap-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="section-title">Day by day</h2>
            <div className="inline-flex bg-[#090707] border border-slate-800 rounded-xl p-1 gap-1">
              {[
                { id: 'weeks', label: 'By week' },
                { id: 'cards', label: 'Every day open' },
              ].map(v => (
                <button
                  key={v.id}
                  onClick={() => setViewMode(v.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    viewMode === v.id ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                aria-label="Search the schedule"
                placeholder="Search subject, lecture, date..."
                className="bg-[#090707] border border-slate-700 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-cyan-400 w-48"
              />
            </div>
            <button
              type="button"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(o => !o)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#090707] border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200"
            >
              Filter and rebalance {menuOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        {menuOpen && (
        <div className="space-y-2.5">
        <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => onOpenCatchUp('eng')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs font-semibold"
              title="Missed a day? Spread what you have not ticked over the coming days"
            >
              <FastForward className="w-3.5 h-3.5" /> Replan from today
            </button>
            <button
              onClick={handleRebalance}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Start again from the last day done
            </button>
            {isFiltered && (
              <button
                onClick={() => {
                  setFilter('all');
                  setSearch('');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-semibold"
              >
                Show every day
              </button>
            )}
            {ovCount > 0 && (
              <button
                onClick={() => {
                  onSaveUndo(state);
                  setState(prev => ({ ...prev, engDayOverrides: {} }));
                  onToast('Every day is back to the usual hours.', 'info', true);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-semibold"
              >
                Clear the {ovCount} days you changed
              </button>
            )}
            {viewMode === 'weeks' && (
              <>
                <button
                  onClick={() => setWeekOpen(Object.fromEntries(Array.from({ length: totalW }, (_, i) => [i + 1, true])))}
                  className="px-2.5 py-1.5 rounded-lg bg-[#1a1715] border border-slate-700 text-xs font-semibold"
                >
                  Open all weeks
                </button>
                <button
                  onClick={() => setWeekOpen(Object.fromEntries(Array.from({ length: totalW }, (_, i) => [i + 1, false])))}
                  className="px-2.5 py-1.5 rounded-lg bg-[#1a1715] border border-slate-700 text-xs font-semibold"
                >
                  Close all weeks
                </button>
              </>
            )}
        </div>

        {/* Filter & Quick Jump Bar */}
        <div className="bg-[#090707] border border-slate-800 rounded-xl p-2.5 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-slate-400">Show</span>
            {[
              { id: 'all', label: 'All days' },
              { id: 'milestones', label: 'Days a course ends' },
              { id: 'incomplete', label: 'Not done yet' },
            ].map(f => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`px-2.5 py-1 rounded-md tabular-nums text-xs font-semibold border transition ${
                  filter === f.id
                    ? 'bg-cyan-400 border-cyan-400 text-slate-950'
                    : 'bg-[#110f0d] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
            <span className="tabular-nums text-xs text-slate-400 ml-1">
              {`${filtered.length} of ${totalDays} days`}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-slate-400">Go to</span>
            <select aria-label="Jump to week"
              onChange={e => {
                if (e.target.value) {
                  jumpToDay(e.target.value);
                  e.target.value = '';
                }
              }}
              className="bg-[#110f0d] border border-slate-700 rounded-md px-2 py-1 tabular-nums text-xs text-slate-200 outline-none cursor-pointer"
            >
              <option value="">a week</option>
              {weeks.map((w, i) => (
                <option key={w.key} value={(w.days.find(d => d.dayNumber) || {}).dayNumber}>
                  Week {i + 1}, from {fmtDay(w.days[0].iso)}
                </option>
              ))}
            </select>
            <button
              onClick={() => jumpToDay(1)}
              className="px-2 py-1 rounded-md bg-[#110f0d] border border-slate-800 tabular-nums text-xs text-slate-300 hover:text-white"
            >
              First day
            </button>
            {totalDays > 0 && (
              <button
                onClick={() => jumpToDay(engSched.finishDayNum)}
                className="px-2 py-1 rounded-md bg-[#110f0d] border border-emerald-500/40 tabular-nums text-xs text-emerald-300"
              >
                Last day
              </button>
            )}
          </div>
        </div>
        </div>
        )}

        {/* Schedule Content */}
        {filtered.length === 0 ? (
          <div className="bg-[#090707] border border-slate-800 rounded-xl p-8 text-center text-slate-400 text-xs">
            No days match.
          </div>
        ) : viewMode === 'weeks' ? (
          <div className="space-y-3">
            {weeks.map((w, i) => [i + 1, w.days.filter(d => filtered.includes(d))]).filter(([, list]) => list.length).map(([wk, wkDays]) => {
              const isCol = !isWeekOpen(wk);
              const sumH = wkDays.reduce((a, d) => a + d.usedHrs, 0);
              return (
                <div key={wk} className="border border-slate-800 rounded-xl bg-[#090707]/50 overflow-hidden">
                  <button
                    onClick={() => setWeekOpen(prev => ({ ...prev, [wk]: isCol }))}
                    aria-expanded={!isCol}
                    className="w-full px-4 py-2.5 bg-[#1a1715] flex items-center justify-between flex-wrap gap-2 text-left"
                  >
                    <strong className="tabular-nums text-xs text-white">
                      Week {wk}{' '}
                      <span className="text-slate-400 font-normal">
                        {fmtDay(wkDays[0].iso)}{wkDays.length > 1 ? ` to ${fmtDay(wkDays[wkDays.length - 1].iso)}` : ''}
                      </span>
                    </strong>
                    <span className="tabular-nums text-xs text-cyan-300 flex items-center gap-1">
                      {fmtHM(sumH)} {isCol ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                  {!isCol && <div className="p-3 space-y-2.5">{wkDays.map(renderDayCard)}</div>}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2.5">
            {(search.trim() ? filtered : filtered.slice(0, shown)).map(renderDayCard)}
            {!search.trim() && filtered.length > shown && (
              <div className="flex items-center justify-center gap-2 py-2 flex-wrap">
                <button
                  onClick={() => setShown(n => n + 14)}
                  className="px-3 py-1.5 rounded-lg bg-[#090707] border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200"
                >
                  Show 14 more
                </button>
                <button
                  onClick={() => setShown(100000)}
                  className="px-3 py-1.5 rounded-lg bg-[#090707] border border-slate-800 hover:border-slate-600 text-xs font-semibold text-slate-400"
                >
                  Show all {filtered.length} days
                </button>
              </div>
            )}
          </div>
        )}
      </section>
      </>)}
    </div>
  );
}

// ============================================================================
// 6. TAB 2: ALGOCAMP TIMELINE VIEW
// ============================================================================
function AlgoTimelineView({
  track = WEB_TRACK,
  state,
  setState,
  engSched,
  algoSched,
  onToast,
  onSaveUndo,
  onOpenCatchUp,
  onToggleAlgoItem,
  onToggleAlgoDay,
  bookmarkIds,
  onToggleBookmark,
  pendingJump,
  onClearPendingJump,
}) {
  const T = track;
  const [viewMode, setViewMode] = useState('cards');
  const [filter, setFilter] = useState('incomplete');
  const [search, setSearch] = useState('');
  const [openNotes, setOpenNotes] = useState({});
  const [collapsedWeeks, setCollapsedWeeks] = useState({});
  const [jumpId, setJumpId] = useState(null);
  const [shown, setShown] = useState(14); // how many day cards to draw at once (the page was very long with every day open)

  const s = state.settings;
  const totalDays = algoSched.days.length;

  useEffect(() => {
    if (pendingJump && pendingJump.tab === T.jumpTab) {
      const id = `algo-day-${pendingJump.dayNum}`;
      setFilter('all');
      setShown(100000);
      setTimeout(() => {
        const el = document.getElementById(id);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setJumpId(id);
          setTimeout(() => setJumpId(null), 1500);
        }
        onClearPendingJump();
      }, 160);
    }
  }, [pendingJump, onClearPendingJump]);

  const updateSettings = patch => {
    setState(prev => ({ ...prev, settings: { ...prev.settings, ...patch } }));
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return algoSched.days.filter(d => {
      if (filter === 'milestones' && !(d.isFinal || d.phaseTransition)) return false;
      if (filter === 'incomplete' && d.checked) return false;
      if (q) {
        const hay = `day ${d.dayNumber} ${d.dateFull} ${d.ruleLabel} ${
          d.block ? d.block.sections.map(sec => `${sec.phase} #${sec.pos} ${sec.title} ${sec.range}`).join(' ') : ''
        } ${state.algoDayNotes[d.iso] || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [algoSched.days, filter, search, state.algoDayNotes]);

  const jumpToDay = dayNum => {
    const id = `algo-day-${dayNum}`;
    setFilter('all');
    setShown(100000);
    setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        setJumpId(id);
        setTimeout(() => setJumpId(null), 1500);
      }
    }, 160);
  };

  const handleStartAfterEng = () => {
    if (!engSched.finishDate) {
      onToast('Engineering has no scheduled end date.', 'warn');
      return;
    }
    const nd = new Date(engSched.finishDate.getTime());
    nd.setDate(nd.getDate() + 1);
    updateSettings({ algoStartDate: fmtISO(nd) });
    onToast(`${T.name} now starts ${fmtShortDate(nd)} (right after Engineering)!`, 'success');
  };

  const handleRebalance = () => {
    let ok = false, lastD = null, totalCreditSec = 0;
    const archived = [];
    algoSched.days.forEach(d => {
      if (d.doneRawSec > 0.5 && d.block) {
        ok = true;
        lastD = d.dateObj;
        totalCreditSec += d.doneRawSec;
        const checkedSecs = d.block.sections.filter(sc => sc.checked);
        archived.push({
          id: `ah_${d.iso}_${Date.now()}`,
          iso: d.iso,
          dateFull: d.dateFull,
          studyHrs: d.doneStudyHrs,
          partial: !d.checked,
          sections: checkedSecs.map(sc => ({ pos: sc.pos, title: sc.title, range: sc.range, phase: sc.phase })),
        });
      }
    });
    if (!ok) {
      onToast(`Check off at least one ${T.name} section or day first.`, 'warn');
      return;
    }
    onSaveUndo(state);
    setState(prev => {
      let rem = totalCreditSec;
      const nextSecs = prev.algoSections.map(sec => {
        if (!sec.active || rem <= 0.5) return sec;
        const tot = getAlgoSecRawSec(sec, prev.settings.algoBasis);
        const left = Math.max(0, tot - (Number(sec.doneSec) || 0));
        const add = Math.min(left, rem);
        rem -= add;
        return { ...sec, doneSec: Math.round((Number(sec.doneSec) || 0) + add) };
      });
      const nd = new Date(lastD.getTime());
      nd.setDate(nd.getDate() + 1);
      return {
        ...prev,
        algoSections: nextSecs,
        algoHistory: [...(prev.algoHistory || []), ...archived],
        algoDayChecks: {},
        algoItemChecks: {},
        settings: { ...prev.settings, algoStartDate: fmtISO(nd) },
      };
    });
    onToast(`Archived ${archived.length} day(s) & rebalanced remaining ${T.name}!`, 'success', true);
  };

  const setDayOverride = (iso, hrs, rest) => {
    setState(prev => ({ ...prev, algoDayOverrides: { ...prev.algoDayOverrides, [iso]: { hrs, rest } } }));
  };

  const clearOrToggleRest = iso => {
    setState(prev => {
      const next = { ...prev.algoDayOverrides };
      if (next[iso]?.rest) delete next[iso];
      else next[iso] = { hrs: 0, rest: true };
      return { ...prev, algoDayOverrides: next };
    });
  };

  const setNote = (iso, val) => {
    setState(prev => ({ ...prev, algoDayNotes: { ...prev.algoDayNotes, [iso]: val } }));
  };

  const targetDateISO = useMemo(() => {
    const d = parseISO(s.algoStartDate);
    d.setDate(d.getDate() + Math.max(0, (parseInt(s.targetAlgoDays, 10) || 141) - 1));
    return fmtISO(d);
  }, [s.algoStartDate, s.targetAlgoDays]);

  const ovCount = Object.keys(state.algoDayOverrides || {}).length;
  const isFiltered = filter !== 'all' || search.trim().length > 0;
  const maxGanttD = Math.max(1, algoSched.finishDayNum);
  const totalW = Math.max(1, Math.ceil(totalDays / 7));

  const renderDayCard = d => {
    const hasNote = !!(state.algoDayNotes[d.iso] && state.algoDayNotes[d.iso].trim());
    const showNote = hasNote || !!openNotes[d.iso];
    const isMod = d.capSource !== 'base';
    const cardId = `algo-day-${d.dayNumber}`;

    return (
      <React.Fragment key={`${d.iso}-${d.dayNumber}`}>
        <div
          id={cardId}
          className={`bg-[#090707] border rounded-xl p-3.5 space-y-2.5 transition ${
            d.checked
              ? 'border-emerald-500/45 bg-emerald-500/[0.04]'
              : isMod
              ? 'border-amber-500/45'
              : 'border-slate-800 hover:border-slate-700'
          } ${d.isRest ? 'opacity-60 border-dashed' : ''} ${jumpId === cardId ? 'ring-2 ring-amber-400' : ''}`}
        >
          <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-slate-800/80">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`tabular-nums text-sm font-bold ${d.checked ? 'text-emerald-400' : 'text-amber-400'}`}>
                {d.isRest ? 'REST' : `${T.short} Day ${d.dayNumber}`}
              </span>
              <span className="tabular-nums text-xs text-slate-300">{d.dateFull}</span>
              {!d.isRest && <span className="tabular-nums text-xs font-bold text-white">{fmtHM(d.studyHrs)} study</span>}
              {d.phaseTransition && (
                <span className="tabular-nums text-xs font-bold px-2 py-0.5 rounded-full bg-violet-500/15 border border-violet-500/40 text-violet-300">
                  ➔ {d.phaseTransition}
                </span>
              )}
              {isMod && (
                <span className="tabular-nums text-xs font-bold px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300">
                  ● {d.ruleLabel}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <div className="inline-flex items-center gap-1 bg-[#110f0d] border border-slate-800 rounded-lg px-2 py-0.5">
                <span className="tabular-nums text-xs text-amber-400">Hrs</span>
                <button
                  onClick={() => {
                    const nxt = Math.max(0, Math.min(16, d.capHrs - 0.5));
                    setDayOverride(d.iso, nxt, nxt === 0);
                  }}
                  className="w-5 h-5 rounded-sm bg-[#1a1715] hover:bg-slate-700 tabular-nums text-xs font-bold text-slate-300"
                >
                  −
                </button>
                <input aria-label={`Hours on day ${d.dayNumber}`}
                  type="number"
                  min="0"
                  max="16"
                  step="0.25"
                  value={Number(d.capHrs.toFixed(2))}
                  onChange={e => {
                    const v = Math.max(0, Math.min(16, parseFloat(e.target.value) || 0));
                    setDayOverride(d.iso, v, v === 0);
                  }}
                  className="w-12 bg-[#090707] border border-slate-700 rounded-sm px-1 py-0.5 tabular-nums text-xs text-right text-slate-100 outline-none"
                />
                <button
                  onClick={() => {
                    const nxt = Math.max(0, Math.min(16, d.capHrs + 0.5));
                    setDayOverride(d.iso, nxt, nxt === 0);
                  }}
                  className="w-5 h-5 rounded-sm bg-[#1a1715] hover:bg-slate-700 tabular-nums text-xs font-bold text-slate-300"
                >
                  +
                </button>
                <button
                  onClick={() => clearOrToggleRest(d.iso)}
                  className={`ml-1 px-2 py-0.5 rounded-sm text-xs font-semibold ${
                    d.isRest ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40' : 'bg-[#1a1715] text-slate-400 hover:text-white'
                  }`}
                >
                  {d.isRest ? 'Undo Rest' : 'Rest'}
                </button>
              </div>

              {!d.isRest && (
                <button
                  onClick={() => onToggleAlgoDay(d.iso, d.checked)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                    d.checked
                      ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-300'
                      : d.partialChecked
                      ? 'bg-amber-500/15 border-amber-500/45 text-amber-300'
                      : 'bg-[#110f0d] border-slate-700 text-slate-300 hover:border-amber-400'
                  }`}
                >
                  <Check className="w-3 h-3" />
                  {d.checked
                    ? 'Done'
                    : d.partialChecked
                    ? `${d.checkedItemsCount}/${d.block?.sections?.length || 0} Done`
                    : 'Mark Done'}
                </button>
              )}

              <button
                onClick={() => setOpenNotes(prev => ({ ...prev, [d.iso]: !prev[d.iso] }))}
                className="p-1.5 rounded-lg bg-[#110f0d] border border-slate-800 hover:border-slate-600 text-slate-400 hover:text-white"
                title="Toggle Note"
              >
                <FileText className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!d.isRest && d.block ? (
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                {d.block.phaseIds.map(pid => (
                  <span
                    key={pid}
                    className="tabular-nums text-xs font-bold px-2 py-0.5 rounded-full border"
                    style={{
                      backgroundColor: `${ALGO_PHASE_MAP[pid].color}22`,
                      borderColor: `${ALGO_PHASE_MAP[pid].color}66`,
                      color: ALGO_PHASE_MAP[pid].color,
                    }}
                  >
                    {pid}
                  </span>
                ))}
                <span className="tabular-nums text-xs font-bold text-white">{d.block.rangeLabel}</span>
                <span className="tabular-nums text-xs text-slate-400">({fmtHMFromSec(d.rawSec)} raw video)</span>
              </div>

              <div className="space-y-1.5">
                {d.block.sections.map(sec => {
                  const bmKey = `${T.key}:${sec.pos}:${d.iso}`;
                  const isBm = bookmarkIds.has(bmKey);
                  return (
                    <div
                      key={sec.pos}
                      className={`flex items-center justify-between flex-wrap gap-2 bg-[#110f0d] border rounded-lg px-3 py-2 text-xs transition ${
                        sec.checked ? 'border-emerald-500/35 bg-emerald-500/[0.04]' : 'border-slate-800/90'
                      }`}
                    >
                      <label className="flex items-center gap-2 flex-wrap flex-1 min-w-[200px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={sec.checked}
                          onChange={() => onToggleAlgoItem(d, sec.pos)}
                          className="w-3.5 h-3.5 accent-emerald-400 cursor-pointer shrink-0"
                        />
                        <strong className="tabular-nums text-amber-400">#{sec.pos}</strong>
                        <span className={sec.checked ? 'line-through text-slate-500' : 'text-slate-100'}>{sec.title}</span>
                        <span className="tabular-nums text-xs text-slate-400">({sec.range})</span>
                      </label>

                      <div className="flex items-center gap-1.5">
                        <a
                          href={sec.url || T.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-sm bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold"
                        >
                          Watch <ExternalLink className="w-2.5 h-2.5" />
                        </a>
                        <button
                          onClick={() =>
                            onToggleBookmark({
                              id: bmKey,
                              track: T.key,
                              title: `#${sec.pos} ${sec.title} (${sec.range})`,
                              meta: `${T.short} Day ${d.dayNumber} (${d.dateShort}) · ${sec.phase}`,
                              url: sec.url || T.url,
                            })
                          }
                          className={`p-1 rounded-sm border transition ${
                            isBm
                              ? 'bg-violet-500/20 border-violet-500/50 text-violet-300'
                              : 'bg-[#090707] border-slate-800 text-slate-500 hover:text-violet-300'
                          }`}
                          title={isBm ? 'Remove from Revision Queue' : 'Bookmark as Hard Topic'}
                        >
                          <Bookmark className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="text-xs text-slate-500 text-center py-1">{T.name} Rest Day (0h)</div>
          )}

          {showNote && (
            <input aria-label={`Note for ${d.dateShort}`}
              type="text"
              value={state.algoDayNotes[d.iso] || ''}
              onChange={e => setNote(d.iso, e.target.value)}
              placeholder={`${T.name} note for ${d.dateShort}...`}
              className="w-full bg-[#110f0d] border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-amber-400"
            />
          )}
        </div>

        {d.isFinal && (
          <div className="rounded-xl p-3.5 border border-amber-500/40 bg-amber-500/10 tabular-nums text-xs font-bold text-amber-300">
            🏆 ALGOCAMP TIMELINE 100% COMPLETE ON DAY {d.dayNumber} ({d.dateFull})!
          </div>
        )}
      </React.Fragment>
    );
  };

  return (
    <div className="space-y-4">
      <CollapsibleCard
        title={`${T.label} Planning Studio`}
        defaultOpen={false}
        icon={Code2}
        accentClass="text-amber-400"
        badge={
          <span className="tabular-nums text-xs font-bold px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300">
            {algoSched.finishDayNum}d · {algoSched.totalStudyHrs.toFixed(1)}h
          </span>
        }
      >
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="inline-flex bg-[#090707] border border-slate-800 rounded-xl p-1 gap-1 flex-wrap">
            {[
              { id: 'hours', label: '1. Hours / Day' },
              { id: 'weekday', label: '2. Mon–Sun Matrix' },
              { id: 'target', label: '3. Target Days / Deadline' },
            ].map(m => (
              <button
                key={m.id}
                onClick={() => updateSettings({ algoPlanMode: m.id })}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  s.algoPlanMode === m.id ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <label className="text-xs font-semibold text-amber-400">{T.short} Start Date:</label>
            <input aria-label="Web Dev start date"
              type="date"
              value={s.algoStartDate}
              onChange={e => updateSettings({ algoStartDate: e.target.value || '2026-12-15' })}
              className="bg-[#090707] border border-slate-700 rounded-lg px-2.5 py-1 tabular-nums text-xs text-slate-100 outline-none focus:border-amber-400"
            />
            <button
              onClick={handleStartAfterEng}
              className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold"
            >
              Start After Eng Finishes
            </button>
            <button
              onClick={() => {
                updateSettings({ algoStartDate: s.engStartDate });
                onToast(`Matched ${T.name} start date to Engineering.`);
              }}
              className="px-2 py-1 rounded-lg bg-[#1a1715] hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-semibold"
            >
              Match Eng Start
            </button>
          </div>
        </div>

        {s.algoPlanMode === 'hours' && (
          <div className="bg-[#090707] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <strong className="text-xs text-amber-400">{T.name} Daily Hours (~{s.algoDailyHours}h/day)</strong>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {[1.5, 2, 3, 4, 6, 8].map(h => (
                  <button
                    key={h}
                    onClick={() => updateSettings({ algoDailyHours: h })}
                    className={`px-2 py-1 rounded-md tabular-nums text-xs font-semibold border transition ${
                      Math.abs(s.algoDailyHours - h) < 0.01
                        ? 'bg-amber-400 border-amber-400 text-slate-950'
                        : 'bg-[#110f0d] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {h}h
                  </button>
                ))}
                <input aria-label="Web Dev hours per day"
                  type="number"
                  min="0"
                  max="16"
                  step="0.25"
                  value={s.algoDailyHours}
                  onChange={e =>
                    updateSettings({
                      algoDailyHours: Math.max(0, Math.min(16, Math.round((parseFloat(e.target.value) || 0) * 4) / 4)),
                    })
                  }
                  className="w-16 ml-1 bg-[#110f0d] border border-slate-700 rounded-lg px-2 py-1 tabular-nums text-xs text-right text-amber-300 outline-none"
                />
              </div>
            </div>
            <input aria-label="Web Dev hours per day slider"
              type="range"
              min="0"
              max="16"
              step="0.25"
              value={s.algoDailyHours}
              onChange={e => updateSettings({ algoDailyHours: parseFloat(e.target.value) || 0 })}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </div>
        )}

        {s.algoPlanMode === 'weekday' && (
          <div className="bg-[#090707] border border-slate-800 rounded-xl p-3.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <strong className="text-xs text-amber-400">{T.name} Hours by Weekday (0h = Rest Day)</strong>
              <div className="flex gap-1.5 flex-wrap">
                <button
                  onClick={() => updateSettings({ weekdayAlgo: { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 0: 2 } })}
                  className="px-2 py-1 rounded-md bg-[#1a1715] border border-slate-700 text-xs font-semibold"
                >
                  Uniform 2h
                </button>
                <button
                  onClick={() => updateSettings({ weekdayAlgo: { 1: 1.5, 2: 1.5, 3: 1.5, 4: 1.5, 5: 1.5, 6: 5, 0: 5 } })}
                  className="px-2 py-1 rounded-md bg-[#1a1715] border border-slate-700 text-xs font-semibold"
                >
                  Wkdays 1.5h / Wknd 5h
                </button>
                <button
                  onClick={() => updateSettings({ weekdayAlgo: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 6, 0: 6 } })}
                  className="px-2 py-1 rounded-md bg-[#1a1715] border border-slate-700 text-xs font-semibold"
                >
                  Weekends Only (6h)
                </button>
              </div>
            </div>
            <WeekdayMatrix
              values={s.weekdayAlgo}
              accentColor="text-amber-400"
              onChange={(dow, val) => updateSettings({ weekdayAlgo: { ...s.weekdayAlgo, [dow]: val } })}
            />
          </div>
        )}

        {s.algoPlanMode === 'target' && (
          <div className="bg-[#090707] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <strong className="text-xs text-amber-400">Reverse-Calculate {T.name} Hours from Deadline</strong>
              <span className="tabular-nums text-xs font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300">
                Req: {algoSched.reqHrs.toFixed(2)}h/day
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Target {T.name} Study Days</label>
                <input aria-label="Target study days"
                  type="number"
                  min="1"
                  max="400"
                  value={s.targetAlgoDays}
                  onChange={e => updateSettings({ targetAlgoDays: Math.max(1, Math.min(400, parseInt(e.target.value, 10) || 141)) })}
                  className="w-full bg-[#110f0d] border border-slate-700 rounded-lg px-2.5 py-1.5 tabular-nums text-xs text-slate-100 outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Or Target Finish Date</label>
                <input aria-label="Target finish date"
                  type="date"
                  value={targetDateISO}
                  onChange={e => {
                    const diff = Math.round((parseISO(e.target.value) - parseISO(s.algoStartDate)) / 86400000) + 1;
                    updateSettings({ targetAlgoDays: Math.max(1, Math.min(400, diff)) });
                  }}
                  className="w-full bg-[#110f0d] border border-slate-700 rounded-lg px-2.5 py-1.5 tabular-nums text-xs text-slate-100 outline-none"
                />
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="bg-[#090707] border border-slate-800 rounded-xl p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-amber-400">Playback Speed, Coding Buffer &amp; Basis</div>
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs text-slate-400">Speed:</span>
              <div className="flex gap-1.5 flex-wrap">
                {SPEEDS.map(sp => (
                  <button
                    key={sp}
                    onClick={() => updateSettings({ algoSpeed: sp })}
                    className={`px-2.5 py-1 rounded-md tabular-nums text-xs font-semibold border transition ${
                      Math.abs(s.algoSpeed - sp) < 0.01
                        ? 'bg-amber-400 border-amber-400 text-slate-950'
                        : 'bg-[#110f0d] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {sp}x
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-xs text-slate-400">Coding Buffer:</span>
              <div className="flex gap-1.5 items-center flex-wrap">
                {[
                  { v: 1.0, lbl: '1.0x Watch' },
                  { v: 1.2, lbl: '1.2x Notes' },
                  { v: 1.4, lbl: '1.4x Build' },
                ].map(cb => (
                  <button
                    key={cb.v}
                    onClick={() => updateSettings({ algoCodingBuffer: cb.v })}
                    className={`px-2 py-1 rounded-md tabular-nums text-xs font-semibold border transition ${
                      Math.abs(s.algoCodingBuffer - cb.v) < 0.01
                        ? 'bg-amber-400 border-amber-400 text-slate-950'
                        : 'bg-[#110f0d] border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {cb.lbl}
                  </button>
                ))}
                <input aria-label="Coding practice multiplier"
                  type="number"
                  min="1.0"
                  max="2.5"
                  step="0.05"
                  value={s.algoCodingBuffer}
                  onChange={e => updateSettings({ algoCodingBuffer: Math.max(1.0, Math.min(2.5, parseFloat(e.target.value) || 1.0)) })}
                  className="w-16 bg-[#110f0d] border border-slate-700 rounded-md px-2 py-1 tabular-nums text-xs text-amber-300 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                onClick={() => updateSettings({ algoBasis: 'video' })}
                className={`py-1.5 rounded-lg text-xs font-semibold border transition ${
                  s.algoBasis === 'video'
                    ? 'bg-amber-500/20 border-amber-500/45 text-amber-300'
                    : 'bg-[#110f0d] border-slate-800 text-slate-400'
                }`}
              >
                Video Only (281h 12m)
              </button>
              <button
                onClick={() => updateSettings({ algoBasis: 'all' })}
                className={`py-1.5 rounded-lg text-xs font-semibold border transition ${
                  s.algoBasis === 'all'
                    ? 'bg-amber-500/20 border-amber-500/45 text-amber-300'
                    : 'bg-[#110f0d] border-slate-800 text-slate-400'
                }`}
              >
                Video + Docs (290h 22m)
              </button>
            </div>

          </div>

          <DateRulesPanel
            title={`${T.name} Date-Range Rules`}
            accentClass="text-amber-300"
            chipClass="bg-amber-500/15 border-amber-500/40 text-amber-200"
            defaultHrs={4}
            defaultStart={s.algoStartDate}
            rules={state.algoDateRules}
            presets={[
              {
                label: '+ 5d Sprint (5h)',
                apply: () => {
                  const s1 = parseISO(s.algoStartDate);
                  s1.setDate(s1.getDate() + 7);
                  const e1 = new Date(s1.getTime());
                  e1.setDate(e1.getDate() + 4);
                  setState(prev => ({
                    ...prev,
                    algoDateRules: [...prev.algoDateRules, { id: 'ar_' + Date.now(), label: '5d Sprint', start: fmtISO(s1), end: fmtISO(e1), hrs: 5 }],
                  }));
                },
              },
              {
                label: '+ Exam Pause (0h)',
                apply: () => {
                  const s1 = parseISO(s.algoStartDate);
                  s1.setDate(s1.getDate() + 7);
                  const e1 = new Date(s1.getTime());
                  e1.setDate(e1.getDate() + 6);
                  setState(prev => ({
                    ...prev,
                    algoDateRules: [...prev.algoDateRules, { id: 'ar_' + Date.now(), label: 'Exam Pause', start: fmtISO(s1), end: fmtISO(e1), hrs: 0 }],
                  }));
                },
              },
            ]}
            onAdd={rule => setState(prev => ({ ...prev, algoDateRules: [...prev.algoDateRules, rule] }))}
            onDelete={rid => setState(prev => ({ ...prev, algoDateRules: prev.algoDateRules.filter(r => r.id !== rid) }))}
          />
        </div>
      </CollapsibleCard>

      <CollapsibleCard
        title={`${T.name} Phase Finish Forecast`}
        defaultOpen={false}
        icon={Layers}
        accentClass="text-amber-400"
        badge={<span className="tabular-nums text-xs text-slate-400">({algoSched.finishDayNum} study days)</span>}
      >
        <div className="space-y-2">
          {algoSched.phaseStats.map(st => {
            const left = st.done ? 0 : ((st.firstD - 1) / maxGanttD) * 100;
            const width = st.done ? 100 : Math.max(3, ((st.lastD - st.firstD + 1) / maxGanttD) * 100);
            return (
              <div key={st.ph.id} className="bg-[#090707] border border-slate-800 rounded-xl p-2.5 space-y-1.5">
                <div className="flex items-center justify-between flex-wrap gap-2 text-xs">
                  <span>
                    <strong style={{ color: st.ph.color }}>{st.ph.short}</strong>{' '}
                    <span className="text-slate-200">{st.ph.name.replace(/^Phase \d+:\s*/, '')}</span>
                  </span>
                  <span className="tabular-nums text-xs text-slate-400">
                    {st.done
                      ? '✓ Done'
                      : `Day ${st.firstD}–${st.lastD} (${fmtShortDate(st.lastDate)}) · ${fmtHMFromSec(st.rawSec)}`}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-950 rounded-full relative overflow-hidden">
                  <div
                    className="absolute top-0 h-full rounded-full transition-all duration-300"
                    style={{ left: `${left}%`, width: `${width}%`, backgroundColor: st.ph.color }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </CollapsibleCard>

      {(state.algoHistory || []).length > 0 && (
        <CollapsibleCard
          title={`Completed ${T.name} History (Locked)`}
          icon={History}
          accentClass="text-emerald-400"
          defaultOpen={false}
          badge={
            <span className="tabular-nums text-xs px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300">
              {state.algoHistory.length} days · {fmtHM(state.algoHistory.reduce((a, h) => a + (h.studyHrs || 0), 0))} logged
            </span>
          }
        >
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {[...state.algoHistory].reverse().map(h => (
              <div key={h.id} className="bg-[#090707] border border-emerald-500/30 rounded-xl p-3 space-y-1.5 text-xs">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <strong className="tabular-nums text-emerald-300">
                    ✓ {h.dateFull} {h.partial && <span className="text-amber-300 font-normal">(Partial Day)</span>}
                  </strong>
                  <span className="tabular-nums text-slate-300 font-bold">{fmtHM(h.studyHrs)} logged</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(h.sections || []).map((sc, idx) => (
                    <span key={idx} className="px-2 py-0.5 rounded-sm bg-[#110f0d] border border-slate-800 tabular-nums text-xs text-amber-300">
                      #{sc.pos} {sc.title} ({sc.range})
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </CollapsibleCard>
      )}

      <section className="card p-4 sm:p-5 space-y-3.5">
        {algoSched.zeroWarning && (
          <div className="rounded-xl p-3 bg-amber-500/15 border border-amber-500/45 text-amber-200 text-xs">
            ⚠ {algoSched.zeroWarning}
          </div>
        )}

        <div className="flex items-center justify-between flex-wrap gap-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-400">📅 Complete {T.name} Schedule</span>
            <div className="inline-flex bg-[#090707] border border-slate-800 rounded-xl p-1 gap-1">
              {[
                { id: 'cards', label: 'Detailed Cards' },
                { id: 'weeks', label: 'By Week' },
              ].map(v => (
                <button
                  key={v.id}
                  onClick={() => setViewMode(v.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    viewMode === v.id ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
            {viewMode === 'weeks' && (
              <div className="inline-flex gap-1">
                <button
                  onClick={() => setCollapsedWeeks({})}
                  className="px-2 py-1 rounded-md bg-[#1a1715] border border-slate-700 text-xs font-semibold"
                >
                  Expand All
                </button>
                <button
                  onClick={() => {
                    const next = {};
                    for (let i = 1; i <= totalW; i++) next[i] = true;
                    setCollapsedWeeks(next);
                  }}
                  className="px-2 py-1 rounded-md bg-[#1a1715] border border-slate-700 text-xs font-semibold"
                >
                  Collapse All
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
              <input aria-label="Search the Web Dev schedule"
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search section, phase, date..."
                className="bg-[#090707] border border-slate-700 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-amber-400 w-48"
              />
            </div>
            <button
              onClick={() => onOpenCatchUp('web')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold"
            >
              <FastForward className="w-3.5 h-3.5" /> Replan from today
            </button>
            <button
              onClick={handleRebalance}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/40 text-emerald-300 text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Rebalance {T.short}
            </button>
            {isFiltered && (
              <button
                onClick={() => {
                  setFilter('all');
                  setSearch('');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-semibold"
              >
                Reset Filters
              </button>
            )}
            {ovCount > 0 && (
              <button
                onClick={() => {
                  onSaveUndo(state);
                  setState(prev => ({ ...prev, algoDayOverrides: {} }));
                  onToast(`Cleared ${T.name} day overrides.`, 'info', true);
                }}
                className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-semibold"
              >
                Reset Overrides ({ovCount})
              </button>
            )}
          </div>
        </div>

        <div className="bg-[#090707] border border-slate-800 rounded-xl p-2.5 flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="tabular-nums text-xs font-bold text-slate-500">FILTER:</span>
            {[
              { id: 'all', label: 'All Days' },
              { id: 'milestones', label: 'Phase Transitions' },
              { id: 'incomplete', label: 'Pending Only' },
            ].map(f => (
              <button
                key={f.id}
                onClick={() => setFilter(f.id)}
                className={`px-2.5 py-1 rounded-md tabular-nums text-xs font-semibold border transition ${
                  filter === f.id
                    ? 'bg-amber-400 border-amber-400 text-slate-950'
                    : 'bg-[#110f0d] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {f.label}
              </button>
            ))}
            <span className="tabular-nums text-xs text-slate-400 ml-1">
              {isFiltered ? `Filtered: ${filtered.length} of ${totalDays} days` : `Showing ALL ${totalDays} of ${totalDays} days`}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="tabular-nums text-xs font-bold text-slate-500">JUMP:</span>
            <select aria-label="Jump to week"
              onChange={e => {
                if (e.target.value) {
                  jumpToDay(e.target.value);
                  e.target.value = '';
                }
              }}
              className="bg-[#110f0d] border border-slate-700 rounded-md px-2 py-1 tabular-nums text-xs text-slate-200 outline-none cursor-pointer"
            >
              <option value="">Week 1–{totalW}...</option>
              {Array.from({ length: totalW }, (_, i) => (
                <option key={i} value={i * 7 + 1}>
                  Week {i + 1} (Day {i * 7 + 1})
                </option>
              ))}
            </select>
            {algoSched.phaseStats.map(st =>
              st.firstD > 0 ? (
                <button
                  key={st.ph.id}
                  onClick={() => jumpToDay(st.firstD)}
                  className="px-2 py-1 rounded-md bg-[#110f0d] border tabular-nums text-xs font-semibold"
                  style={{ borderColor: `${st.ph.color}55`, color: st.ph.color }}
                >
                  {st.ph.short}
                </button>
              ) : null
            )}
            {totalDays > 0 && (
              <button
                onClick={() => jumpToDay(totalDays)}
                className="px-2 py-1 rounded-md bg-[#110f0d] border border-emerald-500/40 tabular-nums text-xs text-emerald-300"
              >
                Final (D{totalDays})
              </button>
            )}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="bg-[#090707] border border-slate-800 rounded-xl p-8 text-center text-slate-400 text-xs">
            No {T.name} days match your current filter.
          </div>
        ) : viewMode === 'weeks' ? (
          <div className="space-y-3">
            {Array.from(
              filtered.reduce((acc, d) => {
                const w = Math.max(1, Math.ceil((d.dayNumber || 1) / 7));
                if (!acc.has(w)) acc.set(w, []);
                acc.get(w).push(d);
                return acc;
              }, new Map())
            ).map(([wk, wkDays]) => {
              const isCol = !!collapsedWeeks[wk];
              const sumH = wkDays.reduce((a, d) => a + d.studyHrs, 0);
              return (
                <div key={wk} className="border border-slate-800 rounded-xl bg-[#090707]/50 overflow-hidden">
                  <button
                    onClick={() => setCollapsedWeeks(prev => ({ ...prev, [wk]: !prev[wk] }))}
                    className="w-full px-4 py-2.5 bg-[#1a1715] flex items-center justify-between flex-wrap gap-2 text-left"
                  >
                    <strong className="tabular-nums text-xs text-white">
                      {T.name} Week {wk}{' '}
                      <span className="text-slate-400 font-normal">
                        ({wkDays[0].dateShort} → {wkDays[wkDays.length - 1].dateShort})
                      </span>
                    </strong>
                    <span className="tabular-nums text-xs text-amber-400 flex items-center gap-1">
                      {fmtHM(sumH)} {isCol ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                    </span>
                  </button>
                  {!isCol && <div className="p-3 space-y-2.5">{wkDays.map(renderDayCard)}</div>}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="space-y-2.5">
            {(search.trim() ? filtered : filtered.slice(0, shown)).map(renderDayCard)}
            {!search.trim() && filtered.length > shown && (
              <div className="flex items-center justify-center gap-2 py-2 flex-wrap">
                <button
                  onClick={() => setShown(n => n + 14)}
                  className="px-3 py-1.5 rounded-lg bg-[#090707] border border-slate-700 hover:border-slate-500 text-xs font-semibold text-slate-200"
                >
                  Show 14 more
                </button>
                <button
                  onClick={() => setShown(100000)}
                  className="px-3 py-1.5 rounded-lg bg-[#090707] border border-slate-800 hover:border-slate-600 text-xs font-semibold text-slate-400"
                >
                  Show all {filtered.length} days
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

// ============================================================================
// 7. TAB 3 & TAB 4: CALENDAR OVERLAP HEATMAP & ANALYTICS VIEW
// ============================================================================
function OverlapView({ state, setState, engSched, algoSched, overlap, onMakeBackToBack, onMatchStart, onToast }) {
  const initialMonth = useMemo(() => {
    const first = overlap.rows[0]?.dateObj || parseISO(state.settings.engStartDate);
    return new Date(first.getFullYear(), first.getMonth(), 1);
  }, []);
  const [viewMonth, setViewMonth] = useState(initialMonth);
  const [selectedISO, setSelectedISO] = useState(null);

  const rowMap = useMemo(() => new Map(overlap.rows.map(r => [r.iso, r])), [overlap.rows]);

  const calendarCells = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDow = (new Date(year, month, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDow; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(year, month, d);
      cells.push({ day: d, iso: fmtISO(dt), dateObj: dt, row: rowMap.get(fmtISO(dt)) || null });
    }
    return cells;
  }, [viewMonth, rowMap]);

  const selRow = selectedISO ? rowMap.get(selectedISO) : null;
  const selEngHrs = selRow?.eng && !selRow.eng.isRest ? selRow.eng.capHrs : state.engDayOverrides[selectedISO]?.hrs ?? 0;
  const selAlgoHrs = selRow?.algo && !selRow.algo.isRest ? selRow.algo.capHrs : state.algoDayOverrides[selectedISO]?.hrs ?? 0;

  const updateQuickDay = (iso, track, val) => {
    const v = Math.max(0, Math.min(16, parseFloat(val) || 0));
    setState(prev => ({
      ...prev,
      [track === 'eng' ? 'engDayOverrides' : 'algoDayOverrides']: {
        ...prev[track === 'eng' ? 'engDayOverrides' : 'algoDayOverrides'],
        [iso]: { hrs: v, rest: v === 0 },
      },
    }));
  };

  const minDate = overlap.rows[0]?.dateObj;
  const maxDate = overlap.rows[overlap.rows.length - 1]?.dateObj;
  const spanDays = minDate && maxDate ? Math.max(1, Math.round((maxDate - minDate) / 86400000) + 1) : 1;
  const pctOf = d => (d && minDate ? (Math.round((d - minDate) / 86400000) / spanDays) * 100 : 0);
  const engL = engSched.finishDate ? pctOf(engSched.startDateObj) : 0;
  const engW = engSched.finishDate
    ? Math.max(3, ((Math.round((engSched.finishDate - engSched.startDateObj) / 86400000) + 1) / spanDays) * 100)
    : 0;
  const algoL = algoSched.finishDate ? pctOf(algoSched.startDateObj) : 0;
  const algoW = algoSched.finishDate
    ? Math.max(3, ((Math.round((algoSched.finishDate - algoSched.startDateObj) / 86400000) + 1) / spanDays) * 100)
    : 0;

  return (
    <div className="space-y-4">
      <section className="card p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="section-title">Month</h2>
          <p className="text-[13px] text-slate-400">Press a day to change its hours or take it off.</p>
          <div className="flex gap-2 flex-wrap">
            {WEB_ENABLED && (
              <>
            <button
              onClick={onMakeBackToBack}
              className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold"
            >
              Make Back-to-Back (Web Dev After Eng)
            </button>
            <button
              onClick={onMatchStart}
              className="px-3 py-1.5 rounded-lg bg-[#1a1715] hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold"
            >
              Start Both Same Date
            </button>
              </>
            )}
          </div>
        </div>

        {/* Span Bars */}
        {WEB_ENABLED && minDate && maxDate && (
          <div className="bg-[#090707] border border-slate-800 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between flex-wrap gap-2 tabular-nums text-xs text-slate-300">
              <span>
                Span: <strong>{fmtFullDate(minDate)} → {fmtFullDate(maxDate)}</strong> ({spanDays} cal days)
              </span>
              <span className="text-violet-300">
                {overlap.overlapDays} overlapping days · Peak {overlap.peakHrs.toFixed(1)}h/day
              </span>
            </div>
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs tabular-nums">
                <span className="text-cyan-300 font-bold">Engineering ({engSched.finishDayNum}d)</span>
                <span className="text-slate-400">
                  {engSched.finishDate ? `${fmtShortDate(engSched.startDateObj)} → ${fmtShortDate(engSched.finishDate)}` : '—'}
                </span>
              </div>
              <div className="w-full h-2 bg-slate-950 rounded-full relative overflow-hidden">
                <div className="absolute top-0 h-full rounded-full bg-cyan-400" style={{ left: `${engL}%`, width: `${engW}%` }} />
              </div>
              {WEB_ENABLED && (
                <>
              <div className="flex justify-between text-xs tabular-nums pt-1">
                <span className="text-amber-400 font-bold">Web Dev ({algoSched.finishDayNum}d)</span>
                <span className="text-slate-400">
                  {algoSched.finishDate ? `${fmtShortDate(algoSched.startDateObj)} → ${fmtShortDate(algoSched.finishDate)}` : '—'}
                </span>
              </div>
              <div className="w-full h-2 bg-slate-950 rounded-full relative overflow-hidden">
                <div className="absolute top-0 h-full rounded-full bg-amber-400" style={{ left: `${algoL}%`, width: `${algoW}%` }} />
              </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Monthly Calendar Grid */}
        <div className="bg-[#090707] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <button
              onClick={() => setViewMonth(m => new Date(m.getFullYear(), m.getMonth() - 1, 1))}
              aria-label="Previous month"
              className="p-1.5 rounded-lg bg-[#1a1715] hover:bg-slate-700 border border-slate-700 text-slate-300"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <strong className="tabular-nums text-sm text-white">
              {viewMonth.toLocaleDateString('en', { month: 'long', year: 'numeric' })}
            </strong>
            <button
              onClick={() => setViewMonth(m => new Date(m.getFullYear(), m.getMonth() + 1, 1))}
              aria-label="Next month"
              className="p-1.5 rounded-lg bg-[#1a1715] hover:bg-slate-700 border border-slate-700 text-slate-300"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-7 gap-1.5 text-center tabular-nums text-xs text-slate-400">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => (
              <div key={d} className="py-1">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell) return <div key={`empty-${idx}`} className="h-16 rounded-lg bg-slate-950/30" />;
              const eh = cell.row?.eng && !cell.row.eng.isRest ? cell.row.eng.usedHrs : 0;
              const ah = cell.row?.algo && !cell.row.algo.isRest ? cell.row.algo.studyHrs : 0;
              const tot = eh + ah;
              const exams = state.engLibrary.filter(p => p.active && p.examDate === cell.iso).map(p => shortSubj(p.name));
              const load = Math.round(tot * 10) / 10; // what the page shows is what it judges
              const heatCls = load <= 0
                ? 'bg-transparent border-transparent text-slate-500'
                : load <= 8 ? 'bg-[#1c1815] border-transparent text-slate-100' : 'bg-amber-500/15 border-amber-500/45 text-amber-200';
              const isSel = selectedISO === cell.iso;

              return (
                <button
                  key={cell.iso}
                  onClick={() => setSelectedISO(isSel ? null : cell.iso)}
                  className={`h-16 min-w-0 p-1.5 rounded-lg border text-left flex flex-col justify-between transition ${heatCls} ${
                    isSel ? 'ring-2 ring-cyan-400' : 'hover:border-slate-500'
                  }`}
                  style={load <= 0 ? { background: 'transparent', boxShadow: 'none' } : undefined}
                >
                  <span className={`text-[13px] tabular-nums ${cell.iso === todayKey() ? 'font-semibold underline decoration-2 underline-offset-4' : ''}`}>{cell.day}</span>
                  <span className="text-xs leading-tight text-slate-400 tabular-nums">
                    {exams.length > 0 && <span className="block truncate text-accent-300"><span className="max-sm:hidden">{exams.join(', ')} </span>exam</span>}
                    {tot > EPS && <><span className="max-sm:hidden">{fmtHM(tot)}</span><span className="sm:hidden">{Math.round(tot)} h</span></>}
                  </span>
                </button>
              );
            })}
          </div>

          {selectedISO && (
            <div className="bg-[#110f0d] border border-cyan-500/40 rounded-xl p-3 flex items-center justify-between flex-wrap gap-3 text-xs">
              <strong className="tabular-nums text-slate-100">{fmtFullDate(parseISO(selectedISO))}</strong>
              <div className="flex items-center gap-3 flex-wrap tabular-nums text-xs">
                <label className="text-cyan-300">
                  Hours
                  <input
                    type="number"
                    min="0"
                    max="16"
                    step="0.25"
                    value={Number(selEngHrs.toFixed(2))}
                    onChange={e => updateQuickDay(selectedISO, 'eng', e.target.value)}
                    className="w-16 ml-1.5 bg-[#090707] border border-slate-700 rounded-sm px-2 py-1 text-right text-cyan-300"
                  />
                </label>
                {WEB_ENABLED && (
                <label className="text-amber-400">
                  Web(h)
                  <input
                    type="number"
                    min="0"
                    max="16"
                    step="0.25"
                    value={Number(selAlgoHrs.toFixed(2))}
                    onChange={e => updateQuickDay(selectedISO, 'algo', e.target.value)}
                    className="w-16 ml-1.5 bg-[#090707] border border-slate-700 rounded-sm px-2 py-1 text-right text-amber-300"
                  />
                </label>
                )}
                <button
                  onClick={() => {
                    updateQuickDay(selectedISO, 'eng', 0);
                    if (WEB_ENABLED) updateQuickDay(selectedISO, 'algo', 0);
                    onToast(`${fmtDay(selectedISO)} is a day off.`, 'info');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 font-semibold"
                >
                  Take it off
                </button>
              </div>
            </div>
          )}
        </div>

      </section>
    </div>
  );
}

// ============================================================================
// 8. TAB 5: ENGINEERING CURRICULUM VIEW (WITH EXHAUSTIVE BOOK SYNC FOR ALL SUBJECTS)
// ============================================================================
function EngCurriculumView({ state, setState, onToggleAssignment, onToast, onSaveUndo, engSched }) {
  const homeworkDueOn = useMemo(() => {
    const m = {};
    (engSched?.days || []).forEach(d =>
      d.items.forEach(it => (it.syncedAssignments || []).forEach(r => { if (!m[r.id]) m[r.id] = `Day ${d.dayNumber} · ${d.dateShort}`; }))
    );
    return m;
  }, [engSched]);
  const [addOpen, setAddOpen] = useState(false);
  const [openSyncId, setOpenSyncId] = useState(null);
  const [ask, setAsk] = useState(null);
  const savings = useMemo(() => Object.fromEntries(state.engLibrary.map(p => [p.id, syllabusSaving(state, p.id)])), [state.engLibrary, state.settings, state.abToggles]);
  const [syncFilter, setSyncFilter] = useState('all'); // 'all' | 'pending' | 'done' | unit string
  const [syncSearch, setSyncSearch] = useState('');
  const [form, setForm] = useState({ name: '', source: '', url: '', lecs: 40, hrs: 15, color: '#5CC8B8' });

  const activeIds = new Set(state.engLibrary.filter(p => p.active).map(p => p.id));
  const isExact = ids => ids.length === activeIds.size && ids.every(id => activeIds.has(id));
  const t = state.abToggles;

  const applyPreset = pr => {
    const idSet = new Set(pr.ids);
    setState(prev => ({
      ...prev,
      engLibrary: prev.engLibrary.map(p => ({ ...p, active: idSet.has(p.id) })),
      settings: {
        ...prev.settings,
        ...(pr.engH !== undefined ? { engDailyHours: pr.engH } : {}),
        ...(pr.algoH !== undefined ? { algoDailyHours: pr.algoH } : {}),
      },
    }));
    onToast(`Planned: ${pr.title}`, 'success', true);
  };

  const handleCopySheetTSV = (onlyNewRows) => {
    const rows = onlyNewRows
      ? PLAYLIST_SUMMARY_ROWS.slice(6)
      : [PLAYLIST_SUMMARY_HEADERS, ...PLAYLIST_SUMMARY_ROWS];
    const tsv = rows.map(r => r.map(c => String(c).replace(/\t|\r|\n/g, ' ')).join('\t')).join('\n');
    const ok = copyTextSafe(tsv);
    onToast(
      ok
        ? onlyNewRows
          ? 'Copied Engineering Funda rows 8–10 (paste directly into cell A8 of your Google Sheet)!'
          : 'Copied full Playlist Summary table A1:K10 for Google Sheets!'
        : 'Copy blocked — use Download CSV instead.',
      ok ? 'success' : 'warn'
    );
  };

  const handleDownloadPlaylistSummaryCSV = () => {
    const allRows = [PLAYLIST_SUMMARY_HEADERS, ...PLAYLIST_SUMMARY_ROWS];
    const csv = allRows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'engineering_course_playlists_summary_with_eng_funda.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast('Downloaded updated Playlist Summary CSV!', 'success');
  };

  const handleAddSubject = () => {
    if (!form.name.trim()) {
      onToast('Enter a subject name.', 'warn');
      return;
    }
    setState(prev => ({
      ...prev,
      engLibrary: [
        ...prev.engLibrary,
        {
          id: 'eng_' + Date.now(),
          active: true,
          name: form.name.trim(),
          source: form.source.trim() || 'Custom',
          url: form.url.trim() || '',
          color: form.color || '#5CC8B8',
          lecs: Math.max(1, parseInt(form.lecs, 10) || 1),
          hrs: Math.max(0.1, parseFloat(form.hrs) || 1),
          customWeight: 1.0,
          doneHrs: 0,
        },
      ],
    }));
    setAddOpen(false);
    setForm({ name: '', source: '', url: '', lecs: 40, hrs: 15, color: '#5CC8B8' });
    onToast(`Added "${form.name.trim()}"!`, 'success');
  };

  const handleDeleteCustom = p => {
    onSaveUndo(state);
    setState(prev => ({ ...prev, engLibrary: prev.engLibrary.filter(x => x.id !== p.id) }));
    onToast(`Deleted "${p.name}".`, 'info', true);
  };

  return (
    <section className="card p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="section-title">Courses</h2>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setAddOpen(true)}
            className="text-[13px] text-slate-300 underline decoration-slate-600 underline-offset-4 hover:text-slate-50"
          >
            Add your own course
          </button>
        </div>
      </div>

      <details className="group" open={undefined}>
        <summary className="cursor-pointer text-[13px] text-slate-400 hover:text-slate-100">Choose a ready-made set</summary>
        <ul className="mt-2 rounded-xl border border-slate-800 bg-[#090707]">
          {ENG_PRESETS.map(pr => {
            const hrs = state.engLibrary.filter(p => pr.ids.includes(p.id)).reduce((n, p) => { const e = getEffectiveEngItem(p, state.abToggles); return n + (keptOf(e)?.hrs ?? e.hrs); }, 0);
            return (
              <li key={pr.id} className="border-b border-slate-800 last:border-0">
                <button onClick={() => { onSaveUndo(state); applyPreset(pr); }} aria-pressed={isExact(pr.ids)} className="flex w-full items-baseline justify-between gap-4 px-3 py-2.5 text-left text-[13px] text-slate-200 hover:bg-white/[0.04]">
                  <span>{pr.title}{isExact(pr.ids) && <span className="text-emerald-300">, in use</span>}</span>
                  <span className="shrink-0 text-slate-400 tabular-nums">{fmtHM(hrs)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </details>

      <ul>
        {[...state.engLibrary].sort((a, b) => Number(b.active) - Number(a.active)).map(p => {
          const eff = getEffectiveEngItem(p, state.abToggles);
          const subjMeta = getSubjectAssignmentMeta(p.id);
          const subjList = subjMeta ? subjMeta.list : [];
          const subjDoneCount = subjList.filter(r => !!state.assignmentChecks?.[r.id]).length;
          const isDrawerOpen = openSyncId === p.id && !!subjMeta;
          const unitOptions = subjMeta ? Array.from(new Set(subjList.map(r => r.unit))) : [];
          const qSync = syncSearch.trim().toLowerCase();
          const filteredAssignments = isDrawerOpen
            ? subjList.filter(r => {
                const isDone = !!state.assignmentChecks?.[r.id];
                if (syncFilter === 'pending' && isDone) return false;
                if (syncFilter === 'done' && !isDone) return false;
                if (syncFilter !== 'all' && syncFilter !== 'pending' && syncFilter !== 'done' && r.unit !== syncFilter) {
                  return false;
                }
                if (qSync) {
                  const hay = `${r.title} ${r.unit} ${r.topics} ${r.mainRead} ${r.mainExamples} ${r.mainProblems} ${r.optRead} ${r.optExamples} ${r.optProblems}`.toLowerCase();
                  if (!hay.includes(qSync)) return false;
                }
                return true;
              })
            : [];

          const updateField = (field, val) => {
            setState(prev => ({
              ...prev,
              engLibrary: prev.engLibrary.map(x => (x.id === p.id ? { ...x, [field]: val } : x)),
            }));
          };

          const kept = keptOf(eff);
          const paid = paidWithin(eff, state.abToggles, kept ? kept.pieces(0, eff.hrs) : [[0, eff.hrs]]);
          const saving = eff.hrs > 0 ? savings[p.id] : null;
          const rival = p.active && state.engLibrary.find(x => x.active && x.id !== p.id && subjectOfCourse(x.id) && subjectOfCourse(x.id) === subjectOfCourse(p.id));
          return (
            <CourseLine
              key={p.id}
              on={p.active}
              name={p.name}
              onToggle={on => { updateField('active', on); setAsk(on ? p.id : null); }}
              facts={[`${kept ? kept.lecs : eff.lecs} lectures`, fmtHM(kept ? kept.hrs : eff.hrs), paid ? `${paid} paid` : '', kept ? 'syllabus only' : '', subjMeta ? `homework ${subjDoneCount} of ${subjList.length}` : ''].filter(Boolean).join(', ')}
              warn={ask === p.id && rival ? (
                <div role="alert" className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-500/10 px-3 py-2.5 text-[13px] text-slate-100">
                  <span className="min-w-0 flex-1 basis-60">{courseName(rival.name)} is already planned from {rival.source.split(' · ')[0]}. Watch both?</span>
                  <span className="flex gap-2">
                    <button type="button" className="rounded-lg bg-[#26201d] px-3 py-1.5 hover:bg-[#302825]" onClick={() => { setState(prev => ({ ...prev, engLibrary: prev.engLibrary.map(x => (x.id === rival.id ? { ...x, active: false } : x)) })); setAsk(null); }}>Only this one</button>
                    <button type="button" className="px-2 py-1.5 text-slate-300 underline underline-offset-4" onClick={() => setAsk(null)}>Both</button>
                  </span>
                </div>
              ) : null}
            >
              <p className="mb-3 text-[12.5px] text-slate-400">{p.source}</p>
              {(saving?.hrs > 0 || p.syllabusOnly) && (
                <label className="mb-3 flex cursor-pointer items-start gap-2.5 text-[13.5px] text-slate-100">
                  <input type="checkbox" className="mt-0.5 h-4 w-4" checked={!!p.syllabusOnly} onChange={e => updateField('syllabusOnly', e.target.checked)} />
                  <span>Plan only the lectures in your syllabus
                    {saving?.hrs > 0 && <span className="block text-[12.5px] text-slate-400">Saves {fmtHM(saving.hrs)}{saving.days ? `, ${saving.days} study day${saving.days === 1 ? '' : 's'}` : ''}. The other lectures stay in the Classroom.</span>}
                  </span>
                </label>
              )}
              {p.isAbdulBari && (
                <div className="mb-3 space-y-2 text-[13.5px] text-slate-100">
                  {[['skipBasics', 'Leave out C and C++ basics', 'Udemy sections 1 to 3, 38 lectures'], ['includeOverlap', 'Add the Udemy algorithms sections', 'Sections 23 to 28, 68 lectures that his YouTube course also covers'], ['skipBonus', 'Leave out the bonus and Hindi videos', 'The last 7 on YouTube']].map(([k, label, hint]) => (
                    <label key={k} className="flex cursor-pointer items-start gap-2.5">
                      <input type="checkbox" className="mt-0.5 h-4 w-4" checked={!!t[k]} onChange={() => setState(prev => ({ ...prev, abToggles: { ...prev.abToggles, [k]: !prev.abToggles[k] } }))} />
                      <span>{label}<span className="block text-[12.5px] text-slate-400">{hint}</span></span>
                    </label>
                  ))}
                </div>
              )}

              <div className="flex items-center gap-2.5 flex-wrap tabular-nums text-xs">
                <label className="text-slate-400">
                  Lectures
                  <input
                    type="number"
                    min="1"
                    value={eff.lecs}
                    readOnly={!!p.isAbdulBari}
                    onChange={e => updateField('lecs', Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-14 ml-1 bg-[#110f0d] border border-slate-700 rounded-sm px-1.5 py-1 text-slate-100 outline-none"
                  />
                </label>
                <label className="text-slate-400">
                  Hours
                  <input
                    type="number"
                    min="0.1"
                    step="0.1"
                    value={eff.hrs}
                    readOnly={!!p.isAbdulBari}
                    onChange={e => updateField('hrs', Math.max(0.1, parseFloat(e.target.value) || 0.1))}
                    className="w-16 ml-1 bg-[#110f0d] border border-slate-700 rounded-sm px-1.5 py-1 text-cyan-300 outline-none"
                  />
                </label>
                <label className="text-slate-400">
                  Watched before this plan started
                  <input
                    type="number"
                    min="0"
                    max={eff.hrs}
                    step="0.5"
                    value={p.doneHrs || 0}
                    onChange={e => updateField('doneHrs', Math.min(eff.hrs, Math.max(0, parseFloat(e.target.value) || 0)))}
                    className="w-14 ml-1 bg-[#110f0d] border border-slate-700 rounded-sm px-1.5 py-1 text-amber-300 outline-none"
                  />
                </label>
                <label className="text-slate-400">
                  Share of the day
                  <input
                    type="number"
                    min="0.1"
                    max="10"
                    step="0.1"
                    value={p.customWeight || 1}
                    onChange={e => updateField('customWeight', Math.max(0.1, parseFloat(e.target.value) || 1))}
                    className="w-14 ml-1 bg-[#110f0d] border border-slate-700 rounded-sm px-1.5 py-1 text-violet-300 outline-none"
                  />
                </label>
                <input aria-label={`Playlist link for ${p.name}`}
                  type="url"
                  value={p.url || ''}
                  onChange={e => updateField('url', e.target.value)}
                  placeholder="Playlist link"
                  title="Where the course plays"
                  className="w-36 bg-[#110f0d] border border-slate-700 rounded-sm px-2 py-1 text-xs text-slate-300 outline-none focus:border-cyan-400"
                />
                {subjMeta && (
                  <button
                    onClick={() => {
                      setOpenSyncId(isDrawerOpen ? null : p.id);
                      setSyncFilter('all');
                      setSyncSearch('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/40 text-pink-300 text-xs font-semibold"
                  >
                    <BookOpen className="w-3 h-3" />
                    {isDrawerOpen ? 'Hide homework' : `Homework, ${subjList.length} units`}
                  </button>
                )}
                {!DEFAULT_ENG_IDS.has(p.id) && (
                  <button
                    onClick={() => handleDeleteCustom(p)}
                    className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300"
                    title="Delete Custom Subject"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {isDrawerOpen && (
                <div className="w-full mt-2 pt-3 border-t border-slate-800 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <strong className="text-xs text-pink-300">
                        {subjMeta.label}
                      </strong>
                      <div className="tabular-nums text-xs text-slate-400 mt-0.5">
                        {p.id === 'adc' || p.id === 'adc_ef'
                          ? 'PDF page numbers shown (Print page = PDF − 16 in Lathi, PDF − 1 in Couch, PDF − 20 in Haykin)'
                          : 'Chapters, examples and problems for each group of lectures'}, {subjDoneCount} of {subjList.length} done
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <input aria-label="Search book readings and problems"
                        type="text"
                        value={syncSearch}
                        onChange={e => setSyncSearch(e.target.value)}
                        placeholder="Search chapter, example, problem..."
                        className="bg-[#110f0d] border border-slate-700 rounded-lg px-2.5 py-1 text-xs text-slate-100 outline-none focus:border-pink-400 w-52"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {['all', 'pending', 'done', ...unitOptions].map(f => (
                      <button
                        key={f}
                        onClick={() => setSyncFilter(f)}
                        className={`px-2 py-0.5 rounded-md tabular-nums text-xs font-semibold border transition ${
                          syncFilter === f
                            ? 'bg-pink-500 border-pink-500 text-white'
                            : 'bg-[#110f0d] border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        {f === 'all' ? `All (${subjList.length})` : f === 'pending' ? 'Pending' : f === 'done' ? 'Done' : f}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-2 max-h-[640px] overflow-y-auto pr-1">
                    {filteredAssignments.map(r => {
                      const isDone = !!state.assignmentChecks?.[r.id];
                      return (
                        <div
                          key={r.id}
                          className={`bg-[#110f0d] border rounded-xl p-3 text-xs space-y-1.5 transition ${
                            isDone ? 'border-emerald-500/40 bg-emerald-500/[0.04]' : 'border-slate-800'
                          }`}
                        >
                          <div className="flex items-center justify-between flex-wrap gap-2">
                            <label className="flex items-center gap-2 cursor-pointer flex-1 min-w-[240px]">
                              <input
                                type="checkbox"
                                checked={isDone}
                                onChange={() => onToggleAssignment(r.id)}
                                className="w-4 h-4 accent-emerald-400 cursor-pointer shrink-0"
                              />
                              <strong className={isDone ? 'line-through text-emerald-300' : 'text-pink-300'}>
                                {r.title}
                              </strong>
                              <span className="tabular-nums text-xs text-slate-400">
                                {homeworkIsOff(getEffectiveEngItem(p, state.abToggles))
                                  ? 'homework off until matched to the lectures'
                                  : r.bookOnly
                                    ? 'not in the lectures: shows under Homework ready once its topic is done'
                                    : homeworkDueOn[r.id]
                                    ? `due ${homeworkDueOn[r.id]}`
                                    : 'lectures already watched'}
                              </span>
                            </label>
                            <span className="tabular-nums text-xs px-2 py-0.5 rounded-full bg-pink-500/15 border border-pink-500/35 text-pink-200">
                              {r.unit}
                            </span>
                          </div>

                          <div className="tabular-nums text-xs text-slate-400 pl-6">{r.topics}</div>

                          <div className="pl-6 grid grid-cols-1 lg:grid-cols-2 gap-2 pt-1">
                            <div className="bg-[#090707] border border-cyan-500/25 rounded-lg p-2.5 space-y-1 text-xs">
                              <div className="tabular-nums text-xs font-bold uppercase text-cyan-300">
                                Main books
                              </div>
                              <div className="text-slate-200">
                                <strong className="text-cyan-300">Read:</strong> {r.mainRead}
                              </div>
                              <div className="text-amber-200/90">
                                <strong className="text-amber-400">Examples:</strong> {r.mainExamples}
                              </div>
                              <div className="tabular-nums text-xs text-emerald-300">
                                <strong>Problems:</strong> {r.mainProblems}
                              </div>
                            </div>

                            <div className="bg-[#090707] border border-violet-500/25 rounded-lg p-2.5 space-y-1 text-xs">
                              <div className="tabular-nums text-xs font-bold uppercase text-violet-300">
                                Optional books
                              </div>
                              <div className="text-slate-300">
                                <strong className="text-violet-300">Read:</strong> {r.optRead}
                              </div>
                              <div className="text-slate-300">
                                <strong className="text-violet-300">Examples:</strong> {r.optExamples}
                              </div>
                              <div className="tabular-nums text-xs text-slate-400">
                                <strong className="text-violet-300">Problems:</strong> {r.optProblems}
                              </div>
                              {r.note && <div className="text-xs text-amber-300/80 italic">{r.note}</div>}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </CourseLine>
          );
        })}
      </ul>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add your own course">
        <div className="space-y-3">
          <input aria-label="Subject name"
            type="text"
            value={form.name}
            onChange={e => setForm({ ...form, name: e.target.value })}
            placeholder="Subject Name (e.g., DBMS)"
            className="w-full bg-[#090707] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 outline-none focus:border-cyan-400"
          />
          <input aria-label="Source or instructor"
            type="text"
            value={form.source}
            onChange={e => setForm({ ...form, source: e.target.value })}
            placeholder="Source / Instructor (e.g., Neso Academy)"
            className="w-full bg-[#090707] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 outline-none focus:border-cyan-400"
          />
          <input aria-label="Playlist or course link"
            type="url"
            value={form.url}
            onChange={e => setForm({ ...form, url: e.target.value })}
            placeholder="Playlist / Course URL (optional)"
            className="w-full bg-[#090707] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 outline-none focus:border-cyan-400"
          />
          <div className="grid grid-cols-3 gap-2">
            <input aria-label="Number of lectures"
              type="number"
              min="1"
              value={form.lecs}
              onChange={e => setForm({ ...form, lecs: e.target.value })}
              placeholder="Lectures"
              className="bg-[#090707] border border-slate-700 rounded-lg px-2.5 py-2 tabular-nums text-xs text-slate-100"
            />
            <input aria-label="Total hours"
              type="number"
              min="0.5"
              step="0.1"
              value={form.hrs}
              onChange={e => setForm({ ...form, hrs: e.target.value })}
              placeholder="Hours"
              className="bg-[#090707] border border-slate-700 rounded-lg px-2.5 py-2 tabular-nums text-xs text-slate-100"
            />
            <input aria-label="Subject colour"
              type="color"
              value={form.color}
              onChange={e => setForm({ ...form, color: e.target.value })}
              className="w-full h-9 bg-[#090707] border border-slate-700 rounded-lg p-1 cursor-pointer"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setAddOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold">
              Cancel
            </button>
            <button onClick={handleAddSubject} className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold">
              Add Subject
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}

// ============================================================================
// 9. TAB 6: ALGOCAMP CURRICULUM VIEW (80 EXACT SECTIONS)
// ============================================================================
function AlgoCurriculumView({ track = WEB_TRACK, state, setState, onToast, onSaveUndo }) {
  const T = track;
  const [phaseFilter, setPhaseFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [jumpLec, setJumpLec] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({ title: '', phase: 'P8', lecs: 5, mins: 120, url: '' });

  const jsOff = !state.algoSections.find(x => x.id === 's23')?.active;
  const rnOff = !state.algoSections.find(x => x.id === 's62')?.active;
  const bonOff = !state.algoSections.find(x => x.id === 's84')?.active;

  const updateSec = (id, patch) => {
    setState(prev => ({
      ...prev,
      algoSections: prev.algoSections.map(s => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const handleJumpLec = () => {
    let rem = Math.max(0, Math.min(T.totalLecs, parseInt(jumpLec, 10) || 0));
    setState(prev => ({
      ...prev,
      algoSections: prev.algoSections.map(s => {
        if (!s.active) return s;
        const tot = getAlgoSecRawSec(s, prev.settings.algoBasis);
        if (rem >= s.lecs) {
          rem -= s.lecs;
          return { ...s, doneSec: tot };
        }
        if (rem > 0) {
          const d = Math.round((rem / s.lecs) * tot);
          rem = 0;
          return { ...s, doneSec: d };
        }
        return { ...s, doneSec: 0 };
      }),
    }));
    onToast(`Updated ${T.name} prior progress!`, 'success');
  };

  const handleAddSection = () => {
    if (!form.title.trim()) {
      onToast('Enter a section title.', 'warn');
      return;
    }
    setState(prev => ({
      ...prev,
      algoSections: [
        ...prev.algoSections,
        {
          id: 'as_' + Date.now(),
          pos: prev.algoSections.length + 1,
          phase: form.phase || 'P8',
          title: form.title.trim(),
          lecs: Math.max(1, parseInt(form.lecs, 10) || 1),
          vidSec: Math.max(60, Math.round((parseFloat(form.mins) || 60) * 60)),
          docSec: 0,
          proj: false,
          opt: false,
          yt: false,
          url: form.url.trim() || T.url,
          active: true,
          doneSec: 0,
        },
      ],
    }));
    setAddOpen(false);
    setForm({ title: '', phase: 'P8', lecs: 5, mins: 120, url: '' });
    onToast(`Added "${form.title.trim()}"!`, 'success');
  };

  const handleDeleteCustomSec = s => {
    onSaveUndo(state);
    setState(prev => ({ ...prev, algoSections: prev.algoSections.filter(x => x.id !== s.id) }));
    onToast(`Deleted "${s.title}".`, 'info', true);
  };

  const q = search.trim().toLowerCase();

  return (
    <section className="card p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="section-title">
            {`🌐 Web Dev · AlgoCamp + Hitesh Choudhary (${state.algoSections.length} sections)`}
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Toggle sections, edit lectures/video mins/done mins inline, or jump directly to your current lesson #.
          </p>
        </div>
        <button
          onClick={() => setAddOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition"
        >
          <Plus className="w-3.5 h-3.5" /> Add Custom Section
        </button>
      </div>

      {/* Filters & Jump */}
      <div className="bg-[#090707] border border-slate-800 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap gap-1.5 items-center">
          <span className="tabular-nums text-xs font-bold text-slate-500 mr-1">FILTERS:</span>
          {T.isAlgo && (
            <>
          <button
            onClick={() => updateSec('s23', { active: jsOff })}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${
              jsOff ? 'bg-amber-500/20 border-amber-500/45 text-amber-300' : 'bg-[#1a1715] border-slate-700 text-slate-300'
            }`}
          >
            {jsOff ? '✓ JS Refresher Skipped' : 'Skip JS Refresher (-10h 26m)'}
          </button>
          <button
            onClick={() => updateSec('s62', { active: rnOff })}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${
              rnOff ? 'bg-amber-500/20 border-amber-500/45 text-amber-300' : 'bg-[#1a1715] border-slate-700 text-slate-300'
            }`}
          >
            {rnOff ? '✓ React Native Skipped' : 'Skip React Native (-7h 29m)'}
          </button>
          <button
            onClick={() =>
              setState(prev => ({
                ...prev,
                algoSections: prev.algoSections.map(s => (s.id === 's83' || s.id === 's84' ? { ...s, active: bonOff } : s)),
              }))
            }
            className={`px-2.5 py-1 rounded-md text-xs font-semibold border ${
              bonOff ? 'bg-amber-500/20 border-amber-500/45 text-amber-300' : 'bg-[#1a1715] border-slate-700 text-slate-300'
            }`}
          >
            {bonOff ? '✓ Career Bonus Skipped' : 'Skip Career Bonus (-1h 25m)'}
          </button>
            </>
          )}
          <button
            onClick={() => setState(prev => ({ ...prev, algoSections: prev.algoSections.map(s => ({ ...s, active: s.proj })) }))}
            className="px-2.5 py-1 rounded-md bg-[#1a1715] border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white"
          >
            Projects Only
          </button>
          <button
            onClick={() => setState(prev => ({ ...prev, algoSections: prev.algoSections.map(s => ({ ...s, active: !s.proj && !s.opt })) }))}
            className="px-2.5 py-1 rounded-md bg-[#1a1715] border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white"
          >
            Core Theory Only
          </button>
          <button
            onClick={() => setState(prev => ({ ...prev, algoSections: prev.algoSections.map(s => ({ ...s, active: true })) }))}
            className="px-2.5 py-1 rounded-md bg-[#1a1715] border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white"
          >
            Enable All
          </button>
        </div>

        <div className="flex items-center justify-between flex-wrap gap-2.5 pt-2.5 border-t border-slate-800">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-amber-300">Quick Jump to Lesson # (1–{T.totalLecs}):</span>
            <input aria-label="Lecture number to jump to"
              type="number"
              min="0"
              max="731"
              value={jumpLec}
              onChange={e => setJumpLec(e.target.value)}
              placeholder="e.g. 150"
              className="w-20 bg-[#110f0d] border border-slate-700 rounded-lg px-2 py-1 tabular-nums text-xs text-amber-300 outline-none"
            />
            <button
              onClick={handleJumpLec}
              className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-semibold"
            >
              Mark Prior Done
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <select aria-label="Show one phase"
              value={phaseFilter}
              onChange={e => setPhaseFilter(e.target.value)}
              className="bg-[#110f0d] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 outline-none cursor-pointer"
            >
              <option value="all">All phases</option>
              {T.phases.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input aria-label="Search sections"
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search sections..."
              className="bg-[#110f0d] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 outline-none focus:border-amber-400 w-44"
            />
          </div>
        </div>
      </div>

      {/* Phase Groups */}
      <div className="space-y-3">
        {T.phases.filter(ph => phaseFilter === 'all' || phaseFilter === ph.id).map(ph => {
          const secs = state.algoSections.filter(s => s.phase === ph.id);
          const vis = q ? secs.filter(s => `${s.pos} ${s.title}`.toLowerCase().includes(q)) : secs;
          if (q && !vis.length) return null;
          const totSec = secs.filter(s => s.active).reduce((a, s) => a + getAlgoSecRawSec(s, state.settings.algoBasis), 0);

          return (
            <div key={ph.id} className="bg-[#090707] border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 bg-[#1a1715] border-b border-slate-800 flex items-center justify-between flex-wrap gap-2">
                <strong className="text-xs" style={{ color: ph.color }}>{ph.name}</strong>
                <span className="tabular-nums text-xs text-slate-400">
                  {secs.filter(s => s.active).length}/{secs.length} active · {fmtHMFromSec(totSec)}
                </span>
              </div>
              <div className="divide-y divide-slate-800/70">
                {vis.map(s => (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between flex-wrap gap-2 px-3.5 py-2 text-xs ${
                      s.active ? '' : 'italic'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 flex-1 min-w-[230px]">
                      <input
                        type="checkbox"
                        checked={s.active}
                        onChange={e => updateSec(s.id, { active: e.target.checked })}
                        aria-label={`Include ${s.title}`}
                        className="cursor-pointer"
                        style={{ accentColor: ph.color }}
                      />
                      <span className="tabular-nums text-xs text-slate-500">#{s.pos}</span>
                      <span className="text-slate-200">{s.title}</span>
                    </div>

                    <div className="flex items-center gap-2 tabular-nums text-xs flex-wrap">
                      <span className="text-emerald-400 w-16 text-right">{fmtHMFromSec(s.vidSec)}</span>
                      <input aria-label={`Lessons in ${s.title}`}
                        type="number"
                        min="1"
                        value={s.lecs}
                        onChange={e => updateSec(s.id, { lecs: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                        title="Lessons"
                        className="w-14 bg-[#110f0d] border border-slate-700 rounded-sm px-1.5 py-0.5 text-right text-slate-100"
                      />
                      <input aria-label={`Video minutes in ${s.title}`}
                        type="number"
                        min="0"
                        value={Math.round(s.vidSec / 60)}
                        onChange={e => updateSec(s.id, { vidSec: Math.max(0, Math.round((parseFloat(e.target.value) || 0) * 60)) })}
                        title="Video Minutes"
                        className="w-16 bg-[#110f0d] border border-slate-700 rounded-sm px-1.5 py-0.5 text-right text-cyan-300"
                      />
                      <input aria-label={`Minutes done in ${s.title}`}
                        type="number"
                        min="0"
                        value={Math.round((s.doneSec || 0) / 60)}
                        onChange={e => {
                          const maxS = getAlgoSecRawSec(s, state.settings.algoBasis);
                          updateSec(s.id, { doneSec: Math.min(maxS, Math.max(0, Math.round((parseFloat(e.target.value) || 0) * 60))) });
                        }}
                        title="Done Minutes"
                        className="w-16 bg-[#110f0d] border border-slate-700 rounded-sm px-1.5 py-0.5 text-right text-amber-300"
                      />
                      {!(T.defaultIds || DEFAULT_ALGO_IDS).has(s.id) && (
                        <button
                          onClick={() => handleDeleteCustomSec(s)}
                          className="p-1 rounded-sm bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300"
                          title="Delete Custom Section"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={`+ Add Custom ${T.name} Section`}>
        <div className="space-y-3">
          <input aria-label="Section title"
            type="text"
            value={form.title}
            onChange={e => setForm({ ...form, title: e.target.value })}
            placeholder="Section Title (e.g., Next.js Auth Project)"
            className="w-full bg-[#090707] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 outline-none focus:border-amber-400"
          />
          <input aria-label="Watch link"
            type="url"
            value={form.url}
            onChange={e => setForm({ ...form, url: e.target.value })}
            placeholder="Direct Watch URL (optional)"
            className="w-full bg-[#090707] border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 outline-none focus:border-amber-400"
          />
          <div className="grid grid-cols-3 gap-2">
            <select aria-label="Phase"
              value={form.phase}
              onChange={e => setForm({ ...form, phase: e.target.value })}
              className="bg-[#090707] border border-slate-700 rounded-lg px-2 py-2 text-xs text-slate-100"
            >
              {T.phases.map(p => (
                <option key={p.id} value={p.id}>
                  {p.short}
                </option>
              ))}
            </select>
            <input aria-label="Number of lessons"
              type="number"
              min="1"
              value={form.lecs}
              onChange={e => setForm({ ...form, lecs: e.target.value })}
              placeholder="Lessons"
              className="bg-[#090707] border border-slate-700 rounded-lg px-2.5 py-2 tabular-nums text-xs text-slate-100"
            />
            <input aria-label="Video minutes"
              type="number"
              min="5"
              value={form.mins}
              onChange={e => setForm({ ...form, mins: e.target.value })}
              placeholder="Video Mins"
              className="bg-[#090707] border border-slate-700 rounded-lg px-2.5 py-2 tabular-nums text-xs text-slate-100"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setAddOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold">
              Cancel
            </button>
            <button onClick={handleAddSection} className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold">
              Add Section
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}


/**
 * Today's work on the section plan. It is planned from how things stood this morning, so ticking something keeps it in
 * the list, ticked, instead of pulling tomorrow's work into today.
 */
function sectionsToday(state) {
  const today = todayKey();
  const prefs = normalizeSectionPrefs(state.sectionPlan);
  const morning = {
    ...state,
    watched: Object.fromEntries(Object.entries(state.watched || {}).map(([id, map]) =>
      [id, Object.fromEntries(Object.entries(map).filter(([, on]) => on !== today))])),
    sectionPlan: { ...prefs, done: Object.fromEntries(Object.entries(prefs.done).filter(([key]) => prefs.doneOn[key] !== today)) },
  };
  const inputs = buildSectionPlanInputs(morning);
  const plan = scheduleSections({ courses: inputs.courses, prefs: morning.sectionPlan, capacity: inputs.capacity, today: inputs.today });
  const current = buildSectionPlanInputs(state).courses;
  const items = (plan.days.find(d => d.date === today)?.items || []).map(item => {
    const course = current.find(c => c.id === item.courseId);
    const sec = course.sections.find(s => s.id === item.sectionId);
    const key = sectionKey(course.id, sec.id);
    return {
      key,
      courseId: course.id,
      title: sec.title,
      detail: [course.name, sec.lectures || sec.pageText].filter(Boolean).join(' · '),
      color: course.color,
      hours: item.hours,
      spans: sec.spans,
      section: sec,
      done: isSectionDone(sec, key, prefs),
    };
  });
  return Object.assign(items, { plan });
}

/** A section-plan tick from the Today tab: lectures go in the completion record, the rest in the Sections ticks. */
function applySectionDone(state, courseId, section, done, today) {
  if (section.spans?.length) return applySectionTick(state, courseId, section.spans, done, today);
  const prefs = normalizeSectionPrefs(state.sectionPlan);
  const key = sectionKey(courseId, section.id);
  return { ...state, sectionPlan: { ...prefs, done: { ...prefs.done, [key]: done }, doneOn: { ...prefs.doneOn, [key]: done ? today : '' } } };
}

/**
 * Finishes first-run setup. With courses chosen, only those are on and every day gets the same hours; without, the
 * example plan is kept and simply starts on the day asked.
 */
function applySetup(state, { courseIds, startDate, hours, exams = {} }) {
  const { needsSetup, ...plan } = state;
  const settings = { ...plan.settings, engStartDate: startDate, algoStartDate: startDate };
  if (!courseIds) return { ...plan, settings };
  return {
    ...plan,
    engLibrary: plan.engLibrary.map(p => ({ ...p, active: courseIds.includes(p.id), examDate: exams[p.id] || '' })),
    settings: {
      ...settings,
      engPlanMode: 'hours',
      engDailyHours: hours,
      weekdayEng: Object.fromEntries(Object.keys(plan.settings.weekdayEng).map(d => [d, hours])),
    },
  };
}

export { SPEEDS, exactAbdulBari, applySetup, lectureMaterial, plannerSearchEntries, applyVideoWatched, classroomPlaylists, mirrorTicks, saveVideoWatched, lectureWatched, loadSavedState, resetPlan, plannerPlaylists, reconcileStudyLog, sectionsToday, advanceStartingPoints, applyBlockTick, applySectionTick, buildSectionPlanInputs, createDefaultState, migrateTicks, simulateEngineering, watchOf };

// ============================================================================
// STUDY LOG: every ticked block counts as study time on its subject
// ============================================================================
/** Which of the app's subjects a planner course belongs to (Web Dev has none). */
export function subjectOfCourse(id) {
  if (!id) return undefined;
  if (id === 'se' || id === 'se_nptel') return 'se';
  if (id.startsWith('cn_')) return 'cn';
  if (id.startsWith('os_')) return 'os';
  if (id.startsWith('adc')) return 'adc';
  if (id === 'ab_dsa_algo' || id === 'striver' || id === 'ab_yt_only') return 'daa';
  return undefined;
}

/**
 * Keeps the study log in step with the ticks: the hours of each course ticked on a day are one session
 * (id "cp:date:e-course") on its subject, and unticking removes it. Only today's ticks add to the streak.
 */
function reconcileStudyLog(state) {
  try {
    const want = new Map();
    // From the day this began, a tick adds only the time not already recorded for its subject that day: an hour timed and
    // then ticked is one hour. Earlier days keep what they had.
    const from = getState().prefs.recordFrom || (setSlice('prefs', p => ({ ...p, recordFrom: todayKey() })), todayKey());
    const timed = new Map();
    getState().sessions.forEach(x => {
      if (x.id.startsWith('cp:') || !x.subjectId || x.date < from) return;
      const k = `${x.date}|${x.subjectId}`;
      timed.set(k, (timed.get(k) || 0) + x.minutes);
    });
    Object.keys(state.watched || {}).forEach(id => {
      const name = state.engLibrary.find(p => p.id === id)?.name;
      if (!name) return;
      hoursByDate(watchOf(state, id)).forEach((raw, date) => {
        const k = `${date}|${subjectOfCourse(id)}`;
        // A day that has passed keeps the speed it was watched at, whatever the speed is now.
        const old = date < todayKey() && getState().sessions.find(x => x.id === `cp:${date}:e-${id}`);
        const speed = (old && Number(/ at ([\d.]+)x$/.exec(old.note || '')?.[1])) || speedOf(state.settings, id);
        const full = Math.round((raw / speed) * 60);
        const already = Math.min(full, timed.get(k) || 0);
        if (already) timed.set(k, timed.get(k) - already);
        const minutes = full - already;
        if (minutes > 0) want.set(`cp:${date}:e-${id}`, { date, minutes, subjectId: subjectOfCourse(id), label: name, speed });
      });
    });
    const web = simulateAlgoCamp(toWebView(state));
    web.days.forEach(d => { if (d.block) d.block.sections.forEach(sc => {
      if (sc.checked && sc.studyHrs > 0) want.set(`cp:${d.iso}:w-${sc.secId}`, { date: d.iso, minutes: Math.round(sc.studyHrs * 60), subjectId: undefined, label: sc.title });
    }); });
    const have = getState().sessions.filter(x => x.id.startsWith('cp:'));
    const same = have.length === want.size && have.every(x => { const w = want.get(x.id); return w && w.minutes === x.minutes && w.date === x.date && (!w.speed || x.note?.endsWith(` at ${w.speed}x`)); });
    if (same) return;
    const today = todayKey();
    const fresh = [...want.keys()].filter(k => !have.some(x => x.id === k));
    setSlice('sessions', list => {
      const kept = list.filter(x => !x.id.startsWith('cp:'));
      const added = [...want.entries()].map(([id, w]) => ({ id, subjectId: w.subjectId, label: `Course Planner: ${w.label}`, date: w.date, minutes: w.minutes, source: 'manual', note: `Ticked in the Course Planner${w.speed ? ` at ${w.speed}x` : ''}`, createdAt: new Date().toISOString() }));
      return [...kept, ...added];
    });
    fresh.forEach(k => { const w = want.get(k); if (w.date === today) logActivity('session-recorded', { subjectId: w.subjectId, ref: k }); });
  } catch { /* the log is a convenience: never break the planner over it */ }
}

// ============================================================================
// 10. MAIN APPLICATION COMPONENT (DEFAULT EXPORT)
// ============================================================================
function CourseFlowApp({ openTab }) {
  const initialLoad = useMemo(() => loadSavedState(), []);
  const [state, setState] = useState(() => initialLoad.state);
  const [activeTab, setActiveTab] = useState(openTab || 'planner');
  // a link to a tab (from search) followed while the planner is already open
  useEffect(() => { if (openTab) setActiveTab(openTab); }, [openTab]);
  const [webSub, setWebSub] = useState('schedule');
  const [toasts, setToasts] = useState([]);
  const [undoSnapshot, setUndoSnapshot] = useState(null);
  const [pendingJump, setPendingJump] = useState(null);
  const [icsOpen, setIcsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  // close the More menu when you click anywhere else (a full-screen overlay can't work inside the blurred header)
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onDown = e => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuOpen]);
  const [bookmarksOpen, setBookmarksOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [icsOpts, setIcsOpts] = useState({
    calName: 'CourseFlow Study Plan',
    tracks: 'both',
    type: 'timed',
    engTime: '09:00',
    algoTime: '16:00',
    webTime: '19:00',
    reminder: '15',
  });
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (initialLoad.fromShare) {
      showToast('Loaded shared CourseFlow setup (your progress starts fresh)!', 'success');
    }
  }, [initialLoad.fromShare]);

  // Save into the store; take in changes that arrive from outside (a restored backup, data pulled from the cloud, a reset).
  // `mine` holds everything this page has put into the store, so its own writes coming back are never mistaken for outside changes.
  const storedPlan = useSlice('coursePlan');
  const mine = useRef(new WeakSet());
  const seen = useRef(storedPlan);
  useEffect(() => {
    if (getState().coursePlan === state) return;
    mine.current.add(state);
    const before = getState().coursePlan;
    setSlice('coursePlan', () => state);
    reconcileStudyLog(state);
    mirrorTicks(before, state);
    try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(PREV_STORAGE_KEY); } catch { /* ignore */ }
  }, [state]);
  useEffect(() => {
    if (storedPlan === seen.current) return;
    seen.current = storedPlan;
    if (storedPlan && mine.current.has(storedPlan)) return;
    setState(loadSavedState().state);
  }, [storedPlan]);

  const showToast = (msg, type = 'info', canUndo = false) => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, msg, type, canUndo }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), canUndo ? 5500 : 2600);
  };

  const handleSaveUndo = prevState => {
    setUndoSnapshot(JSON.parse(JSON.stringify(prevState)));
  };

  const handlePerformUndo = toastId => {
    if (!undoSnapshot) return;
    setState(undoSnapshot);
    setUndoSnapshot(null);
    setToasts(prev => prev.filter(t => t.id !== toastId));
    showToast('Undid last action!', 'info');
  };

  const engSched = useMemo(() => simulateEngineering(state), [state]);
  const webView = useMemo(() => toWebView(state), [state]);
  const webSched = useMemo(
    () => simulateAlgoCamp(WEB_ENABLED ? webView : { ...webView, algoSections: webView.algoSections.map(x => ({ ...x, active: false })) }),
    [webView]
  );
  const setWebState = useCallback(
    updater => setState(prev => fromWebView(prev, typeof updater === 'function' ? updater(toWebView(prev)) : updater)),
    []
  );
  const overlap = useMemo(() => buildCalendarOverlap(engSched, webSched), [engSched, webSched]);

  // ---- missed days and exam dates
  const todayISO = todayKey();
  const [catchOpen, setCatchOpen] = useState(null); // null | 'eng' | 'web' | 'both'
  const [catchHiddenOn, setCatchHiddenOn] = useState(() => {
    try { return localStorage.getItem('courseflow_catchup_hidden') || ''; } catch { return ''; }
  });
  const engCatch = useMemo(() => engCatchUpPlan(engSched, todayISO), [engSched, todayISO]);
  const webCatch = useMemo(() => webCatchUpPlan(webSched, todayISO), [webSched, todayISO]);
  const anyExam = useMemo(() => state.engLibrary.some(p => p.active && p.examDate), [state.engLibrary]);
  const examInfo = useMemo(() => {
    if (!anyExam) return { rows: buildExamRows(engSched, todayISO), fix: null, usingReplan: false };
    const usingReplan = engCatch.missedDays > 0;
    const base = usingReplan ? applyEngCatchUp(state) : state;
    const sched = usingReplan ? simulateEngineering(base) : engSched;
    const rows = buildExamRows(sched, todayISO);
    let fix = null;
    if (rows.some(examIsBad) && state.settings.engMode !== 'exam_first') {
      const alt = buildExamRows(simulateEngineering({ ...base, settings: { ...base.settings, engMode: 'exam_first' } }), todayISO);
      const altBad = alt.filter(examIsBad).length;
      fix = altBad === 0 ? 'all' : altBad < rows.filter(examIsBad).length ? 'some' : null;
    }
    return { rows, fix, usingReplan };
  }, [state, engSched, engCatch.missedDays, anyExam, todayISO]);
  const showCatchBanner = state.settings.planBy !== 'sections' && (engCatch.missedDays > 0 || webCatch.missedDays > 0) && catchHiddenOn !== todayISO;
  const openCatchUp = track => {
    const has = track === 'eng' ? engCatch.missedDays : track === 'web' ? webCatch.missedDays : engCatch.missedDays + webCatch.missedDays;
    if (!has) {
      showToast('No missed days. Everything before today is ticked.', 'info');
      return;
    }
    setCatchOpen(track);
  };
  const applyCatchUp = ({ eng, web, tomorrow = false }) => {
    handleSaveUndo(state);
    setState(prev => {
      let n = prev;
      if (eng) n = applyEngCatchUp(n, tomorrow);
      if (web) n = fromWebView(n, applyWebCatchUp(toWebView(n)));
      return n;
    });
    setCatchOpen(null);
    showToast(tomorrow ? 'Moved to tomorrow. Ticked work is kept.' : 'Replanned from today. Ticked work is kept.', 'success', true);
  };
  const dayPlanValue = useMemo(
    () => ({
      rowMap: new Map(overlap.rows.map(r => [r.iso, r])),
      slots: state.daySlots || {},
      setSlot: (iso, key, idx) =>
        setState(prev => {
          const day = { ...((prev.daySlots || {})[iso] || {}) };
          if (idx === null || idx === undefined) delete day[key];
          else day[key] = idx;
          const all = { ...(prev.daySlots || {}) };
          if (Object.keys(day).length) all[iso] = day;
          else delete all[iso];
          return { ...prev, daySlots: all };
        }),
      repeatLayout: (fromIso, mode) => {
        const src = (state.daySlots || {})[fromIso];
        if (!src || !Object.keys(src).length) return 0;
        const later = [...overlap.rows.map(r => r.iso)].sort().filter(i => i > fromIso);
        const targets = mode === 'all' ? later : later.slice(0, Number(mode));
        const add = {};
        targets.forEach(t => {
          const m = {};
          getDayPlanTasks(overlap.rows.find(r => r.iso === t)).forEach(task => {
            if (Number.isInteger(src[task.key])) m[task.key] = src[task.key];
          });
          if (Object.keys(m).length) add[t] = m;
        });
        setState(prev => ({ ...prev, daySlots: { ...(prev.daySlots || {}), ...add } }));
        return Object.keys(add).length;
      },
      setDay: (iso, map) =>
        setState(prev => {
          const all = { ...(prev.daySlots || {}) };
          if (Object.keys(map).length) all[iso] = map;
          else delete all[iso];
          return { ...prev, daySlots: all };
        }),
    }),
    [overlap.rows, state.daySlots]
  );
  const bookmarkIds = useMemo(() => new Set((state.bookmarks || []).map(b => b.id)), [state.bookmarks]);

  const toggleEngDay = (iso, currentlyChecked) => {
    const day = engSched.days.find(d => d.iso === iso);
    if (!day) return;
    const today = todayKey();
    setState(prev => day.items.reduce(
      (next, it) => applySectionTick(next, it.id, it.spans, !currentlyChecked, iso < today ? iso : today), prev));
  };

  const bySections = state.settings.planBy === 'sections';
  const setPlanBy = planBy => setState(prev => ({ ...prev, settings: { ...prev.settings, planBy } }));

  const toggleAssignment = assignmentId => {
    tickUnitQuestions(assignmentId, !state.assignmentChecks?.[assignmentId]);
    setState(prev => {
      const next = { ...(prev.assignmentChecks || {}) };
      if (next[assignmentId]) delete next[assignmentId];
      else next[assignmentId] = true;
      return { ...prev, assignmentChecks: next };
    });
  };

  const toggleEngItem = (day, itemId) => {
    const it = day.items.find(x => x.id === itemId);
    if (!it) return;
    const today = todayKey();
    setState(prev => applySectionTick(prev, it.id, it.spans, !it.checked, day.iso < today ? day.iso : today));
  };

  const courseCards = useMemo(() => {
    const basis = webView.settings.algoBasis;
    const secs = webView.algoSections;
    const cards = WEB_COURSES.map(c => {
      const own = secs.filter(x => courseOfSec(x) === c.id);
      const act = own.filter(x => x.active);
      const totSec = act.reduce((a, x) => a + getAlgoSecRawSec(x, basis), 0);
      const doneSec = act.reduce((a, x) => a + Math.min(getAlgoSecRawSec(x, basis), Math.max(0, Number(x.doneSec) || 0)), 0);
      return {
        ...c,
        total: own.length,
        active: act.length,
        hrs: totSec / 3600,
        pct: totSec > 0 ? (doneSec / totSec) * 100 : 0,
        firstIdx: own.length ? secs.indexOf(own[0]) : 1e9,
      };
    });
    return cards.sort((a, b) => a.firstIdx - b.firstIdx);
  }, [webView]);

  const toggleCourse = (courseId, on) =>
    setWebState(prev => ({
      ...prev,
      algoSections: prev.algoSections.map(x => (courseOfSec(x) === courseId ? { ...x, active: on } : x)),
    }));

  const runCourseFirst = courseId =>
    setWebState(prev => ({
      ...prev,
      algoSections: [
        ...prev.algoSections.filter(x => courseOfSec(x) === courseId),
        ...prev.algoSections.filter(x => courseOfSec(x) !== courseId),
      ],
    }));

  const toggleWebDay = (iso, currentlyChecked) => setWebState(algoToggleDayUpdater(iso, currentlyChecked));

  const toggleWebItem = (day, secPos) => {
    if (!day.block?.sections?.length) return;
    setWebState(algoToggleItemUpdater(day, secPos));
  };

  const toggleBookmark = item => {
    setState(prev => {
      const exists = (prev.bookmarks || []).some(b => b.id === item.id);
      const next = exists
        ? prev.bookmarks.filter(b => b.id !== item.id)
        : [{ ...item, createdAt: todayKey() }, ...(prev.bookmarks || [])];
      return { ...prev, bookmarks: next };
    });
  };

  const makeBackToBack = () => {
    if (!engSched.finishDate) {
      showToast('Engineering has no scheduled end date.', 'warn');
      return;
    }
    const nd = new Date(engSched.finishDate.getTime());
    nd.setDate(nd.getDate() + 1);
    setWebState(prev => ({ ...prev, settings: { ...prev.settings, algoStartDate: fmtISO(nd) } }));
    showToast(`Web Dev now starts ${fmtShortDate(nd)} (right after Engineering)!`, 'success');
  };

  // Export Google Calendar (.ics)
  const handleDownloadICS = () => {
    const { calName, tracks, type, engTime, webTime, reminder } = icsOpts;
    const remMin = parseInt(reminder, 10) || 0;
    const icsEsc = str =>
      String(str).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    const pad2 = n => String(n).padStart(2, '0');
    const fmtLocalDT = (d, hmStr, addHrs = 0) => {
      const [hh, mm] = hmStr.split(':').map(Number);
      const dt = new Date(d.getFullYear(), d.getMonth(), d.getDate(), hh, mm, 0);
      dt.setMinutes(dt.getMinutes() + Math.round(addHrs * 60));
      return `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}T${pad2(dt.getHours())}${pad2(dt.getMinutes())}00`;
    };
    const fmtAllDay = (d, addDays = 0) => {
      const dt = new Date(d.getFullYear(), d.getMonth(), d.getDate() + addDays);
      return `${dt.getFullYear()}${pad2(dt.getMonth() + 1)}${pad2(dt.getDate())}`;
    };

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//CourseFlow//Independent Timelines//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${icsEsc(calName || 'CourseFlow Study Plan')}`,
      'X-WR-TIMEZONE:Asia/Kolkata',
    ];
    const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
    const pushAlarm = () => {
      if (remMin > 0) lines.push('BEGIN:VALARM', `TRIGGER:-PT${remMin}M`, 'ACTION:DISPLAY', 'DESCRIPTION:Study Session', 'END:VALARM');
    };
    const pushEvent = (uidBase, d, startHM, totalHrs, summary, desc) => {
      if (type === 'allday') {
        lines.push(
          'BEGIN:VEVENT',
          `UID:${uidBase}@courseflow`,
          `DTSTAMP:${stamp}`,
          `DTSTART;VALUE=DATE:${fmtAllDay(d.dateObj)}`,
          `DTEND;VALUE=DATE:${fmtAllDay(d.dateObj, 1)}`,
          `SUMMARY:${icsEsc(summary)}`,
          `DESCRIPTION:${icsEsc(desc)}`
        );
        pushAlarm();
        lines.push('END:VEVENT');
        return;
      }
      const maxChunk = type === 'split3h' ? 3.0 : 24.0;
      let rem = totalHrs, offset = 0, part = 1;
      while (rem > EPS) {
        const chunk = Math.min(rem, maxChunk);
        const suf = type === 'split3h' && totalHrs > 3.0 ? ` [Part ${part}]` : '';
        lines.push(
          'BEGIN:VEVENT',
          `UID:${uidBase}-p${part}@courseflow`,
          `DTSTAMP:${stamp}`,
          `DTSTART;TZID=Asia/Kolkata:${fmtLocalDT(d.dateObj, startHM, offset)}`,
          `DTEND;TZID=Asia/Kolkata:${fmtLocalDT(d.dateObj, startHM, offset + chunk)}`,
          `SUMMARY:${icsEsc(summary + suf)}`,
          `DESCRIPTION:${icsEsc(desc)}`
        );
        pushAlarm();
        lines.push('END:VEVENT');
        rem -= chunk;
        offset += chunk + 0.5;
        part++;
      }
    };

    if (tracks === 'both' || tracks === 'eng') {
      engSched.days.forEach(d => {
        if (d.isRest || !d.items.length) return;
        const sum = `[ENG Day ${d.dayNumber}] ${d.items.map(x => x.name.split(' ')[0]).join(', ')} (${fmtHM(d.usedHrs)})`;
        const desc = d.items
          .map(x => {
            let line = `- ${x.name}: ${x.rangeLabel} (${fmtHM(x.watchHrs)})`;
            if (x.lectureList && x.lectureList.length) line += ` [${x.lectureList.map(l => `L${l.n} ${l.title}${l.part ? ` (${l.span})` : ''}`).join('; ')}]`;
            if (x.syncedAssignments && x.syncedAssignments.length) {
              line +=
                '\n  ' +
                x.syncedAssignments
                  .map(r => `${r.title.split(':')[0]} MAIN: ${r.mainRead} | Ex: ${r.mainExamples} | Prob: ${r.mainProblems}`)
                  .join('\n  ');
            }
            return line;
          })
          .join('\n');
        pushEvent(`eng-${d.iso}`, d, engTime, d.usedHrs, sum, desc);
      });
    }
    if (tracks === 'both' || tracks === 'web') {
      webSched.days.forEach(d => {
        if (d.isRest || !d.block) return;
        const sum = `[Web Dev Day ${d.dayNumber}] ${d.block.rangeLabel} (${fmtHM(d.studyHrs)})`;
        const desc = d.block.sections.map(sec => `- #${sec.pos} ${sec.title} (${sec.range})`).join('\n');
        pushEvent(`web-${d.iso}`, d, webTime, d.studyHrs, sum, desc);
      });
    }

    lines.push('END:VCALENDAR');
    const fname = tracks === 'eng' ? 'engineering_timeline.ics' : tracks === 'web' ? 'webdev_timeline.ics' : 'courseflow_all_timelines.ics';
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setIcsOpen(false);
    showToast(`Downloaded ${fname}!`, 'success');
  };

  // Export CSV
  const handleExportCSV = () => {
    const isWeb = activeTab === 'web';
    const isAlgo = isWeb;
    const csvSched = webSched;
    const csvNotes = state.webDayNotes;
    const rows = [];
    let fname = '';
    if (isAlgo) {
      fname = isWeb ? 'webdev_timeline.csv' : 'algocamp_timeline.csv';
      rows.push([isWeb ? 'Web Day' : 'Algo Day', 'Date', 'Type', 'Study Hrs', 'Phases', 'Lesson Range', 'Sections', 'Notes']);
      csvSched.days.forEach(d =>
        rows.push([
          d.isRest ? 'REST' : `Day ${d.dayNumber}`,
          d.iso,
          d.ruleLabel || 'Base',
          d.studyHrs.toFixed(2),
          d.block ? d.block.phaseIds.join('+') : '',
          d.block ? d.block.rangeLabel : '',
          d.block ? d.block.sections.map(sec => `#${sec.pos} ${sec.title} (${sec.range})`).join(' | ') : '',
          csvNotes[d.iso] || '',
        ])
      );
    } else {
      fname = 'engineering_timeline.csv';
      rows.push(['Eng Day', 'Date', 'Type', 'Watch Hrs', 'Subjects & Lectures', 'Synced Book Assignments', 'Notes']);
      engSched.days.forEach(d => {
        const syncedReadings = d.items
          .flatMap(x => x.syncedAssignments || [])
          .map(r => `${r.title.split(':')[0]} (${r.unit}): MAIN ${r.mainRead} | Ex ${r.mainExamples} | Prob ${r.mainProblems}`)
          .join(' || ');
        rows.push([
          d.isRest ? 'REST' : `Day ${d.dayNumber}`,
          d.iso,
          d.ruleLabel || 'Base',
          d.usedHrs.toFixed(2),
          d.items.map(x => `${x.name}: ${x.rangeLabel}${x.lectureList && x.lectureList.length ? ` [${x.lectureList.map(l => `L${l.n} ${l.title}`).join('; ')}]` : ''} (${fmtHM(x.watchHrs)})`).join(' | '),
          syncedReadings,
          state.engDayNotes[d.iso] || '',
        ]);
      });
    }
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`Exported ${fname}!`, 'success');
  };

  const backup = useBackup();

  // Switch-based Tab Router
  const mainTab = activeTab === 'web' ? 'web' : ['eng-timeline', 'overlap', 'sections'].includes(activeTab) ? 'weeks' : activeTab === 'engineering' ? 'setup' : 'day';
  const useExamOrder = () => {
    handleSaveUndo(state);
    setState(prev => ({ ...prev, settings: { ...prev.settings, engMode: 'exam_first' } }));
    showToast('Now studying the course with the earliest exam first.', 'success', true);
  };
  const renderActiveTab = () => {
    switch (!WEB_ENABLED && activeTab === 'web' ? 'planner' : activeTab) {
      case 'web':
        return (
          <div className="track-web space-y-3">
            <section className="bg-[#110f0d] border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="section-title">Courses in Web Dev</h2>
                <span className="text-xs text-slate-400">Tick the courses you want. Selected courses run one after another, in the order shown.</span>
              </div>
              <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }}>
                {courseCards.map((c, i) => (
                  <div
                    key={c.id}
                    className={`rounded-xl border p-3.5 space-y-2 bg-[#090707] ${
                      c.active > 0 ? 'border-amber-500/40' : 'border-slate-800 opacity-70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-start gap-2 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={c.active > 0}
                          onChange={() => toggleCourse(c.id, c.active === 0)}
                          className="w-4 h-4 mt-0.5 accent-amber-400 cursor-pointer shrink-0"
                        />
                        <span className="min-w-0">
                          <strong className="block text-sm text-slate-100 truncate">{c.name}</strong>
                          <span className="text-xs text-slate-400">{c.by}</span>
                        </span>
                      </label>
                      {c.active > 0 && (
                        <span className="tabular-nums text-xs font-bold px-1.5 py-0.5 rounded-sm bg-amber-500/15 text-amber-300 border border-amber-500/35 shrink-0">
                          RUNS #{i + 1}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 tabular-nums">
                      {c.active}/{c.total} sections · {c.hrs.toFixed(1)}h · {c.pct.toFixed(0)}% done
                    </div>
                    {i > 0 && (
                      <button
                        onClick={() => runCourseFirst(c.id)}
                        className="px-2.5 py-1 rounded-md bg-[#1a1715] border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white"
                      >
                        Run this first
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
            <div className="inline-flex items-center gap-1 bg-[#090707] border border-slate-800 rounded-xl p-1">
              {[
                { id: 'schedule', label: 'Schedule' },
                { id: 'sections', label: `Sections (${state.webSections.length})` },
              ].map(t => (
                <button
                  key={t.id}
                  onClick={() => setWebSub(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    webSub === t.id ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {webSub === 'schedule' ? (
              <AlgoTimelineView
                track={WEB_TRACK}
                state={webView}
                setState={setWebState}
                engSched={engSched}
                algoSched={webSched}
                onToast={showToast}
                onSaveUndo={() => handleSaveUndo(state)}
                onOpenCatchUp={openCatchUp}
                onToggleAlgoItem={toggleWebItem}
                onToggleAlgoDay={toggleWebDay}
                bookmarkIds={bookmarkIds}
                onToggleBookmark={toggleBookmark}
                pendingJump={pendingJump}
                onClearPendingJump={() => setPendingJump(null)}
              />
            ) : (
              <AlgoCurriculumView
                track={WEB_TRACK}
                state={webView}
                setState={setWebState}
                onToast={showToast}
                onSaveUndo={() => handleSaveUndo(state)}
              />
            )}
          </div>
        );
      case 'planner':
        return (
          <>
            <DayNotice
              missedDays={showCatchBanner ? engCatch.missedDays : 0}
              missedTime={fmtHM(engCatch.missedHrs)}
              late={bySections ? [] : examInfo.rows.filter(examIsBad).map(x => ({ name: x.name, date: x.exam, lateDays: x.lateDays, passed: x.status === 'passed' }))}
              fix={examInfo.fix}
              onTomorrow={() => applyCatchUp({ eng: true, web: false, tomorrow: true })}
              onReplan={() => setCatchOpen('both')}
              onExamOrder={useExamOrder}
              onExams={() => setActiveTab('engineering')}
              onLater={() => {
                try { localStorage.setItem('courseflow_catchup_hidden', todayISO); } catch { /* ignore */ }
                setCatchHiddenOn(todayISO);
              }}
            />
            <TodayFocusHub
                sectionsCard={bySections ? (
                  <SectionsToday
                    items={sectionsToday(state)}
                    fmtHM={fmtHM}
                    onToggle={(item, done) => setState(prev => applySectionDone(prev, item.courseId, item.section, done, todayISO))}
                    onOpen={() => setActiveTab('sections')}
                  />
                ) : null}
                state={state}
                engSched={engSched}
                webSched={webSched}
                onToggleEngItem={toggleEngItem}
                onToggleWebItem={toggleWebItem}
                onToggleAssignment={toggleAssignment}
                onJumpToTabDay={(tab, dayNum) => {
                  if (tab === 'web-timeline') {
                    setActiveTab('web');
                    setWebSub('schedule');
                  } else setActiveTab(tab);
                  setPendingJump({ tab, dayNum });
                }}
                onOpenBookmarks={() => setBookmarksOpen(true)}
                onToast={showToast}
              />
            {!bySections && <DayPlannerView />}
          </>
        );
      case 'overlap':
        return (
          <OverlapView
            state={webView}
            setState={setWebState}
            engSched={engSched}
            algoSched={webSched}
            overlap={overlap}
            onMakeBackToBack={makeBackToBack}
            onMatchStart={() => {
              setWebState(prev => ({ ...prev, settings: { ...prev.settings, algoStartDate: prev.settings.engStartDate } }));
              showToast('Matched both start dates.');
            }}
            onToast={showToast}
          />
        );
      case 'sections':
        return (
          <>
          <PlanSwitch value={state.settings.planBy} onChange={setPlanBy} />
          <SectionPlanner
            inputs={buildSectionPlanInputs(state)}
            prefs={normalizeSectionPrefs(state.sectionPlan)}
            onChange={next => setState(prev => ({ ...prev, sectionPlan: next }))}
            onSetDone={(courseId, spans, done) => setState(prev => applySectionTick(prev, courseId, spans, done, todayISO))}
            subjectOf={subjectOfCourse}
            fmtHM={fmtHM}
            fmtDay={iso => fmtFullDate(parseISO(iso))}
            todayISO={todayISO}
          />
          </>
        );
      case 'engineering':
        return (
          <>
            <ExamsCard state={state} setState={setState} examInfo={examInfo} todayISO={todayISO} onUseExamOrder={useExamOrder} />
            <EngTimelineView {...timeline} part="setup" />
            <PlanSwitch value={state.settings.planBy} onChange={setPlanBy} />
            <EngCurriculumView
              engSched={engSched}
              state={state}
              setState={setState}
              onToggleAssignment={toggleAssignment}
              onToast={showToast}
              onSaveUndo={handleSaveUndo}
            />
          </>
        );
      case 'eng-timeline':
      default:
        return <EngTimelineView {...timeline} part="weeks" />;
    }
  };
  const timeline = {
    state,
    setState,
    engSched,
    onToast: showToast,
    onSaveUndo: handleSaveUndo,
    onToggleEngItem: toggleEngItem,
    onToggleEngDay: toggleEngDay,
    onToggleAssignment: toggleAssignment,
    bookmarkIds,
    onToggleBookmark: toggleBookmark,
    pendingJump,
    onClearPendingJump: () => setPendingJump(null),
    onOpenCatchUp: openCatchUp,
  };

  return (
    <DayPlanContext.Provider value={dayPlanValue}>
    <div className="cf-root text-zinc-300">
      <style>{THEME_CSS}</style>
      <input ref={fileInputRef} type="file" accept=".json" onChange={e => { backup.restoreFile(e.target.files?.[0]); e.target.value = ''; }} className="hidden" />

      <header className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="page-title">Course Planner</h1>
          {!state.needsSetup && <PlanLine state={state} engSched={engSched} bySections={bySections} />}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div style={{ position: 'relative' }} ref={menuRef}>
            <button
              onClick={() => setMenuOpen(o => !o)}
              className="inline-flex min-h-9 items-center gap-1 px-3 rounded-lg bg-[#26201d] hover:bg-[#302825] text-[13px] font-medium text-zinc-100 max-sm:min-h-11"
            >
              More <ChevronDown className="w-3.5 h-3.5" />
            </button>
            {menuOpen && (
              <div
                className="bg-zinc-900 border border-zinc-700 rounded-xl shadow-lg overflow-hidden"
                style={{ position: 'absolute', right: 0, top: '100%', marginTop: 8, width: 230, zIndex: 50 }}
              >
                {!state.needsSetup && <button className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-left text-zinc-200 hover:bg-zinc-800" onClick={() => { setMenuOpen(false); setIcsOpts(o => ({ ...o, tracks: WEB_ENABLED ? 'both' : 'eng' })); setIcsOpen(true); }}>
                  <Calendar className="w-3.5 h-3.5" /> Add to my calendar
                </button>}
                <button className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-left text-zinc-200 hover:bg-zinc-800" onClick={() => { setMenuOpen(false); handleExportCSV(); }}>
                  <Download className="w-3.5 h-3.5" /> Download as a spreadsheet
                </button>
                <button className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-left text-zinc-200 hover:bg-zinc-800" onClick={() => { setMenuOpen(false); void backup.download(); }} title="Everything in CourseFlow, in one file">
                  <Download className="w-3.5 h-3.5" /> Download a full backup
                </button>
                <button className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-left text-zinc-200 hover:bg-zinc-800" onClick={() => { setMenuOpen(false); fileInputRef.current?.click(); }} title="Restore a backup file">
                  <Upload className="w-3.5 h-3.5" /> Restore a backup
                </button>
                <button className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-left text-rose-300 hover:bg-rose-500/15 border-t border-zinc-800" onClick={() => { setMenuOpen(false); setResetOpen(true); }}>
                  <RotateCcw className="w-3.5 h-3.5" /> Reset…
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {state.needsSetup ? (
        <SetupWizard
          courses={state.engLibrary.map(p => ({ id: p.id, name: p.name, source: p.source, hrs: getEffectiveEngItem(p, state.abToggles).hrs, color: p.color, active: p.active }))}
          today={todayKey()}
          onDone={choice => setState(prev => applySetup(prev, choice))}
        />
      ) : (<>
      <Tabs
        label="Course planner sections"
        value={mainTab}
        onChange={id => setActiveTab({ day: 'planner', weeks: 'eng-timeline', setup: 'engineering', web: 'web' }[id])}
        items={[{ id: 'day', label: 'Day' }, { id: 'weeks', label: 'Weeks' }, { id: 'setup', label: 'Setup' }, ...(WEB_ENABLED ? [{ id: 'web', label: 'Web Dev' }] : [])]}
      />

      {/* Main Content */}
      <div className="space-y-4">
        {mainTab === 'weeks' && (
          <Tabs small label="Ways to see the weeks" value={activeTab} onChange={setActiveTab} items={[{ id: 'eng-timeline', label: 'Day by day' }, { id: 'overlap', label: 'Month' }, { id: 'sections', label: 'By book section' }]} />
        )}
        {renderActiveTab()}
      </div>
      </>)}

      {catchOpen && (
        <CatchUpModal
          key={catchOpen}
          initial={catchOpen}
          state={state}
          engSched={engSched}
          webSched={webSched}
          engCatch={engCatch}
          webCatch={webCatch}
          onClose={() => setCatchOpen(null)}
          onApply={applyCatchUp}
        />
      )}

      {/* Revision & Hard-Topic Bookmark Queue Modal */}
      <Modal open={bookmarksOpen} onClose={() => setBookmarksOpen(false)} title="Topics to revise" maxWidth="max-w-xl">
        {(state.bookmarks || []).length === 0 ? (
          <div className="bg-[#090707] border border-slate-800 rounded-xl p-6 text-center text-xs text-slate-400">
            Nothing yet. Press the bookmark beside a lecture block in Weeks to keep it here.
          </div>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {state.bookmarks.map(bm => (
              <div
                key={bm.id}
                className="flex items-center justify-between gap-2 bg-[#090707] border border-slate-800 rounded-xl p-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`tabular-nums text-xs font-bold px-1.5 py-0.5 rounded-sm uppercase ${
                        bm.track === 'eng'
                          ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/35'
                          : 'bg-amber-500/15 text-amber-300 border border-amber-500/35'
                      } ${bm.track === 'web' ? 'track-web' : ''}`}
                    >
                      {bm.track}
                    </span>
                    <strong className="text-slate-100 truncate">{bm.title}</strong>
                  </div>
                  <div className="tabular-nums text-xs text-slate-400 mt-1">{bm.meta}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {bm.url && (
                    <a
                      href={bm.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-indigo-500/20 text-indigo-300 text-xs font-semibold"
                    >
                      Review <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  <button
                    onClick={() => toggleBookmark(bm)}
                    className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300"
                    title="Mark Revised & Remove"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* Clean Share Setup Link Modal */}
      {/* Google Calendar (.ics) Modal */}
      <Modal open={icsOpen} onClose={() => setIcsOpen(false)} title="Add to my calendar">
        <div className="space-y-3">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Calendar Name</label>
            <input aria-label="Calendar name"
              type="text"
              value={icsOpts.calName}
              onChange={e => setIcsOpts({ ...icsOpts, calName: e.target.value })}
              className="w-full bg-[#090707] border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-100"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {WEB_ENABLED && (
            <div>
              <label className="block text-xs text-slate-400 mb-1">Tracks to Export</label>
              <select aria-label="Tracks to export"
                value={icsOpts.tracks}
                onChange={e => setIcsOpts({ ...icsOpts, tracks: e.target.value })}
                className="w-full bg-[#090707] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="both">Both Tracks</option>
                <option value="eng">Engineering Only</option>
                <option value="web">Web Dev Only</option>
              </select>
            </div>
            )}
            <div>
              <label className="block text-xs text-slate-400 mb-1">Event Type</label>
              <select aria-label="Event type"
                value={icsOpts.type}
                onChange={e => setIcsOpts({ ...icsOpts, type: e.target.value })}
                className="w-full bg-[#090707] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value="timed">Timed Blocks (IST)</option>
                <option value="split3h">Timed Split (Max 3h)</option>
                <option value="allday">All-Day Events</option>
              </select>
            </div>
          </div>

          {icsOpts.type !== 'allday' && (
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs text-cyan-300 mb-1">Starts at</label>
                <input aria-label="Engineering event time"
                  type="time"
                  value={icsOpts.engTime}
                  onChange={e => setIcsOpts({ ...icsOpts, engTime: e.target.value })}
                  className="w-full bg-[#090707] border border-slate-700 rounded-lg px-2.5 py-1.5 tabular-nums text-xs text-slate-100"
                />
              </div>
              {WEB_ENABLED && (
              <div className="track-web">
                <label className="block text-xs text-amber-400 mb-1">Web Dev Start Time</label>
                <input aria-label="Web Dev event time"
                  type="time"
                  value={icsOpts.webTime}
                  onChange={e => setIcsOpts({ ...icsOpts, webTime: e.target.value })}
                  className="w-full bg-[#090707] border border-slate-700 rounded-lg px-2.5 py-1.5 tabular-nums text-xs text-slate-100"
                />
              </div>
              )}
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-400 mb-1">Reminder Alert</label>
            <select aria-label="Reminder"
              value={icsOpts.reminder}
              onChange={e => setIcsOpts({ ...icsOpts, reminder: e.target.value })}
              className="w-full bg-[#090707] border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
            >
              <option value="15">15 minutes before</option>
              <option value="10">10 minutes before</option>
              <option value="30">30 minutes before</option>
              <option value="0">None</option>
            </select>
          </div>

          <div className="bg-[#090707] border border-slate-800 rounded-lg p-2.5 text-xs text-slate-400">
            Import at <strong className="text-slate-200">calendar.google.com → Settings → Import &amp; export → Import</strong>.
          </div>

          <div className="flex justify-end gap-2">
            <button onClick={() => setIcsOpen(false)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold">
              Cancel
            </button>
            <button onClick={handleDownloadICS} className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold">
              Download the calendar file
            </button>
          </div>
        </div>
      </Modal>

      <ResetDialog open={resetOpen} onClose={() => setResetOpen(false)} />

      {/* Toasts */}
      <div className="fixed bottom-10 right-5 z-50 flex flex-col gap-2 pointer-events-none">
        {toasts.map(t => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-center gap-2.5 px-3.5 py-2 rounded-xl text-xs font-semibold shadow-xl border bg-[#1a1715] ${
              t.type === 'success'
                ? 'border-emerald-500/45 text-emerald-300'
                : t.type === 'warn'
                ? 'border-amber-500/45 text-amber-300'
                : 'border-cyan-500/45 text-slate-100'
            }`}
          >
            <span>{t.msg}</span>
            {t.canUndo && undoSnapshot && (
              <button
                onClick={() => handlePerformUndo(t.id)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white text-xs font-bold"
              >
                <Undo2 className="w-3 h-3" /> Undo
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
    </DayPlanContext.Provider>
  );
}

const THEME_CSS = `
/* Course planner: CourseFlow's charcoal, ivory and burgundy, applied only inside .cf-root.
   The page was written with Tailwind's slate / cyan / amber / emerald colour names, so those names are re-pointed here.
   Course colours are saved with each course and are not touched by this. */
.cf-root{
  --color-slate-50:#fbf8f3;--color-slate-100:#f4efe7;--color-slate-200:#e4ded5;--color-slate-300:#d0c9c0;--color-slate-400:#a9a19a;
  --color-slate-500:#8f857d;--color-slate-600:#7a716b;--color-slate-700:#46403c;--color-slate-800:#25211e;--color-slate-900:#110f0d;--color-slate-950:#090707;
  --color-cyan-200:#f4efe7;--color-cyan-300:#e4ded5;--color-cyan-400:#d0c9c0;--color-cyan-500:#8f857d;--color-cyan-600:#581f1e;
  --color-indigo-200:#f1bcb7;--color-indigo-300:#ea9b95;--color-indigo-400:#e07a74;--color-indigo-500:#b34444;--color-indigo-600:#581f1e;
  --color-amber-200:#e8d3b0;--color-amber-300:#d9b985;--color-amber-400:#c59b60;--color-amber-500:#c59b60;--color-amber-600:#a98049;
  --color-emerald-200:#d3e3d8;--color-emerald-300:#b0ccb9;--color-emerald-400:#8fb39c;--color-emerald-500:#759b83;--color-emerald-600:#5f806b;
  --color-violet-200:#f4efe7;--color-violet-300:#d0c9c0;--color-violet-400:#a9a19a;--color-violet-500:#8f857d;--color-violet-600:#7a716b;
  --color-rose-200:#f5cccc;--color-rose-300:#e9a3a3;--color-rose-400:#e07a74;--color-rose-500:#cb6868;--color-rose-600:#b34444;
  --color-pink-200:#e4ded5;--color-pink-300:#e4ded5;--color-pink-400:#a9a19a;--color-pink-500:#8f857d;
  --color-orange-300:#e0a987;--color-orange-500:#c0703f;
  accent-color:#759b83;
}
/* Web Dev is the marigold track on most screens and petal pink where the page marks it .track-web */
.cf-root .track-web,.cf-root .track-web.cf-self{
  --color-amber-200:#f2d5d0;--color-amber-300:#e6b6b1;--color-amber-400:#d98f8a;--color-amber-500:#b96a68;--color-amber-600:#96504e;
}
.cf-root .accent-amber-400{accent-color:var(--color-amber-400)}
.cf-root .accent-cyan-400{accent-color:var(--color-cyan-500)}
.cf-root .accent-emerald-400{accent-color:var(--color-emerald-500)}
/* Solid burgundy buttons carry ivory, and field outlines are light enough to find. */
.cf-root :where([class*="bg-indigo-600"],[class*="bg-cyan-600"]){color:#f4efe7}
.cf-root :where(input:not([type=checkbox]):not([type=radio]):not([type=range]),select,textarea){border-color:#7a716b}
.cf-root :where(input,select,textarea):focus-visible{border-color:#f4efe7}
/* Lists inside a card lie in a sunk panel, and what lies on that panel is lifted again: the same light as the rest of the site. */
.cf-root .card :is(.rounded-xl,.rounded-lg).border:not(button,a,input,select,label,nav,[class*="border-amber"]){border-color:transparent;background:#0c0a09;box-shadow:inset -1px 2px 6px rgb(0 0 0 / .8),inset 1px -1px 0 rgb(255 232 206 / .06)}
.cf-root .card :is(.rounded-xl,.rounded-lg).border :is(.rounded-xl,.rounded-lg).border:not(button,a,input,select,label){background:#171311;box-shadow:inset 0 1px 0 rgb(255 232 206 / .07)}
.cf-root .card :is(.rounded-xl,.rounded-lg).border :is(.rounded-xl,.rounded-lg).border :is(.rounded-xl,.rounded-lg).border:not(button,a,input,select,label){background:#0f0d0b;box-shadow:none}
@layer base{
  .cf-root *,.cf-root ::before,.cf-root ::after{border-color:var(--color-zinc-800)}
  .cf-root button,.cf-root [role=button],.cf-root select,.cf-root summary{cursor:pointer}
  .cf-root button:disabled{cursor:not-allowed}
  .cf-root input[type=date],.cf-root input[type=number],.cf-root input[type=text],.cf-root input[type=time],.cf-root select,.cf-root textarea{color-scheme:dark}
}
`;

const LINKABLE_TABS = ['planner', 'eng-timeline', 'sections', 'overlap', 'analytics', 'engineering'];

export default function CourseFlow({ openTab }: { openTab?: string } = {}) {
  return (
    <ErrorBoundary>
      <CourseFlowApp openTab={LINKABLE_TABS.includes(openTab) ? openTab : undefined} />
    </ErrorBoundary>
  );
}

/** What the reminder says about today: blocks left, their minutes and the next lecture. */
export function reminderPlan() {
  const s = courseflowSummary();
  const left = s.todayItems.filter(x => !x.done);
  if (!s.active || !left.length) return undefined;
  const lectures = left.flatMap(x => x.lectures || []).filter(l => !l.done);
  const next = lectures[0];
  return { left: lectures.length || left.length, minutes: Math.round(left.reduce((n, x) => n + x.hrs, 0) * 60), next: next && next.title.replace(/^\d+\. /, '') };
}

/** A read-only digest of the saved plan for the dashboard. It runs the same schedule code as the planner. */
export function todayLeft(plan) {
  const state = loadSavedStateFrom(plan);
  if (state.needsSetup) return { total: 0, left: 0 };
  if (state.settings.planBy === 'sections') {
    const list = sectionsToday(state);
    return { total: list.length, left: list.filter(x => !x.done).length };
  }
  const day = simulateEngineering(state).days.find(d => d.iso === todayKey());
  const items = day && !day.isRest ? day.items : [];
  return { total: items.length, left: items.filter(it => !it.checked).length };
}

/** The courses planned to end after their exam, and whether studying the earliest exam first would put that right. */
const csvText = rows => rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
/** The planned lectures, or the homework units, as a spreadsheet. */
export function plannerCsv(kind) {
  const { state } = loadSavedState();
  const active = state.engLibrary.filter(p => p.active);
  if (kind === 'homework') {
    return csvText([['Course', 'Unit', 'Reading', 'Examples', 'Questions', 'Done'], ...active.flatMap(p => homeworkUnits(p.id).map(u => [courseName(p.name), u.title, u.read, u.examples, u.problems, state.assignmentChecks?.[u.id] ? 'yes' : 'no']))]);
  }
  const day = new Map();
  simulateEngineering(state).days.forEach(d => d.items.forEach(it => lecturesWithin(state, it.id, it.spans).forEach(l => { if (!day.has(`${l.resId}:${l.videoId}`)) day.set(`${l.resId}:${l.videoId}`, d.iso); })));
  return csvText([['Course', 'Lecture', 'Minutes', 'Paid', 'Planned for', 'Watched'], ...plannerPlaylists(state).flatMap(r => r.videos.map(v => [courseName(r.title), v.title, Math.round(v.sec / 6) / 10, v.paid ? 'yes' : 'no', day.get(`${r.id}:${v.id}`) || '', v.done ? 'yes' : 'no']))]);
}
/** Planned hours for each week, Monday to Sunday, and how many of them were ticked. */
export function planWeeks() {
  const { state } = loadSavedState();
  if (state.needsSetup) return [];
  return weeksOf(simulateEngineering(state).days).map(w => ({ from: w.key, planned: w.days.reduce((n, d) => n + d.usedHrs, 0) }));
}

/** What Syllabus only takes off the plan for one course. */
export function syllabusSaving(state, courseId) {
  const p = state.engLibrary.find(x => x.id === courseId);
  const hrs = p ? untaughtSpans(getEffectiveEngItem(p, state.abToggles)).reduce((n, [a, b]) => n + b - a, 0) : 0;
  if (hrs < 0.05) return { hrs: 0, days: 0 };
  const days = on => simulateEngineering({ ...state, engLibrary: state.engLibrary.map(x => (x.id === courseId ? { ...x, active: true, syllabusOnly: on } : x)) }).finishDayNum;
  return { hrs, days: Math.max(0, days(false) - days(true)) };
}

/** The plan at other daily hours, worked out but not saved: when it ends and which exams it misses. */
export function planPreview(state, hours) {
  const today = todayKey();
  const next = { ...state, settings: { ...state.settings, engPlanMode: 'hours', engDailyHours: hours } };
  const eng = simulateEngineering(next);
  const base = engCatchUpPlan(eng, today).missedDays > 0 ? simulateEngineering(applyEngCatchUp(next)) : eng;
  return {
    finish: base.finishDate ? fmtISO(base.finishDate) : '',
    missed: buildExamRows(base, today).filter(examIsBad).map(x => ({ name: x.name, date: x.exam, lateDays: x.lateDays, passed: x.status === 'passed' })),
  };
}

/** The plan's days in weeks that start on Monday. */
export function weeksOf(days) {
  const out = [];
  days.forEach(d => {
    const start = new Date(d.dateObj);
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const key = fmtISO(start);
    if (out[out.length - 1]?.key !== key) out.push({ key, days: [] });
    out[out.length - 1].days.push(d);
  });
  return out;
}

function examRiskOf(state, eng, today) {
  if (state.needsSetup || !state.engLibrary.some(p => p.active && p.examDate)) return { rows: [], fix: null };
  const late = engCatchUpPlan(eng, today).missedDays > 0;
  const base = late ? applyEngCatchUp(state) : state;
  const rows = sched => buildExamRows(sched, today).filter(examIsBad);
  const bad = rows(late ? simulateEngineering(base) : eng);
  let fix = null;
  if (bad.length && state.settings.engMode !== 'exam_first') {
    const left = rows(simulateEngineering({ ...base, settings: { ...base.settings, engMode: 'exam_first' } })).length;
    fix = left === 0 ? 'all' : left < bad.length ? 'some' : null;
  }
  return { rows: bad.map(x => ({ name: x.name, courseId: x.id, date: x.exam, lateDays: x.lateDays, passed: x.status === 'passed' })), fix };
}

/** Changes the saved plan from outside the planner. Returns a function that puts back just what this changed. */
function changePlan(change) {
  const plan = classroomPlan();
  const next = change(plan);
  if (next === plan) return () => {};
  setSlice('coursePlan', () => next);
  reconcileStudyLog(next);
  mirrorTicks(plan, next);
  return () => {
    const now = classroomPlan();
    const back = { ...now, settings: { ...now.settings, engMode: plan.settings.engMode }, watched: { ...now.watched } };
    Object.keys({ ...next.watched, ...plan.watched }).forEach(id => {
      if (JSON.stringify(next.watched[id]) !== JSON.stringify(plan.watched[id])) { if (plan.watched[id]) back.watched[id] = plan.watched[id]; else delete back.watched[id]; }
    });
    back.engLibrary = now.engLibrary.map(p => ({ ...p, doneHrs: plan.engLibrary.find(x => x.id === p.id)?.doneHrs ?? p.doneHrs }));
    setSlice('coursePlan', () => back);
    reconcileStudyLog(back);
    mirrorTicks(now, back);
  };
}
/** Brings the time that ticks add in line with what else is recorded. */
export const recountStudy = () => { const plan = classroomPlan(); if (!plan.needsSetup) reconcileStudyLog(plan); };
/** Marks hours of a course watched today, or not. Returns its undo. */
export const saveTicks = (courseId, spans, done) => changePlan(plan => applySectionTick(plan, courseId, spans, done, todayKey()));
/** The speed a course is watched at, from the player: its days are planned at that speed. */
export const saveCourseSpeed = (courseId, speed) => {
  const plan = classroomPlan();
  if (!plan || plan.needsSetup || !plan.engLibrary.some(p => p.id === courseId && p.active) || speedOf(plan.settings, courseId) === speed) return;
  setSlice('coursePlan', () => ({ ...plan, settings: { ...plan.settings, courseSpeeds: { ...(plan.settings.courseSpeeds || {}), [courseId]: speed } } }));
};
/** Plans the course with the earliest exam first. Returns its undo. */
export const saveExamOrder = () => changePlan(plan => ({ ...plan, settings: { ...plan.settings, engMode: 'exam_first' } }));

export function courseflowSummary() {
  const today = todayKey();
  const { state } = loadSavedState();
  const eng = simulateEngineering(state);
  const risk = examRiskOf(state, eng, today);
  // The same switch the planner applies: while the Web Dev track is hidden, none of it is counted anywhere.
  const view = toWebView(state);
  if (state.needsSetup) {
    // Nothing has been chosen yet, so there is nothing to report.
    return { planBy: 'lectures', today, active: false, totalHrs: 0, doneHrs: 0, pct: 0, tracks: [], todayItems: [], missedDays: 0, missedHrs: 0, exams: [], examRisk: [], examFix: null, days: {}, week: {} };
  }
  const web = simulateAlgoCamp(WEB_ENABLED ? view : { ...view, algoSections: view.algoSections.map(x => ({ ...x, active: false })) });
  const days = {};
  const mark = (iso, status) => {
    const was = days[iso];
    if (!was || (status === 'missed' && was !== 'missed') || (was === 'planned' && status === 'partial')) days[iso] = status;
  };
  const dayStatus = (iso, hasItems, checked, partial) => {
    if (!hasItems) return null;
    if (checked) return 'done';
    if (partial) return iso < today ? 'missed' : 'partial';
    return iso < today ? 'missed' : 'planned';
  };
  eng.days.forEach(d => {
    const st = dayStatus(d.iso, !d.isRest && d.items.length > 0, d.checked, d.partialChecked);
    if (st) mark(d.iso, st);
  });
  if (WEB_ENABLED) web.days.forEach(d => {
    const st = dayStatus(d.iso, !d.isRest && !!d.block && d.block.sections.length > 0, d.checked, d.partialChecked);
    if (st) mark(d.iso, st);
  });
  const todayItems = [];
  const eToday = eng.days.find(d => d.iso === today);
  if (eToday && !eToday.isRest) {
    eToday.items.forEach(it => todayItems.push({ track: 'Engineering', title: it.name, detail: it.rangeLabel, hrs: it.watchHrs, done: !!it.checked, color: it.color, courseId: it.id, spans: it.spans, lectures: lecturesWithin(state, it.id, it.spans) }));
  }
  const wToday = WEB_ENABLED && web.days.find(d => d.iso === today);
  if (wToday && !wToday.isRest && wToday.block) {
    wToday.block.sections.forEach(sc => todayItems.push({ track: 'Web Dev', title: sc.title, detail: sc.range, hrs: sc.studyHrs, done: !!sc.checked, color: '' }));
  }
  let planBy = 'lectures';
  let engCatch = engCatchUpPlan(eng, today);
  let finish = eng.finishDate ? fmtISO(eng.finishDate) : '';
  if (state.settings.planBy === 'sections') {
    // Today, the calendar and the finish date follow the section plan. It always plans from today, so nothing is "missed".
    planBy = 'sections';
    const list = sectionsToday(state);
    todayItems.splice(0, todayItems.length, ...list.map(x => ({ track: 'Engineering', title: x.title, detail: x.detail, hrs: x.hours, done: x.done, color: x.color, ...(x.spans?.length ? { courseId: x.courseId, spans: x.spans } : {}), lectures: x.spans?.length ? lecturesWithin(state, x.courseId, x.spans) : [] })));
    for (const iso of Object.keys(days)) delete days[iso];
    Object.values(state.watched || {}).forEach(map => Object.values(map).forEach(on => { if (on) days[on] = 'done'; }));
    list.plan.days.forEach(d => { if (d.items.length && d.date > today) days[d.date] = 'planned'; });
    if (list.length) days[today] = list.every(x => x.done) ? 'done' : list.some(x => x.done) ? 'partial' : 'planned';
    engCatch = { missedDays: 0, missedHrs: 0 };
    finish = list.plan.finish || '';
  }
  // The dashboard's week, Monday to Sunday: the same lists the planner shows for those days.
  const monday = parseISO(today);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const sectionDays = planBy === 'sections' ? sectionsToday(state).plan.days : null;
  const week = {};
  for (let i = 0; i < 7; i++) {
    const date = new Date(monday);
    date.setDate(monday.getDate() + i);
    const iso = fmtISO(date);
    if (iso === today) {
      week[iso] = todayItems;
    } else if (sectionDays) {
      // The section plan always plans from today, so it has nothing for the days already gone.
      const planned = iso > today ? sectionDays.find(d => d.date === iso)?.items || [] : [];
      week[iso] = planned.map(item => {
        const course = buildSectionPlanInputs(state).courses.find(c => c.id === item.courseId);
        const sec = course.sections.find(x => x.id === item.sectionId);
        return { track: 'Engineering', title: sec.title, detail: [course.name, sec.lectures || sec.pageText].filter(Boolean).join(' · '), hrs: item.hours, done: false, color: course.color };
      });
    } else {
      const day = eng.days.find(d => d.iso === iso);
      week[iso] = day && !day.isRest ? day.items.map(it => ({ track: 'Engineering', title: it.name, detail: it.rangeLabel, hrs: it.watchHrs, done: !!it.checked, color: it.color })) : [];
    }
  }
  const webCatch = WEB_ENABLED ? webCatchUpPlan(web, today) : { missedDays: 0, missedHrs: 0 };
  const exams = (state.engLibrary || [])
    .filter(p => p.active && p.examDate && p.examDate >= today)
    .map(p => ({ name: p.name, date: p.examDate, daysLeft: diffDays(today, p.examDate), color: p.color }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const totalHrs = eng.totalWatchHrs + (WEB_ENABLED ? web.totalStudyHrs : 0);
  const doneHrs = eng.doneWatch + (WEB_ENABLED ? web.doneStudy : 0);
  return {
    planBy,
    today,
    active: eng.activeCount + (WEB_ENABLED ? web.activeCount : 0) > 0,
    totalHrs,
    doneHrs,
    pct: totalHrs > 0 ? (doneHrs / totalHrs) * 100 : 0,
    tracks: [
      { name: 'Engineering', courses: eng.activeCount, hrs: eng.totalWatchHrs, doneHrs: eng.doneWatch, finish },
      ...(WEB_ENABLED ? [{ name: 'Web Dev', courses: web.activeCount, hrs: web.totalStudyHrs, doneHrs: web.doneStudy, finish: web.finishDate ? fmtISO(web.finishDate) : '' }] : []),
    ],
    todayItems,
    missedDays: engCatch.missedDays + webCatch.missedDays,
    missedHrs: engCatch.missedHrs + webCatch.missedHrs,
    exams,
    examRisk: planBy === 'sections' ? [] : risk.rows,
    examFix: planBy === 'sections' ? null : risk.fix,
    days,
    week,
  };
}
