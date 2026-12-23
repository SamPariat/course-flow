import { StorageMeter } from '../components/account/StorageMeter'
import { ProblemReport } from '../components/account/ProblemReport'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Copy, Download, FileSpreadsheet, FileUp, HardDrive, RotateCcw, TriangleAlert } from 'lucide-react'
import type { Preferences } from '../types/models'
import { getState, storage, useAppData, useStoreStatus, SCHEMA_VERSION, PRE_V2_KEY } from '../store/store'
import { setPrefs } from '../store/actions'
import { WeeklyBackup, useBackup } from '../components/data/Backup'
import { RecentlyCleared } from '../components/data/RecentlyCleared'
import { ResetDialog } from '../components/data/ResetDialog'
import { SpeedSetup } from '../components/data/SpeedSetup'
import { RestoreButton } from '../components/data/RestoreContent'
import { backupText } from '../lib/autoBackup'
import { listSubjects } from '../data/subjects'
import { receivedFor } from '../data/receivedSyllabi'
import { useMotion } from '../lib/motion'
import { copyText, saveTextFile } from '../lib/platform'
import { CSV_EXPORTS } from '../lib/csv'
import { AccountSection } from '../components/account/AccountSection'
import { SYNC_CONFIGURED } from '../sync/client'
import { fmtDateTime, fmtDay, dateKeyOfIso, todayKey } from '../lib/dates'
import { Button, ButtonLink } from '../components/ui/Button'
import { PageHeader, Segmented, Select } from '../components/ui/Primitives'
import { sourceName } from '../lib/text'
import { Markdown } from '../components/ui/Markdown'
import { useToast } from '../components/ui/Toast'
import { ReminderSettings } from '../components/reminder/ReminderSettings'

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <div className="text-[13.5px] font-medium text-zinc-100">{label}</div>
        {hint && <div className="text-[13px] text-zinc-500 dark:text-zinc-400">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  )
}

const SECTIONS: [string, string][] = [['account', 'Account and sync'], ['profile', 'You'], ['reminders', 'Reminders'], ['motion', 'Animations'], ['reading', 'Reading'], ['syllabi', 'Syllabi'], ['speed', 'YouTube speed'], ['data', 'Your data'], ['export', 'Spreadsheet export'], ['about', 'About'], ['reset', 'Reset and restore']]

/** What each section holds, so a setting is found by the words people use for it. */
const WORDS: Record<string, string> = {
  account: 'sign in google email sync devices password', profile: 'name greeting day ends midnight 4 am study day late night', reminders: 'notification daily time bell', motion: 'animation move calm off scroll',
  reading: 'text size font serif line spacing width typeface notes', syllabi: 'syllabus subject import replace source', speed: 'youtube faster 2x 4x extension premium playback', data: 'backup export restore storage download weekly folder json',
  export: 'csv spreadsheet excel lectures homework sessions topics', about: 'version keyboard shortcuts problem report', reset: 'reset delete clear start over new term restore',
}
const Finding = createContext('')
const sectionMatches = (id: string, label: string, find: string) => {
  const words = find.toLowerCase().split(/\s+/).filter(Boolean)
  const hay = `${label} ${WORDS[id] ?? ''}`.toLowerCase()
  return words.every((w) => hay.includes(w))
}

/** The section being read: the last one whose top has passed the bar. */
function useSectionInView(ids: string[]): string {
  const [here, setHere] = useState(ids[0])
  useEffect(() => {
    const look = () => {
      const seen = ids.filter((id) => { const r = document.getElementById(id)?.getBoundingClientRect(); return r && r.height > 0 && r.top < 160 })
      const end = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
      const shown = ids.filter((id) => (document.getElementById(id)?.getBoundingClientRect().height ?? 0) > 0)
      setHere(end && window.scrollY > 0 ? shown[shown.length - 1] : seen[seen.length - 1] ?? shown[0] ?? ids[0])
    }
    look()
    window.addEventListener('scroll', look, { passive: true })
    return () => window.removeEventListener('scroll', look)
  }, [ids.join()])
  return here
}

function Card({ id, title, danger, children }: { id: string; title: string; danger?: boolean; children: ReactNode }) {
  const find = useContext(Finding)
  return (
    <section id={id} hidden={!sectionMatches(id, title, find)} className={`card card-pad scroll-mt-20 ${danger ? 'border-bad/50' : ''}`}>
      <h2 className="section-title mb-1">{title}</h2>
      <div className="divide-y divide-zinc-800">{children}</div>
    </section>
  )
}


