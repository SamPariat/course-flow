import { Link } from 'react-router-dom'
import { Cloud, CloudAlert, CloudOff, RefreshCw } from 'lucide-react'
import { useSync } from '../../sync/sync'
import { timeAgo } from '../../lib/dates'

/** Whether your changes are in your account (shown only when account sync is set up). */
export function SyncStatusItem({ className = '', labelClass = '' }: { className?: string; labelClass?: string }) {
  const s = useSync()
  if (s.phase === 'off' || !s.userId) return null
  const { icon, text, title } =
    s.phase === 'syncing' ? { icon: <RefreshCw size={15} className="animate-spin" />, text: 'Syncing', title: 'Saving your changes to your account' }
    : s.phase === 'offline' ? { icon: <CloudOff size={15} />, text: s.pending ? 'Offline, changes kept here' : 'Offline', title: 'No connection. Changes are kept in this browser and sync when you are back online.' }
    : s.phase === 'error' ? { icon: <CloudAlert size={15} className="text-bad" />, text: 'Sync problem', title: s.error ?? 'Could not sync; retrying' }
    : { icon: <Cloud size={15} />, text: 'Synced', title: `Signed in as ${s.email ?? ''}${s.lastSynced ? `; last synced ${timeAgo(new Date(s.lastSynced).toISOString())}` : ''}` }
  return (
    <Link to="/settings#account" className={`flex items-center justify-center gap-2 rounded-md text-[12px] text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100 ${className}`} title={title} aria-label={`${text}. ${title}`}>
      {icon}<span className={labelClass}>{text}</span>
    </Link>
  )
}
