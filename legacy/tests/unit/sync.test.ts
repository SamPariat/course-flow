// Sync round trip against a real PostgreSQL (PGlite) with the generated schema and Row Level Security:
// push everything, pull it back, compare; then push small changes and deletions and check only those travel.
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { setToday, advance } from './fakeDate'
import { getState, setSlice, replaceAll, normalise } from '../../src/store/store'
import { addLectureNote, addLectureBookmark, addCheckpoint, recordCheckpoint, setLecturePosition, deleteLectureNote, importSyllabus, saveResource, addVideos, setVideoDone, setTopicEstimate, deleteResource, setTopicStatus, addQuestions, saveQuestion, recordAttempt } from '../../src/store/actions'
import { toQuestion, type BookCatalog } from '../../src/lib/bookQuestions'
import * as P from '../../src/store/planActions'
import * as T from '../../src/store/timer'
import * as R from '../../src/store/reviewActions'
import { TABLES } from '../../src/sync/tables'
import { push, pull, hashesOf, type DbClient, type DbQuery, type DbResult, type Hashes } from '../../src/sync/engine'
import { currentTasks } from '../../src/lib/planStats'
import type { AppData, Unit } from '../../src/types/models'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }

/** Canonical JSON: object keys sorted (jsonb reorders them), arrays kept in order. */
const canon = (v: unknown): unknown => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, canon((v as Record<string, unknown>)[k])])) : v)
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b))
function diff(a: AppData, b: AppData): string[] {
  const out: string[] = []
  for (const k of Object.keys(a) as (keyof AppData)[]) if (!same(a[k], b[k])) out.push(k)
  return out
}

/* --------------------------------------------------- a PostgREST-like client */
const db = new PGlite()
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated; grant usage on schema public to anon, authenticated;
`)
await db.exec(readFileSync(process.cwd() + '/supabase/schema.sql', 'utf8'))
const ME = '11111111-1111-1111-1111-111111111111', OTHER = '22222222-2222-2222-2222-222222222222'
await db.exec(`insert into public.allowed_emails values ('me@example.com'), ('other@example.com'); insert into auth.users values ('${ME}', 'me@example.com'), ('${OTHER}', 'other@example.com');`)
let requests = 0
const asUser = async (uid: string, email: string) => db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false); select set_config('request.jwt.claims', '${JSON.stringify({ sub: uid, email })}', false);`)

function client(): DbClient {
  const cols = (t: string) => ['user_id', ...TABLES.find((x) => x.table === t)!.cols.map((c) => c.name)]
  const keyOf = (t: string) => TABLES.find((x) => x.table === t)!.key
  return {
    from(table: string) {
      return {
        select() {
          const f: { eq?: [string, unknown]; order?: string; range?: [number, number] } = {}
          const q: DbQuery<Record<string, unknown>[]> = {
            eq(c, v) { f.eq = [c, v]; return q }, in() { return q }, order(c) { f.order = c; return q }, range(a, b) { f.range = [a, b]; return q },
            then(res, rej) {
              requests++
              const sql = `select to_jsonb(t) as j from public.${table} t where ${f.eq![0]} = $1 order by ${f.order} limit ${f.range![1] - f.range![0] + 1} offset ${f.range![0]}`
              return db.query<{ j: Record<string, unknown> }>(sql, [f.eq![1]]).then((r) => ({ data: r.rows.map((x) => x.j), error: null }) as DbResult<Record<string, unknown>[]>, (e) => ({ data: null, error: { message: e.message } })).then(res, rej)
            },
          }
          return q
        },
        upsert(rows) {
          requests++
          const c = cols(table)
          const key = keyOf(table)
          const sql = `insert into public.${table} (${c.join(', ')}) select ${c.join(', ')} from jsonb_populate_recordset(null::public.${table}, $1::jsonb)
            on conflict (user_id${key ? `, ${key}` : ''}) do update set ${c.filter((x) => x !== 'user_id' && x !== key).map((x) => `${x} = excluded.${x}`).join(', ')}`
          return db.query(sql, [JSON.stringify(rows)]).then(() => ({ error: null }), (e) => ({ error: { message: e.message } }))
        },
        delete() {
          const f: { eq?: [string, unknown]; in?: [string, unknown[]] } = {}
          const q: DbQuery = {
            eq(c, v) { f.eq = [c, v]; return q }, in(c, v) { f.in = [c, v]; return q }, order() { return q }, range() { return q },
            then(res, rej) {
              requests++
              const sql = `delete from public.${table} where ${f.eq![0]} = $1${f.in ? ` and ${f.in[0]} = any($2::text[])` : ''}`
              return db.query(sql, f.in ? [f.eq![1], f.in[1]] : [f.eq![1]]).then(() => ({ error: null }) as DbResult, (e) => ({ error: { message: e.message } })).then(res, rej)
            },
          }
          return q
        },
      }
    },
  }
}

