"use client"

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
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
  Settings2,
  Share2,
  Users,
  UsersRound,
} from "lucide-react"

import { canEdit, canManageWorkspace, canSeeMoney, canSeeView, canWritePayroll } from "@/lib/access"
import {
  ApiError,
  assignTask,
  bulkSetTaskFolder,
  createProjectFolder,
  deleteProjectFolder,
  renameProjectFolder,
  bulkUpdateTasks,
  ensureProjectFolder,
  getProjectProgress,
  createClientPage,
  getTaskMediaSummary,
  unassignTask,
  updateTask,
  getProjectDiscussionUnread,
  getFolderDiscussionUnread,
  ensureFolderStorage,
  getUserPreferences,
  getTaskColumns,
  createTaskColumn,
  updateTaskColumn,
  deleteTaskColumn,
  setTaskColumnValue,
} from "@/lib/api"
import type { ProjectProgressResponse, TaskColumnType, TaskColumnView } from "@/lib/api"
import type { DeadlineWrite } from "@/lib/deadline"
import type {
  ClientPageKind,
  ClientPageResponse,
  ProjectFolderResponse,
  TaskListItemResponse,
  TaskMediaSummaryResponse,
} from "@/lib/api"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { withFolderScope } from "@/lib/folder-navigation"
import { useProjectResources } from "@/lib/hooks/use-project-resources"
import {
  FolderContentSetupDialog,
  FolderPendingList,
  pendingFolders,
} from "@/components/dashboard/project/folder-content-setup-dialog"
import { ProjectFilesDialog } from "@/components/dashboard/project/project-files-dialog"
import { useScopedTaskList } from "@/lib/hooks/use-scoped-task-list"
import { projectFolderHref, projectTrail, taskPlace, useClientTree } from "@/lib/hooks/use-client-tree"
import { leaveFolderHref, projectFolderScope, projectViewHref } from "@/components/dashboard/project/project-scope"
import { useAddressView } from "@/components/dashboard/project/use-address-view"
import { useCommentUnreadCounts } from "@/lib/hooks/use-comment-unread-counts"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { useLastProject } from "@/lib/hooks/use-last-project"
import { useStoredPreference } from "@/lib/hooks/use-stored-preference"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { htmlToPlainText } from "@/lib/rich-text"
import { assigneeErrorMessage } from "@/lib/task-errors"
import { TASKS_CHANGED_EVENT } from "@/lib/task-events"
import type { TaskColumn } from "@/lib/task-status"
import { NO_SORT, sortTasks, type TaskSort } from "@/lib/task-sort"
import { cn, getInitials } from "@/lib/utils"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { HelpTip } from "@/components/ui/help-tip"
import { LetterAvatar } from "@/components/dashboard/create-task/search-picker"
import ProjectTimelineControl from "@/components/dashboard/project/project-timeline-control"
import { createTasksFromFiles } from "@/components/dashboard/create-task/create-from-files"
import { NewPageDialog, pageKindDescription, pagePreview, ProjectPageSheet } from "@/components/dashboard/project/project-pages"
import {
  BRIEF_CARD_HELP,
  CLIENT_CONTACTS_CARD_HELP,
  LINKS_CARD_HELP,
  NewResourceButton,
  RAW_FILES_CARD_HELP,
  ResourceCard,
  ResourceGroup,
} from "@/components/dashboard/project/project-resource-card"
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
import { useCancelTaskConfirm } from "@/components/dashboard/project/cancel-task-confirm"
import { useDuplicateTask } from "@/components/dashboard/project/duplicate-task-dialog"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { addTaskResource } from "@/lib/api/task-resources"
import RawFilesPicker, { readRawLink } from "@/components/dashboard/project/raw-files-picker"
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
import { useTaskListColumns } from "@/components/dashboard/project/use-task-list-columns"
import { saveTaskPricing, type TaskPricing, type TaskPricingFields } from "@/lib/task-pricing"
import SampleProjectBanner, { SAMPLE_PROJECT_HELP } from "@/components/dashboard/project/sample-project-banner"
import ProjectProgress from "@/components/dashboard/project/project-progress"
import { WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import TeamPerformanceView from "@/components/dashboard/team-performance-view"
import CalendarView from "@/components/dashboard/calendar-view"
import ProductionAnalyticsView from "@/components/dashboard/reports/production-analytics-view"
import ScopedViewGate from "@/components/dashboard/scoped-view-gate"
import type { ProjectViewName } from "./project-scope"

const TASKS_PAGE_SIZE = 200
const RESOURCE_LAYOUTS = ["cards", "compact"] as const
/** How often the closed Discussion button checks for unread messages — the notification bell's pace. */
const DISCUSSION_UNREAD_POLL_MS = 30_000
/** Backend TASK_VERSION_CONFLICT — the task changed after this page loaded it. */
const TASK_VERSION_CONFLICT = 1128
const NO_FOLDERS: ProjectFolderResponse[] = []

type View = ProjectViewName

/** First ~140 characters of the brief as plain text, for the card. */
function briefPreview(html: string | null) {
  if (!html) return null
  const text = htmlToPlainText(html, { singleLine: true })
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
  initialView?: ProjectViewName
  /** Open on the Folders view (`?view=folders`). */
  folderView?: boolean
  /**
   * The subfolder in the URL (`?folder=`) — the page's task SCOPE, whatever the view (video review R1, V08): List, Kanban
   * and Folders all show only its tasks, and a new task is created in it. null = the project's top level.
   */
  folderId?: string | null
  /** `?discussion=1` — a mention notification lands here with the discussion dock open. */
  openDiscussion?: boolean
}) {
  const {
    profile,
    workspaceId,
    workspaceRole,
    access,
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
  const canEditBrief = canEdit(access, "BRIEF", clientId)
  const canEditLinks = canEdit(access, "LINKS", clientId)
  const canEditContacts = canEdit(access, "CONTACTS", clientId)
  const canReadContacts = isWorkspaceAdmin || canEdit(access, "CONTACTS", clientId)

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
  // Video review R1 (V08): the folder no longer forces a view. A link that NAMES a view (the tree's folder links say
  // `?view=folders`, back/forward replays `?view=kanban`) is followed — adjusted during render; one that names only a
  // folder keeps the view on screen.
  const requestedView: View | undefined = folderView ? "folders" : initialView
  useAddressView(requestedView, (requested) => {
    setView(requested)
    setViewTouched(true)
  })
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState<TaskSort>(NO_SORT)
  // VX-D27 — assignees and task kinds go to the server; media type and format are applied here.
  const [filters, setFilters] = useState<TaskFilters>(EMPTY_TASK_FILTERS)
  // A brand's page lists the tasks of all its projects, so it can also say which project each is in.
  const columnOptions: ListColumn[] = isBrandPage ? ["chat", "project", ...ALL_LIST_COLUMNS.slice(1)] : ALL_LIST_COLUMNS
  const { columns, setColumnVisible } = useTaskListColumns(
    JSON.stringify([workspaceId, clientId, folderId]),
    columnOptions,
    undefined,
    currentUser?.id
  )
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
  // WP2.D — the "Setup (n)" disclosure starts closed on every page, so the tasks keep the first screen.
  const [setupOpen, setSetupOpen] = useState(false)
  const setupPanelId = useId()
  const tasksHeadingId = useId()

  const router = useRouter()
  const [media, setMedia] = useState<Record<string, TaskMediaSummaryResponse>>({})
  const [openingFolder, setOpeningFolder] = useState(false)
  const [filesDialogId, setFilesDialogId] = useState<string | null>(null)
  const [setupFolder, setSetupFolder] = useState<ProjectFolderResponse | null>(null)
  // "+ New page" — the project's extra document and link-list cards.
  const [newPageOpen, setNewPageOpen] = useState(false)
  const [openPage, setOpenPage] = useState<ClientPageResponse | null>(null)
  const resourceScopeKey = `${workspaceId}:${clientId}:${folderId}:${JSON.stringify(access?.permissions)}`
  const [resourceWorkspaceId, setResourceWorkspaceId] = useState(resourceScopeKey)
  if (resourceWorkspaceId !== resourceScopeKey) {
    setResourceWorkspaceId(resourceScopeKey)
    setOpenPage(null)
    setFilesDialogId(null)
    setSetupFolder(null)
    setDiscussionUnread(0)
    setDiscussionOpen(false)
    setBriefOpen(false)
    setLinksOpen(false)
    setContactsOpen(false)
    setSetupOpen(false)
  }
  // VX-E10 — the project's progress, from the server (every task, whatever the list's filters show).
  const [progress, setProgress] = useState<ProjectProgressResponse | null>(null)

  const { tasks, reload: loadTasks, error: taskError } = useScopedTaskList(workspaceId, access, {
    clientId,
    size: TASKS_PAGE_SIZE,
    assigneeIds: [...filters.assignees],
    kinds: [...filters.kinds],
    periodId: filters.period ?? undefined,
    projectFolderId: folderId ?? undefined,
  })
  useEffect(() => {
    if (taskError) toast.add({ type: "error", title: "Couldn't load tasks", description: taskError })
  }, [taskError])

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
  // A `?folder=` that names no folder of this project (deleted, or another project's) scopes nothing: a notice and
  // "Back to project" instead of an empty list, New Task files at the top level, and the rail never comes back to it.
  const folderScope = projectFolderScope(folderId, foldersLoaded, projectFolders)
  const folderGone = folderScope === "gone"
  // The folder list may be older than the link (a folder made in another tab): read it again once before saying "gone".
  const recheckedFolder = useRef<string | null>(null)
  useEffect(() => {
    if (folderGone && folderId && recheckedFolder.current !== folderId) {
      recheckedFolder.current = folderId
      reloadFolders()
    }
  }, [folderGone, folderId, reloadFolders])
  const rememberedFolderId = folderGone ? null : folderId
  useEffect(() => {
    if (projectExists) rememberProject(clientId, rememberedFolderId, workspaceId, view)
  }, [projectExists, clientId, rememberedFolderId, workspaceId, view, rememberProject])

  // The sidebar tree highlights the subfolder being shown — in every view (V08); nothing once this page closes.
  const shownFolderId = folderGone ? null : folderId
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

  // Tasks created or claimed elsewhere (board widgets, the dialog below), or a field saved in the task's Details panel —
  // see lib/task-events.ts. CO-07: the custom-column values are re-read too, so a custom field saved in Details shows in
  // its visible column at once.
  useEffect(() => {
    const onChanged = () => {
      void loadTasks()
      reloadColumns()
    }
    window.addEventListener(TASKS_CHANGED_EVENT, onChanged)
    return () => window.removeEventListener(TASKS_CHANGED_EVENT, onChanged)
  }, [loadTasks, reloadColumns])

  const resourceAccessKey = JSON.stringify(access?.permissions)
  const { brief, links, pages, folder: folderResources, loading: resourcesLoading, error: resourcesError,
    setBrief, setLinks, setPages, reload: reloadResources } = useProjectResources(workspaceId, clientId, shownFolderId, resourceAccessKey)
  const contentFolderId = folderResources?.mode === "INDEPENDENT" ? shownFolderId : null
  const contentReady = !shownFolderId || (!resourcesLoading && !!folderResources)
  const pendingFolder = !!shownFolderId && folderResources?.mode === "PENDING"
  const canSetUpFolder = isWorkspaceAdmin && canEditBrief && canEditLinks && canEditContacts
  const canDiscussHere = !shownFolderId || (contentReady && !!folderResources?.pagesVisible)

  // WP2.D — "Setup (n)": everything that sets the project up sits in one disclosure, for whoever can act on it. Each item
  // keeps the exact condition that gated its panel before (D1: nothing widened, nothing newly enabled), so a viewer with
  // nothing to set up — an Editor with the default access — gets no disclosure and no setup panel at all.
  const {
    pendingFolders: setupPendingFolders,
    thisFolder: setupThisFolder,
    copyIntoFolder: copyIntoThisFolder,
    sample: setupSample,
    count: setupCount,
    available: hasSetup,
  } = projectSetupItems({
    folders: projectFolders,
    inFolder: !!shownFolderId,
    openFolder,
    folderMode: pendingFolder ? "PENDING" : contentFolderId ? "INDEPENDENT" : null,
    isSample,
    canSetUpFolder: !!workspaceId && canSetUpFolder,
    canCopyIntoFolder: canEditBrief || canEditLinks || canEditContacts || isWorkspaceAdmin,
    isWorkspaceAdmin,
    canRemoveSample: canEditProject,
  })
  // Where a sub-folder's resources come from — a state line everyone reads, beside the trail.
  const folderContentState = pendingFolder ? "Shared from project" : contentFolderId ? "Own content" : null
  // The title's one (?): what the Sample / Internal tags mean (they used to say it only in `title=`).
  const titleHelp = [
    ...(isSample
      ? [canEditProject ? "A ready-made example — explore it, then move it to Trash." : "A ready-made example.", ...SAMPLE_PROJECT_HELP]
      : []),
    ...(isInternal ? ["The team's own brand — no client portal or client review."] : []),
  ]

  // The Discussion button's unread count, while the dock is closed (the dock itself clears it when it reads).
  const profileId = profile?.id ?? null
  useEffect(() => {
    if (!profileId || discussionOpen || !canDiscussHere) return
    let cancelled = false
    const check = () => {
      if (document.hidden) return
      const request = contentFolderId && workspaceId ? getFolderDiscussionUnread(workspaceId, contentFolderId) : getProjectDiscussionUnread(profileId, clientId)
      request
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
  }, [profileId, clientId, discussionOpen, contentFolderId, workspaceId, canDiscussHere])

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

  // Where "New Task" puts a task: this project, and the sub-folder in scope — whatever the view (V08). The server files it
  // inside the create (one transaction), so it never shows up at the project's top level.
  const taskScope = { clientId, folderId: shownFolderId }

  // A board column's "Add task": an Untitled task of the default kind, moved into that column's status.
  async function addTaskToColumn(column: TaskColumn) {
    if (!workspaceId) return
    const result = await createTasksInScope(workspaceId, taskScope, { kind: "MEDIA", titles: [UNTITLED_TASK], propertySet: "MINIMAL" })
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
  const cancelTask = useCancelTaskConfirm((task) => setStatus(task, "Đã huỷ"))
  // "Duplicate…" in a row's, card's or tile's menu: the copy lands in the list the way New Task's does.
  const duplicate = useDuplicateTask({
    canViewMoneyOf: (task) => canSeeMoney(access, task.clientId ?? undefined),
    memberNameOf: (_task, userId) => {
      const member = membersById.get(userId)
      return member ? memberDisplayName(member) : null
    },
    onDuplicated: () => void loadTasks(),
    onOpenTask: (taskId) => openTask(taskId),
  })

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
    if (!workspaceId) return { message: "No active folder." }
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
      return { message: apiErrorMessage(err, "Couldn't save the link.") }
    }
  }

  // The view goes in the address (`?view=kanban`), so a reload or a shared link opens on it. Video review R1 (V08): the
  // subfolder (`?folder=`) stays — switching List / Kanban / Folders never widens the scope to the whole project.
  function changeView(next: View) {
    setView(next)
    // A choice made here wins over this account's default landing view, which may still be loading.
    setViewTouched(true)
    router.replace(projectViewHref(window.location.href, next), { scroll: false })
  }

  // "Back to project": the only way out of the subfolder — the same view at the project's top level. A push, so the
  // browser's Back returns to the subfolder.
  function leaveFolder() {
    router.push(leaveFolderHref(window.location.href), { scroll: false })
  }

  async function createFolder(name: string) {
    if (!workspaceId) return "No active folder."
    try {
      await createProjectFolder(workspaceId, { clientId, name })
      reloadFolders()
      return null
    } catch (err) {
      return apiErrorMessage(err, "Couldn't create the sub project.")
    }
  }

  async function renameFolder(folder: ProjectFolderResponse, name: string) {
    if (!workspaceId) return "No active folder."
    try {
      await renameProjectFolder(workspaceId, folder.id, name)
      reloadFolders()
      return null
    } catch (err) {
      return apiErrorMessage(err, "Couldn't rename the sub project.")
    }
  }

  async function removeFolder(folder: ProjectFolderResponse) {
    if (!workspaceId) return
    try {
      await deleteProjectFolder(workspaceId, folder.id)
      if (folderId === folder.id) router.replace(withFolderScope(projectFolderHref(clientId), workspaceId))
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't delete the sub project",
        description: apiErrorMessage(err, "Please try again."),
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
        description: apiErrorMessage(err, "Please try again."),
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
      const res = contentFolderId ? await ensureFolderStorage(workspaceId, contentFolderId)
        : await ensureProjectFolder(workspaceId, project.id, project.name)
      setFilesDialogId(res.data.id)
      setOpeningFolder(false)
    } catch (err) {
      setOpeningFolder(false)
      toast.add({
        type: "error",
        title: "Couldn't open the project folder",
        description: apiErrorMessage(err, "Please try again."),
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
      return { message: apiErrorMessage(err, "Couldn't save the value.") }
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
        description: apiErrorMessage(err, "Please try again."),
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
      }, contentFolderId)
      setPages((prev) => [...prev, data])
      setOpenPage(data)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't add the page",
        description: apiErrorMessage(err, "Please try again."),
      })
    }
  }

  /** Pricing: the client's price and the editor's pay, each in its own currency. The server converts both at its live
   * rate, writes the pay in dong to value and wageVND (payroll counts value), recomputes profit, and locks money once
   * payroll closes. */
  async function setPricing(tasks: readonly TaskListItemResponse[], pricing: TaskPricing, fields: TaskPricingFields) {
    return saveTaskPricing(tasks, pricing, fields, loadTasks)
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
      return apiErrorMessage(err, "Couldn't rename the task.")
    }
  }

  /** Deadline from the list's calendar: the request fields (lib/deadline.ts), or null to clear it. */
  async function setDeadline(task: TaskListItemResponse, deadline: DeadlineWrite | null) {
    try {
      await updateTask(task.id, deadline ? { ...deadline, version: task.version } : { clearDeadline: true, version: task.version })
      await loadTasks()
      return null
    } catch (err) {
      if (err instanceof ApiError && err.code === TASK_VERSION_CONFLICT) {
        await loadTasks()
        return "Changed by someone else — reloaded. Pick the date again."
      }
      return apiErrorMessage(err, "Please try again.")
    }
  }

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!project) {
    // An editor's tree holds only the projects their tasks are in — another project isn't "missing", it isn't theirs.
    if (treeEnabled && !isWorkspaceAdmin && !treeLoading) {
      return (
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <p className="text-sm font-medium">This project isn&apos;t one of yours.</p>
            <HelpTip
              topic="project access"
              content={[
                "You see the projects you have a task in.",
                "Ask an Owner or Supervisor of this folder if you need this project.",
              ]}
            />
          </div>
          {/* The way to your own work stays a visible link — a tip can't hold one. */}
          <p className="text-sm text-muted-foreground">
            Your work is on the{" "}
            <Link href="/dashboard/tasks" className="underline underline-offset-2">
              task list
            </Link>
            .
          </p>
        </div>
      )
    }
    return (
      <p className="text-sm text-muted-foreground">{treeLoading ? "Loading…" : "Project not found."}</p>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {/* The project at a glance, as on the reference: who it's for, when, how far along, who's on it — and its
          resources underneath in one compact row, which folds away (remembered per browser). WP2.D: the task list
          comes right after this card; everything that sets the project up waits behind "Setup (n)". */}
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
            {/* The page title (24 px) names the page alone; its tags and their one (?) sit beside it, not inside it. */}
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate type-page">{openFolder ? openFolder.name : project.name}</h1>
              {isSample && (
                <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                  Sample
                </span>
              )}
              {isInternal && (
                <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                  Internal
                </span>
              )}
              {titleHelp.length > 0 && (
                <HelpTip topic={isSample ? "the sample project" : "this internal brand"} content={titleHelp} />
              )}
            </div>
            <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 type-meta">
              <p className="flex min-w-0 items-center gap-1.5" title={trailLabel}>
                <span className="shrink-0 rounded bg-muted px-1.5 font-semibold">
                  {openFolder ? "Sub project" : isBrandPage ? (isInternal ? "Internal" : "Client") : "Project view"}
                </span>
                {brandNode && brandNode.id !== project.id && (
                  <>
                    <span aria-hidden="true">·</span>
                    <Link
                      href={withFolderScope(`/dashboard/projects/${brandNode.id}`, workspaceId)}
                      className="flex min-w-0 items-center gap-1.5 hover:text-foreground hover:underline"
                    >
                      <LetterAvatar label={brandNode.name} className="size-4 text-xs" />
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
              {/* Where this sub-folder's brief, files and links come from: a state, for everyone who opens it. */}
              {folderContentState && (
                <span className="flex shrink-0 items-center gap-1.5">
                  <span aria-hidden="true">·</span>
                  <span>{folderContentState}</span>
                  {contentFolderId && <HelpTip topic="this folder's content" content="Empty sections stay empty." />}
                </span>
              )}
            </div>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {(shownFolderId || folderGone) && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={leaveFolder}>
                <ArrowLeft className="size-4" />
                Back to project
              </Button>
            )}
            <Button
              variant={discussionOpen ? "secondary" : "outline"}
              size="sm"
              className="gap-1.5"
              disabled={!profile || !canDiscussHere}
              aria-pressed={discussionOpen}
              onClick={() => setDiscussionOpen((open) => !open)}
            >
              <MessagesSquare className="size-4" />
              Discussion
              {discussionUnread > 0 && !discussionOpen && (
                <span className="rounded-full bg-primary px-1.5 text-[11px] leading-4 font-semibold text-primary-foreground">
                  {discussionUnread > 99 ? "99+" : discussionUnread}
                  <span className="sr-only"> unread</span>
                </span>
              )}
            </Button>
            {isBrandPage && (
              <span className="flex h-8 items-center gap-1.5 px-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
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
                    <AvatarFallback className="bg-secondary text-xs font-semibold text-secondary-foreground">
                      {getInitials(memberDisplayName(m))}
                    </AvatarFallback>
                  </Avatar>
                ))}
                {projectPeople.length > 3 && (
                  <span className="flex size-6 items-center justify-center rounded-full bg-muted text-xs font-semibold ring-2 ring-card">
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
            {/* WP2.D — one disclosure for everything that sets the project up; nobody without a setup item sees it. */}
            {hasSetup && (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                aria-expanded={setupOpen}
                aria-controls={setupPanelId}
                onClick={() => setSetupOpen((open) => !open)}
              >
                <Settings2 className="size-4" aria-hidden="true" />
                {setupCount > 0 ? `Setup (${setupCount})` : "Setup"}
                <ChevronDown
                  className={cn("size-3.5 transition-transform motion-reduce:transition-none", setupOpen && "rotate-180")}
                  aria-hidden="true"
                />
              </Button>
            )}
          </div>
        </div>

        {shownFolderId && resourcesLoading && <p className="px-4 py-3 text-sm text-muted-foreground">Loading…</p>}
        {resourcesError && <p role="alert" className="px-4 py-3 text-sm text-destructive">{resourcesError} <button type="button" className="underline" onClick={reloadResources}>Retry</button></p>}
        {!resourcesCompact && contentReady && (
          <div className="flex gap-4 overflow-x-auto border-t border-border px-3 py-3 sm:px-4">
            <ResourceGroup icon={FolderOpen} label="Production">
              {(!shownFolderId || folderResources?.briefVisible) && <ResourceCard
                icon={FileText}
                title="Brief"
                help={BRIEF_CARD_HELP}
                description={briefText}
                onClick={() => setBriefOpen(true)}
              />}
              {(!shownFolderId || folderResources?.filesVisible) && <ResourceCard
                icon={FolderOpen}
                title="Raw files & Assets"
                help={RAW_FILES_CARD_HELP}
                description={openingFolder ? "Opening folder..." : null}
                onClick={!openingFolder ? () => void openProjectFolder() : undefined}
              />}
              {pages
                .filter((p) => p.section === "PRODUCTION")
                .map((page) => (
                  <ResourceCard
                    key={page.id}
                    icon={page.kind === "DOCUMENT" ? FileText : Link2}
                    title={page.title}
                    help={pageKindDescription(page.kind)}
                    description={pagePreview(page, briefPreview)}
                    onClick={() => setOpenPage(page)}
                  />
                ))}
            </ResourceGroup>
            <ResourceGroup icon={Link2} label="Management">
              {(!shownFolderId || folderResources?.linksVisible) && <ResourceCard
                icon={Link2}
                title="Links"
                help={LINKS_CARD_HELP}
                description={
                  links.length === 0
                    ? "No links yet."
                    : links
                        .slice(0, 3)
                        .map((l) => l.label)
                        .join(" · ") + (links.length > 3 ? ` · +${links.length - 3}` : "")
                }
                onClick={() => setLinksOpen(true)}
              />}
              {/* Status automation v2 (W5-C) — the client's contact directory; admins only (personal data). */}
              {canReadContacts && (!shownFolderId || folderResources?.contactsVisible) && !isInternal && (
                <ResourceCard
                  icon={UsersRound}
                  title="Client contacts"
                  help={CLIENT_CONTACTS_CARD_HELP}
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
                    help={pageKindDescription(page.kind)}
                    description={pagePreview(page, briefPreview)}
                    onClick={() => setOpenPage(page)}
                  />
                ))}
              {canEditProject && <NewResourceButton onClick={() => setNewPageOpen(true)}>New page</NewResourceButton>}
            </ResourceGroup>
          </div>
        )}

        {/* WP2.D — "Setup (n)": starts closed, so the tasks keep the first screen. Each item keeps the gate its own panel
            had before (D1), and every button in it is outline: the page's one lime button is New Task. */}
        {hasSetup && (
          <div
            id={setupPanelId}
            role="region"
            aria-label="Setup"
            hidden={!setupOpen}
            className="divide-y divide-border border-t border-border px-3 sm:px-4"
          >
            {setupOpen && (
              <>
                {setupThisFolder && (
                  <SetupSection title="Sub project content">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <p className="min-w-0 flex-1 text-sm">Shared from project — this sub project has no own content yet.</p>
                      <Button size="sm" variant="outline" onClick={() => setSetupFolder(setupThisFolder)}>
                        Set up sub project content
                      </Button>
                    </div>
                  </SetupSection>
                )}
                {copyIntoThisFolder && (
                  <SetupSection title="Sub project content">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <p className="min-w-0 flex-1 text-sm">This sub project has its own content.</p>
                      <Button size="sm" variant="outline" onClick={() => setSetupFolder(copyIntoThisFolder)}>
                        Copy from project
                      </Button>
                    </div>
                  </SetupSection>
                )}
                {workspaceId && setupPendingFolders.length > 0 && (
                  <FolderPendingList
                    className="py-4"
                    workspaceId={workspaceId}
                    folders={projectFolders}
                    onSetUp={setSetupFolder}
                    onChanged={() => {
                      reloadFolders()
                      reloadResources()
                    }}
                  />
                )}
                {setupSample && (
                  <SampleProjectBanner className="py-4" workspaceId={workspaceId} canRemove={canEditProject} />
                )}
              </>
            )}
          </div>
        )}
      </section>

      <ProjectFilesDialog folderId={filesDialogId} name={openFolder?.name ?? project.name} onClose={() => setFilesDialogId(null)} />
      {workspaceId && setupFolder && <FolderContentSetupDialog key={setupFolder.id} workspaceId={workspaceId} folder={setupFolder}
        isOwner={workspaceRole === "OWNER"} canActivate={canSetUpFolder} onClose={() => setSetupFolder(null)} onChanged={() => { reloadFolders(); reloadResources() }} />}

      <NewPageDialog open={newPageOpen} onOpenChange={setNewPageOpen} onPick={(kind) => void createPage(kind)} />
      {workspaceId && (
        <ProjectPageSheet
          page={openPage}
          onOpenChange={(open) => !open && setOpenPage(null)}
          workspaceId={workspaceId}
          folderId={contentFolderId}
          canEdit={canEditProject}
          onSaved={(saved) => {
            setPages((prev) => prev.map((p) => (p.id === saved.id ? saved : p)))
            setOpenPage(saved)
          }}
          onDeleted={(pageId) => setPages((prev) => prev.filter((p) => p.id !== pageId))}
        />
      )}

      {/* VX-NAV-BRAND-001 - a brand opened shows its projects first: the task list below still holds every task in
          the brand, but which campaigns exist and how far each one is isn't answerable from a mixed list. */}
      {workspaceId && project.children.length > 0 && (
        <ProjectsOverview workspaceId={workspaceId} brandId={project.id} />
      )}

      {/* WP2.D — the page's main container: its tasks, under a 16 px section title that leads the toolbar. */}
      <section aria-labelledby={tasksHeadingId} className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id={tasksHeadingId} className="mr-1 type-section">
            Tasks
          </h2>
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
                    onCheckedChange={(on) => setColumnVisible(column, on)}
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
              {view === "list" && canEditProject && (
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
                label="Board"
                icon={KanbanSquare}
                active={view === "kanban"}
                onClick={() => changeView("kanban")}
              />
              <ViewIconButton
                label="Sub projects"
                icon={FolderKanban}
                active={view === "folders"}
                onClick={() => changeView("folders")}
              />
              {canSeeView(access, "WORKLOAD") && <ViewIconButton label="Workload" icon={Users} active={view === "workload"} onClick={() => changeView("workload")} />}
              {canSeeView(access, "CALENDAR") && <ViewIconButton label="Calendar" icon={CalendarDays} active={view === "calendar"} onClick={() => changeView("calendar")} />}
              {canSeeView(access, "ANALYTICS") && <ViewIconButton label="Analytics" icon={BarChart3} active={view === "analytics"} onClick={() => changeView("analytics")} />}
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

        {folderGone && view !== "folders" ? (
          <p className="text-sm text-muted-foreground">
            This folder no longer exists — its tasks are back at the project&apos;s top level.
          </p>
        ) : view === "workload" ? (
          <ScopedViewGate view="WORKLOAD"><TeamPerformanceView clientId={clientId} projectFolderId={shownFolderId ?? undefined} /></ScopedViewGate>
        ) : view === "calendar" ? (
          <ScopedViewGate view="CALENDAR"><CalendarView clientId={clientId} projectFolderId={shownFolderId ?? undefined} /></ScopedViewGate>
        ) : view === "analytics" ? (
          <ScopedViewGate view="ANALYTICS"><ProductionAnalyticsView clientId={clientId} projectFolderId={shownFolderId ?? undefined} /></ScopedViewGate>
        ) : view === "folders" ? (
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
            onOpenFolder={(id) => router.push(withFolderScope(projectFolderHref(clientId, id), workspaceId))}
            onOpenTask={openTask}
            onCreateFolder={createFolder}
            onRenameFolder={renameFolder}
            onDeleteFolder={removeFolder}
            onMoveTasks={moveToFolder}
            onCancel={cancelTask.ask}
            onDuplicate={isWorkspaceAdmin ? duplicate.ask : undefined}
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
            canViewMoneyOf={(task) => canSeeMoney(access, task.clientId ?? undefined)}
            selected={selected}
            onSelectedChange={setSelected}
            onOpen={openTask}
            onOpenChat={openTaskChat}
            onRename={renameTask}
            onSetPricing={isWorkspaceAdmin ? setPricing : undefined}
            onSetDeadline={setDeadline}
            moveActor={statusMove.actor}
            onSetStatus={setStatus}
            onSetStatusMany={statusMove.setStatusMany}
            onStart={(task) => void statusMove.start(task)}
            onSubmit={(task) => void statusMove.submit(task)}
            onSetAssignee={setAssignee}
            onCancel={cancelTask.ask}
            onDuplicate={isWorkspaceAdmin ? duplicate.ask : undefined}
            onSetRawFootage={setRawFootage}
            onPickRawFiles={(task, columnId, link) => setRawPicker({ task, columnId, link })}
            workspaceId={workspaceId}
            layoutKey={projectListLayoutKey(clientId)}
            placeOf={(task) => taskPlace(byId, foldersByClient, task.clientId, task.projectFolderId)}
            onAddColumn={(type) => setColumnDialog({ type })}
            columnsRevision={columnsReloadKey}
            canEditColumns={canEditProject}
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
            onCancel={cancelTask.ask}
            onDuplicate={isWorkspaceAdmin ? duplicate.ask : undefined}
            onStart={(task) => void statusMove.start(task)}
            onSubmit={(task) => void statusMove.submit(task)}
            onAddTask={(column) => void addTaskToColumn(column)}
          />
        )}
      </section>

      {/* "Send to the client?" — an admin's drop on Client Approval (or pick of Sent to client) is the real send. */}
      {statusMove.dialog}
      {cancelTask.dialog}
      {duplicate.dialog}

      {workspaceId && (
        <ProjectBriefSheet
          open={briefOpen}
          onOpenChange={setBriefOpen}
          workspaceId={workspaceId}
          clientId={clientId}
          folderId={contentFolderId}
          projectName={contentFolderId ? openFolder?.name ?? project.name : project.name}
          brief={brief}
          onBriefChange={setBrief}
          canEdit={canEditBrief}
          updatedByName={briefAuthor ? memberDisplayName(briefAuthor) : null}
        />
      )}

      {workspaceId && (
        <ProjectLinksSheet
          open={linksOpen}
          onOpenChange={setLinksOpen}
          workspaceId={workspaceId}
          clientId={clientId}
          folderId={contentFolderId}
          projectName={contentFolderId ? openFolder?.name ?? project.name : project.name}
          links={links}
          onLinksChange={setLinks}
          canEdit={canEditLinks}
        />
      )}

      {workspaceId && canReadContacts && !isInternal && (
        <ClientContactsSheet
          open={contactsOpen}
          onOpenChange={setContactsOpen}
          workspaceId={workspaceId}
          clientId={project.id}
          folderId={contentFolderId}
          pageName={contentFolderId ? openFolder?.name ?? project.name : project.name}
          brandName={brandNode?.name ?? project.name}
          projects={(brandNode?.children ?? []).map((c) => ({ id: c.id, name: c.name }))}
          defaultProjectId={project.parentId != null ? project.id : null}
        />
      )}

      {portalPreviewOpen && (
        <PortalPreviewDialog open onOpenChange={setPortalPreviewOpen} defaultClientId={project.id} />
      )}

      {discussionOpen && profile && canDiscussHere && (
        <DiscussionDock
          profileId={profile.id}
          projectId={project.id}
          channelKey={contentFolderId && workspaceId ? `folder:${workspaceId}:${contentFolderId}` : undefined}
          projectName={contentFolderId ? openFolder?.name ?? project.name : project.name}
          subtitle={pendingFolder ? "Shared project discussion" : contentFolderId ? "Folder discussion" : "Team discussion"}
          emptyHint={contentFolderId ? "Discuss this folder with your team." : "Discuss this project with your team."}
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
            if (column) return (await setColumnValue(rawPicker.task, column, url))?.message ?? null
            const chosen = readRawLink(url)
            if (!chosen) return "This storage item could not be selected."
            try {
              await addTaskResource(rawPicker.task.id, chosen.assetId
                ? { slot: "RAW_FOOTAGE", kind: "LIBRARY_ASSET", libraryAssetId: chosen.assetId, label: chosen.label }
                : { slot: "RAW_FOOTAGE", kind: "LIBRARY_FOLDER", libraryFolderId: chosen.folderId, label: chosen.label })
              await loadTasks()
              return null
            } catch (error) { return apiErrorMessage(error, "Could not attach this storage item. Please retry.") }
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
            onUpdated={applyClientUpdate}
          />
        </>
      )}
    </div>
  )
}

/** What the project page's "Setup (n)" disclosure holds for this viewer (WP2.D). */
export interface ProjectSetupInput {
  /** The project's sub-folders. */
  folders: readonly ProjectFolderResponse[]
  /** The page is scoped to a sub-folder (`?folder=`). */
  inFolder: boolean
  /** That sub-folder, once the folder list has it. */
  openFolder: ProjectFolderResponse | null
  /** The sub-folder's content, once read: still the project's (PENDING) or its own (INDEPENDENT). */
  folderMode: "PENDING" | "INDEPENDENT" | null
  isSample: boolean
  /** Activate / set up folders: a board manager holding all three project edits (the page's `canSetUpFolder`). */
  canSetUpFolder: boolean
  /** Copy the project's content into an own-content folder: any project edit, or a board manager. */
  canCopyIntoFolder: boolean
  /** A board manager (`canManageWorkspace`). */
  isWorkspaceAdmin: boolean
  /** "Remove sample" is offered (the page's `canEditProject`, the gate the banner's button already has). */
  canRemoveSample: boolean
}

/**
 * The items of "Setup (n)". Every item keeps the exact gate its panel had before WP2.D (D1: nothing widened):
 * - the folders waiting for setup — at the project's top level, for `canSetUpFolder`;
 * - this pending folder's "Set up folder content" — for `canSetUpFolder`;
 * - this own-content folder's "Copy from project" — for `canCopyIntoFolder`;
 * - the sample project's explainer — for board managers (its "Remove sample" still needs the project edit).
 * `count` is what waits for this viewer: the copy is optional, and the sample counts only for a viewer who can remove
 * it (for anyone else it is an explainer with nothing to do, so "Setup (1)" would promise a task that isn't there).
 * `available` is whether there is anything to show, so a viewer with no item gets no disclosure at all.
 */
export function projectSetupItems(input: ProjectSetupInput) {
  const pending = !input.inFolder && input.canSetUpFolder ? pendingFolders(input.folders) : []
  const thisFolder = input.inFolder && input.folderMode === "PENDING" && input.canSetUpFolder ? input.openFolder : null
  const copyIntoFolder =
    input.inFolder && input.folderMode === "INDEPENDENT" && input.canCopyIntoFolder ? input.openFolder : null
  const sample = input.isSample && input.isWorkspaceAdmin
  const count = pending.length + (thisFolder ? 1 : 0) + (sample && input.canRemoveSample ? 1 : 0)
  return {
    pendingFolders: pending,
    thisFolder,
    copyIntoFolder,
    sample,
    count,
    available: count > 0 || copyIntoFolder !== null || sample,
  }
}

/** One item of the "Setup (n)" panel: its 16 px title, then its state and what to do. */
function SetupSection({ title, children }: { title: string; children: React.ReactNode }) {
  const titleId = `${useId()}-title`
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-2 py-4">
      <h2 id={titleId} className="type-section">
        {title}
      </h2>
      {children}
    </section>
  )
}
