"use client"

import { Fragment, useMemo, type CSSProperties, type KeyboardEvent, type ReactNode } from "react"
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type KeyboardSensorProps,
  type Modifier,
} from "@dnd-kit/core"
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { CSS } from "@dnd-kit/utilities"
import {
  ArrowDown,
  ArrowUp,
  Copy,
  ExternalLink,
  GripVertical,
  ListChecks,
  ListPlus,
  Minus,
  MoreHorizontal,
  Percent,
  Plus,
  RotateCcw,
  Trash2,
  TriangleAlert,
  Ungroup,
} from "lucide-react"

import { formatUsd } from "@/lib/format-money"
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Skeleton } from "@/components/ui/skeleton"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

import { fieldIssue, useEditor } from "../editor-context"
import { COPY, FIELD_LABELS } from "../invoice-copy"
import { headingAt, headingRun, projectNames, taskLineEdited, type SheetLine } from "../invoice-model"
import { LIMITS, lineField } from "../invoice-validation"
import { PAPER } from "../paper-metrics"
import { formatSheetAmount, percentLabel, SHEET_LABELS } from "../sheet-format"
import { EditableNumber, EditableText, usePaper } from "./editable-text"

/**
 * The lines of the sheet (UX-SPEC §7): the PDF's DESCRIPTION / QTY / RATE / [DISC.] / AMOUNT table, every cell edited
 * in place. The drag handle and the row menu sit in the page margins so the columns stay the PDF's. Reorder by
 * dragging the handle (pointer, touch long-press, or Space + arrows), with Alt+Shift+↑/↓ from any cell, or from the
 * row menu.
 */

const CELL_X = 2.67

const controlReveal =
  "opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100 motion-reduce:transition-none"

function headerCell(align: CSSProperties["textAlign"]): CSSProperties {
  return {
    textAlign: align,
    fontSize: PAPER.size.label,
    fontWeight: 700,
    color: PAPER.color.label,
    paddingBottom: PAPER.items.headerPadBottom,
    paddingLeft: CELL_X,
    paddingRight: CELL_X,
    borderBottom: `1px solid ${PAPER.color.headerRule}`,
  }
}

const bodyCell = (align: CSSProperties["textAlign"]): CSSProperties => ({
  textAlign: align,
  verticalAlign: "top",
  paddingTop: PAPER.items.cellPad,
  paddingBottom: PAPER.items.cellPad,
  paddingLeft: CELL_X,
  paddingRight: CELL_X,
  borderBottom: `1px solid ${PAPER.color.rowRule}`,
})

/** The DISC. column: in Edit while some line has a discount cell open; in Preview / the PDF only when one is > 0. */
function useShowDiscount(lines: SheetLine[]) {
  const { mode } = usePaper()
  return mode === "edit"
    ? lines.some((line) => line.discountPercent !== null)
    : lines.some((line) => (line.discountPercent ?? 0) > 0)
}

/**
 * dnd-kit's keyboard sensor listens for ↑ / ↓ / Space / Esc on the document, but the editor is a Base UI Dialog, whose
 * popup stops arrow keys from bubbling past it — so a line picked up with Space could never move. This sensor listens
 * on the drag handle itself (it keeps focus while the line is carried) and keeps the keys of a drag to the drag: the
 * Space that drops a line doesn't pick it up again, and the Esc that cancels it doesn't close the editor.
 */
export class HandleKeyboardSensor extends KeyboardSensor {
  constructor(props: KeyboardSensorProps) {
    super(props)
    const handle = props.event.target
    if (!(handle instanceof HTMLElement)) return
    const added: [string, EventListener][] = []
    // The base class adds its keydown listener a tick after this constructor, through `listeners`.
    ;(this as unknown as { listeners: { add: (name: string, handler: EventListener) => void; removeAll: () => void } }).listeners = {
      add(name, handler) {
        const own: EventListener = (event) => {
          handler(event)
          event.stopPropagation()
        }
        handle.addEventListener(name, own)
        added.push([name, own])
      },
      removeAll() {
        for (const [name, own] of added) handle.removeEventListener(name, own)
        added.length = 0
      },
    }
  }
}

/**
 * Alt/Option+Shift+↑/↓ in text that is being selected, or that has several lines, is the text's own shortcut (on macOS it
 * extends the selection to the paragraph's start / end): the row is not moved then — the handle, the row menu and the
 * other cells still move it.
 */
