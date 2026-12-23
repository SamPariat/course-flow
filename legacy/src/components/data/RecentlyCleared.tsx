import { useState } from 'react'
import { fmtDateTime } from '../../lib/dates'
import { forgetCleared, KEEP_DAYS, undoCleared, useCleared } from '../../store/cleared'
import { Button } from '../ui/Button'
import { useConfirm } from '../ui/Dialog'
import { useToast } from '../ui/Toast'

/** What was cleared in the last 30 days on this device, each with Undo. */
export function RecentlyCleared() {
  const all = useCleared()
  const toast = useToast()
  const confirm = useConfirm()
  const [busy, setBusy] = useState('')
  return (
    <div className="border-t border-zinc-800 py-3">
      <h3 className="text-[13.5px] font-medium text-zinc-100">Recently cleared</h3>
      <p className="text-[12.5px] text-zinc-500">Kept on this device for {KEEP_DAYS} days. Undo keeps anything you did since.</p>
      {!all.length ? <p className="mt-2 text-[13px] text-zinc-400">Nothing was cleared in the last {KEEP_DAYS} days.</p> : (
        <ul className="mt-2 divide-y divide-zinc-800">
          {all.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
              <div className="min-w-0 flex-1 basis-56">
                <p className="text-[13.5px] text-zinc-200">{r.label}, {fmtDateTime(r.at)}</p>
                {r.detail && <p className="text-[12.5px] text-zinc-500">{r.detail.replace(/^./, (c) => c.toUpperCase())}</p>}
              </div>
              <Button size="sm" variant="ghost" onClick={async () => {
                if (await confirm({ title: 'Remove this copy?', message: 'What it holds can then no longer be brought back.', confirmLabel: 'Remove', danger: true })) void forgetCleared(r.id)
              }}>Remove</Button>
              <Button size="sm" disabled={!!busy} onClick={async () => {
                setBusy(r.id)
                const ok = await undoCleared(r.id)
                setBusy('')
                toast(ok ? 'Everything is back' : 'That copy could not be read', ok ? 'success' : 'error')
              }}>{busy === r.id ? 'Bringing back…' : 'Undo'}</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
