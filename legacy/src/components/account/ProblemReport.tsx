import { useState } from 'react'
import { clearErrors, readErrors, reportText } from '../../lib/errorLog'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'

/** Settings: what went wrong on this device, to copy and send. */
export function ProblemReport() {
  const toast = useToast()
  const [count, setCount] = useState(() => readErrors().length)
  const [open, setOpen] = useState(false)
  if (!count) return <p className="text-zinc-500" data-testid="problem-report">No problems recorded on this device.</p>
  return (
    <div className="space-y-2" data-testid="problem-report">
      <p>{count} {count === 1 ? 'problem' : 'problems'} recorded on this device. Nothing is sent anywhere. The report holds the error, the type of page and your browser, not your notes or questions.</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={async () => {
          try {
            await navigator.clipboard.writeText(reportText())
            toast('Report copied')
          } catch {
            setOpen(true)
            toast('Could not copy. Select the text below instead.', 'error')
          }
        }}>Copy report</Button>
        <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)}>{open ? 'Hide report' : 'Show report'}</Button>
        <Button size="sm" variant="ghost" onClick={() => { clearErrors(); setCount(0) }}>Clear</Button>
      </div>
      {open && <pre tabIndex={0} aria-label="Problem report" className="max-h-60 overflow-auto rounded-md bg-zinc-900 p-3 font-mono text-[12px] whitespace-pre-wrap">{reportText()}</pre>}
    </div>
  )
}
