/**
 * Account sync: keeps this browser's data and the signed-in user's database records the same.
 *
 * - The app keeps working from local data (fast, and usable offline). Every saved change marks its slice as
 *   pending; pending slices are pushed shortly after, and again when the connection comes back.
 * - Before anything is sent, the account's records for those slices are read and merged record by record with what is
 *   here, against what was last synced. So a device that was offline, or is behind, never deletes another's work.
 * - On sign-in, and when the tab comes back into view, the same happens for everything.
 * - The first sign-in in a browser decides whose data wins: an empty account receives the browser's data; a browser
 *   with no work of its own takes the account's; when both have work, you choose (a copy of the browser's data is kept).
 * - Signing out clears the data from this browser, so the next person to use it sees nothing of yours.
 */
import { clearOwnFiles } from '../lib/ownFiles'
import { clearLectureFiles } from '../lib/lectureFiles'
import { forgetBackupFolder } from '../lib/autoBackup'
import { clearCleared } from '../store/cleared'
import { useSyncExternalStore } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import type { AppData, SliceKey } from '../types/models'
import { applyMerged, damagedNow, emptyData, getState, normalise, onSaved, replaceAll, saveNow, SLICES, storage, SCHEMA_VERSION } from '../store/store'
import { addBookQuestionsOnce, importReceivedSyllabi } from '../store/seed'
import { clearLinkedBooks } from '../lib/bookFiles'
import { savePractice } from '../lib/practiceSession'
import { saveRun } from '../lib/mock'
import { supabase, SYNC_CONFIGURED } from './client'
import { hashesOf, hasOwnWork, mergeSlices, pull, push, withRelated, type Bases, type DbClient, type Hashes, type Present } from './engine'
import { TABLES } from './tables'

export type SyncPhase = 'off' | 'signed-out' | 'starting' | 'choose' | 'synced' | 'syncing' | 'offline' | 'error'

export interface SyncStatus {
  phase: SyncPhase
  email?: string
  userId?: string
  lastSynced?: number
  error?: string
  pending: number
  /** When both this browser and the account hold work: a summary of each, to choose from. */
  choice?: { local: string; remote: string }
}

const OWNER = 'sync.owner'
const PENDING = 'sync.pending'
const HASHES = 'sync.hashes'
const BASES = 'sync.bases'
/** The browser's own data, kept when the account's data replaced it at the first sign-in. */
export const PRE_SYNC_KEY = 'pre-sync-backup'

let status: SyncStatus = { phase: SYNC_CONFIGURED ? 'starting' : 'off', pending: 0 }
const listeners = new Set<() => void>()
function set(s: Partial<SyncStatus>) {
  status = { ...status, ...s }
  listeners.forEach((l) => l())
}
export function getSyncStatus(): SyncStatus {
  return status
}
export function useSync(): SyncStatus {
  return useSyncExternalStore((cb) => (listeners.add(cb), () => listeners.delete(cb)), () => status)
}

let user: User | null = null
let hashes: Hashes = {}
let bases: Bases = {}
const pending = new Set<SliceKey>()
let pushing: Promise<void> | null = null
let pushTimer: ReturnType<typeof setTimeout> | undefined
let retryMs = 4000
let lastPull = 0
// The question bank is by far the largest part of an account (thousands of book questions), so coming back to the tab
// re-reads it only now and then. Opening the app and "Sync now" always read everything.
const BANK: SliceKey[] = ['questions', 'attempts', 'bookmarks']
const BANK_EVERY = 15 * 60_000
let lastBank = 0
let remoteForChoice: { data: Partial<AppData>; present: Present } | null = null
const db = () => supabase as unknown as DbClient

/** Changes waiting to be sent are listed in storage too, so another tab (or a later visit) still sends them. */
function savePending(sent: SliceKey[] = []) {
  for (const k of storage.load<SliceKey[]>(PENDING) ?? []) if (SLICES.includes(k)) pending.add(k)
  sent.forEach((k) => pending.delete(k))
  try {
    storage.save(PENDING, [...pending])
  } catch { /* storage full: they are still pushed this session */ }
  set({ pending: pending.size })
}
/** What the database holds, as last seen by any tab of this browser. */
function loadSynced() {
  const saved = storage.load<{ userId?: string; hashes: Hashes }>(HASHES)
  if (saved?.hashes && saved.userId === user?.id) {
    hashes = saved.hashes
    bases = storage.load<Bases>(BASES) ?? {}
  }
}
function saveSynced() {
  try {
    storage.save(HASHES, { userId: user?.id, hashes })
    storage.save(BASES, bases)
  } catch { /* the next sign-in pulls and recomputes */ }
}
/** One tab syncs at a time, so two tabs cannot send and merge over each other. */
function alone<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined
  return locks ? (locks.request('courseflow-sync', fn) as Promise<T>) : fn()
}
const summary = (d: AppData) => `${d.plans.length} study plans, ${d.planTasks.length} scheduled tasks, ${d.sessions.length} study sessions, ${d.resources.length} resources`

