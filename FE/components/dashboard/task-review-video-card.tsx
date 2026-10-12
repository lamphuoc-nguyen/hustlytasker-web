"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { AlertTriangle, FileText, Video } from "lucide-react"

import { cn } from "@/lib/utils"
import { useSignedHlsPlayback } from "@/lib/hooks/use-signed-hls"
import { getReviewAssetForTask, getReviewImageViewUrl, getReviewPlaybackTicket } from "@/lib/api"
import type { ReviewPipelineStatus, ReviewState, TaskReviewAssetResponse } from "@/lib/api"
import { Button, buttonVariants } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"

/** Re-check while a version is still uploading/encoding — only while the sheet is open. */
const POLL_INTERVAL_MS = 5000

const REVIEW_STATE_LABELS: Record<ReviewState, string> = {
  DRAFT: "Draft",
  AWAITING_REVIEW: "Awaiting review",
  CHANGES_REQUESTED: "Changes requested",
  APPROVED: "Approved",
}

function isInFlight(status: ReviewPipelineStatus): boolean {
  return status === "UPLOADING" || status === "UPLOADED" || status === "PROCESSING"
}

function formatDuration(ms: number | null): string | null {
  if (ms === null || ms <= 0) return null
  const total = Math.round(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`
}

/**
 * The task's current review video, inline in the task details sheet — a quick look without leaving the board.
 * Comments, uploads and approve/send stay on the full Video Review page, which "Open review" links to.
 */
export default function TaskReviewVideoCard({
  taskId,
  refreshKey = 0,
  onVersionReady,
  uploadPercent = null,
}: {
  taskId: string
  /** Bump to re-read right away — e.g. after an upload started from the sheet's Delivery card finishes. */
  refreshKey?: number
  /** Fires when a version this card watched in flight turns READY (the backend then moves the task into review). */
  onVersionReady?: () => void
  /**
   * Progress (0–100) of an upload the sheet is sending for this task right now. The server only knows a version is
   * still UPLOADING, not how far along it is — without this the card shows a bare spinner for the whole transfer.
   */
  uploadPercent?: number | null
}) {
  const [loaded, setLoaded] = useState<{ taskId: string; asset: TaskReviewAssetResponse | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  const onVersionReadyRef = useRef(onVersionReady)
  useEffect(() => {
    onVersionReadyRef.current = onVersionReady
  })
  // The version last seen uploading/processing — READY on that same version is the transition worth reporting.
  const watchedVersionRef = useRef<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getReviewAssetForTask(taskId)
      .then(({ data }) => {
        if (cancelled) return
        setLoaded({ taskId, asset: data })
        setError(null)
        if (data && isInFlight(data.pipelineStatus)) {
          watchedVersionRef.current = data.versionId
        } else if (data && data.pipelineStatus === "READY" && watchedVersionRef.current === data.versionId) {
          watchedVersionRef.current = null
          onVersionReadyRef.current?.()
        }
      })
      .catch(() => {
        // Backend messages are Vietnamese; this card only needs to say the video didn't load.
        if (!cancelled) setError("Couldn't load the review video.")
      })
    return () => {
      cancelled = true
    }
  }, [taskId, reloadToken, refreshKey])

  // Only trust data for the task the sheet is showing — never flash the previous task's video.
  const current = loaded && loaded.taskId === taskId ? loaded : null
  const asset = current?.asset ?? null
  const inFlight = asset ? isInFlight(asset.pipelineStatus) : false
  const showUploadProgress = asset?.pipelineStatus === "UPLOADING" && uploadPercent != null

  useEffect(() => {
    if (!inFlight) return
    const timer = setInterval(() => setReloadToken((t) => t + 1), POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [inFlight])

  const meta = asset
    ? [
        asset.versionNumber ? `Version ${asset.versionNumber}` : null,
        formatDuration(asset.durationMs),
        asset.pipelineStatus === "READY" ? REVIEW_STATE_LABELS[asset.reviewState] : null,
      ].filter((value): value is string => Boolean(value))
    : []

  return (
    <div className="flex flex-col gap-2.5 rounded-xl border border-border px-3.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Review video</h3>
        <Link
          href={`/dashboard/tasks/${encodeURIComponent(taskId)}/review`}
          className={cn(buttonVariants({ variant: "outline", size: "xs" }), "gap-1")}
        >
          <Video className="size-3.5" />
          Open review
        </Link>
      </div>

      {error && !current ? (
        <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/40 px-3 py-2.5 text-sm">
          <span className="text-muted-foreground">{error}</span>
          <Button variant="ghost" size="xs" onClick={() => setReloadToken((t) => t + 1)}>
            Try again
          </Button>
        </div>
      ) : !current ? (
        <Skeleton className="aspect-video max-h-[320px] w-full rounded-lg" />
      ) : !asset ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-sm text-muted-foreground">
          No video submitted yet. The assignee uploads one from the review page.
        </p>
      ) : inFlight ? (
        <div className="flex aspect-video max-h-[320px] w-full flex-col items-center justify-center gap-2 rounded-lg bg-muted/40 px-4 text-center">
          <Spinner className="size-5 text-muted-foreground" />
          <p className="max-w-full truncate text-sm font-medium text-foreground">{asset.fileName}</p>
          <p className="text-xs text-muted-foreground tabular-nums">
            {asset.pipelineStatus === "PROCESSING"
              ? "Processing — this can take a few minutes."
              : showUploadProgress
                ? `Uploading… ${uploadPercent}%`
                : "Uploading…"}
          </p>
          {showUploadProgress && (
            <div className="h-1.5 w-full max-w-56 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${uploadPercent}%` }} />
            </div>
          )}
        </div>
      ) : asset.pipelineStatus === "FAILED" ? (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">{asset.fileName}</p>
            <p className="text-destructive">{asset.errorMessage ?? "This upload failed."}</p>
          </div>
        </div>
      ) : asset.mediaKind === "IMAGE" ? (
        <ReviewImage key={asset.versionId} versionId={asset.versionId} alt={asset.fileName} />
      ) : asset.mediaKind === "PDF" ? (
        // VX-E07: a PDF is read page by page on the review page, where comments pin to pages.
        <Link
          href={`/dashboard/tasks/${taskId}/review`}
          className="flex items-center gap-3 rounded-lg border border-border bg-muted/40 px-3 py-4 text-sm hover:bg-muted"
        >
          <FileText className="size-8 shrink-0 text-muted-foreground" strokeWidth={1.5} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium text-foreground">{asset.fileName}</span>
            <span className="text-xs text-muted-foreground">PDF · open the review to read and comment page by page</span>
          </span>
        </Link>
      ) : (
        <ReviewVideoPlayer key={asset.versionId} versionId={asset.versionId} />
      )}

      {asset && !inFlight && asset.pipelineStatus !== "FAILED" && (
        <p className="truncate text-xs text-muted-foreground" title={asset.fileName}>
          {asset.fileName}
          {meta.length > 0 && ` · ${meta.join(" · ")}`}
        </p>
      )}
    </div>
  )
}

