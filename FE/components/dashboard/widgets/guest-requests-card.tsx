"use client"

import { useEffect, useState, type DragEvent } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { Check, X } from "lucide-react"

import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import type { BoardWidgetSizePreset } from "@/lib/hooks/use-widget-preferences"
import {
  ApiError,
  acceptClientRequest,
  assignTask,
  getClientRequests,
  getTask,
  rejectClientRequest,
} from "@/lib/api"
import type { ClientRequestSummaryResponse } from "@/lib/api"
import {
  EXTERNAL_TASK_DRAG_TYPE,
  GUEST_REQUEST_DRAG_TYPE,
  type ExternalTaskDragPayload,
} from "@/lib/kanban-drop"
import { formatRelativeTime } from "@/lib/notification-meta"
import { notifyClientRequestsChanged, notifyTasksChanged } from "@/lib/task-events"
import { assigneeErrorMessage } from "@/lib/task-errors"
import { cn, getInitials } from "@/lib/utils"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"

// Client-only and loaded on first open: the sheet borrows its layout pieces
// from task-detail-modal.tsx, which would otherwise pull the whole task modal
// (and its video/PDF review stack) into the dashboard board's bundle.
const TaskRequestDetailSheet = dynamic(() => import("@/components/dashboard/task-request-detail-sheet"), {
  ssr: false,
})

/**
 * "Guests" are clients: people with no account who reach the team through a share link and ask for new work.
 * This is a glance at the client request inbox (`/api/v1/workspaces/{id}/client-requests`, ADMIN+) — accepting
 * one creates an unassigned task on the board. Notes, filters and bulk actions live on the Task Requests page.
 */

// One page is plenty for a widget; the Task Requests page walks every page.
const FETCH_SIZE = 50
// Widget-level cap, same convention as MembersCard's WIDGET_MEMBER_COUNT —
// "expanded" (see board-widgets-panel.tsx) raises this so there's actually
// more to show, not just more room to show the same handful in.
const WIDGET_REQUEST_COUNT = 3
const WIDGET_REQUEST_COUNT_EXPANDED = 5
// See MembersCard for why this is a CSS-visibility split rather than a
// smaller `.slice()` — the extra rows are still rendered, just `hidden`
// until the card's own `@container` box is wide enough.
const COMPACT_REQUEST_COUNT = 2

const ACCEPT_TONE =
  "border-emerald-500/40 text-emerald-600 hover:border-emerald-500/60 hover:bg-emerald-500/10 hover:text-emerald-600 dark:border-emerald-400/40 dark:bg-transparent dark:text-emerald-400 dark:hover:border-emerald-400/60 dark:hover:bg-emerald-400/10 dark:hover:text-emerald-400"
const DECLINE_TONE =
  "border-destructive/40 text-destructive hover:border-destructive/60 hover:bg-destructive/10 hover:text-destructive dark:bg-transparent dark:hover:border-destructive/60 dark:hover:bg-destructive/10"

