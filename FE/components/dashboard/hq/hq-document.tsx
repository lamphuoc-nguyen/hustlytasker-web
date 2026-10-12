"use client"

import { useEffect, useEffectEvent, useState } from "react"
import { Bell, Loader2 } from "lucide-react"

import { ApiError, HQ_DOCUMENT_CONFLICT, announceHqItem, getHqItem, saveHqDocument } from "@/lib/api"
import type { HqItemDetail } from "@/lib/api"
import { sanitizeDocumentHtml } from "@/lib/sanitize-html"
import { Button } from "@/components/ui/button"
import { toast } from "@/components/ui/toast"
import NotesEditor from "@/components/dashboard/create-task/notes-editor"
import { hqErrorMessage } from "@/components/dashboard/hq/hq-dialogs"

/** Pause after the last keystroke before saving. */
const AUTOSAVE_DELAY_MS = 1500

/** Ready-made structures for an internal document. */
const DOCUMENT_TEMPLATES = [
  {
    label: "Checklist",
    html: '<h2>Before sending a video for review</h2><ul data-checklist="true"><li>Use the correct brand fonts and colors.</li><li>Check captions, spelling and safe areas.</li><li>Verify audio levels and export settings.</li></ul>',
  },
  {
    label: "SOP",
    html: "<h2>Purpose</h2><p></p><h2>Steps</h2><ol><li></li></ol><h2>Owner</h2><p></p>",
  },
]

const cleaned = (html: string | null) => sanitizeDocumentHtml(html ?? "")

/** True when the HTML has no visible text (an emptied editor still leaves `<br>`/`<div>` behind). */
function isBlank(html: string) {
  return html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() === ""
}

