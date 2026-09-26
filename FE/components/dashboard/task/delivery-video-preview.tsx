"use client"

/** The little player beside a task's title when its delivery link points at something
 *  watchable. Everything about recognising a link — a direct file, YouTube, Drive,
 *  Frame.io — lives here; the modal only asks for the preview. */
import { useRef, useState } from "react"
import { Play } from "lucide-react"

import { cn } from "@/lib/utils"
import { getYouTubeVideoId, looksLikeVideoFile } from "@/lib/video-preview"

/** Whether to show the delivery-link video preview next to the title — a user
 *  preference, not task data, so it's remembered across the whole app rather than
 *  per task. The toggle lives in the task detail modal; the key lives here with the
 *  preview it governs. */
export const VIDEO_PREVIEW_STORAGE_KEY = "hustlytasker.taskDetailVideoPreviewEnabled"

/** Frame.io hosts, including the `f.io` short-link domain and subdomains
 *  (`app.`, `next.`, ...). */
const FRAME_IO_HOST_PATTERN = /^(?:[\w-]+\.)*(?:frame\.io|f\.io)$/

function parseHttpUrl(raw: string): URL | null {
  try {
    const url = new URL(raw)
    return url.protocol === "http:" || url.protocol === "https:" ? url : null
  } catch {
    return null
  }
}

/**
 * Drive file id out of any of the link shapes Drive's share menu hands out:
 * `/file/d/<id>/view`, `/open?id=<id>`, `/uc?id=<id>&export=download`. Folder
 * links (`/drive/folders/<id>`) match none of these, so they're left alone.
 */
function getDriveFileId(url: URL): string | null {
  if (!/^(?:drive|docs)\.google\.com$/.test(url.hostname.replace(/^www\./, ""))) return null
  const id = url.pathname.match(/\/file\/d\/([\w-]{10,})/)?.[1] ?? url.searchParams.get("id")
  return id && /^[\w-]{10,}$/.test(id) ? id : null
}

/**
 * What the delivery link can be rendered as: `file` is a direct video URL we
 * can drop into a `<video>`; `embed` is a third-party player we can only hand
 * to an iframe, with a static thumbnail to show before hover when the host
 * exposes one.
 */
type DeliveryPreviewSource =
  | { kind: "file"; url: string }
  | { kind: "embed"; embedUrl: string; thumbnailUrl: string | null; label: string }

function resolveDeliveryPreview(rawUrl: string | null | undefined): DeliveryPreviewSource | null {
  const trimmed = rawUrl?.trim()
  if (!trimmed) return null

  const youTubeId = getYouTubeVideoId(trimmed)
  if (youTubeId) {
    return {
      kind: "embed",
      embedUrl: `https://www.youtube.com/embed/${youTubeId}?autoplay=1&mute=1&controls=1&modestbranding=1&rel=0`,
      thumbnailUrl: `https://img.youtube.com/vi/${youTubeId}/mqdefault.jpg`,
      label: "YouTube",
    }
  }

  const url = parseHttpUrl(trimmed)
  if (url) {
    const driveFileId = getDriveFileId(url)
    if (driveFileId) {
      return {
        kind: "embed",
        // Drive's own player. Both this and the thumbnail only resolve for
        // files shared past the owner — the thumbnail falls back on error.
        embedUrl: `https://drive.google.com/file/d/${driveFileId}/preview`,
        thumbnailUrl: `https://drive.google.com/thumbnail?id=${driveFileId}&sz=w640`,
        label: "Google Drive",
      }
    }

    // Frame.io review/presentation/share links embed as-is. There's no public
    // thumbnail endpoint, so the tile stays a labelled placeholder until hover.
    if (FRAME_IO_HOST_PATTERN.test(url.hostname.replace(/^www\./, "")) && url.pathname.length > 1) {
      return { kind: "embed", embedUrl: url.toString(), thumbnailUrl: null, label: "Frame.io" }
    }
  }

  if (looksLikeVideoFile(trimmed)) return { kind: "file", url: trimmed }
  return null
}

