import { useEffect, useState } from 'react'

/**
 * The owner's own copies of their books (PDFs), linked once per device so a book question can show its page.
 * Kept in this browser's IndexedDB only: never uploaded, never synced, never part of a backup, and removed
 * when you sign out (like the rest of this browser's data).
 */
export interface LinkedBook {
  /** "<subject>-<book key>", e.g. os-S */
  bookId: string
  name: string
  size: number
  pages: number
  linkedAt: string
  file: Blob
}

const DB = 'semester-garden-books'
const STORE = 'books'
let dbPromise: Promise<IDBDatabase> | null = null

function db(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('This browser cannot keep files (no IndexedDB).'))
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'bookId' })
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error ?? new Error('This browser would not open its file store.'))
      req.onblocked = () => reject(new Error('The file store is in use in another tab. Close it and try again.'))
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
        tx.onerror = () => reject(tx.error ?? req.error ?? new Error('The file store refused the change.'))
        tx.onabort = () => reject(tx.error ?? new Error('The file store refused the change (it may be full).'))
      }),
  )
}

const listeners = new Set<() => void>()
const changed = () => listeners.forEach((l) => l())

export function getLinkedBook(bookId: string): Promise<LinkedBook | undefined> {
  return run<LinkedBook | undefined>('readonly', (s) => s.get(bookId))
}

export async function linkedBookIds(): Promise<Set<string>> {
  try {
    const keys = await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys())
    return new Set(keys.map(String))
  } catch {
    return new Set()
  }
}

export async function linkBook(rec: LinkedBook): Promise<void> {
  // Ask the browser not to clear the files when space runs low (it may still decide to).
  void navigator.storage?.persist?.().catch(() => false)
  await run('readwrite', (s) => s.put(rec))
  changed()
}

export async function unlinkBook(bookId: string): Promise<void> {
  await run('readwrite', (s) => s.delete(bookId))
  changed()
}

/** On sign-out: this browser keeps nothing of yours, the linked books included. */
export async function clearLinkedBooks(): Promise<void> {
  try {
    await run('readwrite', (s) => s.clear())
  } catch {
    /* nothing stored, or no IndexedDB */
  }
  changed()
}

/** The linked record for one book (re-read when links change); undefined while loading, null when not linked. */
export function useLinkedBook(bookId: string | undefined): LinkedBook | null | undefined {
  const [rec, setRec] = useState<LinkedBook | null | undefined>(undefined)
  useEffect(() => {
    if (!bookId) return
    let live = true
    const load = () =>
      getLinkedBook(bookId).then(
        (r) => live && setRec(r ?? null),
        () => live && setRec(null),
      )
    void load()
    listeners.add(load)
    return () => {
      live = false
      listeners.delete(load)
    }
  }, [bookId])
  return bookId ? rec : null
}

/** Which books are linked on this device (for lists); null until the device's file store has answered. */
export function useLinkedBookIds(): Set<string> | null {
  const [ids, setIds] = useState<Set<string> | null>(null)
  useEffect(() => {
    let live = true
    const load = () => linkedBookIds().then((s) => live && setIds(s))
    void load()
    listeners.add(load)
    return () => {
      live = false
      listeners.delete(load)
    }
  }, [])
  return ids
}
