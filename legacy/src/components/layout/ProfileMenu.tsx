import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Command, House, Keyboard, LogOut, Settings, UserRound, Users } from 'lucide-react'
import { useSync } from '../../sync/sync'
import { useGroup } from '../../sync/group'
import { useSignOut } from '../account/useSignOut'
import { useLayout } from './LayoutContext'
import { MOD } from './nav'

/** Two letters for the signed-in person, from their e-mail address. */
function initials(email: string): string {
  const parts = email.split('@')[0].split(/[^a-z0-9]+/i).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? parts[0]?.[1] ?? '')).toUpperCase()
}

const item = 'flex min-h-9 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] text-zinc-200 hover:bg-white/[0.06] hover:text-zinc-50 max-sm:min-h-11'

/**
 * The links that used to sit in the top and bottom bars: account and settings, quick actions, shortcuts, the welcome page
 * and sign out. `side` says where the menu opens from the button.
 */
export function ProfileMenu({ side, compact, iconOnly }: { side: 'up' | 'down'; compact?: boolean; iconOnly?: boolean }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const id = useId()
  const s = useSync()
  const { role } = useGroup()
  const { openCommands, openHelp } = useLayout()
  const { pathname } = useLocation()
  const signingOut = useSignOut()
  const signedIn = s.phase !== 'off' && !!s.email
  const name = signedIn ? s.email!.split('@')[0] : 'Menu'

  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key) }
  }, [open])

  const run = (fn: () => void) => () => { setOpen(false); fn() }
  const link = (to: string, icon: ReactNode, label: string) => (
    <Link to={to} className={item} onClick={() => setOpen(false)}>{icon}{label}</Link>
  )
  return (
    <div ref={box} className="relative shrink-0">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-label={iconOnly ? 'Menu' : undefined}
        title={iconOnly ? 'Menu' : undefined}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
        className={`flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg text-left text-zinc-300 hover:bg-white/[0.06] hover:text-zinc-100 ${compact || iconOnly ? 'flex-col gap-0.5 px-1.5 text-[12px]' : 'w-full px-2 text-[13px]'}`}
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-zinc-700 bg-raised text-[12px] font-semibold text-zinc-100" aria-hidden>
          {signedIn ? initials(s.email!) : <UserRound size={15} />}
        </span>
        {!iconOnly && <span className={compact ? 'max-w-16 truncate leading-tight' : 'min-w-0 flex-1 truncate'}>{compact ? 'Menu' : name}</span>}
      </button>
      {open && (
        <div
          id={id}
          className={`absolute z-50 w-60 rounded-xl border border-zinc-700 bg-raised p-1.5 shadow-[0_16px_40px_rgb(0_0_0/0.6)] ${side === 'up' ? 'bottom-full left-0 mb-1' : 'top-full right-0 mt-1'}`}
        >
          <p className="truncate px-2.5 pt-1 pb-2 text-[12px] text-zinc-500">{signedIn ? `Signed in as ${s.email}` : 'Your data stays in this browser'}</p>
          {link(signedIn ? '/settings#account' : '/settings', <Settings size={15} />, signedIn ? 'Account and settings' : 'Settings')}
          {role && link('/group', <Users size={15} />, 'Group')}
          <button type="button" className={item} onClick={run(openCommands)}><Command size={15} />Quick actions <span className="kbd ml-auto max-sm:hidden">{MOD} Shift P</span></button>
          <button type="button" className={item} onClick={run(openHelp)}><Keyboard size={15} />Keyboard shortcuts <span className="kbd ml-auto max-sm:hidden">?</span></button>
          {link('/welcome', <House size={15} />, 'Welcome page')}
          {signedIn && <button type="button" className={item} onClick={run(() => void signingOut.start())}><LogOut size={15} />Sign out</button>}
        </div>
      )}
      {signingOut.dialog}
    </div>
  )
}
