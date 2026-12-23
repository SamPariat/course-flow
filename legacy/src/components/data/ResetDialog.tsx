/** Clearing your own data: three choices, what each clears and keeps with real counts, and a copy saved first. */
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAppData } from '../../store/store'
import { useSubjects } from '../../data/subjects'
import { exportBackup } from '../../store/actions'
import { KEEP_DAYS, replaceWithCopy, undoCleared } from '../../store/cleared'
import { builtinQuestions, builtinSyllabi } from '../../store/seed'
import { applyReset, countData, ITEMS, RESETS, type Counts, type ResetChoice, type ResetItem } from '../../lib/reset'
import { loadBookCatalog } from '../../lib/bookQuestions'
import { todayKey } from '../../lib/dates'
import { fmtH } from '../../lib/duration'
import { saveRun } from '../../lib/mock'
import { savePractice } from '../../lib/practiceSession'
import { saveTextFile } from '../../lib/platform'
import { useClassroomPlaylists } from '../../courseplanner/useClassroomPlaylists'
import { Button } from '../ui/Button'
import { Dialog, useOnOpen } from '../ui/Dialog'
import { Select } from '../ui/Primitives'
import { useToast } from '../ui/Toast'

const CHOICES = Object.keys(RESETS) as ResetChoice[]
const amount = (id: ResetItem, n: number) => (id === 'hours' ? fmtH(n) : n.toLocaleString())
const describe = (items: ResetItem[], counts: Counts) =>
  items.filter((i) => counts[i]).map((i) => `${ITEMS.find((x) => x.id === i)!.label.toLowerCase()} (${amount(i, counts[i])})`).join(', ')

