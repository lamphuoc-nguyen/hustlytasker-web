"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeft,
  BarChart3,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Columns3,
  Eye,
  FileText,
  FolderKanban,
  FolderOpen,
  KanbanSquare,
  Link2,
  List,
  MessagesSquare,
  Plus,
  Share2,
  Users,
  UsersRound,
} from "lucide-react"

import { canManageWorkspace, canWritePayroll } from "@/lib/access"
import {
  ApiError,
  assignTask,
  bulkSetTaskFolder,
  createProjectFolder,
  deleteProjectFolder,
  renameProjectFolder,
  bulkUpdateTasks,
  ensureProjectFolder,
  getClientBrief,
  getProjectProgress,
  getClientLinks,
  getClientPages,
  createClientPage,
  getTaskMediaSummary,
  getTasks,
  unassignTask,
  updateTaskPricing,
  updateTask,
  getProjectDiscussionUnread,
  getUserPreferences,
  getTaskColumns,
  createTaskColumn,
  updateTaskColumn,
  deleteTaskColumn,
  setTaskColumnValue,
} from "@/lib/api"
import type { ProjectProgressResponse, TaskColumnType, TaskColumnView } from "@/lib/api"
import type {
  ClientBriefResponse,
  ClientLinkResponse,
  ClientPageKind,
  ClientPageResponse,
  ProjectFolderResponse,
  TaskListItemResponse,
  TaskMediaSummaryResponse,
} from "@/lib/api"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { projectFolderHref, projectTrail, taskPlace, useClientTree } from "@/lib/hooks/use-client-tree"
import { useCommentUnreadCounts } from "@/lib/hooks/use-comment-unread-counts"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { useLastProject } from "@/lib/hooks/use-last-project"
import { useSidebarMinimized } from "@/lib/hooks/use-sidebar-minimized"
import { useStoredPreference } from "@/lib/hooks/use-stored-preference"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { payrollErrorMessage } from "@/lib/payroll-errors"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { assigneeErrorMessage } from "@/lib/task-errors"
import { TASKS_CHANGED_EVENT } from "@/lib/task-events"
import type { TaskColumn } from "@/lib/task-status"
import { NO_SORT, sortTasks, type TaskSort } from "@/lib/task-sort"
import { cn, getInitials } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { LetterAvatar } from "@/components/dashboard/create-task/search-picker"
import ProjectTimelineControl from "@/components/dashboard/project/project-timeline-control"
import { createTasksFromFiles } from "@/components/dashboard/create-task/create-from-files"
import { NewPageDialog, pagePreview, ProjectPageSheet } from "@/components/dashboard/project/project-pages"
import {
  SortPopover,
  ToolbarCount,
  ToolbarSearch,
  ViewIconButton,
  ViewIcons,
} from "@/components/dashboard/task-toolbar"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SegmentedToggle } from "@/components/ui/segmented-toggle"
import { toast } from "@/components/ui/toast"
import { ShareClientLinkDialog } from "@/components/dashboard/client/share-client-link-dialog"
import ShareProjectDialog from "@/components/dashboard/project/share-project-dialog"
import DiscussionDock from "@/components/dashboard/project/discussion-dock"
import WhereFilesGo from "@/components/dashboard/where-files-go"
import {
  createTasksInScope,
  moveTasksToStage,
  NewTaskMenu,
  UNTITLED_TASK,
} from "@/components/dashboard/create-task/new-task-menu"
import { useOpenTask } from "@/components/dashboard/task-view/task-view-overlay"
import { useTaskChat } from "@/components/dashboard/chat/chat-dock"
import ProjectBriefSheet from "@/components/dashboard/project/project-brief-sheet"
import ProjectFoldersView from "@/components/dashboard/project/project-folders-view"
import PortalPreviewDialog from "@/components/dashboard/project/portal-preview-dialog"
import ProjectLinksSheet from "@/components/dashboard/project/project-links-sheet"
import { ClientContactsSheet } from "@/components/dashboard/client-contacts/client-contacts-sheet"
import ProjectBulkBar from "@/components/dashboard/project/project-bulk-bar"
import { useTaskStatusMove } from "@/components/dashboard/project/use-task-status-move"
import RawFilesPicker from "@/components/dashboard/project/raw-files-picker"
import ProjectsOverview from "@/components/dashboard/projects-overview"
import TaskColumnDialog, {
  TASK_COLUMN_TYPES,
  TASK_COLUMN_TYPE_LABELS,
} from "@/components/dashboard/project/task-column-dialog"
import ProjectKanban, {
  ALL_CARD_FIELDS,
  BOARD_DENSITIES,
  CARD_FIELD_LABELS,
  type CardField,
} from "@/components/dashboard/project/project-kanban"
import TaskFilterPopover, {
  EMPTY_TASK_FILTERS,
  matchesTaskFilters,
  type TaskFilters,
} from "@/components/dashboard/project/task-filter-popover"
import ProjectTaskList, {
  ALL_LIST_COLUMNS,
  LIST_COLUMN_LABELS,
  projectListLayoutKey,
  type ListColumn,
} from "@/components/dashboard/project/project-task-list"
import type { TaskPricing } from "@/components/dashboard/project/pricing-cell"
import SampleProjectBanner from "@/components/dashboard/project/sample-project-banner"
import ProjectProgress from "@/components/dashboard/project/project-progress"
import { WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"

const TASKS_PAGE_SIZE = 200
const RESOURCE_LAYOUTS = ["cards", "compact"] as const
/** How often the closed Discussion button checks for unread messages — the notification bell's pace. */
const DISCUSSION_UNREAD_POLL_MS = 30_000
/** Backend TASK_VERSION_CONFLICT — the task changed after this page loaded it. */
const TASK_VERSION_CONFLICT = 1128
const NO_FOLDERS: ProjectFolderResponse[] = []
const DEFAULT_LIST_COLUMNS: ListColumn[] = ["chat", "subfolder", "due", "assignee", "pricing", "status", "raw"]
const WIDE_LIST_COLUMNS: ListColumn[] = ["chat", "subfolder", "due", "assignee", "pricing", "status", "revisions", "raw"]

type View = "list" | "kanban" | "folders"

/** First ~140 characters of the brief as plain text, for the card. */
function briefPreview(html: string | null) {
  if (!html) return null
  const doc = new DOMParser().parseFromString(sanitizeNotesHtml(html), "text/html")
  const text = (doc.body.textContent ?? "").replace(/\s+/g, " ").trim()
  return text.length > 140 ? `${text.slice(0, 140)}…` : text || null
}

/**
 * The Velox project page: where you are, the project's shared resources (brief, raw files, links), then
 * its tasks as a grouped list, a board, or folder tiles. A project is a client or sub-client for now (decision A),
 * so everything here keys off `clientId`; its subfolders (`?folder=`) come from the shared client tree.
 */
export default function ProjectView({
  clientId,
  folderView = false,
  folderId = null,
  openDiscussion = false,
  initialView,
}: {
  clientId: number
  /** `?view=kanban` / `?view=list` — the view in the address, so a reload or a shared link opens on it. */
  initialView?: "list" | "kanban"
  /** Open on the Folders view (`?view=folders`, or any `?folder=`). */
  folderView?: boolean
  /** The subfolder in the URL (`?folder=`) — the Folders view shows it; null = the project's top level. */
  folderId?: string | null
  /** `?discussion=1` — a mention notification lands here with the discussion dock open. */
  openDiscussion?: boolean
}) {
  const {
    profile,
    workspaceId,
    workspaceRole,
    loading: workspaceLoading,
    error: workspaceError,
    reload: reloadWorkspace,
  } = useActiveWorkspace()
  const {
    byId,
    brandFolders,
    loading: treeLoading,
    enabled: treeEnabled,
    foldersByClient,
    foldersLoaded,
    reloadFolders,
    setActiveFolderId,
    applyUpdate: applyClientUpdate,
  } = useClientTree()
  const projectFolders = foldersByClient.get(clientId) ?? NO_FOLDERS
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  const membersById = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members])
  const { user: currentUser } = useCurrentUser()
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)
  // Brief and link writes are profile ADMIN+ server-side, same as every other client-tree write — and a workspace
  // admin's: an editor reads a project (its brief, links and pages), never edits it.
  const canEditProject = isWorkspaceAdmin && (profile?.role === "OWNER" || profile?.role === "ADMIN")

  const trail = projectTrail(byId, clientId, brandFolders)
  const project = trail.nodes.at(-1)
  const trailLabel = [trail.folder?.name ?? "Brands", ...trail.nodes.map((n) => n.name)].join(" / ")
  const brandNode = trail.nodes[0]
  // A brand with projects under it opens as the brand's page (CLIENT · name · PROJECTS n), as on the reference.
  const isBrandPage = project != null && project.parentId == null && project.children.length > 0
  // VX-E01: an internal brand (and its campaigns) is the team's own — no portal to preview or share.
  const isInternal = trail.nodes[0]?.raw.brandKind === "INTERNAL"
  // VX-E03: the ready-made example brand (and its campaign) — labelled, and removable in one step.
  const isSample = trail.nodes[0]?.raw.sample === true

  // VX-R02: this account's own default view, once it arrives — a URL that names a folder still wins, and so does
  // any switch the person makes on the page.
  const [view, setView] = useState<View>(folderView ? "folders" : initialView ?? "list")
  const [viewTouched, setViewTouched] = useState(folderView || initialView !== undefined)
  useEffect(() => {
    let cancelled = false
    getUserPreferences()
      .then(({ data }) => {
        if (cancelled || !data.defaultProjectView) return
        setView((current) => (viewTouched ? current : (data.defaultProjectView as View)))
      })
      .catch(() => {
        // No preference reachable: the page keeps its own default.
      })
    return () => {
      cancelled = true
    }
    // Once per mount: a later change of `viewTouched` must not refetch or re-apply.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  // Following a folder link (the tree, back/forward) switches to the Folders view — adjusted during render.
  const [urlFolderId, setUrlFolderId] = useState(folderId)
  if (folderId !== urlFolderId) {
    setUrlFolderId(folderId)
    if (folderId) {
      setView("folders")
      setViewTouched(true)
    }
  }
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<TaskSort>(NO_SORT)
  // VX-D27 — assignees and task kinds go to the server; media type and format are applied here.
  const [filters, setFilters] = useState<TaskFilters>(EMPTY_TASK_FILTERS)
  // Until someone picks columns, the list follows the sidebar: collapsed to the rail, the wider page also shows Revisions.
  const [columnChoice, setColumnChoice] = useState<ListColumn[] | null>(null)
  const [sidebarMinimized] = useSidebarMinimized()
  // A brand's page lists the tasks of all its projects, so it can also say which project each is in.
  const columnOptions: ListColumn[] = isBrandPage ? ["chat", "project", ...ALL_LIST_COLUMNS.slice(1)] : ALL_LIST_COLUMNS
  const defaultColumns = sidebarMinimized ? WIDE_LIST_COLUMNS : DEFAULT_LIST_COLUMNS
  const columns =
    columnChoice ?? (isBrandPage ? ["chat", "project", ...defaultColumns.filter((c) => c !== "chat")] : defaultColumns)
  const [cardFields, setCardFields] = useState<CardField[]>(ALL_CARD_FIELDS)
  // Remembered per browser: whoever reviews by thumbnail keeps comfortable, whoever triages keeps compact.
  const [density, setDensity] = useStoredPreference("velox-board-density", "comfortable", BOARD_DENSITIES)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const openTaskView = useOpenTask()
  // The list's Chat button docks the task's chat in the corner, Messenger-style.
  const openChat = useTaskChat()
  const [linksOpen, setLinksOpen] = useState(false)
  const [contactsOpen, setContactsOpen] = useState(false)
  const [briefOpen, setBriefOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [rawPicker, setRawPicker] = useState<
    { task: TaskListItemResponse; columnId?: string; link?: { folderId: string; assetId: string | null; label: string } | null } | null
  >(null)
  // VX-TASK-COLUMN-MENU-001 — the project's own columns and their values, loaded with the list they belong to.
  const [customColumns, setCustomColumns] = useState<TaskColumnView[]>([])
  const [customValues, setCustomValues] = useState<Map<string, Map<string, string>>>(new Map())
  const [columnDialog, setColumnDialog] = useState<{ type: TaskColumnType; column?: TaskColumnView } | null>(null)
  const [columnToDelete, setColumnToDelete] = useState<TaskColumnView | null>(null)
  const [deletingColumn, setDeletingColumn] = useState(false)
  const [resourcesLayout, setResourcesLayout] = useStoredPreference("velox-project-resources", "cards", RESOURCE_LAYOUTS)
  const resourcesCompact = resourcesLayout === "compact"
  const [discussionOpen, setDiscussionOpen] = useState(openDiscussion)
  const [discussionUnread, setDiscussionUnread] = useState(0)
  const [advancedShareOpen, setAdvancedShareOpen] = useState(false)
  const [portalPreviewOpen, setPortalPreviewOpen] = useState(false)

  const router = useRouter()
  const [tasks, setTasks] = useState<TaskListItemResponse[]>([])
  const [media, setMedia] = useState<Record<string, TaskMediaSummaryResponse>>({})
  const [openingFolder, setOpeningFolder] = useState(false)
  const [links, setLinks] = useState<ClientLinkResponse[]>([])
  // "+ New page" — the project's extra document and link-list cards.
  const [pages, setPages] = useState<ClientPageResponse[]>([])
  const [newPageOpen, setNewPageOpen] = useState(false)
  const [openPage, setOpenPage] = useState<ClientPageResponse | null>(null)
  const [brief, setBrief] = useState<ClientBriefResponse | null>(null)
  // VX-E10 — the project's progress, from the server (every task, whatever the list's filters show).
  const [progress, setProgress] = useState<ProjectProgressResponse | null>(null)

  const loadTasks = useCallback(async () => {
    if (!workspaceId) return
    try {
      const res = await getTasks(workspaceId, {
        clientId,
        size: TASKS_PAGE_SIZE,
        assigneeIds: [...filters.assignees],
        kinds: [...filters.kinds],
        // Payroll period round C: one period id, "none" (tasks without a period), or any.
        periodId: filters.period ?? undefined,
      })
      setTasks(res.data.content)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't load tasks",
        description: err instanceof ApiError ? err.message : undefined,
      })
    }
  }, [workspaceId, clientId, filters.assignees, filters.kinds, filters.period])

  // Same wrapper as TaskBoardView: the fetch's setState lands after the await, not synchronously in the effect.
  useEffect(() => {
    async function run() {
      await loadTasks()
    }
    run()
  }, [loadTasks])

  // VX-E10: re-read whenever the list does (a status change, a new task), so the figure never lags the rows.
  useEffect(() => {
    if (!workspaceId) return
    let cancelled = false
    async function run() {
      try {
        const { data } = await getProjectProgress(workspaceId!, clientId)
        if (!cancelled) setProgress(data)
      } catch {
        // No figure rather than a wrong one.
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [workspaceId, clientId, tasks])

  // VX-D31: this project (and subfolder) is where the Projects rail brings you back to. Only once it's known to exist.
  const { remember: rememberProject } = useLastProject()
  const projectExists = project != null
  useEffect(() => {
    if (projectExists) rememberProject(clientId, view === "folders" ? folderId : null)
  }, [projectExists, clientId, folderId, view, rememberProject])

  // The sidebar tree highlights the subfolder being shown; nothing once the Folders view (or this page) closes.
  const shownFolderId = view === "folders" ? folderId : null
  /** VX-NAV-SUBFOLDER-001 — the sub-folder on screen, when the page is scoped to one. */
  const openFolder = shownFolderId ? projectFolders.find((f) => f.id === shownFolderId) ?? null : null
  // VX-R11: what the sharer is looking at when they press Share — the dialog says the link covers the project anyway.
  const shownFolder = shownFolderId ? projectFolders.find((f) => f.id === shownFolderId) ?? null : null
  useEffect(() => {
    setActiveFolderId(shownFolderId)
    return () => setActiveFolderId(null)
  }, [shownFolderId, setActiveFolderId])

  // The keyed-reload pattern the rest of this page uses: the fetch lives in the effect, and a counter re-runs it.
  const [columnsReloadKey, setColumnsReloadKey] = useState(0)
  const reloadColumns = useCallback(() => setColumnsReloadKey((k) => k + 1), [])

  useEffect(() => {
    if (!workspaceId) return
    let cancelled = false
    getTaskColumns(workspaceId, clientId)
      .then(({ data }) => {
        if (cancelled) return
        setCustomColumns(data.columns)
        const byTask = new Map<string, Map<string, string>>()
        for (const value of data.values) {
          const row = byTask.get(value.taskId) ?? new Map<string, string>()
          row.set(value.columnId, value.value)
          byTask.set(value.taskId, row)
        }
        setCustomValues(byTask)
      })
      .catch(() => {
        // A project with no columns is the normal case; a failure here must not take the task list with it.
        if (!cancelled) {
          setCustomColumns([])
          setCustomValues(new Map())
        }
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, clientId, columnsReloadKey])

  // Tasks created or claimed elsewhere (board widgets, the dialog below) — see lib/task-events.ts.
  useEffect(() => {
    const onChanged = () => void loadTasks()
    window.addEventListener(TASKS_CHANGED_EVENT, onChanged)
    return () => window.removeEventListener(TASKS_CHANGED_EVENT, onChanged)
  }, [loadTasks])

  // Editors read these too (the server allows the projects their tasks are in), so they load for every member.
  useEffect(() => {
    if (!workspaceId) return
    let cancelled = false
    // Either card just shows its empty state if its read fails; opening the sheet still works.
    getClientLinks(workspaceId, clientId)
      .then((res) => {
        if (!cancelled) setLinks(res.data)
      })
      .catch(() => {})
    getClientPages(workspaceId, clientId)
      .then((res) => {
        if (!cancelled) setPages(res.data)
      })
      .catch(() => {})
    getClientBrief(workspaceId, clientId)
      .then((res) => {
        if (!cancelled) setBrief(res.data)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [workspaceId, clientId])

  // The Discussion button's unread count, while the dock is closed (the dock itself clears it when it reads).
  const profileId = profile?.id ?? null
  useEffect(() => {
    if (!profileId || discussionOpen) return
    let cancelled = false
    const check = () => {
      if (document.hidden) return
      getProjectDiscussionUnread(profileId, clientId)
        .then(({ data }) => {
          if (!cancelled) setDiscussionUnread(data.count)
        })
        .catch(() => {})
    }
    check()
    const timer = setInterval(check, DISCUSSION_UNREAD_POLL_MS)
    return () => {
      cancelled = true
      clearInterval(timer)
    }
  }, [profileId, clientId, discussionOpen])

  const briefText = useMemo(() => briefPreview(brief?.brief ?? null), [brief])
  const briefAuthor = brief?.updatedById ? membersById.get(brief.updatedById) : undefined

  const taskIds = useMemo(() => tasks.map((t) => t.id), [tasks])
  // Keyed by the id list, not the array: a reload that returns the same tasks doesn't refetch posters.
  const taskIdsKey = taskIds.join(",")

  // Bumped when a file lands on a task the list already shows (dropped files), so its poster and version appear.
  const [mediaNonce, setMediaNonce] = useState(0)
  // Outputs, latest version and posters come from the review side, one call per page of tasks.
  useEffect(() => {
    if (!workspaceId || !taskIdsKey) return
    let cancelled = false
    getTaskMediaSummary(workspaceId, taskIdsKey.split(","))
      .then((summaries) => {
        if (!cancelled) setMedia(Object.fromEntries(summaries.map((m) => [m.taskId, m])))
      })
      .catch(() => {
        // Rows fall back to the type icon and no version — the list itself still works.
      })
    return () => {
      cancelled = true
    }
  }, [workspaceId, taskIdsKey, mediaNonce])
  const { counts: unreadComments, clearTask: clearUnreadComments } = useCommentUnreadCounts(workspaceId, taskIds)
  // Opening a task shows the full-screen task view over this page (`?task=`); its unread badge clears as it opens.
  const openTask = (taskId: string) => {
    clearUnreadComments(taskId)
    openTaskView(taskId)
  }

  const openTaskChat = (taskId: string) => {
    clearUnreadComments(taskId)
    openChat(taskId)
  }

  const taskTypes = useMemo(() => [...new Set(tasks.map((t) => t.type).filter(Boolean))].sort(), [tasks])
  // Who's on this project: everyone assigned one of its tasks.
  const projectPeople = useMemo(
    () =>
      [...new Set(tasks.map((t) => t.assigneeId).filter((id): id is string => !!id))]
        .map((id) => membersById.get(id))
        .filter((m): m is NonNullable<typeof m> => !!m),
    [tasks, membersById]
  )

  // "Created today / last 7 days" is measured from when the page opened — near enough, and stable across renders.
  const [now] = useState(() => Date.now())
  const visibleTasks = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const filtered = tasks.filter(
      (t) => (!needle || t.title.toLowerCase().includes(needle)) && matchesTaskFilters(t, media[t.id], filters, now)
    )
    return sortTasks(filtered, sort)
  }, [tasks, query, sort, filters, media, now])

  // A reload can drop tasks (cancelled, moved to another project) — keep only ids still on screen.
  const selectedTasks = visibleTasks.filter((t) => selected.has(t.id))

  // Where "New Task" puts a task: this project, and the sub-folder open in the Folders view.
  const taskScope = { clientId, folderId: shownFolderId }

  // A board column's "Add task": an Untitled task of the default kind, moved into that column's status.
  async function addTaskToColumn(column: TaskColumn) {
    if (!workspaceId) return
    const result = await createTasksInScope(workspaceId, taskScope, { kind: "MEDIA", titles: [UNTITLED_TASK] })
    if ("error" in result) {
      toast.add({ type: "error", title: result.error })
      return
    }
    await moveTasksToStage(workspaceId, result.ids, column)
    await loadTasks()
  }

  // Status moves from the board, the list's status menus and row drags (spec v2 §10): the rules, T4, the send
  // confirmation and the error texts live in the hook.
  const statusMove = useTaskStatusMove({
    workspaceId,
    isAdmin: isWorkspaceAdmin,
    userId: currentUser?.id,
    onChanged: loadTasks,
  })
  const setStatus = statusMove.setStatus

  async function setAssignee(task: TaskListItemResponse, assigneeId: string | null) {
    try {
      if (assigneeId) await assignTask(task.id, { assigneeId, version: task.version })
      else await unassignTask(task.id, task.version)
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't change the assignee", description: assigneeErrorMessage(err, "") || undefined })
    }
    await loadTasks()
  }

  // Through bulk/update with one item: it edits just the RAW part of the packed `resources` column, keeping the
  // task's B-roll and submission links — a plain PATCH of `resources` would have to re-pack them here.
  async function setRawFootage(task: TaskListItemResponse, url: string) {
    if (!workspaceId) return { message: "No active workspace." }
    try {
      const res = await bulkUpdateTasks(workspaceId, {
        items: [{ taskId: task.id, version: task.version }],
        links: { linkRaw: url },
      })
      const row = res.data.results[0]
      // VX-RESOURCE-CONFLICT-001 — the save carries the version this row was read at, so 1128 means someone else
      // changed this task in the meantime and nothing was written. That is a different answer from a bad value.
      if (row && !row.ok) {
        return { message: row.message ?? "Couldn't save the link.", conflict: row.code === TASK_VERSION_CONFLICT }
      }
      await loadTasks()
      return null
    } catch (err) {
      return { message: err instanceof ApiError ? err.message : "Couldn't save the link." }
    }
  }

  // The view goes in the address (`?view=kanban`), so a reload or a shared link opens on it. Leaving the Folders view
  // drops `?folder=` too, so a reload doesn't land back in the subfolder.
  function changeView(next: View) {
    setView(next)
    // A choice made here wins over this account's default landing view, which may still be loading.
    setViewTouched(true)
    const url = new URL(window.location.href)
    if (next !== "folders") url.searchParams.delete("folder")
    url.searchParams.set("view", next)
    router.replace(`${url.pathname}${url.search}`, { scroll: false })
  }

  async function createFolder(name: string) {
    if (!workspaceId) return "No active workspace."
    try {
      await createProjectFolder(workspaceId, { clientId, name })
      reloadFolders()
      return null
    } catch (err) {
      return err instanceof ApiError ? err.message : "Couldn't create the folder."
    }
  }

  async function renameFolder(folder: ProjectFolderResponse, name: string) {
    if (!workspaceId) return "No active workspace."
    try {
      await renameProjectFolder(workspaceId, folder.id, name)
      reloadFolders()
      return null
    } catch (err) {
      return err instanceof ApiError ? err.message : "Couldn't rename the folder."
    }
  }

  async function removeFolder(folder: ProjectFolderResponse) {
    if (!workspaceId) return
    try {
      await deleteProjectFolder(workspaceId, folder.id)
      if (folderId === folder.id) router.replace(projectFolderHref(clientId))
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete the folder",
        description: err instanceof ApiError ? err.message : undefined,
      })
    }
    reloadFolders()
    await loadTasks()
  }

  // Through the bulk route even for one task: per-row results say which ones didn't move (another project's folder).
  async function moveToFolder(moving: TaskListItemResponse[], targetId: string | null) {
    if (!workspaceId || moving.length === 0) return
    const target = targetId ? projectFolders.find((f) => f.id === targetId)?.name ?? "the folder" : "the project"
    try {
      const { data } = await bulkSetTaskFolder(workspaceId, {
        items: moving.map((t) => ({ taskId: t.id, version: t.version })),
        projectFolderId: targetId,
      })
      toast.add({
        type: data.failed === 0 ? "success" : "error",
        title:
          data.failed === 0
            ? `Moved ${data.succeeded} to ${target}`
            : `Moved ${data.succeeded}, ${data.failed} couldn't move to ${target}`,
        description: data.results.find((r) => !r.ok)?.message ?? undefined,
      })
    } catch (err) {
      toast.add({
        type: "error",
        title: `Couldn't move to ${target}`,
        description: err instanceof ApiError ? err.message : undefined,
      })
    }
    reloadFolders()
    await loadTasks()
  }

  // The project's own folder in Storage — created on first open, found by client id after that.
  async function openProjectFolder() {
    if (!workspaceId || !project) return
    setOpeningFolder(true)
    try {
      const res = await ensureProjectFolder(workspaceId, project.id, project.name)
      router.push(`/dashboard/files?folder=${encodeURIComponent(res.data.id)}`)
    } catch (err) {
      setOpeningFolder(false)
      toast.add({
        type: "error",
        title: "Couldn't open the project folder",
        description: err instanceof ApiError ? err.message : undefined,
      })
    }
  }

  /** The server normalises what it stores (a number's digits, a date's yyyy-MM-dd), so re-read rather than guess. */
  async function setColumnValue(task: TaskListItemResponse, column: TaskColumnView, value: string) {
    try {
      await setTaskColumnValue(task.id, column.id, value)
      reloadColumns()
      return null
    } catch (err) {
      return { message: err instanceof ApiError ? err.message : "Couldn't save the value." }
    }
  }

  async function deleteColumn(column: TaskColumnView) {
    if (!workspaceId) return
    setDeletingColumn(true)
    try {
      await deleteTaskColumn(workspaceId, clientId, column.id)
      reloadColumns()
      setColumnToDelete(null)
      toast.add({ type: "success", title: `Deleted “${column.name}”` })
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete the column",
        description: err instanceof ApiError ? err.message : undefined,
      })
    } finally {
      setDeletingColumn(false)
    }
  }

  // "+ New page": the card is made at once (under Management), then opens to be written.
  async function createPage(kind: ClientPageKind) {
    setNewPageOpen(false)
    if (!workspaceId) return
    try {
      const { data } = await createClientPage(workspaceId, clientId, {
        kind,
        section: "MANAGEMENT",
        title: kind === "DOCUMENT" ? "Untitled page" : "Links",
      })
      setPages((prev) => [...prev, data])
      setOpenPage(data)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't add the page",
        description: err instanceof ApiError ? err.message : undefined,
      })
    }
  }

  /** Pricing: the client's price and the editor's pay, each in its own currency. The server converts both at its live
   * rate, writes the pay in dong to value and wageVND (payroll counts value), recomputes profit, and locks money once
   * payroll closes. */
  async function setPricing(task: TaskListItemResponse, pricing: TaskPricing) {
    try {
      await updateTaskPricing(task.id, {
        clientCurrency: pricing.clientCurrency,
        clientPrice: pricing.clientPrice,
        editorCurrency: pricing.editorCurrency,
        editorAmount: pricing.editorAmount,
        version: task.version,
      })
      await loadTasks()
      return null
    } catch (err) {
      if (err instanceof ApiError && err.code === TASK_VERSION_CONFLICT) {
        await loadTasks()
        return "Changed by someone else — reloaded. Save again to keep your prices."
      }
      // A task in a locked or closed payroll period (1197), or whose editor is paid there (1348): English, by action.
      return payrollErrorMessage(err, "taskMoney", "Couldn't save the prices.")
    }
  }

  async function renameTask(task: TaskListItemResponse, title: string) {
    try {
      await updateTask(task.id, { title, version: task.version })
      await loadTasks()
      return null
    } catch (err) {
      if (err instanceof ApiError && err.code === TASK_VERSION_CONFLICT) {
        // Someone else changed the task since the list loaded. Reload so the row carries the new version — the draft
        // stays in the input, and Enter saves it over the fresh copy.
        await loadTasks()
        return "Changed by someone else — reloaded. Press Enter to save your name anyway."
      }
      return err instanceof ApiError ? err.message : "Couldn't rename the task."
    }
  }

  /** Deadline from the list's calendar: an ISO date-time, or null to clear it. */
  async function setDeadline(task: TaskListItemResponse, deadline: string | null) {
    try {
      await updateTask(task.id, deadline ? { deadline, version: task.version } : { clearDeadline: true, version: task.version })
      await loadTasks()
      return null
    } catch (err) {
      if (err instanceof ApiError && err.code === TASK_VERSION_CONFLICT) {
        await loadTasks()
        return "Changed by someone else — reloaded. Pick the date again."
      }
      return err instanceof ApiError ? err.message : "Please try again."
    }
  }

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!project) {
    // An editor's tree holds only the projects their tasks are in — another project isn't "missing", it isn't theirs.
    if (treeEnabled && !isWorkspaceAdmin && !treeLoading) {
      return (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">This project isn&apos;t one of yours.</p>
          <p className="text-sm text-muted-foreground">
            You see the projects you have a task in. Your work is on the{" "}
            <Link href="/dashboard/tasks" className="underline underline-offset-2">
              task list
            </Link>
            ; ask an admin of this workspace if you need this project.
          </p>
        </div>
      )
    }
    return (
      <p className="text-sm text-muted-foreground">{treeLoading ? "Loading project..." : "Project not found."}</p>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {/* The project at a glance, as on the reference: who it's for, when, how far along, who's on it — and its
          resources underneath, which fold away (remembered per browser) to give the task list the height. */}
      <section aria-label="Project" className="rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 sm:px-4">
          <button
            type="button"
            aria-expanded={!resourcesCompact}
            aria-label={resourcesCompact ? "Show project resources" : "Hide project resources"}
            onClick={() => setResourcesLayout(resourcesCompact ? "cards" : "compact")}
            className="flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {resourcesCompact ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
          </button>
          {isBrandPage ? (
            <LetterAvatar label={project.name} className="size-10 text-base" />
          ) : (
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground">
              <FolderOpen className="size-5" aria-hidden="true" />
            </span>
          )}
          <div className="min-w-0">
            <h1 className="flex min-w-0 items-center gap-2 text-xl font-semibold tracking-tight">
              <span className="truncate">{openFolder ? openFolder.name : project.name}</span>
              {isSample && (
                <span
                  className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground"
                  title="A ready-made example — explore it, then move it to Trash"
                >
                  Sample
                </span>
              )}
              {isInternal && (
                <span
                  className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground"
                  title="The team's own brand — no client portal or client review"
                >
                  Internal
                </span>
              )}
            </h1>
            <p className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground" title={trailLabel}>
              <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase">
                {openFolder ? "Sub-folder" : isBrandPage ? (isInternal ? "Internal" : "Client") : "Project view"}
              </span>
              {brandNode && brandNode.id !== project.id && (
                <>
                  <span aria-hidden="true">·</span>
                  <Link
                    href={`/dashboard/projects/${brandNode.id}`}
                    className="flex min-w-0 items-center gap-1.5 hover:text-foreground hover:underline"
                  >
                    <LetterAvatar label={brandNode.name} className="size-4 text-[9px]" />
                    <span className="truncate">{brandNode.name}</span>
                  </Link>
                </>
              )}
              {openFolder && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate">{project.name}</span>
                </>
              )}
            </p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {openFolder && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => changeView("list")}>
                <ArrowLeft className="size-4" />
                Back to project
              </Button>
            )}
            <Button
              variant={discussionOpen ? "secondary" : "outline"}
              size="sm"
              className="gap-1.5"
              disabled={!profile}
              aria-pressed={discussionOpen}
              onClick={() => setDiscussionOpen((open) => !open)}
            >
              <MessagesSquare className="size-4" />
              Discussion
              {discussionUnread > 0 && !discussionOpen && (
                <span className="rounded-full bg-primary px-1.5 text-[10px] leading-4 font-semibold text-primary-foreground">
                  {discussionUnread > 99 ? "99+" : discussionUnread}
                  <span className="sr-only"> unread</span>
                </span>
              )}
            </Button>
            {isBrandPage && (
              <span className="flex h-8 items-center gap-1.5 px-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                Projects
                <span className="text-sm text-foreground tabular-nums normal-case">{project.children.length}</span>
              </span>
            )}
            {workspaceId && !isBrandPage && (
              <ProjectTimelineControl
                workspaceId={workspaceId}
                project={project.raw}
                progress={progress}
                canEdit={canEditProject}
                onSaved={applyClientUpdate}
              />
            )}
            {progress && <ProjectProgress progress={progress} variant="ring" />}
            {projectPeople.length > 0 && (
              <span className="flex items-center -space-x-1.5" title={projectPeople.map(memberDisplayName).join(", ")}>
                {projectPeople.slice(0, 3).map((m) => (
                  <Avatar key={m.userId} className="size-6 ring-2 ring-card">
                    <AvatarImage src={m.avatarUrl ?? undefined} alt="" />
                    <AvatarFallback className="bg-secondary text-[9px] font-semibold text-secondary-foreground">
                      {getInitials(memberDisplayName(m))}
                    </AvatarFallback>
                  </Avatar>
                ))}
                {projectPeople.length > 3 && (
                  <span className="flex size-6 items-center justify-center rounded-full bg-muted text-[9px] font-semibold ring-2 ring-card">
                    +{projectPeople.length - 3}
                  </span>
                )}
              </span>
            )}
            {isWorkspaceAdmin && !isInternal && (
              <Button
                variant="ghost"
                size="sm"
                className="gap-1.5"
                title="See what the client sees"
                onClick={() => setPortalPreviewOpen(true)}
              >
                <Eye className="size-4" />
                <span className="sr-only sm:not-sr-only">Preview</span>
              </Button>
            )}
            {isWorkspaceAdmin && !isInternal && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setShareOpen(true)}>
                <Share2 className="size-4" />
                Share
              </Button>
            )}
          </div>
        </div>

        {!resourcesCompact && (
          <div className="flex gap-3 overflow-x-auto border-t border-border px-3 py-3 sm:px-4">
            <ResourceGroupLabel icon={FolderOpen}>Production</ResourceGroupLabel>
            <ResourceCard
              icon={FileText}
              title="Brief"
              description={briefText ?? "Campaign goals, audience and deliverables"}
              onClick={() => setBriefOpen(true)}
            />
            <ResourceCard
              icon={FolderOpen}
              title="Raw files & Assets"
              description={openingFolder ? "Opening folder..." : "Uploads go to storage — they don't create tasks"}
              onClick={!openingFolder ? () => void openProjectFolder() : undefined}
              extra={<WhereFilesGo />}
            />
            {pages
              .filter((p) => p.section === "PRODUCTION")
              .map((page) => (
                <ResourceCard
                  key={page.id}
                  icon={page.kind === "DOCUMENT" ? FileText : Link2}
                  title={page.title}
                  description={pagePreview(page, briefPreview)}
                  onClick={() => setOpenPage(page)}
                />
              ))}
            <ResourceGroupLabel icon={Link2}>Management</ResourceGroupLabel>
            <ResourceCard
              icon={Link2}
              title="Links"
              description={
                links.length === 0
                  ? "No links yet."
                  : links
                      .slice(0, 3)
                      .map((l) => l.label)
                      .join(" · ") + (links.length > 3 ? ` · +${links.length - 3}` : "")
              }
              onClick={() => setLinksOpen(true)}
            />
            {/* Status automation v2 (W5-C) — the client's contact directory; admins only (personal data). */}
            {isWorkspaceAdmin && !isInternal && (
              <ResourceCard
                icon={UsersRound}
                title="Client contacts"
                description="Who at the client gets updates and their own review link, and on which channels."
                onClick={() => setContactsOpen(true)}
              />
            )}
            {pages
              .filter((p) => p.section === "MANAGEMENT")
              .map((page) => (
                <ResourceCard
                  key={page.id}
                  icon={page.kind === "DOCUMENT" ? FileText : Link2}
                  title={page.title}
                  description={pagePreview(page, briefPreview)}
                  onClick={() => setOpenPage(page)}
                />
              ))}
            {canEditProject && (
              <button
                type="button"
                onClick={() => setNewPageOpen(true)}
                className="flex h-28 w-40 shrink-0 flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border text-sm text-muted-foreground transition-colors hover:border-ring hover:bg-accent/40 hover:text-foreground"
              >
                <Plus className="size-5" aria-hidden="true" />
                New page
              </button>
            )}
          </div>
        )}
      </section>

      <NewPageDialog open={newPageOpen} onOpenChange={setNewPageOpen} onPick={(kind) => void createPage(kind)} />
      {workspaceId && (
        <ProjectPageSheet
          page={openPage}
          onOpenChange={(open) => !open && setOpenPage(null)}
          workspaceId={workspaceId}
          canEdit={canEditProject}
          onSaved={(saved) => {
            setPages((prev) => prev.map((p) => (p.id === saved.id ? saved : p)))
            setOpenPage(saved)
          }}
          onDeleted={(pageId) => setPages((prev) => prev.filter((p) => p.id !== pageId))}
        />
      )}

      {isSample && <SampleProjectBanner workspaceId={workspaceId} canRemove={canEditProject} />}

      {/* VX-NAV-BRAND-001 - a brand opened shows its projects first: the task list below still holds every task in
          the brand, but which campaigns exist and how far each one is isn't answerable from a mixed list. */}
      {workspaceId && project.children.length > 0 && (
        <ProjectsOverview workspaceId={workspaceId} brandId={project.id} />
      )}

      <div className="flex flex-wrap items-center gap-2">
        {isWorkspaceAdmin && (
          <NewTaskMenu
            workspaceId={workspaceId}
            scope={taskScope}
            members={members}
            onCreated={() => loadTasks()}
            canCreatePeriod={canWritePayroll(workspaceRole, profile?.role)}
          />
        )}
        <ToolbarSearch value={query} onChange={setQuery} />
        <TaskFilterPopover
          value={filters}
          onApply={setFilters}
          people={members.map((m) => ({ id: m.userId, name: memberDisplayName(m) }))}
          formats={taskTypes}
          showPeople={isWorkspaceAdmin}
          periodWorkspaceId={workspaceId}
        />
        <SortPopover value={sort} onChange={setSort} />
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="gap-1.5" />}>
            <Columns3 className="size-3.5" />
            {view === "list" ? "Columns" : "Fields"}
            <ToolbarCount count={view === "list" ? columns.length + customColumns.length : cardFields.length} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            {view === "list"
              ? columnOptions.map((column) => (
                <DropdownMenuCheckboxItem
                  key={column}
                  checked={columns.includes(column)}
                  // Kept in the options' order, whatever order they're toggled in.
                  onCheckedChange={(on) =>
                    setColumnChoice(columnOptions.filter((c) => (c === column ? on : columns.includes(c))))
                  }
                >
                  {LIST_COLUMN_LABELS[column]}
                </DropdownMenuCheckboxItem>
              ))
              : null}
            {view === "list" &&
              customColumns.map((column) => (
                <DropdownMenuCheckboxItem key={column.id} checked disabled>
                  {column.name}
                </DropdownMenuCheckboxItem>
              ))}
            {view === "list" && isWorkspaceAdmin && (
              <>
                <DropdownMenuSeparator />
                {/* VX-TASK-COLUMN-MENU-001 — the six types, in the order the design lists them.
                    base-ui requires a Label to sit inside a Group; bare, it throws on open. */}
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                    Add custom column
                  </DropdownMenuLabel>
                  {TASK_COLUMN_TYPES.map((type) => (
                    <DropdownMenuItem key={type} onClick={() => setColumnDialog({ type })}>
                      {TASK_COLUMN_TYPE_LABELS[type]}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </>
            )}
            {view !== "list"
              ? ALL_CARD_FIELDS.map((field) => (
                  <DropdownMenuCheckboxItem
                    key={field}
                    checked={cardFields.includes(field)}
                    onCheckedChange={(on) =>
                      setCardFields(ALL_CARD_FIELDS.filter((f) => (f === field ? on : cardFields.includes(f))))
                    }
                  >
                    {CARD_FIELD_LABELS[field]}
                  </DropdownMenuCheckboxItem>
                ))
              : null}
          </DropdownMenuContent>
        </DropdownMenu>
        <div className="ml-auto flex items-center gap-2">
          {view === "kanban" && (
            <SegmentedToggle
              value={density}
              onChange={setDensity}
              options={[
                { value: "comfortable", label: "Comfortable" },
                { value: "compact", label: "Compact" },
              ]}
            />
          )}
          <ViewIcons>
            <ViewIconButton label="List" icon={List} active={view === "list"} onClick={() => changeView("list")} />
            <ViewIconButton
              label="Kanban"
              icon={KanbanSquare}
              active={view === "kanban"}
              onClick={() => changeView("kanban")}
            />
            <ViewIconButton
              label="Folders"
              icon={FolderKanban}
              active={view === "folders"}
              onClick={() => changeView("folders")}
            />
            {isWorkspaceAdmin && <ViewIconButton label="Workload" icon={Users} href="/dashboard/team-performance" />}
            <ViewIconButton label="Calendar" icon={CalendarDays} href="/dashboard/calendar" />
            {isWorkspaceAdmin && <ViewIconButton label="Analytics" icon={BarChart3} href="/dashboard/reports" />}
          </ViewIcons>
        </div>
      </div>

      {view === "list" && workspaceId && selectedTasks.length > 0 && (
        <ProjectBulkBar
          workspaceId={workspaceId}
          tasks={selectedTasks}
          members={members}
          currentUserId={currentUser?.id}
          folders={projectFolders}
          onDone={() => {
            setSelected(new Set())
            reloadFolders()
            void loadTasks()
          }}
          onClear={() => setSelected(new Set())}
        />
      )}

      {view === "folders" ? (
        <ProjectFoldersView
          tasks={visibleTasks}
          folders={projectFolders}
          foldersLoaded={foldersLoaded}
          folderId={folderId}
          media={media}
          membersById={membersById}
          unreadComments={unreadComments}
          fields={cardFields}
          canManage={isWorkspaceAdmin}
          onOpenFolder={(id) => router.push(projectFolderHref(clientId, id))}
          onOpenTask={openTask}
          onCreateFolder={createFolder}
          onRenameFolder={renameFolder}
          onDeleteFolder={removeFolder}
          onMoveTasks={moveToFolder}
          onCancel={(task) => void setStatus(task, "Đã huỷ")}
        />
      ) : view === "list" ? (
        <ProjectTaskList
          tasks={visibleTasks}
          members={members}
          currentUserId={currentUser?.id}
          unreadComments={unreadComments}
          media={media}
          columns={columns}
          canManage={isWorkspaceAdmin}
          selected={selected}
          onSelectedChange={setSelected}
          onOpen={openTask}
          onOpenChat={openTaskChat}
          onRename={renameTask}
          onSetPricing={isWorkspaceAdmin ? setPricing : undefined}
          onSetDeadline={setDeadline}
          moveActor={statusMove.actor}
          onSetStatus={setStatus}
          onStart={(task) => void statusMove.start(task)}
          onSubmit={(task) => void statusMove.submit(task)}
          onSetAssignee={setAssignee}
          onCancel={(task) => void setStatus(task, "Đã huỷ")}
          onSetRawFootage={setRawFootage}
          onPickRawFiles={(task, columnId, link) => setRawPicker({ task, columnId, link })}
          workspaceId={workspaceId}
          layoutKey={projectListLayoutKey(clientId)}
          placeOf={(task) => taskPlace(byId, foldersByClient, task.clientId, task.projectFolderId)}
          onAddColumn={(type) => setColumnDialog({ type })}
          customColumns={customColumns}
          customValues={customValues}
          onSetColumnValue={setColumnValue}
          onReloadTasks={() => void loadTasks()}
          onRenameColumn={(column) => setColumnDialog({ type: column.type, column })}
          onAddToGroup={(column) => void addTaskToColumn(column)}
          onDropFiles={
            workspaceId && currentUser
              ? (column, files) =>
                  void createTasksFromFiles({
                    workspaceId,
                    scope: taskScope,
                    column,
                    files,
                    assigneeId: currentUser.id,
                    onEach: async () => {
                      await loadTasks()
                      setMediaNonce((n) => n + 1)
                    },
                  })
              : undefined
          }
          onDeleteColumn={setColumnToDelete}
        />
      ) : (
        <ProjectKanban
          tasks={visibleTasks}
          membersById={membersById}
          projectNameOf={(id) => byId.get(id)?.name ?? null}
          media={media}
          unreadComments={unreadComments}
          density={density}
          fields={cardFields}
          canManage={isWorkspaceAdmin}
          moveActor={statusMove.actor}
          onOpen={openTask}
          onSetStatus={setStatus}
          onCancel={(task) => void setStatus(task, "Đã huỷ")}
          onStart={(task) => void statusMove.start(task)}
          onSubmit={(task) => void statusMove.submit(task)}
          onAddTask={(column) => void addTaskToColumn(column)}
        />
      )}

      {/* "Send to the client?" — an admin's drop on Client Approval (or pick of Sent to client) is the real send. */}
      {statusMove.dialog}

      {workspaceId && (
        <ProjectBriefSheet
          open={briefOpen}
          onOpenChange={setBriefOpen}
          workspaceId={workspaceId}
          clientId={clientId}
          projectName={project.name}
          brief={brief}
          onBriefChange={setBrief}
          canEdit={canEditProject}
          updatedByName={briefAuthor ? memberDisplayName(briefAuthor) : null}
        />
      )}

      {workspaceId && (
        <ProjectLinksSheet
          open={linksOpen}
          onOpenChange={setLinksOpen}
          workspaceId={workspaceId}
          clientId={clientId}
          projectName={project.name}
          links={links}
          onLinksChange={setLinks}
          canEdit={canEditProject}
        />
      )}

      {workspaceId && isWorkspaceAdmin && !isInternal && (
        <ClientContactsSheet
          open={contactsOpen}
          onOpenChange={setContactsOpen}
          workspaceId={workspaceId}
          clientId={project.id}
          pageName={project.name}
          brandName={brandNode?.name ?? project.name}
          projects={(brandNode?.children ?? []).map((c) => ({ id: c.id, name: c.name }))}
          defaultProjectId={project.parentId != null ? project.id : null}
        />
      )}

      {portalPreviewOpen && (
        <PortalPreviewDialog open onOpenChange={setPortalPreviewOpen} defaultClientId={project.id} />
      )}

      {discussionOpen && profile && (
        <DiscussionDock
          profileId={profile.id}
          projectId={project.id}
          projectName={project.name}
          members={members}
          currentUserId={currentUser?.id ?? null}
          tasks={tasks}
          onOpenTask={openTask}
          onClose={() => setDiscussionOpen(false)}
          onRead={() => setDiscussionUnread(0)}
        />
      )}

      {workspaceId && rawPicker && (
        <RawFilesPicker
          workspaceId={workspaceId}
          project={{ id: project.id, name: project.name }}
          // The brand a campaign sits under — its shared files are the picker's second tab.
          brand={
            project.parentId != null && trail.nodes[0] && trail.nodes[0].id !== project.id
              ? { id: trail.nodes[0].id, name: trail.nodes[0].name }
              : null
          }
          taskTitle={rawPicker.task.title}
          initialLink={rawPicker.link}
          onClose={() => setRawPicker(null)}
          onChoose={async (url) => {
            const column = rawPicker.columnId
              ? customColumns.find((c) => c.id === rawPicker.columnId)
              : undefined
            const failure = column
              ? await setColumnValue(rawPicker.task, column, url)
              : await setRawFootage(rawPicker.task, url)
            return failure?.message ?? null
          }}
        />
      )}

      {columnDialog && workspaceId && (
        <TaskColumnDialog
          type={columnDialog.type}
          column={columnDialog.column}
          onClose={() => setColumnDialog(null)}
          onSubmit={async (values) => {
            if (columnDialog.column) {
              await updateTaskColumn(workspaceId, clientId, columnDialog.column.id, values)
            } else {
              await createTaskColumn(workspaceId, clientId, {
                name: values.name,
                type: columnDialog.type,
                options: values.options,
              })
            }
            reloadColumns()
          }}
        />
      )}

      {columnToDelete && (
        <Dialog open onOpenChange={(open) => !open && !deletingColumn && setColumnToDelete(null)}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Delete “{columnToDelete.name}”?</DialogTitle>
              <DialogDescription>
                The column and everything entered under it go for the whole team. This can&apos;t be undone.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" disabled={deletingColumn} onClick={() => setColumnToDelete(null)}>
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={deletingColumn}
                onClick={() => void deleteColumn(columnToDelete)}
              >
                Delete column
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {workspaceId && isWorkspaceAdmin && (
        <>
          <ShareProjectDialog
            open={shareOpen}
            onOpenChange={setShareOpen}
            workspaceId={workspaceId}
            projectId={project.id}
            projectName={project.name}
            members={members}
            tasks={tasks.map((t) => ({ id: t.id, title: t.title }))}
            isBrand={project.parentId == null}
            campaigns={project.children.map((c) => c.name)}
            folderName={shownFolder?.name ?? null}
            onOpenAdvanced={() => {
              setShareOpen(false)
              setAdvancedShareOpen(true)
            }}
          />
          {/* Link password and "Receive requests" — the older dialog, reached from the new one. */}
          <ShareClientLinkDialog
            open={advancedShareOpen}
            onOpenChange={setAdvancedShareOpen}
            client={project.raw}
            workspaceId={workspaceId}
          />
        </>
      )}
    </div>
  )
}

/** A resource card on the project header: its name, and a preview of what's inside. The whole card opens it. */
function ResourceCard({
  icon: Icon,
  title,
  description,
  onClick,
  extra,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  description: string
  onClick?: () => void
  /** A small control at the foot of the card (it sits above the card's own click). */
  extra?: React.ReactNode
}) {
  return (
    <div
      className={cn(
        "relative flex h-28 w-60 shrink-0 flex-col gap-1.5 rounded-xl border border-border bg-background/60 px-3.5 py-3 transition-colors",
        onClick ? "hover:border-ring hover:bg-accent/40" : "opacity-70"
      )}
    >
      <span className="flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        {onClick ? (
          <button type="button" onClick={onClick} className="truncate text-left after:absolute after:inset-0">
            {title}
          </button>
        ) : (
          <span className="truncate">{title}</span>
        )}
      </span>
      <span className="line-clamp-3 text-xs text-muted-foreground">{description}</span>
      {extra && <span className="relative z-10 mt-auto w-fit">{extra}</span>}
    </div>
  )
}

/** "PRODUCTION" / "MANAGEMENT", written up the side of their group of cards. */
function ResourceGroupLabel({
  icon: Icon,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>
  children: React.ReactNode
}) {
  return (
    <span className="flex w-5 shrink-0 flex-col items-center gap-1.5 pt-1 text-muted-foreground">
      <Icon className="size-3.5" aria-hidden="true" />
      <span className="text-[10px] font-semibold tracking-wider uppercase [writing-mode:vertical-rl] rotate-180">
        {children}
      </span>
    </span>
  )
}
