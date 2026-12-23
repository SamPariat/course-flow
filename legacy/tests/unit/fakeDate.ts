// Controllable clock for tests: new Date() and Date.now() return the fake "now".
const RealDate = Date
let now = new RealDate(2027, 0, 4, 9, 0, 0).getTime() // Mon 4 Jan 2027, 09:00 local
class FakeDate extends RealDate {
  constructor(...a: unknown[]) {
    // @ts-expect-error spread into Date
    if (a.length) super(...a)
    else super(now)
  }
  static now() { return now }
}
;(globalThis as unknown as { Date: DateConstructor }).Date = FakeDate as unknown as DateConstructor
export function setToday(y: number, m: number, d: number) { now = new RealDate(y, m - 1, d, 9, 0, 0).getTime() }
export function advance(min: number) { now += min * 60000 }
