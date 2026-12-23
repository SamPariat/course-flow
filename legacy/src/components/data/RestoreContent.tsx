/** Brings back what came with the site and is gone: a card on the Dashboard while something is missing, and a row in Settings. */
import { useMemo, useState } from 'react'
import { useAppData } from '../../store/store'
import { setPrefs } from '../../store/actions'
import { missingBuiltin, restoreBuiltin } from '../../store/seed'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'

const list = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`)
const count = (n: number, one: string, many: string) => `${n.toLocaleString()} ${n === 1 ? one : many}`

export function RestoreButton({ primary }: { primary?: boolean }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  return (
    <Button size={primary ? 'md' : 'sm'} variant={primary ? 'primary' : 'secondary'} disabled={busy}
      onClick={async () => {
        setBusy(true)
        const r = await restoreBuiltin()
        setBusy(false)
        const parts = [r.syllabi && count(r.syllabi, 'syllabus', 'syllabi'), r.questions && count(r.questions, 'question', 'questions'), r.playlists && count(r.playlists, 'playlist', 'playlists')].filter(Boolean) as string[]
        if (r.error) toast(r.error, 'error')
        else toast(parts.length ? `Back: ${list(parts)}` : 'Nothing was missing', parts.length ? 'success' : 'info')
      }}>
      {busy ? 'Restoring…' : 'Restore'}
    </Button>
  )
}

export function RestoreCard() {
  const data = useAppData()
  const gone = useMemo(() => missingBuiltin(data), [data.syllabi, data.questions, data.resources, data.subjects, data.prefs]) // eslint-disable-line react-hooks/exhaustive-deps
  if (data.prefs.restoreHidden) return null
  const parts = [
    gone.syllabi.length && count(gone.syllabi.length, 'syllabus', 'syllabi'),
    gone.questions.length && `the book questions of ${count(gone.questions.length, 'subject', 'subjects')}`,
    gone.playlists.length && 'Saket Sir’s playlist',
  ].filter(Boolean) as string[]
  if (!parts.length) return null
  return (
    <section aria-label="Missing content" className="card flex flex-wrap items-center gap-x-4 gap-y-3 border-selected-line px-4 py-3.5">
      <div className="min-w-0 flex-1 basis-72">
        <h2 className="text-[15px] font-medium text-zinc-100">Some of the site’s content is missing</h2>
        <p className="mt-0.5 text-[13px] text-zinc-400">{list(parts).replace(/^./, (c) => c.toUpperCase())} can be brought back. Your own data is not touched.</p>
      </div>
      <Button variant="ghost" onClick={() => setPrefs({ restoreHidden: true })}>Not now</Button>
      <RestoreButton primary />
    </section>
  )
}
