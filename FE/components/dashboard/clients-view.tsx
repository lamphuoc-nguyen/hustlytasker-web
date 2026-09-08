"use client"

import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react"
import {
  useTable,
  type ColumnDef,
  type ExpandedState,
  type PaginationState,
  type Row as TableRow,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table"
import { arrayMove } from "@dnd-kit/sortable"
import {
  ArrowUpToLine,
  Box,
  Building2,
  EllipsisVerticalIcon,
  Eye,
  Plus,
  RotateCcw,
  SearchIcon,
  Trash2,
  UserPlus,
  XIcon,
} from "lucide-react"

import { cn, getInitials } from "@/lib/utils"
import { USD_FORMATTER } from "@/lib/format-money"
import { formatDateLabel } from "@/lib/format-invitation"
import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import {
  ApiError,
  createClient,
  deleteClient,
  getClients,
  getTrashedClients,
  moveClient,
  permanentlyDeleteClient,
  reorderClients,
  restoreClient,
  swapClientWithParent,
} from "@/lib/api"
import type { ClientResponse, ClientTier, ClientTrashResponse } from "@/lib/api"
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
  DataGridTableRowExpand,
  DataGridTableRowSelect,
  DataGridTableRowSelectAll,
} from "@/components/reui/data-grid/data-grid-table"
import { Frame, FrameFooter, FrameHeader, FramePanel } from "@/components/reui/frame"
import { Badge } from "@/components/reui/badge"
import { Filters } from "@/components/reui/filters/filters"
import { createFilterQuery, flattenFilterRules } from "@/components/reui/filters/filters-query"
import type { FilterField, FilterOption, FilterQuery } from "@/components/reui/filters/filters-types"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FormAlert } from "@/components/ui/form-alert"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import { toast } from "@/components/ui/toast"
import { NoProfile, NoWorkspace, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import ClientDetailSheet from "@/components/dashboard/client-detail-sheet"
import TaskDetailModal from "@/components/dashboard/task-detail-modal"

/** A row fed to the grid: a top-level client, or one of its sub-clients
 * normalized to the same shape (via `getSubRows`) so TanStack's row-expanding
 * feature can flatten them into one tree. Only one level deep — that's the
 * limit `getClients` returns from the backend. */
interface ClientTableRow {
  id: string
  clientId: number
  parentId: number | null
  name: string
  tier: ClientTier
  inputQuality: number
  paymentRating: number
  depositBalance: number
  isSubBrand: boolean
  subRows?: ClientTableRow[]
}

function toTableRow(client: ClientResponse, isSubBrand: boolean): ClientTableRow {
  return {
    id: String(client.id),
    clientId: client.id,
    parentId: client.parentId,
    name: client.name,
    tier: client.tier,
    inputQuality: client.inputQuality,
    paymentRating: client.paymentRating,
    depositBalance: client.depositBalance,
    isSubBrand,
    subRows: isSubBrand
      ? undefined
      : (client.subsidiaries ?? []).map((sub) => toTableRow(sub, true)),
  }
}

/**
 * Drag-and-drop payload carried over native HTML5 DnD (not dnd-kit) between
 * two client rows — same reasoning as `EXTERNAL_TASK_DRAG_TYPE` in
 * lib/kanban-drop.ts: this is a plain drag between two `<tr>`s in the same
 * table, not a sortable-list drag dnd-kit's context model is built for.
 * `root` dropped on `root` reorders; `subclient` dropped on `root` reparents.
 */
const CLIENT_DRAG_MIME = "application/x-hustlytasker-client"

type ClientDragPayload =
  | { kind: "root"; clientId: number }
  | { kind: "subclient"; clientId: number; currentParentId: number | null }

/**
 * Carries `draggingId`/`dragOverRootId` straight to `DraggableCell` instead
 * of through `columns`'s cell-render closures. Threading them through
 * `columns` forced its `useMemo` to recompute on every drag-state change —
 * a brand new `columns` array reference on every `dragover`, mid-drag — and
 * that churn was disrupting the in-flight native drag session (observed as:
 * first attempt "does nothing" / row stays stuck dim, second attempt on the
 * same now-already-set state works cleanly). Context lets only the handful
 * of `DraggableCell`s that actually care re-render, leaving `columns` (and
 * the table structure TanStack derives from it) untouched while dragging.
 */
const DragStateContext = createContext<{
  draggingId: string | null
  dragOverRootId: number | null
}>({ draggingId: null, dragOverRootId: null })

// Exported so other client-facing views (e.g. client-detail-sheet.tsx) can
// render the exact same avatar/tier styling instead of drifting out of sync.
export const AVATAR_PALETTE = [
  "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  "bg-rose-500/15 text-rose-600 dark:text-rose-400",
  "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400",
]

export function avatarStyle(id: number) {
  return AVATAR_PALETTE[Math.abs(id) % AVATAR_PALETTE.length]
}

const TIER_ORDER: ClientTier[] = ["DIAMOND", "GOLD", "SILVER", "standard", "WARNING"]

export const tierLabels: Record<ClientTier, string> = {
  DIAMOND: "Diamond",
  GOLD: "Gold",
  SILVER: "Silver",
  WARNING: "Warning",
  standard: "Standard",
}

export const tierStyles: Record<ClientTier, string> = {
  DIAMOND: "border-cyan-500/25 bg-cyan-500/10 text-cyan-600 dark:border-cyan-400/25 dark:bg-cyan-400/15 dark:text-cyan-300",
  GOLD: "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:border-amber-400/25 dark:bg-amber-400/15 dark:text-amber-300",
  SILVER: "border-slate-400/30 bg-slate-400/10 text-slate-600 dark:border-slate-300/25 dark:bg-slate-300/15 dark:text-slate-300",
  standard: "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/15 dark:text-emerald-400",
  // `destructive` isn't actually red in this theme's light mode (see globals.css — it's a
  // near-black token there, only red in dark mode), so a literal red is used here directly
  // rather than the semantic token, to make WARNING unambiguously red in both modes.
  WARNING: "border-red-500/25 bg-red-500/10 text-red-600 dark:border-red-400/25 dark:bg-red-400/15 dark:text-red-400",
}

export function TierBadge({ tier }: { tier: ClientTier }) {
  return (
    <Badge variant="outline" className={cn("px-2 py-0.5", tierStyles[tier])}>
      {tierLabels[tier]}
    </Badge>
  )
}

const tierFilterOptions: FilterOption[] = TIER_ORDER.map((tier) => ({
  value: tier,
  label: tierLabels[tier],
}))

const clientFilterFields: FilterField[] = [
  {
    id: "tier",
    label: "Tier",
    type: "multiselect",
    defaultOperator: "is_any_of",
    options: tierFilterOptions,
    searchable: false,
    renderValue: ({ options }) => {
      if (options.length === 0) return <>any tier</>
      return (
        <span className="flex items-center gap-2">
          {options.map((option) => (
            <Badge
              key={option.value}
              variant="outline"
              className={cn("px-2 py-0.5", tierStyles[option.value as ClientTier])}
            >
              {option.label}
            </Badge>
          ))}
        </span>
      )
    },
    icon: <Building2 />,
  },
]

function ClientNameCell({
  row,
  client,
  onViewDetails,
}: {
  row: TableRow<DataGridFeatures, ClientTableRow>
  client: ClientTableRow
  onViewDetails: (clientId: number) => void
}) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      <DataGridTableRowExpand row={row} indent={32} />
      <span
        className={cn(
          "flex shrink-0 items-center justify-center rounded-full font-semibold",
          client.isSubBrand ? "size-6 text-[11px]" : "size-8 text-xs",
          avatarStyle(client.clientId)
        )}
      >
        {client.name.slice(0, 1).toUpperCase()}
      </span>
      <button
        type="button"
        // Plain click vs. drag are distinguished natively (dragstart only
        // fires once the mouse actually moves), so this can live inside the
        // same draggable cell without fighting the row's own drag handlers.
        onClick={(e) => {
          e.stopPropagation()
          onViewDetails(client.clientId)
        }}
        className={cn(
          "min-w-0 truncate rounded-sm text-left outline-none hover:text-primary hover:underline focus-visible:ring-2 focus-visible:ring-ring/50",
          client.isSubBrand ? "text-sm text-foreground" : "font-medium text-foreground"
        )}
      >
        {client.name}
      </button>
    </div>
  )
}

