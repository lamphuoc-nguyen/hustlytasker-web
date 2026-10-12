"use client"

import { useRef, useState } from "react"
import { Columns3, Eye, EyeOff, GripVertical, Plus, RotateCcw } from "lucide-react"

import { cn } from "@/lib/utils"
import type { ColumnLayout, ResolvedColumn } from "@/lib/hooks/use-column-layout"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

/** Dragged payload: just the column id, in a MIME of our own so a stray drop elsewhere is ignored. */
const COLUMN_DRAG_MIME = "application/x-velox-column"

/** How close together two presses on a seam have to be to mean "reset this column". */
const DOUBLE_PRESS_MS = 400
/** And how still — a press that moved was the start of a drag, not half of a double-click. */
const DOUBLE_PRESS_SLOP_PX = 5

interface DataTableHeaderProps {
  layout: ColumnLayout
  /**
   * "New column…" in the right-click menu. Left out entirely when a table has no such thing —
   * a menu item that explains why it can't work is worse than no menu item.
   */
  onAddColumn?: () => void
  /** Why "New column…" is greyed out, when it is offered but not available right now. */
  addColumnDisabledReason?: string
  /**
   * Choices to open under "New column…" instead of acting immediately — the project list picks a
   * type first. Supplying this takes precedence over `onAddColumn`.
   */
  addColumnMenu?: React.ReactNode
  /** Extra items for one column's own menu — renaming and deleting a custom column, say. */
  columnMenuExtra?: (column: ResolvedColumn) => React.ReactNode
  /**
   * What goes in a fixed column's header slot. Fixed columns have no heading and no menu, but the
   * leading one is where a "select all" checkbox belongs.
   */
  fixedCell?: (column: ResolvedColumn) => React.ReactNode
  className?: string
}

/**
 * VX-TASK-COLUMN-RESIZE-001 — the header of a grid-based data list: drag an edge to resize, drag a
 * heading to reorder, right-click for the column menu.
 *
 * <p>The table stays a CSS grid rather than becoming a `<table>`: rows here are interactive (a status
 * select, an assignee picker, a row menu) and the grid keeps every row's tracks locked to the header's
 * without the cells having to be table cells.
 *
 * <p>Resizing writes px. The one `flexible` column takes the leftover width, so dragging any other
 * column changes that one's share rather than leaving a gap at the right edge.
 */
