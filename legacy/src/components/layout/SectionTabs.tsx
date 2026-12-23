import { NavLink } from 'react-router-dom'

/** Two or three pages that belong to one section, shown as tabs under its title (links, so Back and new tabs work). */
export function SectionTabs({ label, tabs }: { label: string; tabs: { to: string; label: string }[] }) {
  return (
    <nav aria-label={label} className="-mt-1 mb-4 flex gap-0.5 border-b border-zinc-800">
      {tabs.map((t) => (
        <NavLink key={t.to} to={t.to} end
          className={({ isActive }) => `flex h-9 items-center border-b-2 max-md:h-11 px-3 text-[13px] font-medium transition-colors ${isActive ? 'border-accent-400 text-zinc-50' : 'border-transparent text-zinc-400 hover:border-zinc-600 hover:text-zinc-100'}`}>
          {t.label}
        </NavLink>
      ))}
    </nav>
  )
}

export const SUBJECT_TABS = [{ to: '/subjects', label: 'Subjects' }, { to: '/topics', label: 'All topics' }]
export const QUESTION_TABS = [{ to: '/questions', label: 'Questions' }, { to: '/practice', label: 'Practice' }, { to: '/mock', label: 'Mock test' }]