/**
 * Drag handle + drop target + right-click menu, wrapped around every data
 * cell of a row (not just one column) so the whole row is grabbable/
 * droppable/right-clickable — there's no dedicated grip icon. "select"/
 * "actions" stay unwrapped: a checkbox or a dropdown trigger inside a
 * `draggable` region is fussy to click reliably.
 */
function DraggableCell({
  rowId,
  clientId,
  isSubBrand,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
  onCreateSubClient,
  onPromoteToRoot,
  onCreateClient,
  children,
}: {
  rowId: string
  clientId: number
  isSubBrand: boolean
  onDragStart: (e: React.DragEvent<HTMLDivElement>) => void
  onDragEnd: () => void
  onDragOver?: (e: React.DragEvent<HTMLDivElement>) => void
  onDragLeave?: () => void
  onDrop?: (e: React.DragEvent<HTMLDivElement>) => void
  /** Root rows only. */
  onCreateSubClient?: () => void
  /** Sub-client rows only. */
  onPromoteToRoot?: () => void
  /** Every row — same "Add Client" action as the page header's button. */
  onCreateClient: () => void
  children: React.ReactNode
}) {
  const { draggingId, dragOverRootId } = useContext(DragStateContext)
  const isDragging = draggingId === rowId
  const isDropTarget = !isSubBrand && dragOverRootId === clientId
  // Guards against a click slipping through right around a drag — e.g. the
  // row's expand/collapse chevron flipping shut, or the name button popping
  // the detail sheet open, as a side effect of the SAME gesture that just
  // dragged/dropped the row. A real native drag is supposed to suppress its
  // own trailing click, but that isn't reliable enough here to depend on, so
  // this ref makes it explicit: armed for the duration of the drag plus one
  // more frame (to catch a click landing right as `dragend`/`drop` fire),
  // then released so a genuine follow-up click still works normally.
  const suppressClickRef = useRef(false)

  return (
    <ContextMenu>
      <ContextMenuTrigger
        render={
          <div
            draggable
            onDragStart={(e) => {
              suppressClickRef.current = true
              onDragStart(e)
            }}
            onDragEnd={() => {
              onDragEnd()
              requestAnimationFrame(() => {
                suppressClickRef.current = false
              })
            }}
            onDragOver={onDragOver}
            onDragLeave={onDragLeave}
            onDrop={onDrop}
            onClickCapture={(e) => {
              if (suppressClickRef.current) {
                e.preventDefault()
                e.stopPropagation()
              }
            }}
            className={cn(
              // Negates then re-applies the td's own "default"-size padding
              // (bodyCellSpacingVariants, px-3 py-2) so this div's box exactly
              // fills the cell — same trick data-grid-table.tsx's own
              // bodyCellTruncateWrapVariants uses for the cell-selection wrapper.
              "-mx-3 -my-2 flex min-w-0 cursor-grab items-center px-3 py-2 transition-colors",
              // Without this, a mousedown that starts on the cell's text content
              // (name, deposit balance, ratings) races the browser's own
              // text-selection drag against the native element drag we want —
              // and text selection wins unpredictably, making dragging feel like
              // it "just doesn't work" on some attempts but not others.
              "select-none",
              isDragging && "opacity-40",
              isDropTarget && "bg-primary/10"
            )}
          />
        }
      >
        {children}
      </ContextMenuTrigger>
      {/*
        Stops a menu item click (including a portaled item's — React bubbles
        portal events through the component tree, not the DOM tree) from
        also reaching the row's own onClick and popping the client detail
        sheet open behind the menu — same fix as the "actions" dropdown
        below uses for the identical issue.
      */}
      <div onClick={(e) => e.stopPropagation()}>
        <ContextMenuContent className="w-52">
          {!isSubBrand && onCreateSubClient && (
            <ContextMenuItem onClick={onCreateSubClient}>
              <Plus aria-hidden="true" />
              Create sub-client
            </ContextMenuItem>
          )}
          {isSubBrand && onPromoteToRoot && (
            <ContextMenuItem onClick={onPromoteToRoot}>
              <ArrowUpToLine aria-hidden="true" />
              Make this the client
            </ContextMenuItem>
          )}
          <ContextMenuSeparator />
          <ContextMenuItem onClick={onCreateClient}>
            <UserPlus aria-hidden="true" />
            Create client
          </ContextMenuItem>
        </ContextMenuContent>
      </div>
    </ContextMenu>
  )
}

