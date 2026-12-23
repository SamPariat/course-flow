import { useMemo, useState } from 'react'
import { CalendarArrowUp, CalendarMinus, Check, ChevronLeft, ChevronRight, Clock, Gauge, RefreshCw, Ruler, Trash2, X } from 'lucide-react'
import type { ReviewSuggestion, StudyPlan, SuggestionKind, WeeklyReview, WeekStats } from '../../types/models'
import { useAppData } from '../../store/store'
import { applySuggestion, defaultReviewWeek, deleteReview, dismissKindPace, dismissTopicEstimate, draftReview, planWeeks, saveReview, setSuggestionStatus, stillApplicable } from '../../store/reviewActions'
import { subjectById } from '../../data/subjects'
import { addDays, fmtDay, fmtWeekday, todayKey } from '../../lib/dates'
import { fmtH } from '../../lib/duration'
import { Button, IconButton } from '../ui/Button'
import { useConfirm } from '../ui/Dialog'
import { useToast } from '../ui/Toast'
import { Badge, EmptyState, Select, Stat } from '../ui/Primitives'

const ICON: Record<SuggestionKind, typeof Clock> = {
  'move-incomplete': CalendarArrowUp,
  'add-time': Clock,
  'lighten-day': CalendarMinus,
  'topic-estimate': Ruler,
  'kind-pace': Gauge,
}
const weekLabel = (ws: string) => `${fmtDay(ws)} – ${fmtDay(addDays(ws, 6))}`
const pctOf = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)

/**
 * The weekly review: how a week went against its plan, what stands out, and suggested changes that only happen
 * when you apply them. Each reviewed week is saved, with what was applied or dismissed, in the review history.
 */
