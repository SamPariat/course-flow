import { useEffect, useRef, useState } from 'react'
import { useLinkedBook } from '../../lib/bookFiles'

/** The first page of your own PDF of a book. Without the file, the book's name stands in. */
export function BookCover({ bookId, name, className = '' }: { bookId: string; name: string; className?: string }) {
  const linked = useLinkedBook(bookId)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [drawn, setDrawn] = useState(false)
  useEffect(() => {
    if (!linked || !canvas.current) return
    const signal = { cancelled: false }
    void import('../../lib/pdfView')
      .then(async (m) => { await m.renderPage(await m.openPdf(bookId, linked.file), 1, canvas.current!, 132, signal); if (!signal.cancelled) setDrawn(true) })
      .catch(() => undefined)
    return () => { signal.cancelled = true }
  }, [linked, bookId])
  return (
    <span aria-hidden className={`relative flex h-[92px] w-[66px] shrink-0 items-end overflow-hidden rounded-[3px] bg-[#0c0a09] p-1.5 text-[11px] leading-tight text-zinc-500 shadow-[inset_-1px_2px_6px_rgb(0_0_0/0.8)] ${className}`}>
      {!drawn && name}
      <canvas ref={canvas} className={`absolute inset-0 h-full w-full object-cover object-top ${drawn ? '' : 'opacity-0'}`} />
    </span>
  )
}
