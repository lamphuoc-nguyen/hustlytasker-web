"use client"

import { useId, useState } from "react"
import { Plus, X } from "lucide-react"

import { ApiError } from "@/lib/api"
import type { TaskColumnType, TaskColumnView } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"

export const TASK_COLUMN_TYPE_LABELS: Record<TaskColumnType, string> = {
  TEXT: "Text",
  NUMBER: "Number",
  DATE: "Date",
  LINK: "Link / Raw files",
  SELECT: "Select",
  CHECKBOX: "Checkbox",
}

/** The menu's order, as drawn. */
export const TASK_COLUMN_TYPES: TaskColumnType[] = ["TEXT", "NUMBER", "DATE", "LINK", "SELECT", "CHECKBOX"]

const TYPE_HINTS: Record<TaskColumnType, string> = {
  TEXT: "Any short note — up to 500 characters.",
  NUMBER: "A number, stored as you'd sort it.",
  DATE: "One date per task.",
  LINK: "A full web address, or one of this project's raw-files folders.",
  SELECT: "One of the choices below.",
  CHECKBOX: "Ticked or not.",
}

/** Said on create, in the type's tip: a column's type never changes. */
const TYPE_FIXED = "The type is fixed once the column exists: everything stored under it is kept in that type's shape."

/** VX-TASK-COLUMN-CREATE-001 — the Link column is "a resource column" in the design's words; the rest say their type. */
const CREATE_TITLES: Record<TaskColumnType, string> = {
  TEXT: "Create text column",
  NUMBER: "Create number column",
  DATE: "Create date column",
  LINK: "Create resource column",
  SELECT: "Create select column",
  CHECKBOX: "Create checkbox column",
}

/** A placeholder is an example, not a default — nothing is submitted unless it's typed. */
const NAME_PLACEHOLDERS: Record<TaskColumnType, string> = {
  TEXT: "Hook",
  NUMBER: "Budget",
  DATE: "Posting date",
  LINK: "Raw footage",
  SELECT: "Platform",
  CHECKBOX: "Approved by client",
}

/**
 * VX-TASK-COLUMN-CREATE-001 — the name form behind the type menu, and the same form for renaming. The type is shown
 * but never editable after creation: every value already in the column was stored in that type's shape.
 */
export default function TaskColumnDialog({
  type,
  column,
  onClose,
  onSubmit,
}: {
  /** Creating: the type picked from the menu. Renaming: ignored, the column's own type is used. */
  type: TaskColumnType
  /** Set when renaming an existing column. */
  column?: TaskColumnView
  onClose: () => void
  onSubmit: (values: { name: string; options?: string[] }) => Promise<void>
}) {
  const effectiveType = column?.type ?? type
  const nameId = useId()
  const [name, setName] = useState(column?.name ?? "")
  const [options, setOptions] = useState<string[]>(column?.options.length ? column.options : [""])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const needsOptions = effectiveType === "SELECT"
  const cleanOptions = options.map((o) => o.trim()).filter(Boolean)
  const canSubmit = name.trim().length > 0 && (!needsOptions || cleanOptions.length > 0)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!canSubmit) return
    setBusy(true)
    setError(null)
    try {
      await onSubmit({ name: name.trim(), ...(needsOptions ? { options: cleanOptions } : {}) })
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save the column.")
      setBusy(false)
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form className="flex flex-col gap-4" onSubmit={submit}>
          <DialogHeader>
            <DialogTitle>{column ? "Rename column" : CREATE_TITLES[effectiveType]}</DialogTitle>
            <DialogDescription>This column will be available on this project.</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={nameId} className="text-sm font-medium">
              Column name
            </label>
            <Input
              id={nameId}
              autoFocus
              value={name}
              maxLength={40}
              onChange={(e) => setName(e.target.value)}
              placeholder={NAME_PLACEHOLDERS[effectiveType]}
            />
            {/* The type is a value, so it stays; what it holds — and, on create, that it can't change — is its tip. */}
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>{TASK_COLUMN_TYPE_LABELS[effectiveType]}</span>
              <HelpTip
                topic={`the ${TASK_COLUMN_TYPE_LABELS[effectiveType]} type`}
                content={column ? TYPE_HINTS[effectiveType] : [TYPE_HINTS[effectiveType], TYPE_FIXED]}
              />
            </div>
          </div>

          {needsOptions && (
            <div className="flex flex-col gap-1.5 text-sm font-medium">
              <div className="flex items-center gap-1.5">
                <span>Choices</span>
                {column && (
                  <HelpTip
                    topic="Choices"
                    content="Removing a choice leaves the tasks that already hold it alone — the next edit of those cells picks from the new list."
                  />
                )}
              </div>
              {options.map((option, index) => (
                <span key={index} className="flex gap-2">
                  <Input
                    value={option}
                    maxLength={40}
                    onChange={(e) =>
                      setOptions((current) => current.map((o, i) => (i === index ? e.target.value : o)))
                    }
                    placeholder={index === 0 ? "e.g. TikTok" : "Another choice"}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove choice ${index + 1}`}
                    disabled={options.length === 1}
                    onClick={() => setOptions((current) => current.filter((_, i) => i !== index))}
                  >
                    <X className="size-3.5" />
                  </Button>
                </span>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="self-start gap-1.5"
                disabled={options.length >= 20}
                onClick={() => setOptions((current) => [...current, ""])}
              >
                <Plus className="size-3.5" />
                Add choice
              </Button>
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            {/* Cancel closes and nothing is written: the only call this dialog makes is in submit(), and Cancel (like
                Escape and the X) is refused while a create is already in flight, so it can't half-apply one. */}
            <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !canSubmit} className="gap-2">
              {busy && <Spinner className="size-4" />}
              {busy ? "Saving…" : column ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