/* ------------------------------------------------- build a realistic data set */
setToday(2027, 1, 4)
const unit = (sid: string, n: number): Unit[] => [{ id: `${sid}-u1`, label: 'Unit 1', title: 'Basics', hours: '8', origin: 'manual', topics: Array.from({ length: n }, (_, i) => ({ id: `${sid}-t${i}`, number: `1.${i + 1}`, title: `${sid} topic ${i}`, group: i < 2 ? 'Intro' : undefined, subtopics: i === 0 ? [{ id: `${sid}-s0`, title: 'A subtopic', origin: 'manual' as const }] : [], origin: 'manual' as const })) }]
importSyllabus('os', unit('os', 5), { kind: 'manual', label: 'test', importedAt: new Date().toISOString() })
importSyllabus('cn', unit('cn', 3), { kind: 'manual', label: 'test', importedAt: new Date().toISOString() })
setTopicEstimate('os-t1', 90, 'Changed by hand')
const rid = saveResource({ title: 'OS lectures', type: 'playlist', subjectId: 'os', topicId: 'os-t2' } as never)
addVideos(rid as string, [{ title: 'Lecture 1', sec: 1800 }, { title: 'Lecture 2: threads, "quoted"', sec: 2400 }] as never)
const book = saveResource({ title: 'Galvin, chapter 3', type: 'book', subjectId: 'os', durationMin: 120, pages: 40, chapter: '3' } as never)
const pid = P.createPlan({ name: 'Plan, with comma', scope: { subjects: { os: 'all', cn: 'all' }, kinds: ['reading', 'lecture', 'practice', 'revision', 'custom'] }, start: '2027-01-04', durationDays: 21,
  availability: { weekdayMin: [0, 120, 120, 120, 120, 120, 60], sessionMin: 60, bufferDays: 1, dateMin: { '2027-01-08': 30 } }, prefs: { ...P.DEFAULT_SCHEDULE_PREFS, revision: { enabled: true, intervals: [1, 7], sharePct: 20 } } })
const plan = () => getState().plans.find((p) => p.id === pid)!
const first = currentTasks(plan(), getState().planTasks).sort((a, b) => (a.date < b.date ? -1 : 1))
T.startTimer({ planId: pid, taskId: first[0].id, subjectId: first[0].subjectId, topicId: first[0].topicId, label: first[0].title })
advance(70)
T.finishTimer({ note: 'focused' })
P.completeTask(first[0].id)
P.recordTaskProgress(first[1].id, 20, { percent: 33 })
P.moveTask(first[2].id, '2027-01-09', 'by hand')
P.addBreak(pid, { start: '2027-01-15', end: '2027-01-16', label: 'Fest', mode: 'extend' })
setVideoDone(rid as string, getState().resources.find((r) => r.id === rid)!.videos![0].id, true)
setTopicStatus('cn-t2', 'in-progress')
// Course Classroom: a place in a lecture, timestamped notes (out of order), a bookmark and a recall checkpoint.
const v0 = getState().resources.find((r) => r.id === rid)!.videos!
setLecturePosition(rid as string, v0[0].id, 2892)
addLectureNote(rid as string, v0[0].id, 1865, 'Total power: "Pt" = Pc (1 + μ²/2)')
addLectureNote(rid as string, v0[0].id, 760, 'Carrier power first')
addLectureBookmark(rid as string, v0[0].id, 2892)
addCheckpoint(rid as string, v0[0].id, 3000, 'Share of power in the sidebands at μ = 1?', 'One third')
recordCheckpoint(rid as string, v0[0].id, getState().classroom[`${rid}:${v0[0].id}`].checkpoints[0].id, 'recalled')
addLectureNote(rid as string, v0[1].id, 30, 'Second lecture')
setSlice('notes', (n) => ({ ...n, 'os-t0': { text: 'My note, with "quotes" and\nnew lines', updatedAt: new Date().toISOString() } }))
setSlice('bookmarks', (b) => [...b, { kind: 'topic', id: 'os-t3', at: new Date().toISOString() }])
setSlice('prefs', (p) => ({ ...p, fontSize: 'lg' }))
setToday(2027, 1, 12)
const draft = R.draftReview(plan(), '2027-01-04')
R.saveReview(plan(), '2027-01-04', draft)
const mv = draft.suggestions.find((s) => s.kind === 'move-incomplete')
if (mv) R.applySuggestion(plan(), mv, '2027-01-04')
P.pausePlan(pid, { days: 2, reason: 'ill' })
T.startTimer({ label: 'Running timer' })
P.addTask({ date: '2027-01-12', title: 'Outside any plan', kind: 'custom', estimateMin: 30 })
// Questions: one written by hand (rated), and a few added from a book (type "book", not rated).
const bq = JSON.parse(readFileSync('src/data/bookQuestions.json', 'utf8')) as BookCatalog
const bqOs = bq.subjects[0]
addQuestions(bqOs.books[0].questions.slice(0, 5).map((r) => toQuestion(bqOs, bqOs.books[0], r, getState(), new Date().toISOString())))
const hq = saveQuestion({ subjectId: 'os', topicId: 'os-t1', type: 'numerical', difficulty: 'difficult', statement: 'How many *page faults*, with $k = 3$?', answer: '9', tolerancePct: 0 })
recordAttempt({ questionId: hq, response: '9', result: 'correct', mode: 'practice' })
recordAttempt({ questionId: getState().questions[0].id, response: '', result: 'incorrect', mode: 'bank' })
const original = structuredClone(getState())
ok(Object.keys(original.classroom).length === 2 && original.classroom[`${rid}:${v0[0].id}`].notes.map((n) => n.sec).join() === '760,1865', 'classroom notes are kept in lecture order')
ok(original.planTasks.length > 10 && original.sessions.length === 1 && original.reviews.length === 1 && original.missed.length >= 0 && original.questions.length === 6 && original.questions.filter((q) => !q.difficulty).length === 5, `data set: ${original.planTasks.length} tasks, ${original.resources.length} resources, ${original.reviews.length} review, timer ${!!original.timer}`)

