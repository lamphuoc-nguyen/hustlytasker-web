"use client"
import { useEffect, useRef, useState } from "react"
import { assignTask, getTask, getTaskColumns, setTaskColumnValue, unassignTask, updateTask, updateTaskPricing } from "@/lib/api/tasks"
import { patchTaskProperties } from "@/lib/api/tasks"
import { getMyTags, getTaskTags, setTaskTags } from "@/lib/api/tags"
import { addTaskResource, removeTaskResource, RESOURCE_SLOTS, type ResourceInput, type ResourceSlot } from "@/lib/api/task-resources"
import type { TaskResponse, TaskColumnView, TaskColumnValueView, TagCategoryResponse } from "@/lib/api"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { hasTaskProperty, TASK_PROPERTY_LABELS } from "@/lib/task-properties"
import { apiErrorMessage } from "@/lib/api-error-messages"
import TaskManagerField from "@/components/dashboard/task/task-manager-field"
import TaskPeriodField from "@/components/dashboard/task/task-period-field"
import AssigneePicker from "@/components/dashboard/assignee-picker"
import { DeadlineCell } from "@/components/dashboard/project/deadline-cell"
import PricingCell from "@/components/dashboard/project/pricing-cell"
import TaskColumnCell from "@/components/dashboard/project/task-column-cell"
import RawFilesPicker from "@/components/dashboard/project/raw-files-picker"
import ResourceSlotEditor from "@/components/dashboard/task-resources/resource-slot-editor"
import { taskKindOption } from "@/components/dashboard/create-task/task-kinds"
import { Button } from "@/components/ui/button"

