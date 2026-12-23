import { usePlannerSearch } from '../../courseplanner/usePlannerSearch'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight, ChevronRight, Clock, CornerDownLeft, Download, FileQuestionMark, FileText, Keyboard,
  Maximize2, Pause, Play, Search, Square, Timer, type LucideIcon, BookPlus, ListVideo, FolderPlus, FileSpreadsheet,
} from 'lucide-react'
import { useAppData } from '../../store/store'
import { groupHits, HIT_LABEL, searchAll, type Hit } from '../../lib/search'
import { buildIndex, topicLabel } from '../../lib/derive'
import { NAV, MOD } from './nav'
import { useLayout } from './LayoutContext'
import { onBreak, pauseTimer, resumeTimer, startFromChoice } from '../../store/timer'
import { primeSound } from '../../lib/chime'
import { exportBackup, setPrefs } from '../../store/actions'
import { saveTextFile } from '../../lib/platform'
import { todayKey } from '../../lib/dates'
import { norm } from '../../lib/text'
import { useSettled } from '../../lib/useSettled'
import { FINISH_SESSION_EVENT } from '../timer/FinishSessionDialog'
import { useToast } from '../ui/Toast'
import { useHeld } from '../ui/Dialog'

export type PaletteMode = 'search' | 'commands'

interface Row {
  key: string
  title: string
  context?: string
  group: string
  icon?: LucideIcon
  subjectId?: string
  shortcut?: string
  run: () => void
}

interface Command {
  id: string
  title: string
  group: string
  icon: LucideIcon
  keywords?: string
  shortcut?: string
  run: () => void
}

/**
 * The command centre. Mod+K searches everything (subjects, units, topics, resources, playlists, plans, tasks, breaks);
 * Mod+Shift+P, or typing ">" first, lists quick actions. Arrow keys move, Enter opens, Escape closes.
 */