/* ------------------------------------------------------------- start up */

let started = false
export function initSync(): void {
  if (!supabase || started) return
  started = true
  for (const k of storage.load<SliceKey[]>(PENDING) ?? []) if (SLICES.includes(k)) pending.add(k)
  const saved = storage.load<{ userId?: string; hashes: Hashes }>(HASHES)
  if (saved?.hashes) hashes = saved.hashes
  bases = storage.load<Bases>(BASES) ?? {}
  // A part that could not be read here is empty by accident: forget what was synced, so the account fills it again.
  if (damagedNow.size) {
    damagedNow.forEach((k) => { pending.delete(k); for (const t of TABLES) if (t.slice === k) delete hashes[t.table]; delete (bases as Record<string, unknown>)[k] })
    try { storage.save(HASHES, { userId: saved?.userId, hashes }); storage.save(BASES, bases); storage.save(PENDING, [...pending]) } catch { /* recomputed at the next pull */ }
  }
  set({ pending: pending.size })

  onSaved((keys) => {
    if (!user || status.phase === 'choose') return
    keys.forEach((k) => pending.add(k))
    savePending()
    schedulePush(1500)
  })

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      // Signed out elsewhere or the session lapsed: unsynced changes stay here until the same person signs in again.
      if (user && !signingOut && !pending.size) clearLocal()
      user = null
      set({ phase: 'signed-out', email: undefined, userId: undefined })
    } else if (session && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && session.user.id !== user?.id) {
      void startFor(session)
    }
  })
  void supabase.auth.getSession().then(({ data }) => {
    if (!data.session) set({ phase: 'signed-out' })
    else if (data.session.user.id !== user?.id) void startFor(data.session)
  })

  window.addEventListener('online', () => schedulePush(200))
  window.addEventListener('offline', () => user && set({ phase: 'offline' }))
  const maybeRefresh = () => {
    if (document.visibilityState === 'visible' && user && !pending.size && !pushing && Date.now() - lastPull > 60_000 && navigator.onLine) void syncAll(Date.now() - lastBank > BANK_EVERY ? SLICES : SLICES.filter((k) => !BANK.includes(k)))
  }
  document.addEventListener('visibilitychange', maybeRefresh)
  window.addEventListener('focus', maybeRefresh)
}

let starting: string | null = null
async function startFor(session: Session) {
  const u = session.user
  if (starting === u.id) return
  starting = u.id
  try {
    const owner = storage.load<string>(OWNER)
    const sameOwner = owner === u.id
    // The data in this browser is someone else's: it must never reach this account.
    if (owner && !sameOwner) {
      clearLocal()
      pending.clear()
    }
    user = u
    if (!sameOwner) { hashes = {}; bases = {} }
    else loadSynced()
    set({ phase: sameOwner ? 'syncing' : 'starting', email: u.email, userId: u.id, error: undefined, choice: undefined })
    // Someone returning to their own data goes straight to the merge, which reads the account itself.
    if (sameOwner && navigator.onLine) return syncAll()
    let remote
    try {
      remote = await pull(db(), u.id)
    } catch (e) {
      // Offline at start: the owner keeps working locally; anyone else waits for the account's data.
      set({ phase: sameOwner ? 'offline' : 'error', error: message(e) })
      if (sameOwner) schedulePush(retryMs)
      return
    }
    lastPull = Date.now()
    const local = getState()
    if (sameOwner) return syncAll()
    if (remote.empty) {
      // A new account: it starts from this browser's data (with the supplied syllabi if there are none).
      importReceivedSyllabi()
      saveNow()
      hashes = hashesOf(normalise(remote.data), u.id, remote.present)
      saveSynced()
      claim(u.id)
      SLICES.forEach((k) => pending.add(k))
      savePending()
      void addBookQuestionsOnce()
      return pushNow()
    }
    if (!hasOwnWork(local)) return takeAccount(remote.data, remote.present)
    remoteForChoice = remote
    set({ phase: 'choose', choice: { local: summary(local), remote: summary(normalise(remote.data)) } })
  } finally {
    starting = null
  }
}

function claim(userId: string) {
  try {
    storage.save(OWNER, userId)
  } catch { /* storage blocked */ }
}

/** Replaces this browser's data with the account's. Defaults the app adds (missing from the account) are pushed. */
function takeAccount(remote: Partial<AppData>, present: Present) {
  const data = normalise(remote)
  pending.clear()
  replaceAll(data, { silent: true })
  hashes = hashesOf(data, user!.id, present)
  bases = { coursePlan: data.coursePlan, prefs: data.prefs }
  saveSynced()
  claim(user!.id)
  set({ choice: undefined })
  void syncAll()
}

