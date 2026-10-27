"use client"

import { useRef, useState } from "react"
import { type TaskListItemResponse, type TagCategoryResponse } from "@/lib/api"
import { getMyTags, changeTaskTag } from "@/lib/api/tags"
import { getTaskResources, removeTaskResource, type ResourceSlot } from "@/lib/api/task-resources"
import { appendTaskResource, editTaskSelection, patchTaskSelection, sameResource } from "@/lib/task-table-edit"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { htmlToPlainText } from "@/lib/rich-text"
import { canManageWorkspace } from "@/lib/access"
import { type WorkspaceMemberRow, memberDisplayName } from "@/lib/hooks/use-workspace-members"
import { REMOVED_MARKER, removedPerson } from "@/lib/removed-member"
import AssigneePicker from "@/components/dashboard/assignee-picker"
import NotesEditor from "@/components/dashboard/create-task/notes-editor"
import { taskKindOption } from "@/components/dashboard/create-task/task-kinds"
import PeriodSelect from "@/components/dashboard/payroll/period-select"
import ResourceSlotEditor from "@/components/dashboard/task-resources/resource-slot-editor"
import { TagEditorDialog } from "@/components/dashboard/task-tags-section"
import { NO_MANAGER_HINT } from "@/components/dashboard/task/task-manager-field"
import { HelpTip } from "@/components/ui/help-tip"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { RichTextView } from "@/components/ui/rich-text-view"
import { toast } from "@/components/ui/toast"
import { apiErrorMessage } from "@/lib/api-error-messages"

export const RESOURCE_COLUMNS = { raw: "RAW_FOOTAGE", brolls: "BROLLS", collect: "COLLECT_FILES", submission: "SUBMISSION_FOLDER", references: "REFERENCES", script: "SCRIPT" } as const
export type PropertyColumn = "manager" | "type" | "period" | "tags" | "notes" | "delivery" | keyof typeof RESOURCE_COLUMNS

/**
 * The same editor for one row or a selected group. Captures the selection and versions when opened.
 * `display="block"` (Notes in the Details panel): the whole formatted value is shown, with an Edit button opening the
 * same editor for those who can edit — instead of the list's one-line summary that opens it.
 */