export default function TaskPropertiesPanel(props: {
  task: TaskResponse; canEdit: boolean; canCreatePeriod?: boolean; members: WorkspaceMemberRow[]; currentUserId?: string | null; onTaskSaved: (task: TaskResponse) => void
}) {
  // Switching tasks discards local field state immediately, before any new request returns.
  return <TaskProperties key={`${props.task.workspaceId}:${props.task.id}:${props.canEdit}`} {...props} />
}
function TaskProperties({ task, canEdit, canCreatePeriod, members, currentUserId, onTaskSaved }: Parameters<typeof TaskPropertiesPanel>[0]) {
  const { byId } = useClientTree()
  const project = task.clientId == null ? null : byId.get(task.clientId) ?? null
  const brand = project?.parentId == null ? null : byId.get(project.parentId) ?? null
  const [columns, setColumns] = useState<TaskColumnView[]>([])
  const [values, setValues] = useState<TaskColumnValueView[]>([])
  const [tags, setTags] = useState<TagCategoryResponse[]>([])
  const [selectedTags, setSelectedTags] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [columnPicker, setColumnPicker] = useState<TaskColumnView | null>(null)
  const queue = useRef(Promise.resolve())
  const active = useRef(true)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  useEffect(() => {
    let cancelled = false
    const ids = [task.clientId, brand?.id].filter((id): id is number => id != null)
    if (task.workspaceId && ids.length) void Promise.all(ids.map(id => getTaskColumns(task.workspaceId!, id))).then(results => {
      if (!cancelled) { setColumns(results.flatMap(r => r.data.columns)); setValues(results.flatMap(r => r.data.values)) }
    }).catch(e => { if (!cancelled) setError(apiErrorMessage(e, "Could not save this change. Please retry.")) })
    if (task.workspaceId) void Promise.all([getMyTags(task.workspaceId), getTaskTags(task.id)]).then(([all, selected]) => {
      if (!cancelled) { setTags(all.data); setSelectedTags(selected.data.map(t => t.id)) }
    }).catch(e => { if (!cancelled) setError(apiErrorMessage(e, "Could not save this change. Please retry.")) })
    return () => { cancelled = true }
  }, [task.id, task.workspaceId, task.clientId, brand?.id])
  async function save(action: () => Promise<TaskResponse | void>) {
    if (busy) return "Another change is saving. Try again in a moment."
    setBusy(true); setError(null)
    try { const result = await action(); if (active.current && result) onTaskSaved(result); return null }
    catch (e) { const message = apiErrorMessage(e, "Could not save this change. Please retry."); if (active.current) setError(message); return message }
    finally { if (active.current) setBusy(false) }
  }
  async function changeProperty(key: string, remove = false) { await save(async () => (await patchTaskProperties(task.id, remove ? { remove: [key] } : { add: [key] })).data) }
  function resourceWrite(action: () => Promise<unknown>) {
    // Parallel uploads attach serially, then refresh the task/version, so an old GET cannot replace a newer result.
    const run = queue.current.catch(() => {}).then(async () => { if (!active.current) throw new Error("This task was closed."); await action(); const { data } = await getTask(task.id); if (active.current) onTaskSaved(data) })
    queue.current = run
    return run
  }
  const fields = [...Object.entries(TASK_PROPERTY_LABELS), ...columns.map(c => [`col:${c.id}`, c.name])]
  const missing = fields.filter(([key]) => !hasTaskProperty(task, key))
  const resources = task.resourceItems ?? []
  function content(key: string) {
    if (RESOURCE_SLOTS.includes(key as typeof RESOURCE_SLOTS[number])) {
      const items = resources.filter(i => i.slot === key)
      return <ResourceSlotEditor slot={key as ResourceSlot} label={TASK_PROPERTY_LABELS[key as keyof typeof TASK_PROPERTY_LABELS]}
        items={items} workspaceId={task.workspaceId!} taskId={task.id} canEdit={canEdit} project={project} brand={brand}
        onAdd={(item: ResourceInput) => resourceWrite(() => addTaskResource(task.id, item))}
        onRemove={index => resourceWrite(() => removeTaskResource(task.id, items[index].id))} />
    }
    if (key === "MANAGER") return <TaskManagerField task={task} members={members} canEdit={canEdit && !busy} currentUserId={currentUserId} onTaskSaved={onTaskSaved} />
    if (key === "PERIOD") return <TaskPeriodField task={task} canEdit={canEdit && !busy} canCreatePeriod={canCreatePeriod} onTaskSaved={onTaskSaved} />
    if (key === "ASSIGNEE") return canEdit ? <AssigneePicker members={members} agencyFolderId={task.workspaceId} value={task.assigneeId} currentUserId={currentUserId}
      onValueChange={id => void save(async () => (await (id ? assignTask(task.id, { assigneeId: id, version: task.version }) : unassignTask(task.id, task.version))).data)} />
      : <span>{members.find(m => m.userId === task.assigneeId) ? memberDisplayName(members.find(m => m.userId === task.assigneeId)!) : "—"}</span>
    if (key === "DEADLINE") return <DeadlineCell value={task} canEdit={canEdit && !busy} onSave={deadline => save(async () => (await updateTask(task.id, { ...(deadline ?? { clearDeadline: true }), version: task.version })).data)} />
    if (key === "TASK_TYPE") return canEdit ? <select aria-label="Task type" className="rounded border p-1 text-sm" value={task.type ?? ""} disabled={busy}
      onChange={e => void save(async () => (await updateTask(task.id, { type: e.target.value, version: task.version })).data)}>
      {[...new Set([task.type, ...taskKindOption(task.kind).types])].filter(Boolean).map(type => <option key={type!}>{type}</option>)}</select> : <span>{task.type || "—"}</span>
    if (key === "PRICING") return <PricingCell clientPrice={task.clientPrice ?? task.jobPriceUSD} clientCurrency={task.clientCurrency ?? "USD"} clientUSD={task.jobPriceUSD}
      usdRate={task.exchangeRate} editorAmount={task.editorAmount ?? task.wageVND} editorCurrency={task.editorCurrency ?? "VND"} editorVND={task.wageVND}
      canEdit={canEdit && !busy} onSave={(pricing, fields) => save(async () => (await updateTaskPricing(task.id, { ...Object.fromEntries(Object.entries(pricing).filter(([key]) => fields[key as keyof typeof pricing])), version: task.version })).data)} />
    if (key === "TAGS") return <div className="flex flex-wrap gap-1">{tags.map(tag => <button key={tag.id} type="button" disabled={!canEdit || busy} aria-pressed={selectedTags.includes(tag.id)}
      className={`rounded border px-2 py-1 text-xs ${selectedTags.includes(tag.id) ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
      onClick={() => void save(async () => { const next = selectedTags.includes(tag.id) ? selectedTags.filter(id => id !== tag.id) : [...selectedTags, tag.id]; await setTaskTags(task.id, next); setSelectedTags(next); return (await getTask(task.id)).data })}>{tag.name}</button>)}{!tags.length && <span className="text-muted-foreground">No tags in your library.</span>}</div>
    const column = columns.find(c => `col:${c.id}` === key)
    return column ? <TaskColumnCell column={column} value={values.find(v => v.taskId === task.id && v.columnId === column.id)?.value ?? null} canManage={canEdit && !busy} workspaceId={task.workspaceId}
      onPickRawFiles={() => setColumnPicker(column)} onSave={async value => {
        const failure = await save(async () => { await setTaskColumnValue(task.id, column.id, value); setValues(current => [...current.filter(v => !(v.taskId === task.id && v.columnId === column.id)), { taskId: task.id, columnId: column.id, value }]); return (await getTask(task.id)).data })
        return failure ? { message: failure } : null
      }} /> : null
  }
  return <section aria-label="Task properties" className="flex flex-col gap-3">
    <h3 className="text-sm font-semibold">Properties</h3>
    {fields.filter(([key]) => hasTaskProperty(task, key)).map(([key, label]) => <div key={key} className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2"><span className={["MANAGER", "PERIOD", ...RESOURCE_SLOTS].includes(key) ? "sr-only" : "text-xs text-muted-foreground"}>{label}</span>{canEdit && <button type="button" disabled={busy} className="text-xs text-muted-foreground hover:text-foreground" onClick={() => void changeProperty(key, true)} aria-label={`Remove ${label} from this task`}>Remove from this task</button>}</div>
      {content(key)}
    </div>)}
    {hasTaskProperty(task, "REFERENCES") && resources.some(i => i.slot === "SCRIPT") && <ResourceSlotEditor slot="SCRIPT" label="Script" workspaceId={task.workspaceId!} taskId={task.id} canEdit={canEdit} project={project} brand={brand}
      items={resources.filter(i => i.slot === "SCRIPT")} onAdd={item => resourceWrite(() => addTaskResource(task.id, item))}
      onRemove={index => resourceWrite(() => removeTaskResource(task.id, resources.filter(i => i.slot === "SCRIPT")[index].id))} />}
    {canEdit && missing.length > 0 && <details className="rounded border p-2 text-xs"><summary className="cursor-pointer">+ Add property</summary><div className="mt-2 flex flex-wrap gap-1">{missing.map(([key, label]) => <Button key={key} type="button" size="xs" variant="outline" disabled={busy} onClick={() => void changeProperty(key)}>{label}</Button>)}</div></details>}
    {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    {columnPicker && project && <RawFilesPicker workspaceId={task.workspaceId!} project={project} brand={brand} taskTitle={task.title} onClose={() => setColumnPicker(null)} onChoose={async url => {
      const failure = await save(async () => { await setTaskColumnValue(task.id, columnPicker.id, url); setValues(current => [...current.filter(v => !(v.taskId === task.id && v.columnId === columnPicker.id)), { taskId: task.id, columnId: columnPicker.id, value: url }]); setColumnPicker(null); return (await getTask(task.id)).data }); return failure
    }} />}
  </section>
}
