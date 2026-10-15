"use client"

/**
 * The version badge in the task view's top bar ("V2"), Timeliner-style: it opens the list of versions — newest first,
 * who uploaded each and when — to watch an older one with its own feedback. Velox's per-cut tools (the cut's status,
 * Compare) live at the bottom of the same list.
 */
import { Check, ChevronDown, Loader2 } from "lucide-react"

import { cn } from "@/lib/utils"
import type { ReviewAssetVersionItem } from "@/lib/api"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"

const PENDING_LABELS: Record<string, string> = {
  UPLOADING: "Uploading",
  UPLOADED: "Uploaded",
  PROCESSING: "Processing",
  FAILED: "Failed",
}

function uploadedAt(iso: string) {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
}

export default function ReviewVersionsPopover({
  versions,
  currentNumber,
  value,
  onChange,
  uploaderName,
  footer,
}: {
  versions: ReviewAssetVersionItem[]
  /** The head version's number — shown while the list is still loading. */
  currentNumber: number
  /** The version on screen. */
  value: string | null
  onChange: (versionId: string) => void
  uploaderName: (userId: string | null) => string | null
  footer?: React.ReactNode
}) {
  const sorted = [...versions].sort((a, b) => b.versionNumber - a.versionNumber)
  const shown = sorted.find((v) => v.id === value)
  const number = shown?.versionNumber ?? currentNumber
  const newest = sorted[0]?.versionNumber ?? currentNumber

  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={`Version ${number} — versions`}
            className={cn(
              "inline-flex h-6 shrink-0 items-center gap-0.5 rounded-md px-1.5 text-xs font-bold transition-colors",
              number === newest ? "bg-primary/15 text-primary-ink hover:bg-primary/25" : "bg-amber-500/15 text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
            )}
          />
        }
      >
        V{number}
        {sorted.length > 1 && <ChevronDown className="size-3" />}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 gap-1 p-1.5">
        <p className="px-2 pt-1 pb-1 text-xs font-semibold text-muted-foreground">Versions</p>
        <ul className="flex max-h-80 flex-col gap-0.5 overflow-y-auto">
          {(sorted.length > 0 ? sorted : null)?.map((v) => {
            const ready = v.pipelineStatus === "READY"
            const selected = v.id === value
            const who = uploaderName(v.uploaderId)
            return (
              <li key={v.id}>
                <button
                  type="button"
                  disabled={!ready}
                  onClick={() => onChange(v.id)}
                  className={cn(
                    "flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60",
                    selected ? "bg-muted" : "hover:bg-muted/60"
                  )}
                >
                  <span className="mt-0.5 rounded-md bg-primary/15 px-1.5 py-0.5 text-[11px] font-bold text-primary-ink">
                    V{v.versionNumber}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      {v.current ? "Latest Version" : `Version ${v.versionNumber}`}
                      {!ready &&
                        (v.pipelineStatus === "FAILED" ? (
                          <span className="text-xs font-normal text-destructive">Failed</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                            <Loader2 className="size-3 animate-spin" />
                            {PENDING_LABELS[v.pipelineStatus] ?? v.pipelineStatus}
                          </span>
                        ))}
                    </span>
                    {/* R6 (V14): each version keeps its own original file name, uploader, date and comments. */}
                    <span className="truncate text-xs text-foreground/80" title={v.fileName}>
                      {v.fileName}
                    </span>
                    {who && <span className="truncate text-xs text-muted-foreground">{who}</span>}
                    <span className="text-xs text-muted-foreground">
                      {uploadedAt(v.createdAt)}
                      {v.commentCount ? ` · ${v.commentCount} ${v.commentCount === 1 ? "comment" : "comments"}` : ""}
                    </span>
                  </span>
                  {selected && <Check className="mt-1 size-3.5 shrink-0 text-primary-ink" />}
                </button>
              </li>
            )
          }) ?? <li className="px-2 py-2 text-sm text-muted-foreground">Version {currentNumber}</li>}
        </ul>
        {footer && <div className="flex flex-col gap-2 border-t border-border px-1 pt-2 pb-1">{footer}</div>}
      </PopoverContent>
    </Popover>
  )
}
