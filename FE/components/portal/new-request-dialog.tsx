"use client"

import { useState } from "react"
import { format, parse } from "date-fns"
import { ChevronLeft, ChevronRight, Send, X } from "lucide-react"

import { ApiError, PORTAL_REQUESTS_DISABLED, submitClientRequest } from "@/lib/api"
import { portalErrorMessage } from "@/lib/portal-errors"
import type { PortalBrand } from "@/lib/api"
import { TASK_TYPES } from "@/lib/constants/task"
import { usePortal } from "@/lib/hooks/use-portal"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { FormAlert } from "@/components/ui/form-alert"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import DatePickerField from "@/components/dashboard/create-task/date-picker-field"
import { Field, inputClassName } from "@/components/dashboard/create-task/field"
import { Pill, PreviewRow, Section } from "@/components/dashboard/create-task/step-preview"
import TaskStepper from "@/components/dashboard/create-task/task-stepper"
import { getVideoNames } from "@/components/dashboard/create-task/types"
import { desiredDeadlinePayload, writesCurrentDeadlineForm } from "@/lib/deadline"

// Same wizard shell as the dashboard's "Add task" dialog (create-task-dialog.tsx),
// minus the Finance step — pricing and editor pay are the team's call, not the client's.
const STEP_TITLES = ["Information", "Video", "Assets", "Preview"]
const STEP_SUBTITLES = [
  "Name the request, then pick a type and when you need it.",
  "List each video you need for the team to work on.",
  "Share footage, references and anything else the team should see.",
  "Review everything, then send it to the team.",
]
const STEPPER_LABELS = ["General Info", "Video", "Assets", "Preview"] as const
const STEP_COUNT = STEP_TITLES.length

const SELECT_TRIGGER_CLASS =
  "h-10 w-full justify-between rounded-lg border-border px-3 text-sm font-normal text-foreground data-placeholder:text-muted-foreground"
const TEXTAREA_CLASS =
  "w-full resize-none rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

function brandLabel(brand: PortalBrand, brands: PortalBrand[]): string {
  if (brand.parentId == null) return brand.name
  const parent = brands.find((b) => b.id === brand.parentId)
  return parent ? `${parent.name} › ${brand.name}` : brand.name
}

interface FormState {
  title: string
  /** Round B/C: the workspace the request is filed under — one of the snapshot's `workspaces` (never a payroll period). */
  workspaceId: string
  /** "" = the link's own client. */
  brandId: string
  taskType: string
  /** "yyyy-MM-dd" or "" — the shape DatePickerField works in. */
  deadline: string
  videoNames: string
  rawFootage: string
  collectFile: string
  bRoll: string
  refs: string
  script: string
  notes: string
}

function emptyForm(defaultWorkspaceId: string): FormState {
  return {
    title: "",
    workspaceId: defaultWorkspaceId,
    brandId: "",
    taskType: TASK_TYPES[0],
    deadline: "",
    videoNames: "",
    rawFootage: "",
    collectFile: "",
    bRoll: "",
    refs: "",
    script: "",
    notes: "",
  }
}

/** Trimmed, or `undefined` so an untouched field isn't sent as "". */
function optional(value: string): string | undefined {
  const trimmed = value.trim()
  return trimmed ? trimmed : undefined
}

/**
 * The client's "ask for new work" wizard. Submitting only files a request —
 * it shows up in the team's Task Requests inbox, and nothing appears in the
 * tray until the team accepts it, so there's no snapshot to refresh here.
 *
 * Notes stay a plain textarea rather than the dashboard's rich NotesEditor:
 * the portal API HTML-escapes everything a client sends, so formatting would
 * reach the team as literal tags.
 */
