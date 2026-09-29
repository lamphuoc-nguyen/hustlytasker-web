"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeft,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Columns3,
  Eye,
  FileText,
  FolderOpen,
  Link2,
  MessagesSquare,
  Search,
  Share2,
} from "lucide-react"

import { canManageWorkspace } from "@/lib/access"
import {
  ApiError,
  assignTask,
  bulkSetTaskFolder,
  bulkUpdateTaskStatus,
  createProjectFolder,
  deleteProjectFolder,
  renameProjectFolder,
  bulkUpdateTasks,
  ensureProjectFolder,
  getClientBrief,
  getProjectProgress,
  getClientLinks,
  getTask,
  getTaskMediaSummary,
  getTasks,
  unassignTask,
  updateTask,
  updateTaskStatus,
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
  ProjectFolderResponse,
  TaskListItemResponse,
  TaskMediaSummaryResponse,
  ReviewMediaKind,
  TaskStatusValue,
} from "@/lib/api"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { projectFolderHref, projectTrail, useClientTree } from "@/lib/hooks/use-client-tree"
import { useCommentUnreadCounts } from "@/lib/hooks/use-comment-unread-counts"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { useLastProject } from "@/lib/hooks/use-last-project"
import { useStoredPreference } from "@/lib/hooks/use-stored-preference"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { assigneeErrorMessage } from "@/lib/task-errors"
import { COLUMN_TITLES, CREATE_COLUMN_TO_STATUS, type TaskColumn } from "@/lib/task-status"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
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
import CreateTaskDialog from "@/components/dashboard/create-task/create-task-dialog"
import { submitTaskWizard } from "@/components/dashboard/create-task/submit-wizard"
import type { CreateTaskFormData, OnClientCreated } from "@/components/dashboard/create-task/types"
import TaskDetailModal from "@/components/dashboard/task-detail-modal-lazy"
import ProjectBriefSheet from "@/components/dashboard/project/project-brief-sheet"
import ProjectFoldersView from "@/components/dashboard/project/project-folders-view"
import PortalPreviewDialog from "@/components/dashboard/project/portal-preview-dialog"
import ProjectLinksSheet from "@/components/dashboard/project/project-links-sheet"
import ProjectBulkBar from "@/components/dashboard/project/project-bulk-bar"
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
  type TaskFilters,
} from "@/components/dashboard/project/task-filter-popover"
import ProjectTaskList, {
  ALL_LIST_COLUMNS,
  LIST_COLUMN_LABELS,
  type ListColumn,
} from "@/components/dashboard/project/project-task-list"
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
// The sidebar's panel only floats over the page on hover, so the list always has the full width — Revisions included.
const DEFAULT_LIST_COLUMNS: ListColumn[] = ["assignee", "due", "status", "revisions", "raw"]

type View = "list" | "kanban" | "folders"
type SortKey = "deadline" | "title" | "created"

const SORT_LABELS: Record<SortKey, string> = {
  deadline: "Due date",
  title: "Name",
  created: "Newest",
}

