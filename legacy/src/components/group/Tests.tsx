import { useState } from 'react'
import { closeTest, removeShared, setTest, submitTest, type Assignment, type Result } from '../../sync/group'
import { fmtDay, todayKey } from '../../lib/dates'
import { Button } from '../ui/Button'
import { useConfirm } from '../ui/Dialog'
import { Badge, EmptyState, Select } from '../ui/Primitives'
import { useToast } from '../ui/Toast'

export function Tests({ items, results, owner, userId }: { items: Assignment[]; results: Result[]; owner: boolean; userId: string }) {
  return (
    <div className="space-y-4">
      {owner && <NewTest />}
      {!items.length && <EmptyState compact title="No tests yet">{owner ? 'Set one above. Answers stay hidden and the server marks each attempt.' : 'Tests the owner sets appear here.'}</EmptyState>}
      {items.map((a) => <TestCard key={a.id} test={a} results={results.filter((r) => r.assignment_id === a.id)} owner={owner} userId={userId} />)}
    </div>
  )
}

function TestCard({ test, results, owner, userId }: { test: Assignment; results: Result[]; owner: boolean; userId: string }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [picked, setPicked] = useState<Record<number, number>>({})
  const [busy, setBusy] = useState(false)
  const mine = results.find((r) => r.user_id === userId)
  const complete = test.questions.every((_, i) => picked[i] !== undefined)
  const overdue = !!test.due_date && test.due_date < todayKey()
  const run = async (fn: () => Promise<string | undefined>) => { const err = await fn(); if (err) toast(err, 'error') }

  return (
    <section data-testid="test-card" aria-label={test.title} className="card card-pad">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="section-title flex-1">{test.title}</h2>
        {test.closed ? <Badge>Closed</Badge> : overdue ? <Badge tone="amber">Past due</Badge> : null}
        {test.due_date && <span className="text-[12.5px] text-zinc-500">Due {fmtDay(test.due_date)}</span>}
      </div>
      {owner ? (
        <>
          <p className="mt-1 text-[13px] text-zinc-500">{test.questions.length} {test.questions.length === 1 ? 'question' : 'questions'}, {results.length} {results.length === 1 ? 'submission' : 'submissions'}</p>
          {results.length > 0 && (
            <ul className="mt-2 divide-y divide-zinc-800">
              {results.map((r) => (
                <li key={r.user_id} className="flex flex-wrap justify-between gap-2 py-1.5 text-[13.5px]">
                  <span className="min-w-0 break-all">{r.email ?? 'unknown'}</span>
                  <span className="num">{r.score} of {r.total}{test.due_date && r.submitted_at.slice(0, 10) > test.due_date ? ' (late)' : ''}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => void run(() => closeTest(test.id, !test.closed))}>{test.closed ? 'Reopen' : 'Close'}</Button>
            <Button size="sm" variant="ghost" aria-label={`Delete test ${test.title}`} onClick={async () => {
              if (await confirm({ title: 'Delete this test?', message: 'Its results are deleted with it.', confirmLabel: 'Delete', danger: true })) await run(() => removeShared('assignments', test.id))
            }}>Delete</Button>
          </div>
        </>
      ) : mine ? (
        <p className="mt-2 text-[14px]">Your score: {mine.score} of {mine.total}</p>
      ) : test.closed ? (
        <p className="mt-2 text-[13px] text-zinc-500">This test closed before you took it.</p>
      ) : (
        <form className="mt-3 space-y-4" onSubmit={async (e) => {
          e.preventDefault()
          if (!(await confirm({ title: 'Submit your answers?', message: 'You get one attempt at this test.', confirmLabel: 'Submit' }))) return
          setBusy(true)
          await run(() => submitTest(test.id, test.questions.map((_, i) => picked[i])))
          setBusy(false)
        }}>
          {test.questions.map((q, i) => (
            <fieldset key={i}>
              <legend className="text-[14px] font-medium text-zinc-100">{i + 1}. {q.text}</legend>
              <div className="mt-1 space-y-1">
                {q.options.map((o, k) => (
                  <label key={k} className="flex cursor-pointer items-center gap-2 rounded-md py-1 text-[13.5px] text-zinc-300">
                    <input type="radio" className="accent-accent-500" name={`${test.id}-${i}`} checked={picked[i] === k} onChange={() => setPicked((p) => ({ ...p, [i]: k }))} />
                    {o}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <Button size="sm" variant="primary" type="submit" disabled={!complete || busy}>Submit answers</Button>
        </form>
      )}
    </section>
  )
}

interface Draft { text: string; options: string; right: string }
const blank = (): Draft => ({ text: '', options: '', right: '' })
const optionsOf = (d: Draft) => d.options.split('\n').map((x) => x.trim()).filter(Boolean)

function NewTest() {
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [qs, setQs] = useState<Draft[]>([blank()])
  const [busy, setBusy] = useState(false)
  const edit = (i: number, patch: Partial<Draft>) => setQs((l) => l.map((q, k) => (k === i ? { ...q, ...patch } : q)))
  const ready = !!title.trim() && qs.every((q) => q.text.trim() && optionsOf(q).length >= 2 && optionsOf(q).length <= 8 && q.right !== '' && Number(q.right) < optionsOf(q).length)

  return (
    <form className="card card-pad space-y-3" onSubmit={async (e) => {
      e.preventDefault()
      setBusy(true)
      const err = await setTest(title.trim(), due || null, qs.map((q) => ({ text: q.text.trim(), options: optionsOf(q) })), qs.map((q) => Number(q.right)))
      setBusy(false)
      if (err) return toast(err, 'error')
      setTitle(''); setDue(''); setQs([blank()]); toast('Test set')
    }}>
      <div className="flex flex-wrap gap-2">
        <div className="min-w-[220px] flex-1">
          <label className="label" htmlFor="t-title">Test title</label>
          <input id="t-title" className="field" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="t-due">Due date (optional)</label>
          <input id="t-due" className="field" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </div>
      </div>
      {qs.map((q, i) => (
        <fieldset key={i} className="space-y-2 border-t border-zinc-800 pt-3">
          <legend className="sr-only">Question {i + 1}</legend>
          <div>
            <label className="label" htmlFor={`t-q${i}`}>Question {i + 1}</label>
            <input id={`t-q${i}`} className="field" maxLength={1000} value={q.text} onChange={(e) => edit(i, { text: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor={`t-o${i}`}>Options for question {i + 1}</label>
            <textarea id={`t-o${i}`} className="field min-h-20 py-1.5" placeholder="One option on each line" value={q.options} onChange={(e) => edit(i, { options: e.target.value, right: '' })} />
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-[220px] flex-1">
              <label className="label" htmlFor={`t-a${i}`}>Right option for question {i + 1}</label>
              <Select id={`t-a${i}`} className="w-full" value={q.right} onChange={(e) => edit(i, { right: e.target.value })}>
                <option value="">Choose</option>
                {optionsOf(q).slice(0, 8).map((o, k) => <option key={k} value={k}>{o}</option>)}
              </Select>
            </div>
            {qs.length > 1 && <Button size="sm" variant="ghost" onClick={() => setQs((l) => l.filter((_, k) => k !== i))}>Remove question {i + 1}</Button>}
          </div>
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={qs.length >= 100} onClick={() => setQs((l) => [...l, blank()])}>Add a question</Button>
        <Button size="sm" variant="primary" type="submit" disabled={!ready || busy}>Set the test</Button>
      </div>
    </form>
  )
}
