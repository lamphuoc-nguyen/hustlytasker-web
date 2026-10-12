"use client"

import { useRef, useState } from "react"
import { Plus, Trash2, X } from "lucide-react"

import type { HqField, HqItemDetail, ProfileMemberResponse, UpdateHqItemRequest } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { DateField } from "@/components/ui/date-field"

const NOBODY = "none"
const MAX_FIELDS = 20

/**
 * The item's name — click to rename; Enter saves, Esc cancels, an empty name isn't saved. Saved at most once per edit:
 * leaving the field after Enter/Esc doesn't save again (or save a cancelled edit).
 */
export function HqItemTitle({ title, onRename }: { title: string; onRename: (title: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(title)
  const finished = useRef(false)

  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => {
          finished.current = false
          setDraft(title)
          setEditing(true)
        }}
        title="Rename"
        className="w-fit rounded-md text-left font-heading text-xl font-semibold text-foreground hover:bg-muted/60"
      >
        {title}
      </button>
    )
  }

  function finish(save: boolean) {
    if (finished.current) return
    finished.current = true
    setEditing(false)
    const next = draft.trim()
    if (save && next && next !== title) void onRename(next)
  }

  return (
    <Input
      autoFocus
      value={draft}
      maxLength={200}
      aria-label="Item name"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(true)
        if (e.key === "Escape") finish(false)
      }}
      className="h-10 max-w-xl font-heading text-xl font-semibold"
    />
  )
}

/** Stage, assignee, due date and the team's own fields (VX-D23). */
export default function HqItemDetails({
  detail,
  members,
  onMoveStage,
  onSave,
  onDelete,
}: {
  detail: HqItemDetail
  members: ProfileMemberResponse[]
  onMoveStage: (stageId: string) => Promise<void>
  onSave: (payload: UpdateHqItemRequest) => Promise<void>
  onDelete?: () => void
}) {
  const item = detail.item
  const stageItems = detail.stages.map((s) => ({ value: s.id, label: s.name }))
  const assigneeItems = [
    { value: NOBODY, label: "Nobody" },
    ...members.map((m) => ({ value: m.userId, label: m.displayName || m.username })),
    // The current assignee even before (or without) the roster.
    ...(item.assignee && !members.some((m) => m.userId === item.assignee?.id)
      ? [{ value: item.assignee.id, label: item.assignee.name }]
      : []),
  ]

  return (
    <Card className="flex h-fit flex-col gap-4 p-4">
      <h2 className="text-sm font-semibold">Details</h2>

      <Field label="Stage">
        <SimpleSelect
          label="Stage"
          items={stageItems}
          value={item.stageId}
          onChange={(v) => v !== item.stageId && void onMoveStage(v)}
        />
      </Field>

      <Field label="Assignee">
        <SimpleSelect
          label="Assignee"
          items={assigneeItems}
          value={item.assignee?.id ?? NOBODY}
          onChange={(v) => {
            const next = v === NOBODY ? null : v
            if (next !== (item.assignee?.id ?? null)) void onSave({ assigneeId: next })
          }}
        />
      </Field>

      <Field label="Due date">
        {/* Picking (or clearing) a day is one deliberate act, so it saves straight away — no blur needed. */}
        <DateField
          aria-label="Due date"
          value={item.dueDate ?? ""}
          clearable
          onChange={(value) => {
            const next = value || null
            if (next !== item.dueDate) void onSave({ dueDate: next })
          }}
        />
      </Field>

      <CustomFields fields={item.fields} onSave={(fields) => onSave({ fields })} />

      {onDelete && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2 w-fit gap-1.5 text-destructive hover:text-destructive"
          onClick={onDelete}
        >
          <Trash2 className="size-3.5" />
          Delete item
        </Button>
      )}
    </Card>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </div>
  )
}

function SimpleSelect({
  label,
  items,
  value,
  onChange,
}: {
  label: string
  items: { value: string; label: string }[]
  value: string
  onChange: (value: string) => void
}) {
  return (
    <Select items={items} value={value} onValueChange={(v) => v && onChange(v as string)}>
      <SelectTrigger className="w-full" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/**
 * "Add field": the team's own label/value pairs (a link, an owner team, a format). The whole list is saved when an
 * input loses focus, without rows that have no label yet — so a half-typed row never reaches the server, and those
 * rows stay on screen when the saved list comes back.
 */
function CustomFields({ fields, onSave }: { fields: HqField[]; onSave: (fields: HqField[]) => Promise<void> }) {
  const [rows, setRows] = useState<HqField[]>(fields)
  const [synced, setSynced] = useState(fields)
  // Adopt the server's list when it changes (adjusted during render), keeping rows that are still being named.
  if (fields !== synced) {
    setSynced(fields)
    setRows([...fields, ...rows.filter((r) => !r.label.trim())])
  }

  const commit = (next: HqField[]) => {
    const clean = next.filter((f) => f.label.trim()).map((f) => ({ label: f.label.trim(), value: f.value.trim() }))
    if (JSON.stringify(clean) !== JSON.stringify(fields)) void onSave(clean)
  }
  const edit = (index: number, patch: Partial<HqField>) =>
    setRows(rows.map((r, j) => (j === index ? { ...r, ...patch } : r)))

  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, i) => (
        <div key={i} className="flex flex-col gap-1 rounded-lg border border-border p-2">
          <div className="flex items-center gap-1">
            <Input
              value={row.label}
              maxLength={40}
              placeholder="Field name"
              aria-label="Field name"
              className="h-7 text-xs font-medium"
              onChange={(e) => edit(i, { label: e.target.value })}
              onBlur={() => commit(rows)}
            />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${row.label || "field"}`}
              onClick={() => {
                const next = rows.filter((_, j) => j !== i)
                setRows(next)
                commit(next)
              }}
            >
              <X className="size-3.5" />
            </Button>
          </div>
          <Input
            value={row.value}
            maxLength={500}
            placeholder="Value"
            aria-label={`${row.label || "Field"} value`}
            className="h-8"
            onChange={(e) => edit(i, { value: e.target.value })}
            onBlur={() => commit(rows)}
          />
        </div>
      ))}
      {rows.length < MAX_FIELDS && (
        <Button
          variant="outline"
          size="sm"
          className="w-full gap-1.5"
          onClick={() => setRows([...rows, { label: "", value: "" }])}
        >
          <Plus className="size-3.5" />
          Add field
        </Button>
      )}
    </div>
  )
}
