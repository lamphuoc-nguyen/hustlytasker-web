export type ReviewStatus = "IN_REVIEW" | "APPROVED" | "CHANGES_REQUESTED"

export interface ReviewCommentAuthor {
  id: string
  name: string
  avatarUrl?: string
}

export interface ReviewCommentItem {
  id: string
  parentId: string | null
  body: string
  /** Point on the video timeline this comment is pinned to, in milliseconds. Null for a general note. */
  timecodeMs: number | null
  author: ReviewCommentAuthor
  createdAt: string
  resolvedAt: string | null
}

export interface ReviewVersionAsset {
  id: string
  taskName: string
  versionLabel: string
  videoUrl: string
  status: ReviewStatus
}

export const demoReviewVersion: ReviewVersionAsset = {
  id: "demo-1",
  taskName: "Sunset_Rooftop_Final.mp4",
  versionLabel: "V3",
  videoUrl: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
  status: "IN_REVIEW",
}

const alex: ReviewCommentAuthor = { id: "u-alex", name: "Alex Rivera" }
const jamie: ReviewCommentAuthor = { id: "u-jamie", name: "Jamie Park" }
const morgan: ReviewCommentAuthor = { id: "u-morgan", name: "Morgan Lee" }

export const demoReviewComments: ReviewCommentItem[] = [
  {
    id: "c1",
    parentId: null,
    body: "The color grade on the opening shot feels a little warm — can we cool it down half a stop?",
    timecodeMs: 2000,
    author: jamie,
    createdAt: "2026-08-26T14:02:00.000Z",
    resolvedAt: null,
  },
  {
    id: "c2",
    parentId: "c1",
    body: "Agreed, I'll pull it back in the next pass.",
    timecodeMs: null,
    author: alex,
    createdAt: "2026-08-26T14:10:00.000Z",
    resolvedAt: null,
  },
  {
    id: "c3",
    parentId: null,
    body: "Love the transition here, keep it exactly like this.",
    timecodeMs: 5000,
    author: morgan,
    createdAt: "2026-08-26T15:40:00.000Z",
    resolvedAt: "2026-08-26T15:41:00.000Z",
  },
  {
    id: "c4",
    parentId: null,
    body: "Audio dips right around here — worth a quick normalize pass before we send this to the client.",
    timecodeMs: 8000,
    author: jamie,
    createdAt: "2026-08-27T09:05:00.000Z",
    resolvedAt: null,
  },
]
