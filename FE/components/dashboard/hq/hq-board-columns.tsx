"use client"

import { useState } from "react"
import Link from "next/link"
import { FileText, MoreHorizontal, Plus } from "lucide-react"

import type { HqItem, HqStage } from "@/lib/api"
import { resolveDrop } from "@/lib/hq-board"
import { formatRelativeTime } from "@/lib/notification-meta"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Kanban,
  KanbanBoard,
  KanbanColumn,
  KanbanColumnContent,
  KanbanItem,
  KanbanItemHandle,
  KanbanOverlay,
} from "@/components/reui/kanban"
import HqPersonAvatar from "@/components/dashboard/hq/hq-person-avatar"

export type StageAction = { kind: "new-stage" } | { kind: "rename-stage" | "delete-stage"; stage: HqStage }

/**
 * The HQ board's columns (VX-D22): a stage per column, its cards, the inline "Add item" composer. Dragging reports the
 * resolved drop (stage + position) through `onMove`; the board owns the data.
 */
export default function HqBoardColumns({
  boardId,
  stages,
  columns,
  items,
  canDrag,
  canEditStages,
  composerStage,
  onComposerStageChange,
  onAddItem,
  onMove,
  onStageAction,
}: {
  boardId: string
  stages: HqStage[]
  /** The shown cards per stage, already filtered and ordered. */
  columns: Record<string, HqItem[]>
  /** Every card on the board, for the drag overlay and the no-op check. */
  items: HqItem[]
  canDrag: boolean
  canEditStages: boolean
  composerStage: string | null
  onComposerStageChange: (stageId: string | null) => void
  onAddItem: (stageId: string, title: string) => Promise<void>
  onMove: (itemId: string, stageId: string, position: number) => void
  onStageAction: (action: StageAction) => void
}) {
  return (
    <Kanban
      value={columns}
      onValueChange={() => {
        // The board's order lives on the server; `onDragEnd` applies a drop locally at once, then reloads to confirm.
      }}
      getItemValue={(item: HqItem) => item.id}
      onDragEnd={(event) => {
        if (!event.over) return
        const itemId = String(event.active.id)
        const item = items.find((i) => i.id === itemId)
        const drop = resolveDrop(stages, columns, item, String(event.over.id))
        if (drop) onMove(itemId, drop.stageId, drop.position)
      }}
      disabled={!canDrag}
    >
      <KanbanBoard className="flex items-start gap-3 overflow-x-auto pb-3">
        {stages.map((stage) => (
          <KanbanColumn
            key={stage.id}
            value={stage.id}
            locked
            className="flex max-h-[calc(100dvh-18rem)] min-h-64 w-[264px] shrink-0 flex-col rounded-xl bg-muted/60 p-2.5"
          >
            <StageHeader
              stage={stage}
              count={columns[stage.id]?.length ?? 0}
              canEdit={canEditStages}
              onAction={onStageAction}
            />
            <KanbanColumnContent value={stage.id} className="min-h-0 flex-1 gap-2.5 overflow-y-auto p-0.5">
              {(columns[stage.id] ?? []).map((item) => (
                <KanbanItem key={item.id} value={item.id}>
                  <KanbanItemHandle>
                    <ItemCard item={item} boardId={boardId} />
                  </KanbanItemHandle>
                </KanbanItem>
              ))}
              {composerStage === stage.id && (
                <ItemComposer
                  onCancel={() => onComposerStageChange(null)}
                  onSubmit={async (title) => {
                    onComposerStageChange(null)
                    await onAddItem(stage.id, title)
                  }}
                />
              )}
            </KanbanColumnContent>
            <button
              type="button"
              onClick={() => onComposerStageChange(stage.id)}
              className="mt-2 flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
            >
              <Plus className="size-3.5" />
              Add item
            </button>
          </KanbanColumn>
        ))}
        {canEditStages && (
          <Button
            variant="ghost"
            className="mt-1 shrink-0 gap-1.5 text-muted-foreground"
            onClick={() => onStageAction({ kind: "new-stage" })}
          >
            <Plus className="size-4" />
            Add stage
          </Button>
        )}
      </KanbanBoard>
      <KanbanOverlay>
        {({ value, variant }) => {
          if (variant !== "item") return null
          const item = items.find((i) => i.id === value)
          return item ? <ItemCard item={item} boardId={boardId} /> : null
        }}
      </KanbanOverlay>
    </Kanban>
  )
}

function StageHeader({
  stage,
  count,
  canEdit,
  onAction,
}: {
  stage: HqStage
  count: number
  canEdit: boolean
  onAction: (action: StageAction) => void
}) {
  return (
    <div className="flex items-center gap-2 px-1 pb-2.5">
      <span className="text-sm font-semibold text-foreground">{stage.name}</span>
      <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
      {canEdit && (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`${stage.name} options`}
            className="ml-auto rounded-md p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
          >
            <MoreHorizontal className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => onAction({ kind: "rename-stage", stage })}>Rename</DropdownMenuItem>
            <DropdownMenuItem className="text-destructive" onClick={() => onAction({ kind: "delete-stage", stage })}>
              Delete stage
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  )
}

function formatDue(dueDate: string) {
  return new Date(`${dueDate}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

function ItemCard({ item, boardId }: { item: HqItem; boardId: string }) {
  return (
    <Link
      href={`/dashboard/hq/${encodeURIComponent(boardId)}/items/${encodeURIComponent(item.id)}`}
      className="flex w-full flex-col gap-2 rounded-lg border border-border bg-card p-3 text-left transition-colors hover:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <FileText className="size-4 text-muted-foreground" />
      <span className="text-sm font-semibold text-foreground">{item.title}</span>
      <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        {item.assignee && <HqPersonAvatar person={item.assignee} title={item.assignee.name} />}
        {item.dueDate ? `Due ${formatDue(item.dueDate)} · ` : ""}
        Updated {formatRelativeTime(item.updatedAt)}
      </span>
    </Link>
  )
}

/** Inline "Add item": a card is only created once it has a name, so an abandoned one leaves nothing behind. */
function ItemComposer({ onCancel, onSubmit }: { onCancel: () => void; onSubmit: (title: string) => Promise<void> }) {
  const [title, setTitle] = useState("")
  const [busy, setBusy] = useState(false)
  return (
    <form
      className="flex flex-col gap-1.5 rounded-lg border border-border bg-card p-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!title.trim() || busy) return
        setBusy(true)
        void onSubmit(title.trim())
      }}
    >
      <Input
        autoFocus
        value={title}
        maxLength={200}
        aria-label="Item name"
        placeholder="Name this item…"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
        onBlur={() => !title.trim() && onCancel()}
        className="h-8"
      />
      <div className="flex justify-end gap-1.5">
        <Button type="button" size="xs" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="xs" disabled={!title.trim() || busy}>
          Add
        </Button>
      </div>
    </form>
  )
}