export function Settings() {
  const data = useAppData()
  const prefs = data.prefs
  const status = useStoreStatus()
  const toast = useToast()
  const location = useLocation()
  const fileInput = useRef<HTMLInputElement>(null)
  const [paste, setPaste] = useState('')
  const [showPaste, setShowPaste] = useState(false)
  const [resetting, setResetting] = useState(false)
  const motion = useMotion()
  const [find, setFind] = useState('')
  const here = useSectionInView(SECTIONS.map(([id]) => id))
  const [usage, setUsage] = useState(() => storage.usage())
  useEffect(() => setUsage(storage.usage()), [data, status.lastSaved])

  useEffect(() => {
    if (location.hash) requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' }))
  }, [location.hash])

  const p = <K extends keyof Preferences>(k: K, v: Preferences[K]) => setPrefs({ [k]: v } as Partial<Preferences>)
  const json = backupText

  const { download, restore: restoreText, restoreFile } = useBackup()
  const restore = async (raw: string) => {
    if (!(await restoreText(raw))) return
    setPaste('')
    setShowPaste(false)
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="Settings" />
      <div className="mb-5">
        <input type="search" className="field h-10 w-full sm:max-w-md" placeholder="Find a setting" aria-label="Find a setting" value={find} onChange={(e) => setFind(e.target.value)} />
        {find.trim() && !SECTIONS.some(([id, label]) => sectionMatches(id, label, find)) && <p role="status" className="mt-2 text-[13px] text-zinc-400">No setting matches “{find.trim()}”.</p>}
      </div>
      <div className="gap-6 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)]">
      <nav aria-label="Settings sections" className="hidden lg:block">
        <ul className="sticky top-20 space-y-0.5">
          {SECTIONS.filter(([id, label]) => sectionMatches(id, label, find)).map(([id, label]) => (
            <li key={id}>
              <Link
                to={`/settings#${id}`}
                replace
                onClick={() => document.getElementById(id)?.scrollIntoView({ block: 'start' })}
                aria-current={here === id ? 'true' : undefined}
                className={`flex min-h-9 items-center rounded-md px-3 text-[13.5px] hover:bg-raised hover:text-zinc-100 ${here === id ? 'bg-raised text-zinc-100' : 'text-zinc-400'} ${id === 'reset' ? 'mt-3 border-t border-zinc-800' : ''}`}
              >
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Finding.Provider value={find}>
      <div className="min-w-0 space-y-4">
        <Card id="account" title="Account and sync">
          <AccountSection />
        </Card>

        <Card id="profile" title="You">
          <Row label="Your name">
            <input
              aria-label="Your name"
              className="field h-9 w-full text-[13.5px] sm:w-80"
              placeholder="Shown in the Dashboard greeting"
              defaultValue={prefs.displayName ?? ''}
              maxLength={40}
              onBlur={(e) => p('displayName', e.target.value.trim() || undefined)}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
          </Row>
          <Row label="Your study day ends at" hint="Lectures you finish after midnight still count for the evening before.">
            <Select aria-label="Your study day ends at" className="w-auto" value={String(prefs.dayEnd ?? 4)} onChange={(e) => p('dayEnd', Number(e.target.value))}>
              {['Midnight', '1 am', '2 am', '3 am', '4 am', '5 am', '6 am'].map((x, i) => <option key={x} value={i}>{x}</option>)}
            </Select>
          </Row>
        </Card>

        <Card id="reminders" title="Reminders">
          <ReminderSettings />
        </Card>

        <Card id="motion" title="Animations">
          <Row label="How much moves" hint={motion === 'full' ? 'Pages, numbers and the background all move.' : motion === 'calm' ? 'Only small answers to what you press.' : prefs.motion ? 'Nothing moves.' : 'Nothing moves, because this device asks for less motion. Choose Full or Calm to change that.'}>
            <Segmented
              label="Animations"
              value={motion}
              onChange={(v) => p('motion', v)}
              options={[
                { value: 'full', label: 'Full' },
                { value: 'calm', label: 'Calm' },
                { value: 'off', label: 'Off' },
              ]}
            />
          </Row>
        </Card>

        <Card id="reading" title="Reading">
          <Row label="Text size">
            <Segmented
              label="Text size"
              value={prefs.fontSize}
              onChange={(v) => p('fontSize', v)}
              options={[
                { value: 'sm', label: 'Small' },
                { value: 'md', label: 'Medium' },
                { value: 'lg', label: 'Large' },
                { value: 'xl', label: 'Extra large' },
              ]}
            />
          </Row>
          <Row label="Line spacing">
            <Segmented
              label="Line spacing"
              value={prefs.lineHeight}
              onChange={(v) => p('lineHeight', v)}
              options={[
                { value: 'compact', label: 'Compact' },
                { value: 'normal', label: 'Normal' },
                { value: 'relaxed', label: 'Relaxed' },
              ]}
            />
          </Row>
          <Row label="Typeface">
            <Segmented
              label="Typeface"
              value={prefs.readingFont}
              onChange={(v) => p('readingFont', v)}
              options={[
                { value: 'sans', label: 'Sans serif' },
                { value: 'serif', label: 'Serif' },
              ]}
            />
          </Row>
          <Row label="Line width">
            <Segmented
              label="Line width"
              value={prefs.readingWidth}
              onChange={(v) => p('readingWidth', v)}
              options={[
                { value: 'narrow', label: 'Narrow' },
                { value: 'normal', label: 'Normal' },
                { value: 'wide', label: 'Wide' },
              ]}
            />
          </Row>
          <div className="py-3">
            <div className="mb-1.5 text-[13px] font-semibold text-zinc-500 dark:text-zinc-400">Preview</div>
            <div className="reading rounded-lg border border-zinc-200 px-4 py-3 dark:border-zinc-800">
              <Markdown text={'This is how your notes and study material will look with these settings. Maths is set the same way, for example $a^2 + b^2 = c^2$.'} />
            </div>
          </div>
        </Card>

        <Card id="syllabi" title="Syllabi">
          {listSubjects().map((s) => {
            const syl = data.syllabi[s.id]
            const doc = receivedFor(s.id)[0]
            return (
              <Row
                key={s.id}
                label={s.name}
                hint={syl ? `${sourceName(syl.source?.label ?? 'Entered by hand')}${syl.source && syl.source.kind !== 'manual' ? `, added ${fmtDay(dateKeyOfIso(syl.source.importedAt))}` : ''}` : doc ? `Received ${fmtDay(doc.receivedOn)}, not imported` : 'No syllabus'}
              >
                <div className="flex items-center gap-2">
                  {syl ? (
                    <>
                      <ButtonLink size="sm" variant="ghost" to={`/subjects/${s.id}?tab=source`}>
                        Source
                      </ButtonLink>
                      <ButtonLink size="sm" to={`/subjects/${s.id}/import`}>
                        Replace
                      </ButtonLink>
                    </>
                  ) : (
                    <ButtonLink size="sm" variant={doc ? 'primary' : 'secondary'} to={`/subjects/${s.id}/import${doc ? `?doc=${doc.id}` : ''}`}>
                      {doc ? 'Review and import' : 'Import'}
                    </ButtonLink>
                  )}
                </div>
              </Row>
            )
          })}
        </Card>

        <Card id="speed" title="YouTube speed">
          <SpeedSetup />
        </Card>

        <Card id="data" title="Your data">
          <div className="py-3 text-sm">
            <div className="flex items-start gap-2">
              {status.persistent && !status.error ? <HardDrive size={16} className="mt-0.5 shrink-0 text-zinc-500" /> : <TriangleAlert size={16} className="mt-0.5 shrink-0 text-amber-600" />}
              <div>
                <div className="font-medium">{status.persistent ? storage.name : 'Not saved: this browser blocks storage for this page'}</div>
                <div className="text-[13px] text-zinc-500 dark:text-zinc-400">
                  {status.error ?? (status.persistent ? `About ${usage < 1048576 ? `${Math.max(1, Math.round(usage / 1024))} KB` : `${(usage / 1048576).toFixed(1)} MB`} used${status.lastSaved ? `, last saved ${fmtDateTime(new Date(status.lastSaved).toISOString())}` : ''}. ${SYNC_CONFIGURED ? 'A working copy of your account’s data is kept here; signing out removes it.' : 'Data stays in this browser on this device.'}` : 'Changes last until the page is closed. Export a backup to keep them.')}
                </div>
                {status.persistent && <StorageMeter bytes={usage} />}
              </div>
            </div>
          </div>
          <Row label="Export a backup" hint="One JSON file with everything: subjects and syllabi, estimates, resources and playlists, study plans with their versions and tasks, study sessions, weekly reviews, progress, notes and settings.">
            <div className="flex gap-2">
              <Button
                size="sm"
                icon={<Download size={14} />}
                onClick={() => void download()}
              >
                Download
              </Button>
              <Button
                size="sm"
                icon={<Copy size={14} />}
                onClick={async () => {
                  const ok = await copyText(json())
                  toast(ok ? 'Backup copied to the clipboard' : 'Could not copy: the browser blocked the clipboard.', ok ? 'success' : 'error')
                }}
              >
                Copy
              </Button>
            </div>
          </Row>
          <Row label="Weekly backup" hint="Choose a folder once and a full backup is saved there every week you use the site.">
            <WeeklyBackup />
          </Row>
          <div className="py-3">
            <Row label="Restore a backup" hint={SYNC_CONFIGURED ? "Replaces everything in your account with the backup, on every device." : "Replaces everything saved in this browser."}>
              <div className="flex gap-2">
                <Button size="sm" icon={<FileUp size={14} />} onClick={() => fileInput.current?.click()}>
                  Choose file
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setShowPaste((v) => !v)}>
                  {showPaste ? 'Cancel' : 'Paste instead'}
                </Button>
              </div>
            </Row>
            <input
              ref={fileInput}
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                restoreFile(f)
              }}
            />
            {showPaste && (
              <div className="mt-2 space-y-2">
                <textarea className="field font-mono text-[12.5px]" rows={6} aria-label="Backup JSON" placeholder="Paste the backup JSON here" value={paste} onChange={(e) => setPaste(e.target.value)} />
                <Button size="sm" variant="primary" disabled={!paste.trim()} onClick={() => restore(paste)}>
                  Restore from pasted text
                </Button>
              </div>
            )}
          </div>
          {storage.load(PRE_V2_KEY) !== undefined && (
            <Row label="Your data from before the update" hint="Kept exactly as it was before CourseFlow's new version converted it. Restore it here, or keep the file, if anything looks wrong.">
              <Button
                size="sm"
                icon={<Download size={14} />}
                onClick={async () => {
                  const r = await saveTextFile(`courseflow-before-update-${todayKey()}.json`, JSON.stringify(storage.load(PRE_V2_KEY), null, 2))
                  toast(r === 'saved' ? 'Saved' : r === 'declined' ? 'Download cancelled' : 'Downloads are not available here', r === 'saved' ? 'success' : 'info')
                }}
              >
                Download
              </Button>
            </Row>
          )}
        </Card>

        <Card id="export" title="Spreadsheet export">
          <p className="py-2 text-[13px] text-zinc-500">CSV files for a spreadsheet. Times are in minutes. A full backup is the JSON file above.</p>
          {([['lectures', 'Lectures', 'Every planned lecture: course, length, day it is planned for, and whether it is watched.'], ['homework', 'Homework', 'Every unit: its reading, questions and whether it is done.']] as const).map(([id, label, hint]) => (
            <Row key={id} label={label} hint={hint}>
              <Button size="sm" icon={<FileSpreadsheet size={14} />} onClick={async () => {
                const { plannerCsv } = await import('../courseplanner/CourseFlow')
                const r = await saveTextFile(`courseflow-${id}-${todayKey()}.csv`, plannerCsv(id), 'text/csv')
                if (r === 'saved') toast(`${label} exported`)
                else if (r === 'declined') toast('Download cancelled', 'info')
                else toast('Downloads are not available here.', 'error')
              }}>Export CSV</Button>
            </Row>
          ))}
          {CSV_EXPORTS.filter((x) => (x.id !== 'plans' && x.id !== 'tasks') || data.plans.length > 0).map((x) => (
            <Row key={x.id} label={x.label} hint={x.hint}>
              <Button
                size="sm"
                icon={<FileSpreadsheet size={14} />}
                onClick={async () => {
                  const r = await saveTextFile(`courseflow-${x.file}-${todayKey()}.csv`, x.build(getState()), 'text/csv')
                  if (r === 'saved') toast(`${x.label} exported`)
                  else if (r === 'declined') toast('Download cancelled', 'info')
                  else toast('Downloads are not available here.', 'error')
                }}
              >
                Export CSV
              </Button>
            </Row>
          ))}
        </Card>

        <Card id="about" title="About">
          <div className="space-y-2 py-3 text-sm text-zinc-600 dark:text-zinc-400">
            <p>CourseFlow 1.0, data format version {SCHEMA_VERSION}.</p>
            <p>
              The site comes with your courses’ lecture lists, the questions printed in your books and the syllabi you gave. Notes, playlists, your own questions and study time are what you add, and every figure is worked out from what you do here.
            </p>
            <p>
              Keyboard: <kbd className="kbd">Ctrl</kbd> <kbd className="kbd">K</kbd> or <kbd className="kbd">/</kbd> to search, <kbd className="kbd">Esc</kbd> to close dialogs.{' '}
              <Link to="/search" className="text-accent-400 underline underline-offset-2">
                Search page
              </Link>
            </p>
            <ProblemReport />
          </div>
        </Card>
        <Card id="reset" title="Reset and restore" danger>
          <Row label="Reset" hint={SYNC_CONFIGURED ? 'Start over, begin a new term or delete all your data, on every device. You see what goes first, and can undo it.' : 'Start over, begin a new term or delete all your data. You see what goes first, and can undo it.'}>
            <Button size="sm" variant="danger" icon={<RotateCcw size={14} />} onClick={() => setResetting(true)}>Reset…</Button>
          </Row>
          <Row label="Restore the site’s content" hint="Brings back any syllabus, book question or playlist that came with the site and is missing. Your own data is not touched.">
            <RestoreButton />
          </Row>
          <RecentlyCleared />
        </Card>
        <ResetDialog open={resetting} onClose={() => setResetting(false)} />
      </div>
      </Finding.Provider>
      </div>
    </div>
  )
}
