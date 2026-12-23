import { useEffect, useState } from 'react'
import { Button } from '../ui/Button'

/** Long lists render a page at a time; the count goes back to one page when `resetKey` changes (new filters). */
export function useShowMore(total: number, resetKey: unknown, step = 100) {
  const [shown, setShown] = useState(step)
  useEffect(() => setShown(step), [resetKey, step])
  return { shown, rest: Math.max(0, total - shown), more: () => setShown((n) => n + step), step }
}

export function ShowMoreButton({ rest, step, onClick }: { rest: number; step: number; onClick: () => void }) {
  if (rest <= 0) return null
  return (
    <div className="mt-2 flex justify-center">
      <Button size="sm" onClick={onClick}>
        Show {Math.min(step, rest)} more ({rest.toLocaleString()} not shown)
      </Button>
    </div>
  )
}
