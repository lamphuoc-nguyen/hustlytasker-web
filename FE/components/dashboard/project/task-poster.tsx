"use client"

import { useState } from "react"
import { FileText, FolderKanban, Play } from "lucide-react"

import type { TaskKind, TaskMediaOutput } from "@/lib/api"
import { cn } from "@/lib/utils"
import { muxThumbnailUrl } from "@/lib/video-preview"

/** Video types get the play placeholder; anything else (briefs, documents) the document one. */
const DOCUMENT_TYPES = new Set(["Document", "Carousel"])

/** 83000 → "1:23", 3723000 → "1:02:03". */
export function formatDuration(ms: number) {
  const total = Math.round(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, "0")
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`
}

/**
 * A task's picture: the signed Mux poster of its first ready video, or a type placeholder when it has none
 * (or the signed URL has expired). Shared by the project list row and the board card; `showDuration`
 * overlays the video length on the board's large thumbnail.
 */
export default function TaskPoster({
  type,
  kind,
  summary,
  showDuration = false,
  className,
  iconClassName,
}: {
  type: string
  /** The task's kind (VX-D26): a document or an empty parent gets its own placeholder. Outputs pass none. */
  kind?: TaskKind
  /** A task summary or one of its outputs — both carry the poster pair and its duration. */
  summary: Pick<TaskMediaOutput, "playbackId" | "thumbnailToken" | "durationMs"> | undefined
  showDuration?: boolean
  className?: string
  iconClassName?: string
}) {
  const [broken, setBroken] = useState(false)
  const Placeholder =
    kind === "DOCUMENT" || DOCUMENT_TYPES.has(type) ? FileText : kind === "PARENT" ? FolderKanban : Play
  const poster =
    summary?.playbackId && summary.thumbnailToken && !broken
      ? muxThumbnailUrl(summary.playbackId, summary.thumbnailToken)
      : null

  return (
    <span
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden bg-secondary text-secondary-foreground",
        className
      )}
    >
      {poster ? (
        // eslint-disable-next-line @next/next/no-img-element -- signed Mux URL, not an optimisable static asset
        <img src={poster} alt="" loading="lazy" onError={() => setBroken(true)} className="size-full object-cover" />
      ) : (
        <Placeholder className={cn("size-4", iconClassName)} />
      )}
      {showDuration && summary?.durationMs != null && (
        <span className="absolute right-1.5 bottom-1.5 rounded bg-black/70 px-1 py-px text-[10px] font-medium text-white tabular-nums">
          {formatDuration(summary.durationMs)}
        </span>
      )}
    </span>
  )
}
