"use client"

import { useEffect, useState } from "react"
import { Check, Pencil, Plus, Trash2, X } from "lucide-react"

import { ApiError, createTag, deleteTag, getMyTags, getTaskTags, renameTag, setTaskTags } from "@/lib/api"
import type { TagCategoryResponse } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"

/** Creating caps names at 30; renaming isn't capped server-side, but keeping one limit is less surprising. */
const TAG_NAME_MAX = 30

/** How tags work — behind the (?) next to the editor's title. */
const TAGS_HELP = [
  "Tick the tags for this task. Each Owner and Supervisor has their own tags, up to 15 across all their folders.",
  "You can only add your own tags.",
]

// Backend messages are Vietnamese (or terse English); map the codes these endpoints return.
const TAG_ERROR_MESSAGES: Record<number, string> = {
  1203: "This folder isn't part of an agency yet, so it can't have tags.",
  1236: "You already have 15 tags, the most allowed across all your folders. Delete one to add another.",
  1237: "You already have a tag with that name.",
  1238: "Enter a tag name.",
  1239: `Tag names can be at most ${TAG_NAME_MAX} characters.`,
  1240: "That tag no longer exists.",
  1241: "Only your own tags can be changed or added to a task.",
  1270: "Your plan is in its grace period, so changes are paused until payment goes through.",
  1271: "Your plan has lapsed. Renew it in Plans & Billing to make changes.",
}

function tagErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback
  return (err.code !== undefined && TAG_ERROR_MESSAGES[err.code]) || err.message
}

/**
 * The task's tags, for everyone in the workspace. Workspace admins can pick from
 * their own tag library, and create, rename or delete tags in it. Render with
 * `key={taskId}` so switching tasks starts clean.
 */
export default function TaskTagsSection({
  taskId,
  workspaceId,
  canEdit,
}: {
  taskId: string
  workspaceId: string | null
  canEdit: boolean
}) {
  const [tags, setTags] = useState<TagCategoryResponse[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [editorOpen, setEditorOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    getTaskTags(taskId)
      .then(({ data }) => {
        if (cancelled) return
        setTags(data)
        setLoadError(null)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(tagErrorMessage(err, "Couldn't load tags."))
      })
    return () => {
      cancelled = true
    }
  }, [taskId])

  const editable = canEdit && workspaceId !== null && tags !== null

  return (
    <div className="flex flex-col gap-2 rounded-xl border border-border px-3.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Tags</h3>
        {editable && (
          <button
            type="button"
            onClick={() => setEditorOpen(true)}
            aria-label="Edit tags"
            className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Pencil className="size-3.5" />
          </button>
        )}
      </div>

      {loadError ? (
        <p className="text-xs text-destructive">{loadError}</p>
      ) : !tags ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : tags.length === 0 ? (
        <p className="text-xs text-muted-foreground">No tags</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {tags.map((tag) => (
            <Badge key={tag.id} variant="secondary">
              {tag.name}
            </Badge>
          ))}
        </div>
      )}

      {editable && (
        <TagEditorDialog
          open={editorOpen}
          onOpenChange={setEditorOpen}
          taskId={taskId}
          workspaceId={workspaceId}
          taskTags={tags}
          onSaved={setTags}
          onTagRenamed={(renamed) => setTags((prev) => prev?.map((t) => (t.id === renamed.id ? renamed : t)) ?? null)}
          onTagDeleted={(tagId) => setTags((prev) => prev?.filter((t) => t.id !== tagId) ?? null)}
        />
      )}
    </div>
  )
}

/**
 * The tag editor in its dialog: tick this task's tags, and create, rename or delete tags in the person's own library.
 * Kept apart from the section above so the list's Tags cell can open it too (BUG-S3-008).
 */
