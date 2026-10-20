"use client"
import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { resourceDownloadUrl, type ResourceInput, type ResourceSlot, type TaskResourceItem } from "@/lib/api/task-resources"
import { uploadResourceFile } from "@/lib/resource-upload"
import RawFilesPicker, { readRawLink } from "@/components/dashboard/project/raw-files-picker"

type Upload = { key: string; file: File; progress: number; error?: string; controller: AbortController }
export default function ResourceSlotEditor({ slot, label, items, workspaceId, taskId, sharedUpload = false, canEdit, allowFiles = true, project, brand, onAdd, onRemove, onBusyChange, linkDraft, onLinkDraftChange }: {
  slot: ResourceSlot; label: string; items: (ResourceInput & Partial<TaskResourceItem>)[]; workspaceId: string; taskId?: string; canEdit: boolean
  /** Bulk edits upload once at workspace scope, then attach to each selected task. */
  sharedUpload?: boolean
  /** Workspace-bound file IDs cannot be shared across folders. Text and links remain editable. */
  allowFiles?: boolean
  project?: { id: number; name: string } | null; brand?: { id: number; name: string } | null
  linkDraft?: string; onLinkDraftChange?: (value: string) => void
  onAdd: (item: ResourceInput) => Promise<void>; onRemove: (index: number) => Promise<void>; onBusyChange?: (busy: boolean) => void
}) {
  const [localLink, setLocalLink] = useState("")
  const link = linkDraft ?? localLink
  const setLink = onLinkDraftChange ?? setLocalLink
  const [error, setError] = useState<string | null>(null)
  const [picker, setPicker] = useState(false)
  const [uploads, setUploads] = useState<Upload[]>([])
  const [busy, setBusy] = useState(false)
  const controllers = useRef(new Set<AbortController>())
  const input = useRef<HTMLInputElement>(null)
  const pending = uploads.some(u => !u.error)
  const busyCallback = useRef(onBusyChange)
  busyCallback.current = onBusyChange
  useEffect(() => { busyCallback.current?.(pending || busy); return () => busyCallback.current?.(false) }, [pending, busy])
  useEffect(() => { const active = controllers.current; return () => { active.forEach(c => c.abort()); active.clear() } }, [])
  useEffect(() => { if (!canEdit) controllers.current.forEach(c => c.abort()) }, [canEdit])
  async function perform(action: () => Promise<void>) {
    if (busy) return
    setBusy(true); setError(null)
    try { await action() } catch (e) { setError(apiErrorMessage(e, "Could not save this change. Please retry.")) } finally { setBusy(false) }
  }
  async function addLink() {
    const content = link.trim()
    if (!canEdit || !content || items.length >= 20) return
    await perform(async () => { await onAdd({ slot, kind: "URL", url: content }); setLink("") })
  }
  async function upload(row: Upload) {
    controllers.current.add(row.controller)
    setUploads(all => all.map(u => u.key === row.key ? row : u))
    try {
      const file = await uploadResourceFile({ file: row.file, workspaceId, taskId: sharedUpload ? undefined : taskId, idempotencyKey: row.key, signal: row.controller.signal,
        onProgress: progress => setUploads(all => all.map(u => u.key === row.key ? { ...u, progress } : u)) })
      if (row.controller.signal.aborted) return
      await onAdd({ slot, kind: "FILE", resourceFileId: file.id, label: file.fileName })
      setUploads(all => all.filter(u => u.key !== row.key))
    } catch (e) { if (!row.controller.signal.aborted) setUploads(all => all.map(u => u.key === row.key ? { ...u, error: apiErrorMessage(e, "Could not save this change. Please retry.") } : u)) }
    finally { controllers.current.delete(row.controller) }
  }
  function addFiles(files: File[]) {
    if (!canEdit || !allowFiles) return
    if (items.length + uploads.length + files.length > 20) { setError("Each resource field can hold up to 20 items."); return }
    const rows = files.map(file => ({ key: crypto.randomUUID(), file, progress: 0, controller: new AbortController() }))
    setUploads(all => [...all, ...rows]); rows.forEach(row => void upload(row))
  }
  function safeUrl(item: ResourceInput) {
    if (!item.url) return null
    try {
      // Only Storage references may resolve relative to this app. Typed text stays text.
      const base = item.kind.startsWith("LIBRARY_") ? (typeof window === "undefined" ? "http://localhost" : window.location.origin) : undefined
      const url = new URL(item.url, base)
      return ["http:", "https:"].includes(url.protocol) ? url.href : null
    } catch { return null }
  }
  return <section aria-label={label} className="flex flex-col gap-2 rounded-lg border p-3"
    onDragOver={e => { if (canEdit && e.dataTransfer.types.includes("Files")) { e.preventDefault(); e.stopPropagation() } }}
    onDrop={e => { if (canEdit) { e.preventDefault(); e.stopPropagation(); if (allowFiles) addFiles(Array.from(e.dataTransfer.files)) } }}>
    {/* Each resource card: how to fill it waits behind the (?) after its title; the face keeps only what is in it. */}
    <div className="flex items-center gap-1.5">
      <h4 className="text-xs font-semibold">{label}</h4>
      {canEdit && <HelpTip topic={label} content="Add text, paste a link or drop files here." />}
    </div>
    {items.length === 0 && <p className="text-xs text-muted-foreground">{canEdit ? "Nothing added yet." : "—"}</p>}
    <ul className="flex flex-col gap-1 text-xs">{items.map((item, index) => <li key={item.id ?? `${item.resourceFileId ?? item.url ?? item.libraryAssetId ?? item.libraryFolderId}:${index}`} className="flex items-center gap-2">
      <span className="min-w-0 flex-1 truncate">
        {item.available === false ? "Unavailable" : item.kind === "FILE" && item.resourceFileId && taskId ?
          <button type="button" className="underline" onClick={() => void perform(async () => { const { data } = await resourceDownloadUrl(item.resourceFileId!); const a = document.createElement("a"); a.href = data.url; a.target = "_blank"; a.rel = "noopener noreferrer"; a.click() })}>{item.label || item.file?.fileName || "File"}</button> : safeUrl(item) ?
          <a href={safeUrl(item)!} target="_blank" rel="noopener noreferrer" className="underline">{item.label || item.url}</a> : <span className="whitespace-pre-wrap break-words">{item.label || item.url || "Storage item"}</span>}
      </span>
      {canEdit && <button type="button" aria-label={`Remove ${item.label || label} ${index + 1}`} disabled={busy} onClick={() => void perform(() => onRemove(index))} className="text-muted-foreground hover:text-destructive">Remove</button>}
    </li>)}</ul>
    {uploads.map(row => <div key={row.key} className="flex items-center gap-2 text-xs"><span className="min-w-0 flex-1 truncate">{row.file.name} · {row.error || `${Math.round(row.progress)}%`}</span>
      {row.error && canEdit && <button type="button" className="underline" onClick={() => void upload({ ...row, error: undefined, controller: new AbortController() })}>Retry</button>}
      <button type="button" onClick={() => { row.controller.abort(); setUploads(all => all.filter(u => u.key !== row.key)) }}>Cancel</button>
    </div>)}
    {canEdit && <><div className="flex gap-2"><input aria-label={`${label} text or link`} placeholder="Text or link…" maxLength={10000} className="min-w-0 flex-1 rounded border px-2 py-1 text-xs" value={link} onChange={e => setLink(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); void addLink() } }} /><Button type="button" size="xs" variant="outline" disabled={busy || !link.trim() || items.length >= 20} onClick={() => void addLink()}>Add</Button></div>
      {allowFiles && <div className="flex flex-wrap gap-2"><Button type="button" size="xs" variant="outline" disabled={items.length + uploads.length >= 20} onClick={() => input.current?.click()}>Upload files</Button>
        {project && <Button type="button" size="xs" variant="outline" disabled={items.length >= 20} onClick={() => setPicker(true)}>Pick from Storage</Button>}</div>}
      <input ref={input} type="file" multiple className="hidden" aria-label={`Upload ${label}`} onChange={e => { addFiles(Array.from(e.target.files ?? [])); e.target.value = "" }} /></>}
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    {picker && project && allowFiles && <RawFilesPicker workspaceId={workspaceId} project={project} brand={brand ?? null} taskTitle={label} onClose={() => setPicker(false)} onChoose={async url => {
      const target = readRawLink(url); if (!target) return "This storage item could not be selected."
      try { await onAdd(target.assetId ? { slot, kind: "LIBRARY_ASSET", libraryAssetId: target.assetId, label: target.label } : { slot, kind: "LIBRARY_FOLDER", libraryFolderId: target.folderId, label: target.label }); setPicker(false); return null }
      catch (e) { return apiErrorMessage(e, "Could not save this change. Please retry.") }
    }} />}
  </section>
}
