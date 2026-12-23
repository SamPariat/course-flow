import { useState, type ReactNode } from 'react'
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ChartColumn, Table2 } from 'lucide-react'
import { IconButton } from '../ui/Button'

/**
 * Charts follow one system: a single series colour, bars at most 24px thick with a 4px rounded
 * data end, hairline recessive grid, a tooltip on every bar, and a table view of the same numbers.
 */

export interface Datum {
  label: string
  value: number
  /** Second line of the tooltip. */
  detail?: string
  /** Text at the bar tip, when it should differ from the formatted value (e.g. "No attempts"). */
  display?: string
}

export interface TableData {
  columns: string[]
  rows: (string | number)[][]
}

export function ChartCard({
  title,
  subtitle,
  table,
  children,
  action,
  className = '',
}: {
  title: string
  subtitle?: ReactNode
  table: TableData
  children: ReactNode
  action?: ReactNode
  className?: string
}) {
  const [asTable, setAsTable] = useState(false)
  return (
    <section className={`card ${className}`}>
      <div className="flex items-start justify-between gap-3 px-4 pt-4 sm:px-5">
        <div className="min-w-0">
          <h2 className="section-title">{title}</h2>
          {subtitle && <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">{subtitle}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {action}
          <IconButton size="sm" label={asTable ? 'Show as chart' : 'Show as table'} aria-pressed={asTable} onClick={() => setAsTable((v) => !v)}>
            {asTable ? <ChartColumn size={15} /> : <Table2 size={15} />}
          </IconButton>
        </div>
      </div>
      <div className="px-2 pt-3 pb-3 sm:px-3">
        {asTable ? (
          <div className="max-h-80 overflow-auto px-2">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="text-left text-zinc-500 dark:text-zinc-400">
                  {table.columns.map((c, i) => (
                    <th key={c} className={`border-b border-zinc-200 py-1.5 font-medium dark:border-zinc-800 ${i ? 'text-right' : ''}`}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((r, i) => (
                  <tr key={i}>
                    {r.map((cell, j) => (
                      <td key={j} className={`border-b border-zinc-100 py-1.5 dark:border-zinc-800/70 ${j ? 'text-right tabular-nums' : ''}`}>
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  )
}

function TooltipBox({ value, label, detail }: { value: string; label: string; detail?: string }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-[13px] shadow-lg dark:border-zinc-700 dark:bg-zinc-800">
      <div className="font-semibold text-zinc-900 tabular-nums dark:text-zinc-50">{value}</div>
      <div className="text-zinc-500 dark:text-zinc-400">{label}</div>
      {detail && <div className="mt-0.5 text-zinc-500 dark:text-zinc-400">{detail}</div>}
    </div>
  )
}

const axisTick = { fill: 'var(--chart-ink-2)', fontSize: 12 }

/** Vertical columns over a category axis (e.g. days or weeks). */
export function ColumnChart({ data, height = 220, format = String, unit }: { data: Datum[]; height?: number; format?: (v: number) => string; unit: string }) {
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 12, right: 8, bottom: 0, left: -18 }} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: 'var(--chart-axis)' }} tick={axisTick} minTickGap={14} interval="preserveStartEnd" />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={axisTick} width={44} />
          <Tooltip
            cursor={{ fill: 'var(--chart-hover)' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const d = payload[0].payload as Datum
              return <TooltipBox value={`${format(d.value)} ${unit}`} label={d.label} detail={d.detail} />
            }}
          />
          <Bar dataKey="value" fill="var(--chart-series)" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Horizontal bars with the value at the tip (few categories, e.g. units or difficulty levels). */
export function BarList({ data, max, format = String, unit, labelWidth = 96 }: { data: Datum[]; max?: number; format?: (v: number) => string; unit: string; labelWidth?: number }) {
  const height = Math.max(80, data.length * 36 + 16)
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 48, bottom: 4, left: 0 }} barCategoryGap="30%">
          <CartesianGrid horizontal={false} stroke="var(--chart-grid)" />
          <XAxis type="number" domain={[0, max ?? 'auto']} tickLine={false} axisLine={false} tick={axisTick} allowDecimals={false} />
          <YAxis type="category" dataKey="label" width={labelWidth} tickLine={false} axisLine={{ stroke: 'var(--chart-axis)' }} tick={{ ...axisTick, fill: 'var(--chart-ink)' }} />
          <Tooltip
            cursor={{ fill: 'var(--chart-hover)' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null
              const d = payload[0].payload as Datum
              return <TooltipBox value={`${format(d.value)} ${unit}`} label={d.label} detail={d.detail} />
            }}
          />
          <Bar dataKey="value" fill="var(--chart-series)" radius={[0, 4, 4, 0]} maxBarSize={20} minPointSize={2} isAnimationActive={false}>
            <LabelList
              dataKey="value"
              content={(p) => {
                const d = data[Number(p.index)]
                if (!d) return null
                const x = Number(p.x ?? 0) + Number(p.width ?? 0) + 6
                const y = Number(p.y ?? 0) + Number(p.height ?? 0) / 2
                return (
                  <text x={x} y={y} dominantBaseline="central" fontSize={12} fontWeight={500} fill={d.display ? 'var(--chart-ink-2)' : 'var(--chart-ink)'}>
                    {d.display ?? format(d.value)}
                  </text>
                )
              }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
