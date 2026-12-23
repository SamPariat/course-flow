/** "Use my files": choose your video files for a course, check which file is which lecture, then save. */
import { useEffect, useRef, useState } from 'react'
import { TriangleAlert } from 'lucide-react'
import type { PlaylistVideo, Resource } from '../../types/models'
import { lectureName, lengthText } from '../../lib/classroom'
import { lengthDiffers, matchFiles } from '../../lib/lectureMatch'
import {
  canKeepFolder, forgetMatches, matchesOf, pickFolder, readFolder, reopenFolder, saveMatches, useMatchCount, videosOf, openFiles,
} from '../../lib/lectureFiles'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'

/** A video file's length in seconds; 0 when the browser cannot tell. */
function videoLength(file: File): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement('video')
    const url = URL.createObjectURL(file)
    const end = (n: number) => {
      window.clearTimeout(timer)
      v.onloadedmetadata = v.onerror = null
      v.removeAttribute('src')
      v.load()
      URL.revokeObjectURL(url)
      resolve(n)
    }
    const timer = window.setTimeout(() => end(0), 8000)
    v.preload = 'metadata'
    v.onloadedmetadata = () => end(Number.isFinite(v.duration) ? v.duration : 0)
    v.onerror = () => end(0)
    v.src = url
  })
}

interface Review {
  files: Map<string, File>
  folder?: FileSystemDirectoryHandle
  /** lecture id → path */
  matches: Record<string, string>
  /** The matched lectures, those to check first. Fixed, so a row does not move while you change it. */
  order: string[]
}

const label = (v: PlaylistVideo) => {
  const { num, name } = lectureName(v.title)
  return num ? `Lect ${num} ${name}` : name
}

export function MyFilesDialog({ res, open, onClose }: { res: Resource; open: boolean; onClose: () => void }) {
  const videos = res.videos ?? []
  const byId = new Map(videos.map((v) => [v.id, v]))
  const kept = useMatchCount(res.id)
  const [review, setReview] = useState<Review | null>(null)
  const [checking, setChecking] = useState<{ done: number; of: number } | null>(null)
  const [lengths, setLengths] = useState<Record<string, number>>({})
  const [problem, setProblem] = useState('')
  const [showRest, setShowRest] = useState(false)
  const folderInput = useRef<HTMLInputElement>(null)
  const filesInput = useRef<HTMLInputElement>(null)
  const run = useRef(0)

  const reset = () => { run.current++; setReview(null); setChecking(null); setProblem(''); setShowRest(false) }
  useEffect(reset, [open, res.id])

  const took = async (files: Map<string, File>, folder?: FileSystemDirectoryHandle) => {
    reset()
    const mine = run.current
    if (!files.size) return setProblem('There are no video files there (mp4, m4v, mkv, webm, mov).')
    const matches = matchFiles(videos, [...files.keys()])
    // What you saved before wins over a fresh guess.
    for (const [id, path] of Object.entries(matchesOf(res.id))) {
      if (!files.has(path) || !byId.has(id)) continue
      for (const other of Object.keys(matches)) if (matches[other] === path) delete matches[other]
      matches[id] = path
    }
    const ids = videos.filter((v) => matches[v.id]).map((v) => v.id)
    const found: Record<string, number> = {}
    let next = 0
    let done = 0
    setChecking({ done: 0, of: ids.length })
    await Promise.all(Array.from({ length: 4 }, async () => {
      while (next < ids.length && run.current === mine) {
        const path = matches[ids[next++]]
        found[path] = await videoLength(files.get(path)!)
        if (run.current === mine) setChecking({ done: ++done, of: ids.length })
      }
    }))
    if (run.current !== mine) return
    const off = (id: string) => lengthDiffers(byId.get(id)!.sec, found[matches[id]] ?? 0, byId.get(id)!.approx)
    setLengths(found)
    setChecking(null)
    setReview({ files, folder, matches, order: [...ids].sort((a, b) => Number(off(b)) - Number(off(a))) })
  }

  const chooseFolder = async () => {
    if (!canKeepFolder()) return folderInput.current?.click()
    try {
      const folder = await pickFolder()
      await took(await readFolder(folder), folder)
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      folderInput.current?.click()
    }
  }

  const assign = (id: string, path: string) => {
    if (!review) return
    const matches = { ...review.matches }
    for (const other of Object.keys(matches)) if (matches[other] === path) delete matches[other]
    if (path) matches[id] = path
    else delete matches[id]
    setReview({ ...review, matches })
    if (path && lengths[path] === undefined) void videoLength(review.files.get(path)!).then((n) => setLengths((l) => ({ ...l, [path]: n })))
  }

  const count = review ? Object.keys(review.matches).length : 0
  const unused = review ? review.files.size - count : 0
  const differing = review ? Object.entries(review.matches).filter(([id, path]) => lengthDiffers(byId.get(id)!.sec, lengths[path] ?? 0, byId.get(id)!.approx)).length : 0
  const rest = review ? videos.filter((v) => !review.order.includes(v.id)) : []

  const save = () => {
    if (!review || !count) return
    saveMatches(res.id, review.matches, review.files, review.folder)
    onClose()
  }

  const row = (v: PlaylistVideo, testid?: string) => {
    const path = review!.matches[v.id] ?? ''
    const actual = path ? lengths[path] ?? 0 : 0
    const off = !!path && lengthDiffers(v.sec, actual, v.approx)
    return (
      <li key={v.id} data-testid={testid} className="space-y-1 py-2.5">
        <p className="text-[13.5px] break-words text-zinc-100">{label(v)}</p>
        <p className={`num flex items-center gap-1.5 text-[12px] ${off ? 'text-marigold-400' : 'text-zinc-500'}`}>
          {off && <TriangleAlert size={13} className="shrink-0" aria-hidden />}
          <span>Lecture {lengthText(v.sec, v.approx)}{path ? `, your file ${actual ? lengthText(actual) : 'of unknown length'}` : ''}{off ? '. Check this one.' : ''}</span>
        </p>
        <FileSelect label={`File for ${label(v)}`} value={path} files={review!.files} onChange={(p) => assign(v.id, p)} />
      </li>
    )
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Use my files"
      description={<>{res.title}. Nothing is uploaded: the files stay on this computer, and only which file is which lecture is remembered, in this browser.</>}
      size="lg"
      footer={review ? (
        <>
          <Button variant="ghost" onClick={reset}>Choose again</Button>
          <Button variant="primary" onClick={save} disabled={!count}>Save {count} {count === 1 ? 'match' : 'matches'}</Button>
        </>
      ) : undefined}
    >
      <input ref={folderInput} data-testid="pick-folder" type="file" className="hidden" {...{ webkitdirectory: '' }} multiple onChange={(e) => { if (e.target.files) void took(videosOf(e.target.files)); e.target.value = '' }} />
      <input ref={filesInput} data-testid="pick-files" type="file" className="hidden" accept="video/*,.mkv" multiple onChange={(e) => { if (e.target.files) void took(videosOf(e.target.files)); e.target.value = '' }} />

      {checking ? (
        <p role="status" className="py-6 text-center text-[13.5px] text-zinc-400">Checking lengths {checking.done} of {checking.of}…</p>
      ) : !review ? (
        <div className="space-y-3 text-[13.5px] text-zinc-300">
          <p>Play this course from video files you have, at up to 4x, paid lectures too. A folder synced by Google Drive on this computer works like any other.</p>
          <p className="text-zinc-400">Files are matched by the number and name in their file names, then by length. You see every match before it is saved.</p>
          {problem && <p role="alert" className="text-marigold-400">{problem}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={chooseFolder}>Choose a folder</Button>
            <Button onClick={() => filesInput.current?.click()}>Choose files</Button>
          </div>
          {kept > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-zinc-800 pt-3">
              <p className="min-w-0 flex-1 text-zinc-400">{kept} {kept === 1 ? 'lecture has' : 'lectures have'} a file now. Saving a new choice replaces these.</p>
              <Button size="sm" variant="ghost" onClick={() => { forgetMatches(res.id); onClose() }}>Forget these files</Button>
            </div>
          )}
        </div>
      ) : (
        <div>
          <p className="text-[14px] font-medium text-zinc-100">Matched {count} of {videos.length} lectures</p>
          <p className="num text-[12.5px] text-zinc-400">
            {unused > 0 && <span className="mr-3">{unused} {unused === 1 ? 'file is' : 'files are'} not used</span>}
            {differing > 0 && <span className="text-marigold-400">{differing} {differing === 1 ? 'length differs' : 'lengths differ'}</span>}
          </p>
          <ul className="divide-y divide-zinc-800">{review.order.map((id) => row(byId.get(id)!, 'match-row'))}</ul>
          {rest.length > 0 && (
            <div className="border-t border-zinc-800 pt-2">
              <button type="button" aria-expanded={showRest} onClick={() => setShowRest((x) => !x)} className="text-[13px] text-accent-300 hover:underline max-md:h-11">
                {showRest ? 'Hide' : 'Show'} the {rest.length} {rest.length === 1 ? 'lecture' : 'lectures'} without a file
              </button>
              {showRest && <ul className="divide-y divide-zinc-800">{rest.map((v) => row(v))}</ul>}
            </div>
          )}
        </div>
      )}
    </Dialog>
  )
}