/** Create-client form, controlled from the parent so it can be opened either
 * from the header button (root client) or a row's "Add sub-client" action —
 * a `DialogTrigger` nested inside a `DropdownMenuItem` closes/unmounts along
 * with the menu before the dialog can open. */
function CreateClientDialog({
  open,
  onOpenChange,
  workspaceId,
  parent,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  parent: { id: number; name: string } | null
  onCreated: (client: ClientResponse) => void
}) {
  const inputId = useId()
  const [name, setName] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) return
    setSubmitting(true)
    setError(null)
    try {
      const res = await createClient(workspaceId, {
        name: trimmed,
        parentId: parent?.id,
      })
      setName("")
      onOpenChange(false)
      onCreated(res.data)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create client.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next)
        if (!next) {
          setName("")
          setError(null)
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{parent ? `Add sub-client under ${parent.name}` : "Add client"}</DialogTitle>
          <DialogDescription>
            {parent
              ? "Create a sub-brand under this client."
              : "Create a new client profile to start tracking tasks."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={inputId}>Client name</Label>
            <input
              id={inputId}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Dawn Foods"
              className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              required
            />
          </div>
          {error && <FormAlert variant="error">{error}</FormAlert>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" className="gap-1.5" disabled={!name.trim() || submitting}>
              <Plus className="size-3.5" />
              {submitting ? "Adding..." : "Add client"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function TrashDialog({
  open,
  onOpenChange,
  workspaceId,
  onRestored,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  onRestored: () => void
}) {
  const [items, setItems] = useState<ClientTrashResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)

  useEffect(() => {
    if (!open) return
    let cancelled = false
    async function run() {
      setLoading(true)
      setError(null)
      try {
        const res = await getTrashedClients(workspaceId)
        if (cancelled) return
        setItems(res.data)
      } catch (err) {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : "Failed to load trash.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [open, workspaceId])

  async function handleRestore(item: ClientTrashResponse) {
    setBusyId(item.id)
    try {
      const res = await restoreClient(workspaceId, item.id)
      setItems((prev) => prev.filter((c) => !res.data.restoredIds.includes(c.id)))
      if (res.data.skipped.length > 0) {
        toast.add({
          type: "info",
          title: `"${item.name}" restored`,
          description: `${res.data.skipped.length} sub-client(s) stayed in trash (name conflict).`,
        })
      } else {
        toast.add({ type: "success", title: `"${item.name}" restored` })
      }
      onRestored()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't restore client",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setBusyId(null)
    }
  }

  async function handlePermanentDelete(item: ClientTrashResponse) {
    setBusyId(item.id)
    try {
      await permanentlyDeleteClient(workspaceId, item.id)
      setItems((prev) => prev.filter((c) => c.id !== item.id))
      toast.add({ type: "success", title: `"${item.name}" permanently deleted` })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't permanently delete client",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Client trash</DialogTitle>
          <DialogDescription>
            Soft-deleted clients. Restore within 30 days, or delete permanently.
          </DialogDescription>
        </DialogHeader>
        {error && <FormAlert variant="error">{error}</FormAlert>}
        <Card className="overflow-hidden p-0">
          {loading ? (
            <p className="px-5 py-8 text-center text-sm text-muted-foreground">Loading trash...</p>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-5 py-10 text-center">
              <Box className="size-6 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">Nothing in trash.</p>
            </div>
          ) : (
            <div className="flex max-h-80 flex-col divide-y divide-border overflow-y-auto">
              {items.map((item) => (
                <div key={item.id} className="flex items-center gap-3 px-5 py-3.5">
                  <Avatar className="size-9 rounded-lg">
                    <AvatarFallback className="rounded-lg">{getInitials(item.name)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-foreground">{item.name}</p>
                    <p className="text-xs text-muted-foreground">
                      Deleted {formatDateLabel(item.deletedAt)}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0 gap-1.5"
                    disabled={busyId === item.id}
                    onClick={() => handleRestore(item)}
                  >
                    <RotateCcw className="size-3.5" />
                    Restore
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0 gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    disabled={busyId === item.id}
                    onClick={() => handlePermanentDelete(item)}
                  >
                    <Trash2 className="size-3.5" />
                    Delete
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Card>
      </DialogContent>
    </Dialog>
  )
}

export default function ClientsView() {
  const {
    profile,
    workspaceId,
    workspaceRole,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)

  const [clients, setClients] = useState<ClientResponse[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)
  const reloadClients = useCallback(() => setReloadToken((t) => t + 1), [])

  const [query, setQuery] = useState("")
  const [filterQuery, setFilterQuery] = useState<FilterQuery>(() => createFilterQuery([]))
  const [expanded, setExpanded] = useState<ExpandedState>({})
  const [sorting, setSorting] = useState<SortingState>([])
  const [pagination, setPagination] = useState<PaginationState>({ pageIndex: 0, pageSize: 10 })
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({})

  const [createOpen, setCreateOpen] = useState(false)
  const [createParent, setCreateParent] = useState<{ id: number; name: string } | null>(null)
  const [trashOpen, setTrashOpen] = useState(false)
  const [selectedClient, setSelectedClient] = useState<ClientResponse | null>(null)
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)

  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [dragOverRootId, setDragOverRootId] = useState<number | null>(null)
  // Root-reorder needs the CURRENT root order at drop time — a ref sidesteps
  // stale-closure issues without forcing `columns` to recompute on every
  // `clients` change (its memo intentionally only depends on `workspaceId`).
  const clientsRef = useRef<ClientResponse[]>(clients)
  useEffect(() => {
    clientsRef.current = clients
  }, [clients])

  useEffect(() => {
    let cancelled = false
    async function run() {
      if (!workspaceId) {
        if (!cancelled && !workspaceLoading) setLoading(false)
        return
      }
      setLoading(true)
      setError(null)
      try {
        const res = await getClients(workspaceId)
        if (cancelled) return
        setClients(res.data)
      } catch (err) {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : "Failed to load clients.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [workspaceId, workspaceLoading, reloadToken])

  const tableRows = useMemo(() => clients.map((c) => toTableRow(c, false)), [clients])

  const selectedTiers = useMemo(() => {
    const rule = flattenFilterRules(filterQuery).find((r) => r.path[0] === "tier")
    return (rule?.value as ClientTier[] | undefined) ?? []
  }, [filterQuery])

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase()
    return tableRows.filter((c) => {
      const matchesSearch = !q || c.name.toLowerCase().includes(q)
      const matchesTier = selectedTiers.length === 0 || selectedTiers.includes(c.tier)
      return matchesSearch && matchesTier
    })
  }, [tableRows, query, selectedTiers])

  function updateQuery(next: string) {
    setQuery(next)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  function updateFilterQuery(next: FilterQuery) {
    setFilterQuery(next)
    setPagination((prev) => ({ ...prev, pageIndex: 0 }))
  }

  const selectedIds = useMemo(() => Object.keys(rowSelection), [rowSelection])

  function clearSelection() {
    setRowSelection({})
  }

  async function removeClient(clientId: number) {
    if (!workspaceId) return
    try {
      await deleteClient(workspaceId, clientId)
      reloadClients()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete client",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    }
    setRowSelection((prev) => {
      const next = { ...prev }
      delete next[String(clientId)]
      return next
    })
  }

  async function removeSelected() {
    if (!workspaceId) return
    const targets = selectedIds.map(Number)
    try {
      await Promise.all(targets.map((id) => deleteClient(workspaceId, id)))
      reloadClients()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete some clients",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    }
    clearSelection()
  }

  function openAddSubClient(row: ClientTableRow) {
    setCreateParent({ id: row.clientId, name: row.name })
    setCreateOpen(true)
  }

  // Reads `clientsRef` (not `clients` directly) so it stays correct even
  // though `columns` — where this gets threaded down to `ClientNameCell` —
  // is memoized on `[workspaceId]` only and never recreated when `clients`
  // updates; a plain closure over `clients` would freeze at whatever it was
  // (empty, pre-load) the first time `columns` ran. Same reasoning as
  // `clientsRef`'s other use in `handleRootDrop` above.
  function openClientDetail(clientId: number) {
    for (const root of clientsRef.current) {
      if (root.id === clientId) {
        setSelectedClient(root)
        return
      }
      const sub = root.subsidiaries?.find((s) => s.id === clientId)
      if (sub) {
        setSelectedClient(sub)
        return
      }
    }
    setSelectedClient(null)
  }

  function openAddClient() {
    setCreateParent(null)
    setCreateOpen(true)
  }

  /** Context-menu "make this the client" on a sub-client row — promotes it to a root client. */
  async function promoteToRoot(client: ClientTableRow) {
    if (!workspaceId) return
    try {
      await moveClient(workspaceId, client.clientId, { parentId: null })
      toast.add({ type: "success", title: `"${client.name}" is now its own client` })
      reloadClients()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't promote client",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    }
  }

  function handleDragStart(client: ClientTableRow, e: React.DragEvent<HTMLDivElement>) {
    const payload: ClientDragPayload = client.isSubBrand
      ? { kind: "subclient", clientId: client.clientId, currentParentId: client.parentId }
      : { kind: "root", clientId: client.clientId }
    e.dataTransfer.setData(CLIENT_DRAG_MIME, JSON.stringify(payload))
    e.dataTransfer.effectAllowed = "move"
    setDraggingId(client.id)
  }

  function handleDragEnd() {
    setDraggingId(null)
    setDragOverRootId(null)
  }

  function handleRootDragOver(rootClientId: number, e: React.DragEvent<HTMLDivElement>) {
    if (!e.dataTransfer.types.includes(CLIENT_DRAG_MIME)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = "move"
    setDragOverRootId(rootClientId)
  }

  function handleRootDragLeave(rootClientId: number) {
    setDragOverRootId((prev) => (prev === rootClientId ? null : prev))
  }

  async function handleRootDrop(targetRootId: number, e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragOverRootId(null)
    // Clear here rather than trust the native `dragend` alone: the root-reorder
    // branch below reorders `clients` synchronously, which relocates the
    // dragged row's DOM node in the same tick. Browsers can lose track of an
    // in-flight drag when its source node moves before the drag sequence
    // finishes, so `dragend` can silently never fire — leaving `draggingId`
    // stuck and the row permanently dimmed. A `drop` is a definitive "this
    // drag is over" signal on its own; no need to wait on dragend for it.
    setDraggingId(null)
    if (!workspaceId) return

    let payload: ClientDragPayload
    try {
      payload = JSON.parse(e.dataTransfer.getData(CLIENT_DRAG_MIME))
    } catch {
      return
    }

    if (payload.kind === "root") {
      if (payload.clientId === targetRootId) return
      const ids = clientsRef.current.map((c) => c.id)
      const from = ids.indexOf(payload.clientId)
      const to = ids.indexOf(targetRootId)
      if (from === -1 || to === -1) return
      const nextIds = arrayMove(ids, from, to)

      // Optimistic: the row jumps immediately instead of waiting on the round trip.
      const byId = new Map(clientsRef.current.map((c) => [c.id, c]))
      setClients(nextIds.map((id) => byId.get(id)!))
      try {
        const res = await reorderClients(workspaceId, { orderedIds: nextIds })
        setClients(res.data)
      } catch (err) {
        toast.add({
          type: "error",
          title: "Couldn't reorder clients",
          description: err instanceof ApiError ? err.message : "Please try again.",
        })
        reloadClients()
      }
      return
    }

    if (payload.currentParentId === targetRootId) {
      // Dropped a sub-client onto its own current parent — swap them instead
      // of a no-op: the sub-client becomes the root, the old parent becomes
      // its sub-client. Only valid when that parent has no OTHER children
      // (the server rejects it otherwise — their other kids would become
      // grandchildren, deeper than the one level this tree supports).
      try {
        await swapClientWithParent(workspaceId, payload.clientId)
        toast.add({ type: "success", title: "Clients swapped" })
        reloadClients()
      } catch (err) {
        toast.add({
          type: "error",
          title: "Couldn't swap clients",
          description: err instanceof ApiError ? err.message : "Please try again.",
        })
      }
      return
    }
    try {
      await moveClient(workspaceId, payload.clientId, { parentId: targetRootId })
      toast.add({ type: "success", title: "Client moved" })
      reloadClients()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't move client",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    }
  }

  /** Shared drag/drop props for every data cell of a row — see `DraggableCell`. */
  function dragPropsFor(client: ClientTableRow) {
    return {
      rowId: client.id,
      clientId: client.clientId,
      isSubBrand: client.isSubBrand,
      onDragStart: (e: React.DragEvent<HTMLDivElement>) => handleDragStart(client, e),
      onDragEnd: handleDragEnd,
      onDragOver: client.isSubBrand
        ? undefined
        : (e: React.DragEvent<HTMLDivElement>) => handleRootDragOver(client.clientId, e),
      onDragLeave: client.isSubBrand ? undefined : () => handleRootDragLeave(client.clientId),
      onDrop: client.isSubBrand
        ? undefined
        : (e: React.DragEvent<HTMLDivElement>) => handleRootDrop(client.clientId, e),
      onCreateSubClient: client.isSubBrand ? undefined : () => openAddSubClient(client),
      onPromoteToRoot: client.isSubBrand ? () => promoteToRoot(client) : undefined,
      onCreateClient: openAddClient,
    }
  }

  const columns = useMemo<ColumnDef<DataGridFeatures, ClientTableRow>[]>(
    () => [
      {
        id: "select",
        header: () => <DataGridTableRowSelectAll />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) =>
          row.original.isSubBrand ? null : <DataGridTableRowSelect row={row} />,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        size: 28,
      },
      {
        accessorKey: "name",
        id: "name",
        header: ({ column }) => <DataGridColumnHeader title="Client" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) => {
          const client = row.original
          return (
            <DraggableCell {...dragPropsFor(client)}>
              <ClientNameCell row={row} client={client} onViewDetails={openClientDetail} />
            </DraggableCell>
          )
        },
        size: 280,
        enableHiding: false,
        meta: { autoSize: true },
      },
      {
        accessorKey: "tier",
        id: "tier",
        header: ({ column }) => <DataGridColumnHeader title="Tier" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) => (
          <DraggableCell {...dragPropsFor(row.original)}>
            <TierBadge tier={row.original.tier} />
          </DraggableCell>
        ),
        size: 120,
      },
      {
        accessorKey: "depositBalance",
        id: "depositBalance",
        header: ({ column }) => <DataGridColumnHeader title="Deposit balance" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) => (
          <DraggableCell {...dragPropsFor(row.original)}>
            <span className="font-semibold text-foreground">
              {USD_FORMATTER.format(row.original.depositBalance)}
            </span>
          </DraggableCell>
        ),
        size: 160,
      },
      {
        accessorKey: "paymentRating",
        id: "paymentRating",
        header: ({ column }) => <DataGridColumnHeader title="Payment rating" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) => (
          <DraggableCell {...dragPropsFor(row.original)}>
            <span className="text-foreground">{row.original.paymentRating}/5</span>
          </DraggableCell>
        ),
        size: 140,
      },
      {
        accessorKey: "inputQuality",
        id: "inputQuality",
        header: ({ column }) => <DataGridColumnHeader title="Input quality" column={column} />,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) => (
          <DraggableCell {...dragPropsFor(row.original)}>
            <span className="text-foreground">{row.original.inputQuality}/5</span>
          </DraggableCell>
        ),
        size: 130,
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }: { row: TableRow<DataGridFeatures, ClientTableRow> }) =>
          row.original.isSubBrand ? null : (
            // Stops a menu click (including a portaled item's — React bubbles
            // portal events through the component tree, not the DOM tree)
            // from also reaching the row's own onClick and popping the
            // details sheet open behind the menu.
            <div onClick={(e) => e.stopPropagation()}>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={<Button variant="outline" size="icon" aria-label={`Actions for ${row.original.name}`} />}
                >
                  <EllipsisVerticalIcon aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onClick={() => openClientDetail(row.original.clientId)}>
                    <Eye aria-hidden="true" />
                    View details
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => openAddSubClient(row.original)}>
                    <Plus aria-hidden="true" />
                    Add sub-client
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => removeClient(row.original.clientId)}
                  >
                    <Trash2 aria-hidden="true" />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ),
        enableHiding: false,
        enableResizing: false,
        size: 90,
      },
    ],
    // `draggingId`/`dragOverRootId` are deliberately NOT here — see
    // `DragStateContext`'s javadoc-style comment above for why threading
    // them through here caused a bug.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workspaceId]
  )

  // Memoized so the Provider's value only changes identity when the drag
  // state actually changes, not on every unrelated render of this component.
  const dragContextValue = useMemo(
    () => ({ draggingId, dragOverRootId }),
    [draggingId, dragOverRootId]
  )

  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: filteredRows,
    pageCount: Math.max(1, Math.ceil(filteredRows.length / pagination.pageSize)),
    getRowId: (row: ClientTableRow) => row.id,
    getSubRows: (row: ClientTableRow) => row.subRows,
    state: { pagination, sorting, rowSelection, expanded },
    onPaginationChange: setPagination,
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    onExpandedChange: setExpanded,
  })

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!profile) return <NoProfile />
  if (!workspaceId) return <NoWorkspace profileName={profile.name} />

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-semibold text-foreground">
              Client Management
            </h1>
            <Badge variant="secondary" className="rounded-full px-2.5 py-1">
              {clients.length} Clients
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage Partners, Sub-brands &amp; Performance
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            className="w-32 gap-1.5 text-red-600 dark:text-red-400"
            onClick={() => setTrashOpen(true)}
          >
            <Trash2 className="size-4" />
            Trash
          </Button>
          <Button className="w-32 gap-1.5" onClick={openAddClient}>
            <Plus className="size-4" />
            Add Client
          </Button>
        </div>
      </div>

      {error && <FormAlert variant="error">{error}</FormAlert>}

      <DragStateContext.Provider value={dragContextValue}>
        <DataGrid
          table={table}
          recordCount={filteredRows.length}
          isLoading={loading}
          onRowClick={(row) => openClientDetail(row.clientId)}
          emptyMessage={clients.length === 0 ? "No clients yet. Add your first client." : "No matching clients found."}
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
                  placeholder="Search clients..."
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
                fields={clientFilterFields}
                query={filterQuery}
                onQueryChange={updateFilterQuery}
                showClear
              />
            </FrameHeader>

            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/30 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-foreground">
                    {selectedIds.length} {selectedIds.length === 1 ? "client" : "clients"} selected
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Move the selected clients to trash. They can be restored within 30 days.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={removeSelected}
                  >
                    <Trash2 className="size-3.5" />
                    Delete
                  </Button>
                  <Button variant="ghost" size="sm" onClick={clearSelection}>
                    Clear
                  </Button>
                </div>
              </div>
            )}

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
      </DragStateContext.Provider>

      <CreateClientDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        workspaceId={workspaceId}
        parent={createParent}
        onCreated={reloadClients}
      />
      <TrashDialog
        open={trashOpen}
        onOpenChange={setTrashOpen}
        workspaceId={workspaceId}
        onRestored={reloadClients}
      />
      <ClientDetailSheet
        client={selectedClient}
        onOpenChange={(open) => !open && setSelectedClient(null)}
        workspaceId={workspaceId}
        onOpenTask={setSelectedTaskId}
        onRenamed={(updated) => {
          setSelectedClient(updated)
          reloadClients()
        }}
      />
      <TaskDetailModal
        taskId={selectedTaskId}
        onOpenChange={(open) => !open && setSelectedTaskId(null)}
        members={members}
        isWorkspaceAdmin={isWorkspaceAdmin}
      />
    </div>
  )
}
