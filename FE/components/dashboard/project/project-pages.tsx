"use client"

import { useId, useState } from "react"
import { FileText, Link2, Plus, Trash2, X } from "lucide-react"

import { ApiError, deleteClientPage, updateClientPage } from "@/lib/api"
import type { ClientPageKind, ClientPageLink, ClientPageResponse, ClientPageSection } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import { toast } from "@/components/ui/toast"
import NotesEditor from "@/components/dashboard/create-task/notes-editor"

const KINDS: { kind: ClientPageKind; title: string; description: string; icon: typeof FileText }[] = [
  { kind: "DOCUMENT", title: "Document", description: "Rich-text page for briefs, scripts, guidelines.", icon: FileText },
  { kind: "LINKS", title: "Links", description: "A list of titled URLs — Drive, review tools, social.", icon: Link2 },
]

/** What a page of this kind holds — the (?) beside a page's card on the project header says it too. */
export function pageKindDescription(kind: ClientPageKind): string {
  return (KINDS.find((k) => k.kind === kind) ?? KINDS[0]).description
}

/** "Add a new page — Pick what goes inside this card." */
export function NewPageDialog({
  open,
  onOpenChange,
  onPick,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onPick: (kind: ClientPageKind) => void
}) {
  const id = useId()
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogTitle>Add a new page</DialogTitle>
        <DialogDescription>Pick what goes inside this card.</DialogDescription>
        <div className="mt-4 grid grid-cols-2 gap-3">
          {KINDS.map(({ kind, title, description, icon: Icon }) => (
            // The whole card picks the kind: its button stretches over it, and the (?) sits above the stretch.
            <div
              key={kind}
              className="relative flex flex-col items-start gap-2 rounded-xl border border-border p-4 transition-colors hover:border-ring hover:bg-accent/40"
            >
              <Icon className="size-5 text-muted-foreground" aria-hidden="true" />
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onPick(kind)}
                  aria-describedby={`${id}-${kind}-help`}
                  className="text-left text-sm font-semibold outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-ring/50"
                >
                  {title}
                </button>
                <HelpTip topic={title} content={description} descriptionId={`${id}-${kind}-help`} className="z-10" />
              </div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-end">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** A page's card preview: a document's opening words, or its links' names. */
export function pagePreview(page: ClientPageResponse, documentText: (html: string) => string | null) {
  if (page.kind === "LINKS") {
    if (page.links.length === 0) return "No links yet."
    const names = page.links.slice(0, 3).map((l) => l.label || l.url)
    return names.join(" · ") + (page.links.length > 3 ? ` · +${page.links.length - 3}` : "")
  }
  return documentText(page.content) ?? "Empty page — open it to write."
}

/** One page, opened: rename it, choose its group, write the document or keep the list of links; or delete it. */
export function ProjectPageSheet({
  page,
  onOpenChange,
  workspaceId,
  folderId,
  canEdit,
  onSaved,
  onDeleted,
}: {
  page: ClientPageResponse | null
  onOpenChange: (open: boolean) => void
  workspaceId: string
  folderId?: string | null
  canEdit: boolean
  onSaved: (page: ClientPageResponse) => void
  onDeleted: (pageId: string) => void
}) {
  return (
    <Sheet open={page !== null} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="gap-0 p-0 sm:max-w-xl">
        {/* Keyed so each page opens with its own saved content. */}
        {page && (
          <PageEditor
            key={page.id + page.updatedAt}
            page={page}
            workspaceId={workspaceId}
            folderId={folderId}
            canEdit={canEdit}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
            onDeleted={onDeleted}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}

function PageEditor({
  page,
  workspaceId,
  folderId,
  canEdit,
  onClose,
  onSaved,
  onDeleted,
}: {
  page: ClientPageResponse
  workspaceId: string
  folderId?: string | null
  canEdit: boolean
  onClose: () => void
  onSaved: (page: ClientPageResponse) => void
  onDeleted: (pageId: string) => void
}) {
  const [title, setTitle] = useState(page.title)
  const [section, setSection] = useState<ClientPageSection>(page.section)
  const [content, setContent] = useState(page.content)
  const [links, setLinks] = useState<ClientPageLink[]>(page.links.length > 0 ? page.links : [{ label: "", url: "" }])
  const [saving, setSaving] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save() {
    if (!title.trim()) {
      setError("A page needs a title.")
      return
    }
    setSaving(true)
    setError(null)
    try {
      const { data } = await updateClientPage(workspaceId, page.clientId, page.id, {
        title: title.trim(),
        section,
        ...(page.kind === "DOCUMENT"
          ? { content }
          : { links: links.filter((l) => l.url.trim()).map((l) => ({ label: l.label.trim(), url: l.url.trim() })) }),
      }, folderId)
      onSaved(data)
      toast.add({ type: "success", title: "Page saved" })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save the page.")
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    setSaving(true)
    try {
      await deleteClientPage(workspaceId, page.clientId, page.id, folderId)
      onDeleted(page.id)
      onClose()
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't delete the page.")
      setSaving(false)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-5 py-4 pr-12">
        {page.kind === "DOCUMENT" ? (
          <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        ) : (
          <Link2 className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        <SheetTitle className="sr-only">{page.title}</SheetTitle>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          readOnly={!canEdit}
          maxLength={120}
          aria-label="Page title"
          className="min-w-0 flex-1 rounded-md bg-transparent px-1 text-lg font-semibold outline-none focus-visible:bg-muted"
        />
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
        {canEdit && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            Group
            <SegmentedToggle
              value={section}
              onChange={setSection}
              options={[
                { value: "PRODUCTION", label: "Production" },
                { value: "MANAGEMENT", label: "Management" },
              ]}
            />
          </div>
        )}

        {page.kind === "DOCUMENT" ? (
          <NotesEditor value={content} onChange={setContent} disabled={!canEdit} />
        ) : (
          <div className="flex flex-col gap-2">
            {links.map((link, i) => (
              <div key={i} className="flex items-center gap-2">
                <input
                  value={link.label}
                  onChange={(e) => setLinks(links.map((l, j) => (j === i ? { ...l, label: e.target.value } : l)))}
                  readOnly={!canEdit}
                  placeholder="Title"
                  aria-label={`Link ${i + 1} title`}
                  className="h-9 w-40 shrink-0 rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
                />
                <input
                  value={link.url}
                  onChange={(e) => setLinks(links.map((l, j) => (j === i ? { ...l, url: e.target.value } : l)))}
                  readOnly={!canEdit}
                  placeholder="https://"
                  type="url"
                  aria-label={`Link ${i + 1} address`}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 text-sm outline-none focus-visible:border-ring"
                />
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove link ${i + 1}`}
                    onClick={() => setLinks(links.filter((_, j) => j !== i))}
                  >
                    <X className="size-4" />
                  </Button>
                )}
              </div>
            ))}
            {canEdit && links.length < 50 && (
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5 self-start"
                onClick={() => setLinks([...links, { label: "", url: "" }])}
              >
                <Plus className="size-3.5" />
                Add link
              </Button>
            )}
            {!canEdit &&
              page.links.map((l) => (
                <a
                  key={l.url}
                  href={l.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-sm text-primary underline-offset-2 hover:underline"
                >
                  {l.label || l.url}
                </a>
              ))}
          </div>
        )}
        {error && <FormAlert variant="error">{error}</FormAlert>}
      </div>

      {canEdit && (
        <div className={cn("flex items-center gap-2 border-t border-border px-5 py-3")}>
          {confirmDelete ? (
            <>
              <span className="text-sm">Delete this page?</span>
              <Button variant="destructive" size="sm" disabled={saving} onClick={() => void remove()}>
                Delete
              </Button>
              <Button variant="ghost" size="sm" disabled={saving} onClick={() => setConfirmDelete(false)}>
                Keep
              </Button>
            </>
          ) : (
            <Button variant="ghost" size="sm" className="gap-1.5 text-destructive" onClick={() => setConfirmDelete(true)}>
              <Trash2 className="size-3.5" />
              Delete page
            </Button>
          )}
          <div className="ml-auto flex gap-2">
            <Button variant="outline" size="sm" disabled={saving} onClick={onClose}>
              Close
            </Button>
            <Button size="sm" disabled={saving} onClick={() => void save()}>
              {saving ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