/** The files are listed only once you reach for the menu: a few hundred lectures each listing a few hundred files is too much. */
function FileSelect({ label: name, value, files, onChange }: { label: string; value: string; files: Map<string, File>; onChange: (path: string) => void }) {
  const [full, setFull] = useState(false)
  const paths = full ? [...files.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })) : value ? [value] : []
  return (
    <select aria-label={name} value={value} onFocus={() => setFull(true)} onPointerDown={() => setFull(true)} onChange={(e) => onChange(e.target.value)} className="field h-9 w-full py-0 text-[12.5px] max-md:h-11">
      <option value="">No file</option>
      {paths.map((p) => <option key={p} value={p}>{p}</option>)}
    </select>
  )
}

/** Shown on a lecture whose file is known but not open in this visit. */
export function ReopenFiles({ courseId, path }: { courseId: string; path: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [failed, setFailed] = useState(false)
  const folderPath = path.includes('/')
  const open = async () => { if (!(await reopenFolder(courseId, true))) input.current?.click() }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2.5">
      <p className="min-w-0 flex-1 text-[13px] break-words text-zinc-300">
        You have a file for this lecture: <span className="text-zinc-100">{path.slice(path.lastIndexOf('/') + 1)}</span>.
        {failed ? <span className="block text-marigold-400">It was not in what you chose. Choose the {folderPath ? 'folder' : 'file'} that holds it.</span> : ' Open it to play it here.'}
      </p>
      <Button size="sm" onClick={open}>Open your {folderPath ? 'folder' : 'files'}</Button>
      <input ref={input} data-testid="reopen-files" type="file" className="hidden" multiple {...(folderPath ? { webkitdirectory: '' } : { accept: 'video/*,.mkv' })}
        onChange={(e) => {
          const files = e.target.files ? videosOf(e.target.files) : new Map<string, File>()
          const name = path.slice(path.lastIndexOf('/') + 1)
          setFailed(![...files.keys()].some((p) => p === path || p.slice(p.lastIndexOf('/') + 1) === name))
          openFiles(courseId, files)
          e.target.value = ''
        }} />
    </div>
  )
}
