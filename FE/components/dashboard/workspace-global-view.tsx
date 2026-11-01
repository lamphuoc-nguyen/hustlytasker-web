"use client"

import { useCallback, useEffect, useId, useMemo, useState } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowRight, BarChart3, CalendarDays, CheckCircle2, ChevronDown, Columns3, FolderOpen, KanbanSquare, List, MessagesSquare, Plus, Store, Users, type LucideIcon } from "lucide-react"
import { assignTask, getMarketplaceTasks, unassignTask, updateTask, type TaskListItemResponse } from "@/lib/api"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { canManageWorkspace, canSeeMoney, canSeeView, canWritePayroll } from "@/lib/access"
import { TERMINAL_STATUSES, isKnownTaskStatus } from "@/lib/constants/task"
import { ActiveFolderProvider, useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { ClientTreeProvider, taskPlace } from "@/lib/hooks/use-client-tree"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { FINISHED_PAGE_SIZE, useGlobalFinishedTasks } from "@/lib/hooks/use-global-finished-tasks"
import { useOnboarding } from "@/lib/hooks/use-onboarding"
import { commonFolderMembers, useWorkspaceGlobalData, type GlobalFolderContext } from "@/lib/hooks/use-workspace-global-data"
import { memberDisplayName } from "@/lib/hooks/use-workspace-members"
import { monthFolderHref } from "@/lib/folder-navigation"
import { countLabel, matchesGlobalOnlyFilters, withoutPeopleFilter } from "@/lib/global-view-filters"
import { saveTaskPricing } from "@/lib/task-pricing"
import { NO_SORT, sortTasks, type TaskSort } from "@/lib/task-sort"
import type { TaskColumn } from "@/lib/task-status"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { FormAlert } from "@/components/ui/form-alert"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { SortPopover, ToolbarSearch, ViewIcons } from "@/components/dashboard/task-toolbar"
import { moveTasksToStage, NewTaskMenu } from "@/components/dashboard/create-task/new-task-menu"
import { TASK_PARAM, useOpenTask } from "@/components/dashboard/task-view/task-view-overlay"
import { useTaskChat } from "@/components/dashboard/chat/chat-dock"
import ProjectTaskList, { GLOBAL_LIST_COLUMNS, LIST_COLUMN_LABELS, type ListColumn } from "@/components/dashboard/project/project-task-list"
import ProjectKanban, { ALL_CARD_FIELDS } from "@/components/dashboard/project/project-kanban"
import ProjectBulkBar from "@/components/dashboard/project/project-bulk-bar"
import { useTaskStatusMove } from "@/components/dashboard/project/use-task-status-move"
import { useCancelTaskConfirm } from "@/components/dashboard/project/cancel-task-confirm"
import { useDuplicateTask } from "@/components/dashboard/project/duplicate-task-dialog"
import { useTaskListColumns } from "@/components/dashboard/project/use-task-list-columns"
import { GLOBAL_VIEW_DEFAULT_COLUMNS } from "@/components/dashboard/project/task-list-defaults"
import TaskFilterPopover, { EMPTY_TASK_FILTERS, matchesTaskFilters, taskFilterCount, type TaskFilters } from "@/components/dashboard/project/task-filter-popover"
import { NoProfile, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import DiscussionDock from "@/components/dashboard/project/discussion-dock"
import ProjectLevelBoard from "@/components/dashboard/project-level-board"
import FirstBrandCard from "@/components/dashboard/first-brand-card"
import GettingStartedCard, { gettingStartedBoardId } from "@/components/dashboard/getting-started-card"

// A local boundary for the lazy views: without one, the first open suspends to the dashboard shell and blanks the whole page.
const TeamPerformanceView = dynamic(() => import("@/components/dashboard/team-performance-view"), { loading: () => <WorkspaceLoading /> })
const CalendarView = dynamic(() => import("@/components/dashboard/calendar-view"), { loading: () => <WorkspaceLoading /> })
const ReportsView = dynamic(() => import("@/components/dashboard/reports/reports-view"), { loading: () => <WorkspaceLoading /> })
const COLUMNS: ListColumn[] = ["sourceFolder", ...GLOBAL_LIST_COLUMNS]
const VIEW_KEYS = { workload: "WORKLOAD", calendar: "CALENDAR", analytics: "ANALYTICS" } as const
type View = "list" | "kanban" | "folders" | keyof typeof VIEW_KEYS
type MoreView = Exclude<View, "list" | "kanban">
/** WP2.E — the views behind "More views", in this order. Workload, Calendar and Analytics keep their `canSeeView` gates. */
const MORE_VIEWS: { value: MoreView; label: string; icon: LucideIcon }[] = [
  { value: "folders", label: "Folders", icon: FolderOpen },
  { value: "workload", label: "Workload", icon: Users },
  { value: "calendar", label: "Calendar", icon: CalendarDays },
  { value: "analytics", label: "Analytics", icon: BarChart3 },
]
/** The board page's pool reads one page of 24 (tasks-view.tsx `MarketplacePool`); the line makes the same call. */
const MARKETPLACE_PAGE = { size: 24 }

function FolderScope({ context, onRefresh, children }: { context: GlobalFolderContext; onRefresh: () => void; children: React.ReactNode }) {
  return <ActiveFolderProvider folder={{ ...context.folder, myRole: context.access.role }} access={context.access} refreshAccess={onRefresh}>
    <ClientTreeProvider workspaceId={context.folder.id} enabled canManage={canManageWorkspace(context.access.role)} accessKey={JSON.stringify(context.access)}>
      {children}
    </ClientTreeProvider>
  </ActiveFolderProvider>
}

/**
 * The agency has no folder this viewer is in. The list holds only the folders the viewer is a member of (the API's
 * `listMyWorkspaces`), so the agency may well have folders — an Owner or Supervisor who left theirs still sees none —
 * and the title says only what is known: "You're not in a folder yet." Only an agency Owner or Supervisor (the sidebar's
 * own check for its "+", `project-tree-panel.tsx` `canCreateFolder`) is pointed at the "+"; for everyone else a folder
 * comes with the first task assigned to them, so that is what they are told.
 */
function NoBoards({ canCreate, agencyName }: { canCreate: boolean; agencyName: string }) {
  return <Empty className="border border-dashed border-border bg-card py-12">
    <EmptyHeader>
      <EmptyMedia variant="icon"><FolderOpen aria-hidden="true" /></EmptyMedia>
      <EmptyTitle><h2>{canCreate ? "You're not in a folder yet." : "No tasks for you yet."}</h2></EmptyTitle>
      <EmptyDescription>{canCreate ? "Use the + in the sidebar to add one." : `You've joined ${agencyName}. Tasks assigned to you will appear here.`}</EmptyDescription>
    </EmptyHeader>
  </Empty>
}

/**
 * A board whose marketplace the board page shows this viewer as a pool to claim from (tasks-view.tsx: not a manager of
 * the board, marketplace open). The marketplace flag is the board's own (`MyWorkspaceResponse.marketplaceOpen`).
 */
function claimsFrom(context: GlobalFolderContext): boolean {
  return !canManageWorkspace(context.access.role) && context.folder.marketplaceOpen === true
}

/**
 * WP2.E — how many tasks are open to claim on each board `claimsFrom` picks, read with the call the board page's
 * `MarketplacePool` makes (`getMarketplaceTasks(board, { size: 24 })`; the server answers a closed marketplace with an
 * empty page). The count is the page's `totalElements`. A board still loading or whose read failed has no count, so it
 * gets no line: unknown shows nothing. Read again whenever the page's boards are (focus, every minute, task changes).
 */
function useClaimableCounts(contexts: GlobalFolderContext[]): Record<string, number> {
  const [counts, setCounts] = useState<Record<string, number>>({})
  useEffect(() => {
    const boardIds = contexts.filter(claimsFrom).map(context => context.folder.id)
    if (boardIds.length === 0) return
    let cancelled = false
    void Promise.allSettled(boardIds.map(id => getMarketplaceTasks(id, MARKETPLACE_PAGE))).then(results => {
      if (cancelled) return
      const next: Record<string, number> = {}
      results.forEach((result, index) => {
        if (result.status !== "fulfilled") return
        const page = result.value.data
        next[boardIds[index]] = typeof page.totalElements === "number" ? page.totalElements : page.content.length
      })
      setCounts(next)
    })
    return () => { cancelled = true }
  }, [contexts])
  return counts
}

/** NavLink's selected look plus a non-colour cue (semibold, inset ring): a selected view is never a lime fill (§2.5). */
function viewTabClass(active: boolean) {
  return cn("gap-1.5 text-muted-foreground",
    active && "bg-primary/10 font-semibold text-primary-ink ring-1 ring-primary-ink ring-inset hover:bg-primary/10 hover:text-primary-ink")
}

/**
 * WP2.E (AUDIT 4.3) — two labelled views and "More views". List and Board are toggle buttons (`aria-pressed`); the
 * menu holds Folders and every gated view the viewer may open on some board. While one of those is showing, the menu's
 * button names it and carries `aria-current`, so the current view is always on screen and announced. "Board" is the
 * kanban view's name (owner Q1: the month level is "Folder").
 */
function ViewSwitcher({ view, onChange, moreViews }: { view: View; onChange: (view: View) => void; moreViews: typeof MORE_VIEWS }) {
  const shownMore = MORE_VIEWS.find(option => option.value === view)
  const ShownIcon = shownMore?.icon
  return <ViewIcons>
    <Button variant="ghost" size="sm" aria-pressed={view === "list"} className={viewTabClass(view === "list")} onClick={() => onChange("list")}><List aria-hidden="true" />List</Button>
    <Button variant="ghost" size="sm" aria-pressed={view === "kanban"} className={viewTabClass(view === "kanban")} onClick={() => onChange("kanban")}><KanbanSquare aria-hidden="true" />Board</Button>
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="sm" aria-current={shownMore ? "true" : undefined} className={viewTabClass(shownMore !== undefined)} />}>
        {ShownIcon && <ShownIcon aria-hidden="true" />}{shownMore?.label ?? "More views"}<ChevronDown aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        <DropdownMenuRadioGroup value={shownMore?.value ?? null} onValueChange={value => onChange(value as View)}>
          {moreViews.map(({ value, label, icon: Icon }) => <DropdownMenuRadioItem key={value} value={value} closeOnClick><Icon aria-hidden="true" />{label}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  </ViewIcons>
}

/**
 * Under the list: how much of the finished work is on screen. Search reads only the first matches, so "Load more" belongs
 * to the toggle's pages and a search says when there are more matches than it shows.
 */
function FinishedFooter({ finished, showing, searching, noOpenTasks, onShow }: { finished: ReturnType<typeof useGlobalFinishedTasks>; showing: boolean; searching: boolean; noOpenTasks: boolean; onShow: () => void }) {
  const { count, listedCount, hasMore, loading, loadingMore, matchCount, failed, loadMore, reload } = finished
  if (failed) return <p role="status" className="flex flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground">
    Could not load finished tasks.<Button variant="outline" size="sm" onClick={() => void reload()}>Try again</Button>
  </p>
  if (searching) return matchCount !== null && matchCount > FINISHED_PAGE_SIZE && <p role="status" className="text-center text-sm text-muted-foreground">
    Showing the first {FINISHED_PAGE_SIZE} of {matchCount.toLocaleString("en-US")} finished matches.
  </p>
  // At the start of a month everything can be finished: an empty list must not read as lost work.
  if (!showing) return noOpenTasks && count ? <p role="status" className="flex flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground">
    No open tasks.<Button variant="outline" size="sm" onClick={onShow}>Show {count.toLocaleString("en-US")} finished</Button>
  </p> : null
  return <div role="status" className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
    {loading ? "Loading…" : <p>Showing {listedCount.toLocaleString("en-US")} of {(count ?? listedCount).toLocaleString("en-US")} finished tasks</p>}
    {hasMore && <Button variant="outline" size="sm" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? "Loading…" : "Load more"}</Button>}
  </div>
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
  const { profile, workspaceId: activeBoardId } = useActiveWorkspace()
  const { user, loading: userLoading } = useCurrentUser()
  const router = useRouter()
  const titleId = useId()
  // Project Level View places a project from its finished tasks too, so it reads everything and has no toggle.
  const { contexts, tasks, media, unread, failedFolders, refreshFailed, loading, error, reload } = useWorkspaceGlobalData(profileId, { includeFinished: projectLevel })
  const byFolder = useMemo(() => new Map(contexts.map(context => [context.folder.id, context])), [contexts])
  const members = useMemo(() => [...new Map(contexts.flatMap(context => context.members).map(member => [member.userId, member])).values()], [contexts])
  const membersById = useMemo(() => new Map(members.map(member => [member.userId, member])), [members])
  const [view, setView] = useState<View>("list")
  const [query, setQuery] = useState("")
  const [showFinished, setShowFinished] = useState(false)
  const finished = useGlobalFinishedTasks(projectLevel ? null : profileId, { enabled: showFinished, search: query })
  const { tasks: finishedTasks, media: finishedMedia, unread: finishedUnread, reload: reloadFinished } = finished
  // A write can move a task between the two lists, so both are read again and a caller's await covers both.
  const refresh = useCallback(async () => { await Promise.all([reload(), reloadFinished()]) }, [reload, reloadFinished])
  // Every row the page has. The open list wins a task in both: it was just reopened, or the finished read is older.
  const listedTasks = useMemo(() => {
    const open = new Set(tasks.map(task => task.id))
    return [...tasks, ...finishedTasks.filter(task => !open.has(task.id) && byFolder.has(task.workspaceId))]
  }, [tasks, finishedTasks, byFolder])
  const listedMedia = useMemo(() => ({ ...finishedMedia, ...media }), [media, finishedMedia])
  const listedUnread = useMemo(() => ({ ...finishedUnread, ...unread }), [unread, finishedUnread])
  const openTasks = useMemo(() => tasks.filter(task => !isKnownTaskStatus(task.status) || !TERMINAL_STATUSES.includes(task.status)), [tasks])
  const [sort, setSort] = useState<TaskSort>(NO_SORT)
  const [filters, setFilters] = useState<TaskFilters>(EMPTY_TASK_FILTERS)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [now] = useState(() => Date.now())
  const [discussionOpen, setDiscussionOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [createFolderId, setCreateFolderId] = useState("")
  const [createStage, setCreateStage] = useState<TaskColumn | null>(null)
  // CO-41: Global View alone starts with its source Folder column (the rows come from every folder).
  const { columns, setColumnVisible } = useTaskListColumns(`team:${profileId}`, COLUMNS, GLOBAL_VIEW_DEFAULT_COLUMNS, user?.id)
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
  const visibleTasks = useMemo(() => sortTasks(listedTasks.filter(task =>
    task.title.toLowerCase().includes(query.trim().toLowerCase()) && matchesTaskFilters(task, listedMedia[task.id], appliedFilters, now)
    && matchesGlobalOnlyFilters(task, appliedFilters)), sort), [listedTasks, query, listedMedia, appliedFilters, now, sort])
  const canManageTask = (task: TaskListItemResponse) => canManageWorkspace(byFolder.get(task.workspaceId)?.access.role ?? null)
  const selectedTasks = visibleTasks.filter(task => selected.has(task.id) && canManageTask(task))
  const selectionMembers = commonFolderMembers(contexts, selectedTasks)
  const creatable = contexts.filter(context => canManageWorkspace(context.access.role))
  const createContext = creatable.find(context => context.folder.id === createFolderId)
  const statusMove = useTaskStatusMove({ workspaceId: null, isAdmin: false, userId: user?.id, onChanged: refresh,
    taskActorOf: task => ({ isAdmin: canManageTask(task), userId: user?.id,
      editorsLocked: byFolder.get(task.workspaceId)?.settings.lockStatusForEditors ?? true }) })
  const cancelTask = useCancelTaskConfirm(task => statusMove.setStatus(task, "Đã huỷ"))
  const rowContext = (task: TaskListItemResponse) => ({ canManage: canManageTask(task),
    members: byFolder.get(task.workspaceId)?.members ?? [], moveActor: statusMove.actorOf(task),
    canViewMoney: canSeeMoney(byFolder.get(task.workspaceId)?.access, task.clientId ?? undefined) })
  // "Duplicate…" for a row of a board the viewer manages (the row's `canManage`, as New Task's board list): the copy
  // is made in the row's own board and the list is read again, as after New Task.
  const duplicate = useDuplicateTask({ canViewMoneyOf: task => rowContext(task).canViewMoney ?? false,
    memberNameOf: (task, userId) => {
      const member = byFolder.get(task.workspaceId)?.members.find(candidate => candidate.userId === userId)
      return member ? memberDisplayName(member) : null
    },
    onDuplicated: () => void refresh(), onOpenTask: taskId => openTask(taskId) })
  const placeOf = (task: TaskListItemResponse) => {
    const context = byFolder.get(task.workspaceId)
    return taskPlace(context?.byId ?? new Map(), context?.foldersByClient ?? new Map(), task.clientId, task.projectFolderId)
  }
  async function patch(task: TaskListItemResponse, changes: Parameters<typeof updateTask>[1]) {
    try { await updateTask(task.id, { ...changes, version: task.version }); await refresh(); return null }
    catch (err) { await refresh(); return apiErrorMessage(err, "Could not save this task. Please try again.") }
  }
  async function setAssignee(task: TaskListItemResponse, assigneeId: string | null) {
    try {
      if (assigneeId) await assignTask(task.id, { assigneeId, version: task.version })
      else await unassignTask(task.id, task.version)
    } catch (err) { toast.add({ type: "error", title: "Could not change assignee", description: apiErrorMessage(err, "Please try again.") }) }
    await refresh()
  }
  function startCreating(column: TaskColumn | null = null) { setCreateStage(column); setCreateFolderId(""); setCreateOpen(true) }
  const permittedContexts = view in VIEW_KEYS ? contexts.filter(context => canSeeView(context.access, VIEW_KEYS[view as keyof typeof VIEW_KEYS])) : contexts
  const showProjectBoard = projectLevel && !(view in VIEW_KEYS)
  const finishedApplies = !projectLevel && (view === "list" || view === "kanban")
  // The views that show `visibleTasks`; Folders, Workload, Calendar and Analytics are not narrowed by the toolbar. With
  // no board there is no list to narrow (the empty state shows instead), so no "0 shown" either.
  const filtersShow = contexts.length > 0 && (showProjectBoard || view === "list" || view === "kanban")
  const narrowed = filtersShow && (query.trim() !== "" || taskFilterCount(appliedFilters) > 0)
  // Agency Owner/Supervisor: the sidebar's check for creating a board (project-tree-panel.tsx `canCreateFolder`).
  const canCreateBoards = profile?.role === "OWNER" || profile?.role === "ADMIN"
  // WP2.E — Getting started, for the board `gettingStartedBoardId` picks (the top bar's chip reads the same rule).
  const guideBoardId = loading || error ? null : gettingStartedBoardId(profile?.role, contexts.map(context =>
    ({ id: context.folder.id, role: context.access.role, createdAt: context.folder.createdAt })), activeBoardId)
  const guideContext = guideBoardId ? byFolder.get(guideBoardId) ?? null : null
  // The board page's choice between the two cards (tasks-view.tsx:537-546): "Create your first brand" while the board has
  // no brand but the sample. `clients` is that board's getClients list, loaded with it (a board whose reads failed has
  // no context at all). On this agency-wide page it also waits for the server's onboarding answer that the agency has
  // no brand yet: a new month board starts without brands, and an agency that has some is past its first brand. Only a
  // viewer who gets the guide asks for it (the card and the top bar's chip share the answer).
  const { progress: onboarding } = useOnboarding(guideBoardId ? profileId : null)
  const firstBrand = guideContext !== null && onboarding?.brand === false && guideContext.clients.every(client => client.sample)
  // WP2.E — one line per board with work open to claim, only when there is some.
  const claimable = useClaimableCounts(contexts)
  const claimLines = loading || error ? [] : contexts.filter(claimsFrom)
    .map(context => ({ context, count: claimable[context.folder.id] ?? 0 })).filter(line => line.count > 0)
  const moreViews = MORE_VIEWS.filter(option => !(option.value in VIEW_KEYS)
    || contexts.some(context => canSeeView(context.access, VIEW_KEYS[option.value as keyof typeof VIEW_KEYS])))
  // D4: one header per viewer, no toggle. No number shows until the rows behind it are loaded.
  const assignedToYou = user ? openTasks.filter(task => task.assigneeId === user.id).length : null
  const heading = error ? { title: profile?.name ?? "", meta: [] as string[] }
    : managesAnyBoard ? { title: "All tasks", meta: [profile?.name ?? "", countLabel(contexts.length, "folder"), countLabel(openTasks.length, "open task")] }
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
    {/* The card works on its board: the sample project and a first brand are made there, under that board's rights. */}
    {guideContext && <FolderScope context={guideContext} onRefresh={() => void refresh()}>
      {firstBrand ? <FirstBrandCard workspaceId={guideContext.folder.id} /> : <GettingStartedCard profileId={profileId} workspaceId={guideContext.folder.id} />}
    </FolderScope>}
    {claimLines.length > 0 && <div className="flex flex-col items-start gap-1">
      {claimLines.map(({ context, count }) => <Link key={context.folder.id} href={monthFolderHref(context.folder.id)}
        className="inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
        <Store className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        {countLabel(count, "task")} open to claim in {context.folder.name}
        <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
      </Link>)}
    </div>}
    <div className="flex flex-wrap items-center gap-2">
      {/* One lime button per view: while "Create your first brand" holds the page's (Continue), New Task is outline. */}
      {creatable.length > 0 && <Button size="sm" variant={firstBrand ? "outline" : "default"} className={firstBrand ? undefined : "new-task-cta"} onClick={() => startCreating()}><Plus className="mr-1 size-4" />New Task</Button>}
      <ToolbarSearch value={query} onChange={setQuery} />
      <TaskFilterPopover value={appliedFilters} onApply={setFilters} people={members.map(member => ({ id: member.userId, name: memberDisplayName(member) }))} formats={[...new Set(listedTasks.map(task => task.type).filter(Boolean))]} showPeople={managesAnyBoard} />
      <SortPopover value={sort} onChange={setSort} />
      <DropdownMenu><DropdownMenuTrigger render={<Button variant="outline" size="sm" />}><Columns3 className="mr-1 size-4" />Columns</DropdownMenuTrigger>
        <DropdownMenuContent>{COLUMNS.map(column => <DropdownMenuCheckboxItem key={column} checked={columns.includes(column)} onCheckedChange={checked => setColumnVisible(column, checked === true)}>{LIST_COLUMN_LABELS[column]}</DropdownMenuCheckboxItem>)}</DropdownMenuContent>
      </DropdownMenu>
      {finishedApplies && <Button variant="outline" size="sm" aria-pressed={showFinished} className={showFinished ? viewTabClass(true) : undefined} onClick={() => setShowFinished(shown => !shown)}>
        <CheckCircle2 className="mr-1 size-4" aria-hidden="true" />Show finished{finished.count !== null && ` (${finished.count.toLocaleString("en-US")})`}
      </Button>}
      <div className="ml-auto"><ViewSwitcher view={view} onChange={setView} moreViews={moreViews} /></div>
    </div>
    {!error && failedFolders.length > 0 && <FormAlert variant="error">
      Could not load all folders: {failedFolders.map(folder => folder.name).join(", ")}. Some tasks may be missing or out of date. <Button variant="link" size="sm" className="h-auto p-0 align-baseline" onClick={() => void refresh()}>Try again</Button>
    </FormAlert>}
    {!error && refreshFailed && <p role="status" className="text-sm text-muted-foreground">{"Couldn't refresh. Showing the last loaded tasks."}</p>}
    {error ? <WorkspaceError message={error} onRetry={() => void refresh()} /> : loading ? <p role="status" className="py-10 text-center text-sm text-muted-foreground">Loading…</p> : contexts.length === 0 ? <NoBoards canCreate={canCreateBoards} agencyName={profile?.name ?? "this agency"} /> : showProjectBoard || view === "folders" || view in VIEW_KEYS ? <div className="flex flex-col gap-4">
      {permittedContexts.map(context => <section key={context.folder.id} className="rounded-xl border p-4">
        <Link href={monthFolderHref(context.folder.id)} className="mb-3 flex items-center gap-2 font-semibold hover:text-primary"><FolderOpen className="size-4" />{context.folder.name}<span className="ml-auto text-xs font-normal text-muted-foreground">Open folder →</span></Link>
        <FolderScope context={context} onRefresh={() => void refresh()}>
          {showProjectBoard ? <ProjectLevelBoard workspaceId={context.folder.id} tasks={visibleTasks.filter(task => task.workspaceId === context.folder.id)} members={context.members} canEdit={canManageWorkspace(context.access.role)} /> : view === "workload" ? <TeamPerformanceView /> : view === "calendar" ? <CalendarView /> : view === "analytics" ? <ReportsView tab="production" /> : <p className="text-sm text-muted-foreground">{countLabel(context.clients.length, "brand")} · {countLabel(openTasks.filter(task => task.workspaceId === context.folder.id).length, "open task")}</p>}
        </FolderScope>
      </section>)}
      {permittedContexts.length === 0 && <p className="text-sm text-muted-foreground">You do not have access to this view in any folder.</p>}
    </div> : view === "kanban" ? <ProjectKanban projectNameOf={id => contexts.flatMap(context => [...context.byId.values()]).find(client => client.id === id)?.name ?? null} tasks={visibleTasks} membersById={membersById} media={listedMedia} unreadComments={listedUnread} fields={ALL_CARD_FIELDS} density="comfortable" canManage={creatable.length > 0} taskContextOf={rowContext} moveActor={statusMove.actor} onOpen={openTask} onSetStatus={statusMove.setStatus} onCancel={cancelTask.ask} onDuplicate={duplicate.ask} onStart={task => void statusMove.start(task)} onSubmit={task => void statusMove.submit(task)} onAddTask={column => startCreating(column)} /> : <>
      {selectedTasks.length > 0 && <ProjectBulkBar workspaceId={selectedTasks[0].workspaceId} tasks={selectedTasks} members={selectionMembers} currentUserId={user?.id} onDone={() => { setSelected(new Set()); void refresh() }} onClear={() => setSelected(new Set())} />}
      <ProjectTaskList workspaceId={null} tasks={visibleTasks} members={members} selectionMembers={selectionMembers} currentUserId={user?.id} media={listedMedia} unreadComments={listedUnread} columns={columns} canManage={creatable.length > 0} taskContextOf={rowContext} moveActor={statusMove.actor} folderNameOf={task => byFolder.get(task.workspaceId)?.folder.name ?? null} placeOf={placeOf} selected={selected} onSelectedChange={setSelected} onOpen={openTask} onOpenChat={openChat} onRename={(task, title) => patch(task, { title, version: task.version })} onSetStatus={statusMove.setStatus} onSetStatusMany={statusMove.setStatusMany} onStart={task => void statusMove.start(task)} onSubmit={task => void statusMove.submit(task)} onSetAssignee={setAssignee} onCancel={cancelTask.ask} onDuplicate={duplicate.ask} onSetPricing={(rows, pricing, fields) => saveTaskPricing(rows, pricing, fields, refresh)} onSetDeadline={(task, deadline) => patch(task, { ...(deadline ?? { clearDeadline: true }), version: task.version })} layoutKey={`hustly-global:${profileId}`} onReloadTasks={() => void refresh()} onAddToGroup={creatable.length ? column => startCreating(column) : undefined} />
    </>}
    {finishedApplies && !error && !loading && contexts.length > 0 && <FinishedFooter finished={finished} showing={showFinished} searching={query.trim() !== ""} noOpenTasks={openTasks.length === 0} onShow={() => setShowFinished(true)} />}
    <Dialog open={createOpen} onOpenChange={setCreateOpen}><DialogContent className="sm:max-w-md"><DialogHeader><DialogTitle>Create task</DialogTitle><DialogDescription>Choose the folder where these tasks belong.</DialogDescription></DialogHeader>
      <select aria-label="Folder for new tasks" className="h-10 rounded-lg border bg-background px-3 text-sm" value={createFolderId} onChange={event => setCreateFolderId(event.target.value)}><option value="">Choose a folder</option>{creatable.map(context => <option key={context.folder.id} value={context.folder.id}>{context.folder.name}</option>)}</select>
      {createContext && <FolderScope context={createContext} onRefresh={() => void refresh()}><NewTaskMenu workspaceId={createContext.folder.id} members={createContext.members} canCreatePeriod={canWritePayroll(createContext.access.role, profile?.role)} onCreated={async ids => { if (createStage) await moveTasksToStage(createContext.folder.id, ids, createStage); setCreateOpen(false); await refresh() }} /></FolderScope>}
    </DialogContent></Dialog>
    {statusMove.dialog}
    {cancelTask.dialog}
    {duplicate.dialog}
    {discussionOpen && <DiscussionDock profileId={profileId} channelKey="global" projectName="Global" subtitle="Synced with Discussions" emptyHint="Talk to your agency." members={members} currentUserId={user?.id ?? null} tasks={listedTasks} onOpenTask={openTask} onClose={() => setDiscussionOpen(false)} onRead={() => {}} />}
  </div>
}
