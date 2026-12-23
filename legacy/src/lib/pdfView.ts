import type { PDFDocumentProxy } from 'pdfjs-dist'

/**
 * Opens the owner's own PDFs in the browser with pdf.js (loaded only when a book page is first shown).
 * The file is read in pieces straight from the stored Blob, so a 30-80 MB book does not have to be loaded whole.
 */
type Pdfjs = typeof import('pdfjs-dist')
let lib: Promise<Pdfjs> | null = null

function pdfjs(): Promise<Pdfjs> {
  if (!lib) {
    lib = Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]).then(([m, w]) => {
      m.GlobalWorkerOptions.workerSrc = w.default
      return m
    })
    lib.catch(() => {
      lib = null
    })
  }
  return lib
}

const base = () => (typeof document !== 'undefined' ? document.baseURI : '/')
const open = new Map<string, { blob: Blob; doc: Promise<PDFDocumentProxy> }>()

/** The document for a stored file (one per book, reused while the same file stays linked). */
export function openPdf(key: string, blob: Blob): Promise<PDFDocumentProxy> {
  const hit = open.get(key)
  if (hit && hit.blob === blob) return hit.doc
  if (hit) void hit.doc.then((d) => d.loadingTask.destroy()).catch(() => undefined)
  const doc = (async () => {
    const m = await pdfjs()
    const first = new Uint8Array(await blob.slice(0, Math.min(blob.size, 1 << 16)).arrayBuffer())
    const range = new m.PDFDataRangeTransport(blob.size, first)
    range.requestDataRange = (begin: number, end: number) => {
      void blob
        .slice(begin, end)
        .arrayBuffer()
        .then((b) => range.onDataRange(begin, new Uint8Array(b)))
    }
    return m.getDocument({
      range,
      rangeChunkSize: 1 << 18,
      disableAutoFetch: true,
      disableStream: true,
      wasmUrl: new URL('pdfjs/wasm/', base()).href,
      standardFontDataUrl: new URL('pdfjs/standard_fonts/', base()).href,
      verbosity: 0,
    }).promise
  })()
  open.set(key, { blob, doc })
  doc.catch(() => open.delete(key))
  return doc
}

export function closePdf(key: string): void {
  const hit = open.get(key)
  if (!hit) return
  open.delete(key)
  void hit.doc.then((d) => d.loadingTask.destroy()).catch(() => undefined)
}

/** Page count of a file the owner picked (to check it is the same edition and scan the questions were mapped to). */
export async function pageCount(file: Blob): Promise<number> {
  const key = `check-${Math.random()}`
  try {
    return (await openPdf(key, file)).numPages
  } finally {
    closePdf(key)
  }
}

/** Draws one page into the canvas at the given CSS width; resolves with the drawn CSS height. */
export async function renderPage(doc: PDFDocumentProxy, pageNo: number, canvas: HTMLCanvasElement, cssWidth: number, signal: { cancelled: boolean }): Promise<number> {
  const page = await doc.getPage(pageNo)
  const unit = page.getViewport({ scale: 1 })
  const scale = cssWidth / unit.width
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const vp = page.getViewport({ scale: scale * dpr })
  if (signal.cancelled) return 0
  canvas.width = Math.floor(vp.width)
  canvas.height = Math.floor(vp.height)
  canvas.style.width = `${cssWidth}px`
  canvas.style.height = `${Math.floor(vp.height / dpr)}px`
  const task = page.render({ canvas, viewport: vp })
  const poll = setInterval(() => signal.cancelled && task.cancel(), 100)
  try {
    await task.promise
  } finally {
    clearInterval(poll)
  }
  return vp.height / dpr
}
