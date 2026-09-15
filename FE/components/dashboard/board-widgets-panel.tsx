"use client"

import { ComponentType, useCallback, useEffect, useMemo, useRef, useState } from "react"
import { createPortal } from "react-dom"
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import { KANBAN_ACTIVATION, DROP_ANIMATION, useMounted } from "@/components/reui/kanban"
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  Building2,
  EyeOffIcon,
  Gauge,
  LayoutGrid,
  MailCheck,
  Store,
  UserRoundPlus,
  Users,
  Wallet,
} from "lucide-react"

import {
  type BoardWidgetId,
  type BoardWidgetSizePreset,
  useBoardWidgetPreferences,
  useBoardWidgetSizePresets,
} from "@/lib/hooks/use-widget-preferences"
import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useMarketplaceStatus } from "@/lib/hooks/use-marketplace-status"
import { useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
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
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Pagination, PaginationContent, PaginationItem, PaginationLink } from "@/components/ui/pagination"
import { Field, FieldContent, FieldGroup, FieldLabel, FieldTitle } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/components/ui/toast"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import CreateTaskDialog from "@/components/dashboard/create-task/create-task-dialog"
import { submitTaskWizard } from "@/components/dashboard/create-task/submit-wizard"
import type { CreateTaskFormData } from "@/components/dashboard/create-task/types"
import ClientsCard from "@/components/dashboard/widgets/clients-card"
import GuestRequestsCard from "@/components/dashboard/widgets/guest-requests-card"
import InvitationsCard from "@/components/dashboard/widgets/invitations-card"
import MarketplaceTasksCard from "@/components/dashboard/widgets/marketplace-tasks-card"
import MembersCard from "@/components/dashboard/widgets/members-card"
import NetSalaryCard from "@/components/dashboard/widgets/net-salary-card"
import RankingsCard from "@/components/dashboard/widgets/rankings-card"

const WIDGETS: {
  id: BoardWidgetId
  label: string
  // Shown in the "Manage widgets" dialog's toggle row (see the Field/Switch
  // list below) — not used anywhere in the panel itself.
  icon: ComponentType<{ className?: string }>
  description: string
  // Every widget receives its own current size preset as a prop — most
  // ignore it (a component declared with no parameters still satisfies this
  // type; TS allows a function to ignore trailing arguments), but a widget
  // whose "expanded" mode has nothing else to change (see NetSalaryCard,
  // the one widget with no `fitWidthPx` — it already fills the row in
  // "comfortable" too, so forcing full width again on "expanded" was a
  // no-op and the two presets looked identical) can use it to show more
  // content instead.
  component: ComponentType<{ preset: BoardWidgetSizePreset }>
  // Widgets whose content doesn't get more useful when stretched (a short
  // list or a handful of avatars) default to hugging their own content
  // width instead of filling the row, so widening the panel doesn't just
  // leave blank space inside their card. Salary keeps filling the row since
  // its chart benefits from the extra width.
  //
  // This has to be a fixed px value, NOT an intrinsic keyword like
  // `max-content`: every one of these widgets' own Card is `@container`
  // (`container-type: inline-size`, for their internal `@sm:` row-count
  // breakpoints), which imposes CSS size containment — a size-contained
  // box's own width can never be derived from its content (that's what
  // stops its container-query content from resizing its own container in a
  // loop). Asking for `max-content` on a `@container` box hits exactly that
  // wall and collapses to ~its padding, not its content — see
  // MeasuredWidgetSlot below for where this used to go wrong.
  fitWidthPx?: number
}[] = [
  {
    id: "salary",
    label: "Salary",
    icon: Wallet,
    description: "Your monthly net salary trend",
    component: NetSalaryCard,
  },
  {
    id: "leaderboard",
    label: "Leaderboard",
    icon: Gauge,
    description: "This week's top performers",
    component: RankingsCard,
    fitWidthPx: 340,
  },
  {
    id: "invitations",
    label: "Invitations",
    icon: MailCheck,
    description: "Workspace invitations waiting on you",
    component: InvitationsCard,
    fitWidthPx: 320,
  },
  {
    id: "members",
    label: "Members",
    icon: Users,
    description: "Who's in your workspace",
    component: MembersCard,
    fitWidthPx: 320,
  },
  {
    id: "guestRequests",
    label: "Guest requests",
    icon: UserRoundPlus,
    description: "Requests for guest review access",
    component: GuestRequestsCard,
    fitWidthPx: 340,
  },
  {
    id: "marketplaceTasks",
    label: "Marketplace tasks",
    icon: Store,
    description: "Unclaimed tasks open to the team",
    component: MarketplaceTasksCard,
    fitWidthPx: 340,
  },
  {
    id: "clients",
    label: "Clients",
    icon: Building2,
    description: "Your client roster, or deposit totals when expanded",
    component: ClientsCard,
    fitWidthPx: 320,
  },
]