export default function GuestRequestsCard({
  preset = "comfortable",
}: {
  preset?: BoardWidgetSizePreset
}) {
  const { workspaceId, workspaceRole } = useActiveWorkspace()
  const { byId } = useClientTree()
  const { user: currentUser } = useCurrentUser()
  const isAdmin = canManageWorkspace(workspaceRole)

  const [requests, setRequests] = useState<ClientRequestSummaryResponse[]>([])
  // Which workspace the list belongs to — switching workspaces never shows the previous one's requests.
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(() => new Set())
  // Looked up from `requests`, so accepting/declining (which removes the row) closes the sheet by itself — same as
  // the Task Requests page.
  const [openRequestId, setOpenRequestId] = useState<string | null>(null)
  const openRequest = openRequestId ? (requests.find((r) => r.id === openRequestId) ?? null) : null
  // Latches on first open so the lazy sheet stays mounted and can animate closed.
  const [sheetOpened, setSheetOpened] = useState(false)
  if (openRequestId && !sheetOpened) setSheetOpened(true)

  useEffect(() => {
    // The inbox is ADMIN+ server-side — don't fire a request that can only 403.
    if (!workspaceId || !isAdmin) return
    let cancelled = false
    getClientRequests(workspaceId, { page: 0, size: FETCH_SIZE })
      .then((requestsRes) => {
        if (cancelled) return
        setRequests(requestsRes.data.content)
        setError(null)
        setLoadedFor(workspaceId)
      })
      .catch((err) => {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : "Failed to load guest requests.")
        setLoadedFor(workspaceId)
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, isAdmin])

  const loaded = loadedFor !== null && loadedFor === workspaceId

  // Names come from the tree the dashboard already loaded, not from a second getClients of
  // our own — and `byId` indexes brands and campaigns alike, which is what this needs.
  function guestName(request: ClientRequestSummaryResponse): string {
    return (request.clientId != null && byId.get(request.clientId)?.name) || "Client"
  }

  function setBusy(id: string, on: boolean) {
    setBusyIds((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  }

  /**
   * Accepting creates an unassigned task. `assignToMe` (the drag-onto-the-board path) then hands that task to the
   * person who dragged it. Assigning needs the task's version, which the accept response doesn't carry — hence the
   * read in between. If assigning fails (rank/availability rules, a concurrent edit) the request stays accepted.
   */
  async function accept(request: ClientRequestSummaryResponse, { assignToMe = false } = {}) {
    if (!workspaceId || busyIds.has(request.id)) return
    setBusy(request.id, true)
    try {
      const { data: accepted } = await acceptClientRequest(workspaceId, request.id)
      setRequests((prev) => prev.filter((r) => r.id !== request.id))

      let assigned = false
      if (assignToMe && currentUser) {
        try {
          const { data: task } = await getTask(accepted.taskId)
          await assignTask(accepted.taskId, { assigneeId: currentUser.id, version: task.version })
          assigned = true
        } catch (err) {
          toast.add({
            type: "error",
            title: "Accepted, but couldn't assign it to you",
            description: assigneeErrorMessage(err, "Assign it from the board instead."),
          })
        }
      }

      // The board lives in another React tree — tell it a task was just created (and maybe assigned).
      notifyTasksChanged()
      toast.add({
        type: "success",
        title: "Request accepted",
        description: assigned
          ? `"${request.title}" is on the board, assigned to you.`
          : `"${request.title}" is on the board, waiting to be assigned.`,
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't accept the request",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setBusy(request.id, false)
    }
  }

  async function decline(request: ClientRequestSummaryResponse) {
    if (!workspaceId || busyIds.has(request.id)) return
    setBusy(request.id, true)
    try {
      await rejectClientRequest(workspaceId, request.id)
      setRequests((prev) => prev.filter((r) => r.id !== request.id))
      notifyClientRequestsChanged()
      toast.add({
        type: "info",
        title: "Request declined",
        description: "To leave a reason for the client, decline from the Task Requests page instead.",
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't decline the request",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setBusy(request.id, false)
    }
  }

  // Drag-to-accept, mirroring MarketplaceTasksCard — see lib/kanban-drop.ts
  // for why this is native HTML5 DnD rather than dnd-kit. The board only
  // accepts the drop; the accept call runs here on dragend and, unlike a click
  // on the checkmark, also assigns the new task to whoever dragged it — then
  // notifyTasksChanged() makes the board refetch once the task actually exists.
  function handleDragStart(e: DragEvent, request: ClientRequestSummaryResponse) {
    const payload: ExternalTaskDragPayload = {
      source: "guest",
      id: request.id,
      title: request.title,
      deadline: request.desiredDeadline,
      assignee: currentUser?.displayName || currentUser?.username,
      assigneeAvatar: currentUser?.avatarUrl,
    }
    e.dataTransfer.setData(EXTERNAL_TASK_DRAG_TYPE, JSON.stringify(payload))
    // Lets the board take this drop anywhere on its background — see GUEST_REQUEST_DRAG_TYPE.
    e.dataTransfer.setData(GUEST_REQUEST_DRAG_TYPE, request.id)
    e.dataTransfer.effectAllowed = "move"
  }

  function handleDragEnd(e: DragEvent, request: ClientRequestSummaryResponse) {
    if (e.dataTransfer.dropEffect === "move") void accept(request, { assignToMe: true })
  }

  const widgetRequestCount = preset === "expanded" ? WIDGET_REQUEST_COUNT_EXPANDED : WIDGET_REQUEST_COUNT
  const visibleRequests = requests.slice(0, widgetRequestCount)
  const showList = isAdmin && loaded && !error

  return (
    <Card className="@container flex flex-col gap-3 p-5">
      <div className="flex items-center gap-2">
        <Link
          href="/dashboard/task-requests"
          className="text-base font-semibold text-foreground transition-colors hover:text-primary hover:underline"
        >
          Guest Requests
        </Link>
        {showList && (
          <Badge variant="secondary">
            {requests.length}
            {requests.length >= FETCH_SIZE ? "+" : ""}
          </Badge>
        )}
      </div>

      <div className="flex flex-col gap-0.5">
        {workspaceRole !== null && !isAdmin ? (
          <p className="px-1.5 py-2 text-sm text-muted-foreground">
            Only workspace admins can review guest requests.
          </p>
        ) : error ? (
          <p className="px-1.5 py-2 text-sm text-destructive">{error}</p>
        ) : !loaded ? (
          Array.from({ length: COMPACT_REQUEST_COUNT }, (_, index) => (
            <div key={index} className="flex items-center gap-2.5 px-1.5 py-1.5">
              <Skeleton className="size-6 rounded-full" />
              <div className="flex flex-1 flex-col gap-1">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3 w-40" />
              </div>
            </div>
          ))
        ) : requests.length === 0 ? (
          <p className="px-1.5 py-2 text-sm text-muted-foreground">No pending guest requests.</p>
        ) : (
          visibleRequests.map((request, index) => {
            const busy = busyIds.has(request.id)
            const name = guestName(request)
            return (
              <div
                key={request.id}
                role="button"
                tabIndex={0}
                aria-label={`Open "${request.title}"`}
                draggable={!busy}
                onDragStart={(e) => handleDragStart(e, request)}
                onDragEnd={(e) => handleDragEnd(e, request)}
                // A completed native drag never fires click, so this only runs for a real click.
                onClick={() => setOpenRequestId(request.id)}
                onKeyDown={(e) => {
                  if (e.target !== e.currentTarget || (e.key !== "Enter" && e.key !== " ")) return
                  e.preventDefault()
                  // Keeps Space/Enter from also reaching the widget panel's keyboard drag sensor.
                  e.stopPropagation()
                  setOpenRequestId(request.id)
                }}
                title="Click to see the full request, or drag it onto the board to accept it — it lands in Assigned, on you"
                className={cn(
                  "items-start gap-2.5 rounded-lg px-1.5 py-1.5 transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50",
                  // select-none: without it, a drag gesture starting over the
                  // guest name text triggers the browser's text-selection drag
                  // instead of the native element drag (draggable above), so
                  // the card silently refuses to budge.
                  !busy && "cursor-grab select-none active:cursor-grabbing",
                  busy && "opacity-60",
                  index < COMPACT_REQUEST_COUNT ? "flex" : "hidden @sm:flex"
                )}
              >
                <Avatar size="sm">
                  <AvatarFallback className="text-[10px]">{getInitials(name)}</AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm text-foreground">{name}</span>
                  <span className="truncate text-[11px] text-muted-foreground" title={request.title}>
                    Requested &ldquo;{request.title}&rdquo; · {formatRelativeTime(request.createdAt)}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    size="icon-xs"
                    variant="outline"
                    aria-label={`Accept "${request.title}"`}
                    disabled={busy}
                    onClick={(e) => {
                      e.stopPropagation()
                      void accept(request)
                    }}
                    className={ACCEPT_TONE}
                  >
                    <Check className="size-3.5" />
                  </Button>
                  <Button
                    size="icon-xs"
                    variant="outline"
                    aria-label={`Decline "${request.title}"`}
                    disabled={busy}
                    onClick={(e) => {
                      e.stopPropagation()
                      void decline(request)
                    }}
                    className={DECLINE_TONE}
                  >
                    <X className="size-3.5" />
                  </Button>
                </div>
              </div>
            )
          })
        )}
      </div>

      {showList && requests.length > visibleRequests.length && (
        <Link
          href="/dashboard/task-requests"
          className="px-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          View all {requests.length} requests
        </Link>
      )}

      {workspaceId && sheetOpened && (
        <TaskRequestDetailSheet
          workspaceId={workspaceId}
          request={openRequest}
          clientName={openRequest ? guestName(openRequest) : ""}
          parentClientName={null}
          busy={openRequest ? busyIds.has(openRequest.id) : false}
          onOpenChange={(open) => !open && setOpenRequestId(null)}
          onAccept={() => openRequest && void accept(openRequest)}
          onDecline={() => openRequest && void decline(openRequest)}
        />
      )}
    </Card>
  )
}
