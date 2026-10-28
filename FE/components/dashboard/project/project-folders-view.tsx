"use client"

import { useMemo, useState, type DragEvent } from "react"
import Link from "next/link"
import { ChevronRight, Copy, ExternalLink, FolderInput, FolderOpen, FolderPlus, Pencil, Trash2 } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import type { ProjectFolderResponse, TaskListItemResponse, TaskMediaSummaryResponse } from "@/lib/api"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { COLUMN_TITLES, taskColumnOf } from "@/lib/task-status"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import CommentUnreadBadge from "@/components/dashboard/comment-unread-badge"
import FeedbackBadge from "@/components/dashboard/feedback-badge"
import type { CardField } from "@/components/dashboard/project/project-kanban"
import TaskPoster from "@/components/dashboard/project/task-poster"
import { formatDeadlineWith } from "@/lib/deadline"

/** Drag payload for a task tile dropped on a folder tile (or the breadcrumb, to un-file it). */
const TASK_DRAG_TYPE = "application/x-velox-task"

const dueFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" })

/** "Updated today" / "Updated yesterday" / "Updated Sep 22". */
function updatedLabel(iso: string) {
  const date = new Date(iso)
  const days = Math.round((startOfDay(new Date()) - startOfDay(date)) / 86_400_000)
  if (days <= 0) return "Updated today"
  if (days === 1) return "Updated yesterday"
  return `Updated ${dueFormatter.format(date)}`
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
}

function statusLabel(task: TaskListItemResponse) {
  const column = taskColumnOf(task.status)
  return column ? COLUMN_TITLES[column] : task.status
}

export interface ProjectFoldersViewProps {
  /** The page's searched/filtered/sorted tasks for the whole project. */
  tasks: TaskListItemResponse[]
  /** This project's subfolders. */
  folders: ProjectFolderResponse[]
  /** False until the folder list has loaded — an unknown `folderId` then means "not loaded yet", not "deleted". */
  foldersLoaded: boolean
  /** The open subfolder (`?folder=`), or null for the project's top level. */
  folderId: string | null
  media: Record<string, TaskMediaSummaryResponse>
  membersById: Map<string, WorkspaceMemberRow>
  unreadComments: Record<string, number>
  fields: CardField[]
  /** Workspace ADMIN+: create/rename/delete folders and file tasks. Everyone else browses. */
  canManage: boolean
  onOpenFolder: (folderId: string | null) => void
  onOpenTask: (taskId: string) => void
  /** Each resolves to an error message, or null once saved. */
  onCreateFolder: (name: string) => Promise<string | null>
  onRenameFolder: (folder: ProjectFolderResponse, name: string) => Promise<string | null>
  onDeleteFolder: (folder: ProjectFolderResponse) => Promise<void>
  onMoveTasks: (tasks: TaskListItemResponse[], folderId: string | null) => Promise<void>
  onCancel: (task: TaskListItemResponse) => void
  /** "Duplicate…" in a tile's menu (the menu is only there for `canManage`, the same check as New Task). */
  onDuplicate?: (task: TaskListItemResponse) => void
}

/**
 * The project page's Folders view: tiles instead of rows, for finding work by picture. Three kinds of tile —
 * a project subfolder (groups tasks; not a Storage folder), a parent task with several outputs (a collage, opens
 * onto its outputs — variants, not versions), and a standalone deliverable (one task, its poster). Folders are one
 * level deep; a task is filed by dragging its tile onto a folder or from its menu.
 */
