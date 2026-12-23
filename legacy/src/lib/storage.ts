/**
 * Storage is behind this small interface. The app ships with a LocalStorage adapter;
 * a cloud or backend adapter only has to implement the same four methods
 * (and the store already saves each slice under its own key).
 */
export interface StorageAdapter {
  readonly name: string
  /** False when data will be lost on reload (storage blocked or full). */
  readonly persistent: boolean
  load<T>(key: string): T | undefined
  /** Saves the value and returns the text now stored. */
  save(key: string, value: unknown): string
  /** The stored text itself, so a change made by another tab can be noticed before it is overwritten. */
  raw(key: string): string | null
  remove(key: string): void
  /** Approximate bytes used by this app. */
  usage(): number
}

/** Internal prefix, kept from the app's first name so data saved before the rename is still found. */
export const KEY_PREFIX = 'studyhub.v1.'

export class StorageError extends Error {
  constructor(message: string, readonly quota: boolean) {
    super(message)
  }
}

class LocalStorageAdapter implements StorageAdapter {
  readonly name = 'Browser storage (localStorage)'
  readonly persistent = true
  private ls: Storage
  constructor(ls: Storage) {
    this.ls = ls
  }
  load<T>(key: string): T | undefined {
    try {
      const raw = this.ls.getItem(KEY_PREFIX + key)
      return raw == null ? undefined : (JSON.parse(raw) as T)
    } catch {
      return undefined
    }
  }
  save(key: string, value: unknown): string {
    const text = JSON.stringify(value)
    try {
      this.ls.setItem(KEY_PREFIX + key, text)
    } catch (e) {
      const quota = e instanceof DOMException && (e.name === 'QuotaExceededError' || e.code === 22)
      throw new StorageError(quota ? 'Browser storage is full.' : 'Could not save to browser storage.', quota)
    }
    return text
  }
  raw(key: string): string | null {
    try {
      return this.ls.getItem(KEY_PREFIX + key)
    } catch {
      return null
    }
  }
  remove(key: string): void {
    try {
      this.ls.removeItem(KEY_PREFIX + key)
    } catch {
      /* ignore */
    }
  }
  usage(): number {
    let bytes = 0
    try {
      for (let i = 0; i < this.ls.length; i++) {
        const k = this.ls.key(i)
        if (k && k.startsWith(KEY_PREFIX)) bytes += (k.length + (this.ls.getItem(k)?.length ?? 0)) * 2
      }
    } catch {
      /* ignore */
    }
    return bytes
  }
}

/** Used when localStorage is unavailable (private mode, sandboxed frame): data lasts until reload. */
class MemoryAdapter implements StorageAdapter {
  readonly name = 'Memory only (browser storage unavailable)'
  readonly persistent = false
  private map = new Map<string, string>()
  load<T>(key: string): T | undefined {
    const raw = this.map.get(key)
    return raw == null ? undefined : (JSON.parse(raw) as T)
  }
  save(key: string, value: unknown): string {
    const text = JSON.stringify(value)
    this.map.set(key, text)
    return text
  }
  raw(key: string): string | null {
    return this.map.get(key) ?? null
  }
  remove(key: string): void {
    this.map.delete(key)
  }
  usage(): number {
    let b = 0
    this.map.forEach((v, k) => (b += (k.length + v.length) * 2))
    return b
  }
}

function probe(): Storage | null {
  try {
    const ls = window.localStorage
    const k = KEY_PREFIX + '__probe'
    ls.setItem(k, '1')
    ls.removeItem(k)
    return ls
  } catch {
    return null
  }
}

export function createStorage(): StorageAdapter {
  const ls = typeof window !== 'undefined' ? probe() : null
  return ls ? new LocalStorageAdapter(ls) : new MemoryAdapter()
}
