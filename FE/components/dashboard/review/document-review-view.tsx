"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  ArrowUpDown,
  Check,
  CornerDownRight,
  FileText,
  History,
  Info,
  Loader2,
  Lock,
  MessageCircle,
  MessageSquare,
  PencilLine,
  Plus,
  Quote,
  Search,
  Send,
  Share2,
  Trash2,
  X,
} from "lucide-react"

import {
  ApiError,
  addDocumentComment,
  confirmDocumentFixDone,
  createDocumentVersion,
  deleteDocumentComment,
  getDocumentComments,
  getDocumentVersion,
  getDocumentVersions,
  getTask,
  setDocumentCommentStatus,
  submitTask,
  updateTaskStatus,
} from "@/lib/api"
import type {
  DocumentCommentResponse,
  DocumentRevisionResponse,
  TaskDocumentResponse,
  TaskResponse,
} from "@/lib/api"
import ReviewInstructions from "@/components/dashboard/review/review-instructions"
import { cn, getInitials } from "@/lib/utils"
import { REVIEW_PIPELINE_STATUSES, TASK_STATUS_LABELS } from "@/lib/constants/task"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { isImeKey } from "@/lib/ime"
import { guidedReviewAction } from "@/lib/review-send"
import { limeAction, nextStep, type GuidedAction } from "@/lib/next-step"
import { withFolderScope } from "@/lib/folder-navigation"
import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { usePolling } from "@/lib/hooks/use-polling"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { sanitizeDocumentHtml } from "@/lib/sanitize-html"
import { RichTextView } from "@/components/ui/rich-text-view"
import { clearHighlight, locateQuote, paintHighlight, quoteFromRange } from "@/lib/text-anchor"
import type { TextQuote } from "@/lib/text-anchor"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"
import { StatusChip } from "@/components/ui/status-chip"
import { toast } from "@/components/ui/toast"
import { WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import TaskDocumentEditor from "@/components/dashboard/task-document-editor"
import type { DocumentEditorHandle } from "@/components/dashboard/task-document-editor"
import NextStepStrip from "@/components/dashboard/next-step-strip"
import TaskViewHeader, { TaskResponsibility, taskTurnText } from "@/components/dashboard/task-view/task-view-header"
import TaskStageSelect from "@/components/dashboard/task-view/task-stage-select"
import TaskGuidedActions from "@/components/dashboard/task-view/task-guided-actions"
import { TaskStatusHistorySection } from "@/components/dashboard/task-view/task-status-history"
import { guidedActionsFor, showsPendingPayNote } from "@/components/dashboard/task-view/task-flow-rules"
import TaskOverdueBadge from "@/components/dashboard/task-overdue-badge"
import ConfirmFixDialog, { type ConfirmFixCount } from "@/components/dashboard/review/confirm-fix-dialog"

const REVIEW_A2 = "Đã nộp video (nội bộ)" // submitted for internal review
const REVIEW_A3 = "Đang sửa feedback (nội bộ)" // reviewer asked for changes
const REVIEW_A4 = "Đã sửa feedback (nội bộ)" // writer says the changes are made
const COMPLETED = "Hoàn tất"
/** The decision row's hover titles, now behind the next-step strip's (?) (the same words as lib/next-step.ts). */
const DECISION_HELP_APPROVE = "Documents aren't shown on the client portal — approving completes the task for the team."
const DECISION_HELP_WRITER = "Resolving comments doesn't approve the document."

const HIGHLIGHTS = ["doc-comment", "doc-suggestion", "doc-comment-active"] as const
// Styles for the marks. Inline rather than in globals.css: the CSS pipeline doesn't know `::highlight()` yet and warns
// on every build; the browser does.
const HIGHLIGHT_CSS = `
::highlight(doc-comment) { background-color: color-mix(in oklab, var(--primary) 18%, transparent); }
::highlight(doc-comment-active) { background-color: color-mix(in oklab, var(--primary) 38%, transparent); }
::highlight(doc-suggestion) { background-color: color-mix(in oklab, var(--primary) 12%, transparent); text-decoration: underline dotted; }
`
const REFRESH_MS = 20_000
const BODY_MAX = 5000

/** "draft" = the live text (edited in place); a number = that frozen version. */
type Viewing = "draft" | number
type Filter = "all" | "open" | "resolved"
type Mode = "comment" | "suggest"

function when(iso: string) {
  return new Date(iso).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
}

/** Backend messages are Vietnamese; the page shows the English text for the code, or `fallback`. */
function errorMessage(err: unknown, fallback: string) {
  return apiErrorMessage(err, fallback)
}

/**
 * VX-E04 — reviewing a Document task (script, brief) the way a cut is reviewed: frozen versions, notes anchored to the
 * words they're about (quote + context + offset + version, so "the second paragraph" can't drift), suggestions only
 * the writer's side may accept, and the internal decision. Documents don't go to the client portal.
 */
export default function DocumentReviewView({
  taskId,
  initialTask,
  variant = "page",
  onClose,
  onOpenChat,
  onContentLocked,
}: {
  taskId: string
  initialTask: TaskResponse
  /** "overlay" is the full-screen task view opened from a list (`?task=`), with its own top bar. */
  variant?: "page" | "overlay"
  onClose?: () => void
  onOpenChat?: () => void
  /** Start gate — a re-read of the task came back `contentLocked`: the opener shows the Start panel instead of this. */
  onContentLocked?: (task: TaskResponse) => void
}) {
  const overlay = variant === "overlay"
  const { profile, workspaceId, workspaceRole, loading: workspaceLoading, error: workspaceError, reload: reloadWorkspace } =
    useActiveWorkspace()
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)
  const { user: currentUser } = useCurrentUser()
  const { members, loading: membersLoading, error: membersError } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  const { byId: clientsById } = useClientTree()

  const [task, setTask] = useState<TaskResponse>(initialTask)
  // Start gate: the lock wins over whatever this screen already shows — handed up before the browser paints.
  useLayoutEffect(() => {
    if (task.contentLocked) onContentLocked?.(task)
  }, [task, onContentLocked])
  const [doc, setDoc] = useState<TaskDocumentResponse | null>(null)
  const canEdit = doc?.canEdit ?? false

  const [versions, setVersions] = useState<DocumentRevisionResponse[]>([])
  // A versions answer arrived. Until then — or when the list couldn't be read — "no version yet" isn't known, so the
  // strip waits rather than tell a reviewer there's nothing to decide on.
  const [versionsKnown, setVersionsKnown] = useState(false)
  // During review a reviewer reads the frozen version; otherwise the live draft.
  const [viewing, setViewing] = useState<Viewing>("draft")
  const [viewChosen, setViewChosen] = useState(false)
  const [snapshot, setSnapshot] = useState<{ number: number; html: string } | null>(null)

  const [comments, setComments] = useState<DocumentCommentResponse[]>([])
  const [commentsError, setCommentsError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>("all")
  const [sidebarTab, setSidebarTab] = useState<"comments" | "versions" | "instructions">("comments")
  const [kindFilter, setKindFilter] = useState<"comments" | "suggestions" | "all">("all")
  const [search, setSearch] = useState("")
  const [searchOpen, setSearchOpen] = useState(false)
  const [sort, setSort] = useState<"oldest" | "newest">("oldest")
  const [activeId, setActiveId] = useState<string | null>(null)
  const [missing, setMissing] = useState<string>("")

  const [pendingQuote, setPendingQuote] = useState<TextQuote | null>(null)
  const [mode, setMode] = useState<Mode>("comment")
  const [body, setBody] = useState("")
  const [suggestion, setSuggestion] = useState("")
  const [replyTo, setReplyTo] = useState<DocumentCommentResponse | null>(null)
  const [posting, setPosting] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  // PLAN WP2.A (PLAN-REVIEW #7): "Changes made — review again" asks once, with the open comments it resolves.
  const [confirmFixOpen, setConfirmFixOpen] = useState(false)
  // The comments answered at least once — until then the confirmation's counts aren't known.
  const [commentsKnown, setCommentsKnown] = useState(false)

  const surfaceRef = useRef<HTMLDivElement | null>(null)
  const snapshotRef = useRef<HTMLDivElement | null>(null)
  const editorHandle = useRef<DocumentEditorHandle | null>(null)

  /* ---- loading ---- */

  const loadTask = useCallback(async () => {
    const { data } = await getTask(taskId)
    setTask(data)
    return data
  }, [taskId])

  const loadVersions = useCallback(async () => {
    const { data } = await getDocumentVersions(taskId)
    setVersions(data)
    setVersionsKnown(true)
    return data
  }, [taskId])

  const loadComments = useCallback(async () => {
    try {
      const { data } = await getDocumentComments(taskId)
      setComments(data)
      setCommentsError(null)
      setCommentsKnown(true)
    } catch (err) {
      setCommentsError(errorMessage(err, "Couldn't load comments."))
    }
  }, [taskId])

  useEffect(() => {
    let cancelled = false
    async function run() {
      await loadComments()
      try {
        const list = await loadVersions()
        if (cancelled) return
        const inReview = (REVIEW_PIPELINE_STATUSES as string[]).includes(initialTask.status)
        if (inReview && list.length > 0) {
          setViewing((v) => (v === "draft" ? list[0].number : v))
        }
      } catch {
        // No versions list — the draft still reads and edits; the next-step strip stays away.
      }
    }
    void run()
    return () => {
      cancelled = true
    }
  }, [loadComments, loadVersions, initialTask.status])

  // The refresh cadence, paused while the tab is hidden. usePolling re-runs on becoming visible,
  // which is what the old `focus` listener was for.
  usePolling(() => void loadComments(), REFRESH_MS)

  // A frozen version's text, fetched when it's opened.
  useEffect(() => {
    if (viewing === "draft" || snapshot?.number === viewing) return
    let cancelled = false
    getDocumentVersion(taskId, viewing)
      .then(({ data }) => {
        if (!cancelled) setSnapshot({ number: data.number, html: sanitizeDocumentHtml(data.html ?? "") })
      })
      .catch((err) => {
        if (!cancelled) toast.add({ type: "error", title: "Couldn't open that version", description: errorMessage(err, "") })
      })
    return () => {
      cancelled = true
    }
  }, [taskId, viewing, snapshot?.number])

  /** The element whose text is on screen: the editor (or the read-only draft), or the open version. */
  const textRoot = useCallback((): HTMLElement | null => {
    if (viewing !== "draft") return snapshotRef.current
    const surface = surfaceRef.current
    // Editable: the editor inside the wrapper. Read-only: the wrapper is the text itself.
    return surface?.querySelector<HTMLElement>("[contenteditable]") ?? surface ?? null
  }, [viewing])

  /* ---- selecting text to comment on ---- */

  useEffect(() => {
    function onSelection() {
      const root = textRoot()
      const selection = window.getSelection()
      if (!root || !selection || selection.rangeCount === 0) return
      const range = selection.getRangeAt(0)
      if (range.collapsed || !root.contains(range.commonAncestorContainer)) return
      const quote = quoteFromRange(root, range)
      if (quote) {
        setPendingQuote(quote)
        setReplyTo(null)
      }
    }
    document.addEventListener("selectionchange", onSelection)
    return () => document.removeEventListener("selectionchange", onSelection)
  }, [textRoot])

  /* ---- highlights: every open note re-found by its quote in the text on screen ---- */

  const snapshotHtml = snapshot?.html
  useEffect(() => {
    const root = textRoot()
    if (!root) return
    let frame = 0
    const paint = () => {
      const byName: Record<(typeof HIGHLIGHTS)[number], Range[]> = {
        "doc-comment": [],
        "doc-suggestion": [],
        "doc-comment-active": [],
      }
      const lost: string[] = []
      for (const c of comments) {
        if (c.parentId || !c.quote) continue
        const range = locateQuote(root, {
          quote: c.quote,
          prefix: c.quotePrefix ?? undefined,
          suffix: c.quoteSuffix ?? undefined,
          start: c.quoteStart ?? undefined,
        })
        if (!range) {
          lost.push(c.id)
          continue
        }
        if (c.status !== "OPEN") continue
        if (c.id === activeId) byName["doc-comment-active"].push(range)
        else byName[c.kind === "SUGGESTION" ? "doc-suggestion" : "doc-comment"].push(range)
      }
      if (pendingQuote) {
        const range = locateQuote(root, pendingQuote)
        if (range) byName["doc-comment-active"].push(range)
      }
      for (const name of HIGHLIGHTS) paintHighlight(name, byName[name])
      setMissing(lost.join(","))
    }
    const schedule = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(paint)
    }
    schedule()
    // Typing moves the words; the marks follow.
    const observer = new MutationObserver(schedule)
    observer.observe(root, { subtree: true, childList: true, characterData: true })
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      for (const name of HIGHLIGHTS) clearHighlight(name)
    }
  }, [comments, activeId, pendingQuote, textRoot, snapshotHtml, doc])

  const missingIds = new Set(missing ? missing.split(",") : [])

  function focusComment(c: DocumentCommentResponse) {
    setActiveId(c.id)
    const root = textRoot()
    if (!root || !c.quote) return
    const range = locateQuote(root, {
      quote: c.quote,
      prefix: c.quotePrefix ?? undefined,
      suffix: c.quoteSuffix ?? undefined,
      start: c.quoteStart ?? undefined,
    })
    const el = range?.startContainer.parentElement
    el?.scrollIntoView({ block: "center", behavior: "smooth" })
  }

  /* ---- writing notes ---- */

  const currentRevision = viewing === "draft" ? 0 : viewing

  function resetComposer() {
    setBody("")
    setSuggestion("")
    setPendingQuote(null)
    setReplyTo(null)
    setMode("comment")
    window.getSelection()?.removeAllRanges()
  }

  async function submitComment() {
    if (posting) return
    const text = body.trim()
    const suggesting = !replyTo && mode === "suggest"
    if (suggesting ? !pendingQuote || suggestion === pendingQuote.quote : !text) return
    setPosting(true)
    try {
      const { data } = await addDocumentComment(
        taskId,
        replyTo
          ? { parentId: replyTo.id, body: text }
          : {
              kind: suggesting ? "SUGGESTION" : "COMMENT",
              revision: currentRevision,
              ...(pendingQuote
                ? {
                    quote: pendingQuote.quote,
                    quotePrefix: pendingQuote.prefix,
                    quoteSuffix: pendingQuote.suffix,
                    quoteStart: pendingQuote.start,
                  }
                : {}),
              ...(suggesting ? { suggestion } : {}),
              body: text,
            }
      )
      setComments((list) => [...list, data])
      setActiveId(data.parentId ?? data.id)
      resetComposer()
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't post it", description: errorMessage(err, "") })
    } finally {
      setPosting(false)
    }
  }

  async function changeStatus(c: DocumentCommentResponse, status: DocumentCommentResponse["status"]) {
    setBusyId(c.id)
    try {
      const { data } = await setDocumentCommentStatus(taskId, c.id, status)
      setComments((list) => list.map((x) => (x.id === data.id ? data : x)))
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't update it", description: errorMessage(err, "") })
    } finally {
      setBusyId(null)
    }
  }

  /**
   * Accepting writes the replacement into the draft where the quote reads now, saves the document, and only then marks
   * the suggestion accepted — never "accepted" with the old words still there.
   */
  async function acceptSuggestion(c: DocumentCommentResponse) {
    const root = viewing === "draft" ? textRoot() : null
    if (!root || !root.isContentEditable || !c.quote) return
    const range = locateQuote(root, {
      quote: c.quote,
      prefix: c.quotePrefix ?? undefined,
      suffix: c.quoteSuffix ?? undefined,
      start: c.quoteStart ?? undefined,
    })
    if (!range) {
      toast.add({
        type: "error",
        title: "The quoted words have changed",
        description: "Make the change by hand, then reject the suggestion.",
      })
      return
    }
    setBusyId(c.id)
    try {
      root.focus()
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range)
      document.execCommand(c.suggestion ? "insertText" : "delete", false, c.suggestion || undefined)
      const saved = (await editorHandle.current?.flush()) ?? false
      if (!saved) {
        toast.add({
          type: "error",
          title: "The change isn't saved yet",
          description: "It's in the editor — save it, then accept again. The suggestion stays open.",
        })
        return
      }
      const { data } = await setDocumentCommentStatus(taskId, c.id, "ACCEPTED")
      setComments((list) => list.map((x) => (x.id === data.id ? data : x)))
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't accept it", description: errorMessage(err, "") })
    } finally {
      setBusyId(null)
    }
  }

  async function removeComment(c: DocumentCommentResponse) {
    setBusyId(c.id)
    try {
      await deleteDocumentComment(taskId, c.id)
      setComments((list) => list.filter((x) => x.id !== c.id && x.parentId !== c.id))
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't delete it", description: errorMessage(err, "") })
    } finally {
      setBusyId(null)
    }
  }

  async function copyTaskLink() {
    const url = new URL(window.location.href)
    url.searchParams.set("task", taskId)
    try {
      await navigator.clipboard.writeText(url.toString())
      toast.add({ type: "success", title: "Link copied", description: "Anyone on your team can open this task with it." })
    } catch {
      toast.add({ type: "error", title: "Couldn't copy the link" })
    }
  }

  /* ---- versions and the decision ---- */

  /** Saves the editor, then freezes its text as the next version (or finds it unchanged). */
  async function freeze(): Promise<DocumentRevisionResponse | null> {
    if (editorHandle.current && !(await editorHandle.current.flush())) {
      throw new Error("Save the document first — the latest edits aren't saved.")
    }
    const latest = versions[0]?.number ?? 0
    const { data } = await createDocumentVersion(taskId)
    await loadVersions()
    if (data.number === latest) return null
    return data
  }

  async function runAction(key: string, run: () => Promise<void>) {
    setActionLoading(key)
    setActionError(null)
    try {
      await run()
    } catch (err) {
      // The page's own checks (e.g. "save the document first") throw English Errors; backend errors map by code.
      setActionError(
        err instanceof ApiError
          ? apiErrorMessage(err, "Something went wrong.")
          : err instanceof Error
            ? err.message
            : "Something went wrong."
      )
    } finally {
      setActionLoading(null)
    }
  }

  function newVersion() {
    void runAction("version", async () => {
      const created = await freeze()
      if (created) {
        toast.add({ type: "success", title: `Version ${created.number} saved` })
      } else {
        toast.add({ type: "info", title: "No changes since the latest version" })
      }
    })
  }

  /**
   * One review move. Spec v2 §10: the writer's own moves are the guided endpoints (Submit for review, Confirm fix done),
   * which work even when T4 locks the status menu; an admin's decisions stay plain status changes.
   */
  function moveTo(key: string, freezeFirst: boolean, move: (version: number) => Promise<unknown>) {
    void runAction(key, async () => {
      let shown: number | null = null
      if (freezeFirst) {
        const created = await freeze()
        shown = created?.number ?? versions[0]?.number ?? null
      }
      const fresh = await getTask(taskId)
      await move(fresh.data.version)
      await loadTask()
      if (shown != null) {
        setViewing(shown)
        setViewChosen(true)
      }
    })
  }

  /* ---- render ---- */

  if (workspaceLoading) return <WorkspaceLoading />
  if (workspaceError) return <WorkspaceError message={workspaceError} onRetry={reloadWorkspace} />

  const status = task.status
  // The page variant has no TaskViewHeader, so it shows Start, the overdue flag and the pending-pay note itself.
  const viewer = { userId: currentUser?.id ?? null, isAdmin: isWorkspaceAdmin }
  // Submit for review from In progress / Revision (never Assigned — the header's Start comes first — nor Overdue).
  const canSubmit = guidedReviewAction({ status, isAssignee: false, canManage: canEdit, ready: true }) === "submit"
  const canRequestChanges = isWorkspaceAdmin && (status === REVIEW_A2 || status === REVIEW_A4)
  const canMarkFixed = canEdit && status === REVIEW_A3
  // The confirmation lives only while its button does: the task moved on under it → it closes, and never pops back up.
  if (confirmFixOpen && !canMarkFixed) setConfirmFixOpen(false)
  const canApprove = isWorkspaceAdmin && (status === REVIEW_A2 || status === REVIEW_A4)
  const hasDecision = canSubmit || canRequestChanges || canMarkFixed || canApprove
  const isAssignee = viewer.userId !== null && task.assigneeId === viewer.userId
  // PLAN §2.5: one lime per view. Submit for review on In progress / Revision; Approve (it completes the task, so it
  // counts as Mark complete) at Submitted for review / Internal feedback fixed. Request changes and "Changes made" are
  // never lime. The header's Start is lime only on Assigned, where none of these is offered.
  const lime = limeAction({ status, isAssignee, offered: { submit: canSubmit, markComplete: canApprove } })

  const clientName = task.clientId != null ? clientsById.get(task.clientId)?.name ?? null : null
  const nameOf = (id: string | null | undefined) => {
    const member = id ? members.find((m) => m.userId === id) : undefined
    return member ? memberDisplayName(member) : null
  }
  // D9: the status chip's "· with …", the same words as the header and the lists.
  const turn = taskTurnText(task, { viewerId: currentUser?.id, isBoardManager: isWorkspaceAdmin, members })
  // WP1.C — the next step for this viewer (lib/next-step.ts). The document's Submit for review is this page's own
  // button (it freezes the draft first); Start is the header's guided button.
  const guidedAction: GuidedAction = canSubmit ? "submit" : guidedActionsFor(task, viewer).start ? "start" : null
  const step = nextStep({
    status,
    kind: task.kind,
    assigneeId: task.assigneeId,
    managerId: task.managerId ?? null,
    isArchived: task.isArchived,
    clientReview: task.clientReview ?? null,
    viewer: { userId: viewer.userId, isBoardManager: isWorkspaceAdmin },
    names: { assignee: nameOf(task.assigneeId), manager: nameOf(task.managerId) },
    hasVersion: versions.length > 0,
    versionNumber: versions[0]?.number ?? null,
    ready: true,
    guidedAction,
  })
  // The decision row's old hover title stays reachable: it joins the strip's (?) whenever this viewer has a decision
  // here and the step doesn't say it already.
  const decisionHelp = canApprove ? DECISION_HELP_APPROVE : DECISION_HELP_WRITER
  const stripHelp =
    hasDecision && !(step.help ?? []).includes(decisionHelp) ? [...(step.help ?? []), decisionHelp] : step.help
  // Unknown means nothing extra: the strip waits for the viewer, the versions and the roster.
  const strip =
    currentUser && versionsKnown && !membersLoading ? <NextStepStrip line={step.line} help={stripHelp} /> : null

  const topLevel = comments.filter((c) => !c.parentId)
  const repliesOf = (id: string) => comments.filter((c) => c.parentId === id)
  // Timeliner's second row: comments, suggested edits, or both.
  const ofKind = topLevel.filter((c) =>
    kindFilter === "all" ? true : kindFilter === "suggestions" ? c.kind === "SUGGESTION" : c.kind !== "SUGGESTION"
  )
  const openCount = ofKind.filter((c) => c.status === "OPEN").length
  const resolvedCount = ofKind.length - openCount
  const allOpenCount = topLevel.filter((c) => c.status === "OPEN").length
  // The confirmation's counts: open root comments (never suggested edits) per version they were left on — 0 is the
  // live draft, listed last as the newest text.
  const openByRevision = new Map<number, number>()
  for (const c of topLevel) {
    if (c.kind === "SUGGESTION" || c.status !== "OPEN") continue
    openByRevision.set(c.revision, (openByRevision.get(c.revision) ?? 0) + 1)
  }
  const fixCounts: ConfirmFixCount[] = [...openByRevision].map(([revision, open]) => ({
    key: String(revision),
    label: revision === 0 ? "Draft" : `V${revision}`,
    order: revision === 0 ? Number.MAX_SAFE_INTEGER : revision,
    open,
  }))
  const openSuggestions = topLevel.some((c) => c.kind === "SUGGESTION" && c.status === "OPEN")
  const query = search.trim().toLowerCase()
  const shown = ofKind
    .filter((c) => (filter === "all" ? true : filter === "open" ? c.status === "OPEN" : c.status !== "OPEN"))
    .filter(
      (c) =>
        !query ||
        [c, ...repliesOf(c.id)].some(
          (x) =>
            (x.body ?? "").toLowerCase().includes(query) ||
            (x.quote ?? "").toLowerCase().includes(query) ||
            (x.author?.name ?? "").toLowerCase().includes(query)
        )
    )
    .sort((a, b) =>
      sort === "newest" ? b.createdAt.localeCompare(a.createdAt) : a.createdAt.localeCompare(b.createdAt)
    )
  const suggesting = !replyTo && mode === "suggest"
  const canPost = replyTo
    ? body.trim().length > 0
    : suggesting
      ? !!pendingQuote && suggestion !== pendingQuote.quote
      : body.trim().length > 0

  // Timeliner's version badge: the live draft, or the frozen version being read.
  const versionBadge = (
    <button
      type="button"
      onClick={() => setSidebarTab("versions")}
      title="Versions"
      className={cn(
        "inline-flex h-6 shrink-0 items-center rounded-md px-1.5 text-xs font-bold transition-colors",
        viewing === "draft"
          ? "bg-muted text-muted-foreground hover:text-foreground"
          : "bg-primary/15 text-primary-ink hover:bg-primary/25"
      )}
    >
      {viewing === "draft" ? "Draft" : `V${viewing}`}
    </button>
  )
  // The decisions at the default size (the core action's target). What approving means (no client portal; resolving
  // isn't approving) is in the next-step strip's (?), not in a hover title (lib/next-step.ts DOC_PORTAL, DOC_RESOLVING).
  const decisionButtons =
    hasDecision ? (
      <div data-slot="document-decisions" className="flex items-center gap-1.5">
        {canRequestChanges && (
          <Button variant="outline" disabled={actionLoading !== null} onClick={() => moveTo("changes", false, (version) => updateTaskStatus(taskId, { status: REVIEW_A3, version }))}>
            {actionLoading === "changes" && <Loader2 className="animate-spin" />}
            Request changes
          </Button>
        )}
        {canMarkFixed && (
          <Button variant="outline" disabled={actionLoading !== null} onClick={() => setConfirmFixOpen(true)}>
            {actionLoading === "fixed" && <Loader2 className="animate-spin" />}
            Changes made — review again
          </Button>
        )}
        {canSubmit && (
          <Button variant={lime === "submit" ? "default" : "outline"} disabled={actionLoading !== null} onClick={() => moveTo("submit", true, (version) => submitTask(taskId, { version }))}>
            {actionLoading === "submit" && <Loader2 className="animate-spin" />}
            Submit for review
          </Button>
        )}
        {canApprove && (
          <Button variant={lime === "mark-complete" ? "default" : "outline"} disabled={actionLoading !== null} onClick={() => moveTo("approve", false, (version) => updateTaskStatus(taskId, { status: COMPLETED, version }))}>
            {actionLoading === "approve" ? <Loader2 className="animate-spin" /> : <Check />}
            Approve
          </Button>
        )}
      </div>
    ) : null
  const shareButton = (
    <Button variant="ghost" size="icon-sm" aria-label="Copy link to this task" title="Copy link to this task" onClick={() => void copyTaskLink()}>
      <Share2 className="size-4" />
    </Button>
  )
  const thumbnail = (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
      <FileText className="size-4" />
    </span>
  )

  const panelTabs = [
    { key: "comments" as const, label: "Review", icon: MessageSquare, count: allOpenCount },
    { key: "instructions" as const, label: "Instructions", icon: FileText, count: 0 },
    { key: "versions" as const, label: "Versions", icon: History, count: versions.length },
  ]

  const panel = (
    <aside className="flex min-h-0 w-full shrink-0 flex-col bg-background max-lg:min-h-[480px] max-lg:border-t max-lg:border-border lg:w-[380px] lg:border-l lg:border-border">
      <div className="flex items-center gap-1 border-b border-border px-2 py-2" role="tablist" aria-label="Task panel">
        {panelTabs.map((tab) => {
          const selected = sidebarTab === tab.key
          const Icon = tab.icon
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => setSidebarTab(tab.key)}
              className={cn(
                "inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium transition-colors",
                selected ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              )}
            >
              <Icon className={cn("size-4", selected && tab.key === "comments" && "text-primary-ink")} />
              {tab.label}
              {tab.key === "comments" && tab.count > 0 && (
                <span className="rounded-md bg-background px-1.5 text-[11px] font-semibold text-muted-foreground tabular-nums">
                  {tab.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {sidebarTab === "instructions" ? (
        <div className="flex-1 overflow-y-auto">
          <ReviewInstructions key={task?.id} task={task} canEdit={isWorkspaceAdmin} onTaskSaved={setTask} />
        </div>
      ) : sidebarTab === "versions" ? (
        <div className="flex flex-1 flex-col overflow-y-auto">
          <div className="flex flex-col gap-2 p-3">
            {canEdit && (
              <Button variant="outline" size="sm" className="gap-1.5" disabled={actionLoading !== null} onClick={newVersion}>
                {actionLoading === "version" ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
                Save the draft as a new version
              </Button>
            )}
            <ul className="flex flex-col gap-1">
              {[{ number: 0, createdAt: null as string | null }, ...versions].map((v) => {
                const key: Viewing = v.number === 0 ? "draft" : v.number
                const selected = viewing === key
                // Each version card: the title's button stretches over the card (one click target), the draft's (?) sits
                // above it. The face keeps the state — "Live" or "Frozen …" — and the draft's description is in its tip.
                return (
                  <li
                    key={v.number}
                    className={cn(
                      "relative flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors",
                      selected ? "border-primary/60 bg-primary/5" : "border-border hover:bg-muted/60"
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 rounded-md px-1.5 py-0.5 text-xs font-bold",
                        v.number === 0 ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary-ink"
                      )}
                    >
                      {v.number === 0 ? "Draft" : `V${v.number}`}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setViewing(key)
                            setViewChosen(true)
                            setPendingQuote(null)
                          }}
                          className="text-left text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring/50"
                        >
                          {v.number === 0 ? (canEdit ? "Current draft (editing)" : "Current draft") : `Version ${v.number}`}
                          {v.number !== 0 && v.number === versions[0]?.number && (
                            <span className="font-normal text-muted-foreground"> · Latest</span>
                          )}
                        </button>
                        {v.number === 0 && (
                          <HelpTip topic="the current draft" content="The live text — saved as you type." className="z-10" />
                        )}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {v.createdAt ? `Frozen ${when(v.createdAt)}` : "Live"}
                      </span>
                    </span>
                    {selected && <Check className="mt-1 size-3.5 shrink-0 text-primary-ink" />}
                  </li>
                )
              })}
            </ul>
            {versions.length === 0 && (
              <p className="px-1 text-xs text-muted-foreground">
                No versions yet. Submitting for review freezes the draft as Version 1.
              </p>
            )}
          </div>
          {/* Spec §14 — the task's status history. The overlay has it behind the header's "Status history" instead. */}
          {!overlay && (
            <div className="border-t border-border">
              <TaskStatusHistorySection taskId={taskId} refreshKey={`${task.version}#${task.status}`} />
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center gap-1 border-b border-border px-2 py-2">
            <div className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5" role="group" aria-label="Filter comments">
              {(
                [
                  ["all", "All", null],
                  ["open", "Open", openCount],
                  ["resolved", "Resolved", resolvedCount],
                ] as const
              ).map(([key, label, count]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium transition-colors",
                    filter === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {label}
                  {count != null && count > 0 && <span className="text-muted-foreground tabular-nums">{count}</span>}
                </button>
              ))}
            </div>
            <div className="ml-auto flex items-center gap-0.5">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Search comments"
                aria-pressed={searchOpen}
                title="Search"
                className={cn(searchOpen && "bg-muted")}
                onClick={() => {
                  if (searchOpen) setSearch("")
                  setSearchOpen(!searchOpen)
                }}
              >
                <Search className="size-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={sort === "newest" ? "Newest first — show oldest first" : "Oldest first — show newest first"}
                title={sort === "newest" ? "Newest first" : "Oldest first"}
                onClick={() => setSort(sort === "newest" ? "oldest" : "newest")}
              >
                <ArrowUpDown className="size-4" />
              </Button>
            </div>
          </div>
          <div className="flex items-center gap-0.5 border-b border-border px-2 py-1.5" role="group" aria-label="Kind of note">
            {(
              [
                ["comments", "Comments"],
                ["suggestions", "Suggestions"],
                ["all", "All"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={kindFilter === key}
                onClick={() => setKindFilter(key)}
                className={cn(
                  "h-7 flex-1 rounded-md text-xs font-medium transition-colors",
                  kindFilter === key ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {searchOpen && (
            <div className="border-b border-border px-3 py-2">
              <input
                autoFocus
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation()
                    setSearch("")
                    setSearchOpen(false)
                  }
                }}
                placeholder="Search notes, quotes or people"
                aria-label="Search comments"
                className="h-8 w-full rounded-md border border-border bg-background px-2.5 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring"
              />
            </div>
          )}

          <ol className="flex min-h-40 flex-1 flex-col gap-2.5 overflow-y-auto p-3">
            {commentsError && <li className="p-2 text-xs text-destructive">{commentsError}</li>}
            {shown.length === 0 && !commentsError && (
              // WP3.D: the design system's Empty, as on the video review panel; the words are unchanged.
              <li className="mt-4">
                <Empty className="flex-none gap-3 p-4">
                  <EmptyHeader>
                    <EmptyMedia variant="icon">
                      <MessageSquare aria-hidden="true" />
                    </EmptyMedia>
                    <EmptyTitle>
                      {query
                        ? "No notes match your search."
                        : topLevel.length === 0
                          ? "Select words in the document to comment on them."
                          : "Nothing here."}
                    </EmptyTitle>
                  </EmptyHeader>
                </Empty>
              </li>
            )}
            {shown.map((c) => (
              <NoteCard
                key={c.id}
                note={c}
                replies={repliesOf(c.id)}
                active={activeId === c.id}
                lost={missingIds.has(c.id)}
                busy={busyId === c.id}
                canApply={viewing === "draft" && canEdit}
                viewing={viewing}
                onFocus={() => focusComment(c)}
                onOpenVersion={(n) => {
                  setViewing(n)
                  setViewChosen(true)
                }}
                onReply={() => {
                  setReplyTo(c)
                  setPendingQuote(null)
                }}
                onStatus={(s) => void changeStatus(c, s)}
                onAccept={() => void acceptSuggestion(c)}
                onDelete={(target) => void removeComment(target)}
              />
            ))}
          </ol>

          <form
            className="flex flex-col gap-2 border-t border-border p-3"
            onSubmit={(e) => {
              e.preventDefault()
              void submitComment()
            }}
          >
            {replyTo ? (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <CornerDownRight className="size-3.5" />
                Replying to {replyTo.author?.name ?? "a note"}
                <button type="button" aria-label="Cancel reply" className="ml-auto" onClick={() => setReplyTo(null)}>
                  <X className="size-3.5" />
                </button>
              </p>
            ) : (
              <>
                <div className="flex items-center gap-1.5">
                  <div className="grid flex-1 grid-cols-2 gap-0.5 rounded-lg bg-muted p-0.5" role="group" aria-label="Kind of note">
                    {(
                      [
                        ["comment", "Comment"],
                        ["suggest", "Suggest edit"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={mode === key}
                        onClick={() => {
                          setMode(key)
                          if (key === "suggest" && pendingQuote) setSuggestion(pendingQuote.quote)
                        }}
                        className={cn(
                          "rounded-md py-1 text-xs font-medium transition-colors",
                          mode === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <HelpTip
                    label="About Comment and Suggest edit"
                    content={[
                      "Comment: select words to anchor the comment, or comment on the whole document.",
                      "Suggest edit: select the words to replace in the document.",
                    ]}
                  />
                </div>
                {pendingQuote ? (
                  <div className="flex items-start gap-1.5 rounded-md bg-muted px-2 py-1.5 text-xs">
                    <Quote className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
                    <span className="line-clamp-3 flex-1">{pendingQuote.quote}</span>
                    <button type="button" aria-label="Remove the quote" onClick={() => setPendingQuote(null)}>
                      <X className="size-3.5 text-muted-foreground" />
                    </button>
                  </div>
                ) : (
                  // A suggestion needs words to replace, so that step stays printed; a comment can do without.
                  mode === "suggest" && (
                    <p className="text-xs text-muted-foreground">Select the words to replace in the document.</p>
                  )
                )}
                {suggesting && pendingQuote && (
                  <textarea
                    value={suggestion}
                    onChange={(e) => setSuggestion(e.target.value)}
                    maxLength={BODY_MAX}
                    rows={2}
                    aria-label="Replace with"
                    placeholder="Replace with… (empty = delete it)"
                    className="w-full resize-none rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring"
                  />
                )}
              </>
            )}
            <div className="flex items-end gap-2">
              <textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={BODY_MAX}
                rows={2}
                aria-label={replyTo ? "Reply" : suggesting ? "Why (optional)" : "Comment"}
                placeholder={
                  replyTo
                    ? "Reply…"
                    : suggesting
                      ? "Why (optional)…"
                      : pendingQuote
                        ? "Comment on the selected text…"
                        : "Comment..."
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !isImeKey(e)) {
                    e.preventDefault()
                    void submitComment()
                  }
                }}
                className="min-h-10 flex-1 resize-none rounded-lg border border-border bg-background px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring"
              />
              <Button
                type="submit"
                size="icon-sm"
                // Never lime: the view's one lime is its next step's action (lib/next-step.ts `limeAction`), and typing a
                // note must not add a second one.
                variant="outline"
                className="mb-1"
                disabled={!canPost || posting}
                aria-label={replyTo ? "Reply" : suggesting ? "Suggest" : "Send"}
              >
                {posting ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
              </Button>
            </div>
            <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {viewing === "draft" ? "On the current draft" : `On Version ${viewing}`}
                {!viewChosen && viewing !== "draft" ? " (under review)" : ""}
              </span>
              <span className="inline-flex items-center gap-1">
                <Lock className="size-3" aria-hidden="true" />
                Internal
                <HelpTip topic="Internal" content="Documents stay with the team — they aren't on the client portal." />
              </span>
            </div>
          </form>
        </>
      )}
    </aside>
  )

  const documentColumn = (
    <section aria-label="Document" className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background max-lg:min-h-[60vh]">
      {actionError && (
        <div className="shrink-0 px-3 pt-3">
          <FormAlert variant="error">{actionError}</FormAlert>
        </div>
      )}
      {viewing === "draft" ? (
        <TaskDocumentEditor
          taskId={taskId}
          bare
          layout="page"
          surfaceRef={surfaceRef}
          handleRef={editorHandle}
          onLoaded={setDoc}
        />
      ) : (
        <>
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-background px-3 py-2 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              Version {viewing} — frozen text
              <HelpTip topic={`Version ${viewing}`} content="Select words to comment on them." />
            </span>
            {canEdit && (
              <button type="button" className="font-medium text-foreground hover:underline" onClick={() => setViewing("draft")}>
                Edit the current draft
              </button>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto bg-muted/40 px-3 py-6 sm:px-8 sm:py-10">
            <div className="mx-auto min-h-[70vh] w-full max-w-[816px] rounded-sm bg-card px-6 py-10 shadow-sm ring-1 ring-border sm:px-16 sm:py-14">
              {snapshot?.number === viewing ? (
                <RichTextView
                  ref={snapshotRef}
                  html={snapshot.html}
                  allow="document"
                  className="text-[15px] leading-relaxed text-foreground"
                />
              ) : (
                <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" />
                  Loading…
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  )

  return (
    <div className={cn("flex flex-col", overlay ? "h-full min-h-0" : "gap-3")}>
      <style href="velox-document-highlights" precedence="default">
        {HIGHLIGHT_CSS}
      </style>
      {overlay && (
        <TaskViewHeader
          task={task}
          projectName={clientName}
          canRename={isWorkspaceAdmin}
          onClose={() => onClose?.()}
          onRenamed={(next) => setTask(next)}
          onOpenChat={onOpenChat}
          onVersionHistory={() => setSidebarTab("versions")}
          thumbnail={thumbnail}
          version={versionBadge}
          status={
            <>
              {decisionButtons}
              <TaskStageSelect task={task} canEdit={isWorkspaceAdmin} turn={turn} onChanged={() => void loadTask()} />
            </>
          }
          rightActions={shareButton}
        />
      )}
      {/* The same band as the video task view's strip (video-review-view), so both kinds read alike. */}
      {overlay && strip && <div className="shrink-0 border-b border-border bg-background px-3 py-2">{strip}</div>}
      {!overlay && (
        <div className="flex flex-col gap-2">
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
            <Link href="/dashboard/tasks" className="hover:text-foreground">
              Global View
            </Link>
            {task.clientId != null && clientName && (
              <>
                <span aria-hidden="true">/</span>
                <Link href={withFolderScope(`/dashboard/projects/${task.clientId}`, task.workspaceId)} className="truncate hover:text-foreground">
                  {clientName}
                </Link>
              </>
            )}
            <span aria-hidden="true">/</span>
            <span className="text-foreground">Review</span>
          </nav>

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="flex items-center gap-2 truncate font-heading text-2xl font-semibold text-foreground">
                <FileText className="size-5 shrink-0 text-muted-foreground" />
                {task.title}
                {versionBadge}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="sr-only">Status: </span>
                <StatusChip status={status} turn={turn} />
                <TaskOverdueBadge overdue={task.overdue} status={status} focusable />
                <TaskResponsibility
                  task={task}
                  projectName={clientName}
                  members={members}
                  membersLoading={membersLoading}
                  membersReady={!!profile?.id && !!workspaceId && !membersLoading && !membersError}
                  currentUser={currentUser}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Spec v2 §10: Start — the overlay has it in TaskViewHeader. Documents submit with the button below. */}
              {/* Its own copy of the viewer: the shared one also feeds the next-step helpers above, and React Compiler
                  can't keep `loadTask`'s memoization when the two alias (react-hooks/preserve-manual-memoization). */}
              <TaskGuidedActions
                task={task}
                viewer={{ userId: viewer.userId, isAdmin: viewer.isAdmin }}
                onChanged={setTask}
              />
              {decisionButtons}
              {shareButton}
            </div>
          </div>

          {showsPendingPayNote(task, viewer) && (
            <p role="note" className="flex items-start gap-2 text-xs text-muted-foreground">
              <Info className="mt-px size-3.5 shrink-0 text-destructive" aria-hidden="true" />
              Overdue tasks aren&apos;t counted in pending pay until a manager moves them back into the flow.
            </p>
          )}
          {strip}
        </div>
      )}

      <div
        className={cn(
          "flex min-h-0 flex-col lg:flex-row",
          overlay ? "flex-1" : "overflow-hidden rounded-2xl border border-border lg:h-[calc(100dvh-14rem)]"
        )}
      >
        {documentColumn}
        {panel}
      </div>

      {/* PLAN WP2.A — the document's Confirm fix done (TaskServiceImpl.confirmDocumentFix): it resolves every open root
          comment of the task, whatever version it was left on, and leaves suggested edits open
          (resolveOpenDocumentNotes); the move freezes the draft first (moveTo → freeze). Documents have no trash and the
          fix is the draft itself, so there is no "upload first" check here. */}
      <ConfirmFixDialog
        open={confirmFixOpen && canMarkFixed}
        onOpenChange={setConfirmFixOpen}
        actionLabel="Changes made — review again"
        taskTitle={task.title}
        targetStatus={TASK_STATUS_LABELS[REVIEW_A4]}
        countsLabel="Open comments"
        itemNoun="comments"
        counts={fixCounts}
        counting={!commentsKnown && !commentsError}
        incomplete={!!commentsError}
        notes={[
          "If the draft changed, it's saved as the next version first.",
          ...(openSuggestions ? ["Suggested edits stay open."] : []),
        ]}
        onConfirm={() =>
          moveTo("fixed", true, async (version) => {
            await confirmDocumentFixDone(taskId, version)
            // The server resolved them: show it now rather than at the next refresh.
            await loadComments()
          })
        }
      />
    </div>
  )
}

function Person({ name }: { name: string }) {
  return (
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
      {getInitials(name)}
    </span>
  )
}

const STATUS_LABEL: Record<DocumentCommentResponse["status"], string> = {
  OPEN: "Open",
  RESOLVED: "Resolved",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
}

function NoteCard({
  note,
  replies,
  active,
  lost,
  busy,
  canApply,
  viewing,
  onFocus,
  onOpenVersion,
  onReply,
  onStatus,
  onAccept,
  onDelete,
}: {
  note: DocumentCommentResponse
  replies: DocumentCommentResponse[]
  active: boolean
  lost: boolean
  busy: boolean
  canApply: boolean
  viewing: Viewing
  onFocus: () => void
  onOpenVersion: (n: number) => void
  onReply: () => void
  onStatus: (s: DocumentCommentResponse["status"]) => void
  onAccept: () => void
  onDelete: (c: DocumentCommentResponse) => void
}) {
  const isSuggestion = note.kind === "SUGGESTION"
  const author = note.author?.name ?? "Former member"
  const where = note.revision === 0 ? "Draft" : `V${note.revision}`
  const resolved = note.status !== "OPEN"
  return (
    <li
      className={cn(
        "flex flex-col gap-2 rounded-xl border bg-card p-3 text-sm transition-colors",
        active ? "border-primary/70 ring-1 ring-primary/30" : "border-border hover:border-foreground/20"
      )}
    >
      <div className="flex items-start gap-2.5">
        <button type="button" className="flex min-w-0 flex-1 items-start gap-2.5 text-left" onClick={onFocus}>
          <Person name={author} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className={cn("truncate text-sm font-semibold", resolved && "text-muted-foreground")}>{author}</span>
            <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              {when(note.createdAt)}
              <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-xs font-semibold text-primary-ink">{where}</span>
              {isSuggestion && <span>Suggested edit</span>}
              {resolved && (
                <span>
                  · {STATUS_LABEL[note.status]}
                  {note.resolvedBy ? ` by ${note.resolvedBy.name}` : ""}
                </span>
              )}
            </span>
          </span>
        </button>
        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            title="Reply"
            aria-label="Reply"
            onClick={onReply}
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <MessageCircle className="size-3.5" />
          </button>
          {note.canDelete && (
            <button
              type="button"
              aria-label="Delete"
              title="Delete"
              disabled={busy}
              className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
              onClick={() => onDelete(note)}
            >
              <Trash2 className="size-3.5" />
            </button>
          )}
          {note.canResolve && (
            <button
              type="button"
              disabled={busy}
              title={note.status === "OPEN" ? "Mark as resolved" : "Reopen"}
              aria-label={note.status === "OPEN" ? "Mark as resolved" : "Reopen"}
              aria-pressed={resolved}
              onClick={() => onStatus(note.status === "OPEN" ? "RESOLVED" : "OPEN")}
              className={cn(
                "ml-0.5 inline-flex size-7 items-center justify-center rounded-md border transition-colors disabled:opacity-50",
                resolved
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-400"
                  : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground"
              )}
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
            </button>
          )}
        </div>
      </div>

      {note.quote && (
        <span
          className={cn(
            "rounded-md border-l-2 border-primary/50 bg-muted px-2 py-1 text-xs",
            isSuggestion && "line-through decoration-muted-foreground/60"
          )}
        >
          {note.quote}
        </span>
      )}
      {isSuggestion && (
        <span className="flex items-start gap-1.5 rounded-md border border-dashed border-border px-2 py-1 text-xs">
          <PencilLine className="mt-0.5 size-3 shrink-0 text-muted-foreground" />
          {note.suggestion ? note.suggestion : <em className="text-muted-foreground">Delete these words</em>}
        </span>
      )}
      {lost && note.quote && note.status === "OPEN" && (
        <span className="text-xs text-muted-foreground">
          These words aren&apos;t in the text on screen.
          {note.revision > 0 && viewing !== note.revision && (
            <>
              {" "}
              <button type="button" className="underline" onClick={() => onOpenVersion(note.revision)}>
                Open Version {note.revision}
              </button>
            </>
          )}
        </span>
      )}
      {note.body && (
        <p className={cn("text-sm break-words whitespace-pre-wrap", resolved ? "text-muted-foreground" : "text-foreground")}>
          {note.body}
        </p>
      )}

      {note.canDecide && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Button size="xs" variant="outline" disabled={busy || !canApply || lost} onClick={onAccept}>
            Accept
          </Button>
          <Button size="xs" variant="outline" disabled={busy} onClick={() => onStatus("REJECTED")}>
            Reject
          </Button>
          {/* Why Accept is off, as text (a lost quote already says so above). */}
          {viewing !== "draft" && <span className="text-muted-foreground">Open the current draft to apply it.</span>}
        </div>
      )}

      {replies.length > 0 && (
        <ol className="ml-3 flex flex-col gap-2 border-l border-border pl-3">
          {replies.map((r) => (
            <li key={r.id} className="flex flex-col gap-0.5 text-xs">
              <span className="flex items-center gap-1.5">
                <Person name={r.author?.name ?? "Former member"} />
                <span className="font-semibold text-foreground">{r.author?.name ?? "Former member"}</span>
                <span className="text-muted-foreground">{when(r.createdAt)}</span>
                {r.canDelete && (
                  <button
                    type="button"
                    aria-label="Delete reply"
                    className="ml-auto text-muted-foreground hover:text-destructive"
                    onClick={() => onDelete(r)}
                  >
                    <Trash2 className="size-3" />
                  </button>
                )}
              </span>
              <span className="pl-7 text-sm whitespace-pre-wrap text-foreground">{r.body}</span>
            </li>
          ))}
        </ol>
      )}
    </li>
  )
}
