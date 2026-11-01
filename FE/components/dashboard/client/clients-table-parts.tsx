"use client"

/** The Clients table's own pieces: the row shape the grid is fed, the drag payload a row
 *  carries, the two cells that know about dragging, and the trash dialog. ClientsView keeps
 *  the data and the handlers; these render them. */
import { createContext, useContext, useRef } from "react"
import { ArrowUpToLine, Building2, Plus, UserPlus } from "lucide-react"

import { cn } from "@/lib/utils"
import type { Row as TableRow } from "@tanstack/react-table"
import type { DataGridFeatures } from "@/components/reui/data-grid/data-grid"
import { DataGridTableRowExpand } from "@/components/reui/data-grid/data-grid-table"
import { avatarStyle, tierLabels, tierStyles } from "@/components/dashboard/client-tier"
import type { ClientResponse, ClientTier } from "@/lib/api"
import type { FilterField, FilterOption } from "@/components/reui/filters/filters-types"
import ClientTrashList from "@/components/dashboard/client-trash-list"
import { Badge } from "@/components/reui/badge"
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

/** A row fed to the grid: a top-level client, or one of its sub-clients
 * normalized to the same shape (via `getSubRows`) so TanStack's row-expanding
 * feature can flatten them into one tree. Only one level deep — that's the
 * limit `getClients` returns from the backend. */
export interface ClientTableRow {
  id: string
  clientId: number
  parentId: number | null
  name: string
  tier: ClientTier
  inputQuality: number
  paymentRating: number
  depositBalance: number | null
  revenueUSD: number | null
  openRevenueUSD: number | null
  isSubBrand: boolean
  /** The ready-made example brand (the project tree marks it too). */
  sample?: boolean
  subRows?: ClientTableRow[]
}

export function toTableRow(client: ClientResponse, isSubBrand: boolean): ClientTableRow {
  return {
    id: String(client.id),
    clientId: client.id,
    parentId: client.parentId,
    name: client.name,
    tier: client.tier,
    inputQuality: client.inputQuality,
    paymentRating: client.paymentRating,
    depositBalance: client.depositBalance,
    revenueUSD: client.revenueUSD ?? null,
    openRevenueUSD: client.openRevenueUSD ?? null,
    isSubBrand,
    sample: client.sample === true,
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
export const CLIENT_DRAG_MIME = "application/x-hustlytasker-client"

export type ClientDragPayload =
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
export const DragStateContext = createContext<{
  draggingId: string | null
  dragOverRootId: number | null
}>({ draggingId: null, dragOverRootId: null })

// Exported so other client-facing views (e.g. client-detail-sheet.tsx) can
// render the exact same avatar/tier styling instead of drifting out of sync.
const TIER_ORDER: ClientTier[] = ["DIAMOND", "GOLD", "SILVER", "standard", "WARNING"]

const tierFilterOptions: FilterOption[] = TIER_ORDER.map((tier) => ({
  value: tier,
  label: tierLabels[tier],
}))

export const clientFilterFields: FilterField[] = [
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

export function ClientNameCell({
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
          client.isSubBrand ? "size-6 text-xs" : "size-8 text-xs",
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
          "min-w-0 truncate rounded-sm text-left outline-none hover:text-primary-ink hover:underline focus-visible:ring-2 focus-visible:ring-ring/50",
          client.isSubBrand ? "text-sm text-foreground" : "font-medium text-foreground"
        )}
      >
        {client.name}
      </button>
      {!client.isSubBrand && client.sample && (
        <span className="shrink-0 rounded bg-muted px-1 text-xs font-medium text-muted-foreground">Sample</span>
      )}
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
export function DraggableCell({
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
              New project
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

export function TrashDialog({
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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Client trash</DialogTitle>
          <DialogDescription>
            Soft-deleted clients. Restore within 30 days, or delete permanently.
          </DialogDescription>
        </DialogHeader>
        {open && <ClientTrashList workspaceId={workspaceId} onRestored={onRestored} />}
      </DialogContent>
    </Dialog>
  )
}
