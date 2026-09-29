"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Check, CornerDownRight, FileText, Loader2, PencilLine, Quote, Trash2, Upload, X } from "lucide-react"

import {
  ApiError,
  addDocumentComment,
  createDocumentVersion,
  deleteDocumentComment,
  getDocumentComments,
  getDocumentVersion,
  getDocumentVersions,
  getTask,
  setDocumentCommentStatus,
  updateTaskStatus,
} from "@/lib/api"
import type {
  DocumentCommentResponse,
  DocumentRevisionResponse,
  TaskDocumentResponse,
  TaskResponse,
} from "@/lib/api"
import { cn, getInitials } from "@/lib/utils"
import { REVIEW_PIPELINE_STATUSES, TASK_STATUS_LABELS, TASK_STATUS_STYLES, TERMINAL_STATUSES, isKnownTaskStatus } from "@/lib/constants/task"
import { canManageWorkspace } from "@/lib/access"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useClientTree } from "@/lib/hooks/use-client-tree"
import { usePolling } from "@/lib/hooks/use-polling"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import { sanitizeDocumentHtml } from "@/lib/sanitize-html"
import { clearHighlight, locateQuote, paintHighlight, quoteFromRange } from "@/lib/text-anchor"
import type { TextQuote } from "@/lib/text-anchor"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { toast } from "@/components/ui/toast"
import { WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import TaskDocumentEditor from "@/components/dashboard/task-document-editor"
import type { DocumentEditorHandle } from "@/components/dashboard/task-document-editor"
import ReviewInstructions from "@/components/dashboard/review/review-instructions"
import TaskViewHeader from "@/components/dashboard/task-view/task-view-header"

const REVIEW_A2 = "Đã nộp video (nội bộ)" // submitted for internal review
const REVIEW_A3 = "Đang sửa feedback (nội bộ)" // reviewer asked for changes
const REVIEW_A4 = "Đã sửa feedback (nội bộ)" // writer says the changes are made
const COMPLETED = "Hoàn tất"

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

function errorMessage(err: unknown, fallback: string) {
  return err instanceof ApiError ? err.message : fallback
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
  onOpenDetails,
}: {
  taskId: string
  initialTask: TaskResponse
  /** "overlay" is the full-screen task view opened from a list (`?task=`), with its own top bar. */
  variant?: "page" | "overlay"
  onClose?: () => void
  onOpenDetails?: () => void
}) {
  const overlay = variant === "overlay"
  const { profile, workspaceId, workspaceRole, loading: workspaceLoading, error: workspaceError, reload: reloadWorkspace } =
    useActiveWorkspace()
  const isWorkspaceAdmin = canManageWorkspace(workspaceRole)
  const { members } = useWorkspaceMembers(profile?.id ?? null, workspaceId)
  const { byId: clientsById } = useClientTree()

  const [task, setTask] = useState<TaskResponse>(initialTask)
  const [doc, setDoc] = useState<TaskDocumentResponse | null>(null)
  const canEdit = doc?.canEdit ?? false

  const [versions, setVersions] = useState<DocumentRevisionResponse[]>([])
  // During review a reviewer reads the frozen version; otherwise the live draft.
  const [viewing, setViewing] = useState<Viewing>("draft")
  const [viewChosen, setViewChosen] = useState(false)
  const [snapshot, setSnapshot] = useState<{ number: number; html: string } | null>(null)

  const [comments, setComments] = useState<DocumentCommentResponse[]>([])
  const [commentsError, setCommentsError] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>("all")
  const [sidebarTab, setSidebarTab] = useState<"comments" | "instructions">("comments")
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
    return data
  }, [taskId])

  const loadComments = useCallback(async () => {
    try {
      const { data } = await getDocumentComments(taskId)
      setComments(data)
      setCommentsError(null)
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
        // No versions list — the draft still reads and edits.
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
      setActionError(err instanceof ApiError || err instanceof Error ? err.message : "Something went wrong.")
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

  function moveTo(key: string, status: string, freezeFirst: boolean) {
    void runAction(key, async () => {
      let shown: number | null = null
      if (freezeFirst) {
        const created = await freeze()
        shown = created?.number ?? versions[0]?.number ?? null
      }
      const fresh = await getTask(taskId)
      await updateTaskStatus(taskId, { status, version: fresh.data.version })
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
  const inPipeline = (REVIEW_PIPELINE_STATUSES as string[]).includes(status)
  const terminal = (TERMINAL_STATUSES as string[]).includes(status)
  const canSubmit = canEdit && !inPipeline && !terminal
  const canRequestChanges = isWorkspaceAdmin && (status === REVIEW_A2 || status === REVIEW_A4)
  const canMarkFixed = canEdit && status === REVIEW_A3
  const canApprove = isWorkspaceAdmin && (status === REVIEW_A2 || status === REVIEW_A4)
  const hasDecision = canSubmit || canRequestChanges || canMarkFixed || canApprove

  const clientName = task.clientId != null ? clientsById.get(task.clientId)?.name ?? null : null
  const assignee = task.assigneeId ? members.find((m) => m.userId === task.assigneeId) : undefined

  const topLevel = comments.filter((c) => !c.parentId)
  const repliesOf = (id: string) => comments.filter((c) => c.parentId === id)
  const openCount = topLevel.filter((c) => c.status === "OPEN").length
  const shown = topLevel.filter((c) =>
    filter === "all" ? true : filter === "open" ? c.status === "OPEN" : c.status !== "OPEN"
  )
  const suggesting = !replyTo && mode === "suggest"
  const canPost = replyTo
    ? body.trim().length > 0
    : suggesting
      ? !!pendingQuote && suggestion !== pendingQuote.quote
      : body.trim().length > 0

  const versionPicker = (
    <select
      aria-label="Version"
      value={viewing === "draft" ? "draft" : String(viewing)}
      onChange={(e) => {
        const v = e.target.value
        setViewing(v === "draft" ? "draft" : Number(v))
        setViewChosen(true)
        setPendingQuote(null)
      }}
      className={cn("rounded-lg border border-border bg-background px-2", overlay ? "h-7 text-xs" : "h-8 text-sm")}
    >
      <option value="draft">{canEdit ? "Current draft (editing)" : "Current draft"}</option>
      {versions.map((v) => (
        <option key={v.number} value={v.number}>
          Version {v.number} · {when(v.createdAt)}
        </option>
      ))}
    </select>
  )
  const newVersionButton = canEdit ? (
    <Button
      size="sm"
      variant={overlay ? "outline" : "default"}
      className="gap-1.5"
      disabled={actionLoading !== null}
      onClick={newVersion}
    >
      {actionLoading === "version" ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
      New version
    </Button>
  ) : null
  const statusPill = (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium",
        isKnownTaskStatus(status) ? TASK_STATUS_STYLES[status] : "bg-muted text-muted-foreground"
      )}
    >
      {isKnownTaskStatus(status) ? TASK_STATUS_LABELS[status] : status}
    </span>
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
          onOpenDetails={onOpenDetails}
          version={versionPicker}
          leftActions={newVersionButton}
          status={statusPill}
        />
      )}
      <div className={cn("flex flex-col gap-3", overlay && "min-h-0 flex-1 overflow-y-auto p-4")}>
      {!overlay && (
      <div className="flex flex-col gap-2">
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
          <Link href="/dashboard/tasks" className="hover:text-foreground">
            Task Board
          </Link>
          {task.clientId != null && clientName && (
            <>
              <span aria-hidden="true">/</span>
              <Link href={`/dashboard/projects/${task.clientId}`} className="truncate hover:text-foreground">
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
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span
                className={cn(
                  "inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium",
                  isKnownTaskStatus(status) ? TASK_STATUS_STYLES[status] : "bg-muted text-muted-foreground"
                )}
              >
                {isKnownTaskStatus(status) ? TASK_STATUS_LABELS[status] : status}
              </span>
              <span>
                {[clientName, assignee ? `Assigned to ${memberDisplayName(assignee)}` : task.assigneeId ? null : "Unassigned"]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {versionPicker}
            {newVersionButton}
          </div>
        </div>
      </div>
      )}

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <section aria-label="Document" className="rounded-2xl border border-border bg-muted/40 p-3">
            {viewing === "draft" ? (
              <div className="rounded-xl bg-card p-4 shadow-xs">
                <TaskDocumentEditor
                  taskId={taskId}
                  bare
                  surfaceRef={surfaceRef}
                  handleRef={editorHandle}
                  onLoaded={setDoc}
                />
              </div>
            ) : (
              <div className="flex flex-col gap-2 rounded-xl bg-card p-5 shadow-xs">
                <p className="text-xs text-muted-foreground">
                  Version {viewing} — frozen text. Select words to comment on them.
                  {canEdit && (
                    <>
                      {" "}
                      <button type="button" className="underline" onClick={() => setViewing("draft")}>
                        Edit the current draft
                      </button>
                    </>
                  )}
                </p>
                {snapshot?.number === viewing ? (
                  <div
                    ref={snapshotRef}
                    className="rich-text text-sm text-foreground [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
                    dangerouslySetInnerHTML={{ __html: snapshot.html }}
                  />
                ) : (
                  <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Loader2 className="size-3.5 animate-spin" />
                    Loading version…
                  </p>
                )}
              </div>
            )}
          </section>

          {(hasDecision || actionError) && (
            <section aria-label="Review decision" className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Internal review decision</h2>
                <span className="text-xs text-muted-foreground">
                  {canApprove
                    ? "Documents aren't shown on the client portal — approving completes the task for the team."
                    : "Resolving comments doesn't approve the document."}
                </span>
              </div>
              {actionError && <FormAlert variant="error">{actionError}</FormAlert>}
              <div className="flex flex-wrap items-center gap-2">
                {canSubmit && (
                  <Button size="sm" disabled={actionLoading !== null} onClick={() => moveTo("submit", REVIEW_A2, true)}>
                    {actionLoading === "submit" && <Loader2 className="size-3.5 animate-spin" />}
                    Submit for review
                  </Button>
                )}
                {canRequestChanges && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={actionLoading !== null}
                    onClick={() => moveTo("changes", REVIEW_A3, false)}
                  >
                    {actionLoading === "changes" && <Loader2 className="size-3.5 animate-spin" />}
                    Request changes
                  </Button>
                )}
                {canMarkFixed && (
                  <Button variant="outline" size="sm" disabled={actionLoading !== null} onClick={() => moveTo("fixed", REVIEW_A4, true)}>
                    {actionLoading === "fixed" && <Loader2 className="size-3.5 animate-spin" />}
                    Changes made — review again
                  </Button>
                )}
                {canApprove && (
                  <Button size="sm" className="gap-1.5" disabled={actionLoading !== null} onClick={() => moveTo("approve", COMPLETED, false)}>
                    {actionLoading === "approve" ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                    Approve
                  </Button>
                )}
              </div>
            </section>
          )}
        </div>

        <aside className="flex w-full shrink-0 flex-col rounded-2xl border border-border bg-card lg:sticky lg:top-3 lg:max-h-[calc(100vh-7rem)] lg:w-[360px]">
          <div className="flex items-center gap-1 border-b border-border px-2 pt-2" role="tablist" aria-label="Review panel">
            {(
              [
                ["comments", "Comments"],
                ["instructions", "Instructions"],
              ] as const
            ).map(([tab, label]) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={sidebarTab === tab}
                onClick={() => setSidebarTab(tab)}
                className={cn(
                  "-mb-px border-b-2 px-2.5 pb-2 text-sm font-medium transition-colors",
                  sidebarTab === tab ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
            <span
              role="tab"
              aria-selected={false}
              aria-disabled="true"
              title="A document has no transcript — its text is the script"
              className="-mb-px ml-auto cursor-not-allowed border-b-2 border-transparent px-2.5 pb-2 text-sm text-muted-foreground/60"
            >
              Transcript
            </span>
          </div>

          {sidebarTab === "instructions" ? (
            <div className="flex-1 overflow-y-auto">
              <ReviewInstructions task={task} canEdit={isWorkspaceAdmin} onTaskSaved={setTask} />
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1 border-b border-border px-3 py-2" role="group" aria-label="Filter comments">
                {(
                  [
                    ["all", "All", topLevel.length],
                    ["open", "Open", openCount],
                    ["resolved", "Resolved", topLevel.length - openCount],
                  ] as const
                ).map(([key, label, count]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={filter === key}
                    onClick={() => setFilter(key)}
                    className={cn(
                      "rounded-md px-2 py-1 text-xs",
                      filter === key ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {label} {count}
                  </button>
                ))}
              </div>

              <ol className="flex min-h-40 flex-1 flex-col gap-1 overflow-y-auto p-2">
                {commentsError && <li className="p-2 text-xs text-destructive">{commentsError}</li>}
                {shown.length === 0 && !commentsError && (
                  <li className="p-3 text-center text-xs text-muted-foreground">
                    {topLevel.length === 0 ? "Select words in the document to comment on them." : "Nothing here."}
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
                    <div className="flex items-center gap-1" role="group" aria-label="Kind of note">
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
                            "rounded-md px-2 py-1 text-xs",
                            mode === key ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {label}
                        </button>
                      ))}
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
                      <p className="text-xs text-muted-foreground">
                        {mode === "suggest"
                          ? "Select the words to replace in the document."
                          : "Select words to anchor the comment, or comment on the whole document."}
                      </p>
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
                          : "Add a comment…"
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault()
                      void submitComment()
                    }
                  }}
                  className="w-full resize-none rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground">
                    {viewing === "draft" ? "On the current draft" : `On Version ${viewing}`}
                    {!viewChosen && viewing !== "draft" ? " (under review)" : ""}
                  </span>
                  <Button type="submit" size="sm" disabled={!canPost || posting}>
                    {posting && <Loader2 className="size-3.5 animate-spin" />}
                    {replyTo ? "Reply" : suggesting ? "Suggest" : "Send"}
                  </Button>
                </div>
              </form>
            </>
          )}
        </aside>
      </div>
      </div>
    </div>
  )
}

function Person({ name }: { name: string }) {
  return (
    <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold">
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
  const where = note.revision === 0 ? "Draft" : `Version ${note.revision}`
  return (
    <li
      className={cn(
        "flex flex-col gap-1.5 rounded-lg border p-2.5 text-sm",
        active ? "border-primary bg-primary/5" : "border-transparent hover:bg-muted/50",
        note.status !== "OPEN" && "opacity-70"
      )}
    >
      <button type="button" className="flex items-start gap-2 text-left" onClick={onFocus}>
        <Person name={author} />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-1.5 text-xs">
            <span className="font-medium text-foreground">{author}</span>
            <span className="text-muted-foreground">{when(note.createdAt)}</span>
          </span>
          <span className="text-[11px] text-muted-foreground">
            {isSuggestion ? "Suggested edit" : "Comment"} · {where}
            {note.status !== "OPEN" && ` · ${STATUS_LABEL[note.status]}${note.resolvedBy ? ` by ${note.resolvedBy.name}` : ""}`}
          </span>
        </span>
      </button>

      {note.quote && (
        <span className={cn("rounded-md bg-muted px-2 py-1 text-xs", isSuggestion && "line-through decoration-muted-foreground/60")}>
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
        <span className="text-[11px] text-muted-foreground">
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
      {note.body && <p className="whitespace-pre-wrap text-sm text-foreground">{note.body}</p>}

      {replies.length > 0 && (
        <ol className="ml-3 flex flex-col gap-1.5 border-l border-border pl-2.5">
          {replies.map((r) => (
            <li key={r.id} className="flex flex-col gap-0.5 text-xs">
              <span className="flex items-center gap-1.5">
                <span className="font-medium text-foreground">{r.author?.name ?? "Former member"}</span>
                <span className="text-muted-foreground">{when(r.createdAt)}</span>
                {r.canDelete && (
                  <button type="button" aria-label="Delete reply" className="ml-auto text-muted-foreground hover:text-destructive" onClick={() => onDelete(r)}>
                    <Trash2 className="size-3" />
                  </button>
                )}
              </span>
              <span className="whitespace-pre-wrap text-sm text-foreground">{r.body}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button type="button" className="text-muted-foreground hover:text-foreground" onClick={onReply}>
          Reply
        </button>
        {note.canResolve && (
          <button
            type="button"
            disabled={busy}
            className="text-muted-foreground hover:text-foreground"
            onClick={() => onStatus(note.status === "OPEN" ? "RESOLVED" : "OPEN")}
          >
            {note.status === "OPEN" ? "Resolve" : "Reopen"}
          </button>
        )}
        {note.canDecide && (
          <>
            <button
              type="button"
              disabled={busy || !canApply || lost}
              title={!canApply ? "Open the current draft to apply it" : lost ? "The quoted words have changed" : undefined}
              className="font-medium text-foreground hover:underline disabled:opacity-50 disabled:no-underline"
              onClick={onAccept}
            >
              Accept
            </button>
            <button type="button" disabled={busy} className="text-muted-foreground hover:text-foreground" onClick={() => onStatus("REJECTED")}>
              Reject
            </button>
          </>
        )}
        {note.canDelete && (
          <button
            type="button"
            aria-label="Delete"
            disabled={busy}
            className="ml-auto text-muted-foreground hover:text-destructive"
            onClick={() => onDelete(note)}
          >
            <Trash2 className="size-3.5" />
          </button>
        )}
        {busy && <Loader2 className="size-3 animate-spin text-muted-foreground" />}
      </div>
    </li>
  )
}