/** Merges everything with the account and sends what it lacks. */
async function syncAll(slices: SliceKey[] = SLICES): Promise<void> {
  if (user) claim(user.id)
  slices.forEach((k) => pending.add(k))
  savePending()
  await pushNow()
  lastPull = Date.now()
  if (slices.includes('questions')) lastBank = lastPull
  void addBookQuestionsOnce()
}

/** First sign-in with work on both sides: keep the account's data, or replace it with this browser's. */
export async function resolveChoice(keep: 'account' | 'browser'): Promise<void> {
  if (!user || !remoteForChoice) return
  if (keep === 'account') {
    try {
      storage.save(PRE_SYNC_KEY, { app: 'studyhub', schema: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data: { ...getState(), timer: null } })
    } catch { /* too big for storage: the choice screen offered a download first */ }
    takeAccount(remoteForChoice.data, remoteForChoice.present)
  } else {
    // Chosen on purpose: the account is made to match this browser.
    hashes = hashesOf(normalise(remoteForChoice.data), user.id, remoteForChoice.present)
    claim(user.id)
    set({ choice: undefined, phase: 'syncing' })
    try {
      await alone(async () => {
        await push(db(), user!.id, getState(), SLICES, hashes)
        bases = { coursePlan: getState().coursePlan, prefs: getState().prefs }
        saveSynced()
      })
      set({ phase: 'synced', lastSynced: Date.now(), error: undefined })
    } catch (e) {
      SLICES.forEach((k) => pending.add(k))
      savePending()
      saveSynced()
      set({ phase: navigator.onLine ? 'error' : 'offline', error: message(e) })
      schedulePush(retryMs)
    }
    void addBookQuestionsOnce()
  }
  remoteForChoice = null
}

/* ------------------------------------------------------------------ push */

function schedulePush(ms: number) {
  if (pushTimer) clearTimeout(pushTimer)
  pushTimer = setTimeout(() => void pushNow(), ms)
}

/** Sends what is pending: reads the account's copy of those records, merges, then writes only the differences. */
export function pushNow(): Promise<void> {
  if (pushing) return pushing
  pushing = runPush().finally(() => {
    pushing = null
    if (pending.size && status.phase !== 'error' && status.phase !== 'offline') schedulePush(800)
  })
  return pushing
}

async function runPush(): Promise<void> {
  if (!user || status.phase === 'choose') return
  if (!pending.size) {
    if (status.phase !== 'synced') set({ phase: 'synced', error: undefined })
    return
  }
  if (!navigator.onLine) {
    set({ phase: 'offline' })
    return
  }
  const uid = user.id
  saveNow()
  set({ phase: 'syncing' })
  let slices: SliceKey[] = []
  try {
    await alone(async () => {
      loadSynced()
      savePending()
      slices = [...pending]
      // Anything edited from here on is noted again and goes in the next round.
      savePending(slices)
      const specs = TABLES.filter((t) => withRelated(slices).includes(t.slice))
      const remote = await pull(db(), uid, specs)
      if (user?.id !== uid) return
      saveNow()
      const merged = mergeSlices(getState(), remote.data, remote.present, uid, slices, hashes, bases)
      applyMerged(merged.changes)
      hashes = { ...hashes, ...merged.hashes }
      bases = { ...bases, ...merged.bases }
      await push(db(), uid, getState(), slices, hashes)
      if (slices.includes('coursePlan')) bases.coursePlan = getState().coursePlan
      if (slices.includes('prefs')) bases.prefs = getState().prefs
      saveSynced()
    })
    retryMs = 4000
    set({ phase: pending.size ? 'syncing' : 'synced', lastSynced: Date.now(), error: undefined })
  } catch (e) {
    slices.forEach((k) => pending.add(k))
    savePending()
    saveSynced()
    set({ phase: navigator.onLine ? 'error' : 'offline', error: message(e) })
    schedulePush(retryMs)
    retryMs = Math.min(retryMs * 2, 5 * 60_000)
  }
}

/** Brings in the account's changes now (and sends anything pending). */
export async function refresh(): Promise<void> {
  if (!user) return
  await syncAll()
}

/* --------------------------------------------------------- sign in and out */

export async function signInWithPassword(email: string, password: string): Promise<string | undefined> {
  if (!supabase) return 'Sign-in is not set up in this build.'
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  return error ? friendly(error.message) : undefined
}

