import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarArrowUp, Clock, MoreHorizontal, Play, Repeat } from 'lucide-react'
import type { PlanTask } from '../../types/models'
import { completeTask, deleteTask, skipTask, uncompleteTask, unskipTask } from '../../store/planActions'
import { onBreak, startTimer, useTimer } from '../../store/timer'
import { KIND_ONE } from '../../lib/workload'
import { fmtH } from '../../lib/duration'
import { fmtDay } from '../../lib/dates'
import { IconButton } from '../ui/Button'
import { useToast } from '../ui/Toast'
import { useConfirm } from '../ui/Dialog'
import { AddTaskDialog, EstimateDialog, LogTimeDialog, MoveDialog, ProgressDialog } from './TaskDialogs'

/** A scheduled activity: tick it off, record part of it, time it, move it, change its duration. */
export function TaskRow({ t, showDate, compact, actualMin }: { t: PlanTask; showDate?: boolean; compact?: boolean; actualMin?: number }) {
  const toast = useToast()
  const confirm = useConfirm()
  const { timer } = useTimer()
  const [menu, setMenu] = useState(false)
  const [dlg, setDlg] = useState<'progress' | 'move' | 'estimate' | 'log' | 'edit' | null>(null)
  const done = t.status === 'done'
  const skipped = t.status === 'skipped'
  const running = timer?.taskId === t.id
  const pct = t.estimateMin ? Math.round((t.doneMin / t.estimateMin) * 100) : 0
  const toggle = () => {
    if (done) uncompleteTask(t.id)
    else {
      completeTask(t.id)
      toast(`Done: ${fmtH(t.estimateMin)} of work`)
    }
  }
  return (
    <li className={`group relative flex items-start gap-2 px-2 py-1.5 ${skipped ? 'opacity-50' : ''} ${running ? 'bg-accent-600/10' : 'hover:bg-white/[0.025]'}`}>
      <input type="checkbox" className="mt-[3px] h-3.5 w-3.5 shrink-0 accent-accent-500" checked={done} onChange={toggle} disabled={skipped} aria-label={`${done ? 'Mark not done' : 'Mark done'}: ${t.title}`} />
      <div className="-mt-px min-w-0 flex-1">
        <div className={`flex flex-wrap items-baseline gap-x-2 text-[13px] ${done ? 'text-zinc-500 line-through decoration-zinc-600' : 'text-zinc-100'}`}>
          {t.topicId ? (
            <Link to={`/topics/${t.topicId}`} className="hover:underline">{t.title}</Link>
          ) : t.itemKey?.startsWith('bq:') ? (
            <Link to={`/questions?section=${encodeURIComponent(t.itemKey.slice(3).replace(/~$/, ''))}`} className="hover:underline" title="Open these questions in your bank, in book order">{t.title}</Link>
          ) : (
            <span>{t.title}</span>
          )}
          {t.kind === 'revision' && <Repeat size={11} className="self-center text-marigold-400" aria-label="Revision" />}
          {compact && t.part && <span className="text-[12px] text-zinc-500" title={`Session ${t.part[0]} of ${t.part[1]} for this item`}>{t.part[0]}/{t.part[1]}</span>}
        </div>
        {!compact && (
          <div className="flex flex-wrap items-center gap-x-2 text-[12px] text-zinc-500">
            <span>{KIND_ONE[t.kind]}{t.part ? ` ${t.part[0]}/${t.part[1]}` : ''}</span>
            {t.detail && <span className="max-w-[28rem] truncate text-zinc-400">{t.detail}</span>}
            {showDate && <span>{fmtDay(t.date)}</span>}
            {t.moves?.length ? <span className="inline-flex items-center gap-0.5" title={t.moves.map((m) => `${fmtDay(m.from)} → ${fmtDay(m.to)}${m.why ? ` (${m.why})` : ''}`).join('\n')}><CalendarArrowUp size={11} /> moved from {fmtDay(t.moves[0].from)}</span> : null}
            {t.status === 'partial' && <span className="text-warn">{pct}% done</span>}
            {actualMin ? <span className="inline-flex items-center gap-0.5"><Clock size={10} /> {fmtH(actualMin)} studied</span> : null}
            {skipped && <span>skipped</span>}
            {t.manual && <span>added by you</span>}
            {t.doneElsewhere && t.status === 'done' && <span title="Ticked where you completed it: its topic, lecture, resource or questions">done elsewhere in the app</span>}
          </div>
        )}
      </div>
      <span className="num mt-px shrink-0 text-[12.5px] text-zinc-400">{fmtH(t.estimateMin)}</span>
      <div className="flex shrink-0 items-center">
        {!done && !skipped && (
          <IconButton size="sm" label={running ? 'Timer running' : 'Start timer'} active={running} disabled={!!timer && !running && !onBreak(timer)}
            onClick={() => {
              if (startTimer({ planId: t.planId, taskId: t.id, subjectId: t.subjectId, topicId: t.topicId, label: t.title })) toast('Timer started', 'info')
            }}>
            <Play size={12} />
          </IconButton>
        )}
        <div className="relative">
          <IconButton size="sm" label="More actions" aria-expanded={menu} onClick={() => setMenu((v) => !v)}><MoreHorizontal size={14} /></IconButton>
          {menu && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setMenu(false)} />
              <ul role="menu" className="absolute right-0 z-40 mt-1 w-48 rounded-md border border-zinc-700 bg-zinc-900 py-1 text-[13px] shadow-[0_8px_24px_rgb(1_4_9/0.75)]" onClick={() => setMenu(false)}>
                {!skipped && <li><button role="menuitem" className="w-full px-3 py-1 text-left hover:bg-accent-600/20" onClick={() => setDlg('progress')}>Record progress…</button></li>}
                <li><button role="menuitem" className="w-full px-3 py-1 text-left hover:bg-accent-600/20" onClick={() => setDlg('log')}>Log time…</button></li>
                {!done && <li><button role="menuitem" className="w-full px-3 py-1 text-left hover:bg-accent-600/20" onClick={() => setDlg('move')}>Move to another day…</button></li>}
                {!done && <li><button role="menuitem" className="w-full px-3 py-1 text-left hover:bg-accent-600/20" onClick={() => setDlg('estimate')}>Change duration…</button></li>}
                {!done && !t.manual && (skipped
                  ? <li><button role="menuitem" className="w-full px-3 py-1 text-left hover:bg-accent-600/20" onClick={() => unskipTask(t.id)}>Restore</button></li>
                  : <li><button role="menuitem" className="w-full px-3 py-1 text-left hover:bg-accent-600/20" onClick={() => { skipTask(t.id); toast('Skipped. Re-planning can schedule it again.', 'info') }}>Skip</button></li>)}
                {t.manual && <li><button role="menuitem" className="w-full px-3 py-1 text-left hover:bg-accent-600/20" onClick={() => setDlg('edit')}>Edit…</button></li>}
                {t.manual && <li><button role="menuitem" className="w-full px-3 py-1 text-left text-bad hover:bg-bad/20" onClick={async () => { if (await confirm({ title: 'Delete this activity?', message: t.title, confirmLabel: 'Delete', danger: true })) deleteTask(t.id) }}>Delete</button></li>}
              </ul>
            </>
          )}
        </div>
      </div>
      <ProgressDialog task={t} open={dlg === 'progress'} onClose={() => setDlg(null)} />
      <MoveDialog task={t} open={dlg === 'move'} onClose={() => setDlg(null)} />
      <EstimateDialog task={t} open={dlg === 'estimate'} onClose={() => setDlg(null)} />
      <LogTimeDialog task={t} open={dlg === 'log'} onClose={() => setDlg(null)} />
      {t.manual && <AddTaskDialog task={t} date={t.date} open={dlg === 'edit'} onClose={() => setDlg(null)} />}
    </li>
  )
}
