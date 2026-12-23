import { OldPlannerNote } from '../components/planner/OldPlannerNote'
import { useMemo, useState, type ReactElement } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Archive, ArchiveRestore, CalendarClock, CalendarDays, CircleCheck, Copy, Flag, ChevronDown, Pause, Play, Plus, RotateCcw, Settings2, Trash2, TriangleAlert, TreePalm,
} from 'lucide-react'
import type { PlanStatus, StudyPlan } from '../types/models'
import { useAppData } from '../store/store'
import { activateDraft, archivePlan, deletePlan, unarchivePlan } from '../store/planActions'
import { livePlans, openPause, overdueTasks, performance, PERFORMANCE_LABEL, planDay, planTotals } from '../lib/planStats'
import { fmtDay, todayKey } from '../lib/dates'
import { fmtH } from '../lib/duration'
import { Button, ButtonLink } from '../components/ui/Button'
import { Badge, EmptyState, PageHeader, ProgressBar, Select, Tabs } from '../components/ui/Primitives'
import { useConfirm } from '../components/ui/Dialog'
import { useToast } from '../components/ui/Toast'
import { DayView, WeekView } from '../components/planner/DayWeek'
import { MonthView, Roadmap } from '../components/planner/MonthRoadmap'
import { ReviewTab } from '../components/planner/ReviewTab'
import { HistoryTab } from '../components/planner/HistoryTab'
import { PERF_TONE, STATUS_BADGE } from '../components/planner/planUi'
import { BreaksDialog, DeadlineDialog, DuplicateDialog, MissedDialog, PauseDialog, PlanSettingsDialog, ResetDialog, ResumeDialog } from '../components/planner/PlanDialogs'

type Tab = 'day' | 'week' | 'month' | 'roadmap' | 'review' | 'history'
const STATUS_ORDER: PlanStatus[] = ['active', 'paused', 'draft', 'completed', 'archived']
const STATUS_LABEL: Record<PlanStatus, string> = { active: 'Active', paused: 'Paused', draft: 'Drafts', completed: 'Completed', archived: 'Archived' }

