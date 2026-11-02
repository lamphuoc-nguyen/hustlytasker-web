import type { ReviewCommentResponse } from "@/lib/api"

export interface CommentThread {
  root: ReviewCommentResponse
  replies: ReviewCommentResponse[]
}

export type ThreadStatusFilter = "all" | "open" | "resolved"
export type ThreadAudienceFilter = "all" | "internal" | "client"

export interface ThreadFilters {
  status: ThreadStatusFilter
  audience?: ThreadAudienceFilter
  query?: string
}

/**
 * Which threads are in view. The list, its counts and the timeline's markers all ask here, so none of them can show a
 * note the others have filtered away. A thread is resolved or open by its root; a search also reads its replies, and
 * `authorName` lets it find people.
 */
export function filterThreads<T extends CommentThread & { client?: boolean }>(
  threads: T[],
  { status, audience = "all", query = "" }: ThreadFilters,
  authorName?: (comment: ReviewCommentResponse) => string
): T[] {
  const wanted = query.trim().toLowerCase()
  return threads.filter((thread) => {
    if (status !== "all" && (status === "open") !== (thread.root.resolvedAt === null)) return false
    if (audience !== "all" && (audience === "client") !== !!thread.client) return false
    if (!wanted) return true
    return [thread.root, ...thread.replies].some(
      (comment) =>
        (comment.body ?? "").toLowerCase().includes(wanted) ||
        (authorName?.(comment) ?? "").toLowerCase().includes(wanted)
    )
  })
}

/** A version's comments as threads: by moment, notes with none last, oldest first on a tie. Replies read in order. */
export function buildThreads(comments: ReviewCommentResponse[]): CommentThread[] {
  return comments
    .filter((c) => c.parentId === null)
    .map((root) => ({
      root,
      replies: comments.filter((c) => c.parentId === root.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    }))
    .sort((a, b) => {
      const ta = a.root.timecodeMs ?? Number.POSITIVE_INFINITY
      const tb = b.root.timecodeMs ?? Number.POSITIVE_INFINITY
      return ta === tb ? a.root.createdAt.localeCompare(b.root.createdAt) : ta - tb
    })
}