function keepsTextShortcut(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement) {
    let selecting = false
    try {
      selecting = target.selectionStart !== null && target.selectionStart !== target.selectionEnd
    } catch {
      // An input type without a selection (number…): nothing to extend.
    }
    return selecting || target.value.includes("\n")
  }
  return target instanceof HTMLElement && target.isContentEditable
}

function rowKeyDown(event: KeyboardEvent, key: string, index: number, move: (key: string, to: number) => void) {
  if (event.altKey && event.shiftKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
    if (keepsTextShortcut(event.target)) return
    event.preventDefault()
    event.stopPropagation()
    move(key, index + (event.key === "ArrowUp" ? -1 : 1))
  }
}

export function LineItems() {
  const { doc, actions, announce, setDragging, paperScale } = useEditor()
  const { mode, layout } = usePaper()
  const showDisc = useShowDiscount(doc.lines)
  const keys = useMemo(() => doc.lines.map((line) => line.key), [doc.lines])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(HandleKeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const position = (id: string | number) => keys.indexOf(String(id)) + 1
  const announcements: Announcements = {
    onDragStart: ({ active }) => COPY.A01(position(active.id), keys.length),
    onDragOver: ({ active, over }) => (over ? COPY.A02(position(active.id), position(over.id), keys.length) : undefined),
    onDragEnd: ({ over }) => (over ? COPY.A03(position(over.id), keys.length) : undefined),
    onDragCancel: ({ active }) => COPY.A04(position(active.id), position(active.id)),
  }

  // The paper is drawn with transform: scale(); the row moves in its unscaled pixels.
  const unscale: Modifier = ({ transform }) => ({ ...transform, x: transform.x / paperScale, y: transform.y / paperScale })

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragging(false)
    if (!over || active.id === over.id) return
    actions.moveLine(String(active.id), keys.indexOf(String(over.id)))
  }

  const body =
    layout === "stacked" ? <LineCards /> : <LineTable showDisc={showDisc} />

  if (mode === "preview") return body
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={layout === "sheet" && paperScale !== 1 ? [unscale] : undefined}
      accessibility={{ announcements, screenReaderInstructions: { draggable: COPY.dndInstructions } }}
      onDragStart={() => {
        setDragging(true)
        announce("")
      }}
      onDragCancel={() => setDragging(false)}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={keys} strategy={verticalListSortingStrategy}>
        {body}
      </SortableContext>
    </DndContext>
  )
}

// ─── Sheet layout: the PDF's table ───

function LineTable({ showDisc }: { showDisc: boolean }) {
  const { doc } = useEditor()
  const { mode } = usePaper()
  const widths = showDisc ? PAPER.items.withDiscount : PAPER.items.plain
  const columns = widths.length
  return (
    <table
      className="w-full border-collapse"
      style={{ tableLayout: "fixed", marginBottom: PAPER.items.gap }}
      data-section="lines"
    >
      <caption className="sr-only">{COPY.aLinesCaption}</caption>
      <colgroup>
        {widths.map((w, i) => (
          <col key={i} style={{ width: w }} />
        ))}
      </colgroup>
      <thead>
        <tr>
          <th scope="col" style={headerCell("left")}>
            {SHEET_LABELS.description}
          </th>
          <th scope="col" style={headerCell("center")}>
            {SHEET_LABELS.qty}
          </th>
          <th scope="col" style={headerCell("right")}>
            {SHEET_LABELS.rate}
          </th>
          {showDisc && (
            <th scope="col" style={headerCell("right")}>
              {SHEET_LABELS.disc}
            </th>
          )}
          <th scope="col" style={headerCell("right")}>
            {SHEET_LABELS.amount}
          </th>
        </tr>
      </thead>
      <tbody>
        {doc.lines.map((line, index) => {
          const heading = headingAt(doc.lines, index)
          return (
            <Fragment key={line.key}>
              {heading !== null && <HeadingRow line={line} index={index} label={heading} columns={columns} />}
              {mode === "edit" ? (
                <SortableLineRow line={line} index={index} showDisc={showDisc} />
              ) : (
                <LineRowView line={line} index={index} showDisc={showDisc} />
              )}
            </Fragment>
          )
        })}
        {mode === "edit" && <LinesFooterRows columns={columns} />}
      </tbody>
    </table>
  )
}

