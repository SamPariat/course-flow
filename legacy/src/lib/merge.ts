/**
 * Three-way merge. Two tabs, or two devices, started from the same data (the base) and each changed it: the result keeps
 * both sets of changes. It never drops something one side still needs:
 *  - changed on one side only: that change wins
 *  - removed on one side and untouched on the other: stays removed
 *  - removed on one side but changed on the other: the changed one is kept
 *  - the same value changed on both sides: "mine" (the one being saved now) wins
 */

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

/** JSON text with object keys sorted, so equal values compare equal however they were built. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`
  if (isObj(v)) return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`
  return JSON.stringify(v) ?? 'null'
}

const equal = (a: unknown, b: unknown): boolean => a === b || (a !== undefined && b !== undefined && canonical(a) === canonical(b))

/** What identifies a record inside a list, so the two sides' versions of it are matched up. */
function idOf(x: Obj): string {
  if (typeof x.id === 'string' || typeof x.id === 'number') return typeof x.kind === 'string' ? `${x.kind}:${x.id}` : String(x.id)
  if (typeof x.at === 'string') return `${x.at}|${String(x.type ?? x.why ?? '')}|${String(x.ref ?? '')}`
  return canonical(x)
}

function mergeList(base: unknown[] | undefined, mine: unknown[], theirs: unknown[]): unknown[] {
  const all = [...(base ?? []), ...mine, ...theirs]
  if (all.every(isObj)) {
    const index = (list: unknown[] | undefined) => new Map((list ?? []).map((x) => [idOf(x as Obj), x]))
    const b = index(base), m = index(mine), t = index(theirs)
    const out: Obj[] = []
    const keys = [...m.keys(), ...[...t.keys()].filter((k) => !m.has(k))]
    for (const k of keys) {
      const v = merge3(b.get(k), m.get(k), t.get(k))
      if (v !== undefined) out.push(v as Obj)
    }
    // Time-stamped records (attempts, activity) stay in time order, whichever direction the list runs.
    if (out.length > 1 && out.every((x) => typeof x.at === 'string')) {
      const at = (x: unknown) => String((x as Obj).at)
      const newestFirst = mine.length > 1 && at(mine[0]) > at(mine[mine.length - 1])
      out.sort((x, y) => (newestFirst ? at(y).localeCompare(at(x)) : at(x).localeCompare(at(y))))
    }
    return out
  }
  if (!all.every((x) => typeof x === 'string' || typeof x === 'number')) return mine
  // A fixed set of numbers (hours for each weekday) merges position by position.
  if (base && base.length === mine.length && mine.length === theirs.length && all.every((x) => typeof x === 'number')) {
    return mine.map((x, i) => merge3(base[i], x, theirs[i]))
  }
  // Otherwise it is a set of values: keep additions from both, and drop what either side removed.
  const b = new Set(base ?? []), m = new Set(mine), t = new Set(theirs)
  return [...m, ...[...t].filter((x) => !m.has(x))].filter((x) => (m.has(x) && t.has(x)) || !b.has(x))
}

export function merge3<T>(base: T | undefined, mine: T | undefined, theirs: T | undefined): T | undefined {
  if (equal(mine, theirs)) return mine
  if (equal(mine, base)) return theirs
  if (equal(theirs, base)) return mine
  if (mine === undefined) return theirs
  if (theirs === undefined) return mine
  if (Array.isArray(mine) && Array.isArray(theirs)) return mergeList(Array.isArray(base) ? base : undefined, mine, theirs) as T
  if (isObj(mine) && isObj(theirs)) {
    const b: Obj = isObj(base) ? base : {}
    const out: Obj = {}
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      const v = merge3(b[k], mine[k], theirs[k])
      if (v !== undefined) out[k] = v
    }
    return out as T
  }
  return mine
}

/**
 * The same rules for database rows, where the base is only a fingerprint of each record as it was last synced.
 * `unchanged(row, fingerprint)` says whether a row is still what it was then.
 */
export function mergeRows<R>(known: Record<string, string>, mine: Map<string, R>, theirs: Map<string, R>, unchanged: (row: R, was: string) => boolean): Map<string, R> {
  const out = new Map<string, R>()
  for (const key of new Set([...mine.keys(), ...theirs.keys()])) {
    const m = mine.get(key), t = theirs.get(key), was = known[key]
    if (m !== undefined && t !== undefined) out.set(key, was !== undefined && unchanged(m, was) ? t : m)
    else if (m !== undefined) {
      if (!(was !== undefined && unchanged(m, was))) out.set(key, m)
    } else if (t !== undefined) {
      if (!(was !== undefined && unchanged(t, was))) out.set(key, t)
    }
  }
  return out
}