export function CommandPalette({ open, initial, mode = 'search', onClose }: { open: boolean; initial: string; mode?: PaletteMode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const data = useAppData()
  const navigate = useNavigate()
  const layout = useLayout()
  const toast = useToast()

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) {
      setQ(mode === 'commands' ? '>' : initial)
      setActive(0)
      try {
        d.showModal()
      } catch {
        d.setAttribute('open', '')
      }
      requestAnimationFrame(() => input.current?.focus())
    } else if (!open && d.open) d.close()
  }, [open, initial, mode])

  const commandsMode = q.startsWith('>')
  const text = commandsMode ? q.slice(1).trim() : q.trim()
  const planner = usePlannerSearch(open && !commandsMode && !!text)
  const searched = useSettled(commandsMode ? '' : text)
  const hits = useMemo(() => (searched ? searchAll(data, searched, planner) : []), [data, searched, planner])
  const resultRows = (found: Hit[]) =>
    groupHits(found).flatMap((g) =>
      g.hits.slice(0, 6).map((h): Row => ({ key: `${h.kind}-${h.key}`, title: h.title, context: h.snippet ?? h.context, group: HIT_LABEL[g.kind], subjectId: h.subjectId, run: () => navigate(h.to) })),
    )

  const commands = useMemo<Command[]>(() => {
    const go = (to: string) => () => navigate(to)
    const timer = data.timer
    const list: Command[] = [
      { id: 'log', title: 'Log study time', group: 'Create', icon: Clock, keywords: 'manual session time entry', run: () => layout.openQuick('log') },
      { id: 'resource', title: 'Add a resource', group: 'Create', icon: BookPlus, keywords: 'lecture video book pdf notes reading question set', run: go('/classroom?view=library&new=1') },
      { id: 'playlist', title: 'Add a playlist', group: 'Create', icon: ListVideo, keywords: 'youtube videos lectures', run: go('/classroom?view=playlists&new=1&type=playlist') },
      { id: 'subject', title: 'New subject', group: 'Create', icon: FolderPlus, keywords: 'course', run: go('/subjects?new=1') },
      { id: 'question', title: 'Add a question', group: 'Create', icon: FileQuestionMark, keywords: 'question bank', run: go('/questions?new=1') },
    ]
    if (!timer) list.push({ id: 'timer-start', title: 'Start a study timer', group: 'Study timer', icon: Timer, shortcut: 'Alt T', run: () => { primeSound(); startFromChoice(); toast('Timer started', 'info') } })
    else {
      if (timer.runningSince) list.push({ id: 'timer-pause', title: 'Pause the timer', group: 'Study timer', icon: Pause, shortcut: 'Alt T', run: pauseTimer })
      else list.push({ id: 'timer-resume', title: 'Resume the timer', group: 'Study timer', icon: Play, shortcut: 'Alt T', run: resumeTimer })
      list.push({ id: 'timer-finish', title: onBreak(timer) ? 'Stop the break' : 'Finish the study session', group: 'Study timer', icon: Square, keywords: 'stop record', run: () => window.dispatchEvent(new Event(FINISH_SESSION_EVENT)) })
    }
    list.push({ id: 'rescue', title: 'Exam rescue plan', group: 'Go to', icon: Timer, keywords: 'short of time revise what to skip marks units test', run: go('/rescue') })
    list.push({ id: 'welcome', title: 'Open the welcome page', group: 'Go to', icon: ArrowRight, keywords: 'landing home intro about', run: go('/welcome') })
    for (const n of NAV) list.push({ id: `nav-${n.to}`, title: `Go to ${n.label}`, group: 'Go to', icon: n.icon, keywords: n.desc, shortcut: `G ${n.key === ',' ? ',' : n.key.toUpperCase()}`, run: go(n.to) })
    list.push(
      { id: 'backup', title: 'Download a backup (JSON)', group: 'General', icon: Download, keywords: 'export save', run: async () => {
        const r = await saveTextFile(`courseflow-backup-${todayKey()}.json`, JSON.stringify(exportBackup(), null, 2))
        if (r === 'saved') setPrefs({ lastBackupAt: new Date().toISOString() })
        toast(r === 'saved' ? 'Backup downloaded' : 'The download did not go through', r === 'saved' ? 'success' : 'error')
      } },
      { id: 'csv', title: 'Export as CSV', group: 'General', icon: FileSpreadsheet, keywords: 'spreadsheet export analytics sessions', run: go('/settings#export') },
      { id: 'focus', title: layout.focus ? 'Leave focus mode' : 'Focus mode', group: 'General', icon: Maximize2, keywords: 'distraction hide sidebar', run: () => layout.setFocus(!layout.focus) },
      { id: 'keys', title: 'Keyboard shortcuts', group: 'General', icon: Keyboard, shortcut: '?', keywords: 'help keys', run: layout.openHelp },
    )
    return list
  }, [data, layout, navigate, toast])

  const rows = useMemo<Row[]>(() => {
    if (commandsMode) {
      const words = norm(text).split(' ').filter(Boolean)
      return commands
        .filter((c) => !words.length || words.every((w) => norm(`${c.title} ${c.group} ${c.keywords ?? ''}`).includes(w)))
        .map((c) => ({ key: c.id, title: c.title, group: c.group, icon: c.icon, shortcut: c.shortcut, run: c.run }))
    }
    const to = (path: string) => () => navigate(path)
    if (!text) {
      const idx = buildIndex(data.syllabi)
      const recent = Object.entries(data.progress)
        .filter(([id, p]) => p.lastOpened && idx.byTopic.has(id))
        .sort((a, b) => (b[1].lastOpened ?? '').localeCompare(a[1].lastOpened ?? ''))
        .slice(0, 5)
        .map(([id]): Row => {
          const e = idx.byTopic.get(id)!
          return { key: `r-${id}`, title: topicLabel(e.topic), context: e.unit.label, group: 'Recently opened', subjectId: e.subjectId, run: to(`/topics/${encodeURIComponent(id)}`) }
        })
      const nav = NAV.map((n): Row => ({ key: `nav-${n.to}`, title: n.label, context: n.desc, group: 'Go to', icon: n.icon, run: to(n.to) }))
      return [...recent, ...nav]
    }
    return resultRows(hits)
  }, [commandsMode, text, data, commands, navigate, hits])

  const current = commandsMode || searched === text
  const total = hits.length
  const showAll = !commandsMode && !!text
  const count = rows.length + (showAll ? 1 : 0)

  useEffect(() => setActive(0), [q])
  useEffect(() => {
    list.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [active])

  const choose = (i: number) => {
    // Typed faster than the results followed: act on what was typed.
    const now = current ? rows : resultRows(searchAll(data, text, planner))
    if (i < now.length) {
      const r = now[i]
      onClose()
      // Let the dialog close before the action opens another one.
      requestAnimationFrame(() => r.run())
    } else if (showAll) {
      onClose()
      navigate(`/search?q=${encodeURIComponent(text)}`)
    }
  }

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActive((a) => (count ? (a + 1) % count : 0))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActive((a) => (count ? (a - 1 + count) % count : 0))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(active)
    } else if (e.key === 'Backspace' && q === '>' && mode === 'commands') {
      // Backspace on the bare ">" goes back to search, as in the editor.
      e.preventDefault()
      setQ('')
    }
  }

  let lastGroup = ''
  const inside = useHeld(open, open && (
    <div onKeyDown={onKey}>
      <div className="p-2">
        <div className="flex h-9 items-center gap-2 rounded-md border border-accent-500/70 bg-zinc-950 px-2.5 ring-1 ring-accent-500/30">
          {commandsMode ? <ChevronRight size={15} className="shrink-0 text-zinc-400" /> : <Search size={15} className="shrink-0 text-zinc-400" />}
          <input
            ref={input}
            value={commandsMode ? q.slice(1) : q}
            onChange={(e) => setQ(commandsMode ? `>${e.target.value}` : e.target.value)}
            placeholder={commandsMode ? 'Type a quick action' : 'Search subjects, topics, resources, plans and tasks, or type > for quick actions'}
            className="h-full w-full bg-transparent text-[13.5px] outline-none placeholder:text-zinc-500 focus-visible:outline-none"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={count ? `pal-${active}` : undefined}
            aria-label={commandsMode ? 'Quick action' : 'Search'}
            autoComplete="off"
            spellCheck={false}
          />
          <kbd className="kbd hidden sm:inline">Esc</kbd>
        </div>
      </div>
      <ul ref={list} id="palette-list" role="listbox" className="max-h-[min(60vh,26rem)] overflow-y-auto px-1 pb-1.5">
        {!rows.length && current && <li className="px-3 py-6 text-center text-[13px] text-zinc-500">{commandsMode ? 'No quick action matches.' : `Nothing matches “${text}”.`}</li>}
        {rows.map((r, i) => {
          const header = r.group !== lastGroup ? r.group : ''
          lastGroup = r.group
          return (
            <li key={r.key} role="presentation">
              {header && <div className="px-2.5 pt-2.5 pb-1 text-[12px] font-medium text-zinc-500">{header}</div>}
              <Option i={i} active={i === active} onHover={() => setActive(i)} onChoose={() => choose(i)}
                icon={r.icon ? <r.icon size={14} className="text-zinc-400" /> : <ArrowRight size={14} className="text-zinc-500" />}>
                <span className="min-w-0 flex-1 truncate">
                  <span className="text-zinc-100">{r.title}</span>
                  {r.context && <span className="ml-2 text-[12px] text-zinc-500">{r.context}</span>}
                </span>
                {r.shortcut && <kbd className="kbd shrink-0">{r.shortcut}</kbd>}
                {i === active && !r.shortcut && <CornerDownLeft size={13} className="shrink-0 text-zinc-500" />}
              </Option>
            </li>
          )
        })}
        {showAll && (
          <li role="presentation" className="mt-1 border-t border-zinc-800 pt-1">
            <Option i={rows.length} active={active === rows.length} onHover={() => setActive(rows.length)} onChoose={() => choose(rows.length)} icon={<FileText size={14} className="text-zinc-400" />}>
              <span className="flex-1 text-zinc-300">{current ? `See all ${total} result${total === 1 ? '' : 's'}` : 'See all results'} for “{text}”</span>
            </Option>
          </li>
        )}
      </ul>
      <div className="flex items-center gap-3 border-t border-zinc-800 px-3 py-1.5 text-[12px] text-zinc-500">
        <span><kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd> to move</span>
        <span><kbd className="kbd">Enter</kbd> to open</span>
        <span className="ml-auto">{commandsMode ? <>Delete the <kbd className="kbd">&gt;</kbd> to search</> : <><kbd className="kbd">{MOD} Shift P</kbd> quick actions</>}</span>
      </div>
    </div>
  ))
  return (
    <dialog
      ref={ref}
      aria-label={commandsMode ? 'Quick actions' : 'Search'}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => e.target === ref.current && onClose()}
      className="mx-auto mt-[9vh] mb-auto w-[calc(100%-1.5rem)] max-w-[640px] overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900 p-0 text-zinc-100 shadow-[0_16px_48px_rgb(1_4_9/0.8)] backdrop:bg-black/40"
    >
      {inside}
    </dialog>
  )
}

function Option({ i, active, onHover, onChoose, icon, children }: { i: number; active: boolean; onHover: () => void; onChoose: () => void; icon: ReactNode; children: ReactNode }) {
  return (
    <button
      type="button"
      id={`pal-${i}`}
      data-i={i}
      role="option"
      aria-selected={active}
      onMouseMove={onHover}
      onClick={onChoose}
      className={`flex h-8 w-full items-center gap-2.5 rounded px-2.5 text-left text-[13px] ${active ? 'bg-accent-600/25 outline outline-1 -outline-offset-1 outline-accent-500/50' : 'hover:bg-white/[0.04]'}`}
    >
      <span className="flex w-4 shrink-0 justify-center">{icon}</span>
      {children}
    </button>
  )
}

