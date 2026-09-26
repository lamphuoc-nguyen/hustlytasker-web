"use client"

/** How the widgets board lays itself out and how a widget is dragged: the row packer and
 *  paginator, the dnd-kit sensors that let a natively-draggable row through, the sortable
 *  wrapper, the page-turn drop zones, the size menu and the slot that measures itself.
 *  BoardWidgetsPanel keeps the state; this is the mechanics. */
import { useCallback } from "react"
import { MouseSensor, TouchSensor, useDroppable } from "@dnd-kit/core"
import { useSortable } from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { EyeOffIcon } from "lucide-react"

import { cn } from "@/lib/utils"
import type { BoardWidgetId, BoardWidgetSizePreset } from "@/lib/hooks/use-widget-preferences"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"

const SIZE_PRESET_LABELS: Record<BoardWidgetSizePreset, string> = {
  compact: "Compact",
  comfortable: "Comfortable",
  expanded: "Expanded",
}


/**
 * True when the gesture started on (or inside) a plain `draggable="true"`
 * element — currently just the item rows in MarketplaceTasksCard and
 * GuestRequestsCard (see lib/kanban-drop.ts), which drag out to the kanban
 * board over native HTML5 DnD rather than this panel's own dnd-kit
 * `DndContext`. Without this check, SortableWidget's `listeners` below make
 * the ENTIRE widget one big drag handle for reordering widgets, so a
 * mousedown/touchstart anywhere inside — including on those item rows —
 * starts that reorder-drag first and wins the race against the browser's
 * native dragstart, and the item never budges. Bailing out here for
 * anything natively draggable lets the browser's own drag through
 * untouched; every other widget has no such element, so it keeps
 * reordering exactly as before.
 */
function originatesFromNativeDraggable(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('[draggable="true"]') !== null
}

// Not factored into a shared generic helper: dnd-kit's per-sensor
// `activators` type pins `eventName` to a literal ("onMouseDown" /
// "onTouchStart") and `handler`'s event type to that sensor's own event —
// a generic wrapper collapses both back to their common base constraint,
// which the static-field override check then rejects. Two small, identical
// bodies (just the extended base class differs) is the tradeoff.
export class WidgetMouseSensor extends MouseSensor {
  static activators = MouseSensor.activators.map((activator) => ({
    ...activator,
    handler: (...args: Parameters<typeof activator.handler>) => {
      if (originatesFromNativeDraggable(args[0].nativeEvent.target)) return false
      return activator.handler(...args)
    },
  }))
}

export class WidgetTouchSensor extends TouchSensor {
  static activators = TouchSensor.activators.map((activator) => ({
    ...activator,
    handler: (...args: Parameters<typeof activator.handler>) => {
      if (originatesFromNativeDraggable(args[0].nativeEvent.target)) return false
      return activator.handler(...args)
    },
  }))
}

// Gap between widgets, both between rows and between widgets sharing a row
// (Tailwind's gap-4 = 1rem, applied uniformly by the flex-wrap container).
export const WIDGET_GAP_PX = 16

// Fallback cap for the "compact" preset before a widget's own header has
// been measured — short enough to save real space, tall enough that its
// title bar stays usable.
export const MIN_WIDGET_HEIGHT_PX = 72

// The narrowest a single-column widget is expected to need — the same
// convention the kanban board itself uses (minmax(12.5rem, 1fr) = 200px).
export const MIN_WIDGET_WIDTH_PX = 200

// Below this available width, even two widgets at MIN_WIDGET_WIDTH_PX each
// couldn't fit on the same row — multi-column layout is physically
// impossible, so "compact panel" mode kicks in: every widget renders at full
// row width regardless of its own `fitContent` config or chosen size preset.
// (This is about the PANEL being too narrow to share rows at all — it's
// independent of, and stacks with, a widget's own per-widget size preset.)
export const COMPACT_PANEL_WIDTH_PX = MIN_WIDGET_WIDTH_PX * 2 + WIDGET_GAP_PX

// Droppable ids for the Previous/Next pagination controls — see
// PageNavDropZone and handleDragOver below. Pages are auto-computed by
// height (paginateRows), not something a widget's order alone lets a user
// target, so hovering a drag over these for PAGE_NAV_HOLD_MS is the only way
// to move a widget onto a page it isn't currently showing.
export const PAGE_NAV_PREVIOUS_ID = "page-nav-previous"
export const PAGE_NAV_NEXT_ID = "page-nav-next"

// How long a drag has to hover a Previous/Next control before it flips the
// page — long enough that passing over the button on the way to a real drop
// target doesn't trigger it, short enough that deliberately parking there
// doesn't feel laggy. Also the repeat interval while still hovering, so
// holding over Next walks through multiple pages.
export const PAGE_NAV_HOLD_MS = 700

