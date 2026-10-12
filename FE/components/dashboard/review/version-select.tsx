"use client"

import type { ReviewAssetVersionItem } from "@/lib/api"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

/** What a cut is doing when it isn't ready to watch — listed, but not openable. */
const PENDING_LABELS: Record<string, string> = {
  UPLOADING: "Uploading",
  UPLOADED: "Uploaded",
  PROCESSING: "Processing",
  FAILED: "Failed",
}

/** VX-REVIEW-VERSIONS-001 — "18 Sep, 10:32": the day and the time, because two cuts often land on the same day. */
function uploadedAt(iso: string) {
  const at = new Date(iso)
  return `${at.toLocaleDateString("en-GB", { day: "numeric", month: "short" })}, ${at.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  })}`
}

export function versionLabel(v: Pick<ReviewAssetVersionItem, "versionNumber">) {
  return `Version ${v.versionNumber}`
}

/**
 * The cut being reviewed: newest first, the head marked "latest". Older cuts stay selectable with their own feedback;
 * a version still encoding (or failed) is listed but can't be opened.
 */
export default function VersionSelect({
  versions,
  value,
  onChange,
  className,
  ariaLabel = "Version",
}: {
  versions: ReviewAssetVersionItem[]
  value: string | null
  onChange: (versionId: string) => void
  className?: string
  ariaLabel?: string
}) {
  const sorted = [...versions].sort((a, b) => b.versionNumber - a.versionNumber)
  const items = sorted.map((v) => ({ value: v.id, label: versionLabel(v) }))
  return (
    <Select items={items} value={value} onValueChange={(next) => next && onChange(next as string)}>
      <SelectTrigger className={className} aria-label={ariaLabel}>
        <SelectValue placeholder="Version" />
      </SelectTrigger>
      <SelectContent className="min-w-56">
        <SelectGroup>
          <span className="px-2 pt-1.5 pb-1 text-xs font-medium text-muted-foreground">Version history</span>
          {sorted.map((v) => (
            <SelectItem key={v.id} value={v.id} disabled={v.pipelineStatus !== "READY"}>
              <span className="flex w-full flex-col gap-0.5">
                <span>
                  {versionLabel(v)}
                  {/* "Current" is the word the rest of the review screen uses for the cut being worked on. */}
                  {v.current && <span className="text-muted-foreground"> · Current</span>}
                </span>
                <span className="text-xs text-muted-foreground">
                  {v.pipelineStatus === "READY"
                    ? `Ready · ${uploadedAt(v.createdAt)}`
                    : PENDING_LABELS[v.pipelineStatus] ?? v.pipelineStatus}
                </span>
              </span>
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
