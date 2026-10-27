"use client"

import { useMemo, useState } from "react"
import { ListPlus, Plus } from "lucide-react"

import { bulkUpdateTaskStatus, createClient, getTask, setTaskTags } from "@/lib/api"
import type { BulkTaskLinks, TaskKind } from "@/lib/api"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { COLUMN_TITLES, type TaskColumn } from "@/lib/task-status"
import { createdTaskStatus } from "@/lib/task-transition-rules"
import { apiCodeMessage, apiErrorMessage } from "@/lib/api-error-messages"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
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
import { toast } from "@/components/ui/toast"
import { SearchPicker } from "@/components/dashboard/create-task/search-picker"
import { TASK_KIND_OPTIONS, taskKindOption } from "@/components/dashboard/create-task/task-kinds"
import { BulkCreateDialog } from "@/components/dashboard/create-task/bulk-create-dialog"
import { createTasks } from "@/components/dashboard/create-task/create-task-request"

/** Where a new task lands: a project (a sub-client, or a brand with no projects) and optionally one of its sub-folders. */
export interface TaskScope {
  clientId: number
  folderId?: string | null
}

export const UNTITLED_TASK = "Untitled task"

/** What the "Several tasks" form adds on top of a name: price, note, links and tags, the same on every task. */
export interface TaskExtras {
  resourceItems?: import("@/lib/api/task-resources").ResourceInput[]
  jobPriceUSD?: number
  wageVND?: number
  /** The price and the pay in other currencies, converted by the server — never with jobPriceUSD/wageVND (`pricingRequest`). */
  clientCurrency?: string
  clientPrice?: number
  editorCurrency?: string
  editorAmount?: number
  notesEn?: string
  collectFilesLink?: string
  /** The resource links by subfield — sent inside the create call; the server packs them (QA VQ-16). */
  links?: BulkTaskLinks
  tagIds?: string[]
}

/**
 * Creates tasks of one kind in a scope — one call for a single task, the batch route for several, every field and link
 * inside that call (the shared mapper `createTasks`), the scope's sub-folder included (video review R1, V08: filed by
 * the server in the same transaction, so a task made in a subfolder never lands at the project's top level) — then tags
 * them. Returns the new ids (with a `warning` when the tasks exist but the tags failed), or an error message.
 */
export async function createTasksInScope(
  workspaceId: string,
  scope: TaskScope,
  input: {
    kind: TaskKind
    propertySet?: "FULL" | "MINIMAL" | string[]
    titles: string[]
    type?: string
    /** "yyyy-MM-dd" (midnight) or a full "yyyy-MM-ddTHH:mm:ss". */
    deadline?: string
    /** The picked Manager; absent = the creator (the server default). */
    managerId?: string
    /** Payroll period round C — an OPEN period; absent = the newest OPEN one (the server default), or none. */
    payrollPeriodId?: string
    assigneeId?: string
    extras?: TaskExtras
  },
): Promise<{ ids: string[]; warning?: string } | { error: string }> {
  const type = input.type ?? taskKindOption(input.kind).types[0]
  const deadline = input.deadline
    ? input.deadline.includes("T")
      ? input.deadline
      : `${input.deadline}T00:00:00`
    : undefined
  const extras = input.extras ?? {}
  let ids: string[]
  try {
    ids = await createTasks(workspaceId, input.titles, {
      clientId: scope.clientId,
      propertySet: input.propertySet,
      kind: input.kind,
      type,
      deadline,
      managerId: input.managerId,
      payrollPeriodId: input.payrollPeriodId,
      assigneeId: input.assigneeId,
      jobPriceUSD: extras.jobPriceUSD,
      wageVND: extras.wageVND,
      clientCurrency: extras.clientCurrency,
      clientPrice: extras.clientPrice,
      editorCurrency: extras.editorCurrency,
      editorAmount: extras.editorAmount,
      notesEn: extras.notesEn,
      collectFilesLink: extras.collectFilesLink,
      links: extras.links,
      resourceItems: extras.resourceItems,
      projectFolderId: scope.folderId ?? undefined,
    })
  } catch (err) {
    return { error: assigneeErrorMessage(err, "Couldn't create the task.") }
  }

  // From here the tasks exist, with their links: a failed follow-up is a warning, never "couldn't create".
  const problems: string[] = []
  if (extras.tagIds && extras.tagIds.length > 0) {
    const tagIds = extras.tagIds
    const results = await Promise.allSettled(ids.map((id) => setTaskTags(id, tagIds)))
    if (results.some((r) => r.status === "rejected")) problems.push("tags")
  }
  const warning =
    problems.length > 0
      ? `Created, but the ${problems.join(" and ")} weren't saved on every task — add them on the task.`
      : undefined
  return { ids, warning }
}

/**
 * A stage's "+": new tasks start in To Do, then move to that stage's status. Only the move can fail at that point —
 * the tasks exist either way, so that's a toast, not a form error.
 */
export async function moveTasksToStage(workspaceId: string, taskIds: string[], column: TaskColumn) {
  const status = createdTaskStatus(column, true)
  // To Do is where a new task starts anyway, Posted has no status yet, and a new task never starts with the client
  // (Sent to client is a real send, and a new task has nothing finished to send) — nothing to move.
  if (taskIds.length === 0 || !status) return
  try {
    // Each new task read directly (fresh version — assigning at creation bumps it), not looked up in a list page
    // that may not include it in a big project.
    const created = (await Promise.all(taskIds.map((id) => getTask(id)))).map((res) => res.data)
    // Spec v2 R4: a task with nobody on it can only wait in To Do — leave it there and say so.
    const unassigned = created.filter((t) => !t.assigneeId).length
    if (unassigned > 0) {
      toast.add({
        type: "info",
        title: `Created in To Do`,
        description: `Assign someone, then move ${unassigned === 1 ? "it" : "them"} to ${COLUMN_TITLES[column]}.`,
      })
    }
    const items = created
      .filter((t) => t.assigneeId && t.status !== status)
      .map((t) => ({ taskId: t.id, version: t.version }))
    if (items.length === 0) return
    const { data } = await bulkUpdateTaskStatus(workspaceId, { items, status })
    if (data.failed > 0) {
      toast.add({
        type: "error",
        title: `Created, but ${data.failed} couldn't move to ${COLUMN_TITLES[column]}`,
        description: apiCodeMessage(data.results.find((r) => !r.ok)?.code, "They stay where they were created."),
      })
    }
  } catch (err) {
    toast.add({
      type: "error",
      title: `Created, but couldn't move to ${COLUMN_TITLES[column]}`,
      description: apiErrorMessage(err, "It stays where it was created."),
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
  canCreatePeriod = false,
}: {
  workspaceId: string | null
  scope?: TaskScope
  members?: WorkspaceMemberRow[]
  onCreated: (taskIds: string[]) => void | Promise<void>
  className?: string
  /** "Several tasks" may offer "Create period" in its Period field (workspace and team admin — `canWritePayroll`). */
  canCreatePeriod?: boolean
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
      propertySet: "MINIMAL",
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
          render={<Button className={cn("new-task-cta gap-1.5 font-semibold", className)} />}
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
        canCreatePeriod={canCreatePeriod}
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
export function ProjectFields({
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
      setError(apiErrorMessage(err, "Couldn't create the project."))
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
                  <span className="text-xs text-muted-foreground">Inside this brand — holds tasks</span>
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
