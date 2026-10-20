"use client"

import { useRef, useState } from "react"
import { Plus } from "lucide-react"

import { createWorkspace } from "@/lib/api"
import type { WorkspaceResponse } from "@/lib/api"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { toast } from "@/components/ui/toast"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

const FOLDER_HELP = "Organize brands, projects and tasks in a folder, such as October/2026."

interface CreateWorkspaceDialogProps {
  profileId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (workspace: WorkspaceResponse) => void
}

export default function CreateWorkspaceDialog({
  profileId,
  open,
  onOpenChange,
  onCreated,
}: CreateWorkspaceDialogProps) {
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The (?) in the header would take the dialog's first focus; the name field is where typing starts.
  const nameRef = useRef<HTMLInputElement>(null)

  function reset() {
    setName("")
    setDescription("")
    setError(null)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return

    setSubmitting(true)
    setError(null)
    try {
      const { data: workspace } = await createWorkspace(profileId, {
        name: name.trim(),
        description: description.trim() || undefined,
      })
      onOpenChange(false)
      reset()
      onCreated(workspace)
      toast.add({
        type: "success",
        title: "Folder created",
        description: workspace.name,
      })
    } catch (err) {
      setError(apiErrorCode(err) === 1108
        ? "You have reached the limit of 50 folders."
        : apiErrorMessage(err, "Failed to create folder."))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) reset()
      }}
    >
      <DialogContent initialFocus={nameRef}>
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>Create folder</DialogTitle>
            <HelpTip topic="folders" content={FOLDER_HELP} />
          </div>
          {/* Kept for aria-describedby: the dialog is still announced with it. */}
          <DialogDescription className="sr-only">{FOLDER_HELP}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="workspace-name" className="text-sm font-medium text-foreground">
              Name
            </label>
            <input
              ref={nameRef}
              id="workspace-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="October/2026"
              maxLength={100}
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              required
              autoFocus
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="workspace-description" className="text-sm font-medium text-foreground">
              Description <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <textarea
              id="workspace-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What's this folder for?"
              maxLength={500}
              rows={3}
              className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" className="gap-1.5" disabled={submitting || !name.trim()}>
              <Plus className="size-3.5" />
              {submitting ? "Creating..." : "Create folder"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