/**
 * The bold heading a run of lines prints under (the PDF's group row: a cell across the table, Noto Sans Bold 10, the
 * row rule under it). In Edit it is a field: renaming it renames the whole run; clearing it removes the heading.
 */
function HeadingField({ line, index, label }: { line: SheetLine; index: number; label: string }) {
  const { doc, actions, issues } = useEditor()
  const { mode } = usePaper()
  if (mode === "preview") return <span>{label}</span>
  const issue = headingRun(doc.lines, index)
    .map((key) => fieldIssue(issues, lineField(key, "groupLabel")))
    .find((found) => found !== undefined)
  return (
    <EditableText
      field={lineField(line.key, "groupLabel")}
      value={line.groupLabel}
      onCommit={(value) => actions.renameHeading(line.key, value)}
      label={COPY.aHeading(index + 1)}
      maxLength={LIMITS.short}
      className="font-bold"
      issue={issue}
    />
  )
}

function HeadingRow({ line, index, label, columns }: { line: SheetLine; index: number; label: string; columns: number }) {
  return (
    <tr data-group-row={label}>
      <td
        colSpan={columns}
        className="[overflow-wrap:anywhere]"
        style={{
          textAlign: "left",
          fontWeight: 700,
          paddingTop: PAPER.items.groupPadTop,
          paddingBottom: PAPER.items.groupPadBottom,
          paddingLeft: CELL_X,
          paddingRight: CELL_X,
          borderBottom: `1px solid ${PAPER.color.rowRule}`,
        }}
      >
        <HeadingField line={line} index={index} label={label} />
      </td>
    </tr>
  )
}

function useLineCells(line: SheetLine, index: number) {
  const { figures, localFigures, serverFresh, currency, currencyCode, issues, actions, scale } = useEditor()
  const n = index + 1
  const short = line.description.split("\n")[0]?.slice(0, 40) ?? ""
  const amount = figures.lineAmounts[index] ?? 0
  const local = localFigures.lineAmounts[index] ?? 0
  const mismatch = serverFresh && Math.abs(amount - local) >= 10 ** -scale - 1e-9
  return {
    n,
    short,
    amountText: formatSheetAmount(currency, amount),
    mismatch,
    currency,
    currencyCode,
    issues,
    actions,
  }
}

function LineRowView({ line, index, showDisc }: { line: SheetLine; index: number; showDisc: boolean }) {
  const { amountText, currency } = useLineCells(line, index)
  return (
    <tr>
      <td style={bodyCell("left")} className="whitespace-pre-wrap [overflow-wrap:anywhere]">
        {line.description}
      </td>
      <td style={bodyCell("center")}>{line.quantity}</td>
      <td style={bodyCell("right")}>{formatSheetAmount(currency, line.unitPrice)}</td>
      {showDisc && (
        <td style={bodyCell("right")}>
          {line.discountPercent && line.discountPercent > 0 ? percentLabel(line.discountPercent) : ""}
        </td>
      )}
      <td style={bodyCell("right")}>{amountText}</td>
    </tr>
  )
}

function SortableLineRow({ line, index, showDisc }: { line: SheetLine; index: number; showDisc: boolean }) {
  const { doc, actions } = useEditor()
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: line.key,
  })
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    position: "relative",
    zIndex: isDragging ? 2 : undefined,
  }
  return (
    <tr
      ref={setNodeRef}
      style={style}
      data-line={line.key}
      onKeyDown={(event) => rowKeyDown(event, line.key, index, actions.moveLine)}
      className={cn(
        "group/row hover:bg-[#fafaf7] focus-within:[&>td:first-child]:shadow-[inset_2px_0_0_#3f6212]",
        isDragging && "bg-white shadow-lg",
      )}
    >
      <LineCells
        line={line}
        index={index}
        showDisc={showDisc}
        isLast={index === doc.lines.length - 1}
        nextKey={doc.lines[index + 1]?.key}
        handle={
          <DragHandle
            line={line}
            index={index}
            setRef={setActivatorNodeRef}
            attributes={attributes as unknown as Record<string, unknown>}
            listeners={listeners as Record<string, (event: unknown) => void> | undefined}
          />
        }
      />
    </tr>
  )
}

