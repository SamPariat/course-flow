/**
 * The sync engine: pushes changed records to the database and pulls them back, table by table.
 * Pure functions over a small client interface, so it can be tested without a network.
 *
 * Push: for each changed slice, its records are compared with the last known database state (a hash per record);
 * changed and new records are upserted (parents before children), records gone from the app are deleted
 * (children before parents). Pull: every table is read (in pages) and rebuilt into app data.
 */
import type { AppData, SliceKey } from '../types/models'
import { assemble, normaliseRow, TABLES, type Row, type TableSpec } from './tables'
import { canonical, merge3, mergeRows } from '../lib/merge'

export { canonical }

/** The parts of the Supabase client the engine uses. */
export interface DbResult<T = unknown> { data?: T | null; error: { message: string; code?: string } | null }
export interface DbQuery<T = unknown> extends PromiseLike<DbResult<T>> {
  eq(col: string, v: unknown): DbQuery<T>
  in(col: string, v: unknown[]): DbQuery<T>
  order(col: string, o?: { ascending?: boolean }): DbQuery<T>
  range(from: number, to: number): DbQuery<T>
}
export interface DbTable {
  select(cols: string): DbQuery<Row[]>
  upsert(rows: Row[], o: { onConflict: string }): PromiseLike<DbResult>
  delete(): DbQuery
}
export interface DbClient { from(table: string): DbTable }

/** Last known database state: a hash per record, per table. */
export type Hashes = Record<string, Record<string, string>>

const PAGE = 1000
const MAX_ROWS = 400
const MAX_BYTES = 400_000
const DELETE_CHUNK = 100
const isDate = /^\d{4}-\d{2}-\d{2}$/

/** A complete database row: every column present (null when absent), values in the column's type. */
export function prepare(spec: TableSpec, row: Row, userId: string): Row {
  const out: Row = { user_id: userId }
  for (const c of spec.cols) {
    let v = row[c.name]
    if (v === undefined || v === '') v = null
    if (v !== null) {
      if (c.type === 'ts' && !Number.isFinite(Date.parse(v as string))) v = null
      else if (c.type === 'date' && !isDate.test(String(v))) v = null
      else if (c.type === 'int') v = Number.isFinite(Number(v)) ? Math.round(Number(v)) : null
      else if (c.type === 'float') v = Number.isFinite(Number(v)) ? Number(v) : null
      else if (c.type === 'bool') v = Boolean(v)
    }
    out[c.name] = v
  }
  return out
}

export function keyOf(spec: TableSpec, row: Row): string {
  return spec.key ? String(row[spec.key]) : 'me'
}

