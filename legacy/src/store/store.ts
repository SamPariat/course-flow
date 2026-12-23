import { useSyncExternalStore } from 'react'
import type { AppData, Preferences, SliceKey } from '../types/models'
import { createStorage, KEY_PREFIX, StorageError, type StorageAdapter } from '../lib/storage'
import { merge3 } from '../lib/merge'
import { BUILTIN_SUBJECTS } from '../data/builtinSubjects'
import { migrateFromV1, LEGACY_KEYS } from './migrate'
import { setDayEnd } from '../lib/dates'

/**
 * Schema versions: 1 = first release (one study list, fixed subjects); 2 = subjects you can edit, topic estimates,
 * manual resources with playlists, independent study plans with versions, sessions and reviews.
 */
export const SCHEMA_VERSION = 2

/** Where the data from before the schema-2 update is kept (a complete version-1 backup). */
export const PRE_V2_KEY = 'pre-v2-backup'

export const DEFAULT_PREFS: Preferences = {
  fontSize: 'md',
  lineHeight: 'normal',
  readingFont: 'sans',
  readingWidth: 'normal',
}

export function emptyData(): AppData {
  return {
    subjects: BUILTIN_SUBJECTS.map((s) => ({ ...s })),
    syllabi: {},
    topicMeta: {},
    content: {},
    questions: [],
    attempts: [],
    resources: [],
    notes: {},
    classroom: {},
    progress: {},
    itemProgress: {},
    bookmarks: [],
    calibration: {},
    plans: [],
    planTasks: [],
    sessions: [],
    timer: null,
    reviews: [],
    missed: [],
    activity: [],
    prefs: { ...DEFAULT_PREFS },
    coursePlan: null,
  }
}

export const SLICES: SliceKey[] = [
  'subjects', 'syllabi', 'topicMeta', 'content', 'questions', 'attempts', 'resources', 'notes', 'classroom', 'progress', 'itemProgress',
  'bookmarks', 'calibration', 'plans', 'planTasks', 'sessions', 'timer', 'reviews', 'missed', 'activity', 'prefs', 'coursePlan',
]

export const storage: StorageAdapter = createStorage()

/** Fills in anything missing (older backups, partial data) so every slice has its expected shape. */
export function normalise(d: Partial<AppData>): AppData {
  const base = emptyData()
  const out = { ...base } as unknown as Record<string, unknown>
  for (const k of SLICES) {
    const v = (d as Record<string, unknown>)[k]
    if (v !== undefined && v !== null) out[k] = v
  }
  const data = out as unknown as AppData
  if (!Array.isArray(data.subjects) || !data.subjects.length) data.subjects = base.subjects
  data.prefs = { ...DEFAULT_PREFS, ...(data.prefs || {}) }
  if (d.timer === null || d.timer === undefined) data.timer = null
  return data
}

/** A part of the saved data that could not be read when the app opened. Its text is kept, untouched, under `damaged.<part>`. */
export interface Damaged { slice: SliceKey; key: string; at: string; size: number }
const DAMAGED = 'damaged'
export const damagedParts = (): Damaged[] => storage.load<Damaged[]>(DAMAGED) ?? []
/** Parts found damaged in this visit (the cloud sync must not take their emptiness for deletions). */
export const damagedNow = new Set<SliceKey>()

const SHAPE = emptyData()
const readable = (k: SliceKey, text: string): boolean => {
  try {
    const v = JSON.parse(text)
    if (v === null) return true
    if (k === 'coursePlan') return Array.isArray(v.engLibrary)
    const want = SHAPE[k]
    return Array.isArray(want) ? Array.isArray(v) : typeof v === 'object' && !Array.isArray(v)
  } catch {
    return false
  }
}
/** Sets damaged parts aside before anything reads or writes them, so they are never overwritten. */
function setDamagedAside(): void {
  const found: Damaged[] = []
  for (const k of SLICES) {
    const text = storage.raw(k)
    if (!text || readable(k, text)) continue
    damagedNow.add(k)
    const key = `damaged.${k}.${Date.now()}`
    try {
      storage.save(key, text)
      storage.remove(k)
      found.push({ slice: k, key, at: new Date().toISOString(), size: text.length })
    } catch {
      // No room for a second copy: the only one is moved instead. Its space is free once it is removed.
      storage.remove(k)
      try { storage.save(key, text); found.push({ slice: k, key, at: new Date().toISOString(), size: text.length }) } catch { /* said below: it could not be kept */ }
    }
  }
  if (found.length) try { storage.save(DAMAGED, [...damagedParts(), ...found]) } catch { /* the copies are still there */ }
}
/** The kept text of the damaged parts, as one file. */
export const damagedText = (): string => JSON.stringify({ app: 'studyhub', kind: 'damaged-copy', parts: damagedParts().map((d) => ({ part: d.slice, foundAt: d.at, text: storage.load<string>(d.key) })) }, null, 2)
/** Removes the kept copies, once you have what you need. */
export function forgetDamaged(): void {
  damagedParts().forEach((d) => storage.remove(d.key))
  storage.remove(DAMAGED)
}

