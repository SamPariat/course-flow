import { useState, type ReactNode } from 'react'
import { Download } from 'lucide-react'
import { signOut } from '../../sync/sync'
import { exportBackup } from '../../store/actions'
import { saveTextFile } from '../../lib/platform'
import { todayKey } from '../../lib/dates'
import { Button } from '../ui/Button'
import { Dialog, useConfirm } from '../ui/Dialog'

/**
 * Signing out, from Settings or the profile menu: asks first, and if the latest changes have not reached the account,
 * says so and keeps you signed in unless you choose to lose them. Render `dialog` wherever `start` is used.
 */
export function useSignOut(): { start: () => Promise<void>; warnUnsaved: () => void; dialog: ReactNode } {
  const confirm = useConfirm()
  const [unsaved, setUnsaved] = useState(false)
  const start = async () => {
    const ok = await confirm({
      title: 'Sign out?',
      message: 'Your data is saved to your account first, then removed from this browser.',
      confirmLabel: 'Sign out',
    })
    if (ok && !(await signOut()).ok) setUnsaved(true)
  }
  const dialog = (
    <Dialog
      open={unsaved}
      onClose={() => setUnsaved(false)}
      title="Not signed out"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button size="sm" icon={<Download size={14} />} onClick={() => void saveTextFile(`courseflow-backup-${todayKey()}.json`, JSON.stringify(exportBackup(), null, 2))}>Download a backup</Button>
          <Button size="sm" variant="danger" onClick={() => { setUnsaved(false); void signOut({ discard: true }) }}>Sign out and lose them</Button>
          <Button size="sm" variant="primary" onClick={() => setUnsaved(false)}>Stay signed in</Button>
        </div>
      }
    >
      <p className="text-[13.5px] leading-relaxed text-zinc-300">
        Your latest changes have not been saved to your account{typeof navigator !== 'undefined' && !navigator.onLine ? ' because you are offline' : ''}.
        Nothing has been removed. Stay signed in and they will sync when the connection is back.
      </p>
    </Dialog>
  )
  // "Sign out everywhere" asks its own question, then needs the same warning.
  return { start, warnUnsaved: () => setUnsaved(true), dialog }
}
