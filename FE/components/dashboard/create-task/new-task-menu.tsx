"use client"

import { useMemo, useState } from "react"
import { ListPlus, Plus } from "lucide-react"

import {
  ApiError,
  bulkSetTaskFolder,
  bulkUpdateTaskStatus,
  createClient,
  createTask,
  createTaskBatch,
  getTask,
} from "@/lib/api"
import type { TaskKind } from "@/lib/api"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { COLUMN_TITLES, CREATE_COLUMN_TO_STATUS, type TaskColumn } from "@/lib/task-status"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { assigneeErrorMessage } from "@/lib/task-errors"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FormAlert } from "@/components/ui/form-alert"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import { toast } from "@/components/ui/toast"
import { SearchPicker } from "@/components/dashboard/create-task/search-picker"
import { TASK_KIND_OPTIONS, taskKindOption } from "@/components/dashboard/create-task/task-kinds"

/** Where a new task lands: a project (a sub-client, or a brand with no projects) and optionally one of its sub-folders. */
export interface TaskScope {
  clientId: number
  folderId?: string | null
}

export const UNTITLED_TASK = "Untitled task"

/**
 * Creates tasks of one kind in a scope — one call for a single task, the batch route for several — then files them
 * into the scope's sub-folder. Returns the new ids, or an error message.
 */
export async function createTasksInScope(
  workspaceId: string,
  scope: TaskScope,
  input: {
    kind: TaskKind
    titles: string[]
    type?: string
    deadline?: string
    assigneeId?: string
  },
): Promise<{ ids: string[] } | { error: string }> {
  const type = input.type ?? taskKindOption(input.kind).types[0]
  const deadline = input.deadline ? `${input.deadline}T00:00:00` : undefined
  try {
    let ids: string[]
    if (input.titles.length === 1) {
      const res = await createTask(workspaceId, {
        title: input.titles[0],
        clientId: scope.clientId,
        kind: input.kind,
        type,
        deadline,
        assigneeId: input.assigneeId,
      })
      ids = [res.data.id]
    } else {
      const res = await createTaskBatch(workspaceId, {
        rows: input.titles.map((title) => ({
          title,
          clientId: scope.clientId,
          kind: input.kind,
          type,
          deadline,
          assigneeId: input.assigneeId,
        })),
        skipInvalid: false,
      })
      ids = res.data.taskIds
    }
    if (scope.folderId && ids.length > 0) {
      // Filing needs each task's current version; a fresh task is 0 unless creating it also assigned it.
      const created = await Promise.all(ids.map((id) => getTask(id)))
      await bulkSetTaskFolder(workspaceId, {
        items: created.map((r) => ({
          taskId: r.data.id,
          version: r.data.version,
        })),
        projectFolderId: scope.folderId,
      })
    }
    return { ids }
  } catch (err) {
    return { error: assigneeErrorMessage(err, "Couldn't create the task.") }
  }
}

/**
 * A stage's "+": new tasks start in To Do, then move to that stage's status. Only the move can fail at that point —
 * the tasks exist either way, so that's a toast, not a form error.
 */
export async function moveTasksToStage(workspaceId: string, taskIds: string[], column: TaskColumn) {
  const status = CREATE_COLUMN_TO_STATUS[column]
  // To Do is where a new task starts anyway (and Posted has no status yet) — nothing to move.
  if (taskIds.length === 0 || !status) return
  try {
    // Each new task read directly (fresh version — assigning at creation bumps it), not looked up in a list page
    // that may not include it in a big project.
    const created = (await Promise.all(taskIds.map((id) => getTask(id)))).map((res) => res.data)
    const items = created.filter((t) => t.status !== status).map((t) => ({ taskId: t.id, version: t.version }))
    if (items.length === 0) return
    const { data } = await bulkUpdateTaskStatus(workspaceId, { items, status })
    if (data.failed > 0) {
      toast.add({
        type: "error",
        title: `Created, but ${data.failed} couldn't move to ${COLUMN_TITLES[column]}`,
        description: data.results.find((r) => !r.ok)?.message ?? undefined,
      })
    }
  } catch (err) {
    toast.add({
      type: "error",
      title: `Created, but couldn't move to ${COLUMN_TITLES[column]}`,
      description: err instanceof ApiError ? err.message : undefined,
    })
  }
}

/**
 * Timeliner-style "New Task": pick a kind and an Untitled task is created at once (named in place on the list).
 * On a project page the scope is known; elsewhere a "Select Project for Task" dialog asks for it first. Velox keeps
 * its batch creation as the menu's last item — one task per line, same kind.
 */
