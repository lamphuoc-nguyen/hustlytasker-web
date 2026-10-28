"use client"

import { useId, useState, type ReactNode } from "react"
import { Copy } from "lucide-react"

import { ApiError, duplicateTask } from "@/lib/api"
import type { DuplicateTaskInclude, TaskListItemResponse, TaskResponse } from "@/lib/api"
import { apiErrorCode, apiErrorMessage } from "@/lib/api-error-messages"
import { formatMoney } from "@/lib/currency"
import { removedPerson } from "@/lib/removed-member"
import { isBlankHtml } from "@/lib/rich-text"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { FormAlert } from "@/components/ui/form-alert"
import { Input } from "@/components/ui/input"
import { toast } from "@/components/ui/toast"
import { cn } from "@/lib/utils"
import { deadlineLabel, hasDeadline } from "@/lib/deadline"

export type DuplicateKey = keyof DuplicateTaskInclude

/** Every key the request names — sent explicitly, so the server's defaults never decide for the dialog. */
export const DUPLICATE_KEYS: readonly DuplicateKey[] = [
  "notes", "links", "files", "tags", "properties", "type", "deadline", "manager", "assignee", "clientPrice", "editorPay",
  "payrollPeriod", "document",
]

/** VIEW_NOT_PERMITTED — here it means a price or pay was asked for without Money access over the project. */
const MONEY_NOT_PERMITTED = 1615
/** The rename input's limit, so "Copy of …" of a long title is still a title the server takes. */
const TITLE_MAX = 500

/** One checkbox: its source value in a few words, or `empty` (disabled, "Empty") when the source has nothing to copy. */
export interface CopyOption {
  key: DuplicateKey
  label: string
  value: string | null
  empty: boolean
  /** Why it is off despite a value — a removed Manager or assignee can't be put on the copy. */
  unavailable?: string
}

export interface CopyGroup {
  title: string
  options: CopyOption[]
}

/** "2 links", "1 file" — `null` for none. */
const countOf = (count: number, noun: string) => (count > 0 ? `${count} ${noun}${count === 1 ? "" : "s"}` : null)

/**
 * The dialog's checklist for `task`, from what its list row already carries — nothing is fetched. A field the row
 * doesn't carry (an older server) is "unknown": offered without a value rather than marked empty. Money only for a
 * viewer who sees money on this task; the Document only for a DOCUMENT task.
 */
export function copyOptions(
  task: TaskListItemResponse,
  { canViewMoney, memberName }: { canViewMoney: boolean; memberName: (userId: string) => string | null }
): CopyGroup[] {
  const items = task.resourceItems
  const links = items ? items.filter((item) => item.kind === "URL").length : null
  const files = items ? items.filter((item) => item.kind !== "URL").length : null
  const notesKnown = task.notesEn !== undefined || task.notesVi !== undefined
  const notesBlank = isBlankHtml(task.notesEn) && isBlankHtml(task.notesVi)
  const tags = task.tags
  const tagNames = tags?.map((tag) => tag.name) ?? []
  const person = (who: "manager" | "assignee", key: DuplicateKey, label: string): CopyOption => {
    const userId = who === "manager" ? task.managerId : task.assigneeId
    const removed = removedPerson(task, who)
    if (removed) return { key, label, value: removed.name, empty: false, unavailable: "No longer on the team" }
    // A server without `managerId` says nothing about the Manager: offered, without a name.
    if (userId === undefined) return { key, label, value: null, empty: false }
    return { key, label, value: userId ? memberName(userId) : null, empty: !userId }
  }

  const groups: CopyGroup[] = [
    {
      title: "Content",
      options: [
        { key: "notes", label: "Notes", value: null, empty: notesKnown && notesBlank },
        { key: "links", label: "Links & references", value: links ? countOf(links, "link") : null, empty: links === 0 },
        { key: "files", label: "Files", value: files ? countOf(files, "file") : null, empty: files === 0 },
        ...(task.kind === "DOCUMENT"
          ? [{ key: "document" as const, label: "Document", value: null, empty: false }]
          : []),
      ],
    },
    {
      title: "Details",
      options: [
        { key: "type", label: "Type", value: task.type?.trim() || null, empty: !task.type?.trim() },
        {
          key: "deadline",
          label: "Deadline",
          // "Oct 29, 18:00" in the viewer's zone, "Oct 29" all day — the copy keeps the moment, the zone and all-day.
          value: deadlineLabel(task),
          empty: !hasDeadline(task),
        },
        {
          key: "tags",
          label: "Tags",
          value: tagNames.length > 2 ? `${tagNames.slice(0, 2).join(", ")} +${tagNames.length - 2}` : tagNames.join(", ") || null,
          empty: tags !== undefined && tags.length === 0,
        },
        { key: "properties", label: "Custom properties", value: null, empty: false },
        { key: "payrollPeriod", label: "Payroll period", value: task.payrollPeriodName ?? null, empty: !task.payrollPeriodId },
      ],
    },
    {
      title: "People",
      options: [person("manager", "manager", "Manager"), person("assignee", "assignee", "Assignee")],
    },
  ]
  if (canViewMoney) {
    groups.push({
      title: "Money",
      options: [
        {
          key: "clientPrice",
          label: "Client price",
          value: task.clientPrice != null ? formatMoney(task.clientPrice, task.clientCurrency) : null,
          empty: task.clientPrice == null,
        },
        {
          key: "editorPay",
          label: "Editor pay",
          value: task.editorAmount != null ? formatMoney(task.editorAmount, task.editorCurrency) : null,
          empty: task.editorAmount == null,
        },
      ],
    })
  }
  return groups
}

