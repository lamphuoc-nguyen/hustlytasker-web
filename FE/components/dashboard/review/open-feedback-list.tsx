"use client"

import { useId } from "react"
import { AlertCircle, CheckCircle2, Loader2, MessageSquare } from "lucide-react"

import { cn } from "@/lib/utils"
import type { ReviewCommentResponse, TaskClientNoteResponse } from "@/lib/api"
import { decodePortalText } from "@/lib/portal-text"
import { isVoiceNote } from "@/lib/review-comment-attachments"
import type { OpenFeedback, OpenFeedbackNote, OpenFeedbackOutput } from "@/lib/hooks/use-open-feedback"
import { Button } from "@/components/ui/button"
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { HelpTip } from "@/components/ui/help-tip"
import { SourceChip, TimecodeChip, VersionChip } from "@/components/dashboard/review/feedback-cue-chips"

/** Where a note is: what a click on it hands to the page, which switches to that version and moment (or page). */
export interface OpenFeedbackTarget {
  assetId: string
  commentId: string
  /** A document note's page; null on video and image notes. */
  page: number | null
}

/**
 * The client's note from the portal's Request changes — task-level, so it has no moment. B2 notes carry the version the
 * portal showed the client and the name the portal link had; the task's own note (a server before V101) has neither.
 */
export interface OpenFeedbackPortalNote {
  /** B2: the stored note's id (a key); absent for the task's own note. */
  id?: string
  body: string
  /** When the client sent it (ISO). */
  at: string
  /** B2: the version the portal card showed; null or absent when it showed no media or the note predates B2. */
  versionNumber?: number | null
  /** That version is the output's current one on this page. */
  current?: boolean
  /** B2: the portal link's client name when the note was written. */
  author?: string | null
}

/**
 * B2 — the stored portal notes as the list shows them, newest first as the API sends them. `head` is the output on
 * screen and its current version: a note on that version reads "V2 · Current". Empty bodies are left out.
 */
export function portalNotesFrom(
  notes: readonly TaskClientNoteResponse[],
  head: { assetId: string; versionId: string | null | undefined } | null
): OpenFeedbackPortalNote[] {
  return notes
    .filter((note) => note.body.trim().length > 0)
    .map((note) => ({
      id: note.id,
      // Saved HTML-escaped like `clientFeedback` (PortalTextSanitizer).
      body: decodePortalText(note.body),
      at: note.createdAt,
      versionNumber: note.versionNumber,
      current: !!head && !!note.versionId && note.assetId === head.assetId && note.versionId === head.versionId,
      author: note.authorLabel,
    }))
}

export interface OpenFeedbackListProps {
  /** The result of `useOpenFeedback` — the page decides when it loads (only while this list is showing). */
  feedback: Pick<OpenFeedback, "outputs" | "loading" | "loaded" | "reload">
  /** The name to print for a note's author: a member's name, or the name a client gave on the review link. */
  authorName: (comment: ReviewCommentResponse) => string
  /** A note was picked: switch to its version, at its moment (`timecodeMs`) or on its page (`target.page`). */
  onSelect: (versionId: string, timecodeMs: number | null, target: OpenFeedbackTarget) => void
  /** The output's name for the meta line, before (or instead of) the name the versions list returns. */
  outputName?: string | null
  /**
   * Opens the task's Chat, where the client's portal messages are (API `ClientCommentServiceImpl.postComment` writes
   * them to the task's comment thread). The page passes it where the task view has a Chat to open and the task belongs
   * to a brand (only a brand's client can write there).
   */
  onOpenChat?: () => void
  /**
   * Unread messages in the task's Chat, team and client together — the count the lists' Chat badge reads
   * (`getCommentUnreadCounts`, which counts every live comment of the task's thread, the portal's included). Shown next
   * to the Chat link when above zero; null or undefined shows none.
   */
  chatUnread?: number | null
  /** The portal note, first in the list. The page passes it only while the request is open and dated. */
  portalNote?: OpenFeedbackPortalNote | null
  /**
   * B2 — every portal note the API stored, newest first (`portalNotesFrom`). Given (even empty), they replace
   * `portalNote`: the current request is the newest of them. Null or absent: not known (a server before V101), and
   * `portalNote` shows as before.
   */
  portalNotes?: readonly OpenFeedbackPortalNote[] | null
  className?: string
}

/** "Oct 3" this year, "Oct 3, 2025" before it — the review thread's date. */
function shortDate(iso: string): string {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ""
  const sameYear = at.getFullYear() === new Date().getFullYear()
  return at.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) })
}

