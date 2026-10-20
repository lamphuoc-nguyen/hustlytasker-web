"use client"

import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react"
import { ChevronDown, ChevronLeft, ChevronRight, Plus, X } from "lucide-react"

import { canWritePayroll } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { useCreateTaskDraft, type CreateTaskDraftControls } from "@/lib/hooks/use-create-task-draft"
import {
  createTaskDraftContext,
  createTaskDraftKey,
  pruneExpiredCreateTaskDrafts,
  readCreateTaskDraft,
  systemClock,
} from "@/lib/create-task-draft"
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
import { HelpTip } from "@/components/ui/help-tip"
import TaskStepper from "@/components/dashboard/create-task/task-stepper"
import StepGeneral from "@/components/dashboard/create-task/step-general"
import StepVideo from "@/components/dashboard/create-task/step-video"
import StepFinance from "@/components/dashboard/create-task/step-finance"
import StepAssets from "@/components/dashboard/create-task/step-assets"
import StepPreview from "@/components/dashboard/create-task/step-preview"
import { periodToSend } from "@/components/dashboard/create-task/period-field"
import { DraftRestoredNotice } from "@/components/dashboard/create-task/draft-restored-notice"
import { parseWizardDraft, type WizardDraft } from "@/components/dashboard/create-task/draft-data"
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

