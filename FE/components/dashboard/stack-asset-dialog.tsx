"use client"

import { useState } from "react"
import { Film, Image as ImageIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import { stackReviewAssets } from "@/lib/api"
import type { ReviewExplorerAssetResponse } from "@/lib/api"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"

/** Merge one file into another as extra versions — for two uploads that are really cuts of the same thing. */
export default function StackAssetDialog({
  source,
  candidates,
  describeError,
  onClose,
  onStacked,
}: {
  source: ReviewExplorerAssetResponse
  /** Files it can go onto: same kind, in the folder being viewed. */
  candidates: ReviewExplorerAssetResponse[]
  describeError: (err: unknown, fallback?: string) => string
  onClose: () => void
  onStacked: () => void
}) {
  const [targetId, setTargetId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const target = candidates.find((c) => c.id === targetId) ?? null
  const KindIcon = source.mediaKind === "VIDEO" ? Film : ImageIcon

  async function submit() {
    if (!target || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const { data } = await stackReviewAssets(target.id, source.id, target.rowVersion)
      toast.add({
        type: "success",
        title: `Added “${source.name}” to “${target.name}”`,
        description: `It now has ${data.asset.versionCount} versions.`,
      })
      onStacked()
      onClose()
    } catch (err) {
      setError(describeError(err))
      setSubmitting(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Stack “{source.name}” onto another file</DialogTitle>
          <DialogDescription>
            All of its versions move onto the file you pick, numbered after that file&apos;s versions, and “{source.name}”
            itself goes away.
          </DialogDescription>
        </DialogHeader>

        {candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            There&apos;s no other finished {source.mediaKind === "VIDEO" ? "video" : "image"} in this folder to stack it onto.
          </p>
        ) : (
          <div className="flex max-h-72 flex-col overflow-y-auto rounded-lg border border-border p-1">
            {candidates.map((candidate) => (
              <button
                key={candidate.id}
                type="button"
                onClick={() => setTargetId(candidate.id)}
                className={cn(
                  "flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-muted",
                  targetId === candidate.id && "bg-primary/10 text-primary-ink hover:bg-primary/10"
                )}
              >
                <KindIcon className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate">{candidate.name}</span>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {candidate.versionCount} {candidate.versionCount === 1 ? "version" : "versions"}
                </span>
              </button>
            ))}
          </div>
        )}

        {target?.taskId && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            “{target.name}” belongs to a task. Its newest version changes, so any client review link for it is turned off
            and the task goes back to internal review.
          </p>
        )}
        {error && <p className="text-xs text-destructive">{error}</p>}

        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={!target || submitting} className="gap-1.5">
            {submitting && <Spinner className="size-3.5" />}
            Stack
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
