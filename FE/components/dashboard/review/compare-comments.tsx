"use client"

import { useEffect, useRef, useState } from "react"
import { Globe, Lock, MessageSquare } from "lucide-react"

import { cn } from "@/lib/utils"
import { formatRangeLabel, formatTenths } from "@/lib/review-range"
import { apiErrorMessage } from "@/lib/api-error-messages"
import { getReviewClientComments, getReviewComments } from "@/lib/api"
import type { ReviewAssetVersionItem, ReviewCommentResponse } from "@/lib/api"
import { FormAlert } from "@/components/ui/form-alert"
import { HelpTip } from "@/components/ui/help-tip"

export type CompareScope = "left" | "right" | "both"

export interface CompareCommentRow {
  comment: ReviewCommentResponse
  client: boolean
}
type Row = CompareCommentRow

/**
 * Video-review R6 (V13, spec §5.3) — while two versions are compared, the review panel's Comments tab shows THIS list
 * instead of a second list under the players: Left / Right / Both, each note with its version badge. Clicking a note
 * moves the shared playhead to its moment and makes its side the one notes land on; it never swaps the sides. Replying
 * and resolving happen in the normal review, where each note sits on its own version: Open goes there.
 */
export default function CompareComments({
  versions,
  leftId,
  rightId,
  authorName,
  onSeek,
  onPick,
  onOpen,
  onLoaded,
  refreshKey = 0,
}: {
  versions: ReviewAssetVersionItem[]
  leftId: string
  rightId: string
  authorName: (comment: ReviewCommentResponse) => string
  onSeek: (ms: number) => void
  onPick?: (comment: ReviewCommentResponse) => void
  /** Leaves Compare for this note, in the normal review. */
  onOpen?: (comment: ReviewCommentResponse) => void
  /** Both sides' notes, as read: the timeline shows the notes of the side in focus. */
  onLoaded?: (rows: CompareCommentRow[]) => void
  /** Changes when a note was written here. */
  refreshKey?: number
}) {
  const [scope, setScope] = useState<CompareScope>("both")
  const [loaded, setLoaded] = useState<{ key: string; rows: Row[] } | null>(null)
  const [error, setError] = useState<{ key: string; message: string } | null>(null)

  const byId = new Map(versions.map((v) => [v.id, v]))
  const left = byId.get(leftId)
  const right = byId.get(rightId)
  const leftReady = left?.pipelineStatus === "READY"
  const rightReady = right?.pipelineStatus === "READY"
  const key = `${leftId}:${leftReady}|${rightId}:${rightReady}|${refreshKey}`
  const onLoadedRef = useRef(onLoaded)
  useEffect(() => {
    onLoadedRef.current = onLoaded
  })

  useEffect(() => {
    let cancelled = false
    // A version still processing has no comments yet. The team's notes and the client's, for both sides.
    const read = async (versionId: string, ready: boolean): Promise<Row[]> => {
      if (!ready) return []
      const [team, client] = await Promise.all([getReviewComments(versionId), getReviewClientComments(versionId)])
      return [
        ...team.data.map((comment) => ({ comment, client: false })),
        ...client.data.map((comment) => ({ comment, client: true })),
      ]
    }
    Promise.all([read(leftId, leftReady), read(rightId, rightReady)])
      .then(([a, b]) => {
        if (cancelled) return
        setLoaded({ key, rows: [...a, ...b] })
        onLoadedRef.current?.([...a, ...b])
      })
      .catch((err) => {
        if (!cancelled) setError({ key, message: apiErrorMessage(err, "Couldn't load the comments.") })
      })
    return () => {
      cancelled = true
    }
  }, [key, leftId, rightId, leftReady, rightReady])

  const rows = (loaded?.key === key ? loaded.rows : [])
    .filter(({ comment }) => !comment.parentId)
    .filter(({ comment }) => (scope === "both" ? true : comment.versionId === (scope === "left" ? leftId : rightId)))
    .sort(
      (a, b) =>
        (a.comment.timecodeMs ?? Number.MAX_SAFE_INTEGER) - (b.comment.timecodeMs ?? Number.MAX_SAFE_INTEGER) ||
        a.comment.createdAt.localeCompare(b.comment.createdAt)
    )
  const shownError = error?.key === key ? error.message : null

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold text-muted-foreground">Comparing</span>
          <HelpTip
            label="About comparing versions"
            content={[
              "Approximate sync — within about a tenth of a second, not frame-exact.",
              "Picking whose comments to see changes no approval.",
            ]}
          />
        </div>
        <div className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5" role="group" aria-label="Whose comments">
          {(
            [
              ["left", left ? `Left (v${left.versionNumber})` : "Left"],
              ["right", right ? `Right (v${right.versionNumber})` : "Right"],
              ["both", "Both"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={scope === value}
              onClick={() => setScope(value)}
              className={cn(
                "inline-flex h-7 items-center rounded-md px-2.5 text-xs font-medium transition-colors",
                scope === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <ul className="flex flex-1 flex-col gap-1 overflow-y-auto p-2" aria-label="Comments on the compared versions">
        {shownError && (
          <li>
            <FormAlert variant="error">{shownError}</FormAlert>
          </li>
        )}
        {rows.length === 0 ? (
          <li className="mt-8 flex flex-col items-center gap-2 text-center text-sm text-muted-foreground">
            <MessageSquare className="size-6" strokeWidth={1.5} />
            No comments on {scope === "both" ? "these versions" : "this version"}.
          </li>
        ) : (
          rows.map(({ comment, client }) => {
            const v = byId.get(comment.versionId)
            const at = comment.timecodeMs
            return (
              <li key={comment.id} className="flex items-start gap-1">
                <button
                  type="button"
                  disabled={at === null}
                  onClick={() => {
                    if (at !== null) onSeek(at)
                    onPick?.(comment)
                  }}
                  title={at !== null ? "Go to this moment in both versions" : undefined}
                  className={cn(
                    "flex min-w-0 flex-1 items-start gap-2 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted/60 disabled:cursor-default",
                    comment.resolvedAt && "opacity-70"
                  )}
                >
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 text-xs font-semibold">
                    {v ? `v${v.versionNumber}` : "v?"}
                  </span>
                  {at !== null && (
                    <span className="shrink-0 font-mono text-xs text-primary-ink tabular-nums">
                      {comment.durationMs ? formatRangeLabel({ startMs: at, endMs: at + comment.durationMs }) : formatTenths(at)}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                      {client ? <Globe className="size-3" /> : <Lock className="size-3" />}
                      {authorName(comment)} ·{" "}
                    </span>
                    {comment.body || "Drawing / attachment"}
                  </span>
                  {comment.resolvedAt && <span className="shrink-0 text-xs text-muted-foreground">Resolved</span>}
                </button>
                {onOpen && (
                  <button
                    type="button"
                    aria-label={`Open this note from ${authorName(comment)}`}
                    onClick={() => onOpen(comment)}
                    className="shrink-0 rounded-md px-1.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    Open
                  </button>
                )}
              </li>
            )
          })
        )}
      </ul>
    </div>
  )
}
