/** Which of the two schedules Today follows, and today's list when it follows the section plan. */

export function PlanSwitch({ value, onChange }: { value?: string; onChange: (v: 'lectures' | 'sections') => void }) {
  const current = value === 'sections' ? 'sections' : 'lectures'
  return (
    <fieldset className="flex flex-wrap items-center gap-2 text-[13.5px] text-slate-200" data-testid="plan-switch">
      <legend className="sr-only">Plan each day by</legend>
      <span aria-hidden>Plan each day by</span>
      {([['lectures', 'Lectures'], ['sections', 'Book sections']] as const).map(([id, label]) => (
        <label
          key={id}
          className={`inline-flex cursor-pointer items-center rounded-lg border px-2.5 py-1 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-emerald-400 ${current === id ? 'border-zinc-300 text-zinc-50' : 'border-slate-700 hover:bg-slate-800'}`}
        >
          <input type="radio" name="plan-by" className="sr-only" checked={current === id} onChange={() => onChange(id)} />
          {label}
        </label>
      ))}
    </fieldset>
  )
}

export interface TodayItem {
  key: string
  courseId: string
  title: string
  detail: string
  color: string
  hours: number
  done: boolean
  section: unknown
}

export function SectionsToday({ items, fmtHM, onToggle, onOpen }: {
  items: TodayItem[]
  fmtHM: (hours: number) => string
  onToggle: (item: TodayItem, done: boolean) => void
  onOpen: () => void
}) {
  return (
    <div className="bg-[#090707] border border-cyan-500/30 rounded-xl p-3.5 space-y-2.5" data-testid="sections-today">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-[13px] text-slate-300">{items.filter((x) => x.done).length} of {items.length} sections done</span>
        <button type="button" onClick={onOpen} className="px-2 py-0.5 rounded-md bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-xs font-semibold text-cyan-300">
          Open Sections
        </button>
      </div>
      {!items.length && <p className="text-xs text-slate-400">Nothing is planned for today. Check the start date and daily hours.</p>}
      <ul className="space-y-1.5">
        {items.map((it) => (
          <li key={it.key} className="px-2.5 py-1.5 rounded-lg bg-[#110f0d] border border-slate-800 text-xs">
            <label className="flex items-start gap-2 cursor-pointer">
              <input type="checkbox" className="w-4 h-4 mt-0.5 accent-emerald-400 shrink-0" checked={it.done} onChange={(e) => onToggle(it, e.target.checked)} />
              <span className="w-[3px] h-4 rounded-sm shrink-0" style={{ backgroundColor: it.color }} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className={`block text-[14px] font-medium ${it.done ? 'line-through text-slate-400' : 'text-slate-100'}`}>{it.title}</span>
                <span className="block text-xs text-slate-400">{it.detail}</span>
              </span>
              <span className="tabular-nums text-xs text-slate-400 shrink-0">{fmtHM(it.hours)}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  )
}
