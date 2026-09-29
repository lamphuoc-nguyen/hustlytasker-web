"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"
import Link from "next/link"
import { format } from "date-fns"
import {
  ChevronDown,
  ChevronUp,
  CloudUpload,
  ExternalLink,
  Eye,
  EyeOff,
  Folder,
  LayoutGrid,
  MessageSquareQuote,
  Pencil,
  Plus,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { assigneeErrorMessage } from "@/lib/task-errors"
import { formatUsd, formatVnd } from "@/lib/format-money"
import {
  DeliveryVideoPreview,
  VIDEO_PREVIEW_STORAGE_KEY,
} from "@/components/dashboard/task/delivery-video-preview"
import {
  EditableCard,
  EditablePanelMenu,
  InlineFieldActions,
  LinkRow,
  NotesEmptyState,
  Row,
  Section,
  TimelineEntry,
  formatDateTime,
} from "@/components/dashboard/task/task-detail-parts"
import {
  EDITABLE_STATUS_ITEMS,
  MEMBER_STATUS_ITEMS,
  REVIEW_PIPELINE_STATUSES,
  TASK_STATUS_LABELS,
  TASK_STATUS_STYLES,
  isKnownTaskStatus,
} from "@/lib/constants/task"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { memberDisplayName, type WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import {
  ApiError,
  abortReviewUpload,
  assignTask,
  getTask,
  unassignTask,
  updateTask,
  updateTaskStatus,
} from "@/lib/api"
import type { TaskResponse, TaskStatusValue, UpdateTaskRequest } from "@/lib/api"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  NumberField,
  NumberFieldDecrement,
  NumberFieldGroup,
  NumberFieldIncrement,
  NumberFieldInput,
} from "@/components/reui/number-field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetClose, SheetContent, SheetTitle } from "@/components/ui/sheet"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { toast } from "@/components/ui/toast"
import { isHttpUrl } from "@/lib/url"
import AssigneePicker from "@/components/dashboard/assignee-picker"
import { inputClassName } from "@/components/dashboard/create-task/field"
import DatePickerField from "@/components/dashboard/create-task/date-picker-field"
import NotesEditor from "@/components/dashboard/create-task/notes-editor"
import TaskComments from "@/components/dashboard/task-comments"
import TaskDocumentEditor from "@/components/dashboard/task-document-editor"
import TaskReviewVideoCard from "@/components/dashboard/task-review-video-card"
import TaskTagsSection from "@/components/dashboard/task-tags-section"
import TaskResourceLinks from "@/components/dashboard/task-resource-links"
import TaskOutputsSection from "@/components/dashboard/task-outputs-section"
import { UploadAbortedError, uploadFileForTaskReview, type UploadProgress } from "@/lib/review-upload"

// Mirrors `inputClassName` (create-task/field.tsx) for the edit form's
// textareas — shared by all four below instead of repeating the string.
const textareaClassName =
  "w-full resize-none rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

/**
 * Contenteditable-produced HTML is rarely a true empty string — clearing all
 * text via execCommand routinely leaves stray markup behind (e.g. "<br>" or
 * "<div><br></div>"). Strip tags/entities to check whether anything is
 * actually visible, so leftover markup doesn't get treated as "has notes".
 */
function isEmptyNotesHtml(html: string): boolean {
  return !html.replace(/<[^>]*>/g, "").replace(/&nbsp;/gi, " ").trim()
}

/** The task fields each editable panel below can reset/revert. */
type EditableFieldKey =
  | "title"
  | "fileLink"
  | "deadline"
  | "jobPriceUSD"
  | "wageVND"
  | "notesEn"
  | "notesVi"
  | "references"
  | "resources"

/**
 * `UpdateTaskRequest` doesn't accept `null` for most of these fields (they're
 * `string | null` / `number | null` on `TaskResponse` but plain `string` /
 * `number` in the patch type), so restoring a snapshot needs a per-field
 * conversion back to whatever "no value" the patch type actually accepts.
 */
const EDITABLE_FIELD_TO_PATCH: {
  [K in EditableFieldKey]: (value: TaskResponse[K]) => Partial<UpdateTaskRequest>
} = {
  title: (value) => ({ title: value }),
  fileLink: (value) => ({ fileLink: value ?? "" }),
  deadline: (value) => ({ deadline: value }),
  jobPriceUSD: (value) => ({ jobPriceUSD: value ?? undefined }),
  wageVND: (value) => ({ wageVND: value ?? undefined }),
  notesEn: (value) => ({ notesEn: value ?? "" }),
  notesVi: (value) => ({ notesVi: value ?? "" }),
  references: (value) => ({ references: value ?? "" }),
  resources: (value) => ({ resources: value ?? "" }),
}

function buildFieldPatch(
  source: Partial<TaskResponse>,
  keys: EditableFieldKey[]
): Partial<UpdateTaskRequest> {
  let patch: Partial<UpdateTaskRequest> = {}
  for (const key of keys) {
    const convert = EDITABLE_FIELD_TO_PATCH[key] as (value: unknown) => Partial<UpdateTaskRequest>
    patch = { ...patch, ...convert(source[key]) }
  }
  return patch
}

/**
 * Right-click menu for an editable panel (or the title) — "Reset to
 * default" restores the value(s) it had when the task detail sheet was
 * first opened; "Revert changes" undoes only the most recent edit. Both are
 * no-ops (and disabled) when there's nothing to reset/revert to.
 */

interface TaskDetailModalProps {
  taskId: string | null
  onOpenChange: (open: boolean) => void
  members: WorkspaceMemberRow[]
  isWorkspaceAdmin: boolean
  /** Called after a successful edit, so a list view showing this task can refresh. */
  onUpdated?: () => void
}

/** "yyyy-MM-dd" for DatePickerField, or "" for no deadline. */
function deadlineToInputValue(deadline: string | null): string {
  return deadline ? format(new Date(deadline), "yyyy-MM-dd") : ""
}

export default function TaskDetailModal({
  taskId,
  onOpenChange,
  members,
  isWorkspaceAdmin,
  onUpdated,
}: TaskDetailModalProps) {
  const { user: currentUser } = useCurrentUser()
  const [loadedTask, setTask] = useState<TaskResponse | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [activeTab, setActiveTab] = useState<"main" | "resources">("main")
  const [savingField, setSavingField] = useState(false)

  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState("")
  const titleMeasureRef = useRef<HTMLSpanElement>(null)
  const [titleInputWidth, setTitleInputWidth] = useState(0)

  // Size the title <input> to exactly fit its text: measure the same text in
  // an offscreen span using the input's own font, since `size`/ch-based
  // widths don't match a proportional bold font and CSS `field-sizing`
  // reserves extra caret space we don't want here.
  useLayoutEffect(() => {
    if (editingTitle && titleMeasureRef.current) {
      setTitleInputWidth(titleMeasureRef.current.offsetWidth)
    }
  }, [editingTitle, titleDraft])

  const [editingJobPrice, setEditingJobPrice] = useState(false)
  const [jobPriceDraft, setJobPriceDraft] = useState<number | null>(null)

  const [editingWage, setEditingWage] = useState(false)
  const [wageDraft, setWageDraft] = useState<number | null>(null)

  const [editingNotes, setEditingNotes] = useState(false)
  const [notesDraft, setNotesDraft] = useState("")

  const [editingLinks, setEditingLinks] = useState(false)
  const [linksDraft, setLinksDraft] = useState({ references: "", resources: "" })

  const [editingDelivery, setEditingDelivery] = useState(false)
  const [deliveryLinkDraft, setDeliveryLinkDraft] = useState("")
  // A real review upload started from the Delivery card — the same pipeline as the Video Review page. Keyed by task
  // so switching tasks mid-upload never shows it on the wrong one; the upload itself keeps going in the background.
  const [deliveryUpload, setDeliveryUpload] = useState<{
    taskId: string
    fileName: string
    progress: UploadProgress
    sessionId: string | null
    cancelling: boolean
  } | null>(null)
  const deliveryAbortRef = useRef<AbortController | null>(null)
  const [reviewVideoRefreshKey, setReviewVideoRefreshKey] = useState(0)
  // Read by delayed task re-reads, which must stop once the sheet shows a different task.
  const currentTaskIdRef = useRef(taskId)
  useEffect(() => {
    currentTaskIdRef.current = taskId
  })
  const [deliveryDragActive, setDeliveryDragActive] = useState(false)
  const deliveryFileInputRef = useRef<HTMLInputElement>(null)

  const [videoPreviewEnabled, setVideoPreviewEnabled] = useState(() => {
    if (typeof window === "undefined") return true
    try {
      return window.localStorage.getItem(VIDEO_PREVIEW_STORAGE_KEY) !== "off"
    } catch {
      return true
    }
  })

  function setVideoPreviewPref(enabled: boolean) {
    setVideoPreviewEnabled(enabled)
    try {
      window.localStorage.setItem(VIDEO_PREVIEW_STORAGE_KEY, enabled ? "on" : "off")
    } catch {}
  }

  // Snapshot of each editable field's value the moment the sheet first loads
  // the task ("reset to default" restores this), plus an ordered log of past
  // edits ("revert changes" undoes just the single most recent one). The log
  // is per-save, not per-field: editing job price then wage are two separate
  // entries, so reverting the Finance panel undoes only the wage change
  // (the more recent of the two) instead of snapping both fields back at once.
  const [initialSnapshot, setInitialSnapshot] = useState<TaskResponse | null>(null)
  const [changeHistory, setChangeHistory] = useState<
    { keys: EditableFieldKey[]; values: Partial<TaskResponse> }[]
  >([])

  useEffect(() => {
    if (!taskId) return
    let cancelled = false
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const res = await getTask(taskId!)
        if (!cancelled) setTask(res.data)
      } catch (err) {
        if (!cancelled) setError(err instanceof ApiError ? err.message : "Failed to load task.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [taskId])

  // Reset the per-field inline-edit state whenever the dialog is pointed at
  // a different task (or closed) — done during render (React's documented
  // pattern for adjusting state to a prop change) rather than in an effect,
  // which would commit the stale editing state for one frame before
  // resetting it.
  const [resetForTaskId, setResetForTaskId] = useState(taskId)
  if (resetForTaskId !== taskId) {
    setResetForTaskId(taskId)
    setActiveTab("main")
    setEditingTitle(false)
    setEditingJobPrice(false)
    setEditingWage(false)
    setEditingNotes(false)
    setEditingLinks(false)
    setEditingDelivery(false)
    setInitialSnapshot(null)
    setChangeHistory([])
  }

  // Only trust `loadedTask` once it matches the currently requested id — this
  // avoids flashing the previous task's data while a new one is loading.
  const task = loadedTask && loadedTask.id === taskId ? loadedTask : null

  // Capture the "reset to default" snapshot exactly once per task — the
  // first time `task` resolves for this id, before any edits happen. Same
  // render-time state adjustment as `resetForTaskId` above, not an effect,
  // so it commits before this render paints instead of one frame later.
  if (task && initialSnapshot?.id !== task.id) {
    setInitialSnapshot(task)
  }
  const assignee = members.find((m) => m.userId === task?.assigneeId)
  // Backend: only the task's current assignee may submit a video for review.
  const isAssignee = !!task && !!currentUser && task.assigneeId === currentUser.id
  const activeDeliveryUpload = deliveryUpload && deliveryUpload.taskId === taskId ? deliveryUpload : null
  const deliveryUploadPct =
    activeDeliveryUpload && activeDeliveryUpload.progress.totalBytes > 0
      ? Math.round((activeDeliveryUpload.progress.loadedBytes / activeDeliveryUpload.progress.totalBytes) * 100)
      : 0
  const assignedBy = members.find((m) => m.userId === task?.assignedById)
  const status = task && isKnownTaskStatus(task.status) ? task.status : null
  const description = task?.notesEn || task?.notesVi || ""
  const hasNotes = !isEmptyNotesHtml(description)
  const hasFrameAccess = Boolean(task?.frameUsername || task?.framePassword || task?.frameNote)
  const hasClientFeedback = Boolean(
    task?.clientFeedback || task?.clientReview || task?.clientReviewedAt
  )
  const canEditStatus = isWorkspaceAdmin || task?.assigneeId === currentUser?.id
  const isReviewPipelineStatus = status !== null && REVIEW_PIPELINE_STATUSES.includes(status)
  const statusItems = isWorkspaceAdmin ? EDITABLE_STATUS_ITEMS : MEMBER_STATUS_ITEMS

  /** Shared save path for every inline field editor below — PATCHes just the
   * given fields (all optional in `UpdateTaskRequest` except `version`), so
   * each card only ever sends what it actually changed.
   *
   * `recordHistory` (default true) logs the pre-save values so "Revert
   * changes" can undo this save later — turned off for the reset/revert
   * actions themselves, so undoing an edit doesn't create a new undo step
   * that just toggles back and forth forever. */
  async function saveField(
    patch: Omit<UpdateTaskRequest, "version">,
    onSuccess: () => void,
    { recordHistory = true }: { recordHistory?: boolean } = {}
  ) {
    if (!task) return
    setSavingField(true)
    try {
      const { data } = await updateTask(task.id, { ...patch, version: task.version })
      if (recordHistory) {
        const keys = Object.keys(patch) as EditableFieldKey[]
        const values: Partial<TaskResponse> = {}
        for (const key of keys) {
          ;(values as Record<string, unknown>)[key] = task[key]
        }
        setChangeHistory((prev) => [...prev, { keys, values }])
      }
      setTask(data)
      onUpdated?.()
      onSuccess()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't update task",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    } finally {
      setSavingField(false)
    }
  }

  /** Whether any of a panel's fields differ from their value when the sheet first opened. */
  function panelHasReset(keys: EditableFieldKey[]): boolean {
    if (!task || !initialSnapshot) return false
    return keys.some((key) => task[key] !== initialSnapshot[key])
  }

  /**
   * The most recent logged save that touched one of this panel's fields and
   * still differs from the current value — i.e. what "Revert changes" would
   * undo next. Scanning newest-first and skipping fields that no longer
   * differ means each field's own edit history is undone in its own most-
   * recent-first order, independently of the other fields sharing this panel.
   */
  function findPanelRevertTarget(
    keys: EditableFieldKey[]
  ): { keys: EditableFieldKey[]; values: Partial<TaskResponse> } | null {
    if (!task) return null
    for (let i = changeHistory.length - 1; i >= 0; i--) {
      const entry = changeHistory[i]
      const changedKeys = entry.keys.filter((key) => keys.includes(key) && task[key] !== entry.values[key])
      if (changedKeys.length > 0) return { keys: changedKeys, values: entry.values }
    }
    return null
  }

  function panelHasRevert(keys: EditableFieldKey[]): boolean {
    return findPanelRevertTarget(keys) !== null
  }

  /** Restores a panel's fields to their value when the sheet first opened. */
  async function resetPanelToDefault(keys: EditableFieldKey[], closeEditing?: () => void) {
    if (!task || !initialSnapshot) return
    const changedKeys = keys.filter((key) => task[key] !== initialSnapshot[key])
    if (changedKeys.length === 0) return
    closeEditing?.()
    await saveField(buildFieldPatch(initialSnapshot, changedKeys), () => {}, { recordHistory: false })
  }

  /** Undoes just the single most recent edit to a panel's fields. */
  async function revertPanelChanges(keys: EditableFieldKey[], closeEditing?: () => void) {
    const target = findPanelRevertTarget(keys)
    if (!target) return
    closeEditing?.()
    await saveField(buildFieldPatch(target.values, target.keys), () => {}, { recordHistory: false })
  }

  function startEditTitle() {
    if (!task) return
    setTitleDraft(task.title)
    setEditingTitle(true)
  }

  async function saveTitle() {
    const trimmed = titleDraft.trim()
    if (!trimmed || trimmed === task?.title) {
      setEditingTitle(false)
      return
    }
    await saveField({ title: trimmed }, () => setEditingTitle(false))
  }

  async function saveDeadline(nextValue: string) {
    await saveField({ deadline: nextValue ? `${nextValue}T00:00:00` : null }, () => {})
  }

  function startEditJobPrice() {
    if (!task) return
    setJobPriceDraft(task.jobPriceUSD)
    setEditingJobPrice(true)
  }

  async function saveJobPrice(nextValue: number | null) {
    if (!task) return
    if (nextValue === task.jobPriceUSD) {
      setEditingJobPrice(false)
      return
    }
    await saveField({ jobPriceUSD: nextValue ?? undefined }, () => setEditingJobPrice(false))
  }

  // The wage field is entered in thousands of VND (e.g. typing 750 sets
  // 750,000₫) so the user doesn't have to type trailing zeros.
  function startEditWage() {
    if (!task) return
    setWageDraft(Math.round(task.wageVND / 1000))
    setEditingWage(true)
  }

  async function saveWage(nextThousands: number | null) {
    if (!task) return
    const nextValue = nextThousands != null ? nextThousands * 1000 : null
    if (nextValue === task.wageVND) {
      setEditingWage(false)
      return
    }
    await saveField({ wageVND: nextValue ?? undefined }, () => setEditingWage(false))
  }

  function startEditNotes() {
    if (!task) return
    setNotesDraft(task.notesEn || task.notesVi || "")
    setEditingNotes(true)
  }

  async function saveNotes() {
    if (!task) return
    const nextNotes = isEmptyNotesHtml(notesDraft) ? "" : notesDraft
    if (nextNotes === (task.notesEn || task.notesVi || "")) {
      setEditingNotes(false)
      return
    }
    // This editor only ever writes `notesEn`, but the display falls back to
    // the legacy `notesVi` whenever `notesEn` is empty — so clearing the
    // note here would silently keep showing the old Vietnamese text unless
    // that legacy field is cleared too.
    await saveField({ notesEn: nextNotes, notesVi: "" }, () => setEditingNotes(false))
  }

  function startEditLinks() {
    if (!task) return
    setLinksDraft({ references: task.references ?? "", resources: task.resources ?? "" })
    setEditingLinks(true)
  }

  async function saveLinks() {
    await saveField({ references: linksDraft.references, resources: linksDraft.resources }, () =>
      setEditingLinks(false)
    )
  }

  function startEditDelivery() {
    if (!task) return
    setDeliveryLinkDraft(task.fileLink ?? "")
    setEditingDelivery(true)
  }

  async function saveDeliveryLink() {
    const trimmed = deliveryLinkDraft.trim()
    if (trimmed === (task?.fileLink ?? "")) {
      setEditingDelivery(false)
      return
    }
    // Only a web address is kept — like the project and resource links. The link is rendered as an <a href> for the
    // whole team, so `javascript:`/`data:` or free text must never be stored. Empty still clears it.
    if (trimmed && !isHttpUrl(trimmed)) {
      toast.add({ type: "error", title: "That isn't a web address", description: "Use a full http(s) link, e.g. https://…" })
      return
    }
    await saveField({ fileLink: trimmed }, () => setEditingDelivery(false))
  }

  /**
   * Submits a video for review from the Delivery card: the same initiate → PUT to R2 → complete sequence as the Video
   * Review page, so the result shows up in the Review video card and moves the task into review once it's processed.
   * One video per upload — each is a new version of the task's review asset.
   */
  async function uploadDeliveryVideo(files: File[]) {
    if (!task || deliveryUpload) return
    const file = files.find((f) => f.type.startsWith("video/"))
    if (!file) {
      toast.add({
        type: "error",
        title: "Only video files can be submitted",
        description: "Drop a video to send it for review. Use the delivery link for anything else.",
      })
      return
    }
    if (files.length > 1) {
      toast.add({
        type: "info",
        title: "One video at a time",
        description: `Uploading "${file.name}" — add others as new versions once it's done.`,
      })
    }

    const targetTaskId = task.id
    const controller = new AbortController()
    deliveryAbortRef.current = controller
    setDeliveryUpload({
      taskId: targetTaskId,
      fileName: file.name,
      progress: { loadedBytes: 0, totalBytes: file.size },
      sessionId: null,
      cancelling: false,
    })
    try {
      await uploadFileForTaskReview(
        file,
        { workspaceId: task.workspaceId, taskId: targetTaskId },
        (progress) => setDeliveryUpload((prev) => (prev && prev.taskId === targetTaskId ? { ...prev, progress } : prev)),
        {
          signal: controller.signal,
          onSessionReady: (sessionId) => {
            setDeliveryUpload((prev) => (prev && prev.taskId === targetTaskId ? { ...prev, sessionId } : prev))
            // The new version exists now — have the Review video card pick it up and mirror this upload's progress.
            setReviewVideoRefreshKey((key) => key + 1)
          },
        }
      )
      toast.add({
        type: "success",
        title: "Video submitted",
        description: "It's processing now and goes into review when it's ready.",
      })
      setReviewVideoRefreshKey((key) => key + 1)
    } catch (err) {
      // A deliberate cancel already reset the UI — don't flash an error for it.
      if (!(err instanceof UploadAbortedError)) {
        toast.add({
          type: "error",
          title: "Upload failed",
          description: err instanceof ApiError ? err.message : err instanceof Error ? err.message : "Please try again.",
        })
      }
    } finally {
      deliveryAbortRef.current = null
      setDeliveryUpload(null)
    }
  }

  /** Stops the in-flight PUT and releases the upload session server-side (best-effort — it also expires on its own). */
  async function cancelDeliveryUpload() {
    const sessionId = deliveryUpload?.sessionId
    setDeliveryUpload((prev) => (prev ? { ...prev, cancelling: true } : prev))
    deliveryAbortRef.current?.abort()
    if (sessionId) {
      try {
        await abortReviewUpload(sessionId)
      } catch {
        // The session expires by itself; the client-side abort already stopped the upload.
      }
    }
  }

  /**
   * A version finished processing. The backend moves the task into review in a listener that commits a moment later,
   * so re-read the task a few times until its status changes — then tell the list/board (onUpdated).
   */
  function handleReviewVersionReady() {
    const watchedTaskId = taskId
    const statusBefore = task?.status
    if (!watchedTaskId) return
    const attemptsMax = 4
    let attempts = 0
    const tick = async () => {
      if (currentTaskIdRef.current !== watchedTaskId) return
      attempts++
      try {
        const { data } = await getTask(watchedTaskId)
        if (currentTaskIdRef.current !== watchedTaskId) return
        setTask(data)
        if (data.status !== statusBefore) {
          onUpdated?.()
          return
        }
      } catch {
        // Try again on the next tick; reopening the sheet also catches up.
      }
      if (attempts < attemptsMax) setTimeout(() => void tick(), 2000)
      else onUpdated?.()
    }
    setTimeout(() => void tick(), 1500)
  }

  async function changeAssignee(userId: string | null) {
    if (!task) return
    try {
      const { data } = userId
        ? await assignTask(task.id, { assigneeId: userId, version: task.version })
        : await unassignTask(task.id, task.version)
      setTask(data)
      onUpdated?.()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't update assignee",
        description: assigneeErrorMessage(err, "Please try again."),
      })
    }
  }

  async function changeStatus(next: TaskStatusValue) {
    if (!task) return
    try {
      const { data } = await updateTaskStatus(task.id, { status: next, version: task.version })
      setTask(data)
      onUpdated?.()
    } catch (err) {
      toast.add({
        type: "error",
        title: "Couldn't update status",
        description: err instanceof ApiError ? err.message : "Please try again.",
      })
    }
  }

  return (
    <Sheet open={taskId !== null} onOpenChange={onOpenChange}>
      <SheetContent
        showCloseButton={false}
        className="flex h-full w-full flex-col gap-0 overflow-y-auto p-0 sm:max-w-3xl lg:max-w-5xl lg:overflow-hidden"
      >
        {loading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading task...</p>
        ) : error ? (
          <p className="py-8 text-center text-sm text-destructive">{error}</p>
        ) : task ? (
          <>
            <SheetTitle className="sr-only">{task.title}</SheetTitle>

            <Tabs
              value={activeTab}
              onValueChange={(v) => v && setActiveTab(v as "main" | "resources")}
              className="flex flex-col lg:min-h-0 lg:flex-1"
            >
              <div className="sticky top-0 z-10 flex shrink-0 flex-col gap-3 border-b border-border bg-card px-5 py-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    Task details
                  </span>
                  <SheetClose
                    aria-label="Close"
                    className="rounded-md p-1.5 text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <X className="size-4" />
                  </SheetClose>
                </div>

                <ContextMenu>
                  <ContextMenuTrigger className="contents">
                <div className="flex min-w-0 items-start gap-3">
                  {videoPreviewEnabled && <DeliveryVideoPreview url={task.fileLink} />}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    {editingTitle ? (
                      <>
                        <span
                          ref={titleMeasureRef}
                          aria-hidden
                          className="pointer-events-none fixed -z-50 text-2xl font-bold whitespace-pre opacity-0"
                          style={{ top: -9999, left: -9999 }}
                        >
                          {titleDraft || " "}
                        </span>
                        <input
                          autoFocus
                          value={titleDraft}
                          onChange={(e) => setTitleDraft(e.target.value)}
                          onFocus={(e) => e.currentTarget.select()}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault()
                              e.currentTarget.blur()
                            }
                            if (e.key === "Escape") {
                              e.preventDefault()
                              setEditingTitle(false)
                            }
                          }}
                          onBlur={saveTitle}
                          disabled={savingField}
                          style={{ width: titleInputWidth ? `${titleInputWidth + 20}px` : undefined }}
                          className="-mx-2 -my-0.5 min-w-[3ch] max-w-full rounded-md border border-border bg-background px-2 py-0.5 text-2xl font-bold text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                        />
                      </>
                    ) : isWorkspaceAdmin ? (
                      <EditablePanelMenu
                        enabled
                        canReset={panelHasReset(["title"])}
                        canRevert={panelHasRevert(["title"])}
                        onReset={() => resetPanelToDefault(["title"])}
                        onRevert={() => revertPanelChanges(["title"])}
                      >
                        <button
                          type="button"
                          onClick={startEditTitle}
                          aria-label="Edit title"
                          className="-mx-2 -my-0.5 min-w-0 truncate rounded-md border border-transparent px-2 py-0.5 text-2xl font-bold text-foreground outline-none transition-colors hover:border-border hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                        >
                          {task.title}
                        </button>
                      </EditablePanelMenu>
                    ) : (
                      <span className="min-w-0 truncate text-2xl font-bold text-foreground">{task.title}</span>
                    )}

                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {status &&
                          (canEditStatus && !isReviewPipelineStatus ? (
                            <Select
                              items={statusItems}
                              value={status}
                              onValueChange={(v) => v && changeStatus(v as TaskStatusValue)}
                            >
                              <SelectTrigger
                                className={cn(
                                  "h-6 min-w-[6.5rem] gap-1.5 border-none px-2.5",
                                  TASK_STATUS_STYLES[status]
                                )}
                              >
                                <span className="size-1.5 rounded-full bg-current" />
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {statusItems.map((item) => (
                                  <SelectItem key={item.value} value={item.value}>
                                    {item.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Badge
                              className={cn(
                                "h-6 min-w-[6.5rem] gap-1.5 border-none px-2.5",
                                TASK_STATUS_STYLES[status]
                              )}
                            >
                              <span className="size-1.5 rounded-full bg-current" />
                              {TASK_STATUS_LABELS[status]}
                            </Badge>
                          ))}
                        <Badge variant="outline" className="h-6 min-w-[6.5rem] px-2.5">
                          {task.type}
                        </Badge>
                        {task.isPenalized && (
                          <Badge variant="destructive" className="h-6 min-w-[6.5rem] px-2.5">
                            Penalized
                          </Badge>
                        )}
                        {task.isArchived && (
                          <Badge variant="secondary" className="h-6 min-w-[6.5rem] px-2.5">
                            Archived
                          </Badge>
                        )}
                    </div>
                  </div>

                  <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                    Assigned by{" "}
                    <span className="font-medium text-foreground">
                      {assignedBy ? memberDisplayName(assignedBy) : "—"}
                    </span>
                  </span>
                  <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                    Assignee
                    {isWorkspaceAdmin ? (
                      <AssigneePicker
                        members={members}
                        value={task.assigneeId}
                        onValueChange={changeAssignee}
                        currentUserId={currentUser?.id}
                        triggerClassName="h-6 max-w-32 rounded-full px-2 text-xs"
                      />
                    ) : (
                      <span className="font-medium text-foreground">
                        {assignee ? memberDisplayName(assignee) : "Unassigned"}
                      </span>
                    )}
                  </span>

                  <TabsList className="mt-1 self-start">
                    <TabsTrigger value="main" className="gap-1.5">
                      <LayoutGrid className="size-3.5" />
                      Main
                    </TabsTrigger>
                    <TabsTrigger value="resources" className="gap-1.5">
                      <Folder className="size-3.5" />
                      Resources
                    </TabsTrigger>
                  </TabsList>
                  </div>
                </div>
                  </ContextMenuTrigger>
                  <ContextMenuContent className="w-52">
                    <ContextMenuItem disabled={videoPreviewEnabled} onClick={() => setVideoPreviewPref(true)}>
                      <Eye />
                      Enable video preview
                    </ContextMenuItem>
                    <ContextMenuItem disabled={!videoPreviewEnabled} onClick={() => setVideoPreviewPref(false)}>
                      <EyeOff />
                      Disable video preview
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
              </div>

              <div className="flex flex-col lg:min-h-0 lg:flex-1 lg:flex-row lg:overflow-hidden">
                  <div className="flex min-w-0 flex-col gap-4 px-5 py-4 lg:flex-1 lg:overflow-y-auto">
                    <TabsContent value="main" className="flex flex-1 flex-col gap-4">
                      {/* VX-D26: a Document task is written here, not uploaded — no player, no upload. */}
                      {task.kind === "DOCUMENT" ? (
                        <>
                          <TaskDocumentEditor taskId={task.id} />
                          {/* VX-E04: versions, comments anchored to the text, suggestions and the review decision. */}
                          <Button
                            variant="outline"
                            size="sm"
                            className="gap-1.5 self-start"
                            nativeButton={false}
                            render={<Link href={`/dashboard/tasks/${task.id}/review`} />}
                          >
                            <MessageSquareQuote className="size-3.5" />
                            Review &amp; comments
                          </Button>
                        </>
                      ) : (
                        <TaskReviewVideoCard
                          taskId={task.id}
                          refreshKey={reviewVideoRefreshKey}
                          onVersionReady={handleReviewVersionReady}
                          uploadPercent={activeDeliveryUpload ? deliveryUploadPct : null}
                        />
                      )}

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:grid-rows-2">
                        <EditablePanelMenu
                          enabled={isWorkspaceAdmin && !editingDelivery}
                          canReset={panelHasReset(["fileLink"])}
                          canRevert={panelHasRevert(["fileLink"])}
                          onReset={() => resetPanelToDefault(["fileLink"], () => setEditingDelivery(false))}
                          onRevert={() => revertPanelChanges(["fileLink"], () => setEditingDelivery(false))}
                        >
                        <EditableCard title="Delivery" className="sm:row-span-2">
                          {editingDelivery ? (
                            <input
                              autoFocus
                              value={deliveryLinkDraft}
                              onChange={(e) => setDeliveryLinkDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault()
                                  e.currentTarget.blur()
                                }
                                if (e.key === "Escape") {
                                  e.preventDefault()
                                  setEditingDelivery(false)
                                }
                              }}
                              onBlur={saveDeliveryLink}
                              placeholder="https://…"
                              disabled={savingField}
                              className={inputClassName}
                            />
                          ) : task.fileLink ? (
                            <div className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/20 px-3 py-2.5 text-sm">
                              <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                                <ExternalLink className="size-4" />
                              </span>
                              <a
                                href={task.fileLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-w-0 flex-1 truncate font-medium text-foreground transition-colors hover:text-primary hover:underline"
                              >
                                {task.fileLink}
                              </a>
                              {isWorkspaceAdmin && (
                                <button
                                  type="button"
                                  onClick={startEditDelivery}
                                  aria-label="Edit delivery link"
                                  className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                >
                                  <Pencil className="size-3.5" />
                                </button>
                              )}
                            </div>
                          ) : isWorkspaceAdmin ? (
                            <button
                              type="button"
                              onClick={startEditDelivery}
                              className="flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                            >
                              <Plus className="size-4 shrink-0" />
                              Add delivery link
                            </button>
                          ) : (
                            <span className="text-sm text-muted-foreground">—</span>
                          )}

                          {isAssignee && task.kind !== "DOCUMENT" ? (
                            <div
                              className="flex flex-col gap-2"
                              onDragOver={(e) => {
                                if (activeDeliveryUpload) return
                                e.preventDefault()
                                setDeliveryDragActive(true)
                              }}
                              onDragLeave={() => setDeliveryDragActive(false)}
                              onDrop={(e) => {
                                e.preventDefault()
                                setDeliveryDragActive(false)
                                const files = Array.from(e.dataTransfer.files ?? [])
                                if (files.length) void uploadDeliveryVideo(files)
                              }}
                            >
                              {activeDeliveryUpload ? (
                                <div className="flex flex-col gap-2 rounded-lg border border-border bg-muted/20 px-3 py-2.5 text-sm">
                                  <div className="flex items-center gap-2.5">
                                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                                      <CloudUpload className="size-4" />
                                    </span>
                                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                                      {activeDeliveryUpload.fileName}
                                    </span>
                                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                                      {activeDeliveryUpload.cancelling ? "Cancelling…" : `${deliveryUploadPct}%`}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => void cancelDeliveryUpload()}
                                      disabled={activeDeliveryUpload.cancelling}
                                      aria-label={`Cancel uploading ${activeDeliveryUpload.fileName}`}
                                      className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                                    >
                                      <X className="size-3.5" />
                                    </button>
                                  </div>
                                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                    <div
                                      className="h-full rounded-full bg-primary transition-[width]"
                                      style={{ width: `${deliveryUploadPct}%` }}
                                    />
                                  </div>
                                </div>
                              ) : (
                                <Empty
                                  className={cn(
                                    "border border-dashed py-8 transition-colors",
                                    deliveryDragActive && "border-primary/40 bg-muted/20"
                                  )}
                                >
                                  <EmptyHeader>
                                    <EmptyMedia variant="icon">
                                      <CloudUpload />
                                    </EmptyMedia>
                                    <EmptyTitle>Submit a video</EmptyTitle>
                                    <EmptyDescription>
                                      Drop a video here, or browse. It uploads for review — each upload is a new
                                      version.
                                    </EmptyDescription>
                                  </EmptyHeader>
                                  <EmptyContent>
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => deliveryFileInputRef.current?.click()}
                                    >
                                      <Plus data-icon="inline-start" />
                                      Browse Files
                                    </Button>
                                  </EmptyContent>
                                </Empty>
                              )}

                              <input
                                ref={deliveryFileInputRef}
                                type="file"
                                accept="video/*"
                                className="hidden"
                                onChange={(e) => {
                                  const files = Array.from(e.target.files ?? [])
                                  if (files.length) void uploadDeliveryVideo(files)
                                  e.target.value = ""
                                }}
                              />
                            </div>
                          ) : isWorkspaceAdmin ? (
                            <p className="text-xs text-muted-foreground">
                              Only the assignee can upload a video for review.
                            </p>
                          ) : null}
                        </EditableCard>
                        </EditablePanelMenu>

                        <EditablePanelMenu
                          enabled={isWorkspaceAdmin}
                          canReset={panelHasReset(["deadline"])}
                          canRevert={panelHasRevert(["deadline"])}
                          onReset={() => resetPanelToDefault(["deadline"])}
                          onRevert={() => revertPanelChanges(["deadline"])}
                        >
                        <EditableCard title="Deadline">
                          {isWorkspaceAdmin ? (
                            <DatePickerField
                              value={deadlineToInputValue(task.deadline)}
                              onChange={saveDeadline}
                            />
                          ) : (
                            <span className="text-lg font-semibold text-foreground">
                              {task.deadline ? formatDateTime(task.deadline) : "—"}
                            </span>
                          )}
                        </EditableCard>
                        </EditablePanelMenu>

                        <EditablePanelMenu
                          enabled={isWorkspaceAdmin && !editingJobPrice && !editingWage}
                          canReset={panelHasReset(["jobPriceUSD", "wageVND"])}
                          canRevert={panelHasRevert(["jobPriceUSD", "wageVND"])}
                          onReset={() =>
                            resetPanelToDefault(["jobPriceUSD", "wageVND"], () => {
                              setEditingJobPrice(false)
                              setEditingWage(false)
                            })
                          }
                          onRevert={() =>
                            revertPanelChanges(["jobPriceUSD", "wageVND"], () => {
                              setEditingJobPrice(false)
                              setEditingWage(false)
                            })
                          }
                        >
                        <EditableCard title="Finance">
                          <div className="flex flex-col gap-2">
                            <dl className="flex items-center justify-between text-sm">
                              <dt className="text-muted-foreground">Client ($)</dt>
                              <dd>
                                {editingJobPrice ? (
                                  <NumberField
                                    value={jobPriceDraft}
                                    onValueChange={setJobPriceDraft}
                                    onBlur={(e) => {
                                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                                        saveJobPrice(jobPriceDraft)
                                      }
                                    }}
                                    min={0}
                                    step={1}
                                    disabled={savingField}
                                    className="w-28"
                                  >
                                    <NumberFieldGroup className="h-7">
                                      <NumberFieldInput
                                        autoFocus
                                        onFocus={(e) => e.currentTarget.select()}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") {
                                            e.preventDefault()
                                            e.currentTarget.blur()
                                          }
                                          if (e.key === "Escape") {
                                            e.preventDefault()
                                            setEditingJobPrice(false)
                                          }
                                        }}
                                        className="h-7 px-2 text-left"
                                      />
                                      <div className="border-input bg-muted/30 m-px flex shrink-0 flex-col overflow-hidden rounded-sm border-l">
                                        <NumberFieldIncrement className="border-input flex h-3.5 flex-1 items-center justify-center border-b px-1 leading-none">
                                          <ChevronUp className="size-3" />
                                        </NumberFieldIncrement>
                                        <NumberFieldDecrement className="flex h-3.5 flex-1 items-center justify-center px-1 leading-none">
                                          <ChevronDown className="size-3" />
                                        </NumberFieldDecrement>
                                      </div>
                                    </NumberFieldGroup>
                                  </NumberField>
                                ) : isWorkspaceAdmin ? (
                                  <button
                                    type="button"
                                    onClick={startEditJobPrice}
                                    aria-label="Edit client price"
                                    className="-mx-2 -my-0.5 rounded-md border border-transparent px-2 py-0.5 font-semibold text-emerald-600 outline-none transition-colors hover:border-border hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:text-emerald-400"
                                  >
                                    {task.jobPriceUSD != null ? formatUsd(task.jobPriceUSD) : "—"}
                                  </button>
                                ) : (
                                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                    {task.jobPriceUSD != null ? formatUsd(task.jobPriceUSD) : "—"}
                                  </span>
                                )}
                              </dd>
                            </dl>
                            <Separator />
                            <dl className="flex items-center justify-between text-sm">
                              <dt className="text-muted-foreground">Staff (VND)</dt>
                              <dd>
                                {editingWage ? (
                                  <NumberField
                                    value={wageDraft}
                                    onValueChange={setWageDraft}
                                    onBlur={(e) => {
                                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                                        saveWage(wageDraft)
                                      }
                                    }}
                                    min={0}
                                    step={1}
                                    locale="vi-VN"
                                    format={{ maximumFractionDigits: 0 }}
                                    disabled={savingField}
                                    className="w-36"
                                  >
                                    <NumberFieldGroup className="h-7">
                                      <NumberFieldInput
                                        autoFocus
                                        onFocus={(e) => e.currentTarget.select()}
                                        onKeyDown={(e) => {
                                          if (e.key === "Enter") {
                                            e.preventDefault()
                                            e.currentTarget.blur()
                                          }
                                          if (e.key === "Escape") {
                                            e.preventDefault()
                                            setEditingWage(false)
                                          }
                                        }}
                                        className="h-7 min-w-0 flex-1 px-2 text-left"
                                      />
                                      <span
                                        aria-hidden
                                        className="flex shrink-0 items-center pr-1 text-muted-foreground select-none"
                                      >
                                        .000
                                      </span>
                                      <div className="border-input bg-muted/30 m-px flex shrink-0 flex-col overflow-hidden rounded-sm border-l">
                                        <NumberFieldIncrement className="border-input flex h-3.5 flex-1 items-center justify-center border-b px-1 leading-none">
                                          <ChevronUp className="size-3" />
                                        </NumberFieldIncrement>
                                        <NumberFieldDecrement className="flex h-3.5 flex-1 items-center justify-center px-1 leading-none">
                                          <ChevronDown className="size-3" />
                                        </NumberFieldDecrement>
                                      </div>
                                    </NumberFieldGroup>
                                  </NumberField>
                                ) : isWorkspaceAdmin ? (
                                  <button
                                    type="button"
                                    onClick={startEditWage}
                                    aria-label="Edit staff wage"
                                    className="-mx-2 -my-0.5 rounded-md border border-transparent px-2 py-0.5 font-semibold text-yellow-600 outline-none transition-colors hover:border-border hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:text-yellow-400"
                                  >
                                    {formatVnd(task.wageVND)}
                                  </button>
                                ) : (
                                  <span className="font-semibold text-yellow-600 dark:text-yellow-400">
                                    {formatVnd(task.wageVND)}
                                  </span>
                                )}
                              </dd>
                            </dl>
                          </div>
                        </EditableCard>
                        </EditablePanelMenu>
                      </div>

                      <EditablePanelMenu
                        enabled={isWorkspaceAdmin && !editingNotes}
                        canReset={panelHasReset(["notesEn", "notesVi"])}
                        canRevert={panelHasRevert(["notesEn", "notesVi"])}
                        onReset={() => resetPanelToDefault(["notesEn", "notesVi"], () => setEditingNotes(false))}
                        onRevert={() => revertPanelChanges(["notesEn", "notesVi"], () => setEditingNotes(false))}
                      >
                      <EditableCard title="Notes" className="flex-1 min-h-0">
                        {editingNotes ? (
                          <NotesEditor
                            value={notesDraft}
                            onChange={setNotesDraft}
                            onBlur={saveNotes}
                            onEscape={() => setEditingNotes(false)}
                            autoFocus
                            disabled={savingField}
                            className="flex-1 min-h-0"
                          />
                        ) : isWorkspaceAdmin ? (
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={(e) => {
                              if ((e.target as HTMLElement).closest("a")) return
                              startEditNotes()
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault()
                                startEditNotes()
                              }
                            }}
                            aria-label="Edit notes"
                            className="-mx-2 -my-1 flex flex-1 min-h-28 flex-col cursor-text rounded-md border border-transparent px-2 py-1 text-sm outline-none transition-colors hover:border-border hover:bg-muted focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                          >
                            {hasNotes ? (
                              <div
                                className="flex-1 min-h-0 overflow-y-auto text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                                dangerouslySetInnerHTML={{ __html: sanitizeNotesHtml(description) }}
                              />
                            ) : (
                              <NotesEmptyState interactive />
                            )}
                          </div>
                        ) : hasNotes ? (
                          <div
                            className="flex-1 min-h-0 overflow-y-auto text-sm text-foreground [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                            dangerouslySetInnerHTML={{ __html: sanitizeNotesHtml(description) }}
                          />
                        ) : (
                          <NotesEmptyState interactive={false} />
                        )}
                      </EditableCard>
                      </EditablePanelMenu>
                    </TabsContent>

                    <TabsContent value="resources" className="flex flex-col gap-4">
                      <div className="flex flex-col gap-2 rounded-xl border border-border px-3.5 py-3">
                        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                          Timeline
                        </h3>
                        <ul className="flex flex-col gap-2">
                          {assignedBy && (
                            <TimelineEntry dotClassName="bg-primary">
                              <span className="font-medium text-foreground">
                                {memberDisplayName(assignedBy)}
                              </span>{" "}
                              assigned the task
                            </TimelineEntry>
                          )}
                          {task.claimedAt && (
                            <TimelineEntry dotClassName="bg-sky-500">
                              Claimed{task.claimSource === "MARKETPLACE" ? " from the marketplace" : ""} ·{" "}
                              {formatDateTime(task.claimedAt)}
                            </TimelineEntry>
                          )}
                          <TimelineEntry dotClassName="bg-muted-foreground/50">
                            Last updated · {formatDateTime(task.updatedAt)}
                          </TimelineEntry>
                          <TimelineEntry dotClassName="bg-muted-foreground/30">
                            Created · {formatDateTime(task.createdAt)}
                          </TimelineEntry>
                        </ul>
                      </div>

                      {/* VX-OUTPUTS-001 - the separate pieces this task delivers, when it delivers more than one. */}
                      <TaskOutputsSection
                        key={`outputs-${task.id}`}
                        taskId={task.id}
                        workspaceId={task.workspaceId}
                        taskType={task.type}
                      />

                      {/* VX-TASK-DETAIL-001 - the three links this video is made from, named instead of packed. */}
                      <TaskResourceLinks
                        key={task.id}
                        task={task}
                        canEdit={isWorkspaceAdmin}
                        onSaved={() => {
                          void getTask(task.id).then(({ data }) => setTask(data))
                          onUpdated?.()
                        }}
                      />

                      <TaskTagsSection
                        key={task.id}
                        taskId={task.id}
                        workspaceId={task.workspaceId}
                        canEdit={isWorkspaceAdmin}
                      />

                      <Section title="Finance">
                        <Row label="Job price" value={task.jobPriceUSD != null ? formatUsd(task.jobPriceUSD) : null} />
                        <Row label="Editor wage" value={formatVnd(task.wageVND)} />
                        <Row label="Exchange rate" value={`1 USD = ${task.exchangeRate.toLocaleString("en-US")} VND`} />
                        <Row label="Invoice status" value={task.invoiceStatus} />
                      </Section>

                      <Section title="Lifecycle">
                        <Row label="Claim source" value={task.claimSource} />
                        <Row label="Claimed at" value={formatDateTime(task.claimedAt)} />
                        <Row label="Duration" value={task.duration} />
                        <Row label="Created" value={formatDateTime(task.createdAt)} />
                        <Row label="Updated" value={formatDateTime(task.updatedAt)} />
                      </Section>

                      {(isWorkspaceAdmin ||
                        task.references ||
                        task.resources ||
                        task.fileLink ||
                        task.productLink ||
                        task.collectFilesLink ||
                        task.submissionFolder) && (
                        <EditablePanelMenu
                          enabled={isWorkspaceAdmin && !editingLinks}
                          canReset={panelHasReset(["references", "resources"])}
                          canRevert={panelHasRevert(["references", "resources"])}
                          onReset={() =>
                            resetPanelToDefault(["references", "resources"], () => setEditingLinks(false))
                          }
                          onRevert={() =>
                            revertPanelChanges(["references", "resources"], () => setEditingLinks(false))
                          }
                        >
                        <div className="flex flex-col rounded-xl border border-border px-3.5 py-3">
                          <div className="mb-1 flex items-center justify-between gap-2">
                            <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                              Assets & links
                            </h3>
                            {isWorkspaceAdmin && !editingLinks && (
                              <button
                                type="button"
                                onClick={startEditLinks}
                                aria-label="Edit assets & links"
                                className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                              >
                                <Pencil className="size-3.5" />
                              </button>
                            )}
                          </div>

                          {editingLinks ? (
                            <div className="flex flex-col gap-2">
                              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                                References
                                <textarea
                                  value={linksDraft.references}
                                  onChange={(e) =>
                                    setLinksDraft({ ...linksDraft, references: e.target.value })
                                  }
                                  rows={2}
                                  disabled={savingField}
                                  className={textareaClassName}
                                />
                              </label>
                              <label className="flex flex-col gap-1 text-xs text-muted-foreground">
                                Resources
                                <textarea
                                  value={linksDraft.resources}
                                  onChange={(e) =>
                                    setLinksDraft({ ...linksDraft, resources: e.target.value })
                                  }
                                  rows={2}
                                  disabled={savingField}
                                  className={textareaClassName}
                                />
                              </label>
                              <InlineFieldActions
                                onCancel={() => setEditingLinks(false)}
                                onSave={saveLinks}
                                saving={savingField}
                              />
                            </div>
                          ) : (
                            <div className="flex flex-col divide-y divide-border">
                              <Row label="References" value={task.references} />
                              <Row label="Resources" value={task.resources} />
                              <LinkRow label="Submission" href={task.fileLink} />
                              <LinkRow label="Product link" href={task.productLink} />
                              <LinkRow label="Collected files" href={task.collectFilesLink} />
                              <LinkRow label="Submission folder" href={task.submissionFolder} />
                            </div>
                          )}
                        </div>
                        </EditablePanelMenu>
                      )}

                      {hasFrameAccess && (
                        <Section title="Frame.io access">
                          <Row label="Username" value={task.frameUsername} />
                          <Row label="Password" value={task.framePassword} />
                          <Row label="Note" value={task.frameNote} />
                        </Section>
                      )}

                      {hasClientFeedback && (
                        <Section title="Client feedback">
                          <Row label="Feedback" value={task.clientFeedback} />
                          <Row label="Review" value={task.clientReview} />
                          <Row label="Reviewed at" value={formatDateTime(task.clientReviewedAt)} />
                        </Section>
                      )}
                    </TabsContent>
                  </div>

                  <div className="flex h-[420px] w-full shrink-0 flex-col border-t border-border lg:h-auto lg:w-80 lg:border-t-0 lg:border-l">
                    <TaskComments taskId={task.id} members={members} isWorkspaceAdmin={isWorkspaceAdmin} />
                  </div>
              </div>
            </Tabs>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