/** Reads every slice; data saved by version 1 is migrated once and saved back in the new shape. */
function load(): { data: AppData; migrated: boolean; hadData: boolean } {
  const raw: Record<string, unknown> = {}
  for (const k of [...SLICES, ...LEGACY_KEYS]) {
    const v = storage.load<unknown>(k)
    if (v !== undefined && v !== null) raw[k] = v
  }
  const hasData = Object.keys(raw).length > 0
  const version = storage.load<number>('schema') ?? (hasData ? 1 : SCHEMA_VERSION)
  if (version < 2) return { data: normalise(migrateFromV1(raw)), migrated: true, hadData: hasData }
  return { data: normalise(raw as Partial<AppData>), migrated: false, hadData: hasData }
}

setDamagedAside()
const initial = load()
/** Whether this browser already held CourseFlow data when the app opened. */
export const HAD_DATA_ON_LOAD = initial.hadData
let state: AppData = initial.data
setDayEnd(state.prefs.dayEnd)
const listeners = new Set<() => void>()

/* ---------------------------------------------------------------- status */

export interface StoreStatus {
  persistent: boolean
  error?: string
  lastSaved?: number
}
let status: StoreStatus = { persistent: storage.persistent }
const statusListeners = new Set<() => void>()
function setStatus(s: Partial<StoreStatus>) {
  status = { ...status, ...s }
  statusListeners.forEach((l) => l())
}
export function getStoreStatus(): StoreStatus {
  return status
}
export function useStoreStatus(): StoreStatus {
  return useSyncExternalStore(
    (cb) => (statusListeners.add(cb), () => statusListeners.delete(cb)),
    () => status,
  )
}

/* ------------------------------------------------------------ persistence */

/** Each slice's stored text as this tab last read or wrote it: the common starting point when another tab writes too. */
const disk: Partial<Record<SliceKey, string | null>> = {}
for (const k of SLICES) disk[k] = storage.raw(k)
/** Goes up when the whole data set is replaced (reset, restore, sign-out): other tabs then drop theirs instead of merging. */
let epoch = storage.load<number>('epoch') ?? 0