export function NewTaskMenu({
  workspaceId,
  scope,
  members = [],
  onCreated,
  className,
}: {
  workspaceId: string | null
  scope?: TaskScope
  members?: WorkspaceMemberRow[]
  onCreated: (taskIds: string[]) => void | Promise<void>
  className?: string
}) {
  const [pendingKind, setPendingKind] = useState<TaskKind | null>(null)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  async function createOne(kind: TaskKind, target: TaskScope) {
    if (!workspaceId) return
    setBusy(true)
    const result = await createTasksInScope(workspaceId, target, {
      kind,
      titles: [UNTITLED_TASK],
    })
    setBusy(false)
    if ("error" in result) {
      toast.add({ type: "error", title: result.error })
      return
    }
    await onCreated(result.ids)
  }

  function pick(kind: TaskKind) {
    if (scope) void createOne(kind, scope)
    else setPendingKind(kind)
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={!workspaceId || busy}
          render={<Button className={cn("gap-1.5 font-semibold", className)} />}
        >
          New Task
          <Plus className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64">
          {TASK_KIND_OPTIONS.map(({ kind, label, description, icon: Icon }) => (
            <DropdownMenuItem key={kind} className="items-start gap-2.5 py-2" onClick={() => pick(kind)}>
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="flex min-w-0 flex-col">
                <span className="text-sm font-medium">{label}</span>
                <span className="text-xs text-muted-foreground">{description}</span>
              </span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="items-start gap-2.5 py-2" onClick={() => setBulkOpen(true)}>
            <ListPlus className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <span className="flex min-w-0 flex-col">
              <span className="text-sm font-medium">Several tasks</span>
              <span className="text-xs text-muted-foreground">One task per line, all the same kind</span>
            </span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <SelectProjectDialog
        open={pendingKind !== null}
        onOpenChange={(open) => !open && setPendingKind(null)}
        workspaceId={workspaceId}
        onContinue={async (target) => {
          const kind = pendingKind
          setPendingKind(null)
          if (kind) await createOne(kind, target)
        }}
      />

      <BulkCreateDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        workspaceId={workspaceId}
        scope={scope}
        members={members}
        onCreated={onCreated}
      />
    </>
  )
}

/** "Select Project for Task" — Brand, then one of its projects (or a new one made right here). */
export function SelectProjectDialog({
  open,
  onOpenChange,
  workspaceId,
  onContinue,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string | null
  onContinue: (scope: TaskScope) => void | Promise<void>
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        {/* The form lives inside the popup, which unmounts on close — so every opening starts empty. */}
        <SelectProjectForm workspaceId={workspaceId} onCancel={() => onOpenChange(false)} onContinue={onContinue} />
      </DialogContent>
    </Dialog>
  )
}

function SelectProjectForm({
  workspaceId,
  onCancel,
  onContinue,
}: {
  workspaceId: string | null
  onCancel: () => void
  onContinue: (scope: TaskScope) => void | Promise<void>
}) {
  const [brandId, setBrandId] = useState<number | null>(null)
  const [projectId, setProjectId] = useState<number | null>(null)
  return (
    <>
      <DialogTitle>Select Project for Task</DialogTitle>
      <DialogDescription>Choose a project where you want to create the new task.</DialogDescription>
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
      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="button"
          disabled={projectId === null}
          onClick={() => projectId !== null && void onContinue({ clientId: projectId })}
        >
          Continue
        </Button>
      </div>
    </>
  )
}

/** Brand * and Project * pickers; the project list ends with "+ New Project", created under the picked brand. */
function ProjectFields({
  workspaceId,
  brandId,
  projectId,
  onBrand,
  onProject,
}: {
  workspaceId: string | null
  brandId: number | null
  projectId: number | null
  onBrand: (id: number) => void
  onProject: (id: number) => void
}) {
  const { roots, byId, reload } = useClientTree()
  const brands = useMemo(() => roots.map((r) => ({ id: r.id, label: r.name })), [roots])
  const projects = useMemo(
    () =>
      brandId === null
        ? []
        : (byId.get(brandId)?.children ?? []).map((c) => ({
            id: c.id,
            label: c.name,
          })),
    [brandId, byId],
  )
  const [newName, setNewName] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function createProject(close: () => void) {
    const name = newName?.trim()
    if (!workspaceId || brandId === null || !name) return
    setCreating(true)
    setError(null)
    try {
      const res = await createClient(workspaceId, { name, parentId: brandId })
      reload()
      onProject(res.data.id)
      setNewName(null)
      close()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't create the project.")
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="mt-4 flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">
          Brand <span className="text-destructive">*</span>
        </span>
        <SearchPicker
          items={brands}
          value={brandId}
          onChange={onBrand}
          placeholder="Pick brand"
          searchPlaceholder="Search brands..."
          avatar
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium">
          Project <span className="text-destructive">*</span>
        </span>
        <SearchPicker
          items={projects}
          value={projectId}
          onChange={onProject}
          disabled={brandId === null}
          placeholder={brandId === null ? "Pick brand first" : "Pick project"}
          searchPlaceholder="Search projects..."
          emptyText="No projects in this brand yet."
          footer={(close) =>
            newName === null ? (
              <button
                type="button"
                onClick={() => setNewName("")}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left hover:bg-muted"
              >
                <span className="flex size-6 items-center justify-center rounded-md border border-border">
                  <Plus className="size-3.5" />
                </span>
                <span className="flex flex-col">
                  <span className="text-sm font-medium">New Project</span>
                  <span className="text-xs text-muted-foreground">Create a new project folder</span>
                </span>
              </button>
            ) : (
              <form
                className="flex items-center gap-1.5 p-1"
                onSubmit={(e) => {
                  e.preventDefault()
                  void createProject(close)
                }}
              >
                <input
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Project name"
                  className="h-8 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-sm outline-none focus-visible:border-ring"
                />
                <Button type="submit" size="sm" disabled={creating || !newName.trim()}>
                  {creating ? "Creating..." : "Create"}
                </Button>
              </form>
            )
          }
        />
        {error && <FormAlert variant="error">{error}</FormAlert>}
      </div>
    </div>
  )
}

interface BulkCreateProps {
  onOpenChange: (open: boolean) => void
  workspaceId: string | null
  scope?: TaskScope
  members: WorkspaceMemberRow[]
  onCreated: (taskIds: string[]) => void | Promise<void>
}

/** Velox batch: several tasks of one kind at once, one name per line. */
function BulkCreateDialog({ open, ...props }: BulkCreateProps & { open: boolean }) {
  return (
    <Dialog open={open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-w-lg">
        {/* Inside the popup so closing it unmounts the form — every opening starts empty. */}
        <BulkCreateForm {...props} />
      </DialogContent>
    </Dialog>
  )
}

function BulkCreateForm({ onOpenChange, workspaceId, scope, members, onCreated }: BulkCreateProps) {
  const [kind, setKind] = useState<TaskKind>("MEDIA")
  const [type, setType] = useState<string>(taskKindOption("MEDIA").types[0])
  const [names, setNames] = useState("")
  const [deadline, setDeadline] = useState("")
  const [assigneeId, setAssigneeId] = useState("")
  const [brandId, setBrandId] = useState<number | null>(null)
  const [projectId, setProjectId] = useState<number | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const titles = names
    .split("\n")
    .map((n) => n.trim())
    .filter(Boolean)
  const target: TaskScope | null = scope ?? (projectId !== null ? { clientId: projectId } : null)

  async function submit() {
    if (!workspaceId || !target || titles.length === 0) return
    setSubmitting(true)
    setError(null)
    const result = await createTasksInScope(workspaceId, target, {
      kind,
      titles,
      type,
      deadline: deadline || undefined,
      assigneeId: assigneeId || undefined,
    })
    setSubmitting(false)
    if ("error" in result) {
      setError(result.error)
      return
    }
    onOpenChange(false)
    toast.add({
      type: "success",
      title: `${result.ids.length} task${result.ids.length === 1 ? "" : "s"} created`,
    })
    await onCreated(result.ids)
  }

  return (
    <>
      <DialogTitle>Create several tasks</DialogTitle>
      <DialogDescription>Every line becomes its own task of the same kind.</DialogDescription>
      <div className="mt-4 flex flex-col gap-4">
        <SegmentedToggle
          value={kind}
          onChange={(next) => {
            setKind(next)
            setType(taskKindOption(next).types[0])
          }}
          options={TASK_KIND_OPTIONS.map((o) => ({
            value: o.kind,
            label: o.label,
            icon: o.icon,
          }))}
        />
        {!scope && (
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
        )}
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">
            Task names <span className="text-destructive">*</span>
          </span>
          <textarea
            autoFocus
            value={names}
            onChange={(e) => setNames(e.target.value)}
            rows={6}
            placeholder={"One task per line, e.g.\nIntro video\nReview video 1\nReview video 2"}
            className="min-h-32 rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:border-ring"
          />
          <span className="text-xs text-muted-foreground">
            {titles.length === 0
              ? "No names yet."
              : `${titles.length} task${titles.length === 1 ? "" : "s"} will be created.`}
          </span>
        </label>
        <div className="grid grid-cols-3 gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Type</span>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-2 text-sm outline-none focus-visible:border-ring"
            >
              {taskKindOption(kind).types.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Deadline</span>
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-2 text-sm outline-none focus-visible:border-ring"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Assignee</span>
            <select
              value={assigneeId}
              onChange={(e) => setAssigneeId(e.target.value)}
              className="h-9 rounded-lg border border-border bg-background px-2 text-sm outline-none focus-visible:border-ring"
            >
              <option value="">Nobody yet</option>
              {members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {memberDisplayName(m)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {error && <FormAlert variant="error">{error}</FormAlert>}
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button type="button" disabled={submitting || !target || titles.length === 0} onClick={() => void submit()}>
          {submitting ? "Creating..." : titles.length > 1 ? `Create ${titles.length} tasks` : "Create task"}
        </Button>
      </div>
    </>
  )
}
