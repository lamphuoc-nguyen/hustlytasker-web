"use client"

import { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import {
  useTable,
  type ColumnDef,
  type PaginationState,
  type Row as TableRow,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table"
import { Building2, Check, Clapperboard, SearchIcon, X, XIcon } from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import {
  ApiError,
  acceptClientRequest,
  getClientRequests,
  rejectClientRequest,
} from "@/lib/api"
import type { ClientRequestStatus, ClientRequestSummaryResponse } from "@/lib/api"
import { formatDateLabel } from "@/lib/format-invitation"
import { decodePortalText } from "@/lib/portal-text"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { notifyClientRequestsChanged } from "@/lib/task-events"
import {
  DataGrid,
  dataGridFeatures,
  type DataGridFeatures,
} from "@/components/reui/data-grid/data-grid"
import { DataGridColumnHeader } from "@/components/reui/data-grid/data-grid-column-header"
import { DataGridPagination } from "@/components/reui/data-grid/data-grid-pagination"
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area"
import {
  DataGridTable,
  DataGridTableRowSelect,
  DataGridTableRowSelectAll,
} from "@/components/reui/data-grid/data-grid-table"
import { Frame, FrameFooter, FrameHeader, FramePanel } from "@/components/reui/frame"
import { Badge } from "@/components/reui/badge"
import { Filters } from "@/components/reui/filters/filters"
import { createFilterQuery, flattenFilterRules } from "@/components/reui/filters/filters-query"
import type { FilterField, FilterQuery } from "@/components/reui/filters/filters-types"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "@/components/ui/toast"
import { EmptyTaskRequestsIllustration } from "@/components/dashboard/empty-task-requests-illustration"
import TaskRequestDetailSheet from "@/components/dashboard/task-request-detail-sheet"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import { deadlineTime, desiredDeadlineFields, formatDeadlineWith, readDeadline } from "@/lib/deadline"

const PAGE_SIZE = 100
// Guards the fetch-all loop below against a misbehaving `last` flag.
const MAX_PAGES = 20
const DAY_MS = 1000 * 60 * 60 * 24
const NO_VALUE = "__none__"

/** Pending is what still needs a decision; Declined brings back the ones turned down, which can be accepted later. */
type InboxView = "pending" | "declined"
const VIEW_STATUS: Record<InboxView, ClientRequestStatus | undefined> = {
  pending: undefined,
  declined: "REJECTED",
}

function InboxViewTabs({ view, onChange }: { view: InboxView; onChange: (next: InboxView) => void }) {
  return (
    <Tabs value={view} onValueChange={(v) => v && onChange(v as InboxView)}>
      <TabsList>
        <TabsTrigger value="pending">Pending</TabsTrigger>
        <TabsTrigger value="declined">Declined</TabsTrigger>
      </TabsList>
    </Tabs>
  )
}

export interface RequestRow extends ClientRequestSummaryResponse {
  clientName: string | null
  parentClientName: string | null
}

function clientLabel(row: RequestRow): string {
  if (row.clientName) return row.clientName
  // getClients is ACTIVE-only, so a request can outlive its client.
  return row.clientId == null ? "No client" : `Removed client #${row.clientId}`
}

function clientKey(row: RequestRow): string {
  return row.clientId == null ? NO_VALUE : String(row.clientId)
}

function typeKey(row: RequestRow): string {
  return row.desiredType?.trim() || NO_VALUE
}

// Accept/decline share the tinted-outline look of the dashboard's other
// approve/deny pairs (guest-requests-card, marketplace-tasks-card).
const ACCEPT_TONE =
  "border-emerald-500/40 text-emerald-800 hover:border-emerald-500/60 hover:bg-emerald-500/10 hover:text-emerald-800 dark:border-emerald-400/40 dark:bg-transparent dark:text-emerald-400 dark:hover:border-emerald-400/60 dark:hover:bg-emerald-400/10 dark:hover:text-emerald-400"
const DECLINE_TONE =
  "border-destructive/40 text-destructive hover:border-destructive/60 hover:bg-destructive/10 hover:text-destructive dark:bg-transparent dark:hover:border-destructive/60 dark:hover:bg-destructive/10"

/** Walks every page — the inbox is filtered/sorted client-side, same as MembersView. */
async function fetchAllRequests(
  workspaceId: string,
  status?: ClientRequestStatus
): Promise<ClientRequestSummaryResponse[]> {
  const all: ClientRequestSummaryResponse[] = []
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data } = await getClientRequests(workspaceId, { page, size: PAGE_SIZE, status })
    all.push(...data.content)
    if (data.last ?? data.content.length < PAGE_SIZE) break
  }
  return all
}

