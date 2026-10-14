"use client"

import { Fragment, useEffect, useEffectEvent, useState } from "react"
import { Loader2 } from "lucide-react"

import { ApiError, getTask, updateTask } from "@/lib/api"
import type { TaskResponse } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { sanitizeNotesHtml } from "@/lib/sanitize-html"
import { Button } from "@/components/ui/button"
import NotesEditor from "@/components/dashboard/create-task/notes-editor"
import TaskManagerField from "@/components/dashboard/task/task-manager-field"
import TaskPeriodField from "@/components/dashboard/task/task-period-field"

const URL_PATTERN = /(https?:\/\/[^\s|]+)/g
/** Pause after the last keystroke before saving. */
const AUTOSAVE_DELAY_MS = 1500
/** Backend TASK_VERSION_CONFLICT — the task changed after this page loaded it. */
const TASK_VERSION_CONFLICT = 1128

/** Starting structures for a single video's instructions — the specifics this cut is checked against. */
const INSTRUCTION_TEMPLATES = [
  {
    label: "Video spec",
    html: "<p><b>Length:</b> </p><p><b>Aspect ratio:</b> 16:9</p><p><b>Deliverables:</b></p><ul><li></li></ul><p><b>Footage:</b> </p>",
  },
  {
    label: "Revision round",
    html: "<p><b>Change:</b></p><ul><li></li></ul><p><b>Keep as is:</b></p><ul><li></li></ul>",
  },
  {
    label: "Captions & CTA",
    html: "<p><b>Captions:</b> </p><p><b>On-screen text:</b> </p><p><b>End card / CTA:</b> </p>",
  },
]

const notesOf = (task: TaskResponse) => sanitizeNotesHtml(task.notesEn || task.notesVi || "")

/** True when the editor's HTML has no visible text (an emptied editor still leaves `<br>`/`<div>` behind). */
function isBlank(html: string) {
  return html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() === ""
}

