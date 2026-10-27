"use client"

import ResourceSlotEditor from "@/components/dashboard/task-resources/resource-slot-editor"
import { RESOURCE_SLOTS, type ResourceInput, type ResourceSlot } from "@/lib/api/task-resources"
import { TASK_PROPERTY_LABELS } from "@/lib/task-properties"

import { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react"
import {
  Bookmark,
  Check,
  Copy,
  Link2,
  ListPlus,
  Minus,
  Plus,
  Rocket,
  Tag as TagIcon,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  X,
} from "lucide-react"

import {
  createPriceTemplate,
  createTag,
  deletePriceTemplate,
  getMyTags,
  getPriceTemplates,
} from "@/lib/api"
import type { PriceTemplateResponse, TagCategoryResponse, TaskKind } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { canManageWorkspace } from "@/lib/access"
import { DONG_SYMBOL, formatVnd, formatVndRate } from "@/lib/currency"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { usePayrollPeriods } from "@/lib/hooks/use-payroll-periods"
import { useCreateTaskDraft, type CreateTaskDraftControls } from "@/lib/hooks/use-create-task-draft"
import {
  createTaskDraftContext,
  createTaskDraftKey,
  pruneExpiredCreateTaskDrafts,
  readCreateTaskDraft,
  systemClock,
} from "@/lib/create-task-draft"
import { useExchangeRates, vndPerUnit } from "@/lib/hooks/use-exchange-rates"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { cn } from "@/lib/utils"
import AssigneePicker from "@/components/dashboard/assignee-picker"
import DatePickerField from "@/components/dashboard/create-task/date-picker-field"
import { Field, inputClassName } from "@/components/dashboard/create-task/field"
import {
  createTasksInScope,
  ProjectFields,
  type TaskScope,
} from "@/components/dashboard/create-task/new-task-menu"
import NotesEditor from "@/components/dashboard/create-task/notes-editor"
import CreateTaskPeriodField, { periodToSend } from "@/components/dashboard/create-task/period-field"
import {
  EMPTY_SEVERAL_TASKS_DRAFT,
  parseSeveralTasksDraft,
  type SeveralTasksDraft,
} from "@/components/dashboard/create-task/draft-data"
import { DraftRestoredNotice } from "@/components/dashboard/create-task/draft-restored-notice"
import { TASK_KIND_OPTIONS, taskKindOption } from "@/components/dashboard/create-task/task-kinds"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/components/ui/toast"

interface BulkCreateProps {
  onOpenChange: (open: boolean) => void
  workspaceId: string | null
  scope?: TaskScope
  members: WorkspaceMemberRow[]
  onCreated: (taskIds: string[]) => void | Promise<void>
  /** The Period field may offer "Create period" (workspace and team admin — `canWritePayroll`). */
  canCreatePeriod?: boolean
}

const vnd = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 })
const usdFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })

const selectTriggerClassName =
  "h-10 w-full justify-between rounded-lg border-border px-3 text-sm font-normal text-foreground data-placeholder:text-muted-foreground"

/** What the form does — behind the (?) after its title, and still the dialog's description for screen readers. */
const SEVERAL_TASKS_HELP = "Everything below is shared by every task — one task per name in the list."

interface BulkCreateFormProps extends BulkCreateProps {
  /** VQ-20 — see createTaskDraftKey; null while the user isn't loaded (nothing saved then). */
  draftKey: string | null
  draftPreset: string
  draftRef: React.Ref<CreateTaskDraftControls>
  /** True while the create is in flight — the dialog refuses to close then ([ADD-08] d). */
  busyRef: React.RefObject<boolean>
}

/**
 * "Several tasks" — HustlyTasker's bulk form (general info, finance, resources & notes, the task list), every field
 * shared by all the tasks it makes, in Velox's dialog. Closing unmounts the form, so every opening starts from the
 * draft it was closed with (VQ-20: kept 3 minutes after the last edit) or empty — never from a previous create.
 */
