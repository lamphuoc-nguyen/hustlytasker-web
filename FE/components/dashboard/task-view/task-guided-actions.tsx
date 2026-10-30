"use client"

import { useContext, useId, useState } from "react"
import { Play, Send } from "lucide-react"

import { startTask, submitTask } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { limeAction } from "@/lib/next-step"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { guidedActionsFor, type GuidedViewer } from "@/components/dashboard/task-view/task-flow-rules"
import { TaskStartContext } from "@/components/dashboard/task-view/start-task-gate"

/** What submitting does — behind the (?) next to the dialog's title. */
const SUBMIT_HELP =
  "The task moves to Submitted for review and your managers are told. A video uploaded on this task needs no link; without one, add a delivery link."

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
 *
 * Lime follows `limeAction` (lib/next-step.ts): Start always, Submit for review on In progress and Revision only —
 * outline at Internal feedback fixed. Which buttons show is still `guidedActionsFor`, unchanged.
 *
 * Start gate: while the task's Start panel is on screen (a {@link TaskStartContext} for this task), Start here is that
 * panel's Start — one request, one busy state, its error shown in the panel.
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
  const gate = useContext(TaskStartContext)
  const [submitOpen, setSubmitOpen] = useState(false)
  const [link, setLink] = useState("")
  const [notes, setNotes] = useState("")
  const [submitError, setSubmitError] = useState<string | null>(null)
  const linkId = useId()
  const notesId = useId()
  const linkHelpId = useId()
  const linkHintId = useId()
  const linkErrorId = useId()

  const actions = guidedActionsFor(task, viewer)
  if (!task || (!actions.start && !actions.submit)) return null
  const current = task
  const sharedStart = gate && gate.taskId === current.id ? gate : null
  const starting = busy === "start" || !!sharedStart?.busy
  // PLAN §2.5 / WP1.C: one lime per view. Start is lime whenever it's offered (Assigned); Submit for review is lime on In
  // progress and Revision, and outline at Internal feedback fixed, where Approve & send is the decision (limeAction).
  const lime = limeAction({
    status: current.status,
    isAssignee: viewer.userId !== null && current.assigneeId === viewer.userId,
    offered: { start: actions.start, submit: actions.submit },
  })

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
      {/* Default size (28 px), the core action's target. Start's name stays visible on a phone too (PLAN-REVIEW #28). */}
      {actions.start && (
        <Button
          variant={lime === "start" ? "default" : "outline"}
          disabled={busy !== null || starting}
          onClick={() => (sharedStart ? sharedStart.start() : void start())}
        >
          {starting ? <Spinner className="size-4" /> : <Play aria-hidden="true" />}
          <span>Start</span>
        </Button>
      )}
      {actions.submit && (
        <Button variant={lime === "submit" ? "default" : "outline"} disabled={busy !== null} onClick={openSubmit}>
          <Send aria-hidden="true" />
          {/* On a phone the header's action row is short: the icon carries Submit, the name stays for screen readers. */}
          <span className="max-sm:sr-only">Submit for review</span>
        </Button>
      )}

      <Dialog open={submitOpen} onOpenChange={(open) => busy !== "submit" && setSubmitOpen(open)}>
        {/* Typing the link can start at once, as before the (?) joined the header. A touch open keeps Base UI's default
            (the popup itself — no keyboard popping up). */}
        <DialogContent
          className="max-w-md"
          initialFocus={(openType) => (openType === "touch" ? true : document.getElementById(linkId))}
        >
          <DialogHeader>
            <div className="flex items-center gap-1.5">
              <DialogTitle>Submit for review</DialogTitle>
              <HelpTip label="About submitting for review" content={SUBMIT_HELP} />
            </div>
            {/* Kept for aria-describedby — the dialog is still announced with it. */}
            <DialogDescription className="sr-only">{SUBMIT_HELP}</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <Field>
              <div className="flex items-center gap-1.5">
                <FieldLabel htmlFor={linkId}>Delivery link</FieldLabel>
                <HelpTip topic="Delivery link" content="Where your manager can watch the cut." descriptionId={linkHelpId} />
              </div>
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
                aria-describedby={
                  linkInvalid
                    ? `${linkHelpId} ${linkErrorId}`
                    : current.productLink
                      ? `${linkHelpId} ${linkHintId}`
                      : linkHelpId
                }
                onChange={(e) => setLink(e.target.value)}
              />
              {/* What the field is for waits in the (?); what an empty field does to an existing link stays printed. */}
              {linkInvalid ? (
                <FieldError id={linkErrorId}>Enter a link that starts with http:// or https://.</FieldError>
              ) : (
                current.productLink && (
                  <FieldDescription id={linkHintId}>Leave it empty to keep the current link.</FieldDescription>
                )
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