/** What a note without text holds, in the words the review thread uses. */
function bodyText(comment: ReviewCommentResponse): string {
  if (comment.body) return comment.body
  const files = comment.attachments
  if (files.length === 0) return "Drawing"
  if (files.every((f) => isVoiceNote(f.mimeType))) return files.length === 1 ? "Voice note" : "Voice notes"
  return files.length === 1 ? "Image" : "Images"
}

/** The meta line's "<output>": one output by name, several by count. */
function outputPhrase(outputs: readonly OpenFeedbackOutput[], outputName: string | null | undefined): string {
  if (outputs.length > 1) return `these ${outputs.length} outputs`
  return outputName || outputs[0]?.name || "this output"
}

/**
 * Open feedback (AUDIT 6.2, PLAN-REVIEW #2): the open notes from the team and the client on every live version of the
 * task's output, newest version first, each with its version, its source and its moment. A click hands the version
 * and moment to the page. Grouped by output when the task has several.
 *
 * The wording stays true: it lists open notes left in HustlyTasker's review (team + client review link), never says
 * it holds the client's chat messages — those sit in Chat, one visible link away where the task view has a Chat.
 */
export function OpenFeedbackList({
  feedback,
  authorName,
  onSelect,
  outputName,
  onOpenChat,
  chatUnread,
  portalNote,
  portalNotes,
  className,
}: OpenFeedbackListProps) {
  const titleId = useId()
  const unread = typeof chatUnread === "number" && chatUnread > 0 ? chatUnread : 0
  const { outputs, loading, loaded } = feedback
  const grouped = outputs.length > 1
  const noteCount = outputs.reduce((sum, o) => sum + o.versions.reduce((n, v) => n + v.notes.length, 0), 0)
  const hasErrors = outputs.some((o) => o.error !== null || o.versions.some((v) => v.error !== null))
  // B2: every stored portal note when the API sent them; otherwise the task's own note, as before.
  const portal: readonly OpenFeedbackPortalNote[] = portalNotes ?? (portalNote ? [portalNote] : [])
  const empty = loaded && noteCount === 0 && !hasErrors && portal.length === 0

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={loading || undefined}
      data-slot="open-feedback"
      className={cn("flex min-h-0 flex-col gap-3", className)}
    >
      <header className="flex flex-col gap-1">
        <div className="flex items-center gap-1.5">
          {/* tabIndex -1: the page moves focus here when a link elsewhere (the client banner) shows this list. */}
          <h3 id={titleId} tabIndex={-1} className="font-heading text-section outline-none">
            Open feedback
          </h3>
          <HelpTip
            topic="Open feedback"
            content={
              portalNotes
                ? [
                    "Versions in the trash aren't listed.",
                    "Requests the client sent from the portal come first, newest first.",
                  ]
                : "Versions in the trash aren't listed."
            }
          />
        </div>
        <p className="text-meta text-muted-foreground">
          Open notes from your team and client on every version of {outputPhrase(outputs, outputName)}
        </p>
        {onOpenChat && (
          <Button variant="link" size="xs" className="h-auto self-start px-0 py-0.5" onClick={onOpenChat}>
            <MessageSquare aria-hidden="true" />
            Client messages are in Chat
            {/* A counter (11 px is for counters): the Chat's unread messages, team and client — never "client" alone. */}
            {unread > 0 && (
              <span
                data-slot="chat-unread"
                className="ml-0.5 rounded-md bg-muted px-1.5 text-[11px] font-semibold text-foreground tabular-nums"
              >
                <span aria-hidden="true">{unread > 99 ? "99+" : unread} unread</span>
                <span className="sr-only">
                  , {unread} unread {unread === 1 ? "message" : "messages"} in Chat
                </span>
              </span>
            )}
          </Button>
        )}
      </header>

      {loading && !loaded && (
        <p role="status" className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
          Loading…
        </p>
      )}

      {(portal.length > 0 || noteCount > 0 || hasErrors) && (
        <ul aria-label="Open notes" className="flex flex-col gap-1.5">
          {portal.map((note, i) => (
            <PortalNoteItem key={note.id ?? `portal-${i}`} note={note} />
          ))}
          {outputs.map((output) => (
            <OutputGroup
              key={output.assetId}
              output={output}
              grouped={grouped}
              authorName={authorName}
              onSelect={onSelect}
            />
          ))}
        </ul>
      )}

      {hasErrors && !loading && (
        <Button variant="link" size="xs" className="h-auto self-start px-0 py-0.5" onClick={feedback.reload}>
          Try again
        </Button>
      )}

      {/* WP3.D: the design system's Empty for the list's empty state. */}
      {empty && (
        <Empty className="flex-none gap-2 border border-border p-4">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <CheckCircle2 aria-hidden="true" />
            </EmptyMedia>
            <EmptyTitle>No open notes.</EmptyTitle>
          </EmptyHeader>
        </Empty>
      )}
    </section>
  )
}

