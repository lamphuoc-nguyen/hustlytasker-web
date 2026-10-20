"use client"

import { useState } from "react"
import { ExternalLink, Pencil, Plus } from "lucide-react"

import { ApiError, bulkUpdateTasks } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import { parseTaskReferences, parseTaskResources } from "@/lib/task-resources"
import { readRawLink } from "@/components/dashboard/project/raw-files-picker"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { toast } from "@/components/ui/toast"

/** Backend TASK_VERSION_CONFLICT — someone else changed this task, so nothing was written. */
const TASK_VERSION_CONFLICT = 1128

/** Which subfield a row writes. The names are the bulk API's own, so nothing is translated on the way out. */
type Field = "linkRaw" | "linkBroll" | "scriptLink"

const LABELS: Record<Field, string> = {
  linkRaw: "Raw footage",
  linkBroll: "B-rolls",
  scriptLink: "Script",
}

function labelFor(value: string) {
  const own = readRawLink(value)
  if (own) return own.label
  try {
    return new URL(value).hostname.replace(/^www\./, "")
  } catch {
    return value
  }
}

function isFollowable(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === "http:" || url.protocol === "https:"
  } catch {
    return false
  }
}

/**
 * VX-TASK-DETAIL-001 — "Resources for this video". These three links already existed on every task, packed into
 * `Task.resources` / `Task.references`, and the only way to edit them was to hand-write the packed string. Here they
 * are what they are: three named fields.
 *
 * <p>Each one saves on its own through the bulk links API with this task's version, so the server merges that single
 * subfield and the other two are never rewritten by a save that wasn't about them.
 */
export default function TaskResourceLinks({
  task,
  canEdit,
  onSaved,
}: {
  task: TaskResponse
  canEdit: boolean
  /** Called with the task re-read after a save — the packed columns are parsed from it. */
  onSaved: () => void
}) {
  const resources = parseTaskResources(task.resources)
  const references = parseTaskReferences(task.references)
  const values: Record<Field, string> = {
    linkRaw: resources.raw,
    linkBroll: resources.broll,
    scriptLink: references.script,
  }

  const [editing, setEditing] = useState<Field | null>(null)
  const [draft, setDraft] = useState("")
  const [error, setError] = useState<{ message: string; conflict?: boolean } | null>(null)
  const [saving, setSaving] = useState(false)

  function start(field: Field) {
    setEditing(field)
    setDraft(values[field])
    setError(null)
  }

  function close() {
    setEditing(null)
    setError(null)
  }

  async function save(field: Field) {
    const next = draft.trim()
    if (next && !isFollowable(next)) {
      setError({ message: "Enter a valid https:// link. Your draft is kept." })
      return
    }
    setSaving(true)
    try {
      const res = await bulkUpdateTasks(task.workspaceId, {
        items: [{ taskId: task.id, version: task.version }],
        links: { [field]: next },
      })
      const row = res.data.results[0]
      if (row && !row.ok) {
        setError({ message: row.message ?? "Couldn't save the link.", conflict: row.code === TASK_VERSION_CONFLICT })
        return
      }
      close()
      onSaved()
      toast.add({ type: "success", title: `${LABELS[field]} saved`, description: "Saved to this task only." })
    } catch (err) {
      setError({ message: err instanceof ApiError ? err.message : "Couldn't save the link." })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border px-3.5 py-3">
      <div className="flex items-center gap-1.5">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Resources for this video</h3>
        {/* The project's own brief, raw library and brand guidelines are not repeated here — they belong to every task
            in the project and live above its task list. */}
        <HelpTip topic="Resources for this video" content="Shared project resources remain available above the task list." />
      </div>

      {(Object.keys(LABELS) as Field[]).map((field) => {
        const value = values[field]
        if (editing === field) {
          return (
            <div key={field} className="flex flex-col gap-1.5">
              <span className="text-xs text-muted-foreground">{LABELS[field]}</span>
              <input
                autoFocus
                value={draft}
                disabled={saving}
                onChange={(e) => {
                  setDraft(e.target.value)
                  setError(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void save(field)
                  if (e.key === "Escape") close()
                }}
                placeholder="https://..."
                aria-label={LABELS[field]}
                className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
              />
              {error && (
                <p className="text-xs text-destructive">
                  {error.conflict ? "This task changed. Reload to review the latest value." : error.message}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" disabled={saving} onClick={close}>
                  Cancel
                </Button>
                {error?.conflict ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      close()
                      onSaved()
                    }}
                  >
                    Reload
                  </Button>
                ) : (
                  <Button type="button" size="sm" disabled={saving} onClick={() => void save(field)}>
                    {saving ? "Saving…" : "Save"}
                  </Button>
                )}
              </div>
            </div>
          )
        }
        return (
          <div key={field} className="flex items-center justify-between gap-3 border-b border-border py-1.5 last:border-b-0">
            <span className="shrink-0 text-xs text-muted-foreground">{LABELS[field]}</span>
            <span className="flex min-w-0 items-center gap-1.5">
              {value ? (
                <a
                  href={value}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={value}
                  className="flex min-w-0 items-center gap-1.5 text-sm hover:underline"
                >
                  <span className="truncate">{labelFor(value)}</span>
                  <ExternalLink className="size-3 shrink-0 text-muted-foreground" />
                </a>
              ) : (
                <span className="text-sm text-muted-foreground">—</span>
              )}
              {canEdit && (
                <button
                  type="button"
                  onClick={() => start(field)}
                  aria-label={`Edit ${LABELS[field]}`}
                  className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  {value ? <Pencil className="size-3.5" /> : <Plus className="size-3.5" />}
                </button>
              )}
            </span>
          </div>
        )
      })}
    </div>
  )
}