function LineCells({
  line,
  index,
  showDisc,
  nextKey,
  handle,
  isLast,
}: {
  line: SheetLine
  index: number
  showDisc: boolean
  nextKey?: string
  handle: ReactNode
  isLast: boolean
}) {
  const { n, short, amountText, mismatch, currency, currencyCode, issues, actions } = useLineCells(line, index)
  const { requestFocus } = useEditor()
  return (
    <>
      <td style={bodyCell("left")} className="relative">
        <div className="absolute top-[6px] right-full mr-[10px] flex items-center">{handle}</div>
        <EditableText
          field={lineField(line.key, "description")}
          value={line.description}
          onCommit={(value) => actions.updateLine(line.key, { description: value }, COPY.hChange(FIELD_LABELS.description))}
          label={COPY.aLineDescription(n)}
          maxLength={LIMITS.description}
          multiline
          enter="commit"
          previewAs="pre"
          placeholder={COPY.lineDescription}
          onEnter={() => {
            if (nextKey) requestFocus(lineField(nextKey, "description"))
          }}
          onLeave={() => actions.leaveLine(line.key)}
          className="[overflow-wrap:anywhere]"
          issue={fieldIssue(issues, lineField(line.key, "description"))}
        />
        {line.kind === "task" && <TaskChip line={line} />}
        {line.kind === "group" && <GroupChip line={line} />}
      </td>
      <td style={bodyCell("center")}>
        <EditableNumber
          field={lineField(line.key, "quantity")}
          value={line.quantity}
          kind="integer"
          display={line.quantity > 0 ? String(line.quantity) : ""}
          align="center"
          label={COPY.aLineQty(n, short)}
          onCommit={(value) =>
            actions.updateLine(line.key, { quantity: value ?? 0 }, COPY.hChange(FIELD_LABELS.quantity))
          }
          issue={fieldIssue(issues, lineField(line.key, "quantity"))}
        />
      </td>
      <td style={bodyCell("right")}>
        <EditableNumber
          field={lineField(line.key, "unitPrice")}
          value={line.unitPrice}
          kind="money"
          currencyCode={currencyCode}
          display={formatSheetAmount(currency, line.unitPrice)}
          label={COPY.aLineRate(n, short)}
          onCommit={(value) =>
            actions.updateLine(line.key, { unitPrice: value ?? 0 }, COPY.hChange(FIELD_LABELS.unitPrice))
          }
          issue={fieldIssue(issues, lineField(line.key, "unitPrice"))}
        />
      </td>
      {showDisc && (
        <td style={bodyCell("right")}>
          {line.discountPercent !== null && (
            <EditableNumber
              field={lineField(line.key, "discountPercent")}
              value={line.discountPercent}
              kind="percent"
              display={line.discountPercent > 0 ? percentLabel(line.discountPercent) : ""}
              label={COPY.aLineDiscount(n, short)}
              onCommit={(value) =>
                actions.updateLine(
                  line.key,
                  { discountPercent: value === null || value === 0 ? null : value },
                  COPY.hChange(FIELD_LABELS.discountPercent),
                )
              }
              issue={fieldIssue(issues, lineField(line.key, "discountPercent"))}
            />
          )}
        </td>
      )}
      <td style={bodyCell("right")} className="relative">
        <span className="tabular-nums">{amountText}</span>
        {mismatch && <MismatchDot server={amountText} />}
        <div className="absolute top-[4px] left-full ml-[10px] flex items-center gap-1">
          <RowMenu line={line} index={index} isLast={isLast} />
        </div>
      </td>
    </>
  )
}

function MismatchDot({ server }: { server: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            data-editor-only
            role="img"
            aria-label={COPY.serverAmount(server)}
            className="ml-1 inline-block size-1.5 rounded-full bg-amber-500 align-middle"
          />
        }
      />
      <TooltipContent>{COPY.serverAmount(server)}</TooltipContent>
    </Tooltip>
  )
}

function DragHandle({
  line,
  index,
  setRef,
  attributes,
  listeners,
}: {
  line: SheetLine
  index: number
  setRef: (element: HTMLElement | null) => void
  attributes: Record<string, unknown>
  listeners: Record<string, (event: unknown) => void> | undefined
}) {
  const { actions } = useEditor()
  const keyListener = listeners?.onKeyDown
  return (
    <button
      ref={setRef}
      type="button"
      data-field={`lines.${line.key}.handle`}
      {...attributes}
      {...listeners}
      aria-label={COPY.dragHandle(index + 1, line.description.split("\n")[0] ?? "")}
      onKeyDown={(event) => {
        if (event.key === "Delete" || event.key === "Backspace") {
          event.preventDefault()
          actions.removeLine(line.key)
          return
        }
        keyListener?.(event)
      }}
      className={cn(
        "flex size-7 cursor-grab touch-none items-center justify-center rounded-md text-[rgb(110,110,110)] outline-none hover:bg-black/5 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-[#3f6212] active:cursor-grabbing",
        controlReveal,
      )}
    >
      <GripVertical className="size-3.5" aria-hidden />
    </button>
  )
}

