"use client"

/**
 * The task view's "Project file" tab (V61, Timeliner parity): back up the editing project behind this deliverable so
 * anyone on the team can pick the edit up — every upload kept as a backup — link the footage it needs, leave notes,
 * and take it all away as one zip. Team only: the client never sees any of it.
 */
import { useEffect, useRef, useState } from "react"
import { Download, ExternalLink, Link2, Loader2, Lock, Package, Plus, Trash2, Upload, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatBytes } from "@/lib/format-bytes"
import {
  ApiError,
  TASK_PROJECT_FILE_MAX_BYTES,
  deleteTaskProjectFile,
  downloadTaskHandoffPackage,
  getTaskProjectFileDownloadUrl,
  getTaskProjectFiles,
  saveTaskHandoff,
  uploadTaskProjectFile,
} from "@/lib/api"
import type { TaskHandoffLink, TaskProjectFiles } from "@/lib/api"
import { startBrowserDownload } from "@/lib/review-folder-download"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { toast } from "@/components/ui/toast"
import { FEEDBACK_CUE_TONES } from "@/components/dashboard/review/feedback-cue-chips"

/** The editing apps a project file usually comes from — shown as the tab's hint, like Timeliner's. */
const APPS = [
  { short: "Pr", name: "Premiere Pro", className: "bg-[#2a0f4a] text-[#e8c8ff]" },
  { short: "Ae", name: "After Effects", className: "bg-[#1c0f3d] text-[#cfc4ff]" },
  { short: "DR", name: "DaVinci Resolve", className: "bg-[#1f2937] text-[#f5c26b]" },
  { short: "Ps", name: "Photoshop", className: "bg-[#001e36] text-[#31a8ff]" },
  { short: "Ai", name: "Illustrator", className: "bg-[#330000] text-[#ff9a00]" },
]

function uploadedOn(iso: string) {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
}

function errorText(err: unknown, fallback: string) {
  return err instanceof ApiError || err instanceof Error ? err.message : fallback
}

/**
 * E5 · the current project file, in the VersionChip's "current" look (outline Badge, 12 px, `primary/15 +
 * primary-ink`). A word only, not "V<n> · Current": a project file has no version number (the API sends none, and any
 * upload can be deleted, so a count of the kept ones would renumber them).
 */
function CurrentChip() {
  return (
    <Badge variant="outline" data-slot="current-chip" className={cn("h-5.5 font-semibold", FEEDBACK_CUE_TONES.accent)}>
      Current
    </Badge>
  )
}