export default function ProjectFoldersView(props: ProjectFoldersViewProps) {
  const { tasks, folders, foldersLoaded, folderId, media, canManage, onOpenFolder, onMoveTasks } = props
  const [openParentId, setOpenParentId] = useState<string | null>(null)
  const [naming, setNaming] = useState<{ folder: ProjectFolderResponse | null } | null>(null)
  const [deleting, setDeleting] = useState<ProjectFolderResponse | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)

  // Leaving a folder (breadcrumb, tree, back button) closes any parent task opened inside it.
  const [shownFolderId, setShownFolderId] = useState(folderId)
  if (folderId !== shownFolderId) {
    setShownFolderId(folderId)
    setOpenParentId(null)
  }

  const folderIds = useMemo(() => new Set(folders.map((f) => f.id)), [folders])
  const currentFolder = folderId ? folders.find((f) => f.id === folderId) : undefined
  // Filed = in one of THIS project's folders. A brand page also lists its campaigns' tasks; those filed in a
  // campaign's folder show at the brand's top level.
  const here = tasks.filter((t) =>
    folderId ? t.projectFolderId === folderId : !t.projectFolderId || !folderIds.has(t.projectFolderId)
  )
  const isParent = (t: TaskListItemResponse) => (media[t.id]?.outputs.length ?? 0) > 1
  const parents = here.filter(isParent)
  const deliverables = here.filter((t) => !isParent(t))
  const openParent = openParentId ? tasks.find((t) => t.id === openParentId) : undefined

  function dropProps(targetId: string | null) {
    if (!canManage) return {}
    const key = targetId ?? "__top__"
    return {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(TASK_DRAG_TYPE)) return
        e.preventDefault()
        e.dataTransfer.dropEffect = "move"
        if (dropTarget !== key) setDropTarget(key)
      },
      onDragLeave: (e: DragEvent) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
        setDropTarget(null)
      },
      onDrop: (e: DragEvent) => {
        const taskId = e.dataTransfer.getData(TASK_DRAG_TYPE)
        setDropTarget(null)
        const task = tasks.find((t) => t.id === taskId)
        if (!task || task.projectFolderId === targetId) return
        e.preventDefault()
        void onMoveTasks([task], targetId)
      },
      "data-drop": dropTarget === key || undefined,
    }
  }

  const tileProps = { ...props, onOpenParent: setOpenParentId }

  return (
    <div className="flex flex-col gap-5">
      {(folderId || openParent) && (
        <nav aria-label="Sub project path" className="flex flex-wrap items-center gap-1 text-sm">
          <button
            type="button"
            onClick={() => (folderId ? onOpenFolder(null) : setOpenParentId(null))}
            {...dropProps(null)}
            className="rounded-md px-1.5 py-0.5 text-muted-foreground hover:bg-muted hover:text-foreground data-[drop]:bg-primary/10 data-[drop]:ring-2 data-[drop]:ring-primary/40"
          >
            Sub projects
          </button>
          {folderId && (
            <>
              <ChevronRight className="size-3.5 text-muted-foreground" />
              <button
                type="button"
                onClick={() => setOpenParentId(null)}
                disabled={!openParent}
                className="rounded-md px-1.5 py-0.5 font-medium enabled:text-muted-foreground enabled:hover:bg-muted enabled:hover:text-foreground"
              >
                {currentFolder?.name ?? "Folder"}
              </button>
            </>
          )}
          {openParent && (
            <>
              <ChevronRight className="size-3.5 text-muted-foreground" />
              <span className="px-1.5 py-0.5 font-medium">{openParent.title}</span>
            </>
          )}
        </nav>
      )}

      {openParent ? (
        <OutputsGrid task={openParent} summary={media[openParent.id]} onOpenTask={props.onOpenTask} />
      ) : folderId && !currentFolder && !foldersLoaded ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : folderId && !currentFolder ? (
        <p className="text-sm text-muted-foreground">
          This sub project no longer exists — its tasks are back at the project&apos;s top level.
        </p>
      ) : (
        <>
          {(!folderId || parents.length > 0) && (
            <section aria-label="Sub projects" className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold">{folderId ? "Grouped deliverables" : "Sub projects"}</h2>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3">
                {!folderId &&
                  folders.map((folder) => (
                    <FolderTile
                      key={folder.id}
                      folder={folder}
                      canManage={canManage}
                      onOpen={() => onOpenFolder(folder.id)}
                      onRename={() => setNaming({ folder })}
                      onDelete={() => setDeleting(folder)}
                      dropProps={dropProps(folder.id)}
                    />
                  ))}
                {parents.map((task) => (
                  <TaskTile key={task.id} task={task} variant="parent" {...tileProps} />
                ))}
                {!folderId && canManage && (
                  <button
                    type="button"
                    onClick={() => setNaming({ folder: null })}
                    className="flex min-h-32 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border text-sm text-muted-foreground transition-colors hover:border-ring hover:text-foreground"
                  >
                    <FolderPlus className="size-5" />
                    New sub project
                  </button>
                )}
                {!folderId && !canManage && folders.length === 0 && parents.length === 0 && (
                  <p className="text-xs text-muted-foreground">No sub projects in this project yet.</p>
                )}
              </div>
            </section>
          )}

          <section aria-label="Deliverables" className="flex flex-col gap-3">
            <h2 className="text-sm font-semibold">Deliverables</h2>
            {deliverables.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {folderId
                  ? canManage
                    ? "Nothing filed here yet — drag a deliverable onto this sub project, or use its menu."
                    : "Nothing filed here yet."
                  : "No standalone deliverables."}
              </p>
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3">
                {deliverables.map((task) => (
                  <TaskTile key={task.id} task={task} variant="media" {...tileProps} />
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <FolderNameDialog
        key={naming?.folder?.id ?? (naming ? "new" : "closed")}
        open={naming !== null}
        folder={naming?.folder ?? null}
        onOpenChange={(open) => !open && setNaming(null)}
        onSubmit={(name) =>
          naming?.folder ? props.onRenameFolder(naming.folder, name) : props.onCreateFolder(name)
        }
      />

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete “{deleting?.name}”?</DialogTitle>
            <DialogDescription>
              {deleting && deleting.taskCount > 0
                ? `Its ${deleting.taskCount} deliverable${deleting.taskCount === 1 ? "" : "s"} move back to the project's top level — no task is deleted.`
                : "The sub project is empty. No task is affected."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Keep it
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                const folder = deleting
                setDeleting(null)
                if (folder) void props.onDeleteFolder(folder)
              }}
            >
              Delete sub project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

function FolderTile({
  folder,
  canManage,
  onOpen,
  onRename,
  onDelete,
  dropProps,
}: {
  folder: ProjectFolderResponse
  canManage: boolean
  onOpen: () => void
  onRename: () => void
  onDelete: () => void
  dropProps: object
}) {
  const tile = (
    <button
      type="button"
      onClick={onOpen}
      {...dropProps}
      className="flex min-h-32 w-full flex-col gap-3 rounded-xl border border-border bg-card p-4 text-left transition-colors hover:border-ring data-[drop]:border-primary data-[drop]:bg-primary/5 data-[drop]:ring-2 data-[drop]:ring-primary/30"
    >
      <FolderOpen className="size-6 text-muted-foreground" />
      <span className="mt-auto flex flex-col gap-1">
        <span className="truncate text-sm font-semibold">{folder.name}</span>
        <span className="text-xs text-muted-foreground">
          {folder.taskCount} deliverable{folder.taskCount === 1 ? "" : "s"} · {updatedLabel(folder.updatedAt)}
        </span>
      </span>
    </button>
  )
  if (!canManage) return tile
  return (
    <ContextMenu>
      <ContextMenuTrigger>{tile}</ContextMenuTrigger>
      <ContextMenuContent className="w-44">
        <ContextMenuItem onClick={onRename}>
          <Pencil />
          Rename
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem variant="destructive" onClick={onDelete}>
          <Trash2 />
          Delete sub project
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

function TaskTile({
  task,
  variant,
  media,
  membersById,
  unreadComments,
  fields,
  folders,
  canManage,
  onOpenTask,
  onOpenParent,
  onMoveTasks,
  onCancel,
  onDuplicate,
}: ProjectFoldersViewProps & {
  task: TaskListItemResponse
  /** "parent": several outputs — a collage that opens onto them. "media": one deliverable, its poster. */
  variant: "parent" | "media"
  onOpenParent: (taskId: string) => void
}) {
  const summary = media[task.id]
  const show = (field: CardField) => fields.includes(field)
  const assignee = task.assigneeId ? membersById.get(task.assigneeId) : undefined
  const assigneeName = assignee ? memberDisplayName(assignee) : null
  const outputs = summary?.outputs ?? []
  // "V2 · Assigned" — plus the due date and type when those fields are on.
  const meta = [
    variant === "parent" ? `${outputs.length} outputs` : null,
    show("version") && summary?.latestVersion ? `V${summary.latestVersion}` : null,
    statusLabel(task),
    show("due") ? formatDeadlineWith(task, "en-US", { month: "short", day: "numeric" }) : null,
  ]
    .filter(Boolean)
    .join(" · ")

  const tile = (
    <div
      role="button"
      tabIndex={0}
      draggable={canManage}
      onDragStart={(e) => {
        e.dataTransfer.setData(TASK_DRAG_TYPE, task.id)
        e.dataTransfer.effectAllowed = "move"
      }}
      onClick={() => (variant === "parent" ? onOpenParent(task.id) : onOpenTask(task.id))}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return
        e.preventDefault()
        if (variant === "parent") onOpenParent(task.id)
        else onOpenTask(task.id)
      }}
      className="flex cursor-pointer flex-col gap-2.5 rounded-xl border border-border bg-card p-2 transition-colors hover:border-ring"
    >
      <div className="relative">
        {variant === "parent" ? (
          <Collage task={task} summary={summary} />
        ) : (
          <TaskPoster
            type={task.type}
            kind={task.kind}
            summary={summary}
            showDuration
            className="aspect-video w-full rounded-lg"
            iconClassName="size-5"
          />
        )}
        {show("type") && (
          <span className="absolute top-1.5 left-1.5 rounded bg-background/90 px-1.5 py-px text-xs font-medium">
            {task.type}
          </span>
        )}
      </div>
      <div className="flex items-start gap-2 px-1">
        <p className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold">{task.title}</p>
        <CommentUnreadBadge count={unreadComments[task.id]} />
        {show("feedback") && <FeedbackBadge count={summary?.openFeedbackCount ?? 0} />}
      </div>
      <div className="flex items-center gap-2 px-1 pb-1">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{meta}</span>
        {show("assignee") && assigneeName && (
          <Avatar className="size-6 shrink-0" title={assigneeName}>
            <AvatarImage src={assignee?.avatarUrl ?? undefined} />
            <AvatarFallback className="text-xs">{getInitials(assigneeName)}</AvatarFallback>
          </Avatar>
        )}
      </div>
    </div>
  )

  if (!canManage) return tile
  return (
    <ContextMenu>
      <ContextMenuTrigger>{tile}</ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <ContextMenuItem onClick={() => onOpenTask(task.id)}>
          <ExternalLink />
          Open task
        </ContextMenuItem>
        <ContextMenuSub>
          <ContextMenuSubTrigger>
            <FolderInput />
            Move to sub project
          </ContextMenuSubTrigger>
          <ContextMenuSubContent className="max-h-72 w-48 overflow-y-auto">
            <ContextMenuItem disabled={!task.projectFolderId} onClick={() => void onMoveTasks([task], null)}>
              Project top level
            </ContextMenuItem>
            {folders.length > 0 && <ContextMenuSeparator />}
            {folders.map((folder) => (
              <ContextMenuItem
                key={folder.id}
                disabled={folder.id === task.projectFolderId || folder.clientId !== task.clientId}
                onClick={() => void onMoveTasks([task], folder.id)}
              >
                {folder.name}
              </ContextMenuItem>
            ))}
          </ContextMenuSubContent>
        </ContextMenuSub>
        {onDuplicate && (
          <ContextMenuItem onClick={() => onDuplicate(task)}>
            <Copy aria-hidden="true" />
            Duplicate…
          </ContextMenuItem>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem variant="destructive" onClick={() => onCancel(task)}>
          <Trash2 />
          Cancel task
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

/** Up to three of a parent task's outputs side by side — says "several formats" before you open it. */
function Collage({ task, summary }: { task: TaskListItemResponse; summary: TaskMediaSummaryResponse | undefined }) {
  const outputs = (summary?.outputs ?? []).slice(0, 3)
  return (
    <div className="grid aspect-video w-full grid-cols-[2fr_1fr] grid-rows-2 gap-0.5 overflow-hidden rounded-lg">
      {outputs.map((output, i) => (
        <TaskPoster
          key={output.assetId}
          type={output.mediaKind === "VIDEO" ? task.type : "Document"}
          summary={output}
          className={cn("size-full", i === 0 && "row-span-2", outputs.length === 2 && i === 1 && "row-span-2")}
          iconClassName="size-4"
        />
      ))}
    </div>
  )
}

/** A parent task opened: its outputs as tiles. Each opens where a video opens from Files — the task's review page. */
function OutputsGrid({
  task,
  summary,
  onOpenTask,
}: {
  task: TaskListItemResponse
  summary: TaskMediaSummaryResponse | undefined
  onOpenTask: (taskId: string) => void
}) {
  const outputs = summary?.outputs ?? []
  return (
    <section aria-label="Outputs" className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">
          {outputs.length} output{outputs.length === 1 ? "" : "s"} · {statusLabel(task)}
        </h2>
        <Button variant="outline" size="sm" onClick={() => onOpenTask(task.id)}>
          Open task
        </Button>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-3">
        {outputs.map((output) => (
          <Link
            key={output.assetId}
            href={`/dashboard/tasks/${task.id}/review`}
            className="flex flex-col gap-2.5 rounded-xl border border-border bg-card p-2 transition-colors hover:border-ring"
          >
            <TaskPoster
              type={output.mediaKind === "VIDEO" ? task.type : "Document"}
              summary={output}
              showDuration
              className="aspect-video w-full rounded-lg"
              iconClassName="size-5"
            />
            <div className="flex items-start gap-2 px-1 pb-1">
              <p className="line-clamp-2 min-w-0 flex-1 text-sm font-semibold">{output.name}</p>
              <FeedbackBadge count={output.openFeedbackCount} />
            </div>
            {output.versionNumber != null && (
              <span className="-mt-1.5 px-1 pb-1 text-xs text-muted-foreground">V{output.versionNumber}</span>
            )}
          </Link>
        ))}
      </div>
    </section>
  )
}

/** What a project folder is — behind the (?) in its name dialog. */
const FOLDER_HELP = "A sub project groups this project's deliverables — by wave or by content. Raw files live in Files, not here."

function FolderNameDialog({
  open,
  folder,
  onOpenChange,
  onSubmit,
}: {
  open: boolean
  /** Null = a new folder. */
  folder: ProjectFolderResponse | null
  onOpenChange: (open: boolean) => void
  onSubmit: (name: string) => Promise<string | null>
}) {
  const [name, setName] = useState(folder?.name ?? "")
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function submit() {
    const trimmed = name.trim()
    if (!trimmed) {
      setError("Give the sub project a name")
      return
    }
    setSaving(true)
    const failure = await onSubmit(trimmed)
    setSaving(false)
    if (failure) {
      setError(failure)
      return
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>{folder ? "Rename sub project" : "New sub project"}</DialogTitle>
            <HelpTip topic={folder ? "Rename sub project" : "New sub project"} content={FOLDER_HELP} />
          </div>
          {/* Kept for aria-describedby — the dialog is still announced with it. */}
          <DialogDescription className="sr-only">{FOLDER_HELP}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
          className="flex flex-col gap-1.5"
        >
          <Input
            autoFocus
            value={name}
            maxLength={80}
            onChange={(e) => {
              setName(e.target.value)
              setError(null)
            }}
            placeholder="e.g. Production"
            aria-label="Sub project name"
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={saving}>
            {folder ? "Save" : "Create"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
