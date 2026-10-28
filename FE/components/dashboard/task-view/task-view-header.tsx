"use client"

import { Fragment, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ExternalLink,
  History,
  Info,
  MessageSquare,
  Moon,
  MoreVertical,
  Pencil,
  RotateCcw,
  ScrollText,
  Sun,
  Trash2,
  X,
} from "lucide-react"

import { getWorkspaceSettings, restoreCancelledTask, updateTask, updateTaskStatus } from "@/lib/api"
import type { TaskResponse, UserResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { canManageWorkspace, canSeeMoney } from "@/lib/access"
import { cn } from "@/lib/utils"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { taskPlace, useClientTree } from "@/lib/hooks/use-client-tree"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { memberDisplayName, useWorkspaceMembers, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { useTheme } from "@/lib/hooks/use-theme"
import { reviewPageHref } from "@/lib/review-origin"
import { withFolderScope } from "@/lib/folder-navigation"
import { notifyTasksChanged } from "@/lib/task-events"
import { turnLabel, whoseTurn, type TurnSettings } from "@/lib/task-turn"
import {
  removedPeopleHelp,
  removedPerson,
  REMOVED_MARKER,
  type RemovedHelpTask,
  type RemovedMarkerFields,
  type RemovedPerson,
} from "@/lib/removed-member"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { NO_MANAGER_HINT } from "@/components/dashboard/task/task-manager-field"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { PersonChip } from "@/components/ui/person-chip"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"
import TaskOverdueBadge from "@/components/dashboard/task-overdue-badge"
import { TASK_VIEW_SHOWN_FIELDS, TaskDetailsButton } from "@/components/dashboard/task-details/task-details-button"
import TaskGuidedActions from "@/components/dashboard/task-view/task-guided-actions"
import TaskStatusHistory from "@/components/dashboard/task-view/task-status-history"
import { TaskTurnContext } from "@/components/dashboard/task-view/task-stage-select"
import NewDeadlineDialog, { type DeadlineTask } from "@/components/dashboard/task-view/new-deadline-dialog"
import { statusLabel } from "@/components/dashboard/task-view/status-history-format"
import { deadlinePromptTask, needsNewDeadline, showsPendingPayNote } from "@/components/dashboard/task-view/task-flow-rules"
import { formatDeadline, hasDeadline } from "@/lib/deadline"

/** Both spellings the API can return for a cancelled task (the old one survives on legacy rows). */
const CANCELLED = new Set(["Đã huỷ", "Đã hủy"])

/** The task fields the turn reads. `TaskResponse` fits as is. */
export interface TurnTask {
  status: string
  kind?: string | null
  assigneeId: string | null
  managerId?: string | null
  isArchived?: boolean | null
  clientReview?: string | null
  /** D13 — the server marks the assignee / the Manager removed: never named as the one to act. */
  assigneeRemoved?: boolean
  managerRemoved?: boolean
}

/**
 * D9 — who acts next on the task, as the status chip's words ("with you", "with Mia", "with the client", "in review"),
 * from lib/task-turn.ts. Null while the viewer isn't known, or when there's nothing true to say (the chip then shows the
 * status alone). Presentation only; it decides nothing about who may act.
 *
 * `callerCanSendToClient` is a turn input, never a permission here: a board manager always may send
 * (ReviewSendPolicy.ADMIN, as lib/task-turn.ts documents); a document never goes to the client and only board managers
 * decide it (document-review-view `canApprove`), so another viewer reads its review as the Manager's. On a video task
 * the server's own answer for this viewer wins when the page has it (CO-15, `TaskReviewAssetResponse
 * .callerCanSendToClient`); without it the turn stays unknown for anyone else and the board's switches decide the words.
 */
export function taskTurnText(
  task: TurnTask | null | undefined,
  facts: {
    viewerId: string | null | undefined
    isBoardManager: boolean
    members: readonly WorkspaceMemberRow[]
    settings?: TurnSettings | null
    /** CO-15: the server's Approve & send answer for this viewer on this video task; undefined or null = not known. */
    callerCanSendToClient?: boolean | null
  }
): string | null {
  if (!task || !facts.viewerId) return null
  const isDocument = task.kind === "DOCUMENT"
  const serverAnswer = typeof facts.callerCanSendToClient === "boolean" ? facts.callerCanSendToClient : undefined
  const turn = whoseTurn({
    status: task.status,
    assigneeId: task.assigneeId,
    managerId: task.managerId ?? null,
    isArchived: task.isArchived ?? null,
    clientReview: task.clientReview ?? null,
    settings: facts.settings ?? null,
    callerCanSendToClient: isDocument
      ? facts.isBoardManager
      : serverAnswer ?? (facts.isBoardManager ? true : undefined),
  })
  // D13: a removed person can't act, so the chip never says "with <them>", even from a roster read before the removal.
  const nameOf = (id: string | null | undefined, removed: boolean) => {
    const member = id && !removed ? facts.members.find((m) => m.userId === id) : undefined
    return member ? memberDisplayName(member) : null
  }
  return turnLabel(turn, { userId: facts.viewerId }, {
    assignee: nameOf(task.assigneeId, task.assigneeRemoved === true),
    manager: nameOf(task.managerId, task.managerRemoved === true),
  })
}

type Viewer = Pick<UserResponse, "id" | "displayName" | "username" | "avatarUrl">

export interface TaskResponsibilityProps {
  task: Pick<TaskResponse, "clientId" | "workspaceId" | "assigneeId" | "deadline"> &
    Omit<RemovedMarkerFields, "assigneeId"> &
    RemovedHelpTask & {
      managerId?: string | null
      projectFolderId?: string | null
    }
  /** The project's name as the view already knows it; used while the project tree has no node for it. */
  projectName?: string | null
  members: readonly WorkspaceMemberRow[]
  /** The roster is loading: a placeholder stands where a name will be. */
  membersLoading?: boolean
  /**
   * The roster answered for this board. Until then (or when it failed) a person who isn't in `members` is left out
   * rather than guessed; once it answered, such a person is "someone not on this board" (the roster is the board's whole
   * membership, WorkspaceServiceImpl.getMembers).
   */
  membersReady?: boolean
  currentUser: Viewer | null
  className?: string
}

/**
 * WP1.C — the task's place and responsibility without hovering: "Brand › Project · Assigned to [you] · Managed by
 * [Mia] · Due 9 Oct 2026". "Unassigned", "No manager" and "No deadline" are stated. The place links to the project
 * page, which holds the brief (PLAN §1.3.7). Reads the brand from the task's project tree (`useClientTree`).
 *
 * D13: a person the server marks removed keeps their name, with the marker word ("Removed from the agency") in the
 * chip, and one (?) after the last of them says what that means. Without the server's fields it behaves as before.
 */
export function TaskResponsibility({
  task,
  projectName,
  members,
  membersLoading = false,
  membersReady = false,
  currentUser,
  className,
}: TaskResponsibilityProps) {
  const tree = useClientTree()
  const place = taskPlace(tree.byId ?? new Map(), tree.foldersByClient ?? new Map(), task.clientId, task.projectFolderId ?? null)
  const placeText = place.brand
    ? place.project
      ? `${place.brand.name} › ${place.project.name}`
      : place.brand.name
    : projectName || null

  const removedAssignee = removedPerson(task, "assignee")
  const removedManager = removedPerson(task, "manager")
  // One (?) for the line, after the last removed person shown.
  const helpOn = removedManager ? "manager" : removedAssignee ? "assignee" : null

  function person(
    key: "assignee" | "manager",
    label: string,
    userId: string | null | undefined,
    none: string,
    removed: RemovedPerson | null
  ) {
    if (!userId) {
      // BUG-S3-006: "No manager" says where the manager notices go instead, behind a (?).
      return key === "manager" ? (
        <div className="flex min-w-0 items-center gap-1.5">
          <span>{none}</span>
          <HelpTip topic="Manager" content={NO_MANAGER_HINT} />
        </div>
      ) : (
        <span>{none}</span>
      )
    }
    const isYou = !!currentUser && currentUser.id === userId
    if (removed) {
      return (
        <div className="flex min-w-0 items-center gap-1.5">
          <span>{label}</span>
          <PersonChip name={removed.name} removedFrom={removed.from} isYou={isYou} />
          {helpOn === key && (
            <HelpTip
              topic={REMOVED_MARKER[removed.from]}
              content={removedPeopleHelp({ assignee: removedAssignee, manager: removedManager }, task)}
            />
          )}
        </div>
      )
    }
    const member = members.find((m) => m.userId === userId)
    // The viewer is "You" whatever the roster says; their own name only feeds the avatar's initials.
    const name = member ? memberDisplayName(member) : isYou ? currentUser.displayName || currentUser.username || "You" : null
    if (name) {
      return (
        <div className="flex min-w-0 items-center gap-1.5">
          <span>{label}</span>
          <PersonChip
            name={name}
            avatarUrl={member ? member.avatarUrl : currentUser?.avatarUrl || null}
            isYou={isYou}
          />
        </div>
      )
    }
    // Unknown means nothing extra: a placeholder while the roster loads, nothing if it failed or can't load.
    if (membersLoading) {
      return (
        <div className="flex items-center gap-1.5">
          <span>{label}</span>
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
      )
    }
    if (!membersReady) return null
    // Loaded, and not on this folder's roster any more.
    return <span>{label} someone not in this folder</span>
  }

  const parts: { key: string; node: React.ReactNode }[] = [
    {
      key: "place",
      node:
        task.clientId != null && placeText ? (
          <Link
            href={withFolderScope(`/dashboard/projects/${task.clientId}`, task.workspaceId)}
            className="min-w-0 truncate rounded-md font-medium text-foreground underline-offset-2 hover:underline"
          >
            {placeText}
          </Link>
        ) : null,
    },
    { key: "assignee", node: person("assignee", "Assigned to", task.assigneeId, "Unassigned", removedAssignee) },
    { key: "manager", node: person("manager", "Managed by", task.managerId, "No manager", removedManager) },
    {
      key: "due",
      node: hasDeadline(task) ? (
        <span>
          Due <span className="font-medium text-foreground">{formatDeadline(task, { zoneHint: true })}</span>
        </span>
      ) : (
        <span>No deadline</span>
      ),
    },
  ]

  return (
    <div
      data-slot="task-responsibility"
      className={cn("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground", className)}
    >
      {parts
        .filter((part) => part.node !== null)
        .map((part, index) => (
          <Fragment key={part.key}>
            {index > 0 && <span aria-hidden="true">·</span>}
            {part.node}
          </Fragment>
        ))}
    </div>
  )
}

/**
 * The full-screen task view's top bar, Timeliner-style: close, a thumbnail, the task's name (renamed in place), its
 * version, a ⋮ menu and the upload action on the left; the guided Start / Submit, its stage, download, sharing, Details
 * and the light/dark switch on the right. The review screen passes the pieces it already owns in as slots.
 *
 * WP1.C: under the bar, the task's place and responsibility as visible text ({@link TaskResponsibility}); the stage
 * control in the `status` slot gets who acts next through {@link TaskTurnContext} (D9); the Details button opens the
 * D10 panel over the task view. Members, the project tree and access are read here (PLAN-REVIEW #10).
 *
 * Status automation v2 adds, on its own: the overdue flag (the server's `overdue`), the guided Start / Submit for review
 * buttons (spec §10), the ⋮ menu's "Status history" (§14, staff only) and, on an Overdue task, the note that it isn't
 * counted in pending pay (§4/Q4) for its editor and the admins.
 *
 * Start gate: on a task the server sent locked (`contentLocked`) the bar keeps its name, status and Start, and drops
 * what would open the task's content — Details, Chat, Version history and Status history — until it is started.
 */
export default function TaskViewHeader({
  task,
  projectName,
  canRename,
  onClose,
  onRenamed,
  onTaskChanged,
  onOpenChat,
  onVersionHistory,
  thumbnail,
  version,
  leftActions,
  status,
  rightActions,
  turnFacts,
}: {
  task: TaskResponse | null
  projectName: string | null
  canRename: boolean
  onClose: () => void
  onRenamed: (task: TaskResponse) => void
  /** The task after a guided Start / Submit for review. Defaults to `onRenamed`, which already takes the new task. */
  onTaskChanged?: (task: TaskResponse) => void
  /** The task's chat, slid in from the right. */
  onOpenChat?: () => void
  /** Opens the cut's workflow history (the review panel's History tab). */
  onVersionHistory?: () => void
  thumbnail?: React.ReactNode
  version?: React.ReactNode
  leftActions?: React.ReactNode
  status?: React.ReactNode
  rightActions?: React.ReactNode
  /**
   * CO-15 / CO-16 — turn facts the page already holds, for the status chip's words only (never a permission): the
   * server's Approve & send answer for this viewer (`callerCanSendToClient`, undefined while unknown) and the board's
   * review switches (`settings`, null while they load or couldn't be read). Given, the header doesn't read the switches
   * itself; without it (the document page, other callers) it reads them as before.
   */
  turnFacts?: { callerCanSendToClient?: boolean | null; settings?: TurnSettings | null }
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState("")
  const [saving, setSaving] = useState(false)
  const discarding = useRef(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const { user: currentUser } = useCurrentUser()
  const { workspaceRole, workspaceId: activeWorkspaceId, profile, access } = useActiveWorkspace()
  const router = useRouter()
  const isBoardManager = canManageWorkspace(workspaceRole)
  const viewer = { userId: currentUser?.id ?? null, isAdmin: isBoardManager }
  const pendingPayNote = showsPendingPayNote(task, viewer)
  // PLAN-REVIEW #10: the header reads the board's people itself, so the review views pass nothing new. The task view
  // sits in the task's own ActiveFolderProvider and ClientTreeProvider (task-review-view.tsx).
  const boardId = task?.workspaceId ?? activeWorkspaceId ?? null
  const {
    members,
    loading: membersLoading,
    error: membersError,
  } = useWorkspaceMembers(profile?.id ?? null, boardId)
  const rosterReady = !!profile?.id && !!boardId && !membersLoading && !membersError
  // The turn's switches matter only on a video task for someone who isn't a board manager (taskTurnText). Any board
  // member may read them (WorkspaceSettingsServiceImpl); without them the chip shows the status alone. CO-16: a page
  // that passes `turnFacts` has read them already, so the header doesn't ask again.
  const settingsBoard = !turnFacts && task && task.kind !== "DOCUMENT" && !isBoardManager ? task.workspaceId : null
  const [settings, setSettings] = useState<{ board: string; value: TurnSettings } | null>(null)
  useEffect(() => {
    if (!settingsBoard) return
    let cancelled = false
    getWorkspaceSettings(settingsBoard)
      .then(({ data }) => {
        if (!cancelled) setSettings({ board: settingsBoard, value: data })
      })
      .catch(() => {
        // Unknown switches: the review statuses' chips show the status alone.
      })
    return () => {
      cancelled = true
    }
  }, [settingsBoard])
  const turn = taskTurnText(task, {
    viewerId: currentUser?.id,
    isBoardManager,
    members,
    settings: turnFacts ? (turnFacts.settings ?? null) : settings && settings.board === settingsBoard ? settings.value : null,
    callerCanSendToClient: turnFacts?.callerCanSendToClient,
  })
  const taskChanged = onTaskChanged ?? onRenamed
  const locked = task?.contentLocked === true
  const isCancelled = !!task && CANCELLED.has(task.status)
  const [restoring, setRestoring] = useState(false)
  // AC26 — restored with its deadline already gone: offer a new one before the hourly check marks it Overdue.
  const [deadlinePrompt, setDeadlinePrompt] = useState<DeadlineTask | null>(null)

  async function restoreTask() {
    if (!task) return
    setRestoring(true)
    try {
      const { data } = await restoreCancelledTask(task.id, task.version)
      taskChanged(data)
      toast.add({ type: "success", title: "Task restored", description: `It's back as ${statusLabel(data.status)}.` })
      if (needsNewDeadline(data.deadlinePassed, data.status)) {
        setDeadlinePrompt(deadlinePromptTask(data))
      }
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't restore the task", description: apiErrorMessage(err, "Please try again.") })
    } finally {
      setRestoring(false)
    }
  }

  async function deleteTask() {
    if (!task) return
    setDeleting(true)
    try {
      await updateTaskStatus(task.id, { status: "Đã huỷ", version: task.version })
      toast.add({ type: "success", title: "Task moved to Trash", description: task.title })
      setConfirmDelete(false)
      onClose()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete the task",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setDeleting(false)
    }
  }

  function startRename() {
    if (!task || !canRename) return
    discarding.current = false
    setDraft(task.title)
    setEditing(true)
  }

  async function commit() {
    if (!task || saving) return
    const title = draft.trim()
    if (!title || title === task.title) {
      setEditing(false)
      return
    }
    setSaving(true)
    try {
      const { data } = await updateTask(task.id, { title, version: task.version })
      // The overlay can close while this write is in flight. Refresh after persistence as well as on close, so the
      // board cannot keep a response fetched before the rename committed.
      notifyTasksChanged()
      onRenamed(data)
      setEditing(false)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't rename the task",
        description: apiErrorMessage(err, "Please try again."),
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <TaskTurnContext.Provider value={turn}>
      {/* One 56 px row while it fits: the name shrinks (truncating) down to a few words first. When even that doesn't
          fit — a tablet or a small laptop with the decisions, the stage chip and Details — the actions wrap onto a row
          of their own instead of running off the screen, and scroll sideways if that row is still too narrow. On a
          phone they always take their own row, so Start keeps its name at 390 px (PLAN-REVIEW #28). */}
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border bg-background px-3 py-1.5">
        <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={onClose}>
          <X className="size-4" />
        </Button>

        {/* Grows to its own width, no further (so ⋮ and the upload stay beside it); wraps the actions below it rather
            than shrinking under ~100 px. */}
        <div className="flex max-w-max min-w-0 grow basis-28 items-center gap-2 max-sm:max-w-none">
          {thumbnail}
          {editing ? (
            <input
              autoFocus
              value={draft}
              maxLength={500}
              readOnly={saving}
              aria-label="Task name"
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => {
                if (discarding.current) discarding.current = false
                else void commit()
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") void commit()
                if (e.key === "Escape") {
                  e.stopPropagation()
                  discarding.current = true
                  setEditing(false)
                }
              }}
              className="h-8 w-72 min-w-0 rounded-md border border-ring bg-background px-2 text-base font-semibold outline-none"
            />
          ) : (
            <button
              type="button"
              onClick={startRename}
              disabled={!canRename}
              title={canRename ? "Rename" : undefined}
              className={cn(
                "min-w-0 truncate rounded-md px-1 text-left font-heading text-base font-semibold",
                canRename && "hover:bg-muted"
              )}
            >
              {task?.title ?? "Loading…"}
            </button>
          )}
          {version}
          {task && <TaskOverdueBadge overdue={task.overdue} status={task.status} focusable />}
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={<Button variant="ghost" size="icon-sm" aria-label="Task actions" disabled={!task} />}
          >
            <MoreVertical className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            {canRename && (
              <DropdownMenuItem onClick={startRename}>
                <Pencil />
                Rename
              </DropdownMenuItem>
            )}
            {onOpenChat && !locked && (
              <DropdownMenuItem onClick={onOpenChat}>
                <MessageSquare />
                Chat
              </DropdownMenuItem>
            )}
            {onVersionHistory && !locked && (
              <DropdownMenuItem onClick={onVersionHistory}>
                <History />
                Version history
              </DropdownMenuItem>
            )}
            {task && !locked && (
              <DropdownMenuItem onClick={() => setHistoryOpen(true)}>
                <ScrollText />
                Status history
              </DropdownMenuItem>
            )}
            {task && (
              <>
                <DropdownMenuSeparator />
                {/* Video review R1 (V11): from Storage, the page keeps that origin (breadcrumb, sidebar) — read at click time. */}
                <DropdownMenuItem onClick={() => router.push(reviewPageHref(task.id, window.location.href))}>
                  <ExternalLink />
                  Open as a page
                </DropdownMenuItem>
              </>
            )}
            {task && canRename && isCancelled && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={restoring} onClick={() => void restoreTask()}>
                  <RotateCcw />
                  {restoring ? "Restoring..." : "Restore task"}
                </DropdownMenuItem>
              </>
            )}
            {task && canRename && !isCancelled && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => setConfirmDelete(true)}>
                  <Trash2 />
                  Delete task
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Velox's delete is a cancel: the task goes to Trash, where it can be restored. */}
        <Dialog open={confirmDelete} onOpenChange={(open) => !deleting && setConfirmDelete(open)}>
          <DialogContent className="max-w-sm">
            <DialogTitle>Delete “{task?.title}”?</DialogTitle>
            <DialogDescription>It moves to Trash with the other cancelled tasks — restore it from there.</DialogDescription>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="outline" disabled={deleting} onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
              <Button variant="destructive" disabled={deleting} onClick={() => void deleteTask()}>
                {deleting ? "Deleting..." : "Delete task"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {leftActions}

        <div
          data-slot="task-header-actions"
          // The padding keeps the focus rings inside the scroll box.
          className="ml-auto flex max-w-full shrink-0 items-center gap-1.5 overflow-x-auto p-1 max-sm:w-full"
        >
          <TaskGuidedActions task={task} viewer={viewer} onChanged={taskChanged} />
          {status}
          {rightActions}
          {task && !locked && (
            // D10: the fields that aren't on this screen. The panel slides over the task view; it doesn't close it.
            <TaskDetailsButton
              taskId={task.id}
              workspaceId={task.workspaceId}
              title={task.title}
              variant="header"
              context={{
                canManage: isBoardManager,
                canViewMoney: canSeeMoney(access, task.clientId ?? undefined),
                members,
                currentUserId: currentUser?.id ?? null,
              }}
              shownElsewhere={TASK_VIEW_SHOWN_FIELDS}
              onTaskSaved={taskChanged}
              // On a phone the icon carries it (its name stays "Details: <task>" for screen readers).
              className="max-sm:[&>span]:sr-only"
            />
          )}
          <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-border" />
          <ThemeToggle />
        </div>
      </header>

      {task && (
        <TaskResponsibility
          task={task}
          projectName={projectName}
          members={members}
          membersLoading={membersLoading}
          membersReady={rosterReady}
          currentUser={currentUser}
          className="shrink-0 border-b border-border bg-background px-4 py-1.5"
        />
      )}

      {pendingPayNote && (
        <p
          role="note"
          className="flex shrink-0 items-start gap-2 border-b border-border bg-destructive/5 px-4 py-2 text-xs text-foreground"
        >
          <Info className="mt-px size-3.5 shrink-0 text-destructive" aria-hidden="true" />
          Overdue tasks aren&apos;t counted in pending pay until a manager moves them back into the flow.
        </p>
      )}

      <NewDeadlineDialog
        key={deadlinePrompt ? `${deadlinePrompt.id}#${deadlinePrompt.version}` : "closed"}
        task={deadlinePrompt}
        onClose={(saved) => {
          setDeadlinePrompt(null)
          if (saved) taskChanged(saved)
        }}
      />

      {/* Spec §14 — staff only: this view is never shown to a client. */}
      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent showCloseButton={false} className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-md">
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <SheetTitle className="font-heading text-lg font-semibold">Status history</SheetTitle>
                <HelpTip
                  topic="Status history"
                  content="Every status change and every automation that was skipped, newest first. Times are Vietnam time. Only your team sees this."
                />
              </div>
              <SheetDescription className="truncate text-xs text-muted-foreground">{task?.title}</SheetDescription>
            </div>
            <SheetClose
              aria-label="Close"
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </SheetClose>
          </div>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5">
            {historyOpen && task && <TaskStatusHistory taskId={task.id} refreshKey={task.version} />}
          </div>
        </SheetContent>
      </Sheet>
    </TaskTurnContext.Provider>
  )
}

/** Light and dark side by side, the one in use highlighted — the pair Timeliner keeps at the end of the bar. */
function ThemeToggle() {
  const { setTheme } = useTheme()
  return (
    <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-border p-0.5">
      <button
        type="button"
        aria-label="Switch to light mode"
        onClick={() => setTheme("light")}
        className="inline-flex size-6 items-center justify-center rounded-md bg-muted text-foreground transition-colors dark:bg-transparent dark:text-muted-foreground dark:hover:text-foreground"
      >
        <Sun className="size-3.5" />
      </button>
      <button
        type="button"
        aria-label="Switch to dark mode"
        onClick={() => setTheme("dark")}
        className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground dark:bg-muted dark:text-foreground"
      >
        <Moon className="size-3.5" />
      </button>
    </div>
  )
}