/** A short, fast hash (cyrb53), enough to tell whether a record changed. */
function fingerprint(s: string): string {
  let h1 = 0xdeadbeef ^ s.length
  let h2 = 0x41c6ce57 ^ s.length
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/**
 * A record's fingerprint. Its place in a list is kept apart (after "@"), so a record that only moved up or down because
 * another one was added or removed is not mistaken for one that was edited.
 */
export function hashRow(row: Row): string {
  if (typeof row.position !== 'number') return fingerprint(canonical(row))
  const { position, ...rest } = row
  return `${fingerprint(canonical(rest))}@${position as number}`
}

/** Whether a record's content is what it was when last synced (also accepts fingerprints saved by earlier builds). */
export function unchangedSince(row: Row, was: string): boolean {
  return hashRow(row).split('@')[0] === was.split('@')[0] || fingerprint(canonical(row)) === was
}

/** Fills the slices a partial read did not include, so row builders that look at related slices can run. */
function normaliseData(d: Partial<AppData>): AppData {
  return { ...emptyShape(), ...d } as AppData
}
const emptyShape = () => ({
  subjects: [], syllabi: {}, topicMeta: {}, content: {}, questions: [], attempts: [], resources: [], notes: {}, classroom: {}, progress: {}, itemProgress: {},
  bookmarks: [], calibration: {}, plans: [], planTasks: [], sessions: [], timer: null, reviews: [], missed: [], activity: [], prefs: {}, coursePlan: null,
})

/** The rows a table should hold for this data, keyed (duplicates: the last wins). */
export function tableRows(spec: TableSpec, data: AppData, userId: string): Map<string, Row> {
  const m = new Map<string, Row>()
  for (const r of spec.rows(data)) {
    const p = prepare(spec, r, userId)
    m.set(keyOf(spec, p), p)
  }
  return m
}

/**
 * Hashes of what the database holds when it matches this data. After a pull, pass the keys that were actually read:
 * records the app adds by default (built-in subjects, default settings) are then not taken to be in the database.
 */
export function hashesOf(data: AppData, userId: string, present?: Present): Hashes {
  const out: Hashes = {}
  for (const spec of TABLES) {
    const h: Record<string, string> = {}
    const only = present?.[spec.table]
    for (const [k, r] of tableRows(spec, data, userId)) if (!present || only?.has(k)) h[k] = hashRow(r)
    out[spec.table] = h
  }
  return out
}

/** The keys of the records read from each table. */
export type Present = Record<string, Set<string>>

export interface PushReport { upserted: number; deleted: number; tables: string[] }

function onConflict(spec: TableSpec): string {
  return spec.key ? `user_id,${spec.key}` : 'user_id'
}

/**
 * Pushes the given slices. `hashes` is updated in place as each request succeeds, so a failure part-way leaves it
 * describing what the database really holds; calling push again finishes the job.
 */
export async function push(client: DbClient, userId: string, data: AppData, slices: SliceKey[], hashes: Hashes): Promise<PushReport> {
  const specs = TABLES.filter((t) => slices.includes(t.slice))
  const report: PushReport = { upserted: 0, deleted: 0, tables: [] }
  const removals: { spec: TableSpec; keys: string[] }[] = []
  for (const spec of specs) {
    const known = (hashes[spec.table] ??= {})
    const rows = tableRows(spec, data, userId)
    const changed: { key: string; row: Row; hash: string }[] = []
    for (const [key, row] of rows) {
      const h = hashRow(row)
      if (known[key] !== h) changed.push({ key, row, hash: h })
    }
    // Upsert in batches, bounded by row count and payload size.
    let batch: typeof changed = []
    let bytes = 0
    const flush = async () => {
      if (!batch.length) return
      const { error } = await client.from(spec.table).upsert(batch.map((x) => x.row), { onConflict: onConflict(spec) })
      if (error) throw new SyncError(`Could not save ${spec.table}: ${error.message}`, error.code)
      for (const x of batch) known[x.key] = x.hash
      report.upserted += batch.length
      batch = []
      bytes = 0
    }
    for (const x of changed) {
      const size = JSON.stringify(x.row).length
      if (batch.length && (batch.length >= MAX_ROWS || bytes + size > MAX_BYTES)) await flush()
      batch.push(x)
      bytes += size
    }
    await flush()
    const gone = Object.keys(known).filter((k) => !rows.has(k))
    if (gone.length) removals.push({ spec, keys: gone })
    if (changed.length || gone.length) report.tables.push(spec.table)
  }
  // Deletions: children first (a parent's own deletion cascades to its children anyway).
  for (const { spec, keys } of removals.reverse()) {
    const known = hashes[spec.table]
    for (let i = 0; i < keys.length; i += DELETE_CHUNK) {
      const chunk = keys.slice(i, i + DELETE_CHUNK)
      let q = client.from(spec.table).delete().eq('user_id', userId)
      if (spec.key) q = q.in(spec.key, chunk)
      const { error } = await q
      if (error) throw new SyncError(`Could not delete from ${spec.table}: ${error.message}`, error.code)
      for (const k of chunk) delete known[k]
      report.deleted += chunk.length
    }
  }
  return report
}

/** Reads the tables (all of them unless told which) and rebuilds the app data, with the keys of what was read. */
export async function pull(client: DbClient, userId: string, specs: TableSpec[] = TABLES): Promise<{ data: Partial<AppData>; rows: number; empty: boolean; present: Present }> {
  const tables: Record<string, Row[]> = {}
  const present: Present = {}
  let count = 0
  for (const spec of specs) {
    const list: Row[] = []
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await client.from(spec.table).select('*').eq('user_id', userId).order(spec.key ?? 'user_id').range(from, from + PAGE - 1)
      if (error) throw new SyncError(`Could not read ${spec.table}: ${error.message}`, error.code)
      const page = data ?? []
      for (const r of page) list.push(normaliseRow(spec, r))
      if (page.length < PAGE) break
    }
    tables[spec.table] = list
    present[spec.table] = new Set(list.map((r) => keyOf(spec, r)))
    count += list.length
  }
  const empty = !['subjects', 'study_plans', 'resources', 'study_sessions', 'questions', 'topic_progress'].some((t) => tables[t]?.length)
  return { data: assemble(tables), rows: count, empty, present }
}