/**
 * Small hover-to-preview thumbnail for the delivery link, shown next to the
 * task title. Handles the shapes that link tends to take: a hosted player
 * (YouTube, Google Drive, Frame.io — swaps a static thumbnail, or a labelled
 * placeholder where the host has none, for the real embedded player on hover,
 * so its own controls give us a scrubbable progress bar for free) or a direct
 * video file URL (an actual `<video>` with a custom seek bar drawn over it,
 * since there's no player chrome to borrow).
 *
 * The tile is a fixed 16:9 and stays that way whatever the delivery's own
 * shape is — the sheet header is laid out around it, so a tile that resized
 * per task would shove the title about. Media is scaled to fit inside it
 * (`object-contain`) rather than cropped to fill it, so a vertical edit shows
 * whole, pillarboxed against the tile's black ground.
 */
export function DeliveryVideoPreview({ url }: { url: string | null }) {
  const [hovering, setHovering] = useState(false)
  const [progress, setProgress] = useState(0)
  // Tracked as the URL that failed rather than a boolean, so a new delivery
  // link gets a fresh attempt without an effect to reset it.
  const [failedThumbnail, setFailedThumbnail] = useState<string | null>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)

  const source = resolveDeliveryPreview(url)
  if (!source) return null
  const thumbnailUrl =
    source.kind === "embed" && source.thumbnailUrl !== failedThumbnail ? source.thumbnailUrl : null

  function seekFromClientX(clientX: number) {
    const track = trackRef.current
    const video = videoRef.current
    if (!track || !video || !video.duration) return
    const rect = track.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    video.currentTime = ratio * video.duration
    setProgress(ratio)
  }

  function handleSeekPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.stopPropagation()
    seekFromClientX(e.clientX)
    function onMove(ev: PointerEvent) {
      seekFromClientX(ev.clientX)
    }
    function onUp() {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
  }

  return (
    <div
      onMouseEnter={() => {
        setHovering(true)
        videoRef.current?.play().catch(() => {})
      }}
      onMouseLeave={() => {
        setHovering(false)
        const video = videoRef.current
        if (video) {
          video.pause()
          video.currentTime = 0
        }
      }}
      className="group relative aspect-video h-52 shrink-0 overflow-hidden rounded-lg border border-border bg-black"
    >
      {source.kind === "embed" ? (
        hovering ? (
          <iframe
            key={source.embedUrl}
            src={source.embedUrl}
            title={`${source.label} delivery preview`}
            className="size-full"
            allow="autoplay; encrypted-media; fullscreen"
            allowFullScreen
          />
        ) : thumbnailUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- tiny external thumbnail, not worth next/image's optimization pipeline
          <img
            src={thumbnailUrl}
            alt=""
            onError={() => setFailedThumbnail(thumbnailUrl)}
            className="size-full object-contain"
          />
        ) : (
          <div className="flex size-full items-end justify-center bg-muted pb-2">
            <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              {source.label}
            </span>
          </div>
        )
      ) : (
        <>
          <video
            ref={videoRef}
            src={source.url}
            muted
            loop
            playsInline
            preload="metadata"
            onTimeUpdate={(e) => {
              const video = e.currentTarget
              if (video.duration) setProgress(video.currentTime / video.duration)
            }}
            className="size-full object-contain"
          />
          <div
            ref={trackRef}
            onPointerDown={handleSeekPointerDown}
            className="absolute inset-x-0 bottom-0 h-2 cursor-pointer bg-black/40 opacity-0 transition-opacity group-hover:opacity-100"
          >
            <div className="h-full bg-primary" style={{ width: `${progress * 100}%` }} />
          </div>
        </>
      )}
      <Play
        className={cn(
          "pointer-events-none absolute inset-0 m-auto size-14 text-white drop-shadow transition-opacity",
          hovering ? "opacity-0" : "opacity-90"
        )}
        fill="currentColor"
      />
    </div>
  )
}
