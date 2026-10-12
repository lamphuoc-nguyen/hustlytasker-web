"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MeasuringStrategy,
  MouseSensor,
  TouchSensor,
  closestCenter,
  defaultDropAnimationSideEffects,
  getFirstCollision,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragCancelEvent,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
  type ScreenReaderInstructions,
  type UniqueIdentifier,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"

import { cn } from "@/lib/utils"

/**
 * Kanban primitives (board / column / item / overlay) over dnd-kit's
 * multiple-containers recipe.
 *
 * The data is `Record<columnKey, TItem[]>` and every reorder is committed back
 * through `onValueChange` while the pointer is still down, so the board itself
 * is the drag preview: the source card stays in place as a translucent
 * placeholder and `<KanbanOverlay>` renders the copy under the cursor.
 *
 * Column order is the record's key order. JS orders integer-like keys first no
 * matter how they were inserted, so column keys must not be numeric strings
 * ("backlog" / "inProgress" are fine, "1" / "2" are not).
 */

type KanbanColumns = Record<string, unknown[]>
type DragVariant = "item" | "column"
type Orientation = "horizontal" | "vertical"

/**
 * Activation policy matches event-calendar-dnd: the mouse travels 5px before a
 * drag starts (below that it stays a click), touch long-presses 250ms with a
 * 5px tolerance so a flick still scrolls the column.
 */
const KANBAN_ACTIVATION = {
  moveDistancePx: 5,
  touchDelayMs: 250,
  touchTolerancePx: 5,
} as const

interface KanbanContextValue {
  columns: KanbanColumns
  getItemValue: (item: unknown) => UniqueIdentifier
  activeId: UniqueIdentifier | null
  activeVariant: DragVariant | null
  orientation: Orientation
  disabled: boolean
}

const KanbanContext = React.createContext<KanbanContextValue | null>(null)

/**
 * True inside `<KanbanOverlay>`. Everything the overlay renders is a throwaway
 * copy of a node that is already mounted on the board, so it must not register
 * a second sortable under the same id - the overlay subtree renders inert.
 */
const KanbanOverlayContext = React.createContext(false)

type SortableActivator = Pick<
  ReturnType<typeof useSortable>,
  "attributes" | "listeners" | "setActivatorNodeRef"
>

interface ActivatorContextValue extends SortableActivator {
  /** Set by a mounted handle; the item/column root then stops being one. */
  setHasHandle: (present: boolean) => void
  isDragging: boolean
  disabled: boolean
}

const KanbanItemActivatorContext =
  React.createContext<ActivatorContextValue | null>(null)
const KanbanColumnActivatorContext =
  React.createContext<ActivatorContextValue | null>(null)

function useKanbanContext(component: string): KanbanContextValue {
  const context = React.useContext(KanbanContext)
  if (!context) {
    throw new Error(`\`${component}\` must be used within \`Kanban\`.`)
  }
  return context
}

/* ------------------------------------------------------------------ helpers */

function isColumnId(columns: KanbanColumns, id: UniqueIdentifier): boolean {
  return String(id) in columns
}

function findColumn(
  columns: KanbanColumns,
  getItemValue: (item: unknown) => UniqueIdentifier,
  id: UniqueIdentifier
): string | undefined {
  if (isColumnId(columns, id)) return String(id)
  return Object.keys(columns).find((key) =>
    columns[key].some((item) => getItemValue(item) === id)
  )
}

const emptySubscribe = () => () => {}

/**
 * `false` on the server and through hydration, `true` after - without the
 * effect-then-setState that would cascade a render. Portals need it: there is
 * no `document` to portal into until the client takes over.
 */
function useMounted(): boolean {
  return React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  )
}

/* --------------------------------------------------------------------- root */

interface KanbanProps<TItem>
  extends Omit<React.ComponentProps<typeof DndContext>, "children"> {
  value: Record<string, TItem[]>
  onValueChange: (value: Record<string, TItem[]>) => void
  getItemValue: (item: TItem) => UniqueIdentifier
  /** Axis the columns are laid out on; picks the column sorting strategy. */
  orientation?: Orientation
  disabled?: boolean
  children?: React.ReactNode
}

/**
 * Renders no element of its own (just a `DndContext`), so it can't disturb the
 * page layout - the board and the portaled overlay are the DOM.
 */
