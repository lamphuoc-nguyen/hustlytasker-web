"use client"

import { useState } from "react"
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react"

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import TaskStepper from "@/components/dashboard/create-task/task-stepper"
import StepGeneral from "@/components/dashboard/create-task/step-general"
import StepVideo from "@/components/dashboard/create-task/step-video"
import StepFinance from "@/components/dashboard/create-task/step-finance"
import StepAssets from "@/components/dashboard/create-task/step-assets"
import StepPreview from "@/components/dashboard/create-task/step-preview"
import {
  emptyCreateTaskForm,
  getVideoNames,
  type CreateTaskFormData,
} from "@/components/dashboard/create-task/types"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"

const STEP_TITLES = ["Information", "Video", "Finance", "Assets", "Preview"]
const STEP_SUBTITLES = [
  "Select client, task type, and project deadline.",
  "Name each video for the editor to work on.",
  "Set job price and editor compensation.",
  "Add resource links and notes for the editor.",
  "Review everything, then create the task.",
]
const STEP_COUNT = STEP_TITLES.length

interface CreateTaskDialogProps {
  /** Returns an error message on failure, or null on success. */
  onCreate: (form: CreateTaskFormData) => Promise<string | null>
  members: WorkspaceMemberRow[]
}

export default function CreateTaskDialog({ onCreate, members }: CreateTaskDialogProps) {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(1)
  const [form, setForm] = useState<CreateTaskFormData>(emptyCreateTaskForm)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function patch(fields: Partial<CreateTaskFormData>) {
    setForm((prev) => ({ ...prev, ...fields }))
  }

  function reset() {
    setStep(1)
    setForm(emptyCreateTaskForm)
    setError(null)
  }

  function canAdvance() {
    if (step === 1) return !!form.deadline
    if (step === 2) return getVideoNames(form.videoNames).length > 0
    return true
  }

  async function handleSubmit() {
    setSubmitting(true)
    setError(null)
    const failureMessage = await onCreate(form)
    setSubmitting(false)
    if (failureMessage) {
      setError(failureMessage)
      return
    }
    setOpen(false)
    reset()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) reset()
      }}
    >
      <DialogTrigger render={<Button className="gap-1.5" />}>
        <Plus className="size-4" />
        Add task
      </DialogTrigger>

      <DialogContent showClose={false} className="max-w-lg gap-0 p-0">
        <div className="flex items-start justify-between gap-3 p-5 pb-0">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Step {step}. {STEP_TITLES[step - 1]}:
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {STEP_SUBTITLES[step - 1]}
            </p>
          </div>
          <DialogClose className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            <X className="size-4" />
          </DialogClose>
        </div>

        <div className="px-5 pt-4">
          <TaskStepper step={step} onStepClick={setStep} />
        </div>

        <div className="max-h-[55vh] overflow-y-auto px-5 py-4">
          {step === 1 && <StepGeneral form={form} onChange={patch} members={members} />}
          {step === 2 && <StepVideo form={form} onChange={patch} />}
          {step === 3 && <StepFinance form={form} onChange={patch} />}
          {step === 4 && <StepAssets form={form} onChange={patch} />}
          {step === 5 && <StepPreview form={form} members={members} />}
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
            <Button type="button" onClick={handleSubmit} disabled={submitting}>
              {submitting ? "Creating..." : "Add task"}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
