"use client"

import { useEffect, useState } from "react"
import { ChevronDown, ChevronLeft, ChevronRight, Plus, X } from "lucide-react"

import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import type { TaskKind } from "@/lib/api"
import { Dialog, DialogClose, DialogContent } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import TaskStepper from "@/components/dashboard/create-task/task-stepper"
import StepGeneral from "@/components/dashboard/create-task/step-general"
import StepVideo from "@/components/dashboard/create-task/step-video"
import StepFinance from "@/components/dashboard/create-task/step-finance"
import StepAssets from "@/components/dashboard/create-task/step-assets"
import StepPreview from "@/components/dashboard/create-task/step-preview"
import { TASK_KIND_OPTIONS, taskKindOption } from "@/components/dashboard/create-task/task-kinds"
import {
  emptyCreateTaskForm,
  getVideoNames,
  type CreateTaskFormData,
  type OnClientCreated,
} from "@/components/dashboard/create-task/types"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"

const STEP_COUNT = 5

/** The wizard's step names and hints; step 2 follows the kind picked from the "New task" menu. */
function stepsFor(kind: TaskKind) {
  const names = taskKindOption(kind).namesStep
  return {
    titles: ["Information", names.title, "Finance", "Assets", "Preview"],
    labels: ["General Info", names.title, "Finance", "Assets", "Preview"],
    subtitles: [
      "Select the project, task type, and deadline.",
      names.subtitle,
      "Set job price and editor compensation.",
      "Add resource links and notes for the editor.",
      "Review everything, then create the task.",
    ],
  }
}

interface CreateTaskDialogProps {
  /**
   * Returns an error message on failure, or null on success. Pass
   * `onClientCreated` through to submitTaskWizard — it swaps a "new" client in
   * the form for the one just created, so a retry doesn't create it twice.
   */
  onCreate: (form: CreateTaskFormData, onClientCreated: OnClientCreated) => Promise<string | null>
  members: WorkspaceMemberRow[]
  /** Pre-selects the Client field — the project page creates tasks on its own project. */
  defaultClient?: { id: number; name: string }
  /** Where the task lands, spelled out in step 1 — "Brands / Northstar / September campaign". */
  scopeLabel?: string
  triggerLabel?: string
  /**
   * Controlled open state, for opening the dialog from elsewhere too (the project board's per-column
   * "Add task"). Leave both unset and the trigger button alone opens it.
   */
  open?: boolean
  onOpenChange?: (open: boolean) => void
}

export default function CreateTaskDialog({
  onCreate,
  members,
  defaultClient,
  scopeLabel,
  triggerLabel = "Add task",
  open: openProp,
  onOpenChange,
}: CreateTaskDialogProps) {
  const { workspaceId } = useActiveWorkspace()
  const initialForm: CreateTaskFormData = defaultClient
    ? { ...emptyCreateTaskForm, client: { kind: "existing", id: defaultClient.id, label: defaultClient.name } }
    : emptyCreateTaskForm
  const [openState, setOpenState] = useState(false)
  const open = openProp ?? openState
  const setOpen = (next: boolean) => {
    setOpenState(next)
    onOpenChange?.(next)
  }
  const [step, setStep] = useState(1)
  const [form, setForm] = useState<CreateTaskFormData>(initialForm)
  const steps = stepsFor(form.kind)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // The dashboard's shared client list, not a fetch of our own. Opening the dialog still asks
  // for a fresh one — a brand added on the Clients page has to show up here — but the list
  // already in hand stays on screen while that lands, instead of an empty dropdown.
  const { clients, loading: clientsLoading, error: clientsError, reload: reloadClients } = useClientTree()

  useEffect(() => {
    if (open && workspaceId) reloadClients()
  }, [open, workspaceId, reloadClients])

  function patch(fields: Partial<CreateTaskFormData>) {
    setForm((prev) => ({ ...prev, ...fields }))
  }

  function reset() {
    setStep(1)
    setForm(initialForm)
    setError(null)
  }

  function canAdvance() {
    if (step === 1) return !!form.deadline
    if (step === 2) return getVideoNames(form.videoNames, form.kind).length > 0
    return true
  }

  async function handleSubmit() {
    setSubmitting(true)
    setError(null)
    const failureMessage = await onCreate(form, (client) => {
      patch({ client: { kind: "existing", id: client.id, label: client.name } })
      // The wizard just created it; put it in the shared list so the tree and every other
      // reader see it without another round trip.
      reloadClients()
    })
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
      {/* VX-D26: the kind is chosen first — it decides step 2 and what the task holds once created. */}
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button className="gap-1.5" />}>
          <Plus className="size-4" />
          {triggerLabel}
          <ChevronDown className="size-3.5 opacity-70" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          {TASK_KIND_OPTIONS.map(({ kind, label, description, icon: Icon, types }) => (
            <DropdownMenuItem
              key={kind}
              className="items-start gap-2.5 py-2"
              onClick={() => {
                setForm({ ...initialForm, kind, taskType: types[0] })
                setOpen(true)
              }}
            >
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-medium">{label}</span>
                <span className="text-xs text-muted-foreground">{description}</span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <DialogContent showClose={false} className="max-w-lg gap-0 p-0">
        <div className="flex items-start justify-between gap-3 p-5 pb-0">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Step {step}. {steps.titles[step - 1]}:
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {steps.subtitles[step - 1]}
            </p>
          </div>
          <DialogClose className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
            <X className="size-4" />
          </DialogClose>
        </div>

        <div className="px-5 pt-4">
          <TaskStepper step={step} onStepClick={setStep} steps={steps.labels} />
        </div>

        <div className="max-h-[55vh] overflow-y-auto px-5 py-4">
          {step === 1 && (
            <StepGeneral
              form={form}
              onChange={patch}
              members={members}
              clients={clients}
              // Nothing is ever fetched without a workspace, so don't show it as loading.
              clientsLoading={clientsLoading && !!workspaceId}
              clientsError={clientsError}
              // Only while the project it names is still the one picked.
              scopeLabel={
                defaultClient && form.client?.kind === "existing" && form.client.id === defaultClient.id
                  ? scopeLabel
                  : undefined
              }
            />
          )}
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