function savedLabel(savedAt: number, now: number) {
  const minutes = Math.floor((now - savedAt) / 60_000)
  if (minutes < 1) return "Saved just now"
  if (minutes < 60) return `Saved ${minutes} min ago`
  return `Saved at ${new Date(savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
}

/** Free text (the packed "RAW: … | BROLL: …" fields included) with its URLs as links. */
function Linkified({ text }: { text: string }) {
  return (
    <>
      {text.split(URL_PATTERN).map((part, i) =>
        i % 2 === 1 ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">
            {part}
          </a>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        )
      )}
    </>
  )
}

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; at: number }
  | { kind: "error"; message: string }
  /** Someone else saved different instructions meanwhile — `theirs` is their version. */
  | { kind: "conflict"; theirs: TaskResponse }

/**
 * This video's own instructions — the task's notes, not the shared project brief — beside the player, so the editor
 * checks the cut against them without leaving the review. Workspace admins edit in place: formatting toolbar and
 * templates, sanitized on every change, saved on their own a moment after typing stops. Everyone else reads.
 * QA VQ-16: the task's Manager sits above them — admins change it here too.
 */
export default function ReviewInstructions({
  task,
  canEdit,
  canCreatePeriod = false,
  onTaskSaved,
  members,
  currentUserId,
}: {
  task: TaskResponse | null
  canEdit: boolean
  /** The Period field may offer "Create period" (workspace and team admin — `canWritePayroll`). */
  canCreatePeriod?: boolean
  /** The task as the save returned it — the page keeps its copy (and version) current. */
  onTaskSaved: (task: TaskResponse) => void
  /** The workspace roster — names the Manager and lists who can be picked. */
  members: WorkspaceMemberRow[]
  currentUserId?: string | null
}) {
  const serverNotes = task ? notesOf(task) : ""
  // `base` is the server copy the draft started from; draft !== base means unsaved edits.
  const [base, setBase] = useState(serverNotes)
  const [draft, setDraft] = useState(serverNotes)
  const [state, setState] = useState<SaveState>({ kind: "idle" })
  const [now, setNow] = useState(() => Date.now())
  const dirty = draft !== base

  // The task reloaded with different notes (someone else, or the task modal): take them unless mid-edit.
  const [seenNotes, setSeenNotes] = useState(serverNotes)
  if (serverNotes !== seenNotes) {
    setSeenNotes(serverNotes)
    if (!dirty) {
      setBase(serverNotes)
      setDraft(serverNotes)
    }
  }

  // The write itself; `save` below is the guarded entry point (one save at a time, only with edits).
  async function write(current: TaskResponse, version: number) {
    const html = isBlank(draft) ? "" : draft
    setState({ kind: "saving" })
    try {
      // Same write as the task modal: notesEn carries the note, the legacy notesVi is cleared so it can't show through.
      const { data } = await updateTask(current.id, { notesEn: html, notesVi: "", version })
      setBase(draft)
      setState({ kind: "saved", at: Date.now() })
      onTaskSaved(data)
    } catch (err) {
      if (err instanceof ApiError && err.code === TASK_VERSION_CONFLICT) {
        try {
          const { data: latest } = await getTask(current.id)
          if (notesOf(latest) === base) {
            // Another field changed, not the instructions — nothing to reconcile; save on the fresh version.
            onTaskSaved(latest)
            await write(latest, latest.version)
            return
          }
          setState({ kind: "conflict", theirs: latest })
          return
        } catch {
          // Fall through to the plain error.
        }
      }
      setState({ kind: "error", message: err instanceof ApiError ? err.message : "Couldn't save the instructions." })
    }
  }

  async function save(version?: number) {
    if (!task || !dirty || state.kind === "saving") return
    await write(task, version ?? task.version)
  }

  // The effects below reach `save` through an Effect Event, so they always see the latest draft and task.
  const autosave = useEffectEvent(() => {
    if (state.kind !== "conflict") void save()
  })

  // Autosave a moment after the last change.
  useEffect(() => {
    if (!dirty || state.kind === "saving" || state.kind === "conflict") return
    const timer = setTimeout(autosave, AUTOSAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [draft, dirty, state.kind])

  // Leaving the tab with unsaved edits saves them on the way out.
  useEffect(() => () => autosave(), [])

  // Keeps "Saved 3 min ago" honest.
  useEffect(() => {
    if (state.kind !== "saved") return
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [state.kind])

  if (!task) return null
  const links = [
    { label: "References", value: task.references },
    { label: "Resources", value: task.resources },
    { label: "Delivery folder", value: task.fileLink },
    { label: "Collect files", value: task.collectFilesLink },
  ].filter((l) => l.value?.trim())

  return (
    <div className="flex h-full flex-col gap-4 px-4 py-4 text-sm">
      <div className="flex flex-col gap-0.5">
        <h3 className="font-heading text-base font-semibold">Task instructions</h3>
        <p className="text-xs text-muted-foreground">For this video only — the project brief is on the project page.</p>
      </div>

      <TaskManagerField
        task={task}
        members={members}
        canEdit={canEdit}
        currentUserId={currentUserId}
        onTaskSaved={onTaskSaved}
      />

      <TaskPeriodField task={task} canEdit={canEdit} canCreatePeriod={canCreatePeriod} onTaskSaved={onTaskSaved} />

      {canEdit ? (
        <div className="flex min-h-0 flex-1 flex-col gap-2">
          <NotesEditor
            value={draft}
            onChange={(html) => {
              setDraft(html)
              if (state.kind === "error") setState({ kind: "idle" })
            }}
            onBlur={() => dirty && void save()}
            templates={INSTRUCTION_TEMPLATES}
            placeholder="Length, format, footage to use, captions, anything this cut is checked against…"
            className="min-h-64 flex-1"
          />

          {state.kind === "conflict" ? (
            <div role="alert" className="flex flex-col gap-2 rounded-lg border border-border bg-muted/60 p-2.5 text-xs">
              <span>Someone else changed these instructions while you were editing.</span>
              <div className="flex gap-2">
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    const theirs = notesOf(state.theirs)
                    onTaskSaved(state.theirs)
                    setBase(theirs)
                    setDraft(theirs)
                    setState({ kind: "idle" })
                  }}
                >
                  Use theirs
                </Button>
                <Button
                  size="xs"
                  onClick={() => {
                    const latest = state.theirs
                    onTaskSaved(latest)
                    setBase(notesOf(latest))
                    setState({ kind: "idle" })
                    void save(latest.version)
                  }}
                >
                  Keep mine
                </Button>
              </div>
            </div>
          ) : (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
              {state.kind === "saving" ? (
                <>
                  <Loader2 className="size-3 animate-spin" />
                  Saving…
                </>
              ) : state.kind === "error" ? (
                <span className="text-destructive">
                  {state.message}{" "}
                  <button type="button" className="underline underline-offset-2" onClick={() => void save()}>
                    Retry
                  </button>
                </span>
              ) : dirty ? (
                "Unsaved changes"
              ) : state.kind === "saved" ? (
                savedLabel(state.at, now)
              ) : (
                "Changes save automatically"
              )}
            </p>
          )}
        </div>
      ) : serverNotes && !isBlank(serverNotes) ? (
        <div
          className="text-foreground [&_a]:underline [&_h2]:mt-3 [&_h2]:mb-1 [&_h2]:font-heading [&_h2]:text-base [&_h2]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
          dangerouslySetInnerHTML={{ __html: serverNotes }}
        />
      ) : (
        <p className="text-muted-foreground">No instructions on this video yet.</p>
      )}

      {links.map(({ label, value }) => (
        <section key={label} className="flex flex-col gap-1">
          <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{label}</h4>
          <p className="whitespace-pre-wrap text-foreground">
            <Linkified text={value!} />
          </p>
        </section>
      ))}
    </div>
  )
}