/** The JSON documents stored in one row each, as they were last known to be in the database. */
export interface Bases { coursePlan?: unknown; prefs?: unknown }
const DOCUMENTS: Record<string, { col: string; base: keyof Bases }> = { course_plan: { col: 'state', base: 'coursePlan' }, user_settings: { col: 'prefs', base: 'prefs' } }

/** Some slices can only be compared together with the one they hang from (a task with its plan, say). */
const NEEDS: Partial<Record<SliceKey, SliceKey>> = { syllabi: 'subjects', planTasks: 'plans', missed: 'plans', reviews: 'plans' }
export function withRelated(slices: SliceKey[]): SliceKey[] {
  const out = new Set(slices)
  for (const k of slices) if (NEEDS[k]) out.add(NEEDS[k]!)
  return [...out]
}

export interface MergeResult {
  /** Slices whose content changed by taking in the account's side. */
  changes: Partial<AppData>
  /** What the database holds now, for the tables that were read. */
  hashes: Hashes
  bases: Bases
}

/**
 * Three-way merge of this browser's data with the account's, record by record, using what was last synced as the common
 * starting point. Nothing added or edited on either side is dropped; a removal is followed only if the other side left
 * that record alone.
 */
export function mergeSlices(local: AppData, remote: Partial<AppData>, present: Present, userId: string, slices: SliceKey[], hashes: Hashes, bases: Bases): MergeResult {
  const specs = TABLES.filter((t) => withRelated(slices).includes(t.slice))
  const theirsAll = normaliseData(remote)
  const merged: Record<string, Row[]> = {}
  const remoteHashes: Hashes = {}
  const nextBases: Bases = {}
  const changed = new Set<SliceKey>()
  for (const spec of specs) {
    const mine = tableRows(spec, local, userId)
    const theirs = new Map([...tableRows(spec, theirsAll, userId)].filter(([k]) => present[spec.table]?.has(k)))
    remoteHashes[spec.table] = Object.fromEntries([...theirs].map(([k, r]) => [k, hashRow(r)]))
    const rows = mergeRows(hashes[spec.table] ?? {}, mine, theirs, unchangedSince)
    const doc = DOCUMENTS[spec.table]
    if (doc) {
      const m = mine.get('me'), t = theirs.get('me')
      if (t) nextBases[doc.base] = t[doc.col]
      if (m && t) rows.set('me', { ...m, [doc.col]: merge3(bases[doc.base], m[doc.col], t[doc.col]) })
    }
    if (rows.size !== mine.size || [...rows].some(([k, r]) => !mine.has(k) || hashRow(mine.get(k)!).split('@')[0] !== hashRow(r).split('@')[0])) changed.add(spec.slice)
    merged[spec.table] = [...rows.values()].map((r) => normaliseRow(spec, r))
  }
  const rebuilt = assemble(merged) as Record<string, unknown>
  const changes: Record<string, unknown> = {}
  for (const k of changed) {
    let v = rebuilt[k]
    // Attempts from two devices interleave by time.
    if (k === 'attempts' && Array.isArray(v)) v = [...(v as { at: string }[])].sort((a, b) => a.at.localeCompare(b.at))
    changes[k] = v ?? (k === 'timer' || k === 'coursePlan' ? null : undefined)
  }
  return { changes: changes as Partial<AppData>, hashes: remoteHashes, bases: nextBases }
}

export class SyncError extends Error {
  code?: string
  constructor(message: string, code?: string) {
    super(message)
    this.code = code
  }
}

/** Whether the browser's data holds anything the user made (beyond the built-in subjects and imported syllabi). */
export function hasOwnWork(d: AppData): boolean {
  return d.plans.length > 0 || d.sessions.length > 0 || d.resources.length > 0 || d.questions.length > 0 || d.attempts.length > 0 || d.reviews.length > 0 ||
    Object.keys(d.notes).length > 0 || Object.keys(d.content).length > 0 || Object.keys(d.progress).length > 0 || Object.keys(d.itemProgress).length > 0 ||
    d.planTasks.length > 0 || d.bookmarks.length > 0 || !!d.timer
}