export function BulkCreateDialog({ open, ...props }: BulkCreateProps & { open: boolean }) {
  const { user } = useCurrentUser()
  const draftRef = useRef<CreateTaskDraftControls | null>(null)
  // A create in flight can't be closed: closing and reopening mid-create would bring the same form back as a draft
  // and invite a duplicate.
  const busyRef = useRef(false)
  // One draft per user, workspace and launch context: this project (and folder), or "global" on the Tasks page.
  const context = createTaskDraftContext(props.scope)
  const draftKey = createTaskDraftKey({ userId: user?.id, workspaceId: props.workspaceId, form: "several", context })
  const { onOpenChange } = props
  // X, Esc, a click outside and Cancel all close through here: save the very last keystroke before the form unmounts.
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      if (busyRef.current) return
      draftRef.current?.flush()
    }
    onOpenChange(next)
  }
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent showClose={false} className="max-w-3xl gap-0 p-0">
        <BulkCreateForm
          {...props}
          onOpenChange={handleOpenChange}
          draftKey={draftKey}
          draftPreset={context}
          draftRef={draftRef}
          busyRef={busyRef}
        />
      </DialogContent>
    </Dialog>
  )
}

/** A titled block of the form — an icon tile, a small caps title and an optional action on the right. */
function Section({
  icon: Icon,
  title,
  hint,
  help,
  action,
  children,
  className,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  /** A visible instruction under the title ("Paste the video names — one per line"). */
  hint?: string
  /** What the section does — behind a (?) after the title. */
  help?: string
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
}) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-xl border border-border bg-card p-4", className)}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary-ink">
            <Icon className="size-3.5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-xs font-semibold tracking-wider text-foreground uppercase">{title}</h3>
              {help && <HelpTip topic={title} content={help} />}
            </div>
            {hint && <p className="truncate text-xs text-muted-foreground">{hint}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  )
}

/** Digits only, shown with the Vietnamese thousand separator ("1.250.000"). */
function parseVnd(text: string): number {
  const digits = text.replace(/\D/g, "")
  return digits ? Number(digits) : 0
}

/** Dollars may carry cents: digits and one decimal point. */
function cleanUsd(text: string): string {
  const cleaned = text.replace(/[^\d.]/g, "")
  const [whole, ...rest] = cleaned.split(".")
  return rest.length > 0 ? `${whole}.${rest.join("").slice(0, 2)}` : whole
}

function plainText(html: string): string {
  if (typeof window === "undefined") return html
  const doc = new DOMParser().parseFromString(html, "text/html")
  return doc.body.textContent?.trim() ?? ""
}