export function ReviewTab({ plan }: { plan: StudyPlan }) {
  const data = useAppData()
  const toast = useToast()
  const confirm = useConfirm()
  const today = todayKey()
  const weeks = useMemo(() => planWeeks(plan, today), [plan, today])
  const [ws, setWs] = useState(() => defaultReviewWeek(plan, today))
  const saved = data.reviews.find((r) => r.planId === plan.id && r.weekStart === ws)
  const draft = useMemo(() => (saved ? undefined : draftReview(plan, ws, today)), [saved, plan, ws, today, data])
  const history = data.reviews.filter((r) => r.planId === plan.id).sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1))

  if (plan.status === 'draft') return <EmptyState compact title="Reviews start once the plan is active">Activate the draft to start the schedule.</EmptyState>

  const view = saved ?? draft!
  const i = weeks.indexOf(ws)

  const apply = async (sg: ReviewSuggestion) => {
    if (sg.kind === 'lighten-day' || sg.kind === 'add-time') {
      const ok = await confirm({ title: 'Change the plan’s availability?', message: 'The plan’s study time per weekday changes and the remaining work is re-planned from today. Completed work, pinned tasks and your study history are kept.', confirmLabel: 'Apply and re-plan' })
      if (!ok) return
    }
    if (saved) {
      applySuggestion(plan, sg, ws, today)
      setSuggestionStatus(saved.id, sg.id, 'applied')
    } else {
      // Save the review as it was before the change, then apply.
      saveReview(plan, ws, { ...draft!, suggestions: draft!.suggestions.map((x) => (x.id === sg.id ? { ...x, status: 'applied' } : x)) })
      applySuggestion(plan, sg, ws, today)
    }
    toast(sg.kind === 'move-incomplete' ? 'Unfinished tasks moved' : sg.kind === 'topic-estimate' ? 'Estimate updated; the earlier one is kept in its history' : sg.kind === 'kind-pace' ? 'Planning pace updated' : 'Availability changed and the plan re-planned')
  }
  const dismiss = (sg: ReviewSuggestion) => {
    if (sg.kind === 'topic-estimate') dismissTopicEstimate(sg.data.topicId as string, sg.data.samples as number)
    if (sg.kind === 'kind-pace') dismissKindPace(sg.data.kind as never, sg.data.samples as number)
    if (saved) setSuggestionStatus(saved.id, sg.id, 'dismissed')
    else saveReview(plan, ws, { ...draft!, suggestions: draft!.suggestions.map((x) => (x.id === sg.id ? { ...x, status: 'dismissed' } : x)) })
  }
  const save = () => {
    saveReview(plan, ws, draft!)
    toast('Review saved')
  }
  const update = () => {
    saveReview(plan, ws, draftReview(plan, ws, today))
    toast('Review updated with the latest figures')
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <IconButton size="sm" label="Earlier week" disabled={i === -1 || i >= weeks.length - 1} onClick={() => setWs(weeks[i + 1])}><ChevronLeft size={15} /></IconButton>
        <IconButton size="sm" label="Later week" disabled={i <= 0} onClick={() => setWs(weeks[i - 1])}><ChevronRight size={15} /></IconButton>
        <Select aria-label="Week to review" className="w-auto" value={ws} onChange={(e) => setWs(e.target.value)}>
          {(weeks.includes(ws) ? weeks : [ws, ...weeks]).map((w) => (
            <option key={w} value={w}>Week of {weekLabel(w)}{data.reviews.some((r) => r.planId === plan.id && r.weekStart === w) ? ' (reviewed)' : ''}</option>
          ))}
        </Select>
        <div className="ml-auto flex items-center gap-2">
          {saved ? (
            <>
              <span className="text-[12px] text-zinc-500">Saved {fmtDay(saved.createdAt.slice(0, 10))}</span>
              <Button size="sm" icon={<RefreshCw size={13} />} onClick={update}>Update review</Button>
            </>
          ) : (
            <>
              <span className="text-[12px] text-zinc-500">Not saved yet</span>
              <Button size="sm" variant="primary" onClick={save}>Save review</Button>
            </>
          )}
        </div>
      </div>

      <WeekKpis stats={view.stats} ws={ws} today={today} />

      <div className="grid gap-3 lg:grid-cols-2">
        <section className="card">
          <h3 className="section-title border-b border-zinc-800 px-3 py-2">What happened</h3>
          <ul className="space-y-1.5 p-3 text-[13px] text-zinc-300">
            {view.findings.map((f, n) => <li key={n} className="flex gap-2"><span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-zinc-500" />{f}</li>)}
          </ul>
        </section>
        <section className="card">
          <h3 className="section-title border-b border-zinc-800 px-3 py-2">Suggested changes</h3>
          <div className="divide-y divide-zinc-800">
            {view.suggestions.length === 0 && <p className="p-3 text-[13px] text-zinc-500">No changes suggested for this week.</p>}
            {view.suggestions.map((sg) => (
              <SuggestionRow key={sg.id} sg={sg} applicable={stillApplicable(plan, sg)} active={plan.status === 'active' || sg.kind === 'topic-estimate' || sg.kind === 'kind-pace'} onApply={() => apply(sg)} onDismiss={() => dismiss(sg)} />
            ))}
          </div>
          <p className="hint border-t border-zinc-800 px-3 py-2">Nothing changes until you apply a suggestion.</p>
        </section>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <DayTable stats={view.stats} ws={ws} today={today} />
        <SubjectTable stats={view.stats} />
      </div>

      <ReviewHistory list={history} current={ws} onOpen={setWs} onDelete={async (r) => {
        if (await confirm({ title: `Delete the review of ${weekLabel(r.weekStart)}?`, message: 'Only the saved review is deleted. Changes you applied from it stay.', confirmLabel: 'Delete review', danger: true })) {
          deleteReview(r.id)
          toast('Review deleted')
        }
      }} />
    </div>
  )
}

function WeekKpis({ stats, ws, today }: { stats: WeekStats; ws: string; today: string }) {
  const missed = Object.entries(stats.byDay).filter(([d, v]) => d < today && v.capacityMin > 0 && v.plannedMin > 0 && v.doneMin === 0 && v.actualMin === 0).length
  const ongoing = addDays(ws, 6) >= today
  return (
    <div className="card grid grid-cols-2 gap-4 p-3 sm:grid-cols-3 lg:grid-cols-5">
      <Stat label="Planned workload" value={fmtH(stats.plannedMin)} hint={`${stats.plannedTasks} tasks`} />
      <Stat label="Workload done" value={fmtH(stats.doneMin)} hint={stats.plannedMin ? `${pctOf(stats.doneMin, stats.plannedMin)}% of planned` : 'Nothing planned'} />
      <Stat label="Study time" value={fmtH(stats.actualMin)} hint="Timed or entered by hand" />
      <Stat label="Tasks completed" value={stats.doneTasks} hint={stats.incompleteTasks ? `${stats.incompleteTasks} unfinished` : ongoing ? 'Week in progress' : 'None left unfinished'} />
      <Stat label="Days without work" value={missed} hint="Planned days, nothing recorded" />
    </div>
  )
}

function SuggestionRow({ sg, applicable, active, onApply, onDismiss }: { sg: ReviewSuggestion; applicable: boolean; active: boolean; onApply: () => void; onDismiss: () => void }) {
  const Icon = ICON[sg.kind]
  return (
    <div className="flex gap-2.5 p-3">
      <Icon size={15} className="mt-0.5 shrink-0 text-zinc-500" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className={`text-[13px] ${sg.status === 'open' ? 'text-zinc-200' : 'text-zinc-500'}`}>{sg.text}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {sg.status === 'applied' && <Badge tone="green"><Check size={11} className="mr-1" />Applied</Badge>}
          {sg.status === 'dismissed' && <Badge>Dismissed</Badge>}
          {sg.status === 'open' && !applicable && <Badge>No longer applies</Badge>}
          {sg.status === 'open' && applicable && (
            <>
              <Button size="sm" variant="primary" disabled={!active} onClick={onApply} title={active ? undefined : 'Resume the plan to change its schedule'}>Apply</Button>
              <Button size="sm" variant="ghost" icon={<X size={13} />} onClick={onDismiss}>Dismiss</Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function DayTable({ stats, ws, today }: { stats: WeekStats; ws: string; today: string }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i))
  return (
    <section className="card overflow-x-auto">
      <h3 className="section-title border-b border-zinc-800 px-3 py-2">By day</h3>
      <table className="table-compact w-full min-w-[420px]">
        <thead><tr><th>Day</th><th className="text-right">Available</th><th className="text-right">Planned</th><th className="text-right">Done</th><th className="text-right">Study time</th><th /></tr></thead>
        <tbody>
          {days.map((d) => {
            const v = stats.byDay[d] ?? { plannedMin: 0, doneMin: 0, actualMin: 0, capacityMin: 0 }
            const over = v.plannedMin > v.capacityMin
            const missed = d < today && v.capacityMin > 0 && v.plannedMin > 0 && v.doneMin === 0 && v.actualMin === 0
            return (
              <tr key={d} className={d === today ? 'bg-zinc-900' : ''}>
                <td className="whitespace-nowrap text-zinc-300">{fmtWeekday(d)} {fmtDay(d)}</td>
                <td className="num text-right text-zinc-500">{v.capacityMin ? fmtH(v.capacityMin) : 'Off'}</td>
                <td className="num text-right">{v.plannedMin ? fmtH(v.plannedMin) : '–'}</td>
                <td className="num text-right">{v.doneMin ? fmtH(v.doneMin) : '–'}</td>
                <td className="num text-right">{v.actualMin ? fmtH(v.actualMin) : '–'}</td>
                <td className="whitespace-nowrap text-right text-[12px]">
                  {over && <span className="text-[var(--st-serious)]">Over</span>}
                  {missed && <span className="ml-2 text-[var(--st-warn)]">Missed</span>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

function SubjectTable({ stats }: { stats: WeekStats }) {
  const rows = Object.entries(stats.bySubject).sort((a, b) => b[1].plannedMin - a[1].plannedMin)
  return (
    <section className="card overflow-x-auto">
      <h3 className="section-title border-b border-zinc-800 px-3 py-2">By subject</h3>
      {rows.length === 0 ? <p className="p-3 text-[13px] text-zinc-500">Nothing planned or recorded this week.</p> : (
        <table className="table-compact w-full min-w-[380px]">
          <thead><tr><th>Subject</th><th className="text-right">Planned</th><th className="text-right">Done</th><th className="text-right">%</th><th className="text-right">Study time</th></tr></thead>
          <tbody>
            {rows.map(([sid, v]) => (
              <tr key={sid}>
                <td className="text-zinc-300"><span className="inline-flex items-center gap-2">{subjectById(sid)?.name ?? 'No subject'}</span></td>
                <td className="num text-right">{fmtH(v.plannedMin)}</td>
                <td className="num text-right">{fmtH(v.doneMin)}</td>
                <td className="num text-right text-zinc-400">{v.plannedMin ? `${pctOf(v.doneMin, v.plannedMin)}%` : '–'}</td>
                <td className="num text-right">{fmtH(v.actualMin)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

function ReviewHistory({ list, current, onOpen, onDelete }: { list: WeeklyReview[]; current: string; onOpen: (ws: string) => void; onDelete: (r: WeeklyReview) => void }) {
  return (
    <section className="card overflow-x-auto">
      <h3 className="section-title border-b border-zinc-800 px-3 py-2">Review history</h3>
      {list.length === 0 ? <p className="p-3 text-[13px] text-zinc-500">No saved reviews yet. Saving a review, or applying or dismissing a suggestion, adds it here.</p> : (
        <table className="table-compact w-full min-w-[560px]">
          <thead><tr><th>Week</th><th className="text-right">Done of planned</th><th className="text-right">Study time</th><th>Suggestions</th><th>Saved</th><th /></tr></thead>
          <tbody>
            {list.map((r) => {
              const n = (s: ReviewSuggestion['status']) => r.suggestions.filter((x) => x.status === s).length
              return (
                <tr key={r.id} className={r.weekStart === current ? 'bg-zinc-900' : ''}>
                  <td><button className="text-left text-zinc-200 hover:text-accent-300 hover:underline" onClick={() => onOpen(r.weekStart)}>{weekLabel(r.weekStart)}</button></td>
                  <td className="num text-right">{fmtH(r.stats.doneMin)} / {fmtH(r.stats.plannedMin)} <span className="text-zinc-500">({pctOf(r.stats.doneMin, r.stats.plannedMin)}%)</span></td>
                  <td className="num text-right">{fmtH(r.stats.actualMin)}</td>
                  <td className="text-[12px] text-zinc-400">{r.suggestions.length ? `${n('applied')} applied, ${n('dismissed')} dismissed${n('open') ? `, ${n('open')} open` : ''}` : 'None'}</td>
                  <td className="text-[12px] whitespace-nowrap text-zinc-500">{fmtDay(r.createdAt.slice(0, 10))}</td>
                  <td className="text-right"><IconButton size="sm" label={`Delete the review of ${weekLabel(r.weekStart)}`} onClick={() => onDelete(r)}><Trash2 size={13} /></IconButton></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
    </section>
  )
}
