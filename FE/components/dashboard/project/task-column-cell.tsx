"use client"

import { useState } from "react"

import type { TaskColumnView } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Checkbox } from "@/components/ui/checkbox"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import FootageCell, { type CellSaveFailure } from "@/components/dashboard/project/footage-cell"

/** The empty option of a SELECT — "no value", which clears the cell. */
const NONE = "__none__"

/**
 * VX-TASK-COLUMN-MENU-001 — one task's cell for one custom column. Each type is edited as itself: a date with a date
 * field, a select from its own list, a checkbox as a box. The server validates the same shapes, so a cell can't store
 * what the column can't hold.
 */
export default function TaskColumnCell({
  column,
  value,
  canManage,
  onSave,
  onPickRawFiles,
  workspaceId,
  onReload,
}: {
  column: TaskColumnView
  /** The stored value, or null when the cell is empty. */
  value: string | null
  canManage: boolean
  /** Resolves to what went wrong, or null once saved. An empty string clears the cell. */
  onSave: (next: string) => Promise<CellSaveFailure | null>
  /** LINK columns only — "Choose raw files" opens the project's storage folders, on `link` when reopening. */
  onPickRawFiles: (link?: { folderId: string; assetId: string | null; label: string }) => void
  /** LINK columns only — "Download all" on a linked folder. */
  workspaceId: string | null
  /** VX-RESOURCE-CONFLICT-001 — passed through to the link cell. */
  onReload?: () => void
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const [error, setError] = useState<CellSaveFailure | null>(null)
  const [busy, setBusy] = useState(false)

  async function commit(next: string) {
    setBusy(true)
    const failure = await onSave(next)
    setBusy(false)
    if (failure) {
      setError(failure)
      return
    }
    setError(null)
    setDraft(null)
  }

  if (column.type === "CHECKBOX") {
    return (
      <span className="flex items-center" title={error?.message}>
        <Checkbox
          aria-label={column.name}
          checked={value === "true"}
          disabled={!canManage || busy}
          onCheckedChange={(checked) => void commit(checked ? "true" : "false")}
        />
      </span>
    )
  }

  if (column.type === "SELECT") {
    if (!canManage) {
      return <span className="truncate text-xs text-muted-foreground">{value ?? "—"}</span>
    }
    return (
      <Select
        value={value ?? NONE}
        onValueChange={(next) => next && void commit(next === NONE ? "" : String(next))}
      >
        <SelectTrigger className="h-7 w-full text-xs" aria-label={column.name} disabled={busy}>
          <SelectValue>{value ?? "—"}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>—</SelectItem>
          {column.options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    )
  }

  if (column.type === "LINK") {
    // VX-TASK-FOOTAGE-*: a "Link / Raw files" column is the Raw footage cell under another name, so it is the same
    // component — one menu, one address form, one set of link actions.
    return (
      <FootageCell
        label={column.name}
        value={value}
        canManage={canManage}
        onSave={onSave}
        onPickRawFiles={onPickRawFiles}
        workspaceId={workspaceId}
        onReload={onReload}
      />
    )
  }

  if (draft !== null) {
    return (
      <span className="flex min-w-0 flex-col">
        <input
          autoFocus
          type={column.type === "DATE" ? "date" : column.type === "NUMBER" ? "number" : "text"}
          value={draft}
          disabled={busy}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commit(draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void commit(draft)
            if (e.key === "Escape") {
              setDraft(null)
              setError(null)
            }
          }}
          placeholder={column.name}
          aria-label={column.name}
          aria-invalid={error ? true : undefined}
          className="h-7 w-full rounded border border-ring bg-background px-1.5 text-xs outline-none"
        />
        {error && <span className="truncate text-[11px] text-destructive">{error.message}</span>}
      </span>
    )
  }

  if (value === null) {
    if (!canManage) return <span className="text-xs text-muted-foreground">—</span>
    return (
      <button
        type="button"
        onClick={() => setDraft("")}
        className="text-left text-xs text-muted-foreground hover:text-foreground"
      >
        Add
      </button>
    )
  }

  return (
    <button
      type="button"
      disabled={!canManage}
      onClick={() => setDraft(value)}
      title={value}
      className={cn("block w-full truncate text-left text-xs", canManage ? "hover:text-foreground" : "cursor-default")}
    >
      {column.type === "DATE" ? new Date(`${value}T00:00:00`).toLocaleDateString([], { month: "short", day: "numeric" }) : value}
    </button>
  )
}