export default function NewRequestDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  // Round B/C: `workspaces` is the request's picker now — the snapshot's `periods` are payroll periods (labels only).
  const { token, workspaces, brands, refresh } = usePortal()
  // A sub-brand the team switched off would only be rejected on send, so it isn't offered.
  const requestableBrands = brands.filter((b) => b.acceptsRequests !== false)
  const defaultWorkspaceId = workspaces[0]?.id ?? ""
  const [step, setStep] = useState(1)
  const [form, setForm] = useState<FormState>(() => emptyForm(defaultWorkspaceId))
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The snapshot can resolve (or refresh) after the dialog's state was made.
  const workspaceId = workspaces.some((w) => w.id === form.workspaceId) ? form.workspaceId : defaultWorkspaceId

  function patch(fields: Partial<FormState>) {
    setForm((prev) => ({ ...prev, ...fields }))
  }

  function reset() {
    setStep(1)
    setForm(emptyForm(defaultWorkspaceId))
    setError(null)
  }

  function close() {
    if (submitting) return
    reset()
    onOpenChange(false)
  }

  function canAdvance() {
    if (step === 1) return !!form.title.trim() && !!workspaceId
    return true
  }

  async function handleSubmit() {
    if (!form.title.trim() || !workspaceId) return

    setSubmitting(true)
    setError(null)
    try {
      await submitClientRequest(token, {
        workspaceId,
        clientId: form.brandId ? Number(form.brandId) : undefined,
        title: form.title.trim(),
        desiredType: optional(form.taskType),
        // A date-only pick means "by the end of that day" — in the client's own zone once the API reads it (V103);
        // before that, the end of that day as the server's zone-less wall time, as always.
        ...(form.deadline
          ? writesCurrentDeadlineForm()
            ? desiredDeadlinePayload(form.deadline, "")
            : { desiredDeadline: `${form.deadline}T23:59:59` }
          : {}),
        videoList: optional(form.videoNames),
        rawFootage: optional(form.rawFootage),
        collectFile: optional(form.collectFile),
        bRoll: optional(form.bRoll),
        refs: optional(form.refs),
        script: optional(form.script),
        notes: optional(form.notes),
      })
      toast.add({
        type: "success",
        title: "Request sent",
        description: "The team will review it — accepted work shows up in your tray.",
      })
      reset()
      onOpenChange(false)
    } catch (err) {
      if (err instanceof ApiError && err.code === PORTAL_REQUESTS_DISABLED) {
        setError("The team isn't taking new requests from you right now. Please reach out to them directly.")
        // Switched off after the snapshot loaded — re-read it so "New request" disables behind the dialog.
        refresh()
      } else {
        setError(portalErrorMessage(err, "Couldn't send your request. Please try again."))
      }
    } finally {
      setSubmitting(false)
    }
  }

  const workspaceName = (id: string) => workspaces.find((w) => w.id === id)?.name ?? ""
  const brandName = (id: string) => {
    const brand = id
      ? brands.find((b) => String(b.id) === id)
      : brands.find((b) => b.parentId == null)
    return brand ? brandLabel(brand, brands) : ""
  }

  const videoNames = getVideoNames(form.videoNames)
  const deadlineLabel = form.deadline
    ? format(parse(form.deadline, "yyyy-MM-dd", new Date()), "dd/MM/yyyy")
    : ""

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <DialogContent showClose={false} className="max-w-lg gap-0 p-0">
        <div className="flex items-start justify-between gap-3 p-5 pb-0">
          <div>
            <DialogTitle>
              Step {step}. {STEP_TITLES[step - 1]}:
            </DialogTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">{STEP_SUBTITLES[step - 1]}</p>
          </div>
          <DialogClose
            disabled={submitting}
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </DialogClose>
        </div>

        <div className="px-5 pt-4">
          <TaskStepper step={step} onStepClick={setStep} steps={STEPPER_LABELS} />
        </div>

        <div className="max-h-[55vh] overflow-y-auto px-5 py-4">
          {step === 1 && (
            <div className="flex flex-col gap-4">
              <Field label="Title">
                <input
                  autoFocus
                  maxLength={500}
                  value={form.title}
                  onChange={(e) => patch({ title: e.target.value })}
                  placeholder="e.g. Product launch teaser"
                  className={inputClassName}
                />
              </Field>

              {(workspaces.length > 1 || requestableBrands.length > 1) && (
                <div className="grid grid-cols-2 gap-3">
                  {workspaces.length > 1 && (
                    <Field label="Folder">
                      <Select value={workspaceId} onValueChange={(v) => v && patch({ workspaceId: v })}>
                        <SelectTrigger aria-label="Folder" className={SELECT_TRIGGER_CLASS}>
                          <SelectValue>{(value: string) => workspaceName(value)}</SelectValue>
                        </SelectTrigger>
                        <SelectContent align="start">
                          {workspaces.map((workspace) => (
                            <SelectItem key={workspace.id} value={workspace.id}>
                              {workspace.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}

                  {requestableBrands.length > 1 && (
                    <Field label="Brand">
                      <Select value={form.brandId} onValueChange={(v) => patch({ brandId: v ?? "" })}>
                        <SelectTrigger className={SELECT_TRIGGER_CLASS}>
                          <SelectValue>{(value: string) => brandName(value)}</SelectValue>
                        </SelectTrigger>
                        <SelectContent align="start">
                          {requestableBrands.map((brand) => (
                            <SelectItem key={brand.id} value={String(brand.id)}>
                              {brandLabel(brand, brands)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </Field>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <Field label="Task Type">
                  <Select value={form.taskType} onValueChange={(v) => patch({ taskType: v ?? "" })}>
                    <SelectTrigger className={SELECT_TRIGGER_CLASS}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TASK_TYPES.map((t) => (
                        <SelectItem key={t} value={t}>
                          {t}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <Field label="Deadline (optional)">
                  <DatePickerField value={form.deadline} onChange={(deadline) => patch({ deadline })} />
                </Field>
              </div>
            </div>
          )}

          {step === 2 && (
            <Field label="Videos you need">
              <textarea
                value={form.videoNames}
                maxLength={5000}
                onChange={(e) => patch({ videoNames: e.target.value })}
                placeholder={"Enter the videos you need. One video per line...\nEx.\nIntro Video\nReview Video 1"}
                rows={8}
                className={TEXTAREA_CLASS}
              />
            </Field>
          )}

          {step === 3 && (
            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3">
                <Field label="Raw footage">
                  <input
                    maxLength={5000}
                    value={form.rawFootage}
                    onChange={(e) => patch({ rawFootage: e.target.value })}
                    placeholder="Paste raw footage link"
                    className={inputClassName}
                  />
                </Field>
                <Field label="Collect files">
                  <input
                    maxLength={2000}
                    value={form.collectFile}
                    onChange={(e) => patch({ collectFile: e.target.value })}
                    placeholder="Paste collect file link"
                    className={inputClassName}
                  />
                </Field>
                <Field label="B-rolls">
                  <input
                    maxLength={5000}
                    value={form.bRoll}
                    onChange={(e) => patch({ bRoll: e.target.value })}
                    placeholder="Paste B-roll link"
                    className={inputClassName}
                  />
                </Field>
                <Field label="References">
                  <input
                    maxLength={5000}
                    value={form.refs}
                    onChange={(e) => patch({ refs: e.target.value })}
                    placeholder="Paste references link"
                    className={inputClassName}
                  />
                </Field>
              </div>

              <Field label="Script">
                <textarea
                  rows={3}
                  maxLength={20000}
                  value={form.script}
                  onChange={(e) => patch({ script: e.target.value })}
                  placeholder="Paste your script or a link to it"
                  className={TEXTAREA_CLASS}
                />
              </Field>

              <Field label="Notes">
                <textarea
                  rows={4}
                  maxLength={5000}
                  value={form.notes}
                  onChange={(e) => patch({ notes: e.target.value })}
                  placeholder="Anything else the team should know"
                  className={TEXTAREA_CLASS}
                />
              </Field>
            </div>
          )}

          {step === 4 && (
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Section title="General information" defaultOpen>
                  <PreviewRow label="Title" value={form.title.trim()} />
                  {workspaces.length > 1 && <PreviewRow label="Folder" value={workspaceName(workspaceId)} />}
                  {requestableBrands.length > 1 && <PreviewRow label="Brand" value={brandName(form.brandId)} />}
                  <PreviewRow label="Task type" value={form.taskType} />
                  <PreviewRow label="Deadline" value={deadlineLabel} />
                </Section>

                <Section title={`Video(s) (${String(videoNames.length).padStart(2, "0")})`} defaultOpen>
                  {videoNames.length === 0 ? (
                    <span className="text-xs text-muted-foreground">No videos added.</span>
                  ) : (
                    videoNames.map((name, i) => <Pill key={i}>{name}</Pill>)
                  )}
                </Section>
              </div>

              <Section title="Assets" defaultOpen>
                <PreviewRow label="Raw footage" value={form.rawFootage.trim()} />
                <PreviewRow label="Collect files" value={form.collectFile.trim()} />
                <PreviewRow label="B-rolls" value={form.bRoll.trim()} />
                <PreviewRow label="References" value={form.refs.trim()} />
                <PreviewRow label="Script" value={form.script.trim()} />
              </Section>

              <Section title="Notes" defaultOpen>
                {form.notes.trim() ? (
                  <p className="max-h-32 overflow-y-auto text-sm whitespace-pre-wrap text-foreground">
                    {form.notes.trim()}
                  </p>
                ) : (
                  <span className="text-xs text-muted-foreground">No notes added.</span>
                )}
              </Section>
            </div>
          )}

          {error && (
            <div className="mt-4">
              <FormAlert variant="error">{error}</FormAlert>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-border p-5">
          <Button
            type="button"
            variant="outline"
            className="gap-1"
            disabled={step === 1 || submitting}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
          >
            <ChevronLeft className="size-3.5" />
            Back
          </Button>

          {step < STEP_COUNT ? (
            <Button
              type="button"
              className="gap-1"
              disabled={!canAdvance()}
              onClick={() => setStep((s) => Math.min(STEP_COUNT, s + 1))}
            >
              Next
              <ChevronRight className="size-3.5" />
            </Button>
          ) : (
            <Button type="button" className="gap-1.5" onClick={handleSubmit} disabled={submitting}>
              {submitting ? <Spinner className="size-3.5" /> : <Send className="size-3.5" />}
              {submitting ? "Sending..." : "Send request"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