function sortTasks(tasks: TaskListItemResponse[], key: SortKey) {
  const copy = [...tasks]
  if (key === "title") return copy.sort((a, b) => a.title.localeCompare(b.title))
  if (key === "created") return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  // No deadline sorts last, not first.
  return copy.sort((a, b) => {
    if (!a.deadline) return b.deadline ? 1 : 0
    if (!b.deadline) return -1
    return a.deadline.localeCompare(b.deadline)
  })
}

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
}: {
  clientId: number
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
  } = useClientTree()
  const projectFolders = foldersByClient.get(clientId) ?? NO_FOLDERS
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  const membersById = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members])
  const { user: currentUser } = useCurrentUser()
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)
  // Brief and link writes are profile ADMIN+ server-side, same as every other client-tree write.
  const canEditProject = profile?.role === "OWNER" || profile?.role === "ADMIN"

  const trail = projectTrail(byId, clientId, brandFolders)
  const project = trail.nodes.at(-1)
  const trailLabel = [trail.folder?.name ?? "Brands", ...trail.nodes.map((n) => n.name)].join(" / ")
  // VX-E01: an internal brand (and its campaigns) is the team's own — no portal to preview or share.
  const isInternal = trail.nodes[0]?.raw.brandKind === "INTERNAL"
  // VX-E03: the ready-made example brand (and its campaign) — labelled, and removable in one step.
  const isSample = trail.nodes[0]?.raw.sample === true

  // VX-R02: this account's own default view, once it arrives — a URL that names a folder still wins, and so does
  // any switch the person makes on the page.
  const [view, setView] = useState<View>(folderView ? "folders" : "list")
  const [viewTouched, setViewTouched] = useState(folderView)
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
  const [sort, setSort] = useState<SortKey>("deadline")
  // VX-D27 — assignees and task kinds go to the server; media type and format are applied here.
  const [filters, setFilters] = useState<TaskFilters>(EMPTY_TASK_FILTERS)
  const [columnChoice, setColumnChoice] = useState<ListColumn[] | null>(null)
  const columns = columnChoice ?? DEFAULT_LIST_COLUMNS
  const [cardFields, setCardFields] = useState<CardField[]>(ALL_CARD_FIELDS)
  // Remembered per browser: whoever reviews by thumbnail keeps comfortable, whoever triages keeps compact.
  const [density, setDensity] = useStoredPreference("velox-board-density", "comfortable", BOARD_DENSITIES)
  const [createOpen, setCreateOpen] = useState(false)
  // The board column whose "Add task" opened the dialog; null from the toolbar's "New task".
  const [createColumn, setCreateColumn] = useState<TaskColumn | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null)
  const [linksOpen, setLinksOpen] = useState(false)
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
      })
      setTasks(res.data.content)
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't load tasks",
        description: err instanceof ApiError ? err.message : undefined,
      })
    }
  }, [workspaceId, clientId, filters.assignees, filters.kinds])

  // Wrapped so the fetch's setState lands after the await, not synchronously in the effect.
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

  useEffect(() => {
    if (!workspaceId || !isWorkspaceAdmin) return
    let cancelled = false
    // Either card just shows its empty state if its read fails; opening the sheet still works.
    getClientLinks(workspaceId, clientId)
      .then((res) => {
        if (!cancelled) setLinks(res.data)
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
  }, [workspaceId, clientId, isWorkspaceAdmin])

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
  }, [workspaceId, taskIdsKey])
  const { counts: unreadComments, clearTask: clearUnreadComments } = useCommentUnreadCounts(workspaceId, taskIds)

  const taskTypes = useMemo(() => [...new Set(tasks.map((t) => t.type).filter(Boolean))].sort(), [tasks])

  const visibleTasks = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const filtered = tasks.filter(
      (t) =>
        (!needle || t.title.toLowerCase().includes(needle)) &&
        (filters.formats.size === 0 || filters.formats.has(t.type)) &&
        // Any output of the wanted kind; a task with nothing uploaded has no media type.
        (filters.mediaKinds.size === 0 ||
          (media[t.id]?.outputs ?? []).some((o) => o.mediaKind && filters.mediaKinds.has(o.mediaKind as ReviewMediaKind)))
    )
    return sortTasks(filtered, sort)
  }, [tasks, query, sort, filters.formats, filters.mediaKinds, media])

  // A reload can drop tasks (cancelled, moved to another project) — keep only ids still on screen.
  const selectedTasks = visibleTasks.filter((t) => selected.has(t.id))

  async function createTasks(form: CreateTaskFormData, onClientCreated: OnClientCreated) {
    if (!workspaceId) return "No active workspace."
    let createdIds: string[] = []
    const result = await submitTaskWizard(workspaceId, form, onClientCreated, (ids) => {
      createdIds = ids
    })
    if (result === null && createColumn) await moveCreatedTasks(workspaceId, createdIds, createColumn)
    if (result === null) await loadTasks()
    return result
  }

  // "Add task" from a board column: the task is created where it normally lands, then its status is set to the
  // column's. Only the move can fail at that point — the tasks exist either way, so that's a toast, not a form error.
  async function moveCreatedTasks(ws: string, taskIds: string[], column: TaskColumn) {
    const status = CREATE_COLUMN_TO_STATUS[column]
    if (taskIds.length === 0 || (!status && column !== "waiting")) return
    try {
      // Each new task read directly (fresh version — assigning at creation bumps it), not looked up in a list page
      // that may not include it in a big project.
      const created = (await Promise.all(taskIds.map((id) => getTask(id)))).map((res) => res.data)
      if (!status) {
        // Waiting to assign is "no assignee", not a status — undo an assignee picked in the dialog.
        const assigned = created.filter((t) => t.assigneeId)
        const results = await Promise.allSettled(assigned.map((t) => unassignTask(t.id, t.version)))
        const failed = results.filter((r) => r.status === "rejected").length
        if (failed > 0) {
          toast.add({ type: "error", title: `Created, but ${failed} couldn't move to ${COLUMN_TITLES[column]}` })
        }
        return
      }
      const items = created
        .filter((t) => t.status !== status)
        .map((t) => ({ taskId: t.id, version: t.version }))
      if (items.length === 0) return
      const { data } = await bulkUpdateTaskStatus(ws, { items, status })
      if (data.failed > 0) {
        toast.add({
          type: "error",
          title: `Created, but ${data.failed} couldn't move to ${COLUMN_TITLES[column]}`,
          description: data.results.find((r) => !r.ok)?.message ?? undefined,
        })
      }
    } catch (err) {
      toast.add({
        type: "error",
        title: `Created, but couldn't move to ${COLUMN_TITLES[column]}`,
        description: err instanceof ApiError ? err.message : undefined,
      })
    }
  }

  async function setStatus(task: TaskListItemResponse, status: TaskStatusValue) {
    try {
      await updateTaskStatus(task.id, { status, version: task.version })
    } catch (err) {
      toast.add({
        type: "error",
        title: status === "Đã huỷ" ? "Couldn't cancel the task" : "Couldn't change the status",
        description: err instanceof ApiError ? err.message : undefined,
      })
    }
    await loadTasks()
  }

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

  // Leaving the Folders view drops `?folder=` from the URL, so a reload doesn't land back in the subfolder.
  function changeView(next: View) {
    setView(next)
    // A choice made here wins over this account's default landing view, which may still be loading.
    setViewTouched(true)
    if (next !== "folders" && (folderId || folderView)) router.replace(`/projects/${clientId}`)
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
      router.push(`/files?folder=${encodeURIComponent(res.data.id)}`)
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

  // The list's Due date cell — saved as the start of that day, the shape the create wizard sends.
  async function setDeadline(task: TaskListItemResponse, date: string) {
    try {
      await updateTask(task.id, { deadline: `${date}T00:00:00`, version: task.version })
      await loadTasks()
      return null
    } catch (err) {
      if (err instanceof ApiError && err.code === TASK_VERSION_CONFLICT) {
        // Someone else changed the task since the list loaded; reload so the row carries the new version.
        await loadTasks()
        return "Changed by someone else — reloaded. Pick the date again to save it."
      }
      return err instanceof ApiError ? err.message : "Couldn't change the due date."
    }
  }

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />
  if (!project) {
    // VX-R10: the brands list is workspace ADMIN+ on the server, so a member has no tree to find this project in —
    // "not found" would blame the project for a permission they don't have.
    if (!treeEnabled) {
      return (
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium">Projects are managed by workspace admins.</p>
          <p className="text-sm text-muted-foreground">
            Your work is on the{" "}
            <Link href="/tasks" className="underline underline-offset-2">
              task list
            </Link>
            . Ask an admin of this workspace if you need this project.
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
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-xs text-muted-foreground">
            {/* The sub-folder is part of the path when one is open, so "where am I" is one line, as drawn. */}
            {openFolder ? `${trailLabel} / ${openFolder.name}` : trailLabel}
          </p>
          <h1 className="flex min-w-0 items-center gap-2 text-[26px] font-semibold tracking-tight">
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
          {progress && <ProjectProgress progress={progress} />}
        </div>
        <div className="flex flex-wrap gap-2">
          {openFolder && (
            <Button variant="outline" className="gap-1.5" onClick={() => changeView("list")}>
              <ArrowLeft className="size-4" />
              Back to project
            </Button>
          )}
          <Button
            variant={discussionOpen ? "secondary" : "outline"}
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
          {isWorkspaceAdmin && !isInternal && (
            <Button variant="outline" className="gap-1.5" onClick={() => setPortalPreviewOpen(true)}>
              <Eye className="size-4" />
              Preview portal
            </Button>
          )}
          {isWorkspaceAdmin && !isInternal && (
            <Button variant="outline" className="gap-1.5" onClick={() => setShareOpen(true)}>
              <Share2 className="size-4" />
              Share
            </Button>
          )}
        </div>
      </header>

      {isSample && <SampleProjectBanner workspaceId={workspaceId} canRemove={canEditProject} />}

      <section aria-label="Project resources" className="flex flex-col gap-2">
        {/* VX-D31: the cards cost height on a laptop — collapse them to one line, remembered per browser. */}
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <p className="text-xs text-muted-foreground">Project resources</p>
            <WhereFilesGo />
          </span>
          <button
            type="button"
            aria-expanded={!resourcesCompact}
            onClick={() => setResourcesLayout(resourcesCompact ? "cards" : "compact")}
            className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {resourcesCompact ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
            {resourcesCompact ? "Show details" : "Compact"}
          </button>
        </div>
        <div className={resourcesCompact ? "flex flex-wrap gap-2" : "grid gap-3 md:grid-cols-3"}>
          <ResourceCard
            compact={resourcesCompact}
            icon={FileText}
            title="Project brief"
            description={briefText ?? "Campaign goals, audience and deliverables"}
            onClick={isWorkspaceAdmin ? () => setBriefOpen(true) : undefined}
          />
          <ResourceCard
            compact={resourcesCompact}
            icon={FolderOpen}
            title="Raw files & assets"
            description={openingFolder ? "Opening folder..." : "Uploads go to storage — they don't create tasks"}
            onClick={isWorkspaceAdmin && !openingFolder ? () => void openProjectFolder() : undefined}
          />
          <ResourceCard
            compact={resourcesCompact}
            icon={Link2}
            title="Links & resources"
            description={
              links.length === 0
                ? "Drive, moodboards and reference accounts"
                : `${links.length} link${links.length === 1 ? "" : "s"} · ${links
                    .slice(0, 2)
                    .map((l) => l.label)
                    .join(", ")}${links.length > 2 ? "…" : ""}`
            }
            onClick={isWorkspaceAdmin ? () => setLinksOpen(true) : undefined}
          />
        </div>
      </section>

      {/* VX-NAV-BRAND-001 - a brand opened shows its projects first: the task list below still holds every task in
          the brand, but which campaigns exist and how far each one is isn't answerable from a mixed list. */}
      {workspaceId && project.children.length > 0 && (
        <ProjectsOverview workspaceId={workspaceId} brandId={project.id} />
      )}

      <div className="flex flex-wrap items-center gap-2">
        {isWorkspaceAdmin && (
          <CreateTaskDialog
            onCreate={createTasks}
            members={members}
            defaultClient={{ id: project.id, name: project.name }}
            scopeLabel={trailLabel}
            triggerLabel="New task"
            open={createOpen}
            onOpenChange={(open) => {
              setCreateOpen(open)
              if (!open) setCreateColumn(null)
            }}
          />
        )}
        <label className="flex h-8 w-56 items-center gap-2 rounded-lg border border-border bg-background px-2.5">
          <Search className="size-3.5 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks..."
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </label>
        <TaskFilterPopover
          value={filters}
          onApply={setFilters}
          people={members.map((m) => ({ id: m.userId, name: memberDisplayName(m) }))}
          formats={taskTypes}
        />
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="gap-1.5" />}>
            <Columns3 className="size-3.5" />
            {view === "list" ? "Columns" : "Card fields"}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-48">
            {view === "list"
              ? ALL_LIST_COLUMNS.map((column) => (
                <DropdownMenuCheckboxItem
                  key={column}
                  checked={columns.includes(column)}
                  // Kept in ALL_LIST_COLUMNS order, whatever order they're toggled in.
                  onCheckedChange={(on) =>
                    setColumnChoice(ALL_LIST_COLUMNS.filter((c) => (c === column ? on : columns.includes(c))))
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
        <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="sm" className="gap-1.5" />}>
              <ArrowUpDown className="size-3.5" />
              Sort: {SORT_LABELS[sort]}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {(Object.keys(SORT_LABELS) as SortKey[]).map((key) => (
                <DropdownMenuItem key={key} onClick={() => setSort(key)}>
                  {SORT_LABELS[key]}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        <div className="ml-auto flex items-center gap-2">
          <SegmentedToggle
            value={view}
            onChange={changeView}
            options={[
              { value: "list", label: "List" },
              { value: "kanban", label: "Kanban" },
              { value: "folders", label: "Folders" },
            ]}
          />
        </div>
      </div>

      {view === "kanban" && (
        <div className="-mt-2 flex items-center gap-3">
          <span className="text-xs text-muted-foreground">Board density</span>
          <SegmentedToggle
            value={density}
            onChange={setDensity}
            options={[
              { value: "comfortable", label: "Comfortable" },
              { value: "compact", label: "Compact" },
            ]}
          />
        </div>
      )}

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
          onOpenTask={setSelectedTaskId}
          onCreateFolder={createFolder}
          onRenameFolder={renameFolder}
          onDeleteFolder={removeFolder}
          onMoveTasks={moveToFolder}
          onCancel={(task) => void setStatus(task, "Đã huỷ")}
        />
      ) : view === "list" ? (
        <ProjectTaskList
          tasks={visibleTasks}
          projectHasTasks={tasks.length > 0}
          members={members}
          currentUserId={currentUser?.id}
          unreadComments={unreadComments}
          media={media}
          columns={columns}
          canManage={isWorkspaceAdmin}
          selected={selected}
          onSelectedChange={setSelected}
          onOpen={setSelectedTaskId}
          onRename={renameTask}
          onSetDeadline={setDeadline}
          onSetStatus={setStatus}
          onSetAssignee={setAssignee}
          onCancel={(task) => void setStatus(task, "Đã huỷ")}
          onSetRawFootage={setRawFootage}
          onPickRawFiles={(task, columnId, link) => setRawPicker({ task, columnId, link })}
          workspaceId={workspaceId}
          clientId={clientId}
          onAddColumn={(type) => setColumnDialog({ type })}
          customColumns={customColumns}
          customValues={customValues}
          onSetColumnValue={setColumnValue}
          onReloadTasks={() => void loadTasks()}
          onMoved={loadTasks}
          onRenameColumn={(column) => setColumnDialog({ type: column.type, column })}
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
          onOpen={setSelectedTaskId}
          onMoved={loadTasks}
          onCancel={(task) => void setStatus(task, "Đã huỷ")}
          onAddTask={(column) => {
            setCreateColumn(column)
            setCreateOpen(true)
          }}
        />
      )}

      <TaskDetailModal
        taskId={selectedTaskId}
        onOpenChange={(open) => {
          if (open) return
          if (selectedTaskId) clearUnreadComments(selectedTaskId)
          setSelectedTaskId(null)
        }}
        members={members}
        isWorkspaceAdmin={isWorkspaceAdmin}
        onUpdated={loadTasks}
      />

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
          onOpenTask={setSelectedTaskId}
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

function ResourceCard({
  icon: Icon,
  title,
  description,
  onClick,
  disabledNote,
  compact = false,
}: {
  /** One line — icon and title, the description as a tooltip. */
  compact?: boolean
  icon: React.ComponentType<{ className?: string }>
  title: string
  description: string
  onClick?: () => void
  /** Shown instead of acting — for a resource that has no backing data yet. */
  disabledNote?: string
}) {
  const interactive = !disabledNote && onClick
  const note = disabledNote ?? description
  const className = cn(
    "min-w-0 rounded-xl border border-border bg-card text-left transition-colors",
    compact ? "flex h-8 items-center gap-1.5 px-2.5 text-xs font-medium" : "flex flex-col gap-1 px-3.5 py-3",
    interactive ? "hover:border-ring hover:bg-accent/40" : "cursor-default opacity-70"
  )
  const body = compact ? (
    <>
      <Icon className="size-3.5 shrink-0" />
      <span className="truncate">{title}</span>
    </>
  ) : (
    <>
      <span className="flex items-center gap-2 text-sm font-semibold">
        <Icon className="size-4 shrink-0" />
        <span className="truncate">{title}</span>
      </span>
      <span className="truncate text-xs text-muted-foreground">{note}</span>
    </>
  )
  if (!interactive) {
    return (
      <div className={className} title={compact ? note : undefined}>
        {body}
      </div>
    )
  }
  return (
    <button type="button" onClick={onClick} className={className} title={compact ? note : undefined}>
      {body}
    </button>
  )
}
