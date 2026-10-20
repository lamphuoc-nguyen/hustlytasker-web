"use client"

import { useEffect, useRef, useState } from "react"
import { Download, Paperclip, Trash2, Upload } from "lucide-react"

import { deleteHqFile, getHqFileDownloadUrl, getHqFiles, uploadHqFile } from "@/lib/api"
import type { HqFile } from "@/lib/api"
import { formatBytes } from "@/lib/format-bytes"
import { formatRelativeTime } from "@/lib/notification-meta"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { ConfirmDialog, hqErrorMessage } from "@/components/dashboard/hq/hq-dialogs"

/**
 * The item's Files tab (VX-D23): upload (one at a time, stopping at the first failure), download, and delete — which is
 * permanent, so it's confirmed first.
 */
export default function HqItemFiles({
  profileId,
  itemId,
  onCount,
}: {
  profileId: string
  itemId: string
  onCount: (n: number) => void
}) {
  const [files, setFiles] = useState<HqFile[] | null>(null)
  const [uploading, setUploading] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<HqFile | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    getHqFiles(profileId, itemId)
      .then(({ data }) => !cancelled && setFiles(data))
      .catch((err) => !cancelled && setError(hqErrorMessage(err, "Couldn't load the files.")))
    return () => {
      cancelled = true
    }
  }, [profileId, itemId])

  function replace(next: HqFile[]) {
    setFiles(next)
    onCount(next.length)
  }

  async function upload(list: FileList | null) {
    // Only once the list is here — otherwise the load would land after the upload and drop it from view.
    if (!list || list.length === 0 || !files) return
    setError(null)
    let current = files
    for (const file of Array.from(list)) {
      setUploading(file.name)
      try {
        current = [await uploadHqFile(profileId, itemId, file), ...current]
        replace(current)
      } catch (err) {
        setError(`${file.name}: ${hqErrorMessage(err, "Couldn't upload this file.")}`)
        break
      }
    }
    setUploading(null)
    if (inputRef.current) inputRef.current.value = ""
  }

  async function download(file: HqFile) {
    try {
      window.location.assign(await getHqFileDownloadUrl(profileId, file.id))
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't download", description: hqErrorMessage(err, "Please try again.") })
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {/* The tab is titled Files already; what goes here and the size cap sit in the upload button's tip. */}
      <div className="flex items-center justify-end gap-1.5">
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5"
          disabled={!files || uploading !== null}
          onClick={() => inputRef.current?.click()}
        >
          {uploading ? <Spinner className="size-3.5" /> : <Upload className="size-3.5" />}
          {uploading ? `Uploading ${uploading}…` : "Upload files"}
        </Button>
        <HelpTip label="About uploading files" content="Attachments for this item — up to 200 MB each." />
        <input ref={inputRef} type="file" multiple className="hidden" onChange={(e) => void upload(e.target.files)} />
      </div>
      {error && <FormAlert variant="error">{error}</FormAlert>}
      {!files ? (
        <Skeleton className="h-24" />
      ) : files.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">No files yet.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border rounded-lg border border-border">
          {files.map((file) => (
            <li key={file.id} className="flex items-center gap-3 px-3 py-2.5">
              <Paperclip className="size-4 shrink-0 text-muted-foreground" />
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{file.fileName}</span>
                <span className="text-[11px] text-muted-foreground">
                  {formatBytes(file.sizeBytes)} · {file.uploadedBy?.name ?? "Someone"} · {formatRelativeTime(file.createdAt)}
                </span>
              </div>
              <Button variant="ghost" size="icon-sm" aria-label={`Download ${file.fileName}`} onClick={() => void download(file)}>
                <Download className="size-3.5" />
              </Button>
              {file.canDelete && (
                <Button variant="ghost" size="icon-sm" aria-label={`Delete ${file.fileName}`} onClick={() => setDeleting(file)}>
                  <Trash2 className="size-3.5" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete “${deleting.fileName}”?`}
          description="It's removed for the whole team. This can't be undone."
          confirmLabel="Delete file"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            await deleteHqFile(profileId, deleting.id)
            replace((files ?? []).filter((f) => f.id !== deleting.id))
          }}
        />
      )}
    </div>
  )
}
