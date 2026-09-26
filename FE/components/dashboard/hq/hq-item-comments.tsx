"use client"

import { useEffect, useState } from "react"
import { Trash2 } from "lucide-react"

import { addHqComment, deleteHqComment, getHqComments } from "@/lib/api"
import type { HqComment } from "@/lib/api"
import { formatRelativeTime } from "@/lib/notification-meta"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { toast } from "@/components/ui/toast"
import { hqErrorMessage } from "@/components/dashboard/hq/hq-dialogs"
import HqPersonAvatar from "@/components/dashboard/hq/hq-person-avatar"

/** The item's Comments tab (VX-D23): oldest first, a composer at the foot (Ctrl/⌘+Enter posts). */
export default function HqItemComments({
  profileId,
  itemId,
  onCount,
}: {
  profileId: string
  itemId: string
  onCount: (n: number) => void
}) {
  const [comments, setComments] = useState<HqComment[] | null>(null)
  const [draft, setDraft] = useState("")
  const [posting, setPosting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    getHqComments(profileId, itemId)
      .then(({ data }) => !cancelled && setComments(data))
      .catch((err) => !cancelled && setError(hqErrorMessage(err, "Couldn't load the comments.")))
    return () => {
      cancelled = true
    }
  }, [profileId, itemId])

  function replace(next: HqComment[]) {
    setComments(next)
    onCount(next.length)
  }

  async function post() {
    const body = draft.trim()
    if (!body || posting) return
    setPosting(true)
    setError(null)
    try {
      const { data } = await addHqComment(profileId, itemId, body)
      replace([...(comments ?? []), data])
      setDraft("")
    } catch (err) {
      setError(hqErrorMessage(err, "Couldn't post your comment."))
    } finally {
      setPosting(false)
    }
  }

  async function remove(comment: HqComment) {
    try {
      await deleteHqComment(profileId, comment.id)
      replace((comments ?? []).filter((c) => c.id !== comment.id))
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't delete the comment", description: hqErrorMessage(err, "Please try again.") })
    }
  }

  return (
    <div className="flex flex-1 flex-col gap-3">
      {!comments ? (
        <Skeleton className="h-24" />
      ) : comments.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          No comments yet — questions and decisions about this item go here.
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {comments.map((c) => (
            <li key={c.id} className="group flex gap-2.5">
              <HqPersonAvatar person={c.author} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-xs">
                  <span className="font-medium">{c.author?.name ?? "Former member"}</span>{" "}
                  <span className="text-muted-foreground">{formatRelativeTime(c.createdAt)}</span>
                </span>
                <p className="text-sm whitespace-pre-wrap">{c.body}</p>
              </div>
              {c.canDelete && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Delete comment"
                  className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                  onClick={() => void remove(c)}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-auto flex flex-col gap-2 border-t border-border pt-3">
        <textarea
          value={draft}
          rows={3}
          maxLength={5000}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void post()
          }}
          placeholder="Add a comment…"
          aria-label="Add a comment"
          className="w-full resize-none rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {error && <p className="text-xs text-destructive">{error}</p>}
        <Button size="sm" className="w-fit gap-2 self-end" disabled={!draft.trim() || posting} onClick={() => void post()}>
          {posting && <Spinner className="size-3.5" />}
          Comment
        </Button>
      </div>
    </div>
  )
}
