import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router-dom'
import { Minimize2, TriangleAlert } from 'lucide-react'
import { MobileTabBar, Sidebar } from './Sidebar'
import { TopBar } from './TopBar'
import { DayDone } from '../motion/DayDone'
import { PageBeams } from './Backdrop'
import { TimerControl } from './StatusItems'
import { CommandPalette, type PaletteMode } from './CommandPalette'
import { ShortcutsDialog } from './ShortcutsDialog'
import { LayoutContext } from './LayoutContext'
import { NAV } from './nav'
import { ErrorBoundary } from '../ErrorBoundary'
import { usePrefsEffect } from '../../lib/prefs'
import { useSlice, useStoreStatus } from '../../store/store'
import { AddTaskDialog, LogTimeDialog } from '../planner/TaskDialogs'
import { livePlans } from '../../lib/planStats'
import { todayKey } from '../../lib/dates'
import { toggleTimerFromKeyboard } from '../../store/timer'
import { markInside } from '../../lib/visited'
import { primeSound } from '../../lib/chime'
import { pageTitle } from '../../lib/pageTitle'
import { subjectById } from '../../data/subjects'
import { buildIndex, topicName } from '../../lib/derive'
import { loadBookCatalog } from '../../lib/bookQuestions'
import { DamagedCard } from '../data/DamagedCard'
import { noteActivity } from '../../lib/idle'
import { FINISH_SESSION_EVENT } from '../timer/FinishSessionDialog'
import { useDailyReminder } from '../reminder/useDailyReminder'

function isTyping(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
}

function StorageBanner() {
  const s = useStoreStatus()
  if (s.persistent && !s.error) return null
  return (
    <div role="status" className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-[13px] text-amber-200">
      <div className="flex items-start gap-2">
        <TriangleAlert size={15} className="mt-0.5 shrink-0" />
        <p>
          {s.error ? `${s.error} ` : 'This browser is not letting CourseFlow save data, so your changes will be lost when you close this page. '}
          <Link to="/settings#data" className="font-medium underline underline-offset-2">
            Download a backup
          </Link>{' '}
          to keep them.
        </p>
      </div>
    </div>
  )
}

export function AppLayout() {
  usePrefsEffect()
  const location = useLocation()
  const navigate = useNavigate()
  const [palette, setPalette] = useState<{ open: boolean; q: string; mode: PaletteMode }>({ open: false, q: '', mode: 'search' })
  const [help, setHelp] = useState(false)
  const [focus, setFocus] = useState(false)
  const [quick, setQuick] = useState<'task' | 'log' | null>(null)
  const plans = useSlice('plans')
  const syllabi = useSlice('syllabi')
  const pendingG = useRef<number>(0)
  useDailyReminder()
  useEffect(() => {
    // Coming back after hours with a timer still running: ask how much of it was study.
    let at = 0
    const seen = () => {
      if (Date.now() - at < 20_000) return
      at = Date.now()
      if (noteActivity()) setTimeout(() => window.dispatchEvent(new Event(FINISH_SESSION_EVENT)), 0)
    }
    const kinds = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    kinds.forEach((k) => window.addEventListener(k, seen, { passive: true }))
    return () => kinds.forEach((k) => window.removeEventListener(k, seen))
  }, [])
  useEffect(markInside, [])

  // The question catalogue is large. Pages that show book questions fetch it themselves; a saved Study Planner plan also
  // needs it here, so ticks and book sections stay connected.
  useEffect(() => {
    if (plans.length) void loadBookCatalog().catch(() => undefined)
  }, [plans.length])

  useEffect(() => {
    document.title = pageTitle(location.pathname, { subject: (id) => subjectById(id)?.name, topic: (id) => { const e = buildIndex(syllabi).byTopic.get(id); return e && topicName(e.topic) } })
  }, [location.pathname, syllabi])

  useEffect(() => {
    if (!location.pathname.startsWith('/topics/') && location.pathname !== '/classroom') setFocus(false)
  }, [location.pathname])

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      const k = e.key.toLowerCase()
      if (mod && e.shiftKey && k === 'p') {
        e.preventDefault()
        setPalette({ open: true, q: '', mode: 'commands' })
        return
      }
      if (mod && !e.shiftKey && k === 'k') {
        e.preventDefault()
        setPalette({ open: true, q: '', mode: 'search' })
        return
      }
      if (e.altKey && !mod && e.code === 'KeyT') {
        e.preventDefault()
        primeSound()
        toggleTimerFromKeyboard()
        return
      }
      if (mod || e.altKey || isTyping(e.target) || document.querySelector('dialog[open]')) return
      if (e.key === '/') {
        e.preventDefault()
        setPalette({ open: true, q: '', mode: 'search' })
      } else if (e.key === '?') {
        e.preventDefault()
        setHelp(true)
      } else if (k === 'g') {
        pendingG.current = Date.now()
      } else if (pendingG.current && Date.now() - pendingG.current < 1200) {
        const item = NAV.find((n) => n.key === k)
        pendingG.current = 0
        if (item) {
          e.preventDefault()
          navigate(item.to)
        }
      }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [navigate])

  const ctx = useMemo(
    () => ({
      focus,
      setFocus,
      openSearch: (q = '') => setPalette({ open: true, q, mode: 'search' }),
      openCommands: () => setPalette({ open: true, q: '', mode: 'commands' }),
      openHelp: () => setHelp(true),
      openQuick: (kind: 'task' | 'log') => setQuick(kind),
    }),
    [focus],
  )

  return (
    <LayoutContext.Provider value={ctx}>
      <button
        type="button"
        onClick={() => document.getElementById('main')?.focus()}
        className="sr-only z-50 rounded-md bg-accent-600 px-3 py-2 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </button>

      {!focus && <PageBeams />}
      {!focus && <Sidebar />}
      <div className={`pb-20 sm:pb-6 ${focus ? '' : 'sm:pl-[92px] xl:pl-[232px]'}`}>
        {!focus && <TopBar onSearch={() => ctx.openSearch()} onCommands={ctx.openCommands} />}
        <StorageBanner />
        {focus && (
          <div className="fixed top-2 right-2 z-30 flex items-center gap-2">
            <TimerControl />
            <button
              type="button"
              onClick={() => setFocus(false)}
              className="flex h-9 items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900 px-3 text-[12.5px] text-zinc-300 hover:bg-zinc-800"
            >
              <Minimize2 size={13} /> Exit focus
            </button>
          </div>
        )}
        <main id="main" tabIndex={-1} className={`mx-auto w-full px-3 py-5 outline-none sm:px-5 lg:px-8 lg:py-7 ${focus ? 'max-w-4xl pt-14' : 'max-w-[1440px]'}`}>
          <DamagedCard />
          <ErrorBoundary key={location.pathname}>
            <div className="page-enter">
              <Outlet />
            </div>
          </ErrorBoundary>
        </main>
      </div>

      {!focus && <MobileTabBar />}
      <CommandPalette open={palette.open} initial={palette.q} mode={palette.mode} onClose={() => setPalette((p) => ({ ...p, open: false, q: '' }))} />
      <ShortcutsDialog open={help} onClose={() => setHelp(false)} />
      <AddTaskDialog open={quick === 'task'} onClose={() => setQuick(null)} planId={livePlans({ plans })[0]?.id} date={todayKey()} />
      <LogTimeDialog open={quick === 'log'} onClose={() => setQuick(null)} planId={livePlans({ plans })[0]?.id} />
      <DayDone />
      <ScrollRestoration />
    </LayoutContext.Provider>
  )
}