/** E-mails a sign-in code (and link). Only existing accounts get one: no account is created here. */
export async function sendSignInCode(email: string): Promise<string | undefined> {
  if (!supabase) return 'Sign-in is not set up in this build.'
  const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}${location.pathname}` } })
  return error ? friendly(error.message) : undefined
}

export async function verifySignInCode(email: string, code: string): Promise<string | undefined> {
  if (!supabase) return 'Sign-in is not set up in this build.'
  const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' })
  return error ? friendly(error.message) : undefined
}

/**
 * Proof of who is changing the password: an unlocked browser must not be enough. Either the current password (checked by
 * signing in with it) or nothing here because a code from the account's e-mail has just been verified.
 */
export async function changePassword(password: string, currentPassword?: string): Promise<string | undefined> {
  if (!supabase || !user?.email) return 'Sign-in is not set up in this build.'
  if (currentPassword !== undefined) {
    const { error } = await supabase.auth.signInWithPassword({ email: user.email, password: currentPassword })
    if (error) return /invalid login credentials/i.test(error.message) ? 'The current password is not right.' : friendly(error.message)
  }
  const { error } = await supabase.auth.updateUser(currentPassword === undefined ? { password } : { password, current_password: currentPassword })
  return error ? friendly(error.message) : undefined
}

/** Deletes the account and its data (needs migration 001). The password is asked again: an open browser is not enough. */
export async function deleteAccount(password: string): Promise<string | undefined> {
  if (!supabase || !user?.email) return 'Sign-in is not set up in this build.'
  const proof = await supabase.auth.signInWithPassword({ email: user.email, password })
  if (proof.error) return /invalid login credentials/i.test(proof.error.message) ? 'The password is not right.' : friendly(proof.error.message)
  const { error } = await supabase.rpc('delete_my_account')
  if (error) return friendly(error.message)
  await signOut({ discard: true })
  return undefined
}

let signingOut = false
/**
 * Sends what is pending, signs out, and clears this browser's copy of the data. If something could not be sent, nothing
 * is cleared and the number of parts still unsaved is returned; `discard` signs out anyway.
 */
export async function signOut(opts: { discard?: boolean; everywhere?: boolean } = {}): Promise<{ ok: boolean; unsaved: number; error?: string }> {
  if (!supabase) return { ok: true, unsaved: 0 }
  // Still choosing between this browser and the account: the browser's data was never theirs to clear.
  const keepLocal = status.phase === 'choose' || (!!user && storage.load<string>(OWNER) !== user.id)
  if (!keepLocal && !opts.discard) {
    saveNow()
    await pushNow()
    if (pending.size) await pushNow()
    savePending()
    if (pending.size) return { ok: false, unsaved: pending.size }
  }
  signingOut = true
  try {
    const { error } = await supabase.auth.signOut({ scope: opts.everywhere ? 'global' : 'local' })
    // Ending the other sessions needs the server: if it could not be reached, say so and change nothing.
    if (opts.everywhere && error) return { ok: false, unsaved: 0, error: friendly(error.message) }
    if (keepLocal) {
      remoteForChoice = null
    } else clearLocal()
    user = null
    set({ phase: 'signed-out', email: undefined, userId: undefined, lastSynced: undefined, error: undefined, choice: undefined })
  } finally {
    signingOut = false
  }
  return { ok: true, unsaved: 0 }
}

/** Tries the first sync again (after it failed at sign-in). */
export async function retryStart(): Promise<void> {
  if (!supabase) return
  const { data } = await supabase.auth.getSession()
  if (!data.session) return set({ phase: 'signed-out' })
  user = null
  await startFor(data.session)
}

function clearLocal() {
  pending.clear()
  hashes = {}
  bases = {}
  for (const k of [OWNER, PENDING, HASHES, BASES]) storage.remove(k)
  replaceAll(emptyData(), { silent: true })
  void clearLinkedBooks()
  void clearOwnFiles()
  void clearLectureFiles()
  void clearCleared()
  void forgetBackupFolder()
  savePractice(null)
  saveRun(null)
  set({ pending: 0 })
}

function message(e: unknown): string {
  return e instanceof Error ? friendly(e.message) : 'Something went wrong while syncing.'
}

function friendly(m: string): string {
  if (/invalid login credentials/i.test(m)) return 'That e-mail and password do not match an account.'
  if (/signups not allowed|not allowed to use/i.test(m)) return 'This e-mail address is not allowed to use CourseFlow. Ask the owner to add it.'
  if (/token has expired|invalid/i.test(m) && /otp|token/i.test(m)) return 'That code is wrong or has expired. Ask for a new one.'
  if (/failed to fetch|networkerror|load failed/i.test(m)) return 'No connection to the server. Your changes are kept here and sync when you are back online.'
  if (/row-level security|permission denied/i.test(m)) return 'The server refused the change: this account may no longer be on the allow-list.'
  return m
}
