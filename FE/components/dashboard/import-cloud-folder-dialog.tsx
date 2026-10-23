"use client"

import { useState } from "react"
import Link from "next/link"
import { FolderDown } from "lucide-react"

import { scanCloudFolder } from "@/lib/api"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { integrationErrorMessage, integrationName } from "@/components/dashboard/integrations-panel"

/** What an import makes — behind the (?) after the dialog's title, and still part of its description. */
const IMPORT_HELP = "Every file in it (up to 200) becomes a new unassigned task named after the file."

/** Admins: paste a cloud folder link and get one new task per file in it. */
export default function ImportCloudFolderDialog({
  workspaceId,
  onImported,
  compact = false,
}: {
  workspaceId: string | null
  onImported: () => void
  /** An icon-only trigger, for a toolbar that is already full. */
  compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [link, setLink] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const cloudLink = link.trim()
    if (!workspaceId || !cloudLink || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const result = await scanCloudFolder(workspaceId, cloudLink)
      if (result.filesFound === 0) {
        toast.add({ type: "info", title: "That folder has no files", description: "No tasks were added." })
      } else {
        toast.add({
          type: "success",
          title: `Imported ${result.tasksQueued} ${result.tasksQueued === 1 ? "file" : "files"} from ${integrationName(result.provider)}`,
          description: "Each file became an unassigned task named after it.",
        })
        onImported()
      }
      setOpen(false)
      setLink("")
    } catch (err) {
      setError(integrationErrorMessage(err, "Couldn't import that folder."))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <Button
        variant="outline"
        size={compact ? "sm" : "default"}
        className="gap-1.5"
        disabled={!workspaceId}
        title={compact ? "Import tasks from a folder" : undefined}
        onClick={() => setOpen(true)}
      >
        <FolderDown className="size-4" />
        <span className={compact ? "sr-only" : undefined}>Import from folder</span>
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (submitting) return
          setOpen(next)
          if (!next) setError(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-1.5">
              <DialogTitle>Import tasks from a folder</DialogTitle>
              <HelpTip topic="Import tasks from a folder" content={IMPORT_HELP} />
            </div>
            <DialogDescription>
              Paste a Google Drive folder link.{" "}<span className="sr-only">{IMPORT_HELP}</span>
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={submit} className="flex flex-col gap-2">
            <Input
              autoFocus
              type="url"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/…"
              aria-label="Folder link"
              disabled={submitting}
            />
            <p className="text-xs text-muted-foreground">
              For a private folder, connect Google Drive first in{" "}
              <Link
                href="/dashboard/settings/workspace?tab=integrations"
                className="font-medium text-foreground underline underline-offset-2"
              >
                Folder settings → Storage connections
              </Link>
              .
            </p>
            {error && <p className="text-xs text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="ghost" disabled={submitting} onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting || !link.trim()} className="gap-1.5">
                {submitting && <Spinner className="size-3.5" />}
                Import
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
