import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, FileUp, LocateFixed, Unlink } from 'lucide-react'
import type { CatalogBook, PageBox } from '../../lib/bookQuestions'
import { linkBook, unlinkBook, type LinkedBook } from '../../lib/bookFiles'
import { closePdf, openPdf, pageCount, renderPage } from '../../lib/pdfView'
import { Button } from '../ui/Button'

const fmtMB = (n: number) => `${(n / 1048576).toFixed(n > 10485760 ? 0 : 1)} MB`

/** Pick the owner's PDF of a book; it must be the same file the questions were mapped to (same page count). */
export function LinkBookPdf({ bookId, book, size = 'md', label }: { bookId: string; book: CatalogBook; size?: 'sm' | 'md'; label?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const pick = async (file: File | undefined) => {
    if (!file) return
    setBusy(true)
    setError(undefined)
    try {
      const pages = await pageCount(file)
      if (pages !== book.pages) {
        setError(`That PDF has ${pages} pages, but the questions were mapped to your ${book.short} file (${book.pages} pages): ${book.file}. Choose that file.`)
        return
      }
      await linkBook({ bookId, name: file.name, size: file.size, pages, linkedAt: new Date().toISOString(), file })
    } catch (e) {
      setError(e instanceof Error && /pdf|password|invalid/i.test(e.message) ? 'That file could not be opened as a PDF.' : `The PDF could not be kept on this device${e instanceof Error ? `: ${e.message}` : ''}.`)
    } finally {
      setBusy(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <input ref={input} type="file" accept="application/pdf,.pdf" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void pick(e.target.files?.[0])} />
      <Button size={size === 'sm' ? 'sm' : 'md'} variant={size === 'sm' ? 'ghost' : 'primary'} icon={<FileUp size={size === 'sm' ? 13 : 15} />} disabled={busy} onClick={() => input.current?.click()}>
        {busy ? 'Checking the PDF…' : (label ?? `Choose your ${book.short} PDF`)}
      </Button>
      {error && (
        <span role="alert" className="max-w-md text-[12.5px] text-red-400">
          {error}
        </span>
      )}
    </span>
  )
}

/** One page of the owner's own PDF, with the question outlined and in view. */
export function BookPageView({ bookId, book, page, box, linked, label }: { bookId: string; book: CatalogBook; page: number; box: PageBox | null; linked: LinkedBook; label: string }) {
  const wrap = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [width, setWidth] = useState(0)
  const [shown, setShown] = useState(page)
  const [jump, setJump] = useState('')
  const [height, setHeight] = useState(0)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')

  useEffect(() => setShown(page), [page])

  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(Math.floor(el.clientWidth)))
    ro.observe(el)
    setWidth(Math.floor(el.clientWidth))
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!width || !canvas.current) return
    const signal = { cancelled: false }
    setState('loading')
    openPdf(bookId, linked.file)
      .then((doc) => renderPage(doc, shown, canvas.current!, width, signal))
      .then((h) => {
        if (signal.cancelled) return
        setHeight(h)
        setState('ready')
      })
      .catch((e: unknown) => {
        if (signal.cancelled) return
        setError(e instanceof Error ? e.message : String(e))
        setState('error')
      })
    return () => {
      signal.cancelled = true
    }
  }, [bookId, linked.file, shown, width])

  // Bring the question into view once its page is drawn (inside the page frame, then in the window on small screens).
  const outline = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (state !== 'ready' || shown !== page || !scroller.current) return
    scroller.current.scrollTop = box ? Math.max(0, box[1] * height - 16) : 0
    const r = outline.current?.getBoundingClientRect()
    if (r && r.bottom > window.innerHeight) outline.current!.scrollIntoView({ block: 'center' })
  }, [state, shown, page, box, height])

  const onPage = shown === page && box
  return (
    <div className="mt-3">
      <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-zinc-400">
        <span>
          Page {shown} of {linked.pages}
          {shown !== page && <span className="text-zinc-500"> (the question starts on page {page})</span>}
        </span>
        <span className="ml-auto flex flex-wrap items-center gap-1">
          <Button size="sm" variant="ghost" icon={<ChevronLeft size={14} />} disabled={shown <= 1} onClick={() => setShown((p) => p - 1)}>
            Previous page
          </Button>
          <Button size="sm" variant="ghost" icon={<ChevronRight size={14} />} disabled={shown >= linked.pages} onClick={() => setShown((p) => p + 1)}>
            Next page
          </Button>
          <form
            className="flex items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault()
              const n = Math.round(Number(jump))
              if (n >= 1 && n <= linked.pages) { setShown(n); setJump('') }
            }}
          >
            <input className="field num h-7 w-16 px-1.5 py-0 text-center text-[12.5px]" inputMode="numeric" placeholder="Page" aria-label={`Go to page (1 to ${linked.pages})`} value={jump} onChange={(e) => setJump(e.target.value.replace(/[^\d]/g, ''))} />
            <Button size="sm" variant="ghost" type="submit" disabled={!jump}>Go</Button>
          </form>
          {shown !== page && (
            <Button size="sm" variant="ghost" icon={<LocateFixed size={14} />} onClick={() => setShown(page)}>
              Back to the question
            </Button>
          )}
        </span>
      </div>
      <div ref={wrap} className="relative overflow-hidden rounded-md border border-zinc-800 bg-white">
        <div ref={scroller} className="max-h-[min(78vh,60rem)] overflow-y-auto" tabIndex={0} aria-label={`${book.short}, page ${shown}`}>
          <div className="relative" style={{ height: height || undefined, minHeight: height ? undefined : 240 }}>
            <canvas ref={canvas} role="img" aria-label={`${book.short}, page ${shown}${onPage ? `, with ${label} outlined` : ''}`} className="block" />
            {onPage && state === 'ready' && (
              <div
                ref={outline}
                aria-hidden
                className="pointer-events-none absolute rounded-[3px] border-2 border-accent-500 bg-accent-500/10 shadow-[0_0_0_9999px_rgb(9_12_16/0.28)]"
                style={{ left: `${box[0] * 100}%`, top: `${box[1] * 100}%`, width: `${(box[2] - box[0]) * 100}%`, height: `${(box[3] - box[1]) * 100}%` }}
              />
            )}
          </div>
        </div>
        {state === 'loading' && <p className="absolute inset-x-0 top-0 bg-zinc-900/80 px-3 py-2 text-[12.5px] text-zinc-300">Opening page {shown}…</p>}
        {state === 'error' && (
          <p role="alert" className="absolute inset-x-0 top-0 bg-zinc-900 px-3 py-2 text-[12.5px] text-red-300">
            Page {shown} could not be drawn ({error}).
          </p>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[12px] text-zinc-500">
        <span>
          {onPage ? 'The outline marks the question. ' : page === shown && !box ? 'The question is on this page. ' : ''}
          From your file {linked.name} ({fmtMB(linked.size)}), kept on this device only.
        </span>
        <Button
          size="sm"
          variant="ghost"
          icon={<Unlink size={13} />}
          className="ml-auto"
          onClick={() => {
            closePdf(bookId)
            void unlinkBook(bookId)
          }}
        >
          Remove the PDF from this device
        </Button>
      </div>
    </div>
  )
}
