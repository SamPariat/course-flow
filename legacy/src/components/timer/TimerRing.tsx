/** A ring that empties as the round runs, and pulses in its last ten seconds. The time itself is written beside it. */
export function TimerRing({ left, limit, running, size }: { left: number; limit: number; running: boolean; size: number }) {
  const r = 16
  const round = 2 * Math.PI * r
  const share = limit ? Math.min(1, left / limit) : 0
  return (
    <svg data-testid="timer-ring" aria-hidden width={size} height={size} viewBox="0 0 40 40" className={`shrink-0 -rotate-90 ${running && left > 0 && left <= 10_000 ? 'ring-pulse' : ''}`}>
      <circle cx="20" cy="20" r={r} fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="5" />
      <circle cx="20" cy="20" r={r} fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" className="ring-left" strokeDasharray={round} strokeDashoffset={round * (1 - share)} opacity={share ? 1 : 0} />
    </svg>
  )
}
