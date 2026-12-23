/**
 * Copies of what a reset (or a restored backup) replaced, kept in this browser for 30 days so it can be undone. They are
 * never synced, and signing out removes them.
 */
import { useEffect, useState } from 'react'
import type { AppData, SliceKey } from '../types/models'
import { uid } from '../lib/id'
import { openKV } from '../lib/kv'
import { merge3 } from '../lib/merge'
import { forgetFile } from '../lib/ownFiles'
import { getState, replaceAll, saveNow, setSlice, SLICES } from './store'

export const KEEP_DAYS = 30

export interface Cleared {
  id: string
  /** When, as a time stamp. */
  at: string
  label: string
  /** One line of what it held, such as "41 lecture ticks, 12 answers". */
  detail: string
  /** The parts that changed, as they were and as the reset left them. */
  before: Partial<AppData>
  after: Partial<AppData>
}

const kv = openKV('courseflow-cleared')
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

/** The parts of the data that differ. */
export function changedSlices(before: AppData, after: AppData): SliceKey[] {
  return SLICES.filter((k) => before[k] !== after[k] && JSON.stringify(before[k]) !== JSON.stringify(after[k]))
}

const pick = (d: AppData, keys: SliceKey[]) => Object.fromEntries(keys.map((k) => [k, d[k]])) as Partial<AppData>

/** Saves the copy first; if that fails nothing is changed and it throws. Then puts `after` in place. */
export async function replaceWithCopy(after: AppData, label: string, detail: string, opts: { copy?: boolean; whole?: boolean } = {}): Promise<Cleared | null> {
  const before = getState()
  const keys = changedSlices(before, after)
  if (!keys.length) return null
  const rec: Cleared = { id: uid('cl-'), at: new Date().toISOString(), label, detail, before: pick(before, keys), after: pick(after, keys) }
  if (opts.copy !== false) await kv.put(rec.id, structuredClone(rec))
  // A whole other data set (a backup) also tells other tabs to start again from it.
  if (opts.whole) replaceAll(after)
  else put(rec.after, keys)
  changed()
  return opts.copy === false ? null : rec
}

function put(d: Partial<AppData>, keys: SliceKey[]) {
  keys.forEach((k) => setSlice(k, () => d[k] as never))
  saveNow()
}

/** `now` with what was cleared put back, and everything done since kept. */
export function undoInto(now: AppData, rec: Pick<Cleared, 'before' | 'after'>): AppData {
  const next = { ...now } as Record<string, unknown>
  for (const k of Object.keys(rec.before) as SliceKey[]) {
    const v = merge3<unknown>(rec.after[k], now[k], rec.before[k])
    next[k] = v === undefined ? null : v
  }
  return next as unknown as AppData
}

export async function undoCleared(id: string): Promise<boolean> {
  const rec = await kv.get<Cleared>(id).catch(() => undefined)
  if (!rec) return false
  put(undoInto(getState(), rec), Object.keys(rec.before) as SliceKey[])
  if (rec.before.coursePlan) {
    // The hours ticks log follow the ticks, old and new together.
    const planner = await import('../courseplanner/CourseFlow').catch(() => null)
    planner?.reconcileStudyLog(getState().coursePlan as never)
    saveNow()
  }
  await kv.delete(id).catch(() => {})
  changed()
  return true
}

/** Removes a copy, and the files kept for resources that went with it. */
export async function forgetCleared(id: string): Promise<void> {
  const rec = await kv.get<Cleared>(id).catch(() => undefined)
  const here = new Set(getState().resources.map((r) => r.id))
  for (const r of rec?.before.resources ?? []) if (!here.has(r.id)) await forgetFile(r.id)
  await kv.delete(id).catch(() => {})
  changed()
}

export async function clearCleared(): Promise<void> {
  await kv.clear().catch(() => {})
  changed()
}

export async function listCleared(): Promise<Cleared[]> {
  const all = await kv.all<Cleared>().catch(() => [] as Cleared[])
  const oldest = Date.now() - KEEP_DAYS * 86_400_000
  for (const r of all.filter((x) => Date.parse(x.at) < oldest)) void forgetCleared(r.id)
  return all.filter((x) => Date.parse(x.at) >= oldest).sort((a, b) => b.at.localeCompare(a.at))
}

export function useCleared(): Cleared[] {
  const [list, setList] = useState<Cleared[]>([])
  useEffect(() => {
    let live = true
    const read = () => void listCleared().then((l) => { if (live) setList(l) })
    read()
    listeners.add(read)
    return () => { live = false; listeners.delete(read) }
  }, [])
  return list
}
