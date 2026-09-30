"use client"

import { useEffect, useEffectEvent, useImperativeHandle, useState } from "react"
import type { RefObject } from "react"
import { FileText, Loader2 } from "lucide-react"

import { ApiError, TASK_DOCUMENT_CONFLICT, getTaskDocument, saveTaskDocument } from "@/lib/api"
import type { TaskDocumentResponse } from "@/lib/api"
import { sanitizeDocumentHtml } from "@/lib/sanitize-html"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import NotesEditor from "@/components/dashboard/create-task/notes-editor"

/** Pause after the last keystroke before saving. */
const AUTOSAVE_DELAY_MS = 1500

/** Ready-made structures for the usual documents. */
const DOCUMENT_TEMPLATES = [
  {
    label: "Script",
    html: "<h2>Hook</h2><p></p><h2>Body</h2><p></p><h2>Call to action</h2><p></p>",
  },
  {
    label: "Brief",
    html: "<h2>Goal</h2><p></p><h2>Audience</h2><p></p><h2>Deliverables</h2><ul><li></li></ul><h2>Tone &amp; references</h2><p></p>",
  },
]

const cleaned = (html: string | null) => sanitizeDocumentHtml(html ?? "")

/** True when the HTML has no visible text (an emptied editor still leaves `<br>`/`<div>` behind). */
function isBlank(html: string) {
  return html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() === ""
}