function Kanban<TItem>({
  value,
  onValueChange,
  getItemValue,
  orientation = "horizontal",
  disabled = false,
  children,
  ...props
}: KanbanProps<TItem>) {
  const [activeId, setActiveId] = React.useState<UniqueIdentifier | null>(null)

  // dnd-kit falls back to a module-level counter for the ids it puts in
  // `aria-describedby`, which server and client never agree on - hydration
  // mismatch on every draggable. A `useId` is stable across both.
  const dndId = React.useId()

  const columns = value as KanbanColumns
  const getValue = getItemValue as (item: unknown) => UniqueIdentifier

  /** Snapshot taken at drag start so a cancelled drag puts the board back. */
  const snapshot = React.useRef<KanbanColumns | null>(null)
  const lastOverId = React.useRef<UniqueIdentifier | null>(null)
  const movedToNewColumn = React.useRef(false)

  function commit(next: KanbanColumns) {
    onValueChange(next as Record<string, TItem[]>)
  }

  const activeVariant: DragVariant | null =
    activeId === null
      ? null
      : isColumnId(columns, activeId)
        ? "column"
        : "item"

  const sensors = useSensors(
    useSensor(MouseSensor, {
      activationConstraint: { distance: KANBAN_ACTIVATION.moveDistancePx },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: KANBAN_ACTIVATION.touchDelayMs,
        tolerance: KANBAN_ACTIVATION.touchTolerancePx,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  /**
   * dnd-kit's multiple-containers collision detection: pointer first (it is
   * what users aim with), rect intersection as the fallback for keyboard drags.
   * A hit on a column is then narrowed to the nearest card inside it, so
   * hovering a full column resolves to a position rather than to the column.
   */
  const collisionDetection: CollisionDetection = (args) => {
    const active = args.active.id

    if (isColumnId(columns, active)) {
      return closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter((container) =>
          isColumnId(columns, container.id)
        ),
      })
    }

    const pointerCollisions = pointerWithin(args)
    const collisions =
      pointerCollisions.length > 0 ? pointerCollisions : rectIntersection(args)
    let overId = getFirstCollision(collisions, "id")

    if (overId !== null) {
      if (isColumnId(columns, overId)) {
        const itemIds = columns[String(overId)].map(getValue)
        if (itemIds.length > 0) {
          overId =
            closestCenter({
              ...args,
              droppableContainers: args.droppableContainers.filter(
                (container) =>
                  container.id !== overId && itemIds.includes(container.id)
              ),
            })[0]?.id ?? overId
        }
      }
      lastOverId.current = overId
      return [{ id: overId }]
    }

    // Just crossed into another column: the item's own id is the safe anchor
    // until dnd-kit re-measures, otherwise the drop target flickers.
    if (movedToNewColumn.current) lastOverId.current = active
    return lastOverId.current ? [{ id: lastOverId.current }] : []
  }

  React.useEffect(() => {
    // Cleared a frame after the commit lands, once droppables are re-measured.
    const frame = requestAnimationFrame(() => {
      movedToNewColumn.current = false
    })
    return () => cancelAnimationFrame(frame)
  }, [value])

  function onDragStart(event: DragStartEvent) {
    snapshot.current = columns
    setActiveId(event.active.id)
    props.onDragStart?.(event)
  }

  /**
   * Cross-column moves happen here, mid-drag, so the card is really in the new
   * column while the pointer is still down. Same-column reordering is left to
   * the sortable strategy and committed on drop.
   */
  function onDragOver(event: DragOverEvent) {
    props.onDragOver?.(event)
    const { active, over } = event
    if (!over || isColumnId(columns, active.id)) return

    const activeColumn = findColumn(columns, getValue, active.id)
    const overColumn = findColumn(columns, getValue, over.id)
    if (!activeColumn || !overColumn || activeColumn === overColumn) return

    const activeItems = columns[activeColumn]
    const overItems = columns[overColumn]
    const activeIndex = activeItems.findIndex(
      (item) => getValue(item) === active.id
    )
    if (activeIndex === -1) return

    let newIndex: number
    if (isColumnId(columns, over.id)) {
      // Dropped on the column itself (its empty area) - append.
      newIndex = overItems.length
    } else {
      const overIndex = overItems.findIndex((item) => getValue(item) === over.id)
      const translated = active.rect.current.translated
      const below =
        !!translated &&
        !!over.rect &&
        translated.top > over.rect.top + over.rect.height / 2
      newIndex = overIndex >= 0 ? overIndex + (below ? 1 : 0) : overItems.length
    }

    movedToNewColumn.current = true
    commit({
      ...columns,
      [activeColumn]: activeItems.filter((_, index) => index !== activeIndex),
      [overColumn]: [
        ...overItems.slice(0, newIndex),
        activeItems[activeIndex],
        ...overItems.slice(newIndex),
      ],
    })
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event
    setActiveId(null)
    snapshot.current = null
    props.onDragEnd?.(event)
    if (!over) return

    if (isColumnId(columns, active.id)) {
      if (!isColumnId(columns, over.id) || active.id === over.id) return
      const keys = Object.keys(columns)
      const next = arrayMove(
        keys,
        keys.indexOf(String(active.id)),
        keys.indexOf(String(over.id))
      )
      commit(Object.fromEntries(next.map((key) => [key, columns[key]])))
      return
    }

    const activeColumn = findColumn(columns, getValue, active.id)
    const overColumn = findColumn(columns, getValue, over.id)
    if (!activeColumn || activeColumn !== overColumn) return

    const items = columns[activeColumn]
    const from = items.findIndex((item) => getValue(item) === active.id)
    const to = items.findIndex((item) => getValue(item) === over.id)
    if (from === -1 || to === -1 || from === to) return

    commit({ ...columns, [activeColumn]: arrayMove(items, from, to) })
  }

  function onDragCancel(event: DragCancelEvent) {
    // onDragOver may already have committed a cross-column move.
    if (snapshot.current) commit(snapshot.current)
    snapshot.current = null
    setActiveId(null)
    props.onDragCancel?.(event)
  }

  const context: KanbanContextValue = {
    columns,
    getItemValue: getValue,
    activeId,
    activeVariant,
    orientation,
    disabled,
  }

  return (
    <KanbanContext.Provider value={context}>
      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={collisionDetection}
        // Containers change size as cards move between them mid-drag, so their
        // rects have to be re-measured rather than cached from drag start.
        measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
        accessibility={{
          announcements: KANBAN_ANNOUNCEMENTS,
          screenReaderInstructions: KANBAN_INSTRUCTIONS,
        }}
        {...props}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
      >
        {children}
      </DndContext>
    </KanbanContext.Provider>
  )
}

const KANBAN_INSTRUCTIONS: ScreenReaderInstructions = {
  draggable:
    "To pick up a card or column, press space or enter. While dragging, use the arrow keys to move it. Press space or enter again to drop, or escape to cancel.",
}

const KANBAN_ANNOUNCEMENTS: Announcements = {
  onDragStart: ({ active }) => `Picked up ${active.id}.`,
  onDragOver: ({ active, over }) =>
    over
      ? `${active.id} was moved over ${over.id}.`
      : `${active.id} is no longer over a droppable area.`,
  onDragEnd: ({ active, over }) =>
    over
      ? `${active.id} was dropped over ${over.id}.`
      : `${active.id} was dropped.`,
  onDragCancel: ({ active }) => `Dragging ${active.id} was cancelled.`,
}

/* -------------------------------------------------------------------- board */

function KanbanBoard({
  className,
  children,
  ...props
}: React.ComponentProps<"div">) {
  const { columns, activeId } = useKanbanContext("KanbanBoard")
  const isOverlay = React.useContext(KanbanOverlayContext)

  const board = (
    <div
      data-slot="kanban-board"
      data-dragging={activeId ? "" : undefined}
      className={cn("flex items-start gap-2.5", className)}
      {...props}
    >
      {children}
    </div>
  )

  if (isOverlay) return board

  return (
    <SortableContext items={Object.keys(columns)} strategy={rectSortingStrategy}>
      {board}
    </SortableContext>
  )
}

/* ------------------------------------------------------------------- column */

interface KanbanColumnProps extends React.ComponentProps<"div"> {
  value: string
  disabled?: boolean
  /** Fixed in place — the column can't be dragged, but cards still drop into it (unlike `disabled`). */
  locked?: boolean
}

function KanbanColumn({
  value,
  disabled,
  locked,
  className,
  children,
  ...props
}: KanbanColumnProps) {
  const isOverlay = React.useContext(KanbanOverlayContext)

  // The overlay's copy shares an id with the mounted original, so it renders as
  // a plain box instead of registering a second sortable under that id.
  if (isOverlay) {
    return (
      <div
        data-slot="kanban-column"
        data-value={value}
        className={cn("min-w-0", className)}
        {...props}
      >
        {children}
      </div>
    )
  }

  return (
    <SortableKanbanColumn
      value={value}
      disabled={disabled}
      locked={locked}
      className={className}
      {...props}
    >
      {children}
    </SortableKanbanColumn>
  )
}

function SortableKanbanColumn({
  value,
  disabled,
  locked,
  className,
  style,
  children,
  ...props
}: KanbanColumnProps) {
  const { disabled: rootDisabled } = useKanbanContext("KanbanColumn")
  const [hasHandle, setHasHandle] = React.useState(false)

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: value,
    data: { type: "column" satisfies DragVariant, value },
    disabled: { draggable: !!(disabled || rootDisabled || locked), droppable: !!(disabled || rootDisabled) },
  })

  const activator: ActivatorContextValue = {
    attributes,
    listeners,
    setActivatorNodeRef,
    setHasHandle,
    isDragging,
    disabled: !!(disabled || rootDisabled || locked),
  }

  return (
    <KanbanColumnActivatorContext.Provider value={activator}>
      <div
        ref={setNodeRef}
        data-slot="kanban-column"
        data-value={value}
        data-dragging={isDragging ? "" : undefined}
        style={{
          transform: CSS.Translate.toString(transform),
          transition,
          ...style,
        }}
        className={cn("min-w-0", isDragging && "opacity-40", className)}
        {...(hasHandle || locked ? {} : { ...attributes, ...listeners })}
        {...props}
      >
        {children}
      </div>
    </KanbanColumnActivatorContext.Provider>
  )
}

