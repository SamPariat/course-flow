/**
 * A full backup written into a folder you chose, once a week, by itself (Chrome and Edge). Older files are never deleted.
 * The browser may ask for the folder again after a restart; the Dashboard then offers the backup as one click.
 */
import { useEffect, useState } from 'react'
import type { AppData } from '../types/models'
import { exportBackup, setPrefs } from '../store/actions'
import { getState, storage } from '../store/store'
import { todayKey } from './dates'
import { openKV } from './kv'
import { canKeepFolder } from './lectureFiles'

const kv = openKV('courseflow-backup')
const DAY = 86_400_000
export const BACKUP_DAYS = 7

export type FolderState = 'unsupported' | 'none' | 'ready' | 'ask'
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

/** Whether the last backup is a week old, or there never was one. */
export const backupDue = (lastAt: string | undefined, now: number): boolean => !lastAt || !(now - Date.parse(lastAt) < BACKUP_DAYS * DAY)

/** Whether there is enough of your own here to be worth a reminder. */
export function worthKeeping(d: AppData): boolean {
  const plan = (d.coursePlan ?? {}) as { watched?: Record<string, object> }
  const ticks = Object.values(plan.watched ?? {}).reduce((n, m) => n + Object.keys(m ?? {}).length, 0)
  const notes = Object.values(d.classroom).reduce((n, l) => n + l.notes.length, 0)
  return ticks + notes + d.sessions.length + d.attempts.length + d.plans.length + Object.keys(d.progress).length + Object.keys(d.notes).length >= 5
}

export const backupText = () => JSON.stringify(exportBackup(), null, 2)
export const backupName = () => `courseflow-backup-${todayKey()}.json`

const folder = () => kv.get<any>('folder').catch(() => undefined)

export async function folderState(): Promise<{ state: FolderState; name?: string }> {
  if (!canKeepFolder()) return { state: 'unsupported' }
  const f = await folder()
  if (!f) return { state: 'none' }
  const granted = await f.queryPermission({ mode: 'readwrite' }).catch(() => 'prompt')
  return { state: granted === 'granted' ? 'ready' : 'ask', name: f.name }
}

/** Writes today's backup into the chosen folder. `ask` may only be true from a click. */
export async function backUpToFolder(ask: boolean): Promise<boolean> {
  const f = await folder()
  if (!f) return false
  try {
    let granted = await f.queryPermission({ mode: 'readwrite' })
    if (granted !== 'granted' && ask) granted = await f.requestPermission({ mode: 'readwrite' })
    if (granted !== 'granted') return false
    const file = await f.getFileHandle(backupName(), { create: true })
    const out = await file.createWritable()
    await out.write(backupText())
    await out.close()
    setPrefs({ lastBackupAt: new Date().toISOString() })
    changed()
    return true
  } catch (e) {
    console.error('Backup not written', e)
    return false
  }
}

/** Asks for a folder and writes the first backup into it. False when you closed the window. */
export async function chooseBackupFolder(): Promise<'saved' | 'cancelled' | 'failed'> {
  try {
    const f = await (window as any).showDirectoryPicker({ id: 'courseflow-backup', mode: 'readwrite' })
    await kv.put('folder', f)
    changed()
    return (await backUpToFolder(true)) ? 'saved' : 'failed'
  } catch (e) {
    return (e as Error)?.name === 'AbortError' ? 'cancelled' : 'failed'
  }
}

export async function forgetBackupFolder(): Promise<void> {
  await kv.delete('folder').catch(() => {})
  changed()
}

/** Once per visit: writes the week's backup if it is due and the browser still allows the folder. */
export async function autoBackup(): Promise<void> {
  const d = getState()
  if (backupDue(d.prefs.lastBackupAt, Date.now()) && worthKeeping(d) && (await folderState()).state === 'ready') await backUpToFolder(false)
}

export function useBackupFolder(): { state: FolderState; name?: string } | undefined {
  const [v, setV] = useState<{ state: FolderState; name?: string }>()
  useEffect(() => {
    let live = true
    const read = () => void folderState().then((x) => { if (live) setV(x) })
    read()
    listeners.add(read)
    return () => { live = false; listeners.delete(read) }
  }, [])
  return v
}

const LATER = 'backupLater'
export const remindLater = () => { try { storage.save(LATER, new Date().toISOString()) } catch { /* it asks again next time */ } }
export const reminderDue = (now: number) => backupDue(storage.load<string>(LATER), now)
