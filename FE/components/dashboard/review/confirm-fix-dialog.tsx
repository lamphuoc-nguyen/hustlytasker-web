"use client"

import { useRef } from "react"
import { AlertTriangle, Loader2, Upload } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/** The open notes on one version — one part of the "V1: 5 open · V2: 2 open" line. */
export interface ConfirmFixCount {
  /** Stable key: the version's id (a cut) or its number (a document). */
  key: string
  /** What the line calls it: "V1", or "Draft" for a document's live text. */
  label: string
  /** Its place in the line and in the "newest version" check: the version number (a document's draft is 0). */
  order: number
  /** Open notes there; null when they couldn't all be read. */
  open: number | null
}

export interface ConfirmFixDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The button that opened it — "Confirm fix done" on a cut, "Changes made — review again" on a document. */
  actionLabel: string
  /** The task's title, under the dialog's title (as the review page's other confirmations). */
  taskTitle: string
  /** The English label of the status the task moves to; null when the page can't name it. */
  targetStatus: string | null
  /** What the counts are about, as the line's label. */
  countsLabel?: string
  /** What the dialog calls what it resolves: "notes" on a cut (the default), "comments" on a document. */
  itemNoun?: string
  counts: readonly ConfirmFixCount[]
  /** The counts are being read: the line says so and Confirm waits for them. */
  counting: boolean
  /** Part of the notes couldn't be read (a version, or the output's versions list): the line may be short. */
  incomplete?: boolean
  /**
   * A cut's Confirm fix done resolves the open notes on every version of the output, trashed ones included (API
   * `ReviewCommentRepository.resolveAllOpenRootCommentsOfAsset`) — which no list shows, so the dialog says it.
   */
  trashedResolvedToo?: boolean
  /** Further lines that hold for this kind of task (a document: "Suggested edits stay open."). */
  notes?: readonly string[]
  /**
   * The newest live version's number (any version that didn't fail, a processing one included). The dialog warns when
   * no version is newer than the newest one holding open notes. Null or undefined: unknown, no warning.
   */
  newestVersionNumber?: number | null
  /** Given when this viewer may upload a new version (the task's assignee): the warning offers it. */
  onUpload?: () => void
  onConfirm: () => void
}

/** "V1: 5 open · V2: 2 open" — oldest version first; versions with nothing open are left out. */
export function openCountsLine(counts: readonly ConfirmFixCount[]): string | null {
  const shown = [...counts]
    .filter((c) => c.open === null || c.open > 0)
    .sort((a, b) => a.order - b.order)
  if (shown.length === 0) return null
  return shown.map((c) => (c.open === null ? `${c.label}: couldn't count` : `${c.label}: ${c.open} open`)).join(" · ")
}

/**
 * The version that holds the newest open notes, when nothing newer has been uploaded since — the fix isn't there yet.
 * Null when no version holds open notes, the newest version is unknown, or a newer version exists.
 */
export function fixNotUploadedYet(
  counts: readonly ConfirmFixCount[],
  newestVersionNumber: number | null | undefined
): ConfirmFixCount | null {
  if (typeof newestVersionNumber !== "number") return null
  const holding = counts.filter((c) => (c.open ?? 0) > 0).sort((a, b) => b.order - a.order)[0]
  if (!holding) return null
  return newestVersionNumber <= holding.order ? holding : null
}

/**
 * Confirm fix done, asked once (PLAN WP2.A, PLAN-REVIEW #7): the open notes it will resolve, per live version, and that
 * the task moves on. It warns when the fix doesn't seem to be uploaded yet — no version newer than the newest one with
 * open notes — and offers the upload (outline) to the person who may make it.
 *
 * Copy truth: Confirm fix done moves Fixing internal feedback → Internal feedback fixed and Client requested changes →
 * Client feedback fixed (API `TaskTransitionGuard.FIX_TARGET`), and resolves the open notes of the output on every
 * version (a cut) or the open comments of the document (`TaskServiceImpl.resolveOpenDocumentNotes`; suggestions stay).
 * It says nothing about who is told.
 */
export function ConfirmFixDialog({
  open,
  onOpenChange,
  actionLabel,
  taskTitle,
  targetStatus,
  countsLabel = "Open notes on live versions",
  itemNoun = "notes",
  counts,
  counting,
  incomplete = false,
  trashedResolvedToo = false,
  notes = [],
  newestVersionNumber,
  onUpload,
  onConfirm,
}: ConfirmFixDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  const line = openCountsLine(counts)
  const missingFix = counting ? null : fixNotUploadedYet(counts, newestVersionNumber)
  // Nothing open on the live versions (every count read): the confirmation only moves the task.
  const noneOpen = !counting && line === null && !incomplete
  const consequence = noneOpen
    ? targetStatus
      ? `Confirming moves the task to ${targetStatus}.`
      : null
    : targetStatus
      ? `Confirming marks the open ${itemNoun} resolved and moves the task to ${targetStatus}.`
      : `Confirming marks the open ${itemNoun} resolved.`
  // Nothing could be counted (the versions list or the comments failed): never "No open notes." — that isn't known.
  const countsText = line ?? (incomplete ? `Couldn't count the open ${itemNoun}.` : `No open ${itemNoun}.`)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="sm:max-w-md"
        // Opens on Cancel, as Approve & send does: a confirmation is never one Enter away.
        initialFocus={(openType) => (openType === "touch" ? true : cancelRef.current)}
      >
        <DialogHeader>
          <DialogTitle>{actionLabel}?</DialogTitle>
          <DialogDescription>{taskTitle}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3 text-sm">
          <div data-slot="confirm-fix-counts" className="flex flex-col gap-0.5">
            <span className="text-xs font-medium text-muted-foreground">{countsLabel}</span>
            {counting ? (
              <p role="status" className="flex items-center gap-1.5 text-muted-foreground">
                <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
                Counting open {itemNoun}…
              </p>
            ) : (
              <p className="font-medium text-foreground tabular-nums">{countsText}</p>
            )}
            {!counting && incomplete && line !== null && (
              <p className="text-xs text-muted-foreground">Some {itemNoun} couldn&apos;t be counted.</p>
            )}
          </div>

          <div className="flex flex-col gap-1">
            {consequence && <p>{consequence}</p>}
            {trashedResolvedToo && <p className="text-muted-foreground">Notes on versions in the trash are resolved too.</p>}
            {notes.map((note) => (
              <p key={note} className="text-muted-foreground">
                {note}
              </p>
            ))}
          </div>

          {missingFix && (
            <div
              data-slot="confirm-fix-warning"
              className="flex gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/5 px-3 py-2.5"
            >
              <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="flex min-w-0 flex-col items-start gap-2">
                <div className="flex flex-col gap-0.5">
                  <p className="font-medium text-foreground">{onUpload ? "Upload your fix first?" : "No newer version yet"}</p>
                  <p className="text-muted-foreground">
                    {missingFix.label} is the newest version, and it has open notes.
                  </p>
                </div>
                {onUpload && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      onOpenChange(false)
                      onUpload()
                    }}
                  >
                    <Upload aria-hidden="true" />
                    Upload a new version
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button ref={cancelRef} variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          {/* The dialog's one lime — outline while it warns that the fix isn't uploaded yet, so the upload isn't
              outshone by the step it should come before. */}
          <Button
            variant={missingFix ? "outline" : "default"}
            disabled={counting}
            onClick={() => {
              onOpenChange(false)
              onConfirm()
            }}
          >
            {actionLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ConfirmFixDialog