function savedLabel(savedAt: number, now: number) {
  const minutes = Math.floor((now - savedAt) / 60_000)
  if (minutes < 1) return "Saved just now"
  if (minutes < 60) return `Saved ${minutes} min ago`
  return `Saved at ${new Date(savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
}

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; at: number }
  | { kind: "error"; message: string }
  /** Someone else saved meanwhile — `theirs` is the item as it is now. */
  | { kind: "conflict"; theirs: HqItemDetail }

/**
 * An HQ item's document: rich text with checklists, saved on its own a moment after typing stops — and saving tells
 * nobody. "Notify team" is the separate, deliberate step that does, and the footer says when there are changes the
 * team hasn't been told about. Two people saving over each other is caught (compare-and-set), never merged silently.
 */
export default function HqDocument({
  profileId,
  detail,
  onDetailChange,
}: {
  profileId: string
  detail: HqItemDetail
  /**
   * Updates the page's copy (version, unannounced state). An updater, not a value: a save finishes after an await, and
   * the page may have changed meanwhile (a rename, a new comment) — rebuilding from `detail` would undo that.
   */
  onDetailChange: (update: (prev: HqItemDetail) => HqItemDetail) => void
}) {
  const serverHtml = cleaned(detail.document)
  // `base` is the saved HTML the draft started from; draft !== base means unsaved edits.
  const [base, setBase] = useState(serverHtml)
  const [draft, setDraft] = useState(serverHtml)
  const [version, setVersion] = useState(detail.documentVersion)
  const [state, setState] = useState<SaveState>(
    detail.documentUpdatedAt ? { kind: "saved", at: new Date(detail.documentUpdatedAt).getTime() } : { kind: "idle" }
  )
  const [announcing, setAnnouncing] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const dirty = draft !== base

  /** Takes the server's document fields into the page's copy — only those; the rest of the page may be newer. */
  function adoptServerDocument(latest: HqItemDetail) {
    onDetailChange((prev) => ({
      ...prev,
      document: latest.document,
      documentVersion: latest.documentVersion,
      documentUpdatedAt: latest.documentUpdatedAt,
      documentUpdatedBy: latest.documentUpdatedBy,
      unannounced: latest.unannounced,
    }))
  }

  async function write(baseVersion: number) {
    const html = isBlank(draft) ? "" : draft
    setState({ kind: "saving" })
    try {
      const { data } = await saveHqDocument(profileId, detail.item.id, html, baseVersion)
      setBase(draft)
      setVersion(data.documentVersion)
      setState({ kind: "saved", at: Date.now() })
      onDetailChange((prev) => ({
        ...prev,
        document: html,
        documentVersion: data.documentVersion,
        documentUpdatedAt: data.documentUpdatedAt,
        unannounced: data.unannounced,
      }))
    } catch (err) {
      if (err instanceof ApiError && err.code === HQ_DOCUMENT_CONFLICT) {
        try {
          const { data: latest } = await getHqItem(profileId, detail.item.id)
          if (cleaned(latest.document) === cleaned(html)) {
            // The newer version already holds exactly this text — usually our own earlier save that landed
            // meanwhile (a save on leaving the page, a blur racing the autosave). Nothing to resolve.
            setBase(draft)
            setVersion(latest.documentVersion)
            setState({ kind: "saved", at: Date.now() })
            adoptServerDocument(latest)
          } else {
            setState({ kind: "conflict", theirs: latest })
          }
          return
        } catch {
          // Fall through to the plain error.
        }
      }
      setState({ kind: "error", message: hqErrorMessage(err, "Couldn't save the document.") })
    }
  }

  async function save() {
    if (!dirty || state.kind === "saving" || state.kind === "conflict") return
    await write(version)
  }

  // The effects reach `save` through an Effect Event, so they always see the latest draft and version.
  const autosave = useEffectEvent(() => {
    void save()
  })

  useEffect(() => {
    if (!dirty || state.kind === "saving" || state.kind === "conflict") return
    const timer = setTimeout(autosave, AUTOSAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [draft, dirty, state.kind])

  // Leaving the page with unsaved edits saves them on the way out.
  useEffect(() => () => autosave(), [])

  // Keeps "Saved 3 min ago" honest.
  useEffect(() => {
    if (state.kind !== "saved") return
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [state.kind])

  async function announce() {
    setAnnouncing(true)
    try {
      const { data } = await announceHqItem(profileId, detail.item.id)
      onDetailChange((prev) => ({ ...prev, announcedAt: data.announcedAt, unannounced: false }))
      toast.add({
        type: "success",
        title: "Team notified",
        description:
          data.notified === 0
            ? "Nobody else is on this item yet — assign someone or let them comment to include them."
            : `${data.notified} ${data.notified === 1 ? "person was" : "people were"} told about the changes.`,
      })
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't notify the team", description: hqErrorMessage(err, "Please try again.") })
    } finally {
      setAnnouncing(false)
    }
  }

  const status =
    state.kind === "saving"
      ? "Saving…"
      : dirty
        ? "Unsaved changes"
        : state.kind === "saved"
          ? savedLabel(state.at, now)
          : state.kind === "error"
            ? null
            : "Nothing written yet"

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <NotesEditor
        value={draft}
        onChange={(html) => {
          setDraft(html)
          if (state.kind === "error") setState({ kind: "idle" })
        }}
        onBlur={() => dirty && void save()}
        sanitize={sanitizeDocumentHtml}
        checklist
        templates={DOCUMENT_TEMPLATES}
        placeholder="Write the SOP, checklist or notes for this item…"
        className="min-h-80 flex-1 [&_[contenteditable]]:min-h-72"
      />

      {state.kind === "conflict" && (
        <div role="alert" className="flex flex-col gap-2 rounded-lg border border-border bg-muted/60 p-2.5 text-xs">
          <span>
            {state.theirs.documentUpdatedBy?.name ?? "Someone"} saved this document while you were editing.
          </span>
          <div className="flex gap-2">
            <Button
              size="xs"
              variant="outline"
              onClick={() => {
                const theirs = cleaned(state.theirs.document)
                setBase(theirs)
                setDraft(theirs)
                setVersion(state.theirs.documentVersion)
                adoptServerDocument(state.theirs)
                setState({ kind: "idle" })
              }}
            >
              Use theirs
            </Button>
            <Button
              size="xs"
              onClick={() => {
                const latest = state.theirs.documentVersion
                setVersion(latest)
                void write(latest)
              }}
            >
              Keep mine
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
          {state.kind === "saving" && <Loader2 className="size-3 animate-spin" />}
          {state.kind === "error" ? <span className="text-destructive">{state.message}</span> : status}
          {detail.unannounced && !dirty && state.kind !== "saving" && <span>· Unannounced changes</span>}
        </p>
        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={!detail.unannounced || dirty || state.kind === "saving" || announcing}
          title={
            !detail.unannounced
              ? "Nothing new to tell the team"
              : dirty
                ? "Waiting for the latest edits to save"
                : "Tell the assignee and everyone on this item what changed"
          }
          onClick={() => void announce()}
        >
          {announcing ? <Loader2 className="size-3.5 animate-spin" /> : <Bell className="size-3.5" />}
          Notify team
        </Button>
      </div>
    </div>
  )
}
