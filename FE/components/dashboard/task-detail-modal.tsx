"use client"

import { useEffect, useLayoutEffect, useRef, useState } from "react"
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
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Undo2,
  X,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { formatUsd, formatVnd } from "@/lib/format-money"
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
import AssigneePicker from "@/components/dashboard/assignee-picker"
import { inputClassName } from "@/components/dashboard/create-task/field"
import DatePickerField from "@/components/dashboard/create-task/date-picker-field"
import NotesEditor from "@/components/dashboard/create-task/notes-editor"
import TaskComments from "@/components/dashboard/task-comments"

const dateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
})

function formatDateTime(iso: string | null): string | null {
  if (!iso) return null
  return dateTimeFormatter.format(new Date(iso))
}

/** Whether to show the delivery-link video preview next to the title — a
 *  user preference, not task data, so it's remembered across the whole app
 *  rather than per task. */
const VIDEO_PREVIEW_STORAGE_KEY = "hustlytasker.taskDetailVideoPreviewEnabled"

const YOUTUBE_ID_PATTERN =
  /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/

function getYouTubeVideoId(url: string): string | null {
  return url.match(YOUTUBE_ID_PATTERN)?.[1] ?? null
}

function looksLikeVideoFile(url: string): boolean {
  return /\.(mp4|webm|ogv|mov|m4v)(?:[?#]|$)/i.test(url)
}

/**
 * Small hover-to-preview thumbnail for the delivery link, shown next to the
 * task title. Handles the two shapes that link tends to take: a YouTube URL
 * (swaps a static thumbnail for the real embedded player on hover, so its
 * own controls give us a scrubbable progress bar for free) or a direct video
 * file URL (an actual `<video>` with a custom seek bar drawn over it, since
 * there's no player chrome to borrow).
 */
function DeliveryVideoPreview({ url }: { url: string | null }) {
  const [hovering, setHovering] = useState(false)
  const [progress, setProgress] = useState(0)
  const videoRef = useRef<HTMLVideoElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)

  const youTubeId = url ? getYouTubeVideoId(url) : null
  const isFileVideo = !youTubeId && !!url && looksLikeVideoFile(url)
  if (!url || (!youTubeId && !isFileVideo)) return null

  function seekFromClientX(clientX: number) {
    const track = trackRef.current
    const video = videoRef.current
    if (!track || !video || !video.duration) return
    const rect = track.getBoundingClientRect()
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    video.currentTime = ratio * video.duration
    setProgress(ratio)
  }

  function handleSeekPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.stopPropagation()
    seekFromClientX(e.clientX)
    function onMove(ev: PointerEvent) {
      seekFromClientX(ev.clientX)
    }
    function onUp() {
      window.removeEventListener("pointermove", onMove)
      window.removeEventListener("pointerup", onUp)
    }
    window.addEventListener("pointermove", onMove)
    window.addEventListener("pointerup", onUp)
  }

  return (
    <div
      onMouseEnter={() => {
        setHovering(true)
        videoRef.current?.play().catch(() => {})
      }}
      onMouseLeave={() => {
        setHovering(false)
        const video = videoRef.current
        if (video) {
          video.pause()
          video.currentTime = 0
        }
      }}
      className="group relative aspect-video h-52 shrink-0 overflow-hidden rounded-lg border border-border bg-muted"
    >
      {youTubeId ? (
        hovering ? (
          <iframe
            key={youTubeId}
            src={`https://www.youtube.com/embed/${youTubeId}?autoplay=1&mute=1&controls=1&modestbranding=1&rel=0`}
            title="Delivery preview"
            className="size-full"
            allow="autoplay; encrypted-media"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- tiny external YouTube thumbnail, not worth next/image's optimization pipeline
          <img
            src={`https://img.youtube.com/vi/${youTubeId}/mqdefault.jpg`}
            alt=""
            className="size-full object-cover"
          />
        )
      ) : (
        <>
          <video
            ref={videoRef}
            src={url}
            muted
            loop
            playsInline
            preload="metadata"
            onTimeUpdate={(e) => {
              const video = e.currentTarget
              if (video.duration) setProgress(video.currentTime / video.duration)
            }}
            className="size-full object-cover"
          />
          <div
            ref={trackRef}
            onPointerDown={handleSeekPointerDown}
            className="absolute inset-x-0 bottom-0 h-2 cursor-pointer bg-black/40 opacity-0 transition-opacity group-hover:opacity-100"
          >
            <div className="h-full bg-primary" style={{ width: `${progress * 100}%` }} />
          </div>
        </>
      )}
      <Play
        className={cn(
          "pointer-events-none absolute inset-0 m-auto size-14 text-white drop-shadow transition-opacity",
          hovering ? "opacity-0" : "opacity-90"
        )}
        fill="currentColor"
      />
    </div>
  )
}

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
function EditablePanelMenu({
  enabled,
  canReset,
  canRevert,
  onReset,
  onRevert,
  children,
}: {
  enabled: boolean
  canReset: boolean
  canRevert: boolean
  onReset: () => void
  onRevert: () => void
  children: React.ReactNode
}) {
  if (!enabled) return <>{children}</>
  return (
    <ContextMenu>
      <ContextMenuTrigger className="contents">{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem disabled={!canReset} onClick={onReset}>
          <RotateCcw />
          Reset to default
        </ContextMenuItem>
        <ContextMenuItem disabled={!canRevert} onClick={onRevert}>
          <Undo2 />
          Revert changes
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  )
}

function NoteIllustration() {
  return (
    <svg
      width="140"
      height="124"
      viewBox="0 0 180 160"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="size-auto"
    >
      {/* Shadow */}
      <ellipse cx="90" cy="148" rx="60" ry="8" className="fill-muted-foreground/8 dark:fill-muted-foreground/5" />

      {/* Isometric board - back face */}
      <path
        d="M30 40 L90 10 L160 45 L100 75 Z"
        className="fill-muted/80 dark:fill-muted/40 stroke-border"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Board - front face */}
      <path
        d="M30 40 L100 75 L100 110 L30 75 Z"
        className="fill-muted dark:fill-muted/60 stroke-border"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Board - right face */}
      <path
        d="M100 75 L160 45 L160 80 L100 110 Z"
        className="fill-background stroke-border"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />

      {/* Content lines on the board surface - isometric */}
      <circle cx="62" cy="35" r="4" className="fill-primary/20" />
      <line
        x1="72"
        y1="33"
        x2="105"
        y2="17"
        className="stroke-muted-foreground/20"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <line
        x1="110"
        y1="15"
        x2="130"
        y2="5"
        className="stroke-muted-foreground/15"
        strokeWidth="4"
        strokeLinecap="round"
      />

      <circle cx="55" cy="50" r="4" className="fill-primary/30" />
      <line
        x1="65"
        y1="48"
        x2="100"
        y2="31"
        className="stroke-muted-foreground/20"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <line
        x1="105"
        y1="29"
        x2="135"
        y2="14"
        className="stroke-muted-foreground/12"
        strokeWidth="4"
        strokeLinecap="round"
      />

      <circle cx="48" cy="65" r="4" className="fill-destructive/25" />
      <line
        x1="58"
        y1="63"
        x2="88"
        y2="48"
        className="stroke-muted-foreground/18"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  )
}

