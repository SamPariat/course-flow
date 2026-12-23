/** A small key-value store in this browser's IndexedDB, for things too large or not allowed in ordinary storage. */
export interface KV {
  get<T>(key: string): Promise<T | undefined>
  all<T>(): Promise<T[]>
  put(key: string, value: unknown): Promise<void>
  delete(key: string): Promise<void>
  clear(): Promise<void>
}

export function openKV(name: string): KV {
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
    new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('This browser has no space of its own for copies.'))
      const open = indexedDB.open(name, 1)
      open.onupgradeneeded = () => open.result.createObjectStore('kv')
      open.onerror = () => reject(open.error ?? new Error('This browser would not open its store.'))
      open.onsuccess = () => {
        const db = open.result
        try {
          const tx = db.transaction('kv', mode)
          const req = fn(tx.objectStore('kv'))
          tx.oncomplete = () => { db.close(); resolve(req.result) }
          tx.onerror = tx.onabort = () => { db.close(); reject(tx.error ?? new Error('The browser refused to save it (its space may be full).')) }
        } catch (e) {
          db.close()
          reject(e)
        }
      }
    })
  return {
    get: (key) => run('readonly', (s) => s.get(key)),
    all: (() => run('readonly', (s) => s.getAll())) as KV['all'],
    put: async (key, value) => void (await run('readwrite', (s) => s.put(value, key))),
    delete: async (key) => void (await run('readwrite', (s) => s.delete(key))),
    clear: async () => void (await run('readwrite', (s) => s.clear())),
  }
}
