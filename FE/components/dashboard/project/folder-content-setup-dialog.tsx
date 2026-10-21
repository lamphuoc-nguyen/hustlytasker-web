"use client"
import { useEffect, useId, useState } from "react"
import { getFolderCopySource, previewFolderCopy, applyFolderCopy, activateFolder, activateEmptyFolders, revertFolderCopy, deactivateFolder } from "@/lib/api"
import type { CopyCatalog, CopySelection, CopyPreview, CopyResult, ProjectFolderResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { HelpTip } from "@/components/ui/help-tip"
import { cn } from "@/lib/utils"
/** How a copy behaves — behind the (?) after the dialog's title, and still part of its description for screen readers. */
const COPY_HELP = "Copies are independent. Project content, task attachments and existing client links stay in place."
const CONTACTS_HELP = "Contact details only. All notification channels start off; no invitations or access are copied."
const PENDING_HELP = "These sub projects still show the project's shared content. Activate empty, or select content to copy first."
const emptySelection = (): CopySelection => ({ brief: false, briefMode: "SKIP_IF_PRESENT", linkIds: [], pageIds: [], contactIds: [], assetIds: [], versionMode: "LATEST" })
const outcomes: Record<string, string> = { COPY: "Will copy", COPIED: "Copied", SKIPPED_TARGET_HAS_CONTENT: "Kept the sub project's existing brief", SKIPPED_NOT_READY: "Skipped — file is still processing", REVERTED: "Undone", KEPT_MODIFIED: "Kept — changed or used after copying" }
export function FolderContentSetupDialog({ workspaceId, folder, canActivate, isOwner, onClose, onChanged }: {
  workspaceId: string; folder: ProjectFolderResponse; canActivate: boolean; isOwner: boolean; onClose: () => void; onChanged: () => void
}) {
  const [catalog, setCatalog] = useState<CopyCatalog | null>(null)
  const [selection, setSelection] = useState(emptySelection)
  const [preview, setPreview] = useState<CopyPreview | null>(null)
  const [result, setResult] = useState<CopyResult | null>(null)
  const [key, setKey] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [active, setActive] = useState(folder.resourceMode === "INDEPENDENT")
  useEffect(() => {
    let live = true
    getFolderCopySource(workspaceId, folder.id).then(({ data }) => { if (live) setCatalog(data) })
      .catch(e => { if (live) setError(apiErrorMessage(e, "Couldn't load the project content.")) })
    return () => { live = false }
  }, [workspaceId, folder.id, reload])
  async function run(action: () => Promise<void>) { setBusy(true); setError(null); try { await action() } catch(e) { setError(apiErrorMessage(e, "The change could not be completed. Please retry.")) } finally { setBusy(false) } }
  const total = Number(selection.brief) + selection.linkIds.length + selection.pageIds.length + selection.contactIds.length + selection.assetIds.length
  function toggle(field: "linkIds" | "pageIds" | "contactIds" | "assetIds", id: string, checked: boolean) {
    setSelection(s => ({ ...s, [field]: checked ? [...s[field], id] : s[field].filter(value => value !== id) }))
  }
  const names = new Map<string, string>([
    ...(catalog?.source.links.map(l => [l.id, l.label] as [string, string]) ?? []),
    ...(catalog?.source.pages.map(p => [p.id, p.title] as [string, string]) ?? []),
    ...(catalog?.source.contacts.map(c => [c.id, c.name] as [string, string]) ?? []),
    ...(catalog?.source.files.map(f => [f.id, f.name] as [string, string]) ?? []),
  ])
  const rows = result?.items ?? preview?.items
  const previewOffered = !!catalog && !rows && total > 0
  function choices(title: string, field: "linkIds" | "pageIds" | "contactIds" | "assetIds", items: { id: string; label: string }[], help?: string) {
    // The fieldset is named by the title alone, so the (?) beside it isn't read as part of the group's name.
    const titleId = `folder-copy-${field}-title`
    return <fieldset aria-labelledby={titleId} className="space-y-2 rounded-lg border p-3"><legend className="flex items-center gap-1.5 px-1 text-sm font-medium"><span id={titleId}>{title}</span>{help && <HelpTip topic={title} content={help} />}</legend>
      {items.length === 0 && <p className="text-xs text-muted-foreground">No items to copy.</p>}
      {items.map(item => <label key={item.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selection[field].includes(item.id)} onChange={e => toggle(field, item.id, e.target.checked)} />{item.label}</label>)}
    </fieldset>
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose() }}>
    <DialogContent className="flex max-h-[90dvh] flex-col sm:max-w-2xl">
      <DialogHeader><div className="flex items-center gap-1.5"><DialogTitle>{folder.name} — {result ? "Copy results" : preview ? "Review selected content" : "Set up sub project content"}</DialogTitle>
        <HelpTip topic="sub project content" content={COPY_HELP} /></div>
        <DialogDescription>Choose what to copy from the project.{" "}<span className="sr-only">{COPY_HELP}</span></DialogDescription></DialogHeader>
      <div className="min-h-0 space-y-4 overflow-y-auto py-2">
        {error && <p role="alert" className="rounded border border-destructive/30 p-3 text-sm text-destructive">{error}</p>}
        {!catalog && !error && <p className="text-sm">Loading…</p>}
        {/* Outline: the footer's Activate folder stays the one lime step while the content list can't be read. */}
        {!catalog && error && <Button variant="outline" onClick={() => { setError(null); setReload(n => n + 1) }}>Retry loading</Button>}
        {catalog && !rows && <>
          {catalog.briefAllowed && <fieldset className="space-y-3 rounded-lg border p-3"><legend className="px-1 text-sm font-medium">Brief</legend>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={selection.brief} onChange={e => setSelection(s => ({ ...s, brief: e.target.checked }))} />Copy the project brief</label>
            {selection.brief && <label className="block space-y-1 text-xs">If this sub project already has a brief<select className="block w-full rounded border bg-background p-2 text-sm" value={selection.briefMode} onChange={e => setSelection(s => ({ ...s, briefMode: e.target.value as CopySelection["briefMode"] }))}>
              <option value="SKIP_IF_PRESENT">Keep the sub project&apos;s existing brief</option><option value="REPLACE">Replace it with the project brief</option></select></label>}
          </fieldset>}
          {catalog.linksAllowed && choices("Links", "linkIds", catalog.source.links.map(l => ({ id: l.id, label: l.label })))}
          {catalog.pagesAllowed && choices("Pages", "pageIds", catalog.source.pages.map(p => ({ id: p.id, label: p.title })))}
          {catalog.contactsAllowed && choices("Client contacts", "contactIds", catalog.source.contacts.map(c => ({ id: c.id, label: c.name })), CONTACTS_HELP)}
          {catalog.filesAllowed && <>{choices("Files", "assetIds", catalog.source.files.map(f => ({ id: f.id, label: `${f.name} · ${f.versions} version${f.versions === 1 ? "" : "s"}${f.ready ? "" : " · Processing"}` })))}
            {selection.assetIds.length > 0 && <label className="block space-y-1 text-xs">Versions<select className="block w-full rounded border bg-background p-2 text-sm" value={selection.versionMode} onChange={e => setSelection(s => ({ ...s, versionMode: e.target.value as CopySelection["versionMode"] }))}>
              <option value="LATEST">Copy latest version only</option><option value="ALL">Copy all versions</option></select></label>}</>}
          {!active && <p className="rounded bg-muted p-3 text-sm">Copied content is prepared here first. Activate the sub project when it is ready to use its own content.</p>}
        </>}
        {rows && <ul className="space-y-2">{rows.map(item => <li key={`${item.section}:${item.sourceId}`} className="flex flex-wrap justify-between gap-2 rounded border p-3 text-sm"><span>{item.section === "BRIEF" ? "Brief" : names.get(item.sourceId) ?? item.section}</span><span className="text-muted-foreground">{outcomes[item.outcome] ?? item.outcome}</span></li>)}</ul>}
        {result && <p className="text-sm">{active ? "This sub project now uses its own content." : "Prepared content stays hidden until you activate this sub project."}</p>}
      </div>
      <DialogFooter className="flex-wrap">
        <Button variant="outline" disabled={busy} onClick={onClose}>{result ? "Done" : "Cancel"}</Button>
        {previewOffered && <Button disabled={busy} onClick={() => void run(async () => { const { data } = await previewFolderCopy(workspaceId, folder.id, selection); setPreview(data); setKey(crypto.randomUUID()) })}>{busy ? "Preparing…" : `Preview ${total} selected`}</Button>}
        {preview && !result && <><Button variant="outline" disabled={busy} onClick={() => { setPreview(null); setKey(null) }}>Back</Button><Button disabled={busy} onClick={() => void run(async () => { if (!key) return; const { data } = await applyFolderCopy(workspaceId, folder.id, selection, preview.sourceHash, key); setResult(data); onChanged() })}>{busy ? "Copying…" : "Copy selected content"}</Button></>}
        {result?.status === "APPLIED" && <Button variant="outline" disabled={busy} onClick={() => void run(async () => { const { data } = await revertFolderCopy(workspaceId, folder.id, result.operationId); setResult(data); onChanged() })}>Undo this copy</Button>}
        {/* One lime per view: while "Preview n selected" is the lime step, Activate folder is outline. */}
        {!active && canActivate && (!preview || result) && <Button variant={previewOffered ? "outline" : "default"} disabled={busy} onClick={() => void run(async () => { await activateFolder(workspaceId, folder.id); setActive(true); onChanged(); if (!result) onClose() })}>Activate sub project</Button>}
        {active && isOwner && !preview && <Button variant="outline" disabled={busy} onClick={() => void run(async () => { await deactivateFolder(workspaceId, folder.id); setActive(false); onChanged(); onClose() })}>Return to pending</Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>
}
/** The project's subfolders still showing the project's shared content — what "Folders waiting for setup" lists. */
export function pendingFolders(folders: readonly ProjectFolderResponse[]): ProjectFolderResponse[] {
  return folders.filter(f => f.resourceMode === "PENDING")
}
/**
 * WP2.D — one item of the project page's "Setup (n)" panel: a section with its 16 px title and no frame of its own (the
 * panel is the container). Its bulk action is outline: the page's one lime button is New Task.
 */
export function FolderPendingList({ workspaceId, folders, onSetUp, onChanged, className }: { workspaceId: string; folders: ProjectFolderResponse[]; onSetUp: (folder: ProjectFolderResponse) => void; onChanged: () => void; className?: string }) {
  const pending = pendingFolders(folders)
  const [selected, setSelected] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const titleId = `${useId()}-title`
  if (!pending.length) return null
  const ids = selected.filter(id => pending.some(f => f.id === id))
  return <section className={cn("space-y-3", className)} aria-labelledby={titleId}>
    <div className="flex items-center gap-1.5"><h2 id={titleId} className="type-section">Sub projects waiting for setup</h2><HelpTip topic="Sub projects waiting for setup" content={PENDING_HELP} /></div>
    {pending.map(folder => <div key={folder.id} className="flex items-center justify-between gap-3"><label className="flex min-w-0 items-center gap-2 text-sm"><input type="checkbox" checked={ids.includes(folder.id)} onChange={e => setSelected(s => e.target.checked ? [...s, folder.id] : s.filter(id => id !== folder.id))} /><span className="truncate">{folder.name}</span></label><Button size="sm" variant="outline" onClick={() => onSetUp(folder)} aria-label={`Set up ${folder.name}`}>Set up</Button></div>)}
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    <Button size="sm" variant="outline" disabled={!ids.length || busy} onClick={() => { setBusy(true); setError(null); void activateEmptyFolders(workspaceId, ids).then(() => { setSelected([]); onChanged() }).catch(e => setError(apiErrorMessage(e, "Some sub projects already contain prepared content. Open Set up to review them."))).finally(() => setBusy(false)) }}>{busy ? "Activating…" : `Activate selected empty (${ids.length})`}</Button>
  </section>
}