export function ResetDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const data = useAppData()
  const subjects = useSubjects()
  const lists = useClassroomPlaylists()
  const toast = useToast()
  const go = useNavigate()
  const [choice, setChoice] = useState<ResetChoice>('start-over')
  const [off, setOff] = useState<ResetItem[]>([])
  const [subject, setSubject] = useState('')
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  useOnOpen(open, () => { setChoice('start-over'); setOff([]); setSubject(''); setTyped(''); setProblem(''); setBusy(false) })

  const counts = useMemo(() => (open && lists ? countData(data, lists, choice === 'start-over' && subject ? subject : undefined) : null), [open, data, lists, choice, subject])
  const offered = RESETS[choice].items
  const items = offered.filter((i) => !off.includes(i))
  const keeps = ITEMS.filter((i) => !items.includes(i.id) && !offered.includes(i.id))
  const label = RESETS[choice].label
  const ready = !!counts && items.length > 0 && (choice !== 'delete-all' || typed.trim() === 'DELETE') && !busy

  const run = async (copy: boolean) => {
    setBusy(true)
    setProblem('')
    try {
      if (!copy) {
        // No room for a copy here: the backup file takes its place, and without it nothing is cleared.
        const saved = await saveTextFile(`courseflow-before-reset-${todayKey()}.json`, JSON.stringify(exportBackup()))
        if (saved !== 'saved') return setProblem('The backup file was not saved, so nothing was cleared.')
      }
      const planner = await import('../../courseplanner/CourseFlow')
      const catalog = items.includes('added') ? await loadBookCatalog() : null
      const after = applyReset(data, {
        items, today: todayKey(), subject: choice === 'start-over' && subject ? subject : undefined,
        resetPlan: planner.resetPlan as never,
        fresh: () => ({ questions: builtinQuestions(catalog!, 'all'), ...builtinSyllabi() }),
      })
      const where = choice === 'start-over' && subject ? ` in ${subjects.find((s) => s.id === subject)?.name}` : ''
      const rec = await replaceWithCopy(after, `${label}${where}`, describe(items, counts!), { copy })
      if (items.includes('hours')) saveRun(null)
      if (items.includes('answers')) savePractice(null)
      onClose()
      toast(rec || !copy ? 'Cleared' : 'There was nothing to clear', rec || !copy ? 'success' : 'info',
        rec ? { label: 'Undo', run: () => void undoCleared(rec.id).then((done) => toast(done ? 'Everything is back' : 'That could not be undone', done ? 'success' : 'error')) } : undefined)
    } catch (e) {
      console.error('Reset stopped', e)
      setProblem('This browser could not save a copy first, so nothing was cleared. You can download a backup file instead.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Reset" size="lg"
      description="Your courses, syllabi, book questions and Saket Sir’s playlist always stay."
      footer={
        <>
          {problem && <Button className="mr-auto" onClick={() => void run(false)} disabled={busy}>Download a backup, then clear</Button>}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={choice === 'delete-all' ? 'danger' : 'primary'} disabled={!ready} onClick={() => void run(true)}>{busy ? 'Clearing…' : label}</Button>
        </>
      }>
      <fieldset>
        <legend className="sr-only">What to clear</legend>
        <div className="space-y-2">
          {CHOICES.map((id) => (
            <label key={id} className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-2.5 ${choice === id ? 'border-accent-500 bg-accent-900/40' : 'border-zinc-800 hover:border-zinc-700'}`}>
              <input type="radio" name="reset" className="mt-1 accent-accent-400" checked={choice === id} onChange={() => { setChoice(id); setOff([]); setTyped('') }} />
              <span>
                <span className="block text-[14px] font-medium text-zinc-100">{RESETS[id].label}</span>
                <span className="block text-[13px] text-zinc-400">{RESETS[id].hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {choice === 'start-over' && (
        <label className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-zinc-400">
          Clear in
          <Select aria-label="Clear in" value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">All subjects</option>
            {subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </Select>
        </label>
      )}

      {!counts ? <p aria-busy="true" className="mt-4 text-[13px] text-zinc-500">Counting what you have…</p> : (
        <div className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2">
          <section aria-label="Clears">
            <h3 className="border-b border-zinc-800 pb-1.5 text-[13.5px] font-semibold text-zinc-100">Clears</h3>
            <ul>
              {ITEMS.filter((i) => offered.includes(i.id)).map((i) => (
                <li key={i.id}>
                  <label className="flex cursor-pointer items-start gap-2.5 py-1.5 text-[13px]">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-accent-400" checked={items.includes(i.id)} onChange={(e) => setOff((l) => (e.target.checked ? l.filter((x) => x !== i.id) : [...l, i.id]))} />
                    <span className="min-w-0 flex-1 text-zinc-300">{i.label}{i.hint && <span className="block text-[12px] text-zinc-500">{i.hint}</span>}</span>
                    <span className="num text-zinc-100">{amount(i.id, counts[i.id])}</span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
          <section aria-label="Keeps">
            <h3 className="border-b border-zinc-800 pb-1.5 text-[13.5px] font-semibold text-zinc-100">Keeps</h3>
            <ul>
              {keeps.map((i) => (
                <li key={i.id} className="flex justify-between gap-3 py-1.5 text-[13px] text-zinc-300"><span>{i.label}</span><span className="num text-zinc-100">{amount(i.id, counts[i.id])}</span></li>
              ))}
              <li className="py-1.5 text-[13px] text-zinc-300">Courses, syllabi and book questions</li>
              <li className="py-1.5 text-[13px] text-zinc-300">Your name and reading settings</li>
              <li className="py-1.5 text-[13px] text-zinc-300">Links to your own video files</li>
            </ul>
          </section>
        </div>
      )}

      {choice === 'delete-all' && (
        <label className="mt-4 block text-[13px] text-zinc-300">
          Type <code className="kbd">DELETE</code> to confirm
          <input className="field mt-1.5 max-w-xs" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </label>
      )}
      {problem ? <p role="alert" className="mt-4 text-[13px] text-bad">{problem}</p>
        : <p className="mt-4 text-[13px] text-zinc-400">You can undo this for {KEEP_DAYS} days, from Settings, <button type="button" className="text-accent-400 hover:underline" onClick={() => { onClose(); go('/settings#reset') }}>Recently cleared</button>.</p>}
    </Dialog>
  )
}
