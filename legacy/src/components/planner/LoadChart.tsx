import { useState } from 'react'
import { Bar, CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ChartColumn, Table2 } from 'lucide-react'
import { useSubjects } from '../../data/subjects'
import { fmtH } from '../../lib/duration'
import { fmtDay } from '../../lib/dates'
import { IconButton } from '../ui/Button'

export interface LoadRow {
  /** Date (or week start) the bar stands for. */
  key: string
  label: string
  bySubject: Record<string, number>
  capacity: number
  /** Optional second measure drawn as a line (e.g. actual time). */
  actual?: number
}

function TipBox({ active, payload, label, rows }: { active?: boolean; payload?: { dataKey?: string | number; value?: number; color?: string; name?: string }[]; label?: string; rows: LoadRow[] }) {
  if (!active || !payload?.length) return null
  const row = rows.find((r) => r.label === label)
  if (!row) return null
  const planned = Object.values(row.bySubject).reduce((n, m) => n + m, 0)
  return (
    <div className="rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-2 text-[12px] shadow-[0_8px_24px_rgb(1_4_9/0.75)]">
      <div className="mb-1 font-medium text-zinc-100">{row.label}</div>
      {payload.filter((p) => String(p.dataKey).startsWith('s:') && (p.value ?? 0) > 0).map((p) => (
        <div key={String(p.dataKey)} className="flex items-center gap-2 text-zinc-300">
          <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />
          <span className="flex-1">{p.name}</span>
          <span className="num">{fmtH(p.value)}</span>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-4 border-t border-zinc-800 pt-1 text-zinc-300"><span>Planned</span><span className="num">{fmtH(planned)}</span></div>
      <div className="flex justify-between gap-4 text-zinc-500"><span>Available</span><span className="num">{fmtH(row.capacity)}</span></div>
      {row.actual !== undefined && <div className="flex justify-between gap-4 text-zinc-300"><span>Actually studied</span><span className="num">{fmtH(row.actual)}</span></div>}
      {planned > row.capacity && <div className="mt-1 text-bad">Over the available time</div>}
    </div>
  )
}

/** Planned minutes per day or week, stacked by subject, with the available time as a line. Has a table view. */
export function LoadChart({ title, subtitle, rows, height = 180, actualLabel }: { title: string; subtitle?: string; rows: LoadRow[]; height?: number; actualLabel?: string }) {
  const subjects = useSubjects()
  const [table, setTable] = useState(false)
  const used = subjects.filter((s) => rows.some((r) => (r.bySubject[s.id] ?? 0) > 0))
  const other = rows.some((r) => (r.bySubject.other ?? 0) > 0)
  const data = rows.map((r) => ({
    label: r.label, capacity: r.capacity / 60, actual: r.actual !== undefined ? r.actual / 60 : undefined,
    ...Object.fromEntries([...used.map((s) => [`s:${s.id}`, (r.bySubject[s.id] ?? 0) / 60]), ['s:other', (r.bySubject.other ?? 0) / 60]]),
  }))
  return (
    <section className="card">
      <div className="flex min-h-9 items-center justify-between gap-3 border-b border-zinc-800 px-3 py-1.5">
        <div className="min-w-0">
          <h3 className="section-title">{title}</h3>
          {subtitle && <p className="text-[12px] text-zinc-500">{subtitle}</p>}
        </div>
        <IconButton size="sm" label={table ? 'Show as chart' : 'Show as table'} aria-pressed={table} onClick={() => setTable((v) => !v)}>
          {table ? <ChartColumn size={14} /> : <Table2 size={14} />}
        </IconButton>
      </div>
      {table ? (
        <div className="max-h-72 overflow-auto px-3 py-2">
          <table className="table-compact w-full">
            <thead><tr><th>{rows[0]?.key.length === 10 ? 'Date' : 'Period'}</th><th className="text-right">Planned</th><th className="text-right">Available</th>{actualLabel && <th className="text-right">{actualLabel}</th>}</tr></thead>
            <tbody>
              {rows.map((r) => {
                const p = Object.values(r.bySubject).reduce((n, m) => n + m, 0)
                return <tr key={r.key}><td>{r.label}</td><td className={`num text-right ${p > r.capacity ? 'text-bad' : ''}`}>{fmtH(p)}</td><td className="num text-right text-zinc-500">{fmtH(r.capacity)}</td>{actualLabel && <td className="num text-right">{fmtH(r.actual)}</td>}</tr>
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="px-1 pt-2 pb-1">
          <ResponsiveContainer width="100%" height={height}>
            <ComposedChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }} barCategoryGap={rows.length > 40 ? 1 : 3}>
              <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
              <XAxis dataKey="label" tick={{ fill: 'var(--chart-ink-2)', fontSize: 12 }} tickLine={false} axisLine={{ stroke: 'var(--chart-axis)' }} interval="preserveStartEnd" minTickGap={18} />
              <YAxis tick={{ fill: 'var(--chart-ink-2)', fontSize: 12 }} tickLine={false} axisLine={false} width={40} tickFormatter={(v: number) => `${Math.round(v * 10) / 10} h`} allowDecimals={false} />
              <Tooltip cursor={{ fill: 'var(--chart-hover)' }} content={<TipBox rows={rows} />} />
              {used.map((s, i) => (
                <Bar key={s.id} dataKey={`s:${s.id}`} name={s.short} stackId="p" fill={s.color} maxBarSize={22} radius={i === used.length - 1 && !other ? [3, 3, 0, 0] : 0} isAnimationActive={false} />
              ))}
              {other && <Bar dataKey="s:other" name="Other" stackId="p" fill="#7a716b" maxBarSize={22} radius={[3, 3, 0, 0]} isAnimationActive={false} />}
              <Line type="stepAfter" dataKey="capacity" name="Available" stroke="#a9a19a" strokeDasharray="4 3" strokeWidth={1.5} dot={false} isAnimationActive={false} />
              {actualLabel && <Line type="monotone" dataKey="actual" name={actualLabel} stroke="#f4efe7" strokeWidth={2} dot={{ r: 2.5, fill: '#f4efe7' }} isAnimationActive={false} />}
            </ComposedChart>
          </ResponsiveContainer>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pb-1.5 text-[12px] text-zinc-400">
            {used.map((s) => <span key={s.id} className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.short}</span>)}
            {other && <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-zinc-600" />Other</span>}
            <span className="flex items-center gap-1"><span className="w-3 border-t border-dashed border-zinc-400" />Available</span>
            {actualLabel && <span className="flex items-center gap-1"><span className="w-3 border-t-2 border-zinc-100" />{actualLabel}</span>}
          </div>
        </div>
      )}
    </section>
  )
}

export function dayLabel(d: string): string {
  return fmtDay(d)
}
