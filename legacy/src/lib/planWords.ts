/** Course Planner's shorthand ("[NPTEL Wk 2–3] L9–L11 · 1h 22m") in the words a person would use. */

/** "DAA — Abdul Bari …" and "Computer Networks (Neso …)" as "DAA" and "Computer Networks". */
export const courseName = (title: string) => title.split(/\s+[—(]/)[0]

/** "lectures 9 to 11", "lecture 9", or nothing where the detail names no lectures. */
export function lectureSpan(detail: string | undefined): string | undefined {
  const m = /\bL(\d+)(?:\s*[–-]\s*L?(\d+))?/.exec(detail ?? '')
  if (!m) return undefined
  return m[2] && m[2] !== m[1] ? `lectures ${m[1]} to ${m[2]}` : `lecture ${m[1]}`
}

/** "Double Sideband Suppressed Carrier DSB-SC (Basics, Working, …) by …" without its long bracket, and without a leading number. */
export function lectureTitle(name: string): string {
  const short = name.replace(/^\d+\.\s*/, '').replace(/\s*\((?=[^)]*,)[^)]{24,}\).*$/, '').replace(/\s+:\s+/g, ': ').trim()
  return short || name
}