export default function ProjectFilePanel({
  taskId,
  taskTitle,
  members,
}: {
  taskId: string
  taskTitle: string
  members: WorkspaceMemberRow[]
}) {
  const [state, setState] = useState<{ taskId: string; data: TaskProjectFiles } | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [progress, setProgress] = useState<{ name: string; loaded: number; total: number } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [packing, setPacking] = useState(false)
  const [over, setOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  // The handoff being edited: seeded from the server, saved on blur / add / remove.
  const [notes, setNotes] = useState<string | null>(null)
  const [newLink, setNewLink] = useState<{ label: string; url: string } | null>(null)
  const [savingHandoff, setSavingHandoff] = useState(false)

  useEffect(() => {
    let cancelled = false
    getTaskProjectFiles(taskId)
      .then(({ data }) => {
        if (cancelled) return
        setState({ taskId, data })
        setLoadError(null)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(errorText(err, "Couldn't load the project files."))
      })
    return () => {
      cancelled = true
    }
  }, [taskId])

  const data = state?.taskId === taskId ? state.data : null
  const nameOf = (userId: string | null) => {
    const member = userId ? members.find((m) => m.userId === userId) : undefined
    return member ? memberDisplayName(member) : null
  }

  async function upload(file: File | null | undefined) {
    if (!file || !data?.canEdit || progress) return
    if (file.size > TASK_PROJECT_FILE_MAX_BYTES) {
      toast.add({ type: "error", title: "That file is over 2 GB", description: "Zip the project folder without the media." })
      return
    }
    setProgress({ name: file.name, loaded: 0, total: file.size })
    try {
      const next = await uploadTaskProjectFile(taskId, file, (loaded, total) => setProgress({ name: file.name, loaded, total }))
      setState({ taskId, data: next })
      toast.add({ type: "success", title: "Project file backed up", description: file.name })
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't back up the project file", description: errorText(err, "") })
    } finally {
      setProgress(null)
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  async function download(fileId: string) {
    setBusyId(fileId)
    try {
      startBrowserDownload(await getTaskProjectFileDownloadUrl(taskId, fileId))
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't download it", description: errorText(err, "") })
    } finally {
      setBusyId(null)
    }
  }

  async function remove(fileId: string) {
    setBusyId(fileId)
    try {
      const { data: next } = await deleteTaskProjectFile(taskId, fileId)
      setState({ taskId, data: next })
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't delete it", description: errorText(err, "") })
    } finally {
      setBusyId(null)
    }
  }

  async function saveHandoff(next: { notes: string; links: TaskHandoffLink[] }) {
    setSavingHandoff(true)
    try {
      const { data: saved } = await saveTaskHandoff(taskId, next)
      setState({ taskId, data: saved })
      setNotes(null)
      return true
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't save the handoff", description: errorText(err, "") })
      return false
    } finally {
      setSavingHandoff(false)
    }
  }

  async function packageAll() {
    setPacking(true)
    try {
      await downloadTaskHandoffPackage(taskId, `${taskTitle.replace(/[\\/:*?"<>|]+/g, " ").trim() || "task"} - handoff.zip`)
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't build the handoff package", description: errorText(err, "") })
    } finally {
      setPacking(false)
    }
  }

  if (loadError) return <p className="p-4 text-sm text-destructive">{loadError}</p>
  if (!data) {
    return (
      <p className="flex items-center gap-1.5 p-4 text-sm text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        Loading…
      </p>
    )
  }

  const current = data.files.find((f) => f.current) ?? null
  const backups = data.files.filter((f) => !f.current)
  const notesValue = notes ?? data.notes
  const pct = progress && progress.total > 0 ? Math.round((progress.loaded / progress.total) * 100) : 0

  return (
    <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-4">
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h3 className="text-sm font-semibold">Project file</h3>
            {/* The drop zone's own hint (which apps, every upload kept) lives here too: a (?) inside that clickable zone
                would sit in a role="button" and its Enter would open the file picker. */}
            <HelpTip
              topic="Project file"
              content={[
                "Back up the editing project so anyone on the team can pick this edit up.",
                "Drop the Premiere, After Effects, Resolve, Photoshop or Illustrator project for this deliverable — or a zip of the project folder. Every upload keeps the previous one as a backup.",
              ]}
            />
          </div>
          <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
            <Lock className="size-3" />
            Team only
          </span>
        </div>
        <div className="flex items-center gap-1" aria-hidden>
          {APPS.map((app) => (
            <span
              key={app.short}
              title={app.name}
              className={cn("flex size-6 items-center justify-center rounded-md text-xs font-bold", app.className)}
            >
              {app.short}
            </span>
          ))}
        </div>
      </div>

      {data.canEdit && (
        <div
          role="button"
          tabIndex={0}
          onClick={() => !progress && fileRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault()
              fileRef.current?.click()
            }
          }}
          onDragOver={(e) => {
            e.preventDefault()
            setOver(true)
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setOver(false)
            void upload(e.dataTransfer.files?.[0])
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-5 text-center transition-colors",
            over ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"
          )}
        >
          {progress ? (
            <>
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
              <p className="max-w-full truncate text-sm font-medium">{progress.name}</p>
              <div className="h-1.5 w-full max-w-60 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${pct}%` }} />
              </div>
              <p className="text-meta text-muted-foreground">
                {formatBytes(progress.loaded)} / {formatBytes(progress.total)} ({pct}%)
              </p>
            </>
          ) : (
            <>
              <Upload className="size-5 text-muted-foreground" />
              <p className="text-sm font-semibold">{current ? "Back up a newer project file" : "Back up the project file"}</p>
              <Button
                size="sm"
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation()
                  fileRef.current?.click()
                }}
              >
                Choose file
              </Button>
            </>
          )}
          <input ref={fileRef} type="file" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
        </div>
      )}

      {data.files.length > 0 ? (
        <ul className="flex flex-col gap-1.5">
          {[...(current ? [current] : []), ...backups].map((file) => (
            <li
              key={file.id}
              className={cn(
                "flex items-center gap-2.5 rounded-lg border px-3 py-2",
                file.current ? "border-primary/40 bg-primary/5" : "border-border"
              )}
            >
              <Package className="size-4 shrink-0 text-muted-foreground" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-center gap-1.5">
                  <span className="truncate text-sm font-medium" title={file.fileName}>
                    {file.fileName}
                  </span>
                  {file.current && <CurrentChip />}
                </span>
                <span className="truncate text-meta text-muted-foreground">
                  {[formatBytes(file.sizeBytes), nameOf(file.uploadedById), uploadedOn(file.createdAt)].filter(Boolean).join(" · ")}
                </span>
              </span>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Download ${file.fileName}`}
                title="Download"
                disabled={busyId === file.id}
                onClick={() => void download(file.id)}
              >
                {busyId === file.id ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
              </Button>
              {file.canDelete && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Delete ${file.fileName}`}
                  title="Delete this backup"
                  disabled={busyId === file.id}
                  onClick={() => void remove(file.id)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        !data.canEdit && <p className="text-xs text-muted-foreground">No project file backed up yet.</p>
      )}

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <h4 className="text-meta font-semibold text-muted-foreground">Linked footage</h4>
            <HelpTip
              topic="Linked footage"
              content="Link anything else the next editor needs — music, graphics, a whole shoot folder."
            />
          </div>
          {data.canEdit && !newLink && (
            <Button variant="ghost" size="xs" className="gap-1" onClick={() => setNewLink({ label: "", url: "" })}>
              <Plus className="size-3" />
              Link
            </Button>
          )}
        </div>
        {data.links.length === 0 && !newLink && <p className="text-xs text-muted-foreground">No links yet.</p>}
        {data.links.map((link, index) => (
          <div key={`${link.url}-${index}`} className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5">
            <Link2 className="size-3.5 shrink-0 text-muted-foreground" />
            <a
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-0 flex-1 truncate text-sm hover:underline"
              title={link.url}
            >
              {link.label || link.url}
            </a>
            <ExternalLink className="size-3 shrink-0 text-muted-foreground" />
            {data.canEdit && (
              <button
                type="button"
                aria-label="Remove this link"
                disabled={savingHandoff}
                onClick={() => void saveHandoff({ notes: notesValue, links: data.links.filter((_, i) => i !== index) })}
                className="text-muted-foreground hover:text-destructive"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        ))}
        {newLink && (
          <form
            className="flex flex-col gap-1.5 rounded-lg border border-border p-2"
            onSubmit={async (e) => {
              e.preventDefault()
              const ok = await saveHandoff({
                notes: notesValue,
                links: [...data.links, { label: newLink.label.trim() || null, url: newLink.url.trim() }],
              })
              if (ok) setNewLink(null)
            }}
          >
            <input
              autoFocus
              value={newLink.label}
              onChange={(e) => setNewLink({ ...newLink, label: e.target.value })}
              maxLength={120}
              placeholder="Label (optional) — e.g. Music, Shoot day 1"
              className="h-8 rounded-md border border-border bg-background px-2 text-sm outline-none focus-visible:border-ring"
            />
            <input
              value={newLink.url}
              onChange={(e) => setNewLink({ ...newLink, url: e.target.value })}
              maxLength={2000}
              placeholder="https://"
              inputMode="url"
              className="h-8 rounded-md border border-border bg-background px-2 text-sm outline-none focus-visible:border-ring"
            />
            <div className="flex justify-end gap-1.5">
              <Button type="button" variant="ghost" size="xs" onClick={() => setNewLink(null)}>
                Cancel
              </Button>
              <Button type="submit" size="xs" disabled={savingHandoff || !/^https?:\/\/\S+/i.test(newLink.url.trim())}>
                Add link
              </Button>
            </div>
          </form>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h4 className="text-meta font-semibold text-muted-foreground">Handoff notes</h4>
        {data.canEdit ? (
          <textarea
            value={notesValue}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => notes !== null && notes !== data.notes && void saveHandoff({ notes, links: data.links })}
            onKeyDown={(e) => e.stopPropagation()}
            maxLength={20_000}
            rows={4}
            placeholder="Where things are, what's left, the sequence to open…"
            className="w-full resize-y rounded-lg border border-border bg-background px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring"
          />
        ) : (
          <p className="text-sm whitespace-pre-wrap text-foreground">{data.notes || "No notes yet."}</p>
        )}
        {data.handoffUpdatedAt && (
          <p className="text-meta text-muted-foreground">
            {savingHandoff ? "Saving…" : `Saved ${uploadedOn(data.handoffUpdatedAt)}`}
            {nameOf(data.handoffUpdatedById) ? ` by ${nameOf(data.handoffUpdatedById)}` : ""}
          </p>
        )}
      </section>

      <div className="mt-auto flex items-center gap-1.5 border-t border-border pt-4">
        <Button variant="outline" className="flex-1 gap-1.5" disabled={packing} onClick={() => void packageAll()}>
          {packing ? <Loader2 className="size-3.5 animate-spin" /> : <Package className="size-3.5" />}
          Download handoff package
        </Button>
        <HelpTip topic="the handoff package" content="Project file, footage and notes in one zip." />
      </div>
    </div>
  )
}