/** The empty form a launch opens on: the caller's project, and the kind picked from the menu (Media by default). */
function launchFormFor(defaultClient: { id: number; name: string } | undefined, kind: TaskKind): CreateTaskFormData {
  const base: CreateTaskFormData = defaultClient
    ? { ...emptyCreateTaskForm, client: { kind: "existing", id: defaultClient.id, label: defaultClient.name } }
    : emptyCreateTaskForm
  return kind === base.kind ? base : { ...base, kind, taskType: taskKindOption(kind).types[0] }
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
  const { user } = useCurrentUser()
  const [openState, setOpenState] = useState(false)
  const open = openProp ?? openState
  const setOpen = (next: boolean) => {
    setOpenState(next)
    onOpenChange?.(next)
  }
  // The kind picked from the menu this time — a board column's "Add task" (controlled open) starts on Media.
  const [launchKind, setLaunchKind] = useState<TaskKind>("MEDIA")
  const draftRef = useRef<CreateTaskDraftControls | null>(null)
  // True while a create is in flight: the dialog can't be closed then ([ADD-08] d) — closing and reopening mid-create
  // would bring the same form back as a draft and invite a duplicate.
  const busyRef = useRef(false)

  // VQ-20: one draft per user, workspace and launch context (this project, or "global").
  const draftKey = createTaskDraftKey({
    userId: user?.id,
    workspaceId,
    form: "wizard",
    context: createTaskDraftContext(defaultClient ? { clientId: defaultClient.id } : null),
  })
  // The preset names the launch: the caller's project AND the kind picked from the menu — a draft typed under another kind
  // stays stored, and the wizard opens on the kind just picked (a kind can't be changed once the task exists, VX-D26).
  const draftPreset = `${defaultClient ? `client:${defaultClient.id}` : "none"}|kind:${launchKind}`

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // X, Esc and a click outside all land here: save the very last keystroke before the form unmounts.
        if (!next) {
          if (busyRef.current) return
          draftRef.current?.flush()
        }
        setOpen(next)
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
          {TASK_KIND_OPTIONS.map(({ kind, label, description, icon: Icon }) => (
            <DropdownMenuItem
              key={kind}
              className="items-start gap-2.5 py-2"
              onClick={() => {
                setLaunchKind(kind)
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
        {/* The wizard lives inside the popup, which unmounts on close: every opening starts from the draft or empty,
            never from what the previous create left in memory ([ADD-06]). */}
        <CreateTaskWizard
          onCreate={onCreate}
          members={members}
          defaultClient={defaultClient}
          scopeLabel={scopeLabel}
          launchKind={launchKind}
          draftKey={draftKey}
          draftPreset={draftPreset}
          draftRef={draftRef}
          busyRef={busyRef}
          onCreated={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  )
}

interface CreateTaskWizardProps {
  onCreate: CreateTaskDialogProps["onCreate"]
  members: WorkspaceMemberRow[]
  defaultClient?: { id: number; name: string }
  scopeLabel?: string
  launchKind: TaskKind
  draftKey: string | null
  draftPreset: string
  draftRef: React.Ref<CreateTaskDraftControls>
  busyRef: React.RefObject<boolean>
  onCreated: () => void
}

function CreateTaskWizard({
  onCreate,
  members,
  defaultClient,
  scopeLabel,
  launchKind,
  draftKey,
  draftPreset,
  draftRef,
  busyRef,
  onCreated,
}: CreateTaskWizardProps) {
  const { workspaceId, workspaceRole, profile } = useActiveWorkspace()
  // Frozen for this opening: what "empty" means here, and what Discard goes back to.
  const [launchForm] = useState(() => launchFormFor(defaultClient, launchKind))
  const [initial] = useState(() => {
    const now = systemClock()
    pruneExpiredCreateTaskDrafts(now)
    const draft = draftKey ? readCreateTaskDraft(draftKey, parseWizardDraft, now) : null
    // A draft typed under another preset than the caller's stays where it is — the caller's preset wins.
    return draft && draft.preset === draftPreset
      ? { form: draft.data.form, step: draft.data.step, restored: true }
      : { form: launchForm, step: 1, restored: false }
  })
  const [step, setStep] = useState(initial.step)
  const [form, setForm] = useState<CreateTaskFormData>(initial.form)
  const [restored, setRestored] = useState(initial.restored)
  const steps = stepsFor(form.kind)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const launchJson = useMemo(() => JSON.stringify(launchForm), [launchForm])
  const draftValue = useMemo<WizardDraft>(() => ({ form, step }), [form, step])
  const draft = useCreateTaskDraft({
    key: draftKey,
    value: draftValue,
    preset: draftPreset,
    isPristine: (value) => JSON.stringify(value.form) === launchJson,
  })
  useImperativeHandle(draftRef, () => draft, [draft])

  // The dashboard's shared client list, not a fetch of our own. Opening the dialog still asks
  // for a fresh one — a brand added on the Clients page has to show up here — but the list
  // already in hand stays on screen while that lands, instead of an empty dropdown.
  const { clients, loading: clientsLoading, error: clientsError, reload: reloadClients } = useClientTree()
  // Payroll period round C: what the Period field shows, and what the create sends (a stale pick → the default).
  const periods = usePayrollPeriods(workspaceId)
  const periodId = periodToSend(form.payrollPeriodId, periods) || periods.defaultPeriodId
  const periodLabel = periodId ? (periods.findPeriod(periodId)?.name ?? "") : periods.loaded ? "No period" : ""

  useEffect(() => {
    if (workspaceId) reloadClients()
  }, [workspaceId, reloadClients])

  function patch(fields: Partial<CreateTaskFormData>) {
    setForm((prev) => ({ ...prev, ...fields }))
  }

  function discardDraft() {
    draft.discard()
    setStep(1)
    setForm(launchForm)
    setRestored(false)
    setError(null)
  }

  function canAdvance() {
    if (step === 1) return !!form.deadline
    if (step === 2) return getVideoNames(form.videoNames, form.kind).length > 0
    return true
  }

  async function handleSubmit() {
    busyRef.current = true
    setSubmitting(true)
    setError(null)
    let failureMessage: string | null
    try {
      // A period picked earlier that is no longer OPEN (a restored draft) goes as the default instead (contract §4.1).
      const toCreate = { ...form, payrollPeriodId: periodToSend(form.payrollPeriodId, periods) }
      failureMessage = await onCreate(toCreate, (client) => {
        patch({ client: { kind: "existing", id: client.id, label: client.name } })
        // The wizard just created it; put it in the shared list so the tree and every other
        // reader see it without another round trip.
        reloadClients()
      })
    } catch {
      failureMessage = "Couldn't create the task."
    } finally {
      busyRef.current = false
    }
    setSubmitting(false)
    if (failureMessage) {
      // The draft stays: a retry, or a reopen within 3 minutes, still has everything.
      setError(failureMessage)
      return
    }
    // [ADD-22]: the draft goes BEFORE the dialog closes, and this form can't write it again — not from the close,
    // the unmount, a pending timer, or the reset below.
    draft.clear()
    onCreated()
    setStep(1)
    setForm(launchForm)
    setRestored(false)
    setError(null)
  }

  return (
    <>
      <div className="flex items-start justify-between gap-3 p-5 pb-0">
        {/* The step's hint waits behind the (?): the stepper and the fields already say what each step holds. */}
        <div className="flex items-center gap-1.5">
          <h2 className="text-base font-semibold text-foreground">
            Step {step}. {steps.titles[step - 1]}:
          </h2>
          <HelpTip topic={`Step ${step}. ${steps.titles[step - 1]}`} content={steps.subtitles[step - 1]} />
        </div>
        <DialogClose
          aria-label="Close"
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </DialogClose>
      </div>

      <div className="px-5 pt-4">
        <TaskStepper step={step} onStepClick={setStep} steps={steps.labels} />
      </div>

      <div className="max-h-[55vh] overflow-y-auto px-5 py-4">
        {restored && <DraftRestoredNotice onDiscard={discardDraft} className="mb-4" />}
        {step === 1 && (
          <StepGeneral
            workspaceId={workspaceId}
            canCreatePeriod={canWritePayroll(workspaceRole, profile?.role)}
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
        {step === 5 && <StepPreview form={form} members={members} periodLabel={periodLabel} />}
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
    </>
  )
}