// Same drop-animation config as the kanban board (components/reui/kanban.tsx).
/**
 * Packs widget ids into rows that each fit within `availableWidth`, in
 * order — left-to-right shelf packing, the same logic the CSS `flex-wrap`
 * container below performs visually, replicated here purely so pagination
 * can predict where rows break. `widths` is each widget's actual rendered
 * width (see `naturalWidths` below) — a plain widget with none measured yet
 * fills the whole row (see MeasuredWidgetSlot), a `fitContent` one shrinks to
 * its content, so until anything is measured this degenerates to the old
 * one-widget-per-row layout.
 */
export function packRows(
  orderedIds: BoardWidgetId[],
  widths: Partial<Record<BoardWidgetId, number>>,
  availableWidth: number
): BoardWidgetId[][] {
  if (orderedIds.length === 0) return []
  if (availableWidth <= 0) return [orderedIds]

  const rows: BoardWidgetId[][] = []
  let current: BoardWidgetId[] = []
  let currentWidth = 0

  for (const id of orderedIds) {
    const width = widths[id] ?? availableWidth
    const addedWidth = current.length === 0 ? width : width + WIDGET_GAP_PX
    if (current.length > 0 && currentWidth + addedWidth > availableWidth) {
      rows.push(current)
      current = [id]
      currentWidth = width
    } else {
      current.push(id)
      currentWidth += addedWidth
    }
  }
  if (current.length > 0) rows.push(current)
  return rows
}

/**
 * Packs rows (from `packRows`) into pages that each fit within
 * `availableHeight` — the same greedy top-to-bottom bin-packing as before,
 * now operating on whole rows (sized by their tallest widget) instead of
 * individual widgets, since more than one can share a row. A page always
 * gets at least one row even if that row alone overflows. Falls back to a
 * single page holding everything until every enabled widget has reported a
 * real height, so nothing gets hidden based on a guess.
 */
export function paginateRows(
  rows: BoardWidgetId[][],
  heights: Partial<Record<BoardWidgetId, number>>,
  availableHeight: number
): BoardWidgetId[][] {
  if (rows.length === 0) return [[]]

  const allIds = rows.flat()
  if (availableHeight <= 0 || allIds.some((id) => heights[id] == null)) {
    return [allIds]
  }

  const pages: BoardWidgetId[][] = []
  let current: BoardWidgetId[] = []
  let currentHeight = 0

  for (const row of rows) {
    const rowHeight = Math.max(...row.map((id) => heights[id]!))
    const addedHeight = current.length === 0 ? rowHeight : rowHeight + WIDGET_GAP_PX
    if (current.length > 0 && currentHeight + addedHeight > availableHeight) {
      pages.push(current)
      current = [...row]
      currentHeight = rowHeight
    } else {
      current.push(...row)
      currentHeight += addedHeight
    }
  }
  if (current.length > 0) pages.push(current)
  return pages
}

export function SortableWidget({ id, children }: { id: BoardWidgetId; children: React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  })

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      // CSS.Translate (not CSS.Transform): this is the placeholder left
      // behind in the flow while the drag overlay shows the actual moving
      // copy, so it only needs to slide — no scale — matching the kanban
      // board's own sortable item.
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        // touch-manipulation (not touch-none) keeps the panel scrollable on
        // touch — same tradeoff as the kanban board's drag handles.
        "cursor-grab touch-manipulation active:cursor-grabbing",
        isDragging && "opacity-40"
      )}
    >
      {/* A sheet or dialog a widget opens is portalled out of this box in the DOM, but its React events still
          bubble up through here — so without this, a mouse drag inside it would start reordering the widget
          (dnd-kit's listeners above) and a right-click would open the widget's size menu (WidgetSizeMenu,
          whose trigger doesn't check where the event came from). Only events that really started inside the
          widget get past. */}
      <div
        className="contents"
        onMouseDown={stopPortalledEvent}
        onTouchStart={stopPortalledEvent}
        onContextMenu={stopPortalledEvent}
      >
        {children}
      </div>
    </div>
  )
}

function stopPortalledEvent(event: React.SyntheticEvent) {
  if (!event.currentTarget.contains(event.target as Node)) event.stopPropagation()
}

/**
 * Makes a Previous/Next pagination control a drop target while a widget is
 * being dragged (see PAGE_NAV_PREVIOUS_ID/PAGE_NAV_NEXT_ID and
 * handleDragOver) — hovering here for a beat auto-advances the page so the
 * widget can be dropped onto a page that isn't currently showing.
 * `disabled` mirrors the button's own first/last-page disabled state, so
 * hovering an already-disabled control never starts the hold timer.
 */
export function PageNavDropZone({
  id,
  disabled,
  children,
}: {
  id: string
  disabled?: boolean
  children: React.ReactNode
}) {
  const { setNodeRef, isOver } = useDroppable({ id, disabled })

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "rounded-md transition-shadow",
        isOver && !disabled && "ring-2 ring-primary ring-offset-2 ring-offset-background"
      )}
    >
      {children}
    </div>
  )
}