function BulkCreateForm({
  onOpenChange,
  workspaceId,
  scope,
  members,
  onCreated,
  draftKey,
  draftPreset,
  draftRef,
  busyRef,
  canCreatePeriod = false,
}: BulkCreateFormProps) {
  const { user: currentUser } = useCurrentUser()
  const { byId } = useClientTree()
  // Managers are the workspace's OWNERs and ADMINs, out of the same roster the Editor picker uses (as in the wizard).
  const managers = members.filter((m) => canManageWorkspace(m.role))

  // VQ-20: a live draft for this user/workspace/context fills the form as it opens.
  const [initial] = useState(() => {
    const now = systemClock()
    pruneExpiredCreateTaskDrafts(now)
    const draft = draftKey ? readCreateTaskDraft(draftKey, parseSeveralTasksDraft, now) : null
    // A draft typed under another preset than the caller's stays where it is — the caller's preset wins.
    return draft && draft.preset === draftPreset
      ? { values: draft.data, restored: true }
      : { values: EMPTY_SEVERAL_TASKS_DRAFT, restored: false }
  })
  const [restored, setRestored] = useState(initial.restored)

  // General
  const [kind, setKind] = useState<TaskKind>(initial.values.kind)
  const [type, setType] = useState<string>(initial.values.type)
  const [brandId, setBrandId] = useState<number | null>(initial.values.brandId)
  const [projectId, setProjectId] = useState<number | null>(initial.values.projectId)
  const [deadlineDate, setDeadlineDate] = useState(initial.values.deadlineDate)
  const [deadlineTime, setDeadlineTime] = useState(initial.values.deadlineTime)
  const [managerId, setManagerId] = useState(initial.values.managerId)
  // Payroll period round C: "" = the newest OPEN period (preselected in the field, the server's default).
  const [payrollPeriodId, setPayrollPeriodId] = useState(initial.values.payrollPeriodId)
  const periods = usePayrollPeriods(workspaceId)
  const [assigneeId, setAssigneeId] = useState(initial.values.assigneeId)
  // Finance
  const [usdText, setUsdText] = useState(initial.values.usdText)
  const [wage, setWage] = useState(initial.values.wage)
  // Resources & notes
  const [resourceItems, setResourceItems] = useState<ResourceInput[]>(() => {
    const items = [...(initial.values.resourceItems ?? [])]
    const legacy: [ResourceSlot, string][] = [["RAW_FOOTAGE", initial.values.linkRaw], ["BROLLS", initial.values.linkBroll], ["COLLECT_FILES", initial.values.collectFiles], ["SUBMISSION_FOLDER", initial.values.submissionFolder], ["REFERENCES", initial.values.references]]
    for (const [slot, url] of legacy) if (url.trim() && !items.some(i => i.slot === slot && i.url === url.trim())) items.push({ slot, kind: "URL", url: url.trim() })
    return items
  })
  const [resourceLinkDrafts, setResourceLinkDrafts] = useState<Partial<Record<ResourceSlot, string>>>(initial.values.resourceLinkDrafts ?? {})
  const [resourceBusy, setResourceBusy] = useState<Partial<Record<ResourceSlot, boolean>>>({})
  const resourcesBusy = Object.values(resourceBusy).some(Boolean)
  const [notes, setNotes] = useState(initial.values.notes)
  const [tagIds, setTagIds] = useState<string[]>(initial.values.tagIds)
  // Task list
  const [names, setNames] = useState(initial.values.names)

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const draftValue = useMemo<SeveralTasksDraft>(
    () => ({
      kind,
      type,
      brandId,
      projectId,
      deadlineDate,
      deadlineTime,
      managerId,
      payrollPeriodId,
      assigneeId,
      usdText,
      wage,
      resourceItems,
      resourceLinkDrafts,
      linkRaw: "", linkBroll: "", collectFiles: "", submissionFolder: "", references: "",
      notes,
      tagIds,
      names,
    }),
    [
      kind,
      type,
      brandId,
      projectId,
      deadlineDate,
      deadlineTime,
      managerId,
      payrollPeriodId,
      assigneeId,
      usdText,
      wage,
      resourceItems,
      resourceLinkDrafts,
      notes,
      tagIds,
      names,
    ],
  )
  const draft = useCreateTaskDraft({
    key: draftKey,
    value: draftValue,
    preset: draftPreset,
    isPristine: (value) => Object.entries(EMPTY_SEVERAL_TASKS_DRAFT).every(([key, empty]) => JSON.stringify(value[key as keyof SeveralTasksDraft]) === JSON.stringify(empty)),
  })
  useImperativeHandle(draftRef, () => draft, [draft])

  function discardDraft() {
    draft.discard()
    const empty = EMPTY_SEVERAL_TASKS_DRAFT
    setKind(empty.kind)
    setType(empty.type)
    setBrandId(empty.brandId)
    setProjectId(empty.projectId)
    setDeadlineDate(empty.deadlineDate)
    setDeadlineTime(empty.deadlineTime)
    setManagerId(empty.managerId)
    setPayrollPeriodId(empty.payrollPeriodId)
    setAssigneeId(empty.assigneeId)
    setUsdText(empty.usdText)
    setWage(empty.wage)
    setResourceItems([])
    setResourceLinkDrafts({})
    setNotes(empty.notes)
    setTagIds(empty.tagIds)
    setNames(empty.names)
    setRestored(false)
    setError(null)
  }

  const titles = names
    .split("\n")
    .map((n) => n.trim())
    .filter(Boolean)
  const target: TaskScope | null = scope ?? (projectId !== null ? { clientId: projectId } : null)

  const usd = Number(usdText) || 0
  const rate = vndPerUnit(useExchangeRates(), "USD")
  const revenue = usd * (rate ?? 0)
  const editorShare = revenue > 0 && wage > 0 ? (wage / revenue) * 100 : null
  // Same warning as the Pricing popover on a task: the editor would be paid more than the client pays.
  const overpaid = editorShare !== null && wage > revenue

  const scopeLabel = useMemo(() => {
    if (!scope) return null
    const project = byId.get(scope.clientId)
    if (!project) return null
    const brand = project.parentId !== null ? byId.get(project.parentId) : null
    return brand ? `${brand.name} / ${project.name}` : project.name
  }, [scope, byId])

  async function submit() {
    if (!workspaceId || !target || titles.length === 0 || resourcesBusy) return
    const submittedResources = [...resourceItems]
    for (const [slot, raw] of Object.entries(resourceLinkDrafts)) if (raw?.trim()) {
      submittedResources.push({ slot: slot as ResourceSlot, kind: "URL", url: raw.trim() })
    }
    if (RESOURCE_SLOTS.some(slot => submittedResources.filter(item => item.slot === slot).length > 20)) { setError("Each resource field can hold up to 20 items."); return }
    busyRef.current = true
    setSubmitting(true)
    setError(null)
    const note = plainText(notes) ? sanitizeNotesHtml(notes) : undefined
    let result: Awaited<ReturnType<typeof createTasksInScope>>
    try {
      result = await createTasksInScope(workspaceId, target, {
        propertySet: "FULL",
        kind,
        titles,
        type,
        deadline: deadlineDate ? `${deadlineDate}T${deadlineTime || "00:00"}:00` : undefined,
        managerId: managerId || undefined,
        // A period picked earlier that is no longer OPEN (a restored draft) goes as the default instead.
        payrollPeriodId: periodToSend(payrollPeriodId, periods) || undefined,
        assigneeId: assigneeId || undefined,
        extras: {
          jobPriceUSD: usd > 0 ? usd : undefined,
          wageVND: wage > 0 ? wage : undefined,
          notesEn: note,
          resourceItems: submittedResources,
          tagIds,
        },
      })
    } finally {
      busyRef.current = false
    }
    setSubmitting(false)
    if ("error" in result) {
      // Nothing was created: the draft stays for a retry or a reopen within 3 minutes.
      setError(result.error)
      return
    }
    // [ADD-22]: the tasks exist — the draft goes BEFORE the dialog closes, and this form can't write it again (not the
    // close flush, the unmount, nor a pending timer), so reopening starts empty instead of offering a duplicate.
    draft.clear()
    onOpenChange(false)
    toast.add({
      type: result.warning ? "error" : "success",
      title: `${result.ids.length} task${result.ids.length === 1 ? "" : "s"} created`,
      description: result.warning,
    })
    await onCreated(result.ids)
  }

  return (
    <>
      <div className="flex items-start justify-between gap-3 p-5 pb-4">
        <div className="flex min-w-0 items-center gap-1.5">
          <DialogTitle>Create several tasks</DialogTitle>
          <HelpTip topic="Create several tasks" content={SEVERAL_TASKS_HELP} />
          {/* Kept for aria-describedby — the dialog is still announced with it. */}
          <DialogDescription className="sr-only">{SEVERAL_TASKS_HELP}</DialogDescription>
        </div>
        <DialogClose
          aria-label="Close"
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" />
        </DialogClose>
      </div>

      <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto border-t border-border px-5 py-4 [&>*]:shrink-0">
        {restored && <DraftRestoredNotice onDiscard={discardDraft} />}
        <SegmentedToggle
          value={kind}
          onChange={(next) => {
            setKind(next)
            const types = taskKindOption(next).types
            setType((current) => (types.includes(current) ? current : types[0]))
          }}
          options={TASK_KIND_OPTIONS.map((o) => ({ value: o.kind, label: o.label, icon: o.icon }))}
        />

        <div className="grid gap-4 md:grid-cols-2">
          <Section icon={Users} title="General">
            {scope ? (
              <Field label="Project">
                <p className="flex h-10 items-center truncate rounded-lg border border-border bg-muted px-3 text-sm text-foreground">
                  {scopeLabel ?? "This project"}
                </p>
              </Field>
            ) : (
              <div className="-mt-4">
                <ProjectFields
                  workspaceId={workspaceId}
                  brandId={brandId}
                  projectId={projectId}
                  onBrand={(id) => {
                    setBrandId(id)
                    setProjectId(null)
                  }}
                  onProject={setProjectId}
                />
              </div>
            )}
            <Field label="Task type">
              <Select value={type} onValueChange={(v) => setType(v ?? type)}>
                <SelectTrigger className={selectTriggerClassName}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {taskKindOption(kind).types.map((t) => (
                    <SelectItem key={t} value={t}>
                      {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Deadline">
              <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
                <DatePickerField value={deadlineDate} onChange={setDeadlineDate} />
                <input
                  type="time"
                  aria-label="Deadline time"
                  value={deadlineTime}
                  disabled={!deadlineDate}
                  onChange={(e) => setDeadlineTime(e.target.value)}
                  className={cn(inputClassName, "px-2 disabled:opacity-50")}
                />
              </div>
            </Field>
            <Field label="Manager">
              <AssigneePicker
                members={managers}
                value={managerId || null}
                onValueChange={(userId) => setManagerId(userId ?? "")}
                currentUserId={currentUser?.id}
                // Nothing picked = the creator manages the tasks (the server's default, [ADD-11] a).
                placeholder="You (default)"
                triggerClassName="w-full"
              />
            </Field>
            <CreateTaskPeriodField
              workspaceId={workspaceId}
              value={payrollPeriodId}
              onChange={setPayrollPeriodId}
              plural
              canCreate={canCreatePeriod}
            />
            <Field label="Editor">
              <AssigneePicker
                members={members}
                value={assigneeId || null}
                onValueChange={(userId) => setAssigneeId(userId ?? "")}
                currentUserId={currentUser?.id}
                placeholder="Leave blank — goes to the task queue"
                triggerClassName="w-full"
              />
            </Field>
          </Section>

          <Section
            icon={Wallet}
            title="Pricing"
            action={
              <PriceTemplatesMenu
                workspaceId={workspaceId}
                current={{ usd, wage }}
                onPick={(t) => {
                  if (t.priceUSD != null) setUsdText(String(t.priceUSD))
                  if (t.wageVND != null) setWage(t.wageVND)
                }}
              />
            }
          >
            <Field label="Job price (USD)">
              <div className="flex h-10 items-center gap-1.5 rounded-lg border border-border bg-background px-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
                <span className="text-sm text-muted-foreground">$</span>
                <input
                  inputMode="decimal"
                  value={usdText}
                  onChange={(e) => setUsdText(cleanUsd(e.target.value))}
                  placeholder="0"
                  className="w-full bg-transparent text-sm text-foreground tabular-nums outline-none placeholder:text-muted-foreground"
                />
              </div>
            </Field>
            <Field label="Editor reward (VND)">
              <div className="flex h-10 items-center gap-1.5 rounded-lg border border-border bg-background px-3 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
                <span className="text-sm text-muted-foreground">{DONG_SYMBOL}</span>
                <input
                  inputMode="numeric"
                  value={wage ? vnd.format(wage) : ""}
                  onChange={(e) => setWage(parseVnd(e.target.value))}
                  placeholder="0"
                  className="w-full bg-transparent text-sm text-foreground tabular-nums outline-none placeholder:text-muted-foreground"
                />
              </div>
            </Field>

            <dl className="mt-auto flex flex-col gap-2 rounded-lg bg-muted px-3.5 py-3 text-xs">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Exchange rate</dt>
                <dd className="text-foreground tabular-nums">
                  {rate ? `1 USD = ${formatVndRate(rate)}` : "Loading…"}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Revenue</dt>
                <dd className="font-semibold text-foreground tabular-nums">{formatVnd(revenue)}</dd>
              </div>
              {editorShare !== null && <EditorShareRow share={editorShare} />}
            </dl>
            {overpaid && <p className="text-xs text-destructive">The editor is paid more than the client pays for this task.</p>}
          </Section>
        </div>

        <Section icon={Link2} title="Resources & notes" help="Copied onto every task.">
          <TagChips workspaceId={workspaceId} selected={tagIds} onChange={setTagIds} />
          <div className="grid gap-3 sm:grid-cols-2">
            {RESOURCE_SLOTS.map(slot => <ResourceSlotEditor key={slot} slot={slot} label={TASK_PROPERTY_LABELS[slot]}
              workspaceId={workspaceId ?? ""} canEdit={!submitting && !!workspaceId} project={target ? byId.get(target.clientId) ?? null : null}
              brand={target && byId.get(target.clientId)?.parentId ? byId.get(byId.get(target.clientId)!.parentId!) ?? null : null}
              items={resourceItems.filter(item => item.slot === slot)}
              linkDraft={resourceLinkDrafts[slot] ?? ""} onLinkDraftChange={value => setResourceLinkDrafts(current => { const next = { ...current }; if (value) next[slot] = value; else delete next[slot]; return next })}
              onAdd={async item => { setResourceItems(current => [...current, item]) }}
              onRemove={async index => { setResourceItems(current => { let seen = -1; return current.filter(item => item.slot !== slot || ++seen !== index) }) }}
              onBusyChange={busy => setResourceBusy(current => current[slot] === busy ? current : { ...current, [slot]: busy })} />)}
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">Notes</span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                className="gap-1 text-muted-foreground"
                disabled={!plainText(notes)}
                onClick={() => {
                  void navigator.clipboard.writeText(plainText(notes)).then(() =>
                    toast.add({ type: "success", title: "Notes copied" }),
                  )
                }}
              >
                <Copy className="size-3" />
                Copy
              </Button>
            </div>
            <NotesEditor value={notes} onChange={setNotes} placeholder="Notes for the editor..." />
          </div>
        </Section>

        <Section
          icon={ListPlus}
          title={`Task list (${titles.length})`}
          hint="Paste the video names — one per line"
          action={
            titles.length > 0 && (
              <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground tabular-nums">
                {titles.length} {kind === "DOCUMENT" ? "doc" : "video"}
                {titles.length === 1 ? "" : "s"}
              </span>
            )
          }
        >
          <textarea
            value={names}
            onChange={(e) => setNames(e.target.value)}
            rows={7}
            placeholder={"Intro video\nReview video 1\nReview video 2"}
            className="min-h-36 resize-y rounded-lg border border-border bg-background px-3 py-2.5 font-mono text-sm leading-relaxed text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </Section>

        {error && <FormAlert variant="error">{error}</FormAlert>}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-border p-5">
        <p className="text-xs text-muted-foreground">
          {!target
            ? "Pick a brand and project first."
            : titles.length === 0
              ? "Add at least one name to the task list."
              : `${titles.length} task${titles.length === 1 ? "" : "s"} will be created.`}
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" disabled={submitting} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            className="gap-1.5 font-semibold"
            disabled={submitting || resourcesBusy || !target || titles.length === 0}
            onClick={() => void submit()}
          >
            <Rocket className="size-4" />
            {submitting
              ? "Creating..."
              : titles.length > 0
                ? `Create ${titles.length} task${titles.length === 1 ? "" : "s"}`
                : "Create tasks"}
          </Button>
        </div>
      </div>
    </>
  )
}

/** HustlyTasker's "editor share": the reward against the job's revenue — healthy above 50%, low under 30%. */
function EditorShareRow({ share }: { share: number }) {
  const tone = share > 50 ? "good" : share < 30 ? "low" : "mid"
  const Icon = tone === "good" ? TrendingUp : tone === "low" ? TrendingDown : Minus
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 border-t border-border pt-2 font-semibold",
        tone === "good" && "text-primary-ink",
        tone === "mid" && "text-amber-700 dark:text-amber-400",
        tone === "low" && "text-destructive",
      )}
    >
      <dt className="flex items-center gap-1.5">
        <Icon className="size-3.5" />
        Editor share
      </dt>
      <dd className="tabular-nums">{share.toFixed(1)}%</dd>
    </div>
  )
}

/** Saved USD/VND pairs: pick one to fill both prices, save the current pair, or delete one. */
function PriceTemplatesMenu({
  workspaceId,
  current,
  onPick,
}: {
  workspaceId: string | null
  current: { usd: number; wage: number }
  onPick: (template: PriceTemplateResponse) => void
}) {
  const [templates, setTemplates] = useState<PriceTemplateResponse[] | null>(null)
  const [name, setName] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!workspaceId) return
    let cancelled = false
    getPriceTemplates(workspaceId)
      .then(({ data }) => !cancelled && setTemplates(data))
      .catch(() => !cancelled && setTemplates([]))
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  async function save() {
    const trimmed = name.trim()
    if (!workspaceId || !trimmed) return
    setSaving(true)
    try {
      const { data } = await createPriceTemplate(workspaceId, {
        name: trimmed,
        priceUSD: current.usd || undefined,
        wageVND: current.wage || undefined,
      })
      setTemplates((list) => [...(list ?? []), data])
      setName("")
    } catch (err) {
      // QA S5 (BUG-S5-007): English only. `err.message` is the backend's Vietnamese ("Yêu cầu không hợp lệ").
      toast.add({
        type: "error",
        title: "Couldn't save the template",
        description: apiErrorMessage(err, "Check the name and try again."),
      })
    } finally {
      setSaving(false)
    }
  }

  async function remove(template: PriceTemplateResponse) {
    if (!workspaceId) return
    try {
      await deletePriceTemplate(workspaceId, template.id)
      setTemplates((list) => (list ?? []).filter((t) => t.id !== template.id))
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete the template",
        description: apiErrorMessage(err, "Reload the templates and try again."),
      })
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={!workspaceId}
        render={<Button type="button" variant="outline" size="sm" className="gap-1.5" />}
      >
        <Bookmark className="size-3.5" />
        Templates
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        {templates === null ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">Loading…</p>
        ) : templates.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">No price templates yet.</p>
        ) : (
          templates.map((t) => (
            <DropdownMenuItem key={t.id} className="group gap-2" onClick={() => onPick(t)}>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{t.name}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {t.priceUSD != null ? `$${usdFormat.format(t.priceUSD)}` : "—"}
                  {" · "}
                  {t.wageVND != null ? formatVnd(t.wageVND) : "—"}
                </span>
              </span>
              <button
                type="button"
                aria-label={`Delete ${t.name}`}
                onClick={(e) => {
                  e.stopPropagation()
                  void remove(t)
                }}
                className="rounded-md p-1 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-data-highlighted:opacity-100 hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
              </button>
            </DropdownMenuItem>
          ))
        )}
        <DropdownMenuSeparator />
        <form
          className="flex items-center gap-1.5 p-1"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
          // Typing a name must not jump around the menu (typeahead); Escape still closes it.
          onKeyDown={(e) => e.key !== "Escape" && e.stopPropagation()}
        >
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            // QA S5 (BUG-S5-007): the server's own limit (CreatePriceTemplateRequest: 100), so a long name is stopped
            // as it is typed rather than refused after Save with the backend's Vietnamese text.
            maxLength={100}
            placeholder="Save current prices as…"
            className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring"
          />
          <Button type="submit" size="sm" disabled={saving || !name.trim() || (!current.usd && !current.wage)}>
            Save
          </Button>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Your tag library as toggle chips, with a quick "New tag". Tags are personal (up to 15 per account). */