const parse = (text: string | null | undefined): unknown => {
  if (!text) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Brings another tab's version of a slice into this tab, keeping any changes made here that are not saved yet. */
function takeFromDisk(k: SliceKey, text: string | null, unsaved: boolean): boolean {
  if (text === null || text === disk[k]) return false
  const theirs = parse(text)
  if (theirs === undefined) return false
  const next = unsaved ? merge3(parse(disk[k]), state[k] as unknown, theirs) : theirs
  disk[k] = text
  state = { ...state, [k]: next }
  return true
}

/** Another tab replaced everything: start again from what is stored. */
function reloadFromDisk() {
  epoch = storage.load<number>('epoch') ?? 0
  dirty.clear()
  state = load().data
  for (const k of SLICES) disk[k] = storage.raw(k)
  listeners.forEach((l) => l())
}

const dirty = new Set<SliceKey>()
let timer: ReturnType<typeof setTimeout> | undefined
type ChangeHook = (keys: SliceKey[]) => void
const changeHooks = new Set<ChangeHook>()

/** Called with the slices just saved (the cloud sync listens here). */
export function onSaved(fn: ChangeHook): () => void {
  changeHooks.add(fn)
  return () => changeHooks.delete(fn)
}

function flush() {
  if (timer) clearTimeout(timer)
  timer = undefined
  if (!dirty.size) return
  if ((storage.load<number>('epoch') ?? 0) !== epoch) return reloadFromDisk()
  const keys = [...dirty]
  let merged = false
  try {
    for (const k of keys) {
      // Another tab may have saved since this one last looked: merge with it rather than overwrite it.
      merged = takeFromDisk(k, storage.raw(k), true) || merged
      disk[k] = storage.save(k, state[k])
      dirty.delete(k)
    }
    storage.save('schema', SCHEMA_VERSION)
    setStatus({ error: undefined, lastSaved: Date.now() })
  } catch (e) {
    setStatus({ error: e instanceof StorageError ? e.message : 'Could not save your changes.' })
    return
  }
  if (merged) listeners.forEach((l) => l())
  changeHooks.forEach((h) => h(keys))
}

if (initial.migrated) {
  // Keep an untouched copy of the version-1 data (as a backup file's contents) before anything is rewritten.
  try {
    const raw: Record<string, unknown> = {}
    for (const k of [...SLICES, ...LEGACY_KEYS]) {
      const v = storage.load<unknown>(k)
      if (v !== undefined && v !== null) raw[k] = v
    }
    storage.save(PRE_V2_KEY, { app: 'studyhub', schema: 1, exportedAt: new Date().toISOString(), data: raw })
  } catch {
    /* storage full: carry on; the migration itself is tested */
  }
  SLICES.forEach((k) => dirty.add(k))
  flush()
  for (const k of LEGACY_KEYS) storage.remove(k)
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (!e.key?.startsWith(KEY_PREFIX)) return
    const k = e.key.slice(KEY_PREFIX.length)
    if (k === 'epoch') return reloadFromDisk()
    if (!(SLICES as string[]).includes(k)) return
    if (takeFromDisk(k as SliceKey, e.newValue, dirty.has(k as SliceKey))) listeners.forEach((l) => l())
  })
  window.addEventListener('pagehide', flush)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush())
}

/* ----------------------------------------------------------------- core API */

export function getState(): AppData {
  return state
}

/** Replace one slice (immutably) and schedule saving it. */
export function setSlice<K extends SliceKey>(key: K, updater: (prev: AppData[K]) => AppData[K]): void {
  const next = updater(state[key])
  if (next === state[key]) return
  state = { ...state, [key]: next }
  if (key === 'prefs') setDayEnd(state.prefs.dayEnd)
  dirty.add(key)
  if (timer) clearTimeout(timer)
  timer = setTimeout(flush, 300)
  listeners.forEach((l) => l())
}

/** Replace the whole data set (backup restore, reset, or another account's data). */
export function replaceAll(data: Partial<AppData>, opts: { silent?: boolean } = {}): void {
  state = normalise(data)
  setDayEnd(state.prefs.dayEnd)
  // A deliberate replacement, not a change to merge: overwrite what is stored and tell other tabs to start again from it.
  epoch = (storage.load<number>('epoch') ?? 0) + 1
  for (const k of SLICES) disk[k] = storage.raw(k)
  try {
    storage.save('epoch', epoch)
  } catch { /* storage full: the data below is still saved where possible */ }
  SLICES.forEach((k) => dirty.add(k))
  if (opts.silent) {
    // Pulled from the cloud: save locally without echoing it back.
    const hooks = [...changeHooks]
    changeHooks.clear()
    flush()
    hooks.forEach((h) => changeHooks.add(h))
  } else flush()
  listeners.forEach((l) => l())
}

/** Takes in slices merged with the account's copy. Saved locally without being echoed back as a new change. */
export function applyMerged(changes: Partial<AppData>): void {
  const keys = Object.keys(changes) as SliceKey[]
  if (!keys.length) return
  state = normalise({ ...state, ...changes })
  keys.forEach((k) => dirty.add(k))
  const hooks = [...changeHooks]
  changeHooks.clear()
  flush()
  hooks.forEach((h) => changeHooks.add(h))
  listeners.forEach((l) => l())
}

export function saveNow(): void {
  flush()
}

/** Redraw everything without changing any data (for data loaded on the side, such as the book catalogue). */
export function refresh(): void {
  state = { ...state }
  listeners.forEach((l) => l())
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/** Subscribe to one slice. The slice object only changes when that slice changes. */
export function useSlice<K extends SliceKey>(key: K): AppData[K] {
  return useSyncExternalStore(subscribe, () => state[key])
}

/** Subscribe to the whole data set (for pages that derive from many slices). */
export function useAppData(): AppData {
  return useSyncExternalStore(subscribe, () => state)
}