export default function TaskPropertyCell({ column, label, task, targets, members, eligibleMembers, canEdit, onReload, project, brand, display = "cell" }: {
  column: PropertyColumn; label: string; task: TaskListItemResponse; targets: readonly TaskListItemResponse[]
  members: WorkspaceMemberRow[]; canEdit: boolean; onReload: () => void
  eligibleMembers?: WorkspaceMemberRow[]
  project?: { id: number; name: string } | null; brand?: { id: number; name: string } | null
  display?: "cell" | "block"
}) {
  const [open, setOpen] = useState(false)
  const [selection, setSelection] = useState(targets)
  const [draft, setDraft] = useState("")
  const [original, setOriginal] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [tags, setTags] = useState<TagCategoryResponse[]>([])
  const [editorOpen, setEditorOpen] = useState(false)
  const crossFolderSelection = new Set(selection.map(target => target.workspaceId)).size > 1
  const workspaceBound = column === "period" || column === "tags"
  const canEditField = canEdit && !(workspaceBound && crossFolderSelection)
  const queue = useRef(Promise.resolve())
  const slot: ResourceSlot | undefined = RESOURCE_COLUMNS[column as keyof typeof RESOURCE_COLUMNS]
  const items = (task.resourceItems ?? []).filter(item => item.slot === slot)
  const value = column === "notes" ? sanitizeNotesHtml(task.notesEn || task.notesVi || "") : column === "delivery" ? task.fileLink ?? "" : column === "type" ? task.type ?? "" : ""
  // D13: a removed Manager keeps the name the server sent, with the marker; the roster no longer lists them.
  const removedManager = column === "manager" ? removedPerson(task, "manager") : null
  const summary = slot ? items.map(item => item.available === false ? "Unavailable" : item.label || item.file?.fileName || item.url || "Storage item").join(" · ") : removedManager ? `${removedManager.name} · ${REMOVED_MARKER[removedManager.from]}` : column === "manager" ? members.filter(m => m.userId === task.managerId).map(memberDisplayName).join("") : column === "period" ? task.payrollPeriodName || "No period" : column === "tags" ? task.tags?.map(t => t.name).join(", ") : column === "notes" ? htmlToPlainText(value, { singleLine: true }) : value

  function changeOpen(next: boolean) {
    if (busy) return
    if (next) {
      setSelection([...targets]); setDraft(value); setOriginal(value); setError(null)
      if (column === "tags" && canEdit && new Set(targets.map(target => target.workspaceId)).size === 1) void getMyTags(task.workspaceId).then(r => setTags(r.data)).catch(e => setError(apiErrorMessage(e, "Could not load your tags.")))
    }
    setOpen(next)
  }
  async function save(action: () => Promise<string | null>, close = true) {
    if (busy || !canEditField) return
    setBusy(true); setError(null)
    try {
      const failure = await action()
      if (failure) { setError(failure); return }
      if (close) setOpen(false)
      if (selection.length > 1) toast.add({ type: "success", title: `${label} updated for ${selection.length} tasks` })
    } catch (e) { setError(apiErrorMessage(e, "Could not save this change.")) }
    finally { setBusy(false) }
  }
  function resourceWrite(action: () => Promise<string | null>) {
    const run = queue.current.catch(() => {}).then(async () => {
      const failure = await action()
      if (failure) { setError(failure); throw new Error(failure) }
    })
    queue.current = run
    return run
  }
  const block = display === "block" && column === "notes"
  // A cell's hover title keeps the notes' line breaks; the cell itself is one line.
  const hoverTitle = column === "notes" && summary ? htmlToPlainText(value) : summary || label
  const popover = <Popover open={open} onOpenChange={changeOpen}>
    {block
      ? <PopoverTrigger render={<Button type="button" size="xs" variant="outline" aria-label={`Edit ${label}`} className="shrink-0" />}>Edit</PopoverTrigger>
      : <PopoverTrigger render={<button type="button" aria-label={`${canEdit ? "Edit" : "View"} ${label}`} title={hoverTitle} className="w-full truncate rounded px-1.5 py-1 text-left text-xs hover:bg-muted" />}>
      {removedManager
        // The cell is one short line, so the marker gets its own line under the name (as the Assignee column does).
        ? <><span className="block truncate">{removedManager.name}</span><span className="block truncate text-muted-foreground">{REMOVED_MARKER[removedManager.from]}</span></>
        : summary || <span className="text-muted-foreground">—</span>}
    </PopoverTrigger>}
    <PopoverContent align="start" className={column === "notes" ? "w-[min(36rem,90vw)]" : "w-[min(25rem,90vw)]"}>
      <div className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-semibold">{label}</p>
            {column === "manager" && !task.managerId && <HelpTip topic="Manager" content={NO_MANAGER_HINT} />}
          </div>
          {column === "tags" && canEditField && selection.length === 1 && (
            <Button type="button" size="xs" variant="outline" disabled={busy} onClick={() => { setOpen(false); setEditorOpen(true) }}>Edit tags</Button>
          )}
        </div>
        {selection.length > 1 && canEdit && <p className="text-xs text-muted-foreground">Editing {selection.length} selected tasks. {slot ? "New text, links and files are added; existing content stays." : "Only this field will change."}</p>}
        {crossFolderSelection && workspaceBound && <p className="text-xs text-muted-foreground">Select tasks from one folder to change their {column === "period" ? "period" : "tags"}.</p>}
        {crossFolderSelection && slot && <p className="text-xs text-muted-foreground">Text and links can be added across folders. Select one folder to share files or items from Files.</p>}
        {slot ? <ResourceSlotEditor slot={slot} label={label} items={items} workspaceId={task.workspaceId} taskId={task.id}
          sharedUpload={selection.length > 1} canEdit={canEdit} allowFiles={!crossFolderSelection} project={project} brand={brand} onBusyChange={setBusy}
          onAdd={item => {
            if (crossFolderSelection && item.kind !== "URL") return Promise.reject(new Error("Select tasks from one folder to share files or items from Files."))
            return resourceWrite(() => appendTaskResource(selection, item, onReload))
          }}
          onRemove={index => resourceWrite(() => editTaskSelection(selection, async target => {
            const current = (await getTaskResources(target.id)).data
            const matching = current.filter(item => sameResource(item, items[index]))
            for (const item of matching) await removeTaskResource(target.id, item.id)
          }, onReload))} />
          : column === "manager" ? <fieldset disabled={busy || !canEdit}><AssigneePicker members={(eligibleMembers ?? members).filter(m => canManageWorkspace(m.role))} displayMember={members.find(member => member.userId === task.managerId)} removedPerson={removedManager} value={task.managerId ?? null}
            placeholder="No manager" onValueChange={managerId => void save(() => patchTaskSelection(selection, { managerId: managerId ?? "" }, onReload))} /></fieldset>
          : column === "period" ? <PeriodSelect workspaceId={crossFolderSelection ? null : task.workspaceId} value={task.payrollPeriodId} canCreate={false} disabled={busy || !canEditField}
            include={period => period.status === "OPEN" || period.id === task.payrollPeriodId} ariaLabel="Payroll period"
            onValueChange={payrollPeriodId => void save(() => patchTaskSelection(selection, { payrollPeriodId }, onReload))} />
          : column === "tags" ? <div className="flex flex-wrap gap-2">{(canEditField ? tags : task.tags ?? []).map(tag => {
            const count = selection.filter(t => t.tags?.some(x => x.id === tag.id)).length
            const all = count === selection.length
            return <button type="button" key={tag.id} disabled={!canEditField || busy} aria-pressed={all} className={`rounded border px-2 py-1 text-xs ${all ? "bg-primary text-primary-foreground" : ""}`}
              onClick={() => void save(() => editTaskSelection(selection, t => changeTaskTag(t.id, tag.id, !all), onReload))}>{tag.name}{selection.length > 1 ? ` (${count}/${selection.length})` : ""}</button>
          })}{canEditField && tags.length === 0 && <p className="text-xs text-muted-foreground">No tags in your library.</p>}</div>
          : <>
            {column === "notes" ? <NotesEditor value={draft} onChange={setDraft} disabled={!canEdit || busy} placeholder="Task notes…" />
              : column === "type" ? <select aria-label="Task type" className="rounded border bg-background p-2 text-sm" value={draft} disabled={!canEdit || busy} onChange={e => setDraft(e.target.value)}>
                {[...new Set([task.type, ...selection.flatMap(t => taskKindOption(t.kind).types)])].filter(Boolean).map(type => <option key={type}>{type}</option>)}</select>
              : <input aria-label={label} value={draft} disabled={!canEdit || busy} className="rounded border bg-background p-2 text-sm" onChange={e => setDraft(e.target.value)} />}
            {canEdit && <div className="flex justify-end gap-2"><Button size="sm" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
              <Button size="sm" disabled={busy || draft === original} onClick={() => void save(() => patchTaskSelection(selection, column === "notes" ? { notesEn: sanitizeNotesHtml(draft), notesVi: "" } : column === "type" ? { type: draft } : { fileLink: draft }, onReload))}>
                {busy ? "Saving…" : selection.length > 1 ? `Save ${selection.length} tasks` : "Save"}</Button></div>}
          </>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      </div>
    </PopoverContent>
  </Popover>
  return <>
  {block
    ? <div className="flex min-w-0 items-start gap-2">
      {summary
        ? <RichTextView html={value} className="min-w-0 flex-1 text-sm text-foreground" />
        : <p className="min-w-0 flex-1 text-sm text-muted-foreground">No notes.</p>}
      {canEdit && popover}
    </div>
    : popover}
  {/* BUG-S3-008 — the tag library (create, rename, delete) and this task's ticks live in the editor behind "Edit tags". */}
  {column === "tags" && canEditField && (
    <TagEditorDialog open={editorOpen} onOpenChange={setEditorOpen} taskId={task.id} workspaceId={task.workspaceId}
      taskTags={task.tags ?? []} onSaved={() => onReload()} onTagRenamed={() => onReload()} onTagDeleted={() => onReload()} />
  )}
  </>
}
