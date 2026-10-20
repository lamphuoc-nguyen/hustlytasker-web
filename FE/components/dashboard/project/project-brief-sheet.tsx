"use client"

import { useEffect, useState, useSyncExternalStore } from "react"
import { FileText, X } from "lucide-react"

import { setClientBrief } from "@/lib/api"
import type { ClientBriefResponse } from "@/lib/api"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet"
import NotesEditor from "@/components/dashboard/create-task/notes-editor"
import { BriefAutosave } from "./brief-autosave"
import { useCurrentUser } from "@/lib/hooks/use-current-user"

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
export default function ProjectBriefSheet(props: ProjectBriefSheetProps) {
  const { user } = useCurrentUser()
  return <BriefEditor key={`${user?.id}:${props.workspaceId}:${props.folderId ?? "project"}:${props.clientId}`} {...props}
    draftKey={`ht:brief:${user?.id}:${props.workspaceId}:${props.folderId ?? "project"}:${props.clientId}`} />
}

interface ProjectBriefSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  clientId: number
  folderId?: string | null
  projectName: string
  brief: ClientBriefResponse | null
  onBriefChange: (brief: ClientBriefResponse) => void
  canEdit: boolean
  updatedByName: string | null
}

function BriefEditor({
  open,
  onOpenChange,
  workspaceId,
  clientId,
  folderId,
  projectName,
  brief,
  onBriefChange,
  canEdit,
  updatedByName,
  draftKey,
}: ProjectBriefSheetProps & { draftKey: string }) {
  const [autosave] = useState(() => new BriefAutosave(
    brief ?? { clientId, brief: null, revision: 0, updatedAt: null, updatedById: null },
    async (draft, revision, keepalive) => (await setClientBrief(workspaceId, clientId,
      draft == null || isBlankHtml(draft) ? null : sanitizeNotesHtml(draft), revision, keepalive, folderId)).data,
    onBriefChange, draftKey,
  ))
  const { draft, status, error, conflict } = useSyncExternalStore(autosave.subscribe, autosave.snapshot, autosave.snapshot)
  useEffect(() => { autosave.setAllowed(canEdit) }, [autosave, canEdit])
  useEffect(() => { if (brief) autosave.receive(brief) }, [autosave, brief])
  useEffect(() => {
    if (open) autosave.restore()
  }, [autosave, open])
  useEffect(() => {
    autosave.resume()
    const leave = () => { void autosave.flush(true) }
    window.addEventListener("pagehide", leave)
    return () => { window.removeEventListener("pagehide", leave); void autosave.flush(true); autosave.dispose() }
  }, [autosave])

  const html = brief?.brief ?? null

  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) void autosave.flush(); onOpenChange(next) }}>
      <SheetContent showCloseButton={false} className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-xl">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <SheetTitle className="font-heading text-lg font-semibold">{folderId ? "Folder brief" : "Project brief"}</SheetTitle>
              <HelpTip
                topic={folderId ? "Folder brief" : "Project brief"}
                content={`Shared requirements for every task in this ${folderId ? "folder" : "project"}. Task-specific asks stay in each task's Instructions.`}
              />
            </div>
            <p className="truncate text-xs text-muted-foreground">
              {projectName}
              {brief?.updatedAt &&
                ` · Updated ${updatedFormatter.format(new Date(brief.updatedAt))}${updatedByName ? ` by ${updatedByName}` : ""}`}
            </p>
          </div>
          <div className="flex items-center gap-1">
            <SheetClose
              aria-label="Close"
              className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </SheetClose>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5">
          {canEdit || status !== "saved" ? (
            <>
              <div onBlur={() => void autosave.flush()}>
                <NotesEditor value={draft} onChange={(value) => autosave.edit(value)} autoFocus disabled={!canEdit} className="min-h-72" />
              </div>
              <p role="status" className="text-xs text-muted-foreground">
                {status === "saved" ? "Saved" : status === "saving" ? "Saving…" : status === "pending" ? "Unsaved changes" : "Draft kept on this device"}
              </p>
              {error && <FormAlert variant="error">{error}</FormAlert>}
              {conflict && <div className="rounded-lg border p-3 text-sm">
                <p>A newer version exists. Your draft has not overwritten it.</p>
                <div className="my-3 max-h-40 overflow-auto" dangerouslySetInnerHTML={{ __html: sanitizeNotesHtml(conflict.brief ?? "") }} />
                <div className="flex gap-2">
                  <Button size="sm" disabled={!canEdit} onClick={() => autosave.resolveConflict(true)}>Keep mine</Button>
                  <Button size="sm" variant="outline" onClick={() => autosave.resolveConflict(false)}>Use theirs</Button>
                </div>
              </div>}
              {status === "error" && <Button size="sm" disabled={!canEdit} onClick={() => void autosave.flush()}>Retry save</Button>}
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
