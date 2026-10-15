"use client"

import { useState } from "react"
import { ExternalLink, Link2, Pencil, Plus, Trash2, X } from "lucide-react"

import { ApiError, createClientLink, deleteClientLink, updateClientLink } from "@/lib/api"
import type { ClientLinkAccess, ClientLinkResponse } from "@/lib/api"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { toast } from "@/components/ui/toast"

const ACCESS_OPTIONS: { value: ClientLinkAccess; label: string }[] = [
  { value: "VIEW", label: "View only" },
  { value: "EDIT", label: "Can edit" },
]

/** Same rule the backend enforces (http/https with a host), checked here first so the form can say so inline. */
function isValidUrl(value: string) {
  try {
    const url = new URL(value.trim())
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0
  } catch {
    return false
  }
}

type Draft = { id: string | null; url: string; label: string; access: ClientLinkAccess }
const EMPTY_DRAFT: Draft = { id: null, url: "", label: "", access: "VIEW" }

/**
 * "Links & external resources" — one place for Drive folders, moodboards and reference accounts instead
 * of chat. Empty state leads with "Add link"; each link keeps a label and whether it grants view or edit.
 */
export default function ProjectLinksSheet({
  open,
  onOpenChange,
  workspaceId,
  clientId,
  folderId,
  projectName,
  links,
  onLinksChange,
  canEdit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  clientId: number
  folderId?: string | null
  projectName: string
  links: ClientLinkResponse[]
  onLinksChange: (links: ClientLinkResponse[]) => void
  /** Profile ADMIN+ server-side; without it the list is read-only. */
  canEdit: boolean
}) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Opening an empty project goes straight to the form — the empty state's only action.
  const [seenOpen, setSeenOpen] = useState(open)
  if (open !== seenOpen) {
    setSeenOpen(open)
    setDraft(open && links.length === 0 && canEdit ? EMPTY_DRAFT : null)
    setError(null)
  }

  const urlInvalid = draft !== null && draft.url.trim() !== "" && !isValidUrl(draft.url)

  async function save() {
    if (!draft) return
    setSaving(true)
    setError(null)
    const payload = { url: draft.url.trim(), label: draft.label.trim(), access: draft.access }
    try {
      if (draft.id) {
        const res = await updateClientLink(workspaceId, clientId, draft.id, payload, folderId)
        onLinksChange(links.map((l) => (l.id === draft.id ? res.data : l)))
      } else {
        const res = await createClientLink(workspaceId, clientId, payload, folderId)
        onLinksChange([...links, res.data])
      }
      setDraft(null)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't save the link.")
    } finally {
      setSaving(false)
    }
  }

  async function remove(link: ClientLinkResponse) {
    try {
      await deleteClientLink(workspaceId, clientId, link.id, folderId)
      onLinksChange(links.filter((l) => l.id !== link.id))
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete the link",
        description: err instanceof ApiError ? err.message : undefined,
      })
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent showCloseButton={false} className="flex h-full w-full flex-col gap-0 p-0 sm:max-w-md">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="min-w-0">
            <SheetTitle className="font-heading text-lg font-semibold">Links & resources</SheetTitle>
            <p className="truncate text-xs text-muted-foreground">{projectName}</p>
          </div>
          <SheetClose
            aria-label="Close"
            className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="size-4" />
          </SheetClose>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-5">
          {links.length === 0 && !draft && (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-border px-6 py-10 text-center">
              <Link2 className="size-6 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                No links yet. Keep the Drive folder, moodboard and reference accounts here instead of in chat.
              </p>
              {canEdit && (
                <Button size="sm" className="gap-1.5" onClick={() => setDraft(EMPTY_DRAFT)}>
                  <Plus className="size-3.5" />
                  Add link
                </Button>
              )}
            </div>
          )}

          {links.map((link) => (
            <div key={link.id} className="group flex items-center gap-3 rounded-lg border border-border px-3 py-2.5">
              <Link2 className="size-4 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1 truncate text-sm font-medium hover:underline"
                >
                  <span className="truncate">{link.label}</span>
                  <ExternalLink className="size-3 shrink-0 text-muted-foreground" />
                </a>
                <p className="truncate text-xs text-muted-foreground">{link.url}</p>
              </div>
              <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium text-secondary-foreground">
                {link.access === "EDIT" ? "Can edit" : "View only"}
              </span>
              {canEdit && (
                <div className="flex shrink-0 gap-0.5">
                  <button
                    type="button"
                    aria-label={`Edit ${link.label}`}
                    onClick={() => setDraft({ id: link.id, url: link.url, label: link.label, access: link.access })}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <Pencil className="size-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${link.label}`}
                    onClick={() => remove(link)}
                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              )}
            </div>
          ))}

          {draft && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void save()
              }}
              className="mt-2 flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
            >
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="link-url">URL</Label>
                <Input
                  id="link-url"
                  autoFocus
                  value={draft.url}
                  onChange={(e) => setDraft({ ...draft, url: e.target.value })}
                  placeholder="https://drive.google.com/..."
                  aria-invalid={urlInvalid || undefined}
                />
                {urlInvalid && (
                  <p className="text-xs text-destructive">Use a full http(s) address, e.g. https://example.com.</p>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="link-label">Label</Label>
                <Input
                  id="link-label"
                  value={draft.label}
                  maxLength={120}
                  onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                  placeholder="Raw footage folder"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Access</Label>
                <SegmentedToggle
                  value={draft.access}
                  onChange={(access) => setDraft({ ...draft, access })}
                  options={ACCESS_OPTIONS}
                />
              </div>
              {error && <FormAlert variant="error">{error}</FormAlert>}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)} disabled={saving}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={saving || !isValidUrl(draft.url) || !draft.label.trim()}
                >
                  {saving ? "Saving..." : draft.id ? "Save" : "Add link"}
                </Button>
              </div>
            </form>
          )}

          {links.length > 0 && !draft && canEdit && (
            <Button variant="outline" size="sm" className="mt-1 gap-1.5 self-start" onClick={() => setDraft(EMPTY_DRAFT)}>
              <Plus className="size-3.5" />
              Add link
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
