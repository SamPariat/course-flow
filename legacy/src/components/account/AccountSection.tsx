import { Download, LogOut, RefreshCw } from 'lucide-react'
import { useSignOut } from './useSignOut'
import { PRE_SYNC_KEY, refresh, signOut, useSync } from '../../sync/sync'
import { PasswordForm } from './PasswordForm'
import { DeleteAccount } from '../group/DeleteAccount'
import { useGroup } from '../../sync/group'
import { Link } from 'react-router-dom'
import { SYNC_CONFIGURED } from '../../sync/client'
import { storage } from '../../store/store'
import { saveTextFile } from '../../lib/platform'
import { timeAgo, todayKey } from '../../lib/dates'
import { Button } from '../ui/Button'
import { useConfirm } from '../ui/Dialog'
import { useToast } from '../ui/Toast'

/** Settings: the signed-in account, sync state, password, and signing out. */
export function AccountSection() {
  const s = useSync()
  const toast = useToast()
  const confirm = useConfirm()
  const signingOut = useSignOut()
  const { role } = useGroup()
  const before = storage.load<unknown>(PRE_SYNC_KEY)

  if (!SYNC_CONFIGURED) {
    return (
      <div className="space-y-1.5 py-3 text-[13px] text-zinc-400">
        <p>Your data is saved in this browser only. This copy of the app has no account sync set up.</p>
        <p className="text-zinc-500">To use CourseFlow on several devices with sign-in, deploy it with a Supabase project (see the setup guide in the source files, SETUP.md).</p>
      </div>
    )
  }
  const state = s.phase === 'synced' ? `Synced${s.lastSynced ? ` ${timeAgo(new Date(s.lastSynced).toISOString())}` : ''}` : s.phase === 'syncing' ? 'Syncing…' : s.phase === 'offline' ? 'Offline: changes are kept here and sync when you are back online' : s.phase === 'error' ? `Sync problem: ${s.error ?? 'retrying'}` : s.phase
  return (
    <div className="divide-y divide-zinc-800">
      {signingOut.dialog}
      <div className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div>
          <div className="text-[13.5px] font-medium text-zinc-100">{s.email}</div>
          <div className="text-[13px] text-zinc-500">{state}{s.pending ? ` (${s.pending} kinds of change waiting)` : ''}</div>
        </div>
        <div className="flex gap-2">
          <Button size="sm" icon={<RefreshCw size={14} />} onClick={async () => { await refresh(); toast('Up to date with your account') }}>Sync now</Button>
          <Button size="sm" variant="ghost" icon={<LogOut size={14} />} onClick={() => void signingOut.start()}>Sign out</Button>
        </div>
      </div>
      <PasswordForm email={s.email ?? ''} />
      <div className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="min-w-[200px] flex-1">
          <div className="text-[13.5px] font-medium text-zinc-100">Lost a device, or used a shared one?</div>
          <div className="text-[13px] text-zinc-500">Ends every sign-in for this account, including this browser’s.</div>
        </div>
        <Button size="sm" onClick={async () => {
          const ok = await confirm({
            title: 'Sign out everywhere?',
            message: 'This browser signs out now. Other devices lose access within an hour, when their current pass runs out. Changes they have not synced stay on them until you sign in there again.',
            confirmLabel: 'Sign out everywhere',
          })
          if (!ok) return
          const r = await signOut({ everywhere: true })
          if (r.error) toast(`Not signed out: ${r.error}`, 'error')
          else if (!r.ok) signingOut.warnUnsaved()
        }}>Sign out everywhere</Button>
      </div>
      {role && (
        <>
          <div className="py-3 text-[13px]">
            <Link to="/group" className="text-accent-400 underline underline-offset-2">Open Group</Link>
            <span className="text-zinc-500">{role === 'owner' ? ': members, announcements, shared courses and tests.' : ': announcements, shared courses and tests.'}</span>
          </div>
          <DeleteAccount />
        </>
      )}
      {before !== undefined && (
        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div>
            <div className="text-[13.5px] font-medium text-zinc-100">This browser’s data from before you signed in</div>
            <div className="text-[13px] text-zinc-500">Kept when your account’s data replaced it. Restore it from the backup section if you need it.</div>
          </div>
          <Button size="sm" icon={<Download size={14} />} onClick={() => void saveTextFile(`courseflow-before-sign-in-${todayKey()}.json`, JSON.stringify(before, null, 2))}>Download</Button>
        </div>
      )}
    </div>
  )
}
