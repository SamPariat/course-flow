import { Link, NavLink, useLocation } from 'react-router-dom'
import { Users } from 'lucide-react'
import { NAV, NAV_GROUPS, type NavItem } from './nav'
import { useGroup } from '../../sync/group'
import { Logo, Tagline } from '../ui/Logo'
import { Glide } from '../motion/Glide'
import { SidebarArcs } from './Backdrop'
import { Solid } from '../ui/SolidIcons'
import { SaveState } from './StatusItems'
import { ProfileMenu } from './ProfileMenu'

export function activeFor(item: NavItem, isActive: boolean, pathname: string): boolean {
  return isActive || !!item.also?.some((p) => pathname === p || pathname.startsWith(`${p}/`))
}

/** Shorter names for the narrow sidebar, so every icon has a word under it. */
const SHORT: Record<string, string> = { '/': 'Home', '/course-planner': 'Planner', '/subjects': 'Subjects', '/classroom': 'Classroom', '/questions': 'Questions', '/analytics': 'Progress', '/settings': 'Settings' }

const GROUP: NavItem = { to: '/group', label: 'Group', icon: Users, solid: 'users-three', key: 'o', desc: 'Announcements, tests and shared courses' }

/**
 * The sidebar (tablets and up): the logo, every section, where your work is saved and the profile menu. Narrow from 640px,
 * with names from 1280px. Phones get the bottom tab bar instead.
 */
export function Sidebar() {
  const { pathname } = useLocation()
  // Only where the group migration is installed; it sits before Settings.
  const { role } = useGroup()
  const items = role ? [...NAV.slice(0, -1), GROUP, ...NAV.slice(-1)] : NAV
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-[92px] flex-col border-r border-zinc-800 bg-second sm:flex xl:w-[232px]">
      <SidebarArcs />
      <div className="mt-4 mb-4">
        <Link to="/" className="mx-auto block w-fit rounded-lg p-1" aria-label="CourseFlow, home">
          <Logo className="h-auto w-[64px] xl:w-[150px]" title={null} />
        </Link>
        <Tagline className="mt-1.5 max-xl:hidden" />
      </div>
      <nav aria-label="Sections" className="relative flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-2 xl:px-3">
        <Glide className="rounded-lg bg-selected ring-1 ring-selected-line ring-inset" />
        {items.map((item) => {
          const on = activeFor(item, false, pathname) || (item.to === '/' ? pathname === '/' : pathname === item.to || pathname.startsWith(`${item.to}/`))
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              title={`${item.label} (G ${item.key.toUpperCase()})`}
              // The name has to contain what is written on the link, which is shorter on narrower screens.
              aria-label={SHORT[item.to] && !item.label.includes(SHORT[item.to]) ? `${SHORT[item.to]}, ${item.label}` : item.label}
              aria-current={on ? 'page' : undefined}
              data-on={on ? '' : undefined}
              className={`relative flex min-h-12 shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-1 text-center text-[12px] leading-none transition-colors xl:min-h-11 xl:flex-row xl:justify-start xl:gap-3 xl:px-3 xl:text-[14px] ${
                on ? 'font-medium text-zinc-100' : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100'
              }`}
            >
              <Solid name={item.solid} size={22} />
              <span className="xl:hidden">{SHORT[item.to] ?? item.label}</span>
              <span className="hidden xl:inline">{item.label}</span>
            </NavLink>
          )
        })}
      </nav>
      <footer className="flex flex-col gap-1 border-t border-zinc-800 p-2 xl:p-3">
        <SaveState className="min-h-9 flex-col px-1 py-1 text-center leading-tight xl:flex-row xl:justify-start xl:px-2" labelClass="max-xl:sr-only" />
        <div className="xl:hidden"><ProfileMenu side="up" compact /></div>
        <div className="hidden xl:block"><ProfileMenu side="up" /></div>
      </footer>
    </aside>
  )
}

const TABS: { label: string; to: string; match: string[] }[] = [
  { label: 'Dashboard', to: '/', match: ['/'] },
  { label: 'Planner', to: '/course-planner', match: ['/course-planner'] },
  { label: 'Classroom', to: '/classroom', match: ['/classroom', '/resources'] },
  { label: 'Subjects', to: '/subjects', match: ['/subjects', '/topics'] },
  { label: 'Questions', to: '/questions', match: ['/questions', '/practice', '/mock'] },
  { label: 'More', to: '/analytics', match: ['/analytics', '/settings', '/search'] },
]

/** Phones: the most-used sections as a bottom bar, with More leading to Progress and Settings. */
export function MobileTabBar() {
  const { pathname } = useLocation()
  const icons = Object.fromEntries(NAV_GROUPS.flatMap((g) => g.items).map((i) => [i.to, i.solid]))
  const iconFor = (to: string) => icons[to] ?? icons['/analytics']
  return (
    <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-zinc-800 bg-second px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] sm:hidden">
      <Glide className="rounded-full bg-selected ring-1 ring-selected-line ring-inset" />
      {TABS.map((t) => {
        const on = t.match.some((m) => (m === '/' ? pathname === '/' : pathname === m || pathname.startsWith(`${m}/`)))
        const icon = iconFor(t.to)
        return (
          <Link key={t.label} to={t.to} aria-current={on ? 'page' : undefined} className="flex min-h-11 flex-1 flex-col items-center justify-center gap-1 text-[12px]">
            <span data-on={on ? '' : undefined} className={`relative flex h-7 w-12 items-center justify-center rounded-full ${on ? 'text-zinc-100' : 'text-zinc-500'}`}><Solid name={icon} size={19} /></span>
            <span className={on ? 'text-zinc-100' : 'text-zinc-500'}>{t.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
