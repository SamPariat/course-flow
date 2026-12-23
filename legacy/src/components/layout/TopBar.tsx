import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Command, Search } from 'lucide-react'
import { MOD } from './nav'
import { Logo } from '../ui/Logo'
import { BarBeams } from './Backdrop'
import { SaveState, TimerControl } from './StatusItems'
import { ProfileMenu } from './ProfileMenu'

/** The page's name, once its heading has scrolled out of sight. */
function PassedTitle() {
  const { pathname, search } = useLocation()
  const [title, setTitle] = useState('')
  useEffect(() => {
    setTitle('')
    let ticking = 0
    const look = () => {
      ticking = 0
      const h = document.querySelector('main h1')
      const r = h?.getBoundingClientRect()
      setTitle(h && r && r.height > 2 && r.bottom < 60 ? h.textContent?.trim() ?? '' : '')
    }
    const on = () => { ticking ||= requestAnimationFrame(look) }
    window.addEventListener('scroll', on, { passive: true })
    return () => { window.removeEventListener('scroll', on); cancelAnimationFrame(ticking) }
  }, [pathname, search])
  return (
    <span aria-hidden data-passed-title className={`hidden min-w-0 shrink truncate font-[family-name:var(--font-display)] text-[19px] text-zinc-50 transition-[max-width,opacity] duration-200 md:block ${title ? 'max-w-[34%] opacity-100' : 'max-w-0 opacity-0'}`}>{title}</span>
  )
}

/**
 * The row above every page: search, quick actions and the study timer. On phones it also carries the logo, the save state
 * and the profile menu, which wider screens keep in the sidebar.
 */
export function TopBar({ onSearch, onCommands }: { onSearch: () => void; onCommands: () => void }) {
  return (
    <header className="sticky top-0 z-20 border-b border-zinc-800/70 bg-zinc-950">
      <BarBeams />
      <div className="relative mx-auto flex h-16 max-w-[1440px] items-center gap-2 px-3 sm:gap-3 sm:px-5 lg:px-8">
        <Link to="/" className="flex min-h-11 shrink-0 items-center rounded-md sm:hidden" aria-label="CourseFlow, home">
          <Logo className="h-7 w-auto" title={null} />
        </Link>
        <PassedTitle />
        <button
          type="button"
          onClick={onSearch}
          title={`Search topics, lectures and questions (${MOD} K)`}
          aria-label={`Search topics, lectures and questions… ${MOD} K`}
          className="flex h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg border border-zinc-800 bg-second px-3 text-left text-[13px] text-zinc-500 hover:border-zinc-600 hover:text-zinc-300 sm:max-w-[560px]"
        >
          <Search size={15} className="shrink-0" aria-hidden />
          <span className="truncate sm:hidden">Search</span>
          <span className="hidden truncate sm:inline">Search topics, lectures and questions…</span>
          <span className="kbd ml-auto max-md:hidden" aria-hidden>{MOD} K</span>
        </button>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onCommands}
            title={`Quick actions (${MOD} Shift P)`}
            aria-label={`Quick actions (${MOD} Shift P)`}
            className="hidden h-9 items-center gap-2 rounded-full px-3 text-[13px] text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100 lg:flex"
          >
            <Command size={15} aria-hidden /> Actions
          </button>
          <TimerControl />
          <span className="hidden items-center gap-1 xl:flex">
            <claude-people />
            <claude-comment />
            <claude-share />
          </span>
          <div className="flex items-center gap-1 sm:hidden">
            <SaveState className="min-h-11 min-w-11 px-1 whitespace-nowrap" labelClass="sr-only" />
            <ProfileMenu side="down" iconOnly />
          </div>
        </div>
      </div>
    </header>
  )
}