interface KanbanColumnContentProps extends React.ComponentProps<"div"> {
  value: string
}

function KanbanColumnContent({
  value,
  className,
  children,
  ...props
}: KanbanColumnContentProps) {
  const { columns, getItemValue } = useKanbanContext("KanbanColumnContent")
  const isOverlay = React.useContext(KanbanOverlayContext)

  const content = (
    <div
      data-slot="kanban-column-content"
      data-value={value}
      // An empty column still has to be a drop target worth aiming at.
      className={cn("flex min-h-10 flex-col", className)}
      {...props}
    >
      {children}
    </div>
  )

  if (isOverlay) return content

  return (
    <SortableContext
      items={(columns[value] ?? []).map(getItemValue)}
      strategy={verticalListSortingStrategy}
    >
      {content}
    </SortableContext>
  )
}

function KanbanColumnHandle({
  className,
  render,
  ...props
}: useRender.ComponentProps<"button">) {
  const isOverlay = React.useContext(KanbanOverlayContext)
  const activator = React.useContext(KanbanColumnActivatorContext)
  return useHandle({
    slot: "kanban-column-handle",
    roleDescription: "sortable column",
    defaultTagName: "button",
    inert: isOverlay || !activator,
    activator,
    className,
    render,
    props,
  })
}

/* --------------------------------------------------------------------- item */