/**
 * One portal note: who and where it came from ("Client · portal"), the version the portal showed (B2), its date and the
 * portal link's client name, then the text. Not a button: a portal note has no moment to jump to.
 */
function PortalNoteItem({ note }: { note: OpenFeedbackPortalNote }) {
  const date = shortDate(note.at)
  return (
    <li
      data-slot="open-feedback-portal-note"
      data-version={typeof note.versionNumber === "number" ? note.versionNumber : undefined}
      className="flex flex-col gap-1 rounded-lg border border-border bg-card px-2.5 py-2"
    >
      <span className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
        {typeof note.versionNumber === "number" && <VersionChip number={note.versionNumber} current={note.current} />}
        <SourceChip source="client" />
        <span>
          <span aria-hidden="true">· </span>portal
          {date && (
            <>
              {" "}
              <span aria-hidden="true">· </span>
              {date}
            </>
          )}
        </span>
        {note.author && (
          <span className="min-w-0 truncate font-medium">
            {" "}
            <span aria-hidden="true">· </span>
            {note.author}
          </span>
        )}
      </span>
      <span className="text-sm break-words whitespace-pre-wrap text-foreground">{note.body}</span>
    </li>
  )
}

function OutputGroup({
  output,
  grouped,
  authorName,
  onSelect,
}: {
  output: OpenFeedbackOutput
  grouped: boolean
  authorName: OpenFeedbackListProps["authorName"]
  onSelect: OpenFeedbackListProps["onSelect"]
}) {
  const items = output.versions.flatMap((version) => [
    ...(version.error
      ? [
          <li
            key={`${version.versionId}:error`}
            data-slot="open-feedback-error"
            className="flex flex-wrap items-center gap-1.5 px-2.5 py-1 text-sm text-destructive"
          >
            <AlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
            <VersionChip number={version.versionNumber} current={version.current} />
            <span>{version.error}</span>
          </li>,
        ]
      : []),
    ...version.notes.map((note) => (
      <NoteItem key={note.comment.id} note={note} authorName={authorName} onSelect={onSelect} />
    )),
  ])
  const outputError = output.error ? (
    <li
      key={`${output.assetId}:error`}
      data-slot="open-feedback-error"
      className="flex items-center gap-1.5 px-2.5 py-1 text-sm text-destructive"
    >
      <AlertCircle aria-hidden="true" className="size-3.5 shrink-0" />
      <span>{output.error}</span>
    </li>
  ) : null

  if (!grouped) {
    return (
      <>
        {outputError}
        {items}
      </>
    )
  }
  if (items.length === 0 && !outputError) return null
  const name = output.name ?? "Output"
  return (
    <li data-slot="open-feedback-output" className="flex flex-col gap-1.5">
      <h4 className="truncate pt-1 text-xs font-semibold text-foreground" title={name}>
        {name}
      </h4>
      <ul aria-label={`Open notes on ${name}`} className="flex flex-col gap-1.5">
        {outputError}
        {items}
      </ul>
    </li>
  )
}

function NoteItem({
  note,
  authorName,
  onSelect,
}: {
  note: OpenFeedbackNote
  authorName: OpenFeedbackListProps["authorName"]
  onSelect: OpenFeedbackListProps["onSelect"]
}) {
  const { comment } = note
  const endMs = comment.timecodeMs !== null && comment.durationMs ? comment.timecodeMs + comment.durationMs : null
  return (
    <li data-slot="open-feedback-note" data-version={note.versionNumber} data-source={note.source}>
      <button
        type="button"
        onClick={() =>
          onSelect(note.versionId, comment.timecodeMs, {
            assetId: note.assetId,
            commentId: comment.id,
            page: comment.pageNumber ?? null,
          })
        }
        className="flex w-full flex-col gap-1 rounded-lg border border-border bg-card px-2.5 py-2 text-left transition-colors outline-none hover:border-foreground/20 hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="flex flex-wrap items-center gap-1.5">
          <VersionChip number={note.versionNumber} current={note.current} />
          <SourceChip source={note.source} />
          <TimecodeChip startMs={comment.timecodeMs} endMs={endMs} page={comment.pageNumber} />
          <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">
            {comment.mine ? "You" : authorName(comment)}
          </span>
        </span>
        <span
          className={cn(
            "line-clamp-3 text-sm break-words whitespace-pre-wrap text-foreground",
            !comment.body && "text-muted-foreground italic"
          )}
        >
          {bodyText(comment)}
        </span>
      </button>
    </li>
  )
}

export default OpenFeedbackList
