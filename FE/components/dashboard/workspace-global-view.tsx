"use client"

import { useEffect, useId, useMemo, useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { BarChart3, CalendarDays, Columns3, FolderOpen, KanbanSquare, List, MessagesSquare, Plus, Users } from "lucide-react"
import { assignTask, unassignTask, updateTask, type TaskListItemResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { canManageWorkspace, canSeeMoney, canSeeView, canWritePayroll } from "@/lib/access"
import { ActiveFolderProvider, useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { ClientTreeProvider, taskPlace } from "@/lib/hooks/use-client-tree"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { commonFolderMembers, useWorkspaceGlobalData, type GlobalFolderContext } from "@/lib/hooks/use-workspace-global-data"
import { memberDisplayName } from "@/lib/hooks/use-workspace-members"
import { monthFolderHref } from "@/lib/folder-navigation"
import { countLabel, matchesGlobalOnlyFilters, withoutPeopleFilter } from "@/lib/global-view-filters"
import { saveTaskPricing } from "@/lib/task-pricing"
import { NO_SORT, sortTasks, type TaskSort } from "@/lib/task-sort"
import type { TaskColumn } from "@/lib/task-status"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { SortPopover, ToolbarSearch, ViewIconButton, ViewIcons } from "@/components/dashboard/task-toolbar"
import { moveTasksToStage, NewTaskMenu } from "@/components/dashboard/create-task/new-task-menu"
import { TASK_PARAM, useOpenTask } from "@/components/dashboard/task-view/task-view-overlay"
import { useTaskChat } from "@/components/dashboard/chat/chat-dock"
import ProjectTaskList, { GLOBAL_LIST_COLUMNS, LIST_COLUMN_LABELS, type ListColumn } from "@/components/dashboard/project/project-task-list"
import ProjectKanban, { ALL_CARD_FIELDS } from "@/components/dashboard/project/project-kanban"
import ProjectBulkBar from "@/components/dashboard/project/project-bulk-bar"
import { useTaskStatusMove } from "@/components/dashboard/project/use-task-status-move"
import { useTaskListColumns } from "@/components/dashboard/project/use-task-list-columns"
import TaskFilterPopover, { EMPTY_TASK_FILTERS, matchesTaskFilters, taskFilterCount, type TaskFilters } from "@/components/dashboard/project/task-filter-popover"
import { NoProfile, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import DiscussionDock from "@/components/dashboard/project/discussion-dock"
import ProjectLevelBoard from "@/components/dashboard/project-level-board"

const TeamPerformanceView = dynamic(() => import("@/components/dashboard/team-performance-view"))
const CalendarView = dynamic(() => import("@/components/dashboard/calendar-view"))
const ReportsView = dynamic(() => import("@/components/dashboard/reports/reports-view"))
const COLUMNS: ListColumn[] = ["sourceFolder", ...GLOBAL_LIST_COLUMNS]
const VIEW_KEYS = { workload: "WORKLOAD", calendar: "CALENDAR", analytics: "ANALYTICS" } as const
type View = "list" | "kanban" | "folders" | keyof typeof VIEW_KEYS

function FolderScope({ context, onRefresh, children }: { context: GlobalFolderContext; onRefresh: () => void; children: React.ReactNode }) {
  return <ActiveFolderProvider folder={{ ...context.folder, myRole: context.access.role }} access={context.access} refreshAccess={onRefresh}>
    <ClientTreeProvider workspaceId={context.folder.id} enabled canManage={canManageWorkspace(context.access.role)} accessKey={JSON.stringify(context.access)}>
      {children}
    </ClientTreeProvider>
  </ActiveFolderProvider>
}

/**
 * The agency has no board this viewer is on. The list holds only the boards the viewer is a member of (the API's
 * `listMyWorkspaces`), so the agency may well have boards — an Owner or Supervisor who left theirs still sees none —
 * and the title says only what is known: "You're not on a board yet." Only an agency Owner or Supervisor (the sidebar's
 * own check for its "+", `project-tree-panel.tsx` `canCreateFolder`) is pointed at the "+"; everyone else is told who
 * adds them.
 */
function NoBoards({ canCreate }: { canCreate: boolean }) {
  return <Empty className="border border-dashed border-border bg-card py-12">
    <EmptyHeader>
      <EmptyMedia variant="icon"><FolderOpen aria-hidden="true" /></EmptyMedia>
      <EmptyTitle><h2>{"You're not on a board yet."}</h2></EmptyTitle>
      <EmptyDescription>{canCreate ? "Use the + in the sidebar to add one." : "Ask your agency's Owner to add you."}</EmptyDescription>
    </EmptyHeader>
  </Empty>
}

/** Global is team-wide. Every operation and secondary view retains its source folder's scope. */
export default function WorkspaceGlobalView({ initialTaskId, projectLevel = false }: { initialTaskId?: string; projectLevel?: boolean }) {
  const active = useActiveWorkspace()
  // Remount stateful filters and selections when switching teams, including while a previous request is in flight.
  if (active.loading) return <WorkspaceLoading />
  if (active.error) return <WorkspaceError message={active.error} onRetry={active.reload} />
  if (!active.profile) return <NoProfile />
  return <GlobalContents key={active.profile.id} profileId={active.profile.id} initialTaskId={initialTaskId} projectLevel={projectLevel} />
}

function GlobalContents({ profileId, initialTaskId, projectLevel }: { profileId: string; initialTaskId?: string; projectLevel: boolean }) {
  const { profile } = useActiveWorkspace()
  const { user, loading: userLoading } = useCurrentUser()
  const router = useRouter()
  const titleId = useId()
  const { contexts, tasks, media, unread, loading, error, reload } = useWorkspaceGlobalData(profileId)
  const byFolder = useMemo(() => new Map(contexts.map(context => [context.folder.id, context])), [contexts])
  const members = useMemo(() => [...new Map(contexts.flatMap(context => context.members).map(member => [member.userId, member])).values()], [contexts])
  const membersById = useMemo(() => new Map(members.map(member => [member.userId, member])), [members])
  const [view, setView] = useState<View>("list")
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<TaskSort>(NO_SORT)
  const [filters, setFilters] = useState<TaskFilters>(EMPTY_TASK_FILTERS)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [now] = useState(() => Date.now())
  const [discussionOpen, setDiscussionOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [createFolderId, setCreateFolderId] = useState("")
  const [createStage, setCreateStage] = useState<TaskColumn | null>(null)
  const { columns, setColumnVisible } = useTaskListColumns(`team:${profileId}`, COLUMNS)
  const openTask = useOpenTask()
  const openChat = useTaskChat()
  useEffect(() => {
    if (initialTaskId) router.replace(`/dashboard/tasks?${TASK_PARAM}=${encodeURIComponent(initialTaskId)}`)
  }, [initialTaskId, router])
  // Board roles come from each board's access (the server's own isAdmin mirror), never from a role table. A mixed-role
  // person — Editor on one board, Supervisor on another — manages a board, so keeps the people filter and "All tasks".
  const managesAnyBoard = contexts.some(context => canManageWorkspace(context.access.role))
  // The Editor column is only offered to a viewer who manages a board (as on a board's own page, tasks-view.tsx).
  const appliedFilters = useMemo(() => managesAnyBoard ? filters : withoutPeopleFilter(filters), [managesAnyBoard, filters])
  // S3: the aggregate is read without filter parameters, so assignees and kinds are applied here as well.
  const visibleTasks = useMemo(() => sortTasks(tasks.filter(task =>
    task.title.toLowerCase().includes(query.trim().toLowerCase()) && matchesTaskFilters(task, media[task.id], appliedFilters, now)
    && matchesGlobalOnlyFilters(task, appliedFilters)), sort), [tasks, query, media, appliedFilters, now, sort])
  const canManageTask = (task: TaskListItemResponse) => canManageWorkspace(byFolder.get(task.workspaceId)?.access.role ?? null)
  const selectedTasks = visibleTasks.filter(task => selected.has(task.id) && canManageTask(task))
  const selectionMembers = commonFolderMembers(contexts, selectedTasks)
  const creatable = contexts.filter(context => canManageWorkspace(context.access.role))
  const createContext = creatable.find(context => context.folder.id === createFolderId)
  const statusMove = useTaskStatusMove({ workspaceId: null, isAdmin: false, userId: user?.id, onChanged: reload,
    taskActorOf: task => ({ isAdmin: canManageTask(task), userId: user?.id,
      editorsLocked: byFolder.get(task.workspaceId)?.settings.lockStatusForEditors ?? true }) })
  const rowContext = (task: TaskListItemResponse) => ({ canManage: canManageTask(task),
    members: byFolder.get(task.workspaceId)?.members ?? [], moveActor: statusMove.actorOf(task),
    canViewMoney: canSeeMoney(byFolder.get(task.workspaceId)?.access, task.clientId ?? undefined) })
  const placeOf = (task: TaskListItemResponse) => {
    const context = byFolder.get(task.workspaceId)
    return taskPlace(context?.byId ?? new Map(), context?.foldersByClient ?? new Map(), task.clientId, task.projectFolderId)
  }
  async function patch(task: TaskListItemResponse, changes: Parameters<typeof updateTask>[1]) {
    try { await updateTask(task.id, { ...changes, version: task.version }); await reload(); return null }
    catch (err) { await reload(); return apiErrorMessage(err, "Could not save this task. Please try again.") }
  }
  async function setAssignee(task: TaskListItemResponse, assigneeId: string | null) {
    try {
      if (assigneeId) await assignTask(task.id, { assigneeId, version: task.version })
      else await unassignTask(task.id, task.version)
    } catch (err) { toast.add({ type: "error", title: "Could not change assignee", description: apiErrorMessage(err, "Please try again.") }) }
    await reload()
  }
  function startCreating(column: TaskColumn | null = null) { setCreateStage(column); setCreateFolderId(""); setCreateOpen(true) }
  const permittedContexts = view in VIEW_KEYS ? contexts.filter(context => canSeeView(context.access, VIEW_KEYS[view as keyof typeof VIEW_KEYS])) : contexts
  const showProjectBoard = projectLevel && !(view in VIEW_KEYS)
  // The views that show `visibleTasks`; Folders, Workload, Calendar and Analytics are not narrowed by the toolbar. With
  // no board there is no list to narrow (the empty state shows instead), so no "0 shown" either.
  const filtersShow = contexts.length > 0 && (showProjectBoard || view === "list" || view === "kanban")
  const narrowed = filtersShow && (query.trim() !== "" || taskFilterCount(appliedFilters) > 0)
  // Agency Owner/Supervisor: the sidebar's check for creating a board (project-tree-panel.tsx `canCreateFolder`).
  const canCreateBoards = profile?.role === "OWNER" || profile?.role === "ADMIN"
  // D4: one header per viewer, no toggle. No number shows until the rows behind it are loaded.
  const assignedToYou = user ? tasks.filter(task => task.assigneeId === user.id).length : null
  const heading = error ? { title: profile?.name ?? "", meta: [] as string[] }
    : managesAnyBoard ? { title: "All tasks", meta: [profile?.name ?? "", countLabel(contexts.length, "board"), countLabel(tasks.length, "task")] }
    // With no board at all, the empty state below says why; a "0 assigned to you" would add nothing.
    : { title: "Your tasks", meta: assignedToYou === null || contexts.length === 0 ? [] : [`${assignedToYou} assigned to you`] }
  const meta = [...heading.meta, ...(narrowed && !error ? [`${visibleTasks.length} shown`] : [])].filter(Boolean)
  const metaPending = !error && !managesAnyBoard && contexts.length > 0 && assignedToYou === null && userLoading

  return <div className="flex flex-col gap-4">
    <section aria-labelledby={loading ? undefined : titleId} aria-busy={loading || undefined} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3">
      {loading ? <div aria-hidden="true" data-slot="global-header-skeleton" className="flex min-w-0 flex-col gap-2">
        <Skeleton className="h-8 w-40" /><Skeleton className="h-4 w-56" />
      </div> : <div className="min-w-0">
        <h1 id={titleId} className="truncate font-heading text-2xl font-semibold">{heading.title}</h1>
        {meta.length > 0 ? <p className="text-sm text-muted-foreground">{meta.join(" · ")}</p>
          : metaPending && <Skeleton aria-hidden="true" className="mt-1 h-4 w-40" />}
      </div>}
      <Button variant="outline" size="sm" className="ml-auto gap-1.5" onClick={() => setDiscussionOpen(open => !open)}><MessagesSquare className="size-4" />Discussion</Button>
    </section>
    <div className="flex flex-wrap items-center gap-2">
      {creatable.length > 0 && <Button size="sm" onClick={() => startCreating()}><Plus className="mr-1 size-4" />New Task</Button>}
      <ToolbarSearch value={query} onChange={setQuery} />
      <TaskFilterPopover value={appliedFilters} onApply={setFilters} people={members.map(member => ({ id: member.userId, name: memberDisplayName(member) }))} formats={[...new Set(tasks.map(task => task.type).filter(Boolean))]} showPeople={managesAnyBoard} />
      <SortPopover value={sort} onChange={setSort} />
      <DropdownMenu><DropdownMenuTrigger render={<Button variant="outline" size="sm" />}><Columns3 className="mr-1 size-4" />Columns</DropdownMenuTrigger>
        <DropdownMenuContent>{COLUMNS.map(column => <DropdownMenuCheckboxItem key={column} checked={columns.includes(column)} onCheckedChange={checked => setColumnVisible(column, checked === true)}>{LIST_COLUMN_LABELS[column]}</DropdownMenuCheckboxItem>)}</DropdownMenuContent>
      </DropdownMenu>
      <div className="ml-auto"><ViewIcons>
        <ViewIconButton label="List" icon={List} active={view === "list"} onClick={() => setView("list")} />
        <ViewIconButton label="Board" icon={KanbanSquare} active={view === "kanban"} onClick={() => setView("kanban")} />
        <ViewIconButton label="Folders" icon={FolderOpen} active={view === "folders"} onClick={() => setView("folders")} />
        {contexts.some(context => canSeeView(context.access, "WORKLOAD")) && <ViewIconButton label="Workload" icon={Users} active={view === "workload"} onClick={() => setView("workload")} />}
        {contexts.some(context => canSeeView(context.access, "CALENDAR")) && <ViewIconButton label="Calendar" icon={CalendarDays} active={view === "calendar"} onClick={() => setView("calendar")} />}
        {contexts.some(context => canSeeView(context.access, "ANALYTICS")) && <ViewIconButton label="Analytics" icon={BarChart3} active={view === "analytics"} onClick={() => setView("analytics")} />}
      </ViewIcons></div>
    </div>
    {error ? <WorkspaceError message={error} onRetry={() => void reload()} /> : loading ? <p role="status" className="py-10 text-center text-sm text-muted-foreground">Loading…</p> : contexts.length === 0 ? <NoBoards canCreate={canCreateBoards} /> : showProjectBoard || view === "folders" || view in VIEW_KEYS ? <div className="flex flex-col gap-4">
      {permittedContexts.map(context => <section key={context.folder.id} className="rounded-xl border p-4">
        <Link href={monthFolderHref(context.folder.id)} className="mb-3 flex items-center gap-2 font-semibold hover:text-primary"><FolderOpen className="size-4" />{context.folder.name}<span className="ml-auto text-xs font-normal text-muted-foreground">Open folder →</span></Link>
        <FolderScope context={context} onRefresh={() => void reload()}>
          {showProjectBoard ? <ProjectLevelBoard workspaceId={context.folder.id} tasks={visibleTasks.filter(task => task.workspaceId === context.folder.id)} members={context.members} canEdit={canManageWorkspace(context.access.role)} /> : view === "workload" ? <TeamPerformanceView /> : view === "calendar" ? <CalendarView /> : view === "analytics" ? <ReportsView tab="production" /> : <p className="text-sm text-muted-foreground">{countLabel(context.clients.length, "brand")} · {countLabel(tasks.filter(task => task.workspaceId === context.folder.id).length, "task")}</p>}
        </FolderScope>
      </section>)}
      {permittedContexts.length === 0 && <p className="text-sm text-muted-foreground">You do not have access to this view in any folder.</p>}
    </div> : view === "kanban" ? <ProjectKanban projectNameOf={id => contexts.flatMap(context => [...context.byId.values()]).find(client => client.id === id)?.name ?? null} tasks={visibleTasks} membersById={membersById} media={media} unreadComments={unread} fields={ALL_CARD_FIELDS} density="comfortable" canManage={creatable.length > 0} taskContextOf={rowContext} moveActor={statusMove.actor} onOpen={openTask} onSetStatus={statusMove.setStatus} onCancel={task => void statusMove.setStatus(task, "Đã huỷ")} onStart={task => void statusMove.start(task)} onSubmit={task => void statusMove.submit(task)} onAddTask={column => startCreating(column)} /> : <>
      {selectedTasks.length > 0 && <ProjectBulkBar workspaceId={selectedTasks[0].workspaceId} tasks={selectedTasks} members={selectionMembers} currentUserId={user?.id} onDone={() => { setSelected(new Set()); void reload() }} onClear={() => setSelected(new Set())} />}
      <ProjectTaskList workspaceId={null} tasks={visibleTasks} members={members} selectionMembers={selectionMembers} currentUserId={user?.id} media={media} unreadComments={unread} columns={columns} canManage={creatable.length > 0} taskContextOf={rowContext} moveActor={statusMove.actor} folderNameOf={task => byFolder.get(task.workspaceId)?.folder.name ?? null} placeOf={placeOf} selected={selected} onSelectedChange={setSelected} onOpen={openTask} onOpenChat={openChat} onRename={(task, title) => patch(task, { title, version: task.version })} onSetStatus={statusMove.setStatus} onStart={task => void statusMove.start(task)} onSubmit={task => void statusMove.submit(task)} onSetAssignee={setAssignee} onCancel={task => void statusMove.setStatus(task, "Đã huỷ")} onSetPricing={(rows, pricing, fields) => saveTaskPricing(rows, pricing, fields, reload)} onSetDeadline={(task, deadline) => patch(task, { ...(deadline ? { deadline } : { clearDeadline: true }), version: task.version })} layoutKey={`hustly-global:${profileId}`} onReloadTasks={() => void reload()} onAddToGroup={creatable.length ? column => startCreating(column) : undefined} />
    </>}
    <Dialog open={createOpen} onOpenChange={setCreateOpen}><DialogContent className="sm:max-w-md"><DialogHeader><DialogTitle>Create task</DialogTitle><DialogDescription>Choose the folder where these tasks belong.</DialogDescription></DialogHeader>
      <select aria-label="Folder for new tasks" className="h-10 rounded-lg border bg-background px-3 text-sm" value={createFolderId} onChange={event => setCreateFolderId(event.target.value)}><option value="">Choose a folder</option>{creatable.map(context => <option key={context.folder.id} value={context.folder.id}>{context.folder.name}</option>)}</select>
      {createContext && <FolderScope context={createContext} onRefresh={() => void reload()}><NewTaskMenu workspaceId={createContext.folder.id} members={createContext.members} canCreatePeriod={canWritePayroll(createContext.access.role, profile?.role)} onCreated={async ids => { if (createStage) await moveTasksToStage(createContext.folder.id, ids, createStage); setCreateOpen(false); await reload() }} /></FolderScope>}
    </DialogContent></Dialog>
    {statusMove.dialog}
    {discussionOpen && <DiscussionDock profileId={profileId} channelKey="global" projectName="Global" subtitle="Synced with Discussions" emptyHint="Talk to your workspace." members={members} currentUserId={user?.id ?? null} tasks={tasks} onOpenTask={openTask} onClose={() => setDiscussionOpen(false)} onRead={() => {}} />}
  </div>
}