/** Whether a checkbox can be ticked: an empty source or a removed person has nothing the copy could take. */
const selectable = (option: CopyOption) => !option.empty && !option.unavailable

/** A key per dialog open (the server returns the same copy for a resend). Same fallback as a payment's key off https. */
function newOperationKey(): string {
  const cryptoApi = globalThis.crypto
  if (typeof cryptoApi.randomUUID === "function") return cryptoApi.randomUUID()
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function errorText(err: unknown): string {
  if (apiErrorCode(err) === MONEY_NOT_PERMITTED) return "You need Money access to copy prices."
  const fallback =
    err instanceof ApiError && err.status === 403
      ? "You can't create tasks in this project."
      : err instanceof ApiError && err.status === 404
        ? "This task no longer exists. Reload the list."
        : "Couldn't duplicate this task. Please try again."
  return apiErrorMessage(err, fallback)
}

export interface DuplicateTaskDialogProps {
  task: TaskListItemResponse
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The same check the row's Pricing cell makes; without it the Money options are not offered (and not asked for). */
  canViewMoney: boolean
  memberName: (userId: string) => string | null
  /** The copy exists: read the list again so it shows. */
  onDuplicated: (created: TaskResponse) => void
  /** The toast's "Open". */
  onOpenTask?: (taskId: string) => void
}

/**
 * "Duplicate task": a new task like this one, minus what the person unticks. Ticked by default: everything but the
 * Assignee (a copy is usually for someone else). The server always keeps the project, sub-folder and kind.
 */
export function DuplicateTaskDialog({
  task,
  open,
  onOpenChange,
  canViewMoney,
  memberName,
  onDuplicated,
  onOpenTask,
}: DuplicateTaskDialogProps) {
  const groups = copyOptions(task, { canViewMoney, memberName })
  const options = groups.flatMap((group) => group.options)
  const [title, setTitle] = useState(() => `Copy of ${task.title}`.slice(0, TITLE_MAX))
  const [checked, setChecked] = useState<Record<DuplicateKey, boolean>>(() =>
    Object.fromEntries(DUPLICATE_KEYS.map((key) => [key, key !== "assignee"])) as Record<DuplicateKey, boolean>
  )
  // One key for this open: a double press or a retry after a lost answer makes one copy. A refusal from the server made
  // nothing, so the next try (other ticks, another title) is a new operation with a new key.
  const [operationKey, setOperationKey] = useState(newOperationKey)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const titleId = useId()
  const idBase = useId()

  const ticked = (option: CopyOption) => selectable(option) && checked[option.key]
  const canSubmit = !busy && title.trim() !== ""

  function setAll(value: boolean) {
    setChecked((prev) => ({ ...prev, ...Object.fromEntries(options.filter(selectable).map((o) => [o.key, value])) }))
  }

  function changeOpen(next: boolean) {
    if (busy && !next) return
    onOpenChange(next)
  }

  async function submit() {
    if (!canSubmit) return
    setBusy(true)
    setError(null)
    // Every key, true or false: an option not shown (Money without access, Document on a video) is never asked for.
    const shown = new Map(options.map((option) => [option.key, option]))
    const include = Object.fromEntries(
      DUPLICATE_KEYS.map((key) => {
        const option = shown.get(key)
        return [key, option ? ticked(option) : false]
      })
    ) as unknown as DuplicateTaskInclude
    try {
      const { data } = await duplicateTask(task.workspaceId, task.id, {
        title: title.trim(),
        include,
        idempotencyKey: operationKey,
      })
      toast.add({
        type: "success",
        title: "Task duplicated",
        description: data.title,
        actionProps: onOpenTask ? { children: "Open", onClick: () => onOpenTask(data.id) } : undefined,
      })
      setBusy(false)
      onOpenChange(false)
      onDuplicated(data)
    } catch (err) {
      setError(errorText(err))
      if (err instanceof ApiError) setOperationKey(newOperationKey())
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Duplicate task</DialogTitle>
          <DialogDescription>
            A new task in the same project, with what you tick below. Untick what the copy should not take.
          </DialogDescription>
        </DialogHeader>

        <form
          className="flex flex-col gap-4 text-sm"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <div className="flex flex-col gap-1.5">
            <label htmlFor={titleId} className="text-[13px] font-medium text-foreground">
              Title
            </label>
            <Input
              id={titleId}
              value={title}
              maxLength={TITLE_MAX}
              disabled={busy}
              onChange={(e) => {
                setTitle(e.target.value)
                if (error) setError(null)
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[13px] font-medium text-foreground">Copy</span>
            <span className="flex items-center gap-1 text-xs">
              <Button type="button" variant="ghost" size="xs" disabled={busy} onClick={() => setAll(true)}>
                Select all
              </Button>
              <Button type="button" variant="ghost" size="xs" disabled={busy} onClick={() => setAll(false)}>
                Select none
              </Button>
            </span>
          </div>

          <div className="grid gap-x-6 gap-y-4 rounded-lg border border-border bg-muted/30 px-4 py-3 sm:grid-cols-2">
            {groups.map((group) => (
              <fieldset key={group.title} className="flex min-w-0 flex-col gap-2">
                <legend className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                  {group.title}
                </legend>
                {group.options.map((option) => {
                  const id = `${idBase}-${option.key}`
                  const off = !selectable(option)
                  const detail = option.empty ? "Empty" : option.unavailable ?? option.value
                  return (
                    <div key={option.key} data-option={option.key} className="flex min-w-0 items-start gap-2.5">
                      <Checkbox
                        id={id}
                        checked={ticked(option)}
                        disabled={busy || off}
                        onCheckedChange={(next) => setChecked((prev) => ({ ...prev, [option.key]: next === true }))}
                        className="mt-0.5"
                      />
                      <label htmlFor={id} className={cn("min-w-0", off ? "text-muted-foreground" : "text-foreground")}>
                        {option.label}
                        {/* The separator outside the muted span, so the checkbox's name reads "Deadline · Oct 29". */}
                        {detail && " · "}
                        {detail && (
                          <span className="text-muted-foreground">
                            {option.unavailable && option.value ? `${option.value} (${detail})` : detail}
                          </span>
                        )}
                      </label>
                    </div>
                  )
                })}
              </fieldset>
            ))}
          </div>

          <p className="text-xs text-muted-foreground">
            Status starts fresh. Versions, comments and history are not copied.
            {task.kind === "PARENT" && " Subtasks are not copied."}
          </p>

          {error && <FormAlert variant="error">{error}</FormAlert>}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => changeOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" className="gap-1.5" disabled={!canSubmit}>
              <Copy className="size-4" aria-hidden="true" />
              {busy ? "Duplicating…" : "Duplicate"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export interface UseDuplicateTaskOptions {
  /** Money access over the task's project — the same check its Pricing cell makes. */
  canViewMoneyOf: (task: TaskListItemResponse) => boolean
  /** A member's name in the task's folder, for "Manager · …"; null when not known. */
  memberNameOf: (task: TaskListItemResponse, userId: string) => string | null
  /** The page's own refresh — the one its New Task uses. */
  onDuplicated: (created: TaskResponse) => void
  onOpenTask?: (taskId: string) => void
}

/**
 * "Duplicate…" in a row's or card's menus. A page passes `ask` as the list's or board's `onDuplicate` and renders
 * `dialog` once, as with the cancel confirmation. Each `ask` opens a fresh dialog (its own ticks and request key).
 */
export function useDuplicateTask({ canViewMoneyOf, memberNameOf, onDuplicated, onOpenTask }: UseDuplicateTaskOptions): {
  ask: (task: TaskListItemResponse) => void
  dialog: ReactNode
} {
  // The task stays after closing so the dialog keeps its content while it animates out.
  const [target, setTarget] = useState<{ task: TaskListItemResponse; session: number } | null>(null)
  const [open, setOpen] = useState(false)
  const dialog = target && (
    <DuplicateTaskDialog
      key={target.session}
      task={target.task}
      open={open}
      onOpenChange={setOpen}
      canViewMoney={canViewMoneyOf(target.task)}
      memberName={(userId) => memberNameOf(target.task, userId)}
      onDuplicated={onDuplicated}
      onOpenTask={onOpenTask}
    />
  )
  return {
    ask: (task) => {
      setTarget((prev) => ({ task, session: (prev?.session ?? 0) + 1 }))
      setOpen(true)
    },
    dialog,
  }
}