/* ----------------------------------------------------------------- the tests */
await asUser(ME, 'me@example.com')
const c = client()
const SLICES = Object.keys(original) as (keyof AppData)[]
const hashes: Hashes = {}
const r1 = await push(c, ME, original, SLICES, hashes)
ok(r1.upserted > 50 && r1.deleted === 0, `first push uploads everything (${r1.upserted} records in ${requests} requests)`)

const p1 = await pull(c, ME)
const back = normalise(p1.data)
const d1 = diff(original, back)
ok(d1.length === 0, `pull gives back exactly what was pushed (differs: ${d1.join(', ') || 'nothing'})`)
if (d1.length) for (const k of d1) console.log(k, JSON.stringify(canon(original[k])).slice(0, 400), '\n   ', JSON.stringify(canon(back[k])).slice(0, 400))
ok(same(hashesOf(back, ME), hashes), 'hashes after the pull match the pushed state')

requests = 0
const r2 = await push(c, ME, back, SLICES, hashes)
ok(r2.upserted === 0 && r2.deleted === 0 && requests === 0, 'pushing unchanged data sends nothing')

// Small changes travel alone.
replaceAll(back, { silent: true })
setToday(2027, 1, 13)
P.resumePlan(pid, 'shift')
const open = currentTasks(plan(), getState().planTasks).filter((t) => t.status === 'pending')[0]
P.completeTask(open.id)
deleteResource(book as string)
T.discardTimer()
deleteLectureNote(rid as string, v0[0].id, getState().classroom[`${rid}:${v0[0].id}`].notes[0].id)
const changed = getState()
const r3 = await push(c, ME, changed, ['planTasks', 'plans', 'resources', 'itemProgress', 'progress', 'timer', 'activity', 'classroom'], hashes)
ok(r3.upserted > 0 && r3.upserted < 120 && r3.deleted >= 2, `a few changes: ${r3.upserted} upserted, ${r3.deleted} deleted (${r3.tables.join(', ')})`)
const p2 = normalise((await pull(c, ME)).data)
ok(diff(changed, p2).length === 0, `after changes, pull matches the app (differs: ${diff(changed, p2).join(', ') || 'nothing'})`)
ok(!p2.resources.some((r) => r.id === book) && p2.timer === null, 'deleted resource and discarded timer are gone from the database')

// Deleting a plan removes its records (and cascades in the database).
P.deletePlan(pid)
const r4 = await push(c, ME, getState(), ['plans', 'planTasks', 'reviews', 'missed', 'sessions', 'timer'], hashes)
const p3 = normalise((await pull(c, ME)).data)
ok(p3.plans.length === 0 && p3.planTasks.every((t) => !t.planId) && p3.reviews.length === 0 && p3.sessions.every((s) => !s.planId), `plan deleted with its tasks and reviews; sessions kept, unlinked (${r4.deleted} deleted)`)
const counts = await db.query<{ n: number }>(`select (select count(*) from public.scheduled_tasks where plan_id is not null) + (select count(*) from public.plan_versions) + (select count(*) from public.rescheduled_activities) as n`)
ok(Number(counts.rows[0].n) === 0, 'no plan records left in the database')

// Another member sees nothing of this.
await asUser(OTHER, 'other@example.com')
const theirs = await pull(c, OTHER)
ok(theirs.rows === 0 && theirs.empty, 'another member pulls nothing of mine')
const mine = await pull(c, ME)
ok(mine.rows === 0, 'asking for my user id as someone else returns nothing (RLS)')

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED')
process.exit(fails ? 1 : 0)