function TagChips({
  workspaceId,
  selected,
  onChange,
}: {
  workspaceId: string | null
  selected: string[]
  onChange: (ids: string[]) => void
}) {
  const [tags, setTags] = useState<TagCategoryResponse[] | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!workspaceId) return
    let cancelled = false
    getMyTags(workspaceId)
      .then(({ data }) => !cancelled && setTags(data))
      .catch(() => !cancelled && setTags([]))
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  async function add() {
    const name = draft?.trim()
    if (!workspaceId || !name) return
    setBusy(true)
    try {
      const { data } = await createTag(workspaceId, name)
      setTags((list) => [...(list ?? []), data])
      onChange([...selected, data.id])
      setDraft(null)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't create the tag",
        description: apiErrorMessage(err, "Check the name and try again."),
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 flex items-center gap-1 text-xs font-semibold text-foreground">
        <TagIcon className="size-3.5 text-muted-foreground" />
        Tags
      </span>
      {(tags ?? []).map((tag) => {
        const on = selected.includes(tag.id)
        return (
          <button
            key={tag.id}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(on ? selected.filter((id) => id !== tag.id) : [...selected, tag.id])}
            className={cn(
              "flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors",
              on
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {on && <Check className="size-3" />}
            {tag.name}
          </button>
        )
      })}
      {draft === null ? (
        <button
          type="button"
          onClick={() => setDraft("")}
          disabled={!workspaceId}
          className="flex h-7 items-center gap-1 rounded-full border border-dashed border-border px-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Plus className="size-3" />
          New tag
        </button>
      ) : (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault()
            void add()
          }}
        >
          <input
            autoFocus
            value={draft}
            maxLength={30}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setDraft(null))}
            placeholder="Tag name"
            className="h-7 w-32 rounded-full border border-border bg-background px-2.5 text-xs outline-none focus-visible:border-ring"
          />
          <Button type="submit" size="xs" disabled={busy || !draft.trim()}>
            Add
          </Button>
          <Button type="button" variant="ghost" size="icon-xs" aria-label="Cancel" onClick={() => setDraft(null)}>
            <X className="size-3" />
          </Button>
        </form>
      )}
    </div>
  )
}
