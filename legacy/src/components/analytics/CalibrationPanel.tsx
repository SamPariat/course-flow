import { Link } from 'react-router-dom'
import type { AppData } from '../../types/models'
import { calibration, MIN_KIND_SAMPLES, MIN_TOPIC_SAMPLES } from '../../lib/calibration'
import { topicTimeRows } from '../../lib/progress'
import { approveKindPace, approveTopicEstimate, dismissKindPace, dismissTopicEstimate, resetKindPace } from '../../store/reviewActions'
import { KIND_LABEL } from '../../lib/workload'
import { fmtH } from '../../lib/duration'
import { fmtDay } from '../../lib/dates'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'
import { useConfirm } from '../ui/Dialog'

const pct = (n: number) => `${Math.round(n * 100)}%`

/**
 * Estimates against actual time. Per activity type: how long finished, timed tasks took against their planned time,
 * and the planning pace in use. Per topic: the original and current reading estimate, the time recorded and in how
 * many sessions. Suggestions appear once there is enough evidence, and change nothing until approved.
 */
export function CalibrationPanel({ data }: { data: AppData }) {
  const toast = useToast()
  const confirm = useConfirm()
  const cal = calibration(data)
  const topicRows = topicTimeRows(data)
  const sugByTopic = new Map(cal.topics.filter((t) => t.suggest).map((t) => [t.topicId!, t]))
  const paced = Object.entries(data.calibration).filter(([, v]) => v && (v.factor !== 1 || v.history.length))

  return (
    <section className="card">
      <div className="border-b border-zinc-800 px-3 py-2">
        <h3 className="section-title">Estimates and actual time</h3>
        <p className="text-[12px] text-zinc-500">Suggestions need {MIN_KIND_SAMPLES} finished, timed tasks of a kind (or {MIN_TOPIC_SAMPLES} for a topic) and a difference of 20% or more. Approving one never rewrites the original estimate.</p>
      </div>

      <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Pace by activity">
        <table className="table-compact w-full min-w-[640px]">
          <thead><tr><th>Activity</th><th className="text-right">Timed tasks</th><th className="text-right">Planned</th><th className="text-right">Actual</th><th className="text-right">Average actual</th><th className="text-right">Pace in use</th><th>Suggestion</th></tr></thead>
          <tbody>
            {!cal.kinds.length && !paced.length && <tr><td colSpan={7} className="text-zinc-500">No finished tasks with recorded time yet. Time a task with the timer, or log time against it, then mark it done.</td></tr>}
            {cal.kinds.map((r) => {
              const hist = data.calibration[r.kind]?.history ?? []
              return (
                <tr key={r.key}>
                  <td className="text-zinc-200">{KIND_LABEL[r.kind]}</td>
                  <td className="num text-right">{r.samples}</td>
                  <td className="num text-right">{fmtH(r.plannedMin)}</td>
                  <td className="num text-right">{fmtH(r.actualMin)} <span className="text-zinc-500">({pct(r.ratio)})</span></td>
                  <td className="num text-right">{fmtH(Math.round(r.actualMin / r.samples))}</td>
                  <td className="num text-right" title={hist.map((h) => `${pct(h.factor)} from ${fmtDay(h.at.slice(0, 10))}`).join('\n')}>{pct(r.current)}</td>
                  <td>
                    {r.suggest ? (
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[12.5px] text-zinc-200">Plan at {pct(r.suggested)}</span>
                        <Button size="sm" variant="primary" onClick={() => { approveKindPace(r.kind, r.suggested, r.samples); toast(`${KIND_LABEL[r.kind]} now planned at ${pct(r.suggested)} of estimates`) }}>Approve</Button>
                        <Button size="sm" variant="ghost" onClick={() => dismissKindPace(r.kind, r.samples)}>Dismiss</Button>
                      </span>
                    ) : <span className="text-[12px] text-zinc-500">{r.samples < MIN_KIND_SAMPLES ? 'Not enough timed tasks yet' : 'Close to plan'}</span>}
                  </td>
                </tr>
              )
            })}
            {paced.filter(([k]) => !cal.kinds.some((r) => r.kind === k)).map(([k, v]) => (
              <tr key={k}>
                <td className="text-zinc-200">{KIND_LABEL[k as keyof typeof KIND_LABEL]}</td>
                <td className="num text-right text-zinc-500" colSpan={4}>No timed tasks planned since the pace last changed</td>
                <td className="num text-right">{pct(v!.factor)}</td>
                <td>{v!.factor !== 1 && <Button size="sm" variant="ghost" onClick={async () => {
                  if (await confirm({ title: `Plan ${KIND_LABEL[k as keyof typeof KIND_LABEL].toLowerCase()} at the estimates again?`, message: 'New plans and re-planning use the estimates as they are. The earlier pace stays in the history.', confirmLabel: 'Reset pace' })) resetKindPace(k as never)
                }}>Reset to 100%</Button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto border-t border-zinc-800" tabIndex={0} role="region" aria-label="Estimates by topic">
        <table className="table-compact w-full min-w-[720px]">
          <thead><tr><th className="w-[30%]">Topic</th><th className="text-right">Original estimate</th><th className="text-right">Current estimate</th><th className="text-right">Sessions</th><th className="text-right">Actual time</th><th className="text-right">Per session</th><th>Suggestion</th></tr></thead>
          <tbody>
            {!topicRows.length && <tr><td colSpan={7} className="text-zinc-500">No study time recorded on a topic yet.</td></tr>}
            {topicRows.slice(0, 40).map((r) => {
              const sg = sugByTopic.get(r.topicId)
              return (
                <tr key={r.topicId}>
                  <td><span className="flex items-center gap-2"><Link to={`/topics/${encodeURIComponent(r.topicId)}`} className="truncate text-zinc-200 hover:underline">{r.title}</Link>{r.completed && <span className="text-[12px] text-zinc-500">done</span>}</span></td>
                  <td className="num text-right">{fmtH(r.originalMin)}</td>
                  <td className={`num text-right ${r.currentMin !== r.originalMin ? 'text-zinc-100' : ''}`}>{fmtH(r.currentMin)}</td>
                  <td className="num text-right">{r.sessions}</td>
                  <td className="num text-right">{fmtH(r.actualMin)}</td>
                  <td className="num text-right">{fmtH(Math.round(r.actualMin / r.sessions))}</td>
                  <td>
                    {sg ? (
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[12.5px] text-zinc-200">{fmtH(sg.current)} → {fmtH(sg.suggested)}</span>
                        <Button size="sm" variant="primary" onClick={() => { approveTopicEstimate(r.topicId, sg.suggested, sg.samples); toast('Estimate updated; the earlier one stays in its history') }}>Approve</Button>
                        <Button size="sm" variant="ghost" onClick={() => dismissTopicEstimate(r.topicId, sg.samples)}>Dismiss</Button>
                      </span>
                    ) : null}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {topicRows.length > 40 && <p className="hint px-3 py-2">Showing the 40 topics with the most recorded time.</p>}
      </div>
    </section>
  )
}