/**
 * Right-click menu for a widget — size preset plus a "Disable widget" action,
 * the same ContextMenu + ContextMenuRadioGroup pattern task-board-view.tsx
 * already uses for a kanban card's "Set priority" menu (and, for the
 * destructive item below, its "Delete task" item), reused here for
 * consistency and because it's already proven to coexist with a dnd-kit
 * draggable underneath (contextmenu/long-press vs. drag both fire off
 * different gestures on the same element without conflict).
 */
export function WidgetSizeMenu({
  preset,
  onPresetChange,
  onDisable,
  children,
}: {
  preset: BoardWidgetSizePreset
  onPresetChange: (preset: BoardWidgetSizePreset) => void
  onDisable: () => void
  children: React.ReactNode
}) {
  return (
    <ContextMenu>
      <ContextMenuTrigger>{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-40">
        <ContextMenuGroup>
          <ContextMenuLabel>Widget size</ContextMenuLabel>
          <ContextMenuRadioGroup
            value={preset}
            onValueChange={(value) => onPresetChange(value as BoardWidgetSizePreset)}
          >
            {(Object.keys(SIZE_PRESET_LABELS) as BoardWidgetSizePreset[]).map((option) => (
              <ContextMenuRadioItem key={option} value={option}>
                {SIZE_PRESET_LABELS[option]}
              </ContextMenuRadioItem>
            ))}
          </ContextMenuRadioGroup>
        </ContextMenuGroup>
        <ContextMenuSeparator />
        <ContextMenuItem variant="destructive" onClick={onDisable}>
          <EyeOffIcon />
          Disable widget
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

/**
 * Wraps a widget for height/width measurement, hidden (not unmounted) when
 * it's off the current page. Owning the ref callback here — scoped to this
 * one instance's own `id`/`registerElement` props via `useCallback` — keeps
 * it stable across re-renders; building it inline in the parent's `.map()`
 * would hand React a fresh closure every render and cause it to detach and
 * reattach the ResizeObserver registration on every single render.
 *
 * `height`/`fitWidthPx` are already fully resolved by the caller (size
 * preset + compact-panel-mode + per-widget config all folded together) —
 * this component just applies them:
 * - No `fitWidthPx`: fills the row (`100%`). A `fitWidthPx`: sized to that
 *   fixed pixel width — deliberately a plain length, NOT an intrinsic
 *   keyword like `max-content`/`fit-content`. Every widget that uses this
 *   has its own Card marked `@container` (`container-type: inline-size`,
 *   for its internal `@sm:` row-count breakpoints), which imposes CSS size
 *   containment: a size-contained box's own width is defined to never
 *   depend on its content (otherwise its container-query content could
 *   resize its own container in a loop). `max-content`/`fit-content` both
 *   ask the browser to derive width FROM content, which hits that wall and
 *   collapses the box to ~its padding — narrow slivers with overflowing
 *   text bleeding into neighboring widgets (only visible once the panel is
 *   wide enough for `fitWidthPx` sizing to actually apply — a narrow panel
 *   or "expanded" preset forces full-row width instead, see below, which
 *   is why this only showed up "when stretched out"). A plain length has no
 *   such dependency, so it coexists fine with `@container`. `shrink-0`
 *   below plus the container's `flex-wrap` still means a widget gets
 *   exactly that width or moves to the next row, never squeezed in
 *   between; `max-width: 100%` is a plain safety ceiling in case a
 *   widget's fixed width is ever wider than the row has to offer.
 * - No `height`: natural content height, uncapped. A `height` (the
 *   "compact" preset's header-height cap) is applied as `max-height` — not
 *   `height` — with the box scrolling its own overflow; the `no-scrollbar`
 *   utility hides that scrollbar visually while leaving the box still
 *   scrollable via wheel/touch, so content pushed below the fold stays
 *   reachable without an ugly bar.
 */
export function MeasuredWidgetSlot({
  id,
  isVisible,
  height,
  fitWidthPx,
  registerElement,
  children,
}: {
  id: BoardWidgetId
  isVisible: boolean
  height?: number
  fitWidthPx?: number
  registerElement: (id: BoardWidgetId, el: HTMLDivElement | null) => void
  children: React.ReactNode
}) {
  const setRef = useCallback(
    (el: HTMLDivElement | null) => registerElement(id, el),
    [id, registerElement]
  )

  return (
    <div
      ref={setRef}
      style={{
        width: fitWidthPx != null ? fitWidthPx : "100%",
        maxWidth: "100%",
        ...(height != null ? { maxHeight: height, overflowY: "auto" as const } : null),
      }}
      // `shrink-0`: a flex item's default `flex-shrink: 1` lets the browser
      // squeeze it below its own width to avoid wrapping — invisible while
      // every widget filled its row alone, but as soon as several
      // `fit-content` widgets can share a row, the browser prefers
      // shrinking all of them down to slivers over actually wrapping.
      // `shrink-0` makes each box hold its intended width and forces the
      // container's `flex-wrap` to wrap to a new row instead once a row
      // runs out of room.
      className={cn(
        "relative shrink-0",
        !isVisible && "hidden",
        height != null && "no-scrollbar"
      )}
    >
      {children}
    </div>
  )
}