interface KanbanItemProps extends React.ComponentProps<"div"> {
  value: UniqueIdentifier
  disabled?: boolean
}

function KanbanItem({
  value,
  disabled,
  className,
  children,
  ...props
}: KanbanItemProps) {
  const isOverlay = React.useContext(KanbanOverlayContext)

  if (isOverlay) {
    return (
      <div
        data-slot="kanban-item"
        data-value={value}
        className={className}
        {...props}
      >
        {children}
      </div>
    )
  }

  return (
    <SortableKanbanItem
      value={value}
      disabled={disabled}
      className={className}
      {...props}
    >
      {children}
    </SortableKanbanItem>
  )
}

function SortableKanbanItem({
  value,
  disabled,
  className,
  style,
  children,
  ...props
}: KanbanItemProps) {
  const { disabled: rootDisabled } = useKanbanContext("KanbanItem")
  const [hasHandle, setHasHandle] = React.useState(false)

  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: value,
    data: { type: "item" satisfies DragVariant, value },
    disabled: disabled || rootDisabled,
  })

  const activator: ActivatorContextValue = {
    attributes,
    listeners,
    setActivatorNodeRef,
    setHasHandle,
    isDragging,
    disabled: !!(disabled || rootDisabled),
  }

  // Without a <KanbanItemHandle> inside, the whole card is the drag surface.
  const draggableFromRoot = !hasHandle && !disabled && !rootDisabled

  return (
    <KanbanItemActivatorContext.Provider value={activator}>
      <div
        ref={setNodeRef}
        data-slot="kanban-item"
        data-value={value}
        data-dragging={isDragging ? "" : undefined}
        style={{
          transform: CSS.Translate.toString(transform),
          transition,
          ...style,
        }}
        className={cn(
          isDragging && "opacity-40",
          draggableFromRoot && "cursor-grab touch-manipulation",
          className
        )}
        {...(hasHandle ? {} : { ...attributes, ...listeners })}
        {...props}
      >
        {children}
      </div>
    </KanbanItemActivatorContext.Provider>
  )
}

