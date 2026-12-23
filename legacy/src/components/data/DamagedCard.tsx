import { useRef, useState } from 'react'
import type { SliceKey } from '../../types/models'
import { damagedParts, damagedText, forgetDamaged } from '../../store/store'
import { saveTextFile } from '../../lib/platform'
import { todayKey } from '../../lib/dates'
import { Button } from '../ui/Button'
import { useConfirm } from '../ui/Dialog'
import { useToast } from '../ui/Toast'
import { useBackup } from './Backup'

const NAMES: Partial<Record<SliceKey, string>> = {
  coursePlan: 'your course plan', sessions: 'your study time', questions: 'your questions', attempts: 'your answers', notes: 'your topic notes', classroom: 'your lecture notes and places',
  progress: 'the topics you ticked', resources: 'your playlists', syllabi: 'your syllabi', prefs: 'your settings', content: 'your study material', bookmarks: 'your bookmarks',
}

/** Saved data that could not be read is said out loud, and its copy is kept until you decide. */
export function DamagedCard() {
  const [parts, setParts] = useState(damagedParts)
  const { restoreFile } = useBackup()
  const file = useRef<HTMLInputElement>(null)
  const confirm = useConfirm()
  const toast = useToast()
  if (!parts.length) return null
  const names = [...new Set(parts.map((p) => NAMES[p.slice] ?? 'some of your data'))]
  const said = names.length < 2 ? names[0] : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return (
    <section role="alert" aria-label="Damaged data" className="mb-5 space-y-3 rounded-xl border border-bad/60 bg-bad/10 px-4 py-3.5 sm:px-5">
      <div>
        <h2 className="text-[15px] font-medium text-zinc-50">This browser could not read {said}</h2>
        <p className="mt-0.5 text-[13.5px] text-zinc-300">The saved copy is damaged. It is kept, and nothing will overwrite it. Restore your last backup to get everything back.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={() => file.current?.click()}>Restore a backup</Button>
        <Button onClick={() => void saveTextFile(`courseflow-damaged-copy-${todayKey()}.json`, damagedText())}>Download the damaged copy</Button>
        <Button variant="ghost" onClick={async () => {
          if (!(await confirm({ title: 'Remove the damaged copy?', message: 'Do this once your data is back, or if you do not need it. Download it first if you are unsure.', confirmLabel: 'Remove it', danger: true }))) return
          forgetDamaged()
          setParts([])
          toast('Removed')
        }}>Remove the copy</Button>
      </div>
      <input ref={file} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; restoreFile(f) }} />
    </section>
  )
}
