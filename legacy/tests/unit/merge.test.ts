// Three-way merge: what two tabs or two devices both changed since they last agreed.
import { merge3, mergeRows } from '../../src/lib/merge'

let fails = 0
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m) } else console.log('ok  ', m) }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

type R = { id: string; v?: number }
const a: R = { id: 'a', v: 1 }, b: R = { id: 'b', v: 1 }, c: R = { id: 'c', v: 1 }

ok(same(merge3([a], [a, b], [a, c]), [a, b, c]) || same(merge3([a], [a, b], [a, c]), [a, c, b]), 'records added on both sides are all kept')
ok(same(merge3([a, b], [a], [a, b]), [a]), 'a record removed on one side and untouched on the other stays removed')
ok(same(merge3([a, b], [a, b], [a]), [a]), 'the same, removed on the other side')
ok(same(merge3([a], [], [{ id: 'a', v: 2 }]), [{ id: 'a', v: 2 }]), 'a record removed here but changed there is kept (nothing is lost)')
ok(same(merge3([a], [{ id: 'a', v: 3 }], []), [{ id: 'a', v: 3 }]), 'and the other way round')
ok(same(merge3([a], [{ id: 'a', v: 3 }], [a]), [{ id: 'a', v: 3 }]), 'only one side changed: that change wins')
ok(same(merge3([a], [a], [{ id: 'a', v: 4 }]), [{ id: 'a', v: 4 }]), 'only the other side changed: it wins')
ok(same(merge3([a], [{ id: 'a', v: 5 }], [{ id: 'a', v: 6 }]), [{ id: 'a', v: 5 }]), 'both changed the same value: the one being saved wins')

const base = { checks: { l1: true }, settings: { hrs: 2, speed: 1 } }
const mine = { checks: { l1: true, l2: true }, settings: { hrs: 3, speed: 1 } }
const theirs = { checks: { l3: true }, settings: { hrs: 2, speed: 1.5 } }
ok(same(merge3(base, mine, theirs), { checks: { l2: true, l3: true }, settings: { hrs: 3, speed: 1.5 } }), 'a whole plan merges field by field: ticks, unticks and settings from both')
ok(same(merge3([1, 1, 1, 1, 1, 2, 2], [1, 3, 1, 1, 1, 2, 2], [1, 1, 1, 1, 1, 4, 2]), [1, 3, 1, 1, 1, 4, 2]), 'weekday hours merge day by day')
ok(same(merge3(['x', 'y'], ['x', 'y', 'm'], ['y', 't']), ['y', 't', 'm']) || same(merge3(['x', 'y'], ['x', 'y', 'm'], ['y', 't']), ['y', 'm', 't']), 'lists of ids: additions and removals from both')
ok(same(merge3(undefined, { a: 1 }, { b: 2 }), { a: 1, b: 2 }), 'no shared starting point: nothing is thrown away')

// table rows: the base is a hash per record
const hash = (r: Record<string, unknown>) => JSON.stringify(r)
const unchanged = (r: Record<string, unknown>, was: string) => hash(r) === was
const rows = (...list: R[]) => new Map(list.map((r) => [r.id, r as unknown as Record<string, unknown>]))
const known = Object.fromEntries([a, b].map((r) => [r.id, hash(r as unknown as Record<string, unknown>)]))
const m = mergeRows(known, rows(a, { id: 'd', v: 1 }), rows(a, b, c), unchanged)
ok(same([...m.keys()].sort(), ['a', 'c', 'd']), 'rows: mine added, theirs added, my deletion kept')
const m2 = mergeRows(known, rows(a, b), rows(a), unchanged)
ok(same([...m2.keys()], ['a']), 'rows: their deletion of an untouched record is followed')
const m3 = mergeRows(known, rows(a, { id: 'b', v: 9 }), rows(a), unchanged)
ok(same(m3.get('b'), { id: 'b', v: 9 }), 'rows: a record I changed is not lost because they deleted it')

console.log(fails ? `${fails} FAILED` : 'ALL PASSED')
if (fails) process.exit(1)