export function TagEditorDialog({
  open,
  onOpenChange,
  taskId,
  workspaceId,
  taskTags,
  onSaved,
  onTagRenamed,
  onTagDeleted,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  taskId: string
  workspaceId: string
  taskTags: TagCategoryResponse[]
  onSaved: (tags: TagCategoryResponse[]) => void
  onTagRenamed: (tag: TagCategoryResponse) => void
  onTagDeleted: (tagId: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Mounted only while open, so every opening starts from the task's current tags. */}
        {open && (
          <TagEditor
            taskId={taskId}
            workspaceId={workspaceId}
            taskTags={taskTags}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
            onTagRenamed={onTagRenamed}
            onTagDeleted={onTagDeleted}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}

function TagEditor({
  taskId,
  workspaceId,
  taskTags,
  onClose,
  onSaved,
  onTagRenamed,
  onTagDeleted,
}: {
  taskId: string
  workspaceId: string
  taskTags: TagCategoryResponse[]
  onClose: () => void
  onSaved: (tags: TagCategoryResponse[]) => void
  onTagRenamed: (tag: TagCategoryResponse) => void
  onTagDeleted: (tagId: string) => void
}) {
  const [library, setLibrary] = useState<TagCategoryResponse[] | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(() => new Set(taskTags.map((t) => t.id)))
  const [newName, setNewName] = useState("")
  const [creating, setCreating] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState("")
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getMyTags(workspaceId)
      .then(({ data }) => {
        if (!cancelled) setLibrary(data)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(tagErrorMessage(err, "Couldn't load your tags."))
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId])

  const ownIds = new Set((library ?? []).map((t) => t.id))
  // The backend only lets you put your own tags on a task, so saving drops tags another admin added.
  const othersTags = library ? taskTags.filter((t) => !ownIds.has(t.id)) : []
  const busy = saving || creating || busyId !== null

  function toggle(tagId: string, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) next.add(tagId)
      else next.delete(tagId)
      return next
    })
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    setCreating(true)
    setError(null)
    try {
      const { data } = await createTag(workspaceId, name)
      setLibrary((prev) => [...(prev ?? []), data])
      setSelected((prev) => new Set(prev).add(data.id))
      setNewName("")
    } catch (err) {
      setError(tagErrorMessage(err, "Couldn't create that tag."))
    } finally {
      setCreating(false)
    }
  }

  async function handleRename(tagId: string) {
    const name = renameDraft.trim()
    if (!name) {
      setError(TAG_ERROR_MESSAGES[1238])
      return
    }
    setBusyId(tagId)
    setError(null)
    try {
      const { data } = await renameTag(workspaceId, tagId, name)
      setLibrary((prev) => prev?.map((t) => (t.id === tagId ? data : t)) ?? null)
      onTagRenamed(data)
      setRenamingId(null)
    } catch (err) {
      setError(tagErrorMessage(err, "Couldn't rename that tag."))
    } finally {
      setBusyId(null)
    }
  }

  async function handleDelete(tagId: string) {
    setBusyId(tagId)
    setError(null)
    try {
      await deleteTag(workspaceId, tagId)
      setLibrary((prev) => prev?.filter((t) => t.id !== tagId) ?? null)
      toggle(tagId, false)
      onTagDeleted(tagId)
      setConfirmDeleteId(null)
    } catch (err) {
      setError(tagErrorMessage(err, "Couldn't delete that tag."))
    } finally {
      setBusyId(null)
    }
  }

  async function handleSave() {
    if (!library) return
    setSaving(true)
    setError(null)
    try {
      const ids = library.filter((t) => selected.has(t.id)).map((t) => t.id)
      const { data } = await setTaskTags(taskId, ids)
      onSaved(data)
      onClose()
    } catch (err) {
      setError(tagErrorMessage(err, "Couldn't save this task's tags."))
      setSaving(false)
    }
  }

  return (
    <>
      <DialogHeader>
        <div className="flex items-center gap-1.5">
          <DialogTitle>Tags</DialogTitle>
          <HelpTip topic="Tags" content={TAGS_HELP} />
        </div>
        {/* Kept for aria-describedby — the dialog is still announced with it. */}
        <DialogDescription className="sr-only">{TAGS_HELP.join(" ")}</DialogDescription>
      </DialogHeader>

      {loadError ? (
        <p className="text-sm text-destructive">{loadError}</p>
      ) : !library ? (
        <div className="flex justify-center py-6">
          <Spinner className="size-5" />
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {library.length === 0 ? (
            <p className="text-sm text-muted-foreground">You don&apos;t have any tags yet. Create one below.</p>
          ) : (
            <ul className="flex max-h-72 flex-col gap-0.5 overflow-y-auto">
              {library.map((tag) => (
                <li key={tag.id} className="flex min-h-9 items-center gap-2 rounded-md px-1.5 py-1 hover:bg-muted/60">
                  {renamingId === tag.id ? (
                    <form
                      className="flex flex-1 items-center gap-1.5"
                      onSubmit={(e) => {
                        e.preventDefault()
                        handleRename(tag.id)
                      }}
                    >
                      <Input
                        autoFocus
                        aria-label="Tag name"
                        value={renameDraft}
                        maxLength={TAG_NAME_MAX}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        disabled={busyId === tag.id}
                        className="h-7"
                      />
                      <Button type="submit" size="icon-xs" variant="ghost" aria-label="Save name" disabled={busyId === tag.id}>
                        {busyId === tag.id ? <Spinner className="size-3" /> : <Check />}
                      </Button>
                      <Button
                        type="button"
                        size="icon-xs"
                        variant="ghost"
                        aria-label="Cancel rename"
                        disabled={busyId === tag.id}
                        onClick={() => setRenamingId(null)}
                      >
                        <X />
                      </Button>
                    </form>
                  ) : confirmDeleteId === tag.id ? (
                    <div className="flex flex-1 items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-sm">
                        Delete &ldquo;{tag.name}&rdquo; from every task?
                      </span>
                      <div className="flex shrink-0 gap-1">
                        <Button size="xs" variant="ghost" disabled={busyId === tag.id} onClick={() => setConfirmDeleteId(null)}>
                          Cancel
                        </Button>
                        <Button size="xs" variant="destructive" disabled={busyId === tag.id} onClick={() => handleDelete(tag.id)}>
                          {busyId === tag.id && <Spinner className="size-3" />}
                          Delete
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-sm">
                        <Checkbox
                          checked={selected.has(tag.id)}
                          onCheckedChange={(checked) => toggle(tag.id, checked)}
                          disabled={saving}
                        />
                        <span className="truncate">{tag.name}</span>
                      </label>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label={`Rename ${tag.name}`}
                        disabled={busy}
                        onClick={() => {
                          setRenamingId(tag.id)
                          setRenameDraft(tag.name)
                          setConfirmDeleteId(null)
                        }}
                      >
                        <Pencil />
                      </Button>
                      <Button
                        size="icon-xs"
                        variant="ghost"
                        aria-label={`Delete ${tag.name}`}
                        disabled={busy}
                        className="hover:text-destructive"
                        onClick={() => {
                          setConfirmDeleteId(tag.id)
                          setRenamingId(null)
                        }}
                      >
                        <Trash2 />
                      </Button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}

          <form onSubmit={handleCreate} className="flex gap-2">
            <Input
              aria-label="New tag name"
              placeholder="New tag"
              value={newName}
              maxLength={TAG_NAME_MAX}
              onChange={(e) => setNewName(e.target.value)}
              disabled={creating || saving}
            />
            <Button
              type="submit"
              variant="outline"
              className="h-9 shrink-0 gap-1.5"
              disabled={creating || saving || !newName.trim()}
            >
              {creating ? <Spinner className="size-3.5" /> : <Plus className="size-3.5" />}
              Add
            </Button>
          </form>

          {othersTags.length > 0 && (
            // What saving will do stays printed; why (only your own tags) is in the (?) next to "Tags".
            <p className="text-xs text-muted-foreground">
              {othersTags.map((t) => `“${t.name}”`).join(", ")} {othersTags.length === 1 ? "was" : "were"} added
              by another Owner or Supervisor and will come off this task when you save.
            </p>
          )}
        </div>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      <DialogFooter>
        <Button type="button" variant="ghost" disabled={saving} onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" disabled={!library || busy} onClick={handleSave}>
          {saving && <Spinner className="size-3.5" />}
          Save
        </Button>
      </DialogFooter>
    </>
  )
}