const WIDGETS_BY_ID = new Map(WIDGETS.map((widget) => [widget.id, widget]))

const DEFAULT_ENABLED_WIDGETS: BoardWidgetId[] = WIDGETS.map((widget) => widget.id)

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
class WidgetMouseSensor extends MouseSensor {
  static activators = MouseSensor.activators.map((activator) => ({
    ...activator,
    handler: (...args: Parameters<typeof activator.handler>) => {
      if (originatesFromNativeDraggable(args[0].nativeEvent.target)) return false
      return activator.handler(...args)
    },
  }))
}

class WidgetTouchSensor extends TouchSensor {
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
const WIDGET_GAP_PX = 16

// Fallback cap for the "compact" preset before a widget's own header has
// been measured — short enough to save real space, tall enough that its
// title bar stays usable.
const MIN_WIDGET_HEIGHT_PX = 72

// The narrowest a single-column widget is expected to need — the same
// convention the kanban board itself uses (minmax(12.5rem, 1fr) = 200px).
const MIN_WIDGET_WIDTH_PX = 200

// Below this available width, even two widgets at MIN_WIDGET_WIDTH_PX each
// couldn't fit on the same row — multi-column layout is physically
// impossible, so "compact panel" mode kicks in: every widget renders at full
// row width regardless of its own `fitContent` config or chosen size preset.
// (This is about the PANEL being too narrow to share rows at all — it's
// independent of, and stacks with, a widget's own per-widget size preset.)
const COMPACT_PANEL_WIDTH_PX = MIN_WIDGET_WIDTH_PX * 2 + WIDGET_GAP_PX

// Droppable ids for the Previous/Next pagination controls — see
// PageNavDropZone and handleDragOver below. Pages are auto-computed by
// height (paginateRows), not something a widget's order alone lets a user
// target, so hovering a drag over these for PAGE_NAV_HOLD_MS is the only way
// to move a widget onto a page it isn't currently showing.
const PAGE_NAV_PREVIOUS_ID = "page-nav-previous"
const PAGE_NAV_NEXT_ID = "page-nav-next"

// How long a drag has to hover a Previous/Next control before it flips the
// page — long enough that passing over the button on the way to a real drop
// target doesn't trigger it, short enough that deliberately parking there
// doesn't feel laggy. Also the repeat interval while still hovering, so
// holding over Next walks through multiple pages.
const PAGE_NAV_HOLD_MS = 700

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
function packRows(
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
function paginateRows(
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

function SortableWidget({ id, children }: { id: BoardWidgetId; children: React.ReactNode }) {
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
      {children}
    </div>
  )
}

/**
 * Makes a Previous/Next pagination control a drop target while a widget is
 * being dragged (see PAGE_NAV_PREVIOUS_ID/PAGE_NAV_NEXT_ID and
 * handleDragOver) — hovering here for a beat auto-advances the page so the
 * widget can be dropped onto a page that isn't currently showing.
 * `disabled` mirrors the button's own first/last-page disabled state, so
 * hovering an already-disabled control never starts the hold timer.
 */
function PageNavDropZone({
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
function WidgetSizeMenu({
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
function MeasuredWidgetSlot({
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

export default function BoardWidgetsPanel() {
  const { enabled, toggle, reorder } = useBoardWidgetPreferences(DEFAULT_ENABLED_WIDGETS)
  const { presets, setPreset } = useBoardWidgetSizePresets()

  // Same "Add task" flow tasks-view.tsx uses (submitTaskWizard is the shared
  // piece extracted from there) — this panel has no task list of its own to
  // refresh afterward, unlike tasks-view.tsx's wrapper around the same call.
  const { profile, workspaceId, workspaceRole } = useActiveWorkspace()
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)

  function handleCreateTask(form: CreateTaskFormData) {
    return submitTaskWizard(workspaceId, form)
  }

  // Same marketplace open/closed switch tasks-view.tsx shows (useMarketplaceStatus
  // is the shared piece extracted from there) — owner/admin only, same
  // canManageWorkspace gate as the Add task button above.
  const { open: marketplaceOpen, toggle: toggleMarketplaceOpen } = useMarketplaceStatus(workspaceId)

  async function handleMarketplaceToggle(open: boolean) {
    const message = await toggleMarketplaceOpen(open)
    if (message) {
      toast.add({ type: "error", title: "Couldn't update the marketplace", description: message })
    }
  }

  const viewportRef = useRef<HTMLDivElement | null>(null)
  const [availableHeight, setAvailableHeight] = useState(0)
  const [availableWidth, setAvailableWidth] = useState(0)
  const [heights, setHeights] = useState<Partial<Record<BoardWidgetId, number>>>({})
  // Actual rendered width per widget — same ResizeObserver as `heights`
  // below, just reading the box's inline size too. A `fitContent` widget
  // (see WIDGETS) renders narrower than the row by default, so pagination
  // needs this real measurement rather than assuming every widget fills the
  // whole row.
  const [naturalWidths, setNaturalWidths] = useState<Partial<Record<BoardWidgetId, number>>>({})
  const [page, setPage] = useState(0)
  const [activeId, setActiveId] = useState<BoardWidgetId | null>(null)
  const mounted = useMounted()

  // Hold-to-advance state for dragging a widget onto a Previous/Next control
  // (see PageNavDropZone/handleDragOver) — plain refs, not state, since
  // they're read only from event handlers/timers, never rendered.
  const pageNavTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const pageNavTargetRef = useRef<string | null>(null)
  // Synced from `pages.length` in an effect below so the interval callback
  // always clamps against the CURRENT page count, not whatever it was when
  // the hold started — reading `pages.length` directly isn't an option since
  // the callback is created once per hold and doesn't get to re-render.
  const pagesLengthRef = useRef(0)

  const widgetElements = useRef(new Map<Element, BoardWidgetId>())
  const heightObserverRef = useRef<ResizeObserver | null>(null)

  // Mirrors widgetElements/heightObserverRef, but watches each widget's own
  // header block (its Card's first child — the title/CardHeader every
  // widget leads with) instead of the widget as a whole. Its measured
  // height becomes the "compact" size preset's cap: collapsed down to just
  // the title, nothing below it.
  const headerElements = useRef(new Map<Element, BoardWidgetId>())
  const headerObserverRef = useRef<ResizeObserver | null>(null)
  const [headerHeights, setHeaderHeights] = useState<Partial<Record<BoardWidgetId, number>>>({})

  // One shared ResizeObserver watches every widget wrapper — each callback
  // batch tells us which elements changed, which we map back to widget ids.
  // Zero-height reports are ignored: a widget that's off the current page is
  // hidden via `display:none`, which itself fires the observer reporting 0 —
  // without this guard, paging away from a widget would zero out its cached
  // height and corrupt every pagination computed after that.
  const registerWidgetElement = useCallback((id: BoardWidgetId, el: HTMLDivElement | null) => {
    if (!heightObserverRef.current && typeof ResizeObserver !== "undefined") {
      heightObserverRef.current = new ResizeObserver((entries) => {
        setHeights((prev) => {
          let changed = false
          const next = { ...prev }
          for (const entry of entries) {
            const entryId = widgetElements.current.get(entry.target)
            if (!entryId) continue
            const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height
            if (height > 0 && next[entryId] !== height) {
              next[entryId] = height
              changed = true
            }
          }
          return changed ? next : prev
        })
        setNaturalWidths((prev) => {
          let changed = false
          const next = { ...prev }
          for (const entry of entries) {
            const entryId = widgetElements.current.get(entry.target)
            if (!entryId) continue
            const width = entry.borderBoxSize?.[0]?.inlineSize ?? entry.contentRect.width
            if (width > 0 && next[entryId] !== width) {
              next[entryId] = width
              changed = true
            }
          }
          return changed ? next : prev
        })
      })
    }

    for (const [element, elementId] of widgetElements.current) {
      if (elementId === id && element !== el) {
        heightObserverRef.current?.unobserve(element)
        widgetElements.current.delete(element)
      }
    }

    if (el) {
      widgetElements.current.set(el, id)
      heightObserverRef.current?.observe(el)
    }

    if (!headerObserverRef.current && typeof ResizeObserver !== "undefined") {
      headerObserverRef.current = new ResizeObserver((entries) => {
        setHeaderHeights((prev) => {
          let changed = false
          const next = { ...prev }
          for (const entry of entries) {
            const entryId = headerElements.current.get(entry.target)
            if (!entryId) continue
            const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height
            if (height > 0 && next[entryId] !== height) {
              next[entryId] = height
              changed = true
            }
          }
          return changed ? next : prev
        })
      })
    }

    for (const [element, elementId] of headerElements.current) {
      if (elementId === id && element !== el) {
        headerObserverRef.current?.unobserve(element)
        headerElements.current.delete(element)
      }
    }

    const headerEl = el?.querySelector<HTMLElement>('[data-slot="card"] > :first-child')
    if (headerEl) {
      headerElements.current.set(headerEl, id)
      headerObserverRef.current?.observe(headerEl)
    }
  }, [])

  useEffect(() => {
    return () => {
      heightObserverRef.current?.disconnect()
      headerObserverRef.current?.disconnect()
      if (pageNavTimerRef.current != null) clearInterval(pageNavTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const node = viewportRef.current
    if (!node || typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(([entry]) => {
      setAvailableHeight(entry.contentRect.height)
      setAvailableWidth(entry.contentRect.width)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  // See COMPACT_PANEL_WIDTH_PX: below this available width, row-sharing is
  // physically impossible, so every widget is forced to full row width
  // regardless of its own `fitContent` config or chosen size preset.
  const isCompactPanel = availableWidth < COMPACT_PANEL_WIDTH_PX

  const rows = useMemo(
    () => packRows(enabled, naturalWidths, availableWidth),
    [enabled, naturalWidths, availableWidth]
  )

  const pages = useMemo(
    () => paginateRows(rows, heights, availableHeight),
    [rows, heights, availableHeight]
  )
  useEffect(() => {
    pagesLengthRef.current = pages.length
  }, [pages.length])

  // Clamped at read time (rather than synced back into `page` via an effect)
  // so a page count that shrinks — fewer widgets enabled, more now fit per
  // page — never points `currentPage` past the end.
  const currentPage = Math.min(page, pages.length - 1)
  const currentPageIds = pages[currentPage] ?? []
  const isFirstPage = currentPage <= 0
  const isLastPage = currentPage >= pages.length - 1

  // The `items` handed to `SortableContext` below — usually just
  // `currentPageIds`, but while a widget is being dragged and the hold-to-
  // advance on a Previous/Next control (see PageNavDropZone/handleDragOver)
  // has flipped to a page that doesn't actually contain it, the dragged id
  // is added here too. This does NOT make the widget visible (isVisible
  // below still checks `currentPageIds` only) — it only feeds dnd-kit's
  // `rectSortingStrategy`, which assumes the active id is always a member of
  // `items`. Confirmed via an isolated repro: without this, dropping a
  // widget onto a page it auto-advanced to never worked — the real widgets
  // on that page got a corrupted (0-size, wrong-position) measured rect
  // while the strategy tried to place an active id it couldn't find, so
  // `closestCenter` picked the stale, still-correctly-measured (but
  // hidden and no longer relevant) original widget as `over` instead,
  // which `handleDragEnd` then silently no-ops on. Widening `items` — the
  // same fix dnd-kit's own cross-container examples use — is enough on its
  // own; the dragged widget doesn't need to actually render on the new page
  // for this to work.
  const sortableItems =
    activeId && !currentPageIds.includes(activeId) ? [...currentPageIds, activeId] : currentPageIds

  const sensors = useSensors(
    useSensor(WidgetMouseSensor, {
      activationConstraint: { distance: KANBAN_ACTIVATION.moveDistancePx },
    }),
    useSensor(WidgetTouchSensor, {
      activationConstraint: {
        delay: KANBAN_ACTIVATION.touchDelayMs,
        tolerance: KANBAN_ACTIVATION.touchTolerancePx,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  function clearPageNavHold() {
    if (pageNavTimerRef.current != null) {
      clearInterval(pageNavTimerRef.current)
      pageNavTimerRef.current = null
    }
    pageNavTargetRef.current = null
  }

  // Hovering a drag over a Previous/Next control starts (or keeps running) a
  // repeating hold timer that flips the page; moving off it — onto a widget,
  // or nowhere — cancels the hold. `reorder` itself (see handleDragEnd)
  // already operates on the full widget order regardless of which page is
  // showing, so once the hold has flipped to the target page, dropping onto
  // a widget there "just works" the same as any same-page reorder.
  function handleDragOver(event: DragOverEvent) {
    const overId = event.over?.id
    const isNext = overId === PAGE_NAV_NEXT_ID
    const isPrevious = overId === PAGE_NAV_PREVIOUS_ID

    if (!isNext && !isPrevious) {
      clearPageNavHold()
      return
    }
    if (pageNavTargetRef.current === overId) return

    clearPageNavHold()
    pageNavTargetRef.current = overId as string
    pageNavTimerRef.current = setInterval(() => {
      setPage((prev) => {
        const maxPage = pagesLengthRef.current - 1
        const next = isNext ? Math.min(prev + 1, maxPage) : Math.max(prev - 1, 0)
        if (next === prev) clearPageNavHold()
        return next
      })
    }, PAGE_NAV_HOLD_MS)
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveId(event.active.id as BoardWidgetId)
  }

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (over && active.id !== over.id) {
      reorder(active.id, over.id)
    }
    setActiveId(null)
    clearPageNavHold()
  }

  function handleDragCancel() {
    setActiveId(null)
    clearPageNavHold()
  }

  const enabledWidgets = enabled
    .map((id) => WIDGETS_BY_ID.get(id))
    .filter((widget): widget is (typeof WIDGETS)[number] => widget != null)

  const activeWidget = activeId ? WIDGETS_BY_ID.get(activeId) : undefined

  return (
    <div className="flex h-full flex-col gap-4 p-4">
      <div className="flex justify-end gap-2">
        {isWorkspaceAdmin && <CreateTaskDialog onCreate={handleCreateTask} members={members} />}
        {isWorkspaceAdmin && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  aria-label={marketplaceOpen ? "Close marketplace" : "Open marketplace"}
                  aria-pressed={marketplaceOpen}
                  onClick={() => handleMarketplaceToggle(!marketplaceOpen)}
                  className={cn(
                    "relative",
                    marketplaceOpen &&
                      "border-emerald-500/30 bg-emerald-500/10 text-emerald-500 hover:bg-emerald-500/15 hover:text-emerald-500"
                  )}
                />
              }
            >
              <Store className="size-4" />
              {marketplaceOpen && (
                <span className="absolute top-0.5 right-0.5 flex size-2">
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex size-2 rounded-full bg-emerald-500" />
                </span>
              )}
            </TooltipTrigger>
            <TooltipContent>
              {marketplaceOpen
                ? "Marketplace open — team members can claim tasks"
                : "Marketplace closed — team members can't claim tasks"}
            </TooltipContent>
          </Tooltip>
        )}
        <Dialog>
          {/*
            Icon-only — text+icon here (like "Add task" gets) made the two
            buttons overflow the panel's own width at narrower resize
            positions, clipping past the edge. This is the less-frequent of
            the two actions, so it collapses to an icon with a tooltip
            instead; "Add task" keeps its label. Composition order matches
            the nav-switcher trigger in event-calendar-nav.tsx: the outer
            trigger (DialogTrigger) wraps the inner one (TooltipTrigger),
            which wraps the actual Button — the outer trigger's children
            become the final rendered content.
          */}
          <Tooltip>
            <DialogTrigger
              render={
                <TooltipTrigger
                  render={
                    <Button variant="outline" size="icon" aria-label="Manage widgets" />
                  }
                />
              }
            >
              <LayoutGrid className="size-4" />
            </DialogTrigger>
            <TooltipContent>Manage widgets</TooltipContent>
          </Tooltip>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Manage widgets</DialogTitle>
              <DialogDescription>
                Choose which widgets show up in the side panel. Drag a widget in the panel to
                reorder it, and right-click a widget to change its size or disable it.
              </DialogDescription>
            </DialogHeader>

            <FieldGroup className="gap-1">
              {WIDGETS.map((widget) => {
                const fieldId = `board-widget-${widget.id}`
                const checked = enabled.includes(widget.id)
                const Icon = widget.icon
                return (
                  <FieldLabel key={widget.id} htmlFor={fieldId} className="p-0!">
                    <Field
                      orientation="horizontal"
                      className="rounded-lg px-1.5 py-2 transition-colors hover:bg-muted/60"
                    >
                      <FieldContent>
                        <FieldTitle className="flex items-start gap-2">
                          <div className="flex shrink-0 items-center justify-center rounded-md border border-border bg-background p-1.5 shadow-black/5 shadow-xs">
                            <Icon className="size-4" aria-hidden="true" />
                          </div>
                          <div className="flex flex-col items-start gap-0.5">
                            <span className="text-sm font-semibold">{widget.label}</span>
                            <span className="text-xs text-muted-foreground">
                              {widget.description}
                            </span>
                          </div>
                        </FieldTitle>
                      </FieldContent>
                      <Switch
                        id={fieldId}
                        size="sm"
                        checked={checked}
                        onCheckedChange={(next) => toggle(widget.id, next)}
                      />
                    </Field>
                  </FieldLabel>
                )
              })}
            </FieldGroup>

            <DialogFooter>
              <DialogClose render={<Button variant="secondary" />}>Done</DialogClose>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        // Re-measure droppable rects on every frame rather than caching
        // them: widgets here can change size (size preset, panel width)
        // mid-session, and a stale cached rect is what made drop
        // targeting feel glitchy after a resize.
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        // Restricted to the panel's own scroll container — left at its
        // default, auto-scroll walks up the DOM from the dragged widget
        // and happily latches onto the FIRST scrollable ancestor it finds,
        // which can be that same widget's own `overflow-y: auto` (from an
        // active "compact" size preset, see MeasuredWidgetSlot) rather
        // than the actual panel. That scrolled the wrong box — the
        // widget's own content — instead of the panel.
        autoScroll={{ canScroll: (element) => element === viewportRef.current }}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        {/*
          `viewportRef` is both the ResizeObserver target for
          `availableWidth`/`availableHeight` AND the scrolling box (needed so
          `paginateRows` — which pagination is meant to make unnecessary in
          the steady state, see its doc comment — has a single source of
          truth to decide whether content actually overflows). A prior attempt
          split this into two nested divs (an outer measured box wrapping an
          inner `h-full overflow-y-auto` scroll box) to fix a flicker bug, but
          that broke pagination: with this panel sitting inside
          react-resizable-panels' own `Panel`, which already wraps its
          children in a second `overflow: auto` div one level up
          (react-resizable-panels.js, ~line 2065), the split introduced a
          third layout box whose height no longer matched what `paginateRows`
          was reasoning about, so it kept computing "everything fits" while
          the actual overflow silently scrolled instead of paginating.
          `[scrollbar-gutter:stable]` fixes the ORIGINAL bug a different way:
          it reserves the scrollbar's width permanently, so this box's
          measured width no longer changes depending on whether a scrollbar
          happens to be showing — which is what caused the two-layout
          flicker (scrollbar toggling → width changes → `packRows` reflows →
          content height changes → scrollbar need flips → forever) — without
          needing a second box.
        */}
        <div ref={viewportRef} className="min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">
          <SortableContext items={sortableItems} strategy={rectSortingStrategy}>
            <div className="flex flex-wrap items-start gap-4">
              {enabledWidgets.map(({ id, component: Widget, fitWidthPx }) => {
                const isVisible = currentPageIds.includes(id)
                const preset = presets[id] ?? "comfortable"
                // "expanded" always claims the full row, same as the panel
                // itself forcing that when it's too narrow to share rows at
                // all — either one turns a `fitWidthPx` widget's own
                // shrink-wrap default off.
                const effectiveFitWidthPx =
                  preset === "expanded" || isCompactPanel ? undefined : fitWidthPx
                const effectiveHeight =
                  preset === "compact" ? headerHeights[id] ?? MIN_WIDGET_HEIGHT_PX : undefined

                return (
                  <MeasuredWidgetSlot
                    key={id}
                    id={id}
                    isVisible={isVisible}
                    height={effectiveHeight}
                    fitWidthPx={effectiveFitWidthPx}
                    registerElement={registerWidgetElement}
                  >
                    {/*
                      Always the same wrapper tree regardless of `isVisible`
                      — MeasuredWidgetSlot's own `hidden` class is what
                      actually controls visibility. A page-dependent ternary
                      here (swapping between this wrapper and a bare
                      `<Widget />`) used to change the *parent element type*
                      Widget renders under across a page switch, so React
                      couldn't match the two branches up and remounted
                      Widget from scratch every time it crossed the
                      visible/hidden boundary — refetching its data and
                      dropping local state on every Previous/Next click,
                      which is what made paging feel janky. `useSortable`
                      inside SortableWidget is harmless for an id outside the
                      current page's `SortableContext items`: it just can't
                      be dragged, which a hidden (display:none) widget
                      couldn't be anyway.
                    */}
                    <WidgetSizeMenu
                      preset={preset}
                      onPresetChange={(next) => setPreset(id, next)}
                      onDisable={() => toggle(id, false)}
                    >
                      <SortableWidget id={id}>
                        <Widget preset={preset} />
                      </SortableWidget>
                    </WidgetSizeMenu>
                  </MeasuredWidgetSlot>
                )
              })}
            </div>
          </SortableContext>

          {mounted &&
            createPortal(
              <DragOverlay dropAnimation={DROP_ANIMATION}>
                {activeWidget && activeId ? (
                  <div className="cursor-grabbing drop-shadow-xl">
                    <activeWidget.component preset={presets[activeId] ?? "comfortable"} />
                  </div>
                ) : null}
              </DragOverlay>,
              document.body
            )}

          {enabled.length === 0 && (
            <p className="text-sm text-muted-foreground">No widgets enabled.</p>
          )}
        </div>

        {/*
          Inside the same DndContext as the widgets above (not a sibling of
          it) — PageNavDropZone below calls useDroppable, which only
          registers with the nearest ancestor DndContext. Pages themselves
          are auto-computed by height (paginateRows), so dragging a widget
          here for PAGE_NAV_HOLD_MS is the only way to move it onto a page
          that isn't currently showing (see handleDragOver).
        */}
        {pages.length > 1 && (
          <Pagination className="w-full">
            <PaginationContent className="w-full justify-between">
              <PaginationItem>
                <PageNavDropZone id={PAGE_NAV_PREVIOUS_ID} disabled={isFirstPage}>
                  <PaginationLink
                    href="#"
                    variant="outline"
                    size="default"
                    aria-disabled={isFirstPage}
                    className={cn("gap-2", isFirstPage && "pointer-events-none opacity-50")}
                    onClick={(event) => {
                      event.preventDefault()
                      if (!isFirstPage) setPage(currentPage - 1)
                    }}
                  >
                    <ArrowLeftIcon className="size-4" />
                    Previous
                  </PaginationLink>
                </PageNavDropZone>
              </PaginationItem>
              <PaginationItem>
                <PageNavDropZone id={PAGE_NAV_NEXT_ID} disabled={isLastPage}>
                  <PaginationLink
                    href="#"
                    variant="outline"
                    size="default"
                    aria-disabled={isLastPage}
                    className={cn("gap-2", isLastPage && "pointer-events-none opacity-50")}
                    onClick={(event) => {
                      event.preventDefault()
                      if (!isLastPage) setPage(currentPage + 1)
                    }}
                  >
                    Next
                    <ArrowRightIcon className="size-4" />
                  </PaginationLink>
                </PageNavDropZone>
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        )}
      </DndContext>
    </div>
  )
}