function savedLabel(savedAt: number, now: number, by: string | undefined) {
  const minutes = Math.floor((now - savedAt) / 60_000)
  const when =
    minutes < 1
      ? "just now"
      : minutes < 60
        ? `${minutes} min ago`
        : `at ${new Date(savedAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
  return by ? `Saved ${when} by ${by}` : `Saved ${when}`
}

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved" }
  | { kind: "error"; message: string }
  /** Someone else saved meanwhile — `theirs` is the document as it is now. */
  | { kind: "conflict"; theirs: TaskDocumentResponse }

/** VX-E04 — what the review page asks of the editor. */
export interface DocumentEditorHandle {
  /** Saves what's in the editor now (skipping the autosave pause). False when the save failed or conflicted. */
  flush: () => Promise<boolean>
}

interface EmbedProps {
  /** Without the "Document" card chrome — the review page frames it itself. */
  bare?: boolean
  /** Wraps the text (editable or read-only), so a reviewer's selection and the comment highlights can find it. */
  surfaceRef?: RefObject<HTMLDivElement | null>
  handleRef?: RefObject<DocumentEditorHandle | null>
  onLoaded?: (doc: TaskDocumentResponse) => void
  /** "page": the full-height document of the task view — toolbar across the top, the text on a centred sheet. */
  layout?: "card" | "page"
}

/**
 * A Document task's text (VX-D26) — loads it, then hands it to the editor keyed by task so a different task starts
 * clean.
 */
export default function TaskDocumentEditor({
  taskId,
  bare,
  surfaceRef,
  handleRef,
  onLoaded,
  layout = "card",
}: { taskId: string } & EmbedProps) {
  const [loaded, setLoaded] = useState<{ taskId: string; doc: TaskDocumentResponse } | null>(null)
  const [loadError, setLoadError] = useState<{ taskId: string; message: string } | null>(null)

  const onLoadedEvent = useEffectEvent((doc: TaskDocumentResponse) => onLoaded?.(doc))

  useEffect(() => {
    let cancelled = false
    getTaskDocument(taskId)
      .then((res) => {
        if (cancelled) return
        setLoaded({ taskId, doc: res.data })
        onLoadedEvent(res.data)
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError({ taskId, message: err instanceof ApiError ? err.message : "Couldn't load the document." })
        }
      })
    return () => {
      cancelled = true
    }
  }, [taskId])

  const doc = loaded?.taskId === taskId ? loaded.doc : null
  const error = loadError?.taskId === taskId ? loadError.message : null

  const body = doc ? (
    <DocumentBody
      key={taskId}
      taskId={taskId}
      initial={doc}
      surfaceRef={surfaceRef}
      handleRef={handleRef}
      layout={layout}
    />
  ) : error ? (
    <p className={cn("text-sm text-destructive", layout === "page" && "p-6")}>{error}</p>
  ) : (
    <p className={cn("flex items-center gap-1.5 text-sm text-muted-foreground", layout === "page" && "p-6")}>
      <Loader2 className="size-3.5 animate-spin" />
      Loading document…
    </p>
  )
  if (bare) return body

  return (
    <section aria-label="Document" className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3">
      <h3 className="flex items-center gap-1.5 text-sm font-semibold">
        <FileText className="size-4 text-muted-foreground" />
        Document
      </h3>
      {body}
    </section>
  )
}

/**
 * Saved on its own a moment after typing stops, against the version it started from — two people saving over each
 * other is caught and shown, never merged silently. People who can't edit (not an admin, not the assignee) read it.
 */
function DocumentBody({
  taskId,
  initial,
  surfaceRef,
  handleRef,
  layout,
}: {
  taskId: string
  initial: TaskDocumentResponse
  surfaceRef?: RefObject<HTMLDivElement | null>
  handleRef?: RefObject<DocumentEditorHandle | null>
  layout: "card" | "page"
}) {
  const page = layout === "page"
  const [base, setBase] = useState(() => cleaned(initial.html))
  const [draft, setDraft] = useState(base)
  const [version, setVersion] = useState(initial.documentVersion)
  const [savedAt, setSavedAt] = useState<number | null>(
    initial.documentUpdatedAt ? new Date(initial.documentUpdatedAt).getTime() : null
  )
  const [savedBy, setSavedBy] = useState(initial.documentUpdatedBy?.name)
  const [state, setState] = useState<SaveState>(initial.documentUpdatedAt ? { kind: "saved" } : { kind: "idle" })
  const [now, setNow] = useState(() => Date.now())
  const dirty = draft !== base

  /** `text` = what to save when it isn't the rendered draft yet (a change made to the editor this very moment). */
  async function write(baseVersion: number, text: string = draft): Promise<boolean> {
    const html = isBlank(text) ? "" : text
    setState({ kind: "saving" })
    try {
      const { data } = await saveTaskDocument(taskId, html, baseVersion)
      setBase(text)
      setVersion(data.documentVersion)
      setSavedAt(Date.now())
      setSavedBy(data.documentUpdatedBy?.name)
      setState({ kind: "saved" })
      return true
    } catch (err) {
      if (err instanceof ApiError && err.code === TASK_DOCUMENT_CONFLICT) {
        try {
          const { data: latest } = await getTaskDocument(taskId)
          setState({ kind: "conflict", theirs: latest })
          return false
        } catch {
          // Fall through to the plain error.
        }
      }
      setState({ kind: "error", message: err instanceof ApiError ? err.message : "Couldn't save the document." })
      return false
    }
  }

  async function save() {
    if (!dirty || state.kind === "saving" || state.kind === "conflict") return
    await write(version)
  }

  // VX-E04: the review page saves on demand (before freezing a version, after applying a suggestion) — from the editor
  // itself, since a change made a moment ago may not have reached `draft` yet.
  useImperativeHandle(handleRef, () => ({
    flush: async () => {
      if (state.kind === "conflict") return false
      const el = surfaceRef?.current?.querySelector<HTMLElement>("[contenteditable]")
      const current = el ? cleaned(el.innerHTML) : draft
      if (current === base) return state.kind !== "error"
      setDraft(current)
      return write(version, current)
    },
  }))

  // The effects reach `save` through an Effect Event, so they always see the latest draft and version.
  const autosave = useEffectEvent(() => {
    void save()
  })

  useEffect(() => {
    if (!dirty || state.kind === "saving" || state.kind === "conflict") return
    const timer = setTimeout(autosave, AUTOSAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [draft, dirty, state.kind])

  // Closing the task with unsaved edits saves them on the way out.
  useEffect(() => () => autosave(), [])

  // Keeps "Saved 3 min ago" honest.
  useEffect(() => {
    if (savedAt === null) return
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [savedAt])

  if (!initial.canEdit && page) {
    // Read-only, on the same sheet the writer sees — so the reviewer's selection and highlights land on the text.
    return (
      <div className="min-h-0 flex-1 overflow-y-auto bg-muted/40 px-3 py-6 sm:px-8 sm:py-10">
        <div className="mx-auto min-h-[70vh] w-full max-w-[816px] rounded-sm bg-card px-6 py-10 shadow-sm ring-1 ring-border sm:px-16 sm:py-14">
          {isBlank(base) ? (
            <p className="text-sm text-muted-foreground">Nothing written yet.</p>
          ) : (
            <div
              ref={surfaceRef}
              className="rich-text text-[15px] leading-relaxed text-foreground [&_h2]:mt-4 [&_h2]:mb-1 [&_h2]:text-xl [&_h2]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
              dangerouslySetInnerHTML={{ __html: base }}
            />
          )}
          {savedAt !== null && <p className="mt-8 text-xs text-muted-foreground">{savedLabel(savedAt, now, savedBy)}</p>}
        </div>
      </div>
    )
  }

  if (!initial.canEdit) {
    return isBlank(base) ? (
      <p className="text-sm text-muted-foreground">Nothing written yet.</p>
    ) : (
      <>
        <div
          ref={surfaceRef}
          className="rich-text max-h-[60vh] overflow-y-auto text-sm text-foreground [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
          dangerouslySetInnerHTML={{ __html: base }}
        />
        {savedAt !== null && <p className="text-xs text-muted-foreground">{savedLabel(savedAt, now, savedBy)}</p>}
      </>
    )
  }

  const status =
    state.kind === "saving"
      ? "Saving…"
      : dirty
        ? "Unsaved changes"
        : savedAt !== null
          ? savedLabel(savedAt, now, savedBy)
          : "Nothing written yet"

  const statusLine = (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
      {state.kind === "saving" && <Loader2 className="size-3 animate-spin" />}
      {state.kind === "error" ? <span className="text-destructive">{state.message}</span> : status}
    </span>
  )

  return (
    <div className={cn("flex flex-col", page ? "relative min-h-0 flex-1" : "gap-2")}>
      <div ref={surfaceRef} className="contents">
      <NotesEditor
        layout={layout}
        toolbarEnd={page ? statusLine : undefined}
        value={draft}
        onChange={(html) => {
          setDraft(html)
          if (state.kind === "error") setState({ kind: "idle" })
        }}
        onBlur={() => dirty && void save()}
        sanitize={sanitizeDocumentHtml}
        checklist
        templates={DOCUMENT_TEMPLATES}
        placeholder="Write the script, brief or copy…"
        className={page ? "min-h-0 flex-1" : "min-h-72 [&_[contenteditable]]:min-h-64"}
      />
      </div>

      {state.kind === "conflict" && (
        <div
          role="alert"
          className={cn(
            "flex flex-col gap-2 border border-border bg-muted/60 p-2.5 text-xs",
            page ? "absolute right-4 bottom-4 z-10 max-w-sm rounded-xl bg-popover shadow-lg" : "rounded-lg"
          )}
        >
          <span>{state.theirs.documentUpdatedBy?.name ?? "Someone"} saved this document while you were editing.</span>
          <div className="flex gap-2">
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                const theirs = cleaned(state.theirs.html)
                setBase(theirs)
                setDraft(theirs)
                setVersion(state.theirs.documentVersion)
                setSavedAt(state.theirs.documentUpdatedAt ? new Date(state.theirs.documentUpdatedAt).getTime() : null)
                setSavedBy(state.theirs.documentUpdatedBy?.name)
                setState({ kind: "idle" })
              }}
            >
              Use theirs
            </Button>
            <Button size="xs" onClick={() => void write(state.theirs.documentVersion)}>
              Keep mine
            </Button>
          </div>
        </div>
      )}

      {!page && statusLine}
    </div>
  )
}
