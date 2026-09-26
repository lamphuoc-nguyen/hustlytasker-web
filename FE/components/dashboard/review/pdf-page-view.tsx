"use client"

import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react"
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react"
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist"

import { ApiError, getReviewImageViewUrl } from "@/lib/api"
import { Button } from "@/components/ui/button"

/** "fit" = the page as wide as the viewer; a number = that share of the page's own size (1 = 100%). */
export type PdfZoom = "fit" | number

const ZOOMS: { value: PdfZoom; label: string }[] = [
  { value: "fit", label: "Fit width" },
  { value: 0.5, label: "50%" },
  { value: 0.75, label: "75%" },
  { value: 1, label: "100%" },
  { value: 1.25, label: "125%" },
  { value: 1.5, label: "150%" },
  { value: 2, label: "200%" },
]

/** Served next to the app by scripts/copy-pdf-worker.mjs, always the installed pdfjs-dist's own worker. */
const WORKER_SRC = "/pdf.worker.min.mjs"

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist")
  if (pdfjs.GlobalWorkerOptions.workerSrc !== WORKER_SRC) pdfjs.GlobalWorkerOptions.workerSrc = WORKER_SRC
  return pdfjs
}

/**
 * VX-E07 — one page of a PDF version at a time, drawn by pdf.js on a canvas: "Page n / N", previous / next, and a zoom
 * with Fit width. `overlay` sits exactly over the page (inside the same box as the canvas), so a drawing's 0..1 points
 * land on the same spot of the page at any zoom. The file is read through the version's short-lived view URL.
 */
export default function PdfPageView({
  versionId,
  page,
  onPageChange,
  canvasRef,
  overlay,
  toolbarExtra,
}: {
  versionId: string
  page: number
  onPageChange: (page: number) => void
  canvasRef: RefObject<HTMLCanvasElement | null>
  overlay?: ReactNode
  /** Shown at the right of the toolbar (e.g. how many notes are on this page). */
  toolbarExtra?: ReactNode
}) {
  const [doc, setDoc] = useState<{ versionId: string; pdf: PDFDocumentProxy } | null>(null)
  const [error, setError] = useState<{ versionId: string; message: string } | null>(null)
  const [zoom, setZoom] = useState<PdfZoom>("fit")
  const [width, setWidth] = useState(0)
  const [rendering, setRendering] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  // The draw in flight. pdf.js refuses a second render on a canvas until the first has settled, even a cancelled one.
  const renderRef = useRef<RenderTask | null>(null)

  const pdf = doc?.versionId === versionId ? doc.pdf : null
  const loadError = error?.versionId === versionId ? error.message : null
  const pageCount = pdf?.numPages ?? 0

  // The document, once per version.
  useEffect(() => {
    let cancelled = false
    let loaded: PDFDocumentProxy | null = null
    async function run() {
      try {
        const [{ data }, pdfjs] = await Promise.all([getReviewImageViewUrl(versionId), loadPdfjs()])
        // The PDF is whatever a teammate uploaded, opened in a reviewer's signed-in session, so pdf.js must stay on a
        // release past GHSA-hq66-cqwq-w95j (>= 6.2.108: a crafted PDF could run script). Pages only ever paint to a
        // canvas here — no text/annotation layer, no PDF scripting.
        const task = pdfjs.getDocument({ url: data.url })
        loaded = await task.promise
        if (cancelled) {
          void loaded.loadingTask.destroy()
          return
        }
        setDoc({ versionId, pdf: loaded })
      } catch (err) {
        if (!cancelled) {
          setError({
            versionId,
            message: err instanceof ApiError ? err.message : "Couldn't open this PDF. Try reloading the page.",
          })
        }
      }
    }
    void run()
    return () => {
      cancelled = true
      if (loaded) void loaded.loadingTask.destroy()
    }
  }, [versionId])

  // Fit width follows the viewer's width.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setWidth(el.clientWidth))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  // Keep the page inside the document (a newer version may be shorter).
  const safePage = pageCount > 0 ? Math.min(Math.max(page, 1), pageCount) : page
  const pageOutOfRange = pageCount > 0 && safePage !== page
  useEffect(() => {
    if (pageOutOfRange) onPageChange(safePage)
  }, [pageOutOfRange, safePage, onPageChange])

  // Draw the page. A new render cancels the one still running.
  useEffect(() => {
    if (!pdf || width === 0) return
    let cancelled = false
    async function run() {
      if (!pdf) return
      setRendering(true)
      try {
        const previous = renderRef.current
        if (previous) {
          previous.cancel()
          await previous.promise.catch(() => {})
        }
        if (cancelled) return
        const pdfPage = await pdf.getPage(safePage)
        if (cancelled) return
        const base = pdfPage.getViewport({ scale: 1 })
        const scale = zoom === "fit" ? Math.max((width - 32) / base.width, 0.1) : zoom
        const viewport = pdfPage.getViewport({ scale })
        const canvas = canvasRef.current
        if (!canvas) return
        const ratio = window.devicePixelRatio || 1
        canvas.width = Math.floor(viewport.width * ratio)
        canvas.height = Math.floor(viewport.height * ratio)
        canvas.style.width = `${Math.floor(viewport.width)}px`
        canvas.style.height = `${Math.floor(viewport.height)}px`
        const task = pdfPage.render({
          canvas,
          viewport,
          transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
        })
        renderRef.current = task
        await task.promise
      } catch (err) {
        // A cancelled render is the normal result of turning the page quickly.
        if ((err as { name?: string })?.name !== "RenderingCancelledException" && !cancelled) {
          setError({ versionId, message: "Couldn't draw this page." })
        }
      } finally {
        if (!cancelled) setRendering(false)
      }
    }
    void run()
    return () => {
      cancelled = true
      renderRef.current?.cancel()
    }
  }, [pdf, safePage, zoom, width, canvasRef, versionId])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border bg-muted/60">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-2 text-sm">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Previous page"
          disabled={!pdf || safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          <ChevronLeft className="size-4" />
        </Button>
        <span className="tabular-nums" aria-live="polite">
          Page {pdf ? safePage : "–"} / {pdf ? pageCount : "–"}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Next page"
          disabled={!pdf || safePage >= pageCount}
          onClick={() => onPageChange(safePage + 1)}
        >
          <ChevronRight className="size-4" />
        </Button>
        {rendering && <Loader2 className="size-3.5 animate-spin text-muted-foreground" aria-label="Drawing the page" />}
        <div className="ml-auto flex items-center gap-2">
          {toolbarExtra}
          <select
            aria-label="Zoom"
            value={String(zoom)}
            onChange={(e) => setZoom(e.target.value === "fit" ? "fit" : Number(e.target.value))}
            className="h-8 rounded-lg border border-border bg-background px-2 text-sm"
          >
            {ZOOMS.map((z) => (
              <option key={z.label} value={String(z.value)}>
                {z.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto p-4">
        {loadError ? (
          <p className="text-sm text-destructive">{loadError}</p>
        ) : !pdf ? (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            Opening the PDF…
          </p>
        ) : null}
        {/* The overlay measures the canvas's box inside this relative wrapper. */}
        <div className={pdf && !loadError ? "relative mx-auto w-fit bg-white shadow-sm" : "hidden"}>
          <canvas ref={canvasRef} className="block" />
          {overlay}
        </div>
      </div>
    </div>
  )
}