function deadlineTone(due: Date): "overdue" | "soon" | "normal" {
  const diffDays = (due.getTime() - Date.now()) / DAY_MS
  if (diffDays < 0) return "overdue"
  if (diffDays <= 2) return "soon"
  return "normal"
}

/** The client's desired deadline: its day in the viewer's zone (a whole-day wish as its own date), and how close it is. */
function DeadlineCell({ request }: { request: ClientRequestSummaryResponse }) {
  const fields = desiredDeadlineFields(request)
  const due = readDeadline(fields)
  if (!due) return <span className="text-muted-foreground">No deadline</span>
  const tone = deadlineTone(due.instant)
  return (
    <div className="flex flex-col">
      <span
        className={cn(
          tone === "overdue"
            ? "font-medium text-destructive"
            : tone === "soon"
              ? "font-medium text-amber-800 dark:text-amber-400"
              : "text-foreground"
        )}
      >
        {formatDeadlineWith(fields, "en-US", { month: "short", day: "numeric", year: "numeric" })}
      </span>
      {tone !== "normal" && (
        <span className="text-xs text-muted-foreground">
          {tone === "overdue" ? "Already passed" : "Due soon"}
        </span>
      )}
    </div>
  )
}

function RequestActions({
  row,
  busy,
  canDecline,
  onAccept,
  onDecline,
}: {
  row: RequestRow
  busy: boolean
  /** A declined request has nothing left to decline — it can only be accepted. */
  canDecline: boolean
  onAccept: (row: RequestRow) => void
  onDecline: (row: RequestRow) => void
}) {
  return (
    // Accept/Decline must not also open the row's detail sheet.
    <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
      {canDecline && (
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => onDecline(row)}
          className={cn("gap-1", DECLINE_TONE)}
        >
          <X aria-hidden="true" />
          Decline
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={busy}
        onClick={() => onAccept(row)}
        className={cn("gap-1", ACCEPT_TONE)}
      >
        <Check aria-hidden="true" />
        Accept
      </Button>
    </div>
  )
}

/** Exported for its tests. */
export function DeclineRequestsDialog({
  targets,
  submitting,
  onClose,
  onConfirm,
}: {
  targets: RequestRow[] | null
  submitting: boolean
  onClose: () => void
  onConfirm: (note: string) => Promise<void>
}) {
  const [note, setNote] = useState("")
  // The reason box takes the focus as the dialog opens — not the (?) beside its label.
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const count = targets?.length ?? 0
  const single = count === 1 && targets ? targets[0] : null

  function close() {
    if (submitting) return
    setNote("")
    onClose()
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    await onConfirm(note)
    setNote("")
  }

  return (
    <Dialog open={targets !== null} onOpenChange={(next) => !next && close()}>
      <DialogContent initialFocus={noteRef}>
        <DialogHeader>
          <DialogTitle>{single ? "Decline this request?" : `Decline ${count} requests?`}</DialogTitle>
          <DialogDescription>
            {single ? (
              <>
                &ldquo;{single.title}&rdquo; from {clientLabel(single)} will leave your inbox and no
                task will be created.
              </>
            ) : (
              "They'll leave your inbox and no tasks will be created."
            )}{" "}
            You can still accept it later from the Declined tab.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <label htmlFor="decline-note" className="text-sm font-medium text-foreground">
                Reason <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <HelpTip
                topic="Reason"
                content="Shown to the client on the Requests page of their portal."
                descriptionId="decline-note-help"
              />
            </div>
            <textarea
              ref={noteRef}
              id="decline-note"
              aria-describedby="decline-note-help"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Outside our scope this month..."
              maxLength={10000}
              rows={3}
              className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={close} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" className="gap-1.5" disabled={submitting}>
              <X className="size-3.5" />
              {submitting ? "Declining..." : "Decline"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function selectedFilterValues(query: FilterQuery, fieldId: string): string[] {
  const rule = flattenFilterRules(query).find((r) => r.path[0] === fieldId)
  return (rule?.value as string[] | undefined) ?? []
}

export default function TaskRequestsView() {
  const {
    profile,
    workspaceId,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()

  // The requests as the API returned them. The brand names beside them are read from the
  // client tree the dashboard already loaded, so they are derived below rather than frozen
  // in at fetch time — which also means they fill in if the tree answers second.
  const [view, setView] = useState<InboxView>("pending")
  const [requests, setRequests] = useState<ClientRequestSummaryResponse[]>([])
  const { byId: clientsById } = useClientTree()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [query, setQuery] = useState("")
  const [filterQuery, setFilterQuery] = useState<FilterQuery>(() => createFilterQuery([]))
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 })
  const [sorting, setSorting] = useState<SortingState>([{ id: "createdAt", desc: true }])
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({})

  const rows = useMemo<RequestRow[]>(
    () =>
      requests.map((request) => {
        const client = request.clientId != null ? clientsById.get(request.clientId) : undefined
        const parent = client?.parentId != null ? clientsById.get(client.parentId) : undefined
        return {
          ...request,
          // What the client typed is stored HTML-escaped (PortalTextSanitizer): show "&", not "&amp;".
          title: decodePortalText(request.title),
          videoList: decodePortalText(request.videoList),
          desiredType: decodePortalText(request.desiredType),
          clientName: client?.name ?? null,
          parentClientName: parent?.name ?? null,
        }
      }),
    [requests, clientsById]
  )

  const [respondingIds, setRespondingIds] = useState<ReadonlySet<string>>(() => new Set())
  const [declineTargets, setDeclineTargets] = useState<RequestRow[] | null>(null)
  // Looked up from `rows`, so accepting/declining (which removes the row) closes the sheet by itself.
  const [openRequestId, setOpenRequestId] = useState<string | null>(null)
  const openRequest = openRequestId ? (rows.find((row) => row.id === openRequestId) ?? null) : null

  const [reloadToken, setReloadToken] = useState(0)
  const reload = () => setReloadToken((t) => t + 1)

  useEffect(() => {
    let cancelled = false
    async function run() {
      if (!profile || !workspaceId) {
        if (!cancelled && !workspaceLoading) setLoading(false)
        return
      }
      setLoading(true)
      setError(null)
      try {
        const loaded = await fetchAllRequests(workspaceId, VIEW_STATUS[view])
        if (cancelled) return
        setRequests(loaded)
      } catch (err) {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : "Failed to load task requests.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [profile, workspaceId, workspaceLoading, reloadToken, view])

  // Each view is its own list: rows, selection and page start over, and the previous view's rows never flash.
  function changeView(next: InboxView) {
    if (next === view) return
    setView(next)
    setRequests([])
    setRowSelection({})
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
    setOpenRequestId(null)
    setLoading(true)
  }

  // Options come from the requests actually in the inbox, not every CRM client.
  const filterFields = useMemo<FilterField[]>(() => {
    const clients = new Map<string, string>()
    const types = new Set<string>()
    for (const row of rows) {
      clients.set(clientKey(row), clientLabel(row))
      types.add(typeKey(row))
    }
    return [
      {
        id: "client",
        label: "Client",
        type: "multiselect",
        defaultOperator: "is_any_of",
        options: [...clients]
          .sort((a, b) => a[1].localeCompare(b[1]))
          .map(([value, label]) => ({ value, label })),
        searchable: clients.size > 6,
        icon: <Building2 />,
      },
      {
        id: "type",
        label: "Type",
        type: "multiselect",
        defaultOperator: "is_any_of",
        options: [...types]
          .sort()
          .map((value) => ({ value, label: value === NO_VALUE ? "Not specified" : value })),
        searchable: false,
        icon: <Clapperboard />,
      },
    ]
  }, [rows])

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    const clientValues = selectedFilterValues(filterQuery, "client")
    const typeValues = selectedFilterValues(filterQuery, "type")
    return rows.filter((row) => {
      const matchesSearch =
        !q ||
        row.title.toLowerCase().includes(q) ||
        clientLabel(row).toLowerCase().includes(q) ||
        (row.videoList ?? "").toLowerCase().includes(q)
      const matchesClient = clientValues.length === 0 || clientValues.includes(clientKey(row))
      const matchesType = typeValues.length === 0 || typeValues.includes(typeKey(row))
      return matchesSearch && matchesClient && matchesType
    })
  }, [rows, query, filterQuery])

  // Accepting the last rows on a page would otherwise strand the grid on an empty page.
  const lastPageIndex = Math.max(0, Math.ceil(filteredRows.length / pagination.pageSize) - 1)
  const visiblePagination =
    pagination.pageIndex > lastPageIndex ? { ...pagination, pageIndex: lastPageIndex } : pagination

  const selectedRows = useMemo(() => rows.filter((row) => rowSelection[row.id]), [rows, rowSelection])
  const bulkBusy = selectedRows.some((row) => respondingIds.has(row.id))
  const declineSubmitting = declineTargets?.some((row) => respondingIds.has(row.id)) ?? false

  function updateQuery(next: string) {
    setQuery(next)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  function updateFilterQuery(next: FilterQuery) {
    setFilterQuery(next)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  function markResponding(ids: string[], on: boolean) {
    setRespondingIds((prev) => {
      const next = new Set(prev)
      for (const id of ids) {
        if (on) next.add(id)
        else next.delete(id)
      }
      return next
    })
  }

  function removeRows(ids: string[]) {
    if (ids.length === 0) return
    const gone = new Set(ids)
    setRequests((prev) => prev.filter((row) => !gone.has(row.id)))
    setRowSelection((prev) => {
      const next = { ...prev }
      for (const id of ids) delete next[id]
      return next
    })
  }

  /**
   * Runs one call per request, sequentially — accept creates a Task each time,
   * and both actions share an hourly rate limit, so there's no batch endpoint
   * to lean on. A 429 stops the run: every remaining call would fail the same way.
   */
  async function respond(targets: RequestRow[], action: (requestId: string) => Promise<unknown>) {
    const ids = targets.map((t) => t.id)
    markResponding(ids, true)
    const done: string[] = []
    let failed = 0
    let firstError: string | null = null
    for (const target of targets) {
      try {
        await action(target.id)
        done.push(target.id)
      } catch (err) {
        failed++
        firstError ??= err instanceof ApiError ? err.message : "Please try again."
        if (err instanceof ApiError && err.status === 429) {
          failed = targets.length - done.length
          break
        }
      }
    }
    markResponding(ids, false)
    removeRows(done)
    // Refreshes the sidebar's pending-request badge.
    if (done.length > 0) notifyClientRequestsChanged()
    // A failure usually means the inbox is stale (already accepted elsewhere, removed) — resync.
    if (failed > 0) reload()
    return { done: done.length, failed, firstError }
  }

  async function acceptRequests(targets: RequestRow[]) {
    if (!workspaceId || targets.length === 0) return
    const { done, failed, firstError } = await respond(targets, (id) =>
      acceptClientRequest(workspaceId, id)
    )
    if (done > 0) {
      toast.add({
        type: "success",
        title: done === 1 ? "Request accepted" : `${done} requests accepted`,
        description:
          targets.length === 1
            ? `"${targets[0].title}" is in Global View, waiting to be assigned.`
            : "The new tasks are in Global View, waiting to be assigned.",
      })
    }
    if (failed > 0) {
      toast.add({
        type: "error",
        title: failed === 1 ? "Couldn't accept a request" : `Couldn't accept ${failed} requests`,
        description: firstError ?? undefined,
      })
    }
  }

  async function confirmDecline(note: string) {
    if (!workspaceId || !declineTargets) return
    const targets = declineTargets
    const trimmed = note.trim()
    const { done, failed, firstError } = await respond(targets, (id) =>
      rejectClientRequest(workspaceId, id, trimmed ? { note: trimmed } : {})
    )
    setDeclineTargets(null)
    if (done > 0) {
      toast.add({ type: "info", title: done === 1 ? "Request declined" : `${done} requests declined` })
    }
    if (failed > 0) {
      toast.add({
        type: "error",
        title: failed === 1 ? "Couldn't decline a request" : `Couldn't decline ${failed} requests`,
        description: firstError ?? undefined,
      })
    }
  }

  const columns = useMemo<ColumnDef<DataGridFeatures, RequestRow>[]>(
    () => [
      {
        id: "select",
        header: () => <DataGridTableRowSelectAll />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, RequestRow> }) => (
          <DataGridTableRowSelect row={row} />
        ),
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        size: 28,
        meta: { skeleton: <Skeleton className="size-4 rounded-sm" /> },
      },
      {
        accessorKey: "title",
        id: "title",
        header: ({ column }) => <DataGridColumnHeader title="Request" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, RequestRow> }) => (
          <div className="flex min-w-0 flex-col">
            <span className="truncate font-medium text-foreground" title={row.original.title}>
              {row.original.title}
            </span>
            {row.original.videoList && (
              <span className="truncate text-sm text-muted-foreground" title={row.original.videoList}>
                {row.original.videoList}
              </span>
            )}
          </div>
        ),
        // autoSize grows this column into any free width; a smaller base keeps the row actions on screen at
        // laptop widths (at 300 the grid ran ~60px past a 1440px window and clipped Accept).
        size: 200,
        enableHiding: false,
        meta: {
          autoSize: true,
          skeleton: (
            <div className="flex flex-col gap-1">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-4 w-28" />
            </div>
          ),
        },
      },
      {
        accessorFn: (row) => clientLabel(row),
        id: "client",
        header: ({ column }) => <DataGridColumnHeader title="Client" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, RequestRow> }) => (
          <div className="flex items-center gap-2.5">
            <Avatar size="sm">
              <AvatarFallback>{getInitials(clientLabel(row.original))}</AvatarFallback>
            </Avatar>
            <div className="flex min-w-0 flex-col">
              <span
                className={cn(
                  "truncate",
                  row.original.clientName ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {clientLabel(row.original)}
              </span>
              {row.original.parentClientName && (
                <span className="truncate text-xs text-muted-foreground">
                  {row.original.parentClientName}
                </span>
              )}
            </div>
          </div>
        ),
        size: 160,
        meta: {
          skeleton: (
            <div className="flex items-center gap-2.5">
              <Skeleton className="size-6 rounded-full" />
              <Skeleton className="h-4 w-24" />
            </div>
          ),
        },
      },
      {
        accessorFn: (row) => row.desiredType ?? "",
        id: "type",
        header: ({ column }) => <DataGridColumnHeader title="Type" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, RequestRow> }) =>
          row.original.desiredType ? (
            <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-foreground">
              {row.original.desiredType}
            </span>
          ) : (
            <span className="text-muted-foreground">&mdash;</span>
          ),
        size: 120,
        meta: { skeleton: <Skeleton className="h-6 w-20 rounded-full" /> },
      },
      {
        // Undated requests sort after every dated one.
        accessorFn: (row) =>
          deadlineTime(desiredDeadlineFields(row)) ?? Number.MAX_SAFE_INTEGER,
        id: "desiredDeadline",
        header: ({ column }) => <DataGridColumnHeader title="Desired deadline" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, RequestRow> }) => (
          <DeadlineCell request={row.original} />
        ),
        size: 140,
        meta: { skeleton: <Skeleton className="h-4 w-24" /> },
      },
      {
        accessorFn: (row) => new Date(row.createdAt).getTime(),
        id: "createdAt",
        header: ({ column }) => <DataGridColumnHeader title="Submitted" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, RequestRow> }) => (
          <span className="text-muted-foreground">{formatDateLabel(row.original.createdAt)}</span>
        ),
        size: 120,
        meta: { skeleton: <Skeleton className="h-4 w-20" /> },
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }: { row: TableRow<DataGridFeatures, RequestRow> }) => (
          <RequestActions
            row={row.original}
            busy={respondingIds.has(row.original.id)}
            canDecline={view === "pending"}
            onAccept={(r) => acceptRequests([r])}
            onDecline={(r) => setDeclineTargets([r])}
          />
        ),
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        size: 190,
        meta: { skeleton: <Skeleton className="h-7 w-40 rounded-md" /> },
      },
    ],
    // Handlers only close over workspaceId and stable setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [respondingIds, workspaceId, view]
  )

  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: filteredRows,
    pageCount: Math.max(1, Math.ceil(filteredRows.length / pagination.pageSize)),
    getRowId: (row: RequestRow) => row.id,
    state: { pagination: visiblePagination, sorting, rowSelection },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
  })

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError)
    return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  if (!loading && !error && rows.length === 0) {
    return (
      <div className="flex items-center justify-center p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <CardTitle>Task Requests</CardTitle>
                <HelpTip topic="Task Requests" content="Review the tasks your clients ask for." />
              </div>
              <InboxViewTabs view={view} onChange={changeView} />
            </div>
          </CardHeader>
          <CardContent>
            <Empty>
              <EmptyHeader>
                <EmptyMedia>
                  <EmptyTaskRequestsIllustration className="h-40 w-auto max-w-[16rem]" />
                </EmptyMedia>
                <EmptyTitle>{view === "declined" ? "No declined requests" : "No pending requests"}</EmptyTitle>
                <EmptyDescription>
                  {view === "declined"
                    ? "Requests you decline show up here, and you can still accept them."
                    : "When a client submits a request from their share link, it shows up here."}
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Link href="/dashboard/clients" className={buttonVariants({ variant: "outline" })}>
                  <Building2 />
                  Manage client share links
                </Link>
              </EmptyContent>
            </Empty>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <h1 className="font-heading text-2xl font-semibold text-foreground">Task Requests</h1>
          <HelpTip
            topic="Task Requests"
            content="Requests your clients sent through their share links. Accepting one creates an unassigned task in Global View."
          />
        </div>
        {!loading && (
          <Badge variant="secondary" className="rounded-full px-2.5 py-1">
            {rows.length} {view === "declined" ? "declined" : "pending"}
          </Badge>
        )}
        <div className="ml-auto">
          <InboxViewTabs view={view} onChange={changeView} />
        </div>
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      <DataGrid
        table={table}
        recordCount={filteredRows.length}
        isLoading={loading}
        emptyMessage={
          rows.length === 0 && view === "declined" ? "No declined requests." : "No requests match your search."
        }
        onRowClick={(row) => setOpenRequestId(row.id)}
        tableLayout={{
          columnsPinnable: false,
          columnsResizable: true,
          columnsMovable: false,
          columnsVisibility: false,
          rowBorder: true,
        }}
      >
        <Frame stacked dense>
          <FrameHeader className="flex flex-row flex-wrap items-center gap-3">
            <InputGroup className="bg-background h-8 w-56">
              <InputGroupAddon align="inline-start">
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                placeholder="Search requests..."
                value={query}
                onChange={(e) => updateQuery(e.target.value)}
              />
              {query.length > 0 && (
                <InputGroupAddon align="inline-end">
                  <InputGroupButton aria-label="Clear search" title="Clear" onClick={() => updateQuery("")}>
                    <XIcon />
                  </InputGroupButton>
                </InputGroupAddon>
              )}
            </InputGroup>
            <Filters
              fields={filterFields}
              query={filterQuery}
              onQueryChange={updateFilterQuery}
              showClear
            />

            {selectedRows.length > 0 && (
              <div className="ml-auto flex items-center gap-2">
                <span className="text-sm text-muted-foreground">{selectedRows.length} selected</span>
                {view === "pending" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={bulkBusy}
                    onClick={() => setDeclineTargets(selectedRows)}
                    className={cn("gap-1", DECLINE_TONE)}
                  >
                    <X aria-hidden="true" />
                    Decline selected
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={bulkBusy}
                  onClick={() => acceptRequests(selectedRows)}
                  className={cn("gap-1", ACCEPT_TONE)}
                >
                  <Check aria-hidden="true" />
                  Accept selected
                </Button>
              </div>
            )}
          </FrameHeader>

          <FramePanel className="border-t border-border p-0">
            <DataGridScrollArea>
              <DataGridTable />
            </DataGridScrollArea>
          </FramePanel>

          <FrameFooter className="border-t border-border py-2">
            <DataGridPagination sizes={[10, 25, 50]} />
          </FrameFooter>
        </Frame>
      </DataGrid>

      <DeclineRequestsDialog
        targets={declineTargets}
        submitting={declineSubmitting}
        onClose={() => setDeclineTargets(null)}
        onConfirm={confirmDecline}
      />

      <TaskRequestDetailSheet
        workspaceId={workspaceId}
        request={openRequest}
        clientName={openRequest ? clientLabel(openRequest) : ""}
        parentClientName={openRequest?.parentClientName ?? null}
        busy={openRequest ? respondingIds.has(openRequest.id) : false}
        canDecline={view === "pending"}
        onOpenChange={(open) => !open && setOpenRequestId(null)}
        onAccept={() => openRequest && acceptRequests([openRequest])}
        onDecline={() => openRequest && setDeclineTargets([openRequest])}
      />
    </div>
  )
}