function KanbanItemHandle({
  className,
  render,
  ...props
}: useRender.ComponentProps<"div">) {
  const isOverlay = React.useContext(KanbanOverlayContext)
  const activator = React.useContext(KanbanItemActivatorContext)
  return useHandle({
    slot: "kanban-item-handle",
    roleDescription: "sortable item",
    defaultTagName: "div",
    inert: isOverlay || !activator,
    activator,
    className,
    render,
    props,
  })
}

/* ------------------------------------------------------------------- handle */

interface UseHandleParams {
  slot: string
  roleDescription: string
  defaultTagName: "div" | "button"
  inert: boolean
  activator: ActivatorContextValue | null
  className?: string
  render?: useRender.ComponentProps<"div">["render"]
  props: Record<string, unknown>
}

/**
 * Shared body of both handles: takes the sortable's activator props off the
 * context and tells the root it no longer owns the gesture. `touch-manipulation`
 * (not `touch-none`) keeps a column scrollable on touch - the long press is what
 * separates a drag from a scroll.
 */
function useHandle({
  slot,
  roleDescription,
  defaultTagName,
  inert,
  activator,
  className,
  render,
  props,
}: UseHandleParams) {
  const setHasHandle = activator?.setHasHandle
  React.useEffect(() => {
    if (inert || !setHasHandle) return
    setHasHandle(true)
    return () => setHasHandle(false)
  }, [inert, setHasHandle])

  const interactive = !inert && !!activator && !activator.disabled

  const defaultProps = {
    "data-slot": slot,
    "aria-roledescription": roleDescription,
    className: cn(
      "touch-manipulation outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
      interactive && (activator.isDragging ? "cursor-grabbing" : "cursor-grab"),
      className
    ),
    // A <div> handle still has to be reachable and operable by keyboard.
    ...(defaultTagName === "div" && interactive
      ? { role: "button", tabIndex: 0 }
      : {}),
    ...(interactive ? { ...activator.attributes, ...activator.listeners } : {}),
  }

  return useRender({
    defaultTagName,
    render,
    ref: interactive ? activator.setActivatorNodeRef : undefined,
    props: mergeProps(defaultProps, props),
  })
}

/* ------------------------------------------------------------------ overlay */

const DROP_ANIMATION: DropAnimation = {
  sideEffects: defaultDropAnimationSideEffects({
    styles: { active: { opacity: "0.4" } },
  }),
}

interface KanbanOverlayProps
  extends Omit<React.ComponentProps<typeof DragOverlay>, "children"> {
  children: (params: {
    value: UniqueIdentifier
    variant: DragVariant
  }) => React.ReactNode
  container?: Element | null
}

/**
 * The copy under the cursor. Portaled to `document.body` so no ancestor's
 * `overflow` or stacking context can clip it.
 */
function KanbanOverlay({
  children,
  className,
  container,
  ...props
}: KanbanOverlayProps) {
  const { activeId, activeVariant } = useKanbanContext("KanbanOverlay")
  const mounted = useMounted()

  if (!mounted) return null

  const overlay = (
    <DragOverlay dropAnimation={DROP_ANIMATION} {...props}>
      {activeId !== null && activeVariant ? (
        <KanbanOverlayContext.Provider value={true}>
          <div
            data-slot="kanban-overlay"
            data-variant={activeVariant}
            className={cn("cursor-grabbing drop-shadow-xl", className)}
          >
            {children({ value: activeId, variant: activeVariant })}
          </div>
        </KanbanOverlayContext.Provider>
      ) : null}
    </DragOverlay>
  )

  return createPortal(overlay, container ?? document.body)
}

export {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanColumnContent,
  KanbanColumnHandle,
  KanbanItem,
  KanbanItemHandle,
  KanbanOverlay,
  // Shared with board-widgets-panel.tsx, which uses the same dnd-kit
  // activation constraints, drop animation, and mount-detection helper for
  // its own (separate) drag-and-drop — kept here as the one definition
  // instead of a second copy.
  KANBAN_ACTIVATION,
  DROP_ANIMATION,
  useMounted,
  type KanbanProps,
  type KanbanColumnProps,
  type KanbanItemProps,
  type KanbanColumnContentProps,
  type KanbanOverlayProps,
}
