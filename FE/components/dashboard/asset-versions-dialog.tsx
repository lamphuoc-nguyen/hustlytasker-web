"use client"

import { useEffect, useState } from "react"
import { Download, Unlink } from "lucide-react"

import { formatBytes } from "@/lib/format-bytes"
import { formatDateLabel } from "@/lib/format-invitation"
import { startBrowserDownload } from "@/lib/review-folder-download"
import { detachReviewVersion, getReviewAssetVersions, getReviewVersionDownloadUrl } from "@/lib/api"
import type { ReviewAssetVersionItem, ReviewAssetVersionsResponse, ReviewExplorerAssetResponse } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

const STATUS_LABELS: Record<string, string> = {
  UPLOADING: "Uploading",
  UPLOADED: "Uploaded",
  PROCESSING: "Processing",
  FAILED: "Failed",
}
const IN_FLIGHT = new Set(["UPLOADING", "UPLOADED", "PROCESSING"])

/** How the list reads and what Split off does — behind the (?) after the title. */
const VERSIONS_HELP =
  "Newest first. Splitting a version off makes it a separate file in this folder and takes its comments with it."

/** Every version of one file: download any finished one, or split one off into its own file. */
export default function AssetVersionsDialog({
  asset,
  currentUserId,
  describeError,
  onClose,
  onChanged,
}: {
  asset: ReviewExplorerAssetResponse
  currentUserId?: string
  describeError: (err: unknown, fallback?: string) => string
  onClose: () => void
  /** Something in the folder changed (a split made a new file). */
  onChanged: () => void
}) {
  const [data, setData] = useState<ReviewAssetVersionsResponse | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmSplitId, setConfirmSplitId] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getReviewAssetVersions(asset.id)
      .then(({ data }) => {
        if (cancelled) return
        setData(data)
        setLoadError(null)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(describeError(err, "Couldn't load the versions."))
      })
    return () => {
      cancelled = true
    }
  }, [asset.id, reloadKey, describeError])

  async function download(version: ReviewAssetVersionItem) {
    setBusyId(version.id)
    try {
      const { data: link } = await getReviewVersionDownloadUrl(version.id)
      startBrowserDownload(link.url)
    } catch (err) {
      toast.add({ type: "error", title: `Couldn't download v${version.versionNumber}`, description: describeError(err) })
    } finally {
      setBusyId(null)
    }
  }

  async function split(version: ReviewAssetVersionItem) {
    setBusyId(version.id)
    try {
      const { data: result } = await detachReviewVersion(version.id)
      toast.add({
        type: "success",
        title: `v${version.versionNumber} is now its own file`,
        description: `“${result.asset.name}”, in the same folder.`,
      })
      setConfirmSplitId(null)
      setReloadKey((k) => k + 1)
      onChanged()
    } catch (err) {
      toast.add({ type: "error", title: `Couldn't split off v${version.versionNumber}`, description: describeError(err) })
    } finally {
      setBusyId(null)
    }
  }

  const versions = data?.versions ?? []

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>Versions of “{data?.asset.name ?? asset.name}”</DialogTitle>
            <HelpTip topic="versions" content={VERSIONS_HELP} />
          </div>
          {/* Kept for aria-describedby — the dialog is still announced with it. */}
          <DialogDescription className="sr-only">{VERSIONS_HELP}</DialogDescription>
        </DialogHeader>

        {loadError ? (
          <p className="text-sm text-destructive">{loadError}</p>
        ) : !data ? (
          <div className="flex justify-center py-8">
            <Spinner className="size-5" />
          </div>
        ) : (
          <ul className="flex max-h-96 flex-col divide-y divide-border overflow-y-auto">
            {versions.map((version) => {
              const inFlight = IN_FLIGHT.has(version.pipelineStatus)
              const busy = busyId === version.id
              const details = [
                STATUS_LABELS[version.pipelineStatus],
                typeof version.sizeBytes === "number" ? formatBytes(version.sizeBytes) : null,
                formatDateLabel(version.createdAt),
                version.uploaderId && version.uploaderId === currentUserId ? "by you" : null,
                version.commentCount ? `${version.commentCount} ${version.commentCount === 1 ? "comment" : "comments"}` : null,
              ].filter(Boolean)
              return (
                <li key={version.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2.5">
                  <span className="w-9 shrink-0 text-sm font-semibold text-foreground tabular-nums">
                    v{version.versionNumber}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 text-sm text-foreground">
                      <span className="truncate" title={version.fileName}>
                        {version.fileName}
                      </span>
                      {version.current && (
                        <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary-ink">
                          Current
                        </span>
                      )}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{details.join(" • ")}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {confirmSplitId === version.id ? (
                      <>
                        <Button size="xs" variant="ghost" disabled={busy} onClick={() => setConfirmSplitId(null)}>
                          Cancel
                        </Button>
                        <Button size="xs" disabled={busy} onClick={() => void split(version)}>
                          {busy && <Spinner className="size-3" />}
                          Split off
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Download v${version.versionNumber}`}
                          title={version.pipelineStatus === "READY" ? "Download" : "Not ready to download"}
                          disabled={busy || version.pipelineStatus !== "READY"}
                          onClick={() => void download(version)}
                        >
                          {busy ? <Spinner className="size-3.5" /> : <Download />}
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          aria-label={`Split off v${version.versionNumber}`}
                          title={
                            versions.length < 2
                              ? "The only version can't be split off"
                              : inFlight
                                ? "Wait until it finishes processing"
                                : "Split into its own file"
                          }
                          disabled={busyId !== null || versions.length < 2 || inFlight}
                          onClick={() => setConfirmSplitId(version.id)}
                        >
                          <Unlink />
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  )
}
