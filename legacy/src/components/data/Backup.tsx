/** One backup file for everything, saved and loaded the same way from Settings, Course Planner and the Dashboard. */
import { useState } from 'react'
import { SCHEMA_VERSION, useAppData } from '../../store/store'
import { checkBackup, restoredData, setPrefs } from '../../store/actions'
import { replaceWithCopy } from '../../store/cleared'
import { SYNC_CONFIGURED } from '../../sync/client'
import { backupDue, backupName, backupText, backUpToFolder, chooseBackupFolder, forgetBackupFolder, reminderDue, remindLater, useBackupFolder, worthKeeping } from '../../lib/autoBackup'
import { fmtDateTime } from '../../lib/dates'
import { saveTextFile } from '../../lib/platform'
import { Button } from '../ui/Button'
import { useConfirm } from '../ui/Dialog'
import { useToast } from '../ui/Toast'

export function useBackup() {
  const toast = useToast()
  const confirm = useConfirm()

  const download = async () => {
    const r = await saveTextFile(backupName(), backupText())
    if (r === 'saved') { setPrefs({ lastBackupAt: new Date().toISOString() }); toast('Backup saved') }
    else if (r === 'declined') toast('Download cancelled', 'info')
    else toast('Downloads are not available here. Use Copy in Settings instead.', 'error')
  }

  /** Checks the text, asks, and puts it in place with a copy of what was there. True when it was restored. */
  const restore = async (raw: string): Promise<boolean> => {
    let parsed: any
    try {
      parsed = JSON.parse(raw)
    } catch {
      toast('That is not valid backup data (JSON).', 'error')
      return false
    }
    // The planner used to save a file of its own, holding only the plan.
    const planOnly = parsed && Array.isArray(parsed.engLibrary)
    const r = planOnly ? null : checkBackup(parsed)
    if (r && !r.ok) { toast(r.error, 'error'); return false }
    const c = r?.ok ? r.counts : null
    const ok = await confirm({
      title: 'Restore this backup?',
      message: (
        <>
          {c && r?.ok
            ? <p>The backup{r.exportedAt ? ` from ${fmtDateTime(r.exportedAt)}` : ''} checks out: {c.subjects} subjects, {c.topics} topics, {c.resources} resources, {c.plans} study plans, {c.tasks} scheduled tasks, {c.sessions} study sessions and {c.questions} questions{r.schema < SCHEMA_VERSION ? ' (from an older version; it will be updated)' : ''}.</p>
            : <p>This is an older Course Planner backup. It holds your courses, ticks and dates, and only those are replaced.</p>}
          <p className="mt-2">{planOnly ? 'Your current plan' : 'Everything currently saved here'} is replaced by it{SYNC_CONFIGURED ? ', on every device' : ''}. A copy is kept in Settings, Recently cleared, for 30 days.</p>
        </>
      ),
      confirmLabel: 'Replace and restore',
      danger: true,
    })
    if (!ok) return false
    const after = restoredData(r?.ok ? r.data : { coursePlan: parsed }, !!planOnly)
    try {
      await replaceWithCopy(after, 'Before a backup was restored', '', { whole: true })
    } catch {
      if (!(await confirm({ title: 'No copy could be kept', message: 'This browser has no room for a copy of your current data. Restore the backup without one?', confirmLabel: 'Restore anyway', danger: true }))) return false
      await replaceWithCopy(after, '', '', { whole: true, copy: false })
    }
    toast('Backup restored')
    return true
  }
  const restoreFile = (f: File | undefined) => { if (f) void f.text().then(restore, () => toast('The file could not be read.', 'error')) }
  return { download, restore, restoreFile }
}

function useFolderActions() {
  const toast = useToast()
  return {
    choose: async () => {
      const r = await chooseBackupFolder()
      if (r === 'saved') toast('Backup saved. A new one is saved here every week.')
      else if (r === 'failed') toast('That folder could not be written to. Choose another.', 'error')
    },
    now: async () => { if (await backUpToFolder(true)) toast('Backup saved'); else toast('The folder could not be written to', 'error') },
  }
}

/** Settings: the folder that gets a backup every week. */
export function WeeklyBackup() {
  const folder = useBackupFolder()
  const { choose, now } = useFolderActions()
  if (!folder) return null
  if (folder.state === 'unsupported') return <p className="text-[12.5px] text-zinc-500">Weekly backups into a folder work in Chrome and Edge on a computer, on your own site.</p>
  return folder.state === 'none' ? <Button size="sm" onClick={() => void choose()}>Choose a folder</Button> : (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-[12.5px] text-zinc-400">{folder.name}</span>
      <Button size="sm" onClick={() => void now()}>Back up now</Button>
      <Button size="sm" variant="ghost" onClick={() => void forgetBackupFolder()}>Stop</Button>
    </div>
  )
}

/** Dashboard: shown only when the last backup is a week old and there is something to lose. */
export function BackupCard() {
  const data = useAppData()
  const folder = useBackupFolder()
  const { download } = useBackup()
  const { choose, now } = useFolderActions()
  const [hidden, setHidden] = useState(false)
  if (SYNC_CONFIGURED || hidden || !folder || !backupDue(data.prefs.lastBackupAt, Date.now()) || !reminderDue(Date.now()) || !worthKeeping(data)) return null
  const last = data.prefs.lastBackupAt
  const kept = folder.state === 'ready' || folder.state === 'ask'
  return (
    <section aria-label="Backup" className="card flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
      <p className="min-w-0 flex-1 basis-72 text-[13.5px] text-zinc-300">
        {last ? `Your last backup was on ${fmtDateTime(last)}.` : 'Your data is only in this browser, and has no backup yet.'}
        {!kept && folder.state === 'none' && <span className="text-zinc-500"> Choose a folder and a backup is saved there every week.</span>}
      </p>
      <Button variant="ghost" onClick={() => { remindLater(); setHidden(true) }}>Later</Button>
      {kept ? <Button variant="primary" onClick={() => void now()}>Back up now</Button> : (
        <>
          {folder.state === 'none' && <Button onClick={() => void choose()}>Choose a folder</Button>}
          <Button onClick={() => void download()}>Download a backup</Button>
        </>
      )}
    </section>
  )
}
