/** Whether CourseFlow itself (past the homepage) has been opened in this browser. Holds no study data. */
const KEY = 'courseflow_seen'

export function beenInside(): boolean {
  try { return localStorage.getItem(KEY) === '1' } catch { return false }
}

export function markInside(): void {
  try { localStorage.setItem(KEY, '1') } catch { /* storage unavailable: the homepage keeps its first-visit words */ }
}
