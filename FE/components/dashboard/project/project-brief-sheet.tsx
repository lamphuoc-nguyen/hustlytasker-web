"use client"

import { useState } from "react"
import { FileText, Pencil, X } from "lucide-react"

import { ApiError, setClientBrief } from "@/lib/api"
import type { ClientBriefResponse } from "@/lib/api"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet"
import NotesEditor from "@/components/dashboard/create-task/notes-editor"

const updatedFormatter = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" })

/** True when the editor's HTML has no visible text (an emptied editor still leaves `<br>`/`<div>` behind). */
function isBlankHtml(html: string) {
  return sanitizeNotesHtml(html).replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() === ""
}

/**
 * The project brief: the shared requirements (campaign, style, common outputs) written once. It is
 * separate from each task's Instructions — tasks inherit it as context and keep their own asks. Same
 * editor and sanitizer as task notes, both on save and on render.
 */
export default function ProjectBriefSheet({
  open,
  onOpenChange,
  workspaceId,
  clientId,
  projectName,
  brief,
  onBriefChange,
  canEdit,
  updatedByName,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  clientId: number
  projectName: string
  brief: ClientBriefResponse | null
  onBriefChange: (brief: ClientBriefResponse) => void
  /** Profile ADMIN+ server-side; without it the brief is read-only. */
  canEdit: boolean
  updatedByName: string | null
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const html = brief?.brief ?? null

  // Opening with no brief goes straight to writing one — the only useful action there.
  const [seenOpen, setSeenOpen] = useState(open)
  if (open !== seenOpen) {
    setSeenOpen(open)
    setEditing(open && !html && canEdit)
    setDraft(html ?? "")
    setError(null)
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const res = await setClientBrief(workspaceId, clientId, isBlankHtml(draft) ? null : sanitizeNotesHtml(draft))
      onBriefChange(res.data)
      setEditing(false)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save the brief.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent showCloseButton={false} className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-xl">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <SheetTitle className="font-heading text-lg font-semibold">Project brief</SheetTitle>
            <p className="truncate text-xs text-muted-foreground">
              {projectName}
              {brief?.updatedAt &&
                ` · Updated ${updatedFormatter.format(new Date(brief.updatedAt))}${updatedByName ? ` by ${updatedByName}` : ""}`}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {canEdit && !editing && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => {
                  setDraft(html ?? "")
                  setEditing(true)
                }}
              >
                <Pencil className="size-3.5" />
                Edit
              </Button>
            )}
            <SheetClose
              aria-label="Close"
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </SheetClose>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5">
          {editing ? (
            <>
              <p className="text-xs text-muted-foreground">
                Shared requirements for every task in this project. Task-specific asks stay in each task&apos;s
                Instructions.
              </p>
              <NotesEditor value={draft} onChange={setDraft} autoFocus disabled={saving} className="min-h-72" />
              {error && <FormAlert variant="error">{error}</FormAlert>}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={saving}>
                  Cancel
                </Button>
                <Button size="sm" onClick={() => void save()} disabled={saving}>
                  {saving ? "Saving..." : "Save brief"}
                </Button>
              </div>
            </>
          ) : html ? (
            <div
              className="text-sm text-foreground [&_h2]:mt-3 [&_h2]:mb-1 [&_h2]:font-heading [&_h2]:text-base [&_h2]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_a]:underline"
              dangerouslySetInnerHTML={{ __html: sanitizeNotesHtml(html) }}
            />
          ) : (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border px-6 py-10 text-center">
              <FileText className="size-6 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">No brief yet.</p>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
