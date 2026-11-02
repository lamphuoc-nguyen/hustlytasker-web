import type { ReviewCommentResponse } from "@/lib/api"

export interface CommentThread {
  root: ReviewCommentResponse
  replies: ReviewCommentResponse[]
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
