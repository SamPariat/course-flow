import { useEffect, useState } from 'react'

/**
 * Files chosen for library resources, kept in this browser's IndexedDB so they can be opened again.
 * Like the linked books (bookFiles.ts) they are never uploaded, synced or backed up, and signing out removes them.
 */
export const MAX_FILE_BYTES = 25 * 1024 * 1024

interface OwnFile {
  resourceId: string
  name: string
  file: Blob
}

const DB = 'courseflow-files'
const STORE = 'files'
let dbPromise: Promise<IDBDatabase> | null = null

function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('This browser cannot keep files.'))
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'resourceId' })
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error('This browser would not open its file store.'))
    })
    dbPromise.catch(() => {
      dbPromise = null
    })
  }
  return dbPromise
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const tx = d.transaction(STORE, mode)
        const req = fn(tx.objectStore(STORE))
        tx.oncomplete = () => resolve(req.result)
        tx.onerror = () => reject(tx.error ?? new Error('The file store refused the change.'))
        tx.onabort = () => reject(tx.error ?? new Error('The file store refused the change (it may be full).'))
      }),
  )
}

const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

export async function keepFile(resourceId: string, file: File): Promise<void> {
  void navigator.storage?.persist?.().catch(() => false)
  await run('readwrite', (s) => s.put({ resourceId, name: file.name, file } satisfies OwnFile))
  changed()
}

export async function forgetFile(resourceId: string): Promise<void> {
  try {
    await run('readwrite', (s) => s.delete(resourceId))
    changed()
  } catch {
    /* no file store: nothing was kept */
  }
}

export async function clearOwnFiles(): Promise<void> {
  try {
    await run('readwrite', (s) => s.clear())
    changed()
  } catch {
    /* no file store: nothing was kept */
  }
}

// Only these are shown in a tab. Anything that can run script (HTML, SVG) would run with the app's own access to
// your data, so it is downloaded instead.
const SHOWABLE = /^(application\/pdf|text\/plain|image\/(png|jpe?g|gif|webp))$/

/** A link to the file kept for a resource on this device, if there is one. */
export function useOwnFile(resourceId: string): { name: string; url: string; show: boolean } | null {
  const [link, setLink] = useState<{ name: string; url: string; show: boolean } | null>(null)
  useEffect(() => {
    let live = true
    let url: string | undefined
    const drop = () => {
      if (url) URL.revokeObjectURL(url)
      url = undefined
    }
    const load = () =>
      run<OwnFile | undefined>('readonly', (s) => s.get(resourceId)).then(
        (rec) => {
          if (!live) return
          drop()
          if (rec) url = URL.createObjectURL(rec.file)
          setLink(rec && url ? { name: rec.name, url, show: SHOWABLE.test(rec.file.type) } : null)
        },
        () => live && setLink(null),
      )
    void load()
    listeners.add(load)
    return () => {
      live = false
      listeners.delete(load)
      drop()
    }
  }, [resourceId])
  return link
}
