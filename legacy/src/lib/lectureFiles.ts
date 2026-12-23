/**
 * Your own video files for lectures. The files stay where they are: nothing is copied or uploaded. This browser
 * remembers only which file is which lecture (and, where the browser allows it, which folder you chose). None of it is
 * synced or backed up, and signing out removes it.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'
import { isVideo } from './lectureMatch'

const KEY = 'courseflow.lectureFiles.v1'
/** course id → lecture id → file path */
type All = Record<string, Record<string, string>>

/** The files opened in this visit, by course, then path. */
const session = new Map<string, Map<string, File>>()
const listeners = new Set<() => void>()
let version = 0
const changed = () => { version++; listeners.forEach((l) => l()) }
const subscribe = (l: () => void) => { listeners.add(l); return () => void listeners.delete(l) }

function readAll(): All {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return v && typeof v === 'object' ? (v as All) : {}
  } catch {
    return {}
  }
}

function writeAll(all: All): void {
  try {
    if (Object.keys(all).length) localStorage.setItem(KEY, JSON.stringify(all))
    else localStorage.removeItem(KEY)
  } catch {
    /* storage full or closed: the files still play until the page is left */
  }
}

export const matchesOf = (courseId: string): Record<string, string> => readAll()[courseId] ?? {}

/** The file kept under this path, or the only one with the same name (chosen by itself this time, not in its folder). */
function find(courseId: string, path: string): File | undefined {
  const files = session.get(courseId)
  if (!files) return undefined
  const exact = files.get(path)
  if (exact) return exact
  const name = path.slice(path.lastIndexOf('/') + 1)
  const same = [...files].filter(([p]) => p.slice(p.lastIndexOf('/') + 1) === name)
  return same.length === 1 ? same[0][1] : undefined
}

export function openFiles(courseId: string, files: Map<string, File>): void {
  session.set(courseId, files)
  changed()
}

export function saveMatches(courseId: string, matches: Record<string, string>, files: Map<string, File>, folder?: FileSystemDirectoryHandle): void {
  writeAll({ ...readAll(), [courseId]: matches })
  void folderStore<unknown>('readwrite', (s) => (folder ? s.put(folder, courseId) : s.delete(courseId)) as IDBRequest<unknown>).catch(() => {})
  openFiles(courseId, files)
}

export function forgetMatches(courseId: string): void {
  const all = readAll()
  delete all[courseId]
  writeAll(all)
  session.delete(courseId)
  void folderStore('readwrite', (s) => s.delete(courseId)).catch(() => {})
  changed()
}

export async function clearLectureFiles(): Promise<void> {
  writeAll({})
  session.clear()
  changed()
  await folderStore('readwrite', (s) => s.clear()).catch(() => {})
}

/* ------------------------------------------------------------- the chosen folder (Chrome and Edge) */

const DB = 'courseflow-lectures'
const STORE = 'folders'

function folderStore<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no store'))
    const open = indexedDB.open(DB, 1)
    open.onupgradeneeded = () => open.result.createObjectStore(STORE)
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction(STORE, mode)
        const req = fn(tx.objectStore(STORE))
        tx.oncomplete = () => { db.close(); resolve(req.result) }
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error) }
      } catch (e) {
        db.close()
        reject(e)
      }
    }
  })
}

/** A folder can be chosen as a whole (and opened again with one click) only here; elsewhere you choose files. */
export const canKeepFolder = () => typeof (window as any).showDirectoryPicker === 'function' && window.top === window

export const pickFolder = (): Promise<FileSystemDirectoryHandle> => (window as any).showDirectoryPicker({ id: 'courseflow-lectures' })

/** The video files in a folder and the folders inside it, by path from (and including) the folder's name. */
export async function readFolder(folder: FileSystemDirectoryHandle): Promise<Map<string, File>> {
  const out = new Map<string, File>()
  const walk = async (dir: any, at: string, depth: number) => {
    for await (const entry of dir.values()) {
      if (entry.kind === 'directory') { if (depth < 4) await walk(entry, `${at}${entry.name}/`, depth + 1) }
      else if (isVideo(entry.name)) out.set(`${at}${entry.name}`, await entry.getFile())
    }
  }
  await walk(folder, `${folder.name}/`, 0)
  return out
}

export function videosOf(list: FileList | File[]): Map<string, File> {
  return new Map([...list].map((f) => [(f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name, f] as const).filter(([p]) => isVideo(p)))
}

/** Opens the folder chosen before, asking the browser's permission if it has to. False: there is none, or no permission. */
export async function reopenFolder(courseId: string, ask: boolean): Promise<boolean> {
  try {
    const folder = (await folderStore<any>('readonly', (s) => s.get(courseId))) as any
    if (!folder) return false
    let state = await folder.queryPermission({ mode: 'read' })
    if (state !== 'granted' && ask) state = await folder.requestPermission({ mode: 'read' })
    if (state !== 'granted') return false
    openFiles(courseId, await readFolder(folder))
    return true
  } catch {
    return false
  }
}

/* ------------------------------------------------------------- hooks */

const useVersion = () => useSyncExternalStore(subscribe, () => version)

/** How many lectures of a course have one of your files. */
export function useMatchCount(courseId: string): number {
  useVersion()
  return Object.keys(matchesOf(courseId)).length
}

/** The file for a lecture: its path if one was matched, and an address to play it from once it is open. */
export function useLectureFile(courseId: string, lectureId: string): { path?: string; url?: string } {
  useVersion()
  const path = matchesOf(courseId)[lectureId]
  const file = path ? find(courseId, path) : undefined
  const [made, setMade] = useState<{ file: File; url: string }>()
  useEffect(() => {
    if (!file) return setMade(undefined)
    const url = URL.createObjectURL(file)
    setMade({ file, url })
    return () => URL.revokeObjectURL(url)
  }, [file])
  const missing = !!path && !file
  useEffect(() => {
    // Where the browser still allows the folder, it opens by itself.
    if (missing && !session.has(courseId)) void reopenFolder(courseId, false)
  }, [missing, courseId])
  return { path, url: made && made.file === file ? made.url : undefined }
}
