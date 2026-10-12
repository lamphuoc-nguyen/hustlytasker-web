"use client"

import { useId, useState } from "react"
import { Play, Send } from "lucide-react"

import { startTask, submitTask } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { guidedActionsFor, type GuidedViewer } from "@/components/dashboard/task-view/task-flow-rules"

function isHttpUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

/**
 * Spec v2 §10 — the guided buttons of the task view: Start (the assignee, from Assigned) and Submit for review (the
 * assignee or an admin, from In progress / Revision / Internal feedback fixed). Each one IS its move, so switch T4 never
 * locks them. Buttons this person may not use aren't shown. Confirm fix done stays on the review screen.
 */
export default function TaskGuidedActions({
  task,
  viewer,
  onChanged,
}: {
  task: TaskResponse | null
  viewer: GuidedViewer
  /** The task as the server returned it after the move. */
  onChanged: (task: TaskResponse) => void
}) {
  const [busy, setBusy] = useState<"start" | "submit" | null>(null)
  const [submitOpen, setSubmitOpen] = useState(false)
  const [link, setLink] = useState("")
  const [notes, setNotes] = useState("")
  const [submitError, setSubmitError] = useState<string | null>(null)
  const linkId = useId()
  const notesId = useId()
  const linkHintId = useId()
  const linkErrorId = useId()

  const actions = guidedActionsFor(task, viewer)
  if (!task || (!actions.start && !actions.submit)) return null
  const current = task

  async function start() {
    setBusy("start")
    try {
      const { data } = await startTask(current.id, current.version)
      onChanged(data)
      toast.add({ type: "success", title: "Started", description: "The task is now In progress." })
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't start the task", description: apiErrorMessage(err, "Please try again.") })
    } finally {
      setBusy(null)
    }
  }

  function openSubmit() {
    setLink("")
    setNotes("")
    setSubmitError(null)
    setSubmitOpen(true)
  }

  const trimmedLink = link.trim()
  const linkInvalid = trimmedLink !== "" && !isHttpUrl(trimmedLink)

  async function submit() {
    if (linkInvalid) return
    setBusy("submit")
    setSubmitError(null)
    try {
      const { data } = await submitTask(current.id, {
        version: current.version,
        ...(trimmedLink ? { productLink: trimmedLink } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      })
      onChanged(data)
      setSubmitOpen(false)
      toast.add({ type: "success", title: "Submitted for review", description: "Your managers have been told." })
    } catch (err) {
      setSubmitError(apiErrorMessage(err, "Couldn't submit the task. Please try again."))
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      {actions.start && (
        <Button size="sm" className="gap-1.5" disabled={busy !== null} onClick={() => void start()}>
          {busy === "start" ? <Spinner className="size-3.5" /> : <Play className="size-3.5" aria-hidden="true" />}
          {/* The header is one row: on a phone the icon carries it, the name stays for screen readers. */}
          <span className="max-sm:sr-only">Start</span>
        </Button>
      )}
      {actions.submit && (
        <Button size="sm" className="gap-1.5" disabled={busy !== null} onClick={openSubmit}>
          <Send className="size-3.5" aria-hidden="true" />
          <span className="max-sm:sr-only">Submit for review</span>
        </Button>
      )}

      <Dialog open={submitOpen} onOpenChange={(open) => busy !== "submit" && setSubmitOpen(open)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Submit for review</DialogTitle>
            <DialogDescription>
              The task moves to Submitted for review and your managers are told. A video uploaded on this task needs no
              link.
            </DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <Field>
              <FieldLabel htmlFor={linkId}>Delivery link (optional)</FieldLabel>
              <Input
                id={linkId}
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://"
                value={link}
                maxLength={2000}
                disabled={busy === "submit"}
                aria-invalid={linkInvalid || undefined}
                aria-describedby={linkInvalid ? linkErrorId : linkHintId}
                onChange={(e) => setLink(e.target.value)}
              />
              {linkInvalid ? (
                <FieldError id={linkErrorId}>Enter a link that starts with http:// or https://.</FieldError>
              ) : (
                <FieldDescription id={linkHintId}>
                  {current.productLink ? "Leave it empty to keep the current link." : "Where your manager can watch the cut."}
                </FieldDescription>
              )}
            </Field>
            <Field>
              <FieldLabel htmlFor={notesId}>Note for your manager (optional)</FieldLabel>
              <textarea
                id={notesId}
                rows={3}
                maxLength={5000}
                value={notes}
                disabled={busy === "submit"}
                onChange={(e) => setNotes(e.target.value)}
                className="min-h-16 w-full resize-y rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
              />
            </Field>
            {submitError && (
              <p role="alert" className="text-xs text-destructive">
                {submitError}
              </p>
            )}
            <DialogFooter className="mt-1">
              <Button type="button" variant="outline" disabled={busy === "submit"} onClick={() => setSubmitOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="gap-1.5" disabled={busy === "submit" || linkInvalid}>
                {busy === "submit" && <Spinner className="size-3.5" />}
                Submit for review
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