function PlanList({ plans, selected }: { plans: StudyPlan[]; selected?: string }) {
  const data = useAppData()
  const outside = data.planTasks.filter((t) => !t.planId && t.status !== 'done').length
  return (
    <nav aria-label="Study plans" className="hidden lg:block">
      <ButtonLink to="/planner/new" variant="primary" size="sm" icon={<Plus size={13} />} className="mb-2 w-full">New plan</ButtonLink>
      {STATUS_ORDER.filter((s) => plans.some((p) => p.status === s)).map((s) => (
        <div key={s} className="mb-2">
          <div className="px-2 py-1 text-[12px] font-medium text-zinc-500">{STATUS_LABEL[s]}</div>
          <ul>
            {plans.filter((p) => p.status === s).map((p) => {
              const t = planTotals(p, data.planTasks)
              return (
                <li key={p.id}>
                  <Link to={`/planner/${p.id}`} className={`relative block rounded-sm px-2 py-1 ${selected === p.id ? 'bg-white/[0.07] text-zinc-50 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-accent-500' : 'text-zinc-300 hover:bg-white/[0.04]'}`}>
                    <span className="block truncate text-[13px]">{p.name}</span>
                    <span className="num block text-[12px] text-zinc-500">{p.status === 'draft' ? 'not scheduled' : `${t.pct}% of ${fmtH(t.totalMin)}`}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
      <Link to="/planner/outside" className={`mt-2 block rounded-sm px-2 py-1 text-[13px] ${selected === 'outside' ? 'bg-white/[0.07] text-zinc-50' : 'text-zinc-400 hover:bg-white/[0.04]'}`}>
        Tasks outside plans {outside > 0 && <span className="num text-zinc-500">({outside})</span>}
      </Link>
    </nav>
  )
}

function PlanHeader({ plan, onDialog }: { plan: StudyPlan; onDialog: (d: Dialog) => void }) {
  const data = useAppData()
  const navigate = useNavigate()
  const confirm = useConfirm()
  const toast = useToast()
  const [more, setMore] = useState(false)
  const totals = planTotals(plan, data.planTasks)
  const perf = performance(plan, data.planTasks)
  const d = planDay(plan)
  const badge = STATUS_BADGE[plan.status]
  const remove = async () => {
    if (await confirm({ title: `Delete ${plan.name}?`, message: 'Its schedule, versions and reviews are deleted. Your study sessions stay in your history, and subjects, topics and resources are not touched.', confirmLabel: 'Delete plan', danger: true })) {
      deletePlan(plan.id)
      toast('Plan deleted')
      navigate('/planner')
    }
  }
  const live = plan.status === 'active' || plan.status === 'paused'
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
        <h1 className="page-title min-w-0">{plan.name}</h1>
        <Badge tone={badge.tone} className="mt-1">{badge.label}</Badge>
        {plan.versions.length > 1 && <Badge className="mt-1">Version {plan.versions.find((v) => v.id === plan.versionId)?.n}</Badge>}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-zinc-400">
        <span>{fmtDay(plan.currentStart)} to {fmtDay(plan.currentEnd)}{plan.status !== 'draft' && d.day > 0 && d.day <= d.of ? `, day ${d.day} of ${d.of}` : `, ${d.of} days`}</span>
        {plan.originalEnd !== plan.currentEnd && <span>Original deadline {fmtDay(plan.originalEnd)}</span>}
        {plan.status !== 'draft' && perf.projectedEnd && <span>Expected completion <span className={perf.projectedEnd > plan.currentEnd ? 'text-bad' : 'text-zinc-200'}>{fmtDay(perf.projectedEnd)}</span></span>}
        {plan.status !== 'draft' && <span className={PERF_TONE[perf.status]}>{PERFORMANCE_LABEL[perf.status]}</span>}
      </div>
      {plan.status !== 'draft' && (
        <div className="flex max-w-xl items-center gap-2">
          <ProgressBar value={totals.pct} label="Plan workload completed" />
          <span className="num shrink-0 text-[12.5px] text-zinc-300">{fmtH(totals.doneMin)} of {fmtH(totals.totalMin)} ({totals.pct}%)</span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-1.5 pt-1">
        {plan.status === 'draft' && (
          <Button size="sm" variant="primary" icon={<Play size={13} />} onClick={async () => {
            if (await confirm({ title: `Generate ${plan.name}?`, message: `Its sessions are added to your calendar from ${fmtDay(plan.currentStart)} to ${fmtDay(plan.currentEnd)}. You can move, edit or delete any of them afterwards.`, confirmLabel: 'Confirm and schedule' })) {
              activateDraft(plan.id); toast('Plan scheduled')
            }
          }}>Generate schedule</Button>
        )}
        {plan.status === 'active' && <Button size="sm" icon={<Pause size={13} />} onClick={() => onDialog('pause')}>Pause</Button>}
        {plan.status === 'paused' && <Button size="sm" variant="primary" icon={<Play size={13} />} onClick={() => onDialog('resume')}>Resume…</Button>}
        <div className="relative">
          <Button size="sm" icon={<Settings2 size={13} />} onKeyDown={(e) => e.key === 'Escape' && setMore(false)} aria-haspopup="menu" aria-expanded={more} onClick={() => setMore((v) => !v)}>
            Change plan <ChevronDown size={13} aria-hidden />
          </Button>
          {more && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setMore(false)} />
              <ul role="menu" aria-label="Change plan" className="absolute z-40 mt-1 w-72 max-w-[calc(100vw-2rem)] rounded-md border border-zinc-700 bg-zinc-900 py-1 text-[13px] shadow-[0_8px_24px_rgb(1_4_9/0.75)]" onClick={() => setMore(false)}>
                {[
                  live && { icon: <TreePalm size={14} />, label: 'Breaks…', hint: 'Days off, such as a trip or exams', run: () => onDialog('breaks') },
                  live && { icon: <Flag size={14} />, label: 'Deadline…', hint: 'Move the finish date', run: () => onDialog('deadline') },
                  { icon: <Settings2 size={14} />, label: 'Settings…', hint: 'Name, subjects, study hours, holidays', run: () => onDialog('settings') },
                  plan.status !== 'draft' && { icon: <RotateCcw size={14} />, label: 'Restart or continue…', hint: 'Start again, or carry on with what is left', run: () => onDialog('reset') },
                  { icon: <Copy size={14} />, label: 'Duplicate…', hint: 'A new plan with the same settings', run: () => onDialog('duplicate') },
                  plan.status === 'archived'
                    ? { icon: <ArchiveRestore size={14} />, label: 'Restore from archive', hint: 'Show it with your plans again', run: () => { unarchivePlan(plan.id); toast('Plan restored') } }
                    : { icon: <Archive size={14} />, label: 'Archive', hint: 'Keep it, but out of the way', run: () => { archivePlan(plan.id); toast('Plan archived') } },
                ]
                  .filter((x): x is { icon: ReactElement; label: string; hint: string; run: () => void } => !!x)
                  .map((x) => (
                    <li key={x.label}>
                      <button role="menuitem" className="flex w-full items-start gap-2.5 px-3 py-1.5 text-left hover:bg-accent-600/20 focus-visible:bg-accent-600/20" onClick={x.run}>
                        <span className="mt-0.5 text-zinc-400">{x.icon}</span>
                        <span>
                          <span className="block text-zinc-100">{x.label}</span>
                          <span className="block text-[12px] text-zinc-500">{x.hint}</span>
                        </span>
                      </button>
                    </li>
                  ))}
              </ul>
            </>
          )}
        </div>
        <Button size="sm" icon={<Trash2 size={13} />} className="text-bad hover:text-accent-200" onClick={remove}>Delete plan</Button>
      </div>
    </div>
  )
}

type Dialog = 'pause' | 'resume' | 'breaks' | 'missed' | 'reset' | 'duplicate' | 'settings' | 'deadline' | null

/** Study Planner: your plans, each with its day, week, month and long-term views, reviews and history. */
export function Planner() {
  const data = useAppData()
  const { planId } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const today = todayKey()
  const [dialog, setDialog] = useState<Dialog>(null)
  const plans = useMemo(() => [...data.plans].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)), [data.plans])
  const fallback = livePlans(data)[0] ?? plans[0]
  const plan = planId && planId !== 'outside' ? plans.find((p) => p.id === planId) : planId === 'outside' ? undefined : fallback
  const tab = (params.get('tab') as Tab) || 'day'
  const date = params.get('date') || today
  const set = (p: Record<string, string | undefined>) => setParams((cur) => { for (const [k, v] of Object.entries(p)) { if (v) cur.set(k, v); else cur.delete(k) } return cur }, { replace: true })
  const openDay = (d: string) => set({ tab: 'day', date: d })

  if (!plans.length && planId !== 'outside') {
    return (
      <div>
        <OldPlannerNote />
        <PageHeader title="Study Planner" description="Plans turn your workload into a day-by-day schedule that fits the time you have." />
        <EmptyState icon={<CalendarDays size={22} />} title="Your planner is empty" action={<><ButtonLink to="/planner/new" variant="primary" icon={<Plus size={14} />}>Create your first study plan</ButtonLink><ButtonLink to="/planner/outside">Add a task to a date</ButtonLink></>}>
          No study plan, no scheduled tasks, no dates. Nothing is scheduled until you create a plan and confirm its preview, or add a task yourself.
        </EmptyState>
      </div>
    )
  }

  const overdue = plan ? overdueTasks(plan, data.planTasks, today) : []
  const pause = plan ? openPause(plan) ?? (plan.status === 'paused' ? [...plan.pauses].reverse().find((p) => !p.resumedOn) : undefined) : undefined

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[200px_minmax(0,1fr)]">
      <PlanList plans={plans} selected={plan?.id ?? (planId === 'outside' ? 'outside' : undefined)} />
      <div className="min-w-0 space-y-3">
        <OldPlannerNote />
        <div className="flex gap-2 lg:hidden">
          <Select aria-label="Plan" value={plan?.id ?? 'outside'} onChange={(e) => navigate(`/planner/${e.target.value}`)} className="flex-1">
            {plans.map((p) => <option key={p.id} value={p.id}>{p.name} ({STATUS_BADGE[p.status].label})</option>)}
            <option value="outside">Tasks outside plans</option>
          </Select>
          <ButtonLink to="/planner/new" variant="primary" icon={<Plus size={13} />}>New</ButtonLink>
        </div>

        {!plan ? (
          <>
            <PageHeader title="Tasks outside plans" description="Activities you added without a plan, and older tasks from before plans existed." />
            <DayView date={date} setDate={(d) => set({ date: d })} />
          </>
        ) : (
          <>
            <PlanHeader plan={plan} onDialog={setDialog} />

            {plan.status === 'draft' && (
              <p className="rounded-md border border-zinc-700 px-3 py-2 text-[13px] text-zinc-300">This plan is a draft: nothing is scheduled yet. Check its settings, then generate the schedule.</p>
            )}
            {plan.status === 'paused' && pause && (
              <div className="hatch flex flex-wrap items-center gap-2 rounded-md border border-zinc-700 px-3 py-2 text-[13px] text-zinc-200">
                <Pause size={14} />
                <span className="flex-1">
                  Paused since {fmtDay(pause.start)}{pause.reason ? ` (${pause.reason})` : ''}.{' '}
                  {pause.end && pause.end < today ? `The pause was set to end on ${fmtDay(pause.end)}; choose how to resume.` : pause.end ? `Set to end ${fmtDay(pause.end)}.` : 'Until you resume it.'}
                  {' '}Nothing becomes overdue meanwhile.
                </span>
                <Button size="sm" variant="primary" onClick={() => setDialog('resume')}>Resume…</Button>
              </div>
            )}
            {overdue.length > 0 && plan.status === 'active' && (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-bad/50 bg-bad/10 px-3 py-2 text-[13px] text-zinc-200">
                <TriangleAlert size={14} className="text-bad" />
                <span className="flex-1">{overdue.length} unfinished tasks from earlier days ({fmtH(overdue.reduce((n, t) => n + t.estimateMin - t.doneMin, 0))}) are still pending.</span>
                <Button size="sm" onClick={() => setDialog('missed')}>Handle missed work</Button>
              </div>
            )}
            {plan.status === 'completed' && (
              <p className="flex items-center gap-2 rounded-md border border-sprout-500/50 bg-sprout-500/10 px-3 py-2 text-[13px] text-zinc-200"><CircleCheck size={14} className="text-ok" /> All the work in this plan is done{plan.completedAt ? ` (${fmtDay(plan.completedAt.slice(0, 10))})` : ''}.</p>
            )}

            {plan.status !== 'draft' && (
              <>
                <Tabs<Tab>
                  value={tab}
                  onChange={(t) => set({ tab: t === 'day' ? undefined : t })}
                  tabs={[
                    { value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' },
                    { value: 'roadmap', label: 'Roadmap' }, { value: 'review', label: 'Weekly review' }, { value: 'history', label: 'History' },
                  ]}
                />
                {tab === 'day' && <DayView plan={plan} date={date} setDate={(d) => set({ date: d })} onMissed={() => setDialog('missed')} />}
                {tab === 'week' && <WeekView plan={plan} anchor={date} setAnchor={(d) => set({ date: d })} onOpenDay={openDay} />}
                {tab === 'month' && <MonthView plan={plan} anchor={date} setAnchor={(d) => set({ date: d })} onOpenDay={openDay} />}
                {tab === 'roadmap' && <Roadmap plan={plan} />}
                {tab === 'review' && <ReviewTab plan={plan} />}
                {tab === 'history' && <HistoryTab plan={plan} />}
              </>
            )}

            <PauseDialog plan={plan} open={dialog === 'pause'} onClose={() => setDialog(null)} />
            <ResumeDialog plan={plan} open={dialog === 'resume'} onClose={() => setDialog(null)} />
            <BreaksDialog plan={plan} open={dialog === 'breaks'} onClose={() => setDialog(null)} />
            <MissedDialog plan={plan} open={dialog === 'missed'} onClose={() => setDialog(null)} />
            <ResetDialog plan={plan} open={dialog === 'reset'} onClose={() => setDialog(null)} />
            <DuplicateDialog plan={plan} open={dialog === 'duplicate'} onClose={() => setDialog(null)} />
            <PlanSettingsDialog plan={plan} open={dialog === 'settings'} onClose={() => setDialog(null)} />
            <DeadlineDialog plan={plan} open={dialog === 'deadline'} onClose={() => setDialog(null)} />
          </>
        )}
      </div>
    </div>
  )
}

export { CalendarClock }