function NotesEmptyState({ interactive }: { interactive: boolean }) {
  return (
    <Empty className="py-4">
      <EmptyHeader>
        <EmptyMedia>
          <NoteIllustration />
        </EmptyMedia>
        <EmptyTitle>No notes yet</EmptyTitle>
        <EmptyDescription>
          {interactive ? "Click to add context for this task." : "Nothing has been added yet."}
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === null || value === undefined || value === "") return null
  return (
    <div className="flex items-start justify-between gap-3 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 truncate text-right font-medium text-foreground">{value}</span>
    </div>
  )
}

function LinkRow({ label, href }: { label: string; href: string | null }) {
  if (!href) return null
  return (
    <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-w-0 items-center gap-1 truncate font-medium text-primary hover:underline"
      >
        <span className="truncate">{href}</span>
        <ExternalLink className="size-3 shrink-0" />
      </a>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col rounded-xl border border-border px-3.5 py-3">
      <h3 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {title}
      </h3>
      <div className="flex flex-col divide-y divide-border">{children}</div>
    </div>
  )
}

function EditableCard({
  title,
  onEdit,
  className,
  children,
}: {
  title: string
  onEdit?: () => void
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn("flex flex-col gap-2.5 rounded-xl border border-border px-3.5 py-3", className)}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</h3>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit ${title.toLowerCase()}`}
            className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <Pencil className="size-3.5" />
          </button>
        )}
      </div>
      {children}
    </div>
  )
}

/** Cancel/Save button row for a card-level inline editor (e.g. Deadline, Finance, Notes). */
function InlineFieldActions({
  onCancel,
  onSave,
  saving,
}: {
  onCancel: () => void
  onSave: () => void
  saving: boolean
}) {
  return (
    <div className="flex justify-end gap-2">
      <Button variant="ghost" size="xs" onClick={onCancel} disabled={saving}>
        Cancel
      </Button>
      <Button size="xs" onClick={onSave} disabled={saving}>
        {saving ? "Saving..." : "Save"}
      </Button>
    </div>
  )
}

function TimelineEntry({ dotClassName, children }: { dotClassName: string; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <span className={cn("mt-1 size-1.5 shrink-0 rounded-full", dotClassName)} />
      <span className="text-xs text-muted-foreground">{children}</span>
    </li>
  )
}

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
  const [deliveryFiles, setDeliveryFiles] = useState<File[]>([])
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
    setDeliveryFiles([])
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
    await saveField({ fileLink: trimmed }, () => setEditingDelivery(false))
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
        description: err instanceof ApiError ? err.message : "Please try again.",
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

                          {isWorkspaceAdmin && (
                            <div
                              className="flex flex-col gap-2"
                              onDragOver={(e) => {
                                e.preventDefault()
                                setDeliveryDragActive(true)
                              }}
                              onDragLeave={() => setDeliveryDragActive(false)}
                              onDrop={(e) => {
                                e.preventDefault()
                                setDeliveryDragActive(false)
                                const files = Array.from(e.dataTransfer.files ?? [])
                                if (files.length) setDeliveryFiles((prev) => [...prev, ...files])
                              }}
                            >
                              {deliveryFiles.map((file, index) => (
                                <div
                                  key={`${file.name}-${index}`}
                                  className="flex items-center gap-2.5 rounded-lg border border-border bg-muted/20 px-3 py-2.5 text-sm"
                                >
                                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                                    <CloudUpload className="size-4" />
                                  </span>
                                  <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                                    {file.name}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setDeliveryFiles((files) => files.filter((_, i) => i !== index))
                                    }
                                    aria-label={`Remove ${file.name}`}
                                    className="shrink-0 rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                  >
                                    <X className="size-3.5" />
                                  </button>
                                </div>
                              ))}

                              {deliveryFiles.length === 0 ? (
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
                                    <EmptyTitle>Upload files</EmptyTitle>
                                    <EmptyDescription>
                                      Drag and drop files here, or click to browse.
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
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => deliveryFileInputRef.current?.click()}
                                  className={cn(
                                    "flex items-center gap-2 rounded-lg border border-dashed border-border px-3 py-2.5 text-sm text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground",
                                    deliveryDragActive && "border-primary/40 bg-muted/20 text-foreground"
                                  )}
                                >
                                  <Plus className="size-4 shrink-0" />
                                  Add more files
                                </button>
                              )}

                              <input
                                ref={deliveryFileInputRef}
                                type="file"
                                multiple
                                className="hidden"
                                onChange={(e) => {
                                  const files = Array.from(e.target.files ?? [])
                                  if (files.length) setDeliveryFiles((prev) => [...prev, ...files])
                                  e.target.value = ""
                                }}
                              />
                            </div>
                          )}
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
