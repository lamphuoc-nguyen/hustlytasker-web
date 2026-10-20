"use client"

import { useRef, useState } from "react"
import { Plus } from "lucide-react"

import { ApiError, createProfile } from "@/lib/api"
import type { ProfileResponse } from "@/lib/api"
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

const WORKSPACE_HELP =
  "A workspace holds your team and folders. You'll be its owner, and can create your first folder right after."

interface CreateProfileDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (profile: ProfileResponse) => void
}

export default function CreateProfileDialog({
  open,
  onOpenChange,
  onCreated,
}: CreateProfileDialogProps) {
  const [name, setName] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // The (?) in the header would take the dialog's first focus; the name field is where typing starts.
  const nameRef = useRef<HTMLInputElement>(null)

  function reset() {
    setName("")
    setError(null)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return

    setSubmitting(true)
    setError(null)
    try {
      const { data: profile } = await createProfile({ name: name.trim() })
      onOpenChange(false)
      reset()
      onCreated(profile)
      toast.add({
        type: "success",
        title: "Workspace created",
        description: profile.name,
      })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create workspace.")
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
            <DialogTitle>Create workspace</DialogTitle>
            <HelpTip topic="workspaces" content={WORKSPACE_HELP} />
          </div>
          {/* Kept for aria-describedby: the dialog is still announced with it. */}
          <DialogDescription className="sr-only">{WORKSPACE_HELP}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="team-name" className="text-sm font-medium text-foreground">
              Workspace name
            </label>
            <input
              ref={nameRef}
              id="team-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Acme Studio"
              maxLength={100}
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              required
              autoFocus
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
              {submitting ? "Creating..." : "Continue"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