function ReviewVideoPlayer({ versionId }: { versionId: string }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const loadTicket = useCallback(async () => {
    try {
      return (await getReviewPlaybackTicket(versionId)).data
    } catch {
      throw new Error("Couldn't load the video.")
    }
  }, [versionId])
  // Mints a fresh signed ticket if one expires while the sheet stays open.
  const playbackError = useSignedHlsPlayback(videoRef, versionId, loadTicket)

  return (
    <div className="flex aspect-video max-h-[320px] w-full items-center justify-center overflow-hidden rounded-lg bg-black">
      {playbackError ? (
        <p className="px-4 text-center text-sm text-white/80">{playbackError}</p>
      ) : (
        <video ref={videoRef} controls playsInline className="size-full object-contain" />
      )}
    </div>
  )
}

function ReviewImage({ versionId, alt }: { versionId: string; alt: string }) {
  const [image, setImage] = useState<{ url: string } | { error: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    getReviewImageViewUrl(versionId)
      .then(({ data }) => {
        if (!cancelled) setImage({ url: data.url })
      })
      .catch(() => {
        if (!cancelled) setImage({ error: "Couldn't load the image." })
      })
    return () => {
      cancelled = true
    }
  }, [versionId])

  return (
    <div className="flex aspect-video max-h-[320px] w-full items-center justify-center overflow-hidden rounded-lg bg-black">
      {image && "url" in image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image.url} alt={alt} className="size-full object-contain" />
      ) : image && "error" in image ? (
        <p className="px-4 text-center text-sm text-white/80">{image.error}</p>
      ) : (
        <Spinner className="size-5 text-white/70" />
      )}
    </div>
  )
}