function RowMenu({ line, index, isLast }: { line: SheetLine; index: number; isLast: boolean }) {
  const { actions, requestFocus } = useEditor()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={COPY.rowMenu(index + 1)}
            className={cn("text-[rgb(110,110,110)] hover:bg-black/5 aria-expanded:opacity-100", controlReveal)}
          />
        }
      >
        <MoreHorizontal aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onClick={() => actions.addLineBelow(line.key)}>
          <ListPlus aria-hidden />
          {COPY.addLineBelow}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => actions.duplicateLine(line.key)}>
          <Copy aria-hidden />
          {COPY.duplicateLine}
        </DropdownMenuItem>
        {line.discountPercent === null ? (
          <DropdownMenuItem
            onClick={() => {
              actions.updateLine(line.key, { discountPercent: 0 }, COPY.hChange(FIELD_LABELS.discountPercent))
              requestFocus(lineField(line.key, "discountPercent"))
            }}
          >
            <Percent aria-hidden />
            {COPY.addLineDiscount}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            onClick={() =>
              actions.updateLine(line.key, { discountPercent: null }, COPY.hChange(FIELD_LABELS.discountPercent))
            }
          >
            <Percent aria-hidden />
            {COPY.removeLineDiscount}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem disabled={index === 0} onClick={() => actions.moveLine(line.key, index - 1)}>
          <ArrowUp aria-hidden />
          {COPY.moveUp}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={isLast} onClick={() => actions.moveLine(line.key, index + 1)}>
          <ArrowDown aria-hidden />
          {COPY.moveDown}
        </DropdownMenuItem>
        {line.kind === "group" && (
          <DropdownMenuItem onClick={() => actions.ungroupLine(line.key)}>
            <Ungroup aria-hidden />
            {COPY.ungroup}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={() => actions.removeLine(line.key)}>
          <Trash2 aria-hidden />
          {COPY.removeLine}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

/** Editor-only: where a task line came from, with Open task and the resets. Never printed. */
function TaskChip({ line }: { line: SheetLine }) {
  const { actions, client } = useEditor()
  const { mode } = usePaper()
  if (mode !== "edit" || !line.source || !line.taskId) return null
  const source = line.source
  const edited = taskLineEdited(line)
  const priceDiffers = line.unitPrice !== (source.price ?? 0)
  const descriptionDiffers = line.description !== source.title
  const project = projectNames(client).get(source.clientId) ?? null
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            data-editor-only
            className="mt-1 inline-flex max-w-full rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#3f6212]"
            aria-label={`${source.title}${edited ? `, ${COPY.edited}` : ""}`}
          />
        }
      >
        <Badge variant="outline" size="sm" className="max-w-full gap-1 font-sans text-[rgb(80,80,80)]">
          <ListChecks className="size-2.5" aria-hidden />
          <span className="truncate">{truncate(source.title, 28)}</span>
          {project && project !== line.description && <span className="truncate text-[rgb(110,110,110)]">· {project}</span>}
          {edited && (
            <span className="flex items-center gap-1 text-amber-700">
              <span className="size-1.5 rounded-full bg-amber-500" aria-hidden />
              {COPY.edited}
            </span>
          )}
        </Badge>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <div className="flex flex-col gap-0.5">
          <p className="text-sm font-medium text-foreground">{source.title}</p>
          <p className="text-xs text-muted-foreground">
            {COPY.taskMeta(project ?? "", source.periodName ?? COPY.noPeriod)}
          </p>
          <p className="text-xs text-muted-foreground">
            {source.price != null ? formatUsd(source.price) : COPY.noPrice}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <a
            href={`/dashboard/tasks/${encodeURIComponent(line.taskId)}`}
            target="_blank"
            rel="noopener"
            className={buttonVariants({ variant: "outline", size: "xs" })}
          >
            <ExternalLink aria-hidden />
            {COPY.openTask}
          </a>
          {priceDiffers && (
            <Button variant="ghost" size="xs" onClick={() => actions.resetTaskLine(line.key, "price")}>
              <RotateCcw aria-hidden />
              {COPY.resetPrice}
            </Button>
          )}
          {descriptionDiffers && (
            <Button variant="ghost" size="xs" onClick={() => actions.resetTaskLine(line.key, "description")}>
              <RotateCcw aria-hidden />
              {COPY.resetDescription}
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** Editor-only: the tasks a group line bills, with Ungroup. */
function GroupChip({ line }: { line: SheetLine }) {
  const { actions } = useEditor()
  const { mode } = usePaper()
  if (mode !== "edit") return null
  const members = line.members ?? []
  return (
    <Popover>
      <PopoverTrigger
        render={
          <button
            type="button"
            data-editor-only
            className="mt-1 inline-flex max-w-full rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#3f6212]"
          />
        }
      >
        <Badge variant="outline" size="sm" className="gap-1 font-sans text-[rgb(80,80,80)]">
          <ListChecks className="size-2.5" aria-hidden />
          {COPY.groupTasks(members.length)}
          {line.membersChanged && <TriangleAlert className="size-2.5 text-amber-600" aria-label={COPY.groupChangedWarning} />}
        </Badge>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80">
        {line.membersChanged && (
          <p className="flex items-start gap-1.5 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-1.5 text-xs text-amber-800 dark:text-amber-300">
            <TriangleAlert className="mt-0.5 size-3 shrink-0" aria-hidden />
            {COPY.groupChangedWarning}
          </p>
        )}
        <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto">
          {members.map((member) => (
            <li key={member.taskId} className="flex items-center justify-between gap-2 text-sm">
              <a
                href={`/dashboard/tasks/${encodeURIComponent(member.taskId)}`}
                target="_blank"
                rel="noopener"
                className="min-w-0 truncate text-foreground underline-offset-2 hover:underline"
                aria-label={`${COPY.openTask}: ${member.line.source?.title ?? member.line.description}`}
              >
                {member.line.source?.title ?? member.line.description}
              </a>
              <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                {member.line.source?.price != null ? formatUsd(member.line.source.price) : COPY.noPrice}
              </span>
            </li>
          ))}
        </ul>
        <Button variant="outline" size="xs" className="self-start" onClick={() => actions.ungroupLine(line.key)}>
          <Ungroup aria-hidden />
          {COPY.ungroup}
        </Button>
      </PopoverContent>
    </Popover>
  )
}

/** Edit only: + Add line / Add tasks…, the empty table's guidance, and the loading rows. */
function LinesFooterRows({ columns }: { columns: number }) {
  const { doc, tasks, tasksLoading } = useEditor()
  if (doc.lines.length === 0 && tasksLoading) {
    return (
      <>
        {[0, 1, 2].map((i) => (
          <tr key={`skeleton-${i}`} aria-hidden>
            <td colSpan={columns} style={bodyCell("left")}>
              <Skeleton className="h-4 w-full bg-[rgb(240,240,236)]" />
            </td>
          </tr>
        ))}
      </>
    )
  }
  return (
    <>
      {doc.lines.length === 0 && (
        <tr data-editor-only>
          <td colSpan={columns} style={{ ...bodyCell("left"), color: PAPER.color.label }}>
            <EmptyLines hasTasks={(tasks?.length ?? 0) > 0} />
          </td>
        </tr>
      )}
      <tr data-editor-only>
        <td colSpan={columns} style={{ paddingTop: 6, paddingBottom: 2 }}>
          <AddLineButtons />
        </td>
      </tr>
    </>
  )
}

function EmptyLines({ hasTasks }: { hasTasks: boolean }) {
  const { nothingLeft, actions } = useEditor()
  return (
    <div className="flex flex-col gap-1.5 py-1 font-sans text-[13px]">
      {hasTasks ? (
        <p>{COPY.emptyLines}</p>
      ) : (
        <p>
          {nothingLeft} {COPY.emptyLinesByHand}
        </p>
      )}
      {hasTasks && (
        <div className="flex gap-1.5">
          <Button variant="outline" size="xs" onClick={() => actions.openSection("tasks")}>
            <ListChecks aria-hidden />
            {COPY.pickTasks}
          </Button>
        </div>
      )}
    </div>
  )
}

function AddLineButtons() {
  const { doc, actions } = useEditor()
  const full = doc.lines.length >= LIMITS.lines
  const add = (
    <Button
      variant="ghost"
      size="sm"
      aria-disabled={full || undefined}
      data-field="addLine"
      onClick={() => {
        if (!full) actions.addLine()
      }}
      className={cn(
        "h-7 gap-1 px-1.5 font-sans font-medium text-[#3f6212] hover:bg-[#3f6212]/8 hover:text-[#3f6212]",
        full && "cursor-not-allowed opacity-50",
      )}
    >
      <Plus className="size-3.5" aria-hidden />
      {COPY.addLine.replace(/^\+ /, "")}
    </Button>
  )
  return (
    <div className="flex items-center gap-2 font-sans">
      {full ? (
        <Tooltip>
          <TooltipTrigger render={<span className="inline-flex" />}>{add}</TooltipTrigger>
          <TooltipContent>{COPY.V17}</TooltipContent>
        </Tooltip>
      ) : (
        add
      )}
      <button
        type="button"
        onClick={() => actions.openSection("tasks")}
        className="rounded text-[12.5px] text-[rgb(90,90,90)] underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[#3f6212]"
      >
        {COPY.addTasks}
      </button>
    </div>
  )
}

// ─── Stacked layout (phone): one card per line ───

function LineCards() {
  const { doc } = useEditor()
  const { mode } = usePaper()
  const showDisc = useShowDiscount(doc.lines)
  return (
    <div className="flex flex-col gap-2" data-section="lines">
      <div role="list" aria-label={COPY.aLinesCaption} className="flex flex-col gap-2">
        {doc.lines.map((line, index) => {
          const heading = headingAt(doc.lines, index)
          return (
            <Fragment key={line.key}>
              {heading !== null && (
                <div role="listitem" data-group-row={heading} className="pt-2 font-bold [overflow-wrap:anywhere]">
                  <HeadingField line={line} index={index} label={heading} />
                </div>
              )}
              {mode === "edit" ? (
                <SortableLineCard line={line} index={index} showDisc={showDisc} />
              ) : (
                <LineCardView line={line} index={index} />
              )}
            </Fragment>
          )
        })}
      </div>
      {mode === "edit" && (
        <>
          {doc.lines.length === 0 && <EmptyLinesCard />}
          <AddLineButtons />
        </>
      )}
    </div>
  )
}

function EmptyLinesCard() {
  const { tasks, tasksLoading } = useEditor()
  if (tasksLoading) return <Skeleton className="h-16 w-full bg-[rgb(240,240,236)]" />
  return (
    <div className="rounded-md border border-dashed border-[rgb(200,200,195)] px-3 py-2 text-[rgb(110,110,110)]">
      <EmptyLines hasTasks={(tasks?.length ?? 0) > 0} />
    </div>
  )
}

function LineCardView({ line, index }: { line: SheetLine; index: number }) {
  const { amountText, currency } = useLineCells(line, index)
  return (
    <div role="listitem" className="border-b border-[rgb(235,235,235)] pb-2">
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{line.description}</p>
      <p className="mt-1 flex justify-between gap-2 text-[13px] text-[rgb(80,80,80)]">
        <span>
          {line.quantity} × {formatSheetAmount(currency, line.unitPrice)}
          {line.discountPercent && line.discountPercent > 0 ? ` · −${percentLabel(line.discountPercent)}` : ""}
        </span>
        <span className="font-medium text-black tabular-nums">{amountText}</span>
      </p>
    </div>
  )
}

function SortableLineCard({ line, index, showDisc }: { line: SheetLine; index: number; showDisc: boolean }) {
  const { doc, actions, issues } = useEditor()
  const { n, short, amountText, mismatch, currency, currencyCode } = useLineCells(line, index)
  const { requestFocus } = useEditor()
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: line.key,
  })
  const nextKey = doc.lines[index + 1]?.key
  return (
    <div
      ref={setNodeRef}
      role="listitem"
      aria-label={COPY.aLineCard(n, short)}
      data-line={line.key}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      onKeyDown={(event) => rowKeyDown(event, line.key, index, actions.moveLine)}
      className={cn(
        "group/row rounded-md border border-[rgb(230,230,225)] bg-white p-2.5",
        isDragging && "relative z-10 shadow-lg",
      )}
    >
      <div className="flex items-start gap-1.5">
        <DragHandle
          line={line}
          index={index}
          setRef={setActivatorNodeRef}
          attributes={attributes as unknown as Record<string, unknown>}
          listeners={listeners as Record<string, (event: unknown) => void> | undefined}
        />
        <div className="min-w-0 flex-1">
          <EditableText
            field={lineField(line.key, "description")}
            value={line.description}
            onCommit={(value) =>
              actions.updateLine(line.key, { description: value }, COPY.hChange(FIELD_LABELS.description))
            }
            label={COPY.aLineDescription(n)}
            maxLength={LIMITS.description}
            multiline
            enter="commit"
            previewAs="pre"
            placeholder={COPY.lineDescription}
            onEnter={() => {
              if (nextKey) requestFocus(lineField(nextKey, "description"))
            }}
            onLeave={() => actions.leaveLine(line.key)}
            issue={fieldIssue(issues, lineField(line.key, "description"))}
          />
          {line.kind === "task" && <TaskChip line={line} />}
          {line.kind === "group" && <GroupChip line={line} />}
        </div>
        <RowMenu line={line} index={index} isLast={index === doc.lines.length - 1} />
      </div>
      <div className="mt-2 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 pl-8 text-[15px]">
        <span className="text-[11px] font-bold text-[rgb(110,110,110)] uppercase">{SHEET_LABELS.qty}</span>
        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon-sm"
            className="size-9"
            aria-label={COPY.qtyDecrease}
            onClick={() =>
              actions.updateLine(line.key, { quantity: Math.max(1, line.quantity - 1) }, COPY.hChange(FIELD_LABELS.quantity))
            }
          >
            <Minus aria-hidden />
          </Button>
          <div className="w-16">
            <EditableNumber
              field={lineField(line.key, "quantity")}
              value={line.quantity}
              kind="integer"
              display={line.quantity > 0 ? String(line.quantity) : ""}
              align="center"
              label={COPY.aLineQty(n, short)}
              onCommit={(value) =>
                actions.updateLine(line.key, { quantity: value ?? 0 }, COPY.hChange(FIELD_LABELS.quantity))
              }
              issue={fieldIssue(issues, lineField(line.key, "quantity"))}
              className="h-9 text-[16px]"
            />
          </div>
          <Button
            variant="outline"
            size="icon-sm"
            className="size-9"
            aria-label={COPY.qtyIncrease}
            onClick={() =>
              actions.updateLine(
                line.key,
                { quantity: Math.min(LIMITS.quantity, line.quantity + 1) },
                COPY.hChange(FIELD_LABELS.quantity),
              )
            }
          >
            <Plus aria-hidden />
          </Button>
        </div>
        <span className="text-[11px] font-bold text-[rgb(110,110,110)] uppercase">{SHEET_LABELS.rate}</span>
        <EditableNumber
          field={lineField(line.key, "unitPrice")}
          value={line.unitPrice}
          kind="money"
          currencyCode={currencyCode}
          display={formatSheetAmount(currency, line.unitPrice)}
          align="left"
          label={COPY.aLineRate(n, short)}
          onCommit={(value) => actions.updateLine(line.key, { unitPrice: value ?? 0 }, COPY.hChange(FIELD_LABELS.unitPrice))}
          issue={fieldIssue(issues, lineField(line.key, "unitPrice"))}
          className="h-9 text-[16px]"
        />
        {showDisc && line.discountPercent !== null && (
          <>
            <span className="text-[11px] font-bold text-[rgb(110,110,110)] uppercase">{SHEET_LABELS.disc}</span>
            <EditableNumber
              field={lineField(line.key, "discountPercent")}
              value={line.discountPercent}
              kind="percent"
              display={line.discountPercent > 0 ? percentLabel(line.discountPercent) : ""}
              align="left"
              label={COPY.aLineDiscount(n, short)}
              onCommit={(value) =>
                actions.updateLine(
                  line.key,
                  { discountPercent: value === null || value === 0 ? null : value },
                  COPY.hChange(FIELD_LABELS.discountPercent),
                )
              }
              issue={fieldIssue(issues, lineField(line.key, "discountPercent"))}
              className="h-9 text-[16px]"
            />
          </>
        )}
        <span className="text-[11px] font-bold text-[rgb(110,110,110)] uppercase">{SHEET_LABELS.amount}</span>
        <span className="font-semibold tabular-nums">
          {amountText}
          {mismatch && <MismatchDot server={amountText} />}
        </span>
      </div>
    </div>
  )
}