export default function DataTableHeader({
  layout,
  onAddColumn,
  addColumnDisabledReason,
  addColumnMenu,
  columnMenuExtra,
  fixedCell,
  className,
}: DataTableHeaderProps) {
  const [dragging, setDragging] = useState<string | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [resizing, setResizing] = useState<string | null>(null)
  // Where the pointer went down, which column, and how wide it was then — a resize is a delta from
  // that, not from wherever the pointer happens to be. The ref, not the `resizing` state, is what
  // says a drag is in progress: state lands a render later, and a move arriving before that commit
  // would be silently dropped. The state only drives the highlight.
  const resizeStart = useRef<{ id: string; x: number; width: number } | null>(null)
  // The previous press on a seam, for spotting a double-click. Read from `pointerdown` rather than
  // from a `dblclick` handler: this seam calls preventDefault on pointerdown to stop the heading
  // behind it starting a drag, and that suppresses the compatibility mouse events dblclick is
  // synthesised from, so a dblclick listener here would never fire in some browsers.
  const lastPress = useRef<{ id: string; time: number; x: number } | null>(null)

  function beginResize(event: React.PointerEvent<HTMLDivElement>, spec: ResolvedColumn, width: number) {
    event.preventDefault()
    event.stopPropagation()

    const previous = lastPress.current
    lastPress.current = { id: spec.id, time: event.timeStamp, x: event.clientX }

    if (
      previous?.id === spec.id &&
      event.timeStamp - previous.time < DOUBLE_PRESS_MS &&
      Math.abs(event.clientX - previous.x) <= DOUBLE_PRESS_SLOP_PX
    ) {
      // Double-clicked the edge: put the column back to the width it ships with, and start no drag —
      // otherwise the pointermove that follows would immediately write a width again.
      lastPress.current = null
      resizeStart.current = null
      setResizing(null)
      layout.resetWidth(spec.id)
      return
    }

    event.currentTarget.setPointerCapture(event.pointerId)
    resizeStart.current = { id: spec.id, x: event.clientX, width }
    setResizing(spec.id)
  }

  function moveResize(event: React.PointerEvent<HTMLDivElement>, spec: ResolvedColumn) {
    const start = resizeStart.current
    if (start?.id !== spec.id) return
    layout.setWidth(spec.id, start.width + (event.clientX - start.x))
  }

  function endResize(event: React.PointerEvent<HTMLDivElement>) {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    resizeStart.current = null
    setResizing(null)
  }

  /**
   * The items every column menu ends with, and the whole of the header button's menu. Shared so the
   * two can't drift: the button is the only way back once every column is hidden, and a "Show
   * hidden" that only existed on a column heading would vanish exactly when it was needed.
   */
  const sharedItems = (
    <>
      <ContextMenuSub>
        <ContextMenuSubTrigger disabled={layout.hidden.length === 0}>
          <Eye aria-hidden="true" />
          {layout.hidden.length === 0 ? "Nothing hidden" : `Show hidden (${layout.hidden.length})`}
        </ContextMenuSubTrigger>
        <ContextMenuSubContent className="w-48">
          {layout.hidden.map((column) => (
            <ContextMenuItem key={column.id} onClick={() => layout.setHidden(column.id, false)}>
              {column.label}
            </ContextMenuItem>
          ))}
        </ContextMenuSubContent>
      </ContextMenuSub>

      <ContextMenuSeparator />
      <ContextMenuItem disabled={!layout.isCustomised} onClick={layout.reset}>
        <RotateCcw aria-hidden="true" />
        Reset columns
      </ContextMenuItem>
    </>
  )

  const addItem = addColumnMenu ? (
    <ContextMenuSub>
      <ContextMenuSubTrigger>
        <Plus aria-hidden="true" />
        New column…
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="w-48">{addColumnMenu}</ContextMenuSubContent>
    </ContextMenuSub>
  ) : onAddColumn || addColumnDisabledReason ? (
    <ContextMenuItem
      disabled={Boolean(addColumnDisabledReason)}
      onClick={addColumnDisabledReason ? undefined : onAddColumn}
    >
      <Plus aria-hidden="true" />
      <span className="flex flex-col">
        New column…
        {addColumnDisabledReason && (
          <span className="text-xs text-muted-foreground">{addColumnDisabledReason}</span>
        )}
      </span>
    </ContextMenuItem>
  ) : null

  const canAdd = Boolean(addColumnMenu || onAddColumn || addColumnDisabledReason)

  return (
    <div
      style={{ gridTemplateColumns: layout.gridTemplateColumns }}
      className={cn(
        "grid items-stretch border-b border-border text-[11px] font-semibold tracking-wide text-muted-foreground uppercase",
        // A resize drag can start on one heading and finish over another; suppressing selection
        // everywhere stops the whole row highlighting blue on the way past.
        resizing && "select-none",
        className
      )}
    >
      {layout.visible.map((spec) => {
        // The spacer is the empty track that soaks up the slack. It carries the "+" instead of a
        // heading: a visible way into the column menu for anyone who wouldn't think to right-click.
        if (spec.spacer) {
          const label = canAdd ? "Add a column" : "Column options"
          // It looks like a button, so it opens on a plain click. The right-click menu stays on the
          // whole slack area behind it, which is the only part of the header a heading doesn't cover.
          // base-ui's menu items belong to no particular root, so both menus are the same two
          // fragments the headings use — there is no second copy to fall out of step.
          const items = (
            <>
              {addItem}
              {sharedItems}
            </>
          )
          return (
            <ContextMenu key={spec.id}>
              <ContextMenuTrigger
                render={<div />}
                className="flex items-center border-r border-border/60 px-2 last:border-r-0"
              >
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={<button type="button" aria-label={label} title={label} />}
                    className="flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    {canAdd ? (
                      <Plus className="size-4" aria-hidden="true" />
                    ) : (
                      <Columns3 className="size-4" aria-hidden="true" />
                    )}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    {items}
                  </DropdownMenuContent>
                </DropdownMenu>
              </ContextMenuTrigger>
              <ContextMenuContent className="w-56">{items}</ContextMenuContent>
            </ContextMenu>
          )
        }

        // Fixed furniture (the checkbox, the row menu) has no heading and no menu — but the caller
        // can still put something in the slot, which is where "select all" lives.
        if (spec.fixed) {
          return (
            <div
              key={spec.id}
              className="flex items-center justify-center border-r border-border/60 px-2 last:border-r-0"
            >
              {fixedCell?.(spec)}
            </div>
          )
        }

        const isDropTarget = dropTarget === spec.id && dragging !== spec.id

        return (
          <ContextMenu key={spec.id}>
            <ContextMenuTrigger
              render={
                <div
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(COLUMN_DRAG_MIME, spec.id)
                    e.dataTransfer.effectAllowed = "move"
                    setDragging(spec.id)
                  }}
                  onDragEnd={() => {
                    setDragging(null)
                    setDropTarget(null)
                  }}
                  onDragOver={(e) => {
                    if (!e.dataTransfer.types.includes(COLUMN_DRAG_MIME)) return
                    e.preventDefault()
                    e.dataTransfer.dropEffect = "move"
                    setDropTarget(spec.id)
                  }}
                  onDragLeave={(e) => {
                    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
                    setDropTarget((prev) => (prev === spec.id ? null : prev))
                  }}
                  onDrop={(e) => {
                    const moved = e.dataTransfer.getData(COLUMN_DRAG_MIME)
                    setDragging(null)
                    setDropTarget(null)
                    if (!moved || moved === spec.id) return
                    e.preventDefault()
                    layout.moveBefore(moved, spec.id)
                  }}
                />
              }
              className={cn(
                "group/col relative flex cursor-grab items-center gap-1 border-r border-border/60 px-3 py-2.5 last:border-r-0",
                spec.align === "center" && "justify-center",
                spec.align === "right" && "justify-end",
                dragging === spec.id && "cursor-grabbing opacity-40",
                // Which side of the seam the column lands on, shown where it will land.
                isDropTarget && "before:absolute before:inset-y-0 before:-left-px before:w-0.5 before:bg-primary"
              )}
            >
              <GripVertical
                aria-hidden="true"
                className="pointer-events-none size-3 shrink-0 opacity-0 transition-opacity group-hover/col:opacity-60"
              />
              <span className="truncate">{spec.label}</span>

              {/* The seam itself. Its own pointer handlers, so a resize never starts a reorder. */}
              <div
                role="separator"
                aria-orientation="vertical"
                aria-label={`Resize ${spec.label}`}
                title="Drag to resize · double-click to reset"
                draggable={false}
                onPointerDown={(e) => beginResize(e, spec, spec.width)}
                onPointerMove={(e) => moveResize(e, spec)}
                onPointerUp={endResize}
                onPointerCancel={endResize}
                onDragStart={(e) => e.preventDefault()}
                className={cn(
                  "absolute top-0 right-0 z-10 h-full w-2 translate-x-1/2 cursor-col-resize",
                  "after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:transition-colors",
                  resizing === spec.id ? "after:bg-primary" : "hover:after:bg-primary/40"
                )}
              />
            </ContextMenuTrigger>

            <ContextMenuContent className="w-56">
              {/* base-ui requires a Label to sit inside a Group — bare, it throws on open. */}
              <ContextMenuGroup>
                <ContextMenuLabel className="truncate">{spec.label}</ContextMenuLabel>
              </ContextMenuGroup>
              <ContextMenuSeparator />

              {addItem}

              <ContextMenuItem onClick={() => layout.setHidden(spec.id, true)}>
                <EyeOff aria-hidden="true" />
                Hide “{spec.label}”
              </ContextMenuItem>

              {columnMenuExtra?.(spec)}

              {sharedItems}
            </ContextMenuContent>
          </ContextMenu>
        )
      })}

      {/* The spacer's own slot carries the "+" — a visible way to reach the column menu, for anyone
          who wouldn't think to right-click a heading. */}
    </div>
  )
}
