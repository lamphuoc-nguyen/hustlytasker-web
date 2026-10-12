"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ChevronLeft, Plus } from "lucide-react"

import {
  ApiError,
  HQ_BOARD_NOT_FOUND,
  createHqItem,
  deleteHqItem,
  getHqItem,
  getProfileMembers,
  moveHqItem,
  updateHqItem,
} from "@/lib/api"
import type { HqItemDetail, ProfileMemberResponse, UpdateHqItemRequest } from "@/lib/api"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { FormAlert } from "@/components/ui/form-alert"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"
import { NoProfile, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import { ConfirmDialog, NameDialog, hqErrorMessage } from "@/components/dashboard/hq/hq-dialogs"
import HqDocument from "@/components/dashboard/hq/hq-document"
import HqItemComments from "@/components/dashboard/hq/hq-item-comments"
import HqItemDetails, { HqItemTitle } from "@/components/dashboard/hq/hq-item-details"
import HqItemFiles from "@/components/dashboard/hq/hq-item-files"
import HqItemHistory from "@/components/dashboard/hq/hq-item-history"

type Tab = "document" | "files" | "comments" | "history"

/** "To the bottom" of the stage an item is moved to from its page — the server clamps it. */
const END_OF_STAGE = 1_000_000

const boardHref = (boardId: string) => `/dashboard/hq/${encodeURIComponent(boardId)}`

/**
 * The HQ item page (VX-D23): details on the left (stage, assignee, due date, the team's own fields), and the item's
 * Document / Files / Comments / History on the right. Same scope and access as the board it sits on.
 */
export default function HqItemView({ boardId, itemId }: { boardId: string; itemId: string }) {
  const { profile, loading, error, reload } = useActiveWorkspace()
  if (loading) return <WorkspaceLoading />
  if (error) return <WorkspaceError message={error} onRetry={reload} />
  if (!profile) return <NoProfile />
  return <ItemPage key={`${profile.id}:${itemId}`} profileId={profile.id} boardId={boardId} itemId={itemId} />
}

function ItemPage({ profileId, boardId, itemId }: { profileId: string; boardId: string; itemId: string }) {
  const router = useRouter()
  const [detail, setDetail] = useState<HqItemDetail | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [members, setMembers] = useState<ProfileMemberResponse[]>([])
  const [tab, setTab] = useState<Tab>("document")
  const [dialog, setDialog] = useState<"new-item" | "delete" | null>(null)

  useEffect(() => {
    let cancelled = false
    getHqItem(profileId, itemId)
      .then(({ data }) => !cancelled && setDetail(data))
      .catch((err) => {
        if (cancelled) return
        setProblem(
          err instanceof ApiError && (err.status === 404 || err.code === HQ_BOARD_NOT_FOUND)
            ? "This item doesn't exist anymore, or belongs to another agency."
            : hqErrorMessage(err, "Couldn't load this item.")
        )
      })
    getProfileMembers(profileId)
      .then(({ data }) => !cancelled && setMembers(data))
      .catch(() => {
        // Without the roster the assignee picker only shows the current assignee.
      })
    return () => {
      cancelled = true
    }
  }, [profileId, itemId])

  /** Changes the page's copy from whatever it is by then — never from a snapshot taken before an await. */
  const updateDetail = useCallback(
    (update: (prev: HqItemDetail) => HqItemDetail) => setDetail((prev) => (prev ? update(prev) : prev)),
    []
  )

  /** Saves detail fields and keeps the page's copy in step with what the server returned. */
  const saveFields = useCallback(
    async (payload: UpdateHqItemRequest) => {
      try {
        const { data } = await updateHqItem(profileId, itemId, payload)
        updateDetail((prev) => ({ ...prev, item: data }))
      } catch (err) {
        toast.add({ type: "error", title: "Couldn't save", description: hqErrorMessage(err, "Please try again.") })
      }
    },
    [profileId, itemId, updateDetail]
  )

  async function moveStage(stageId: string) {
    try {
      const { data } = await moveHqItem(profileId, itemId, stageId, END_OF_STAGE)
      updateDetail((prev) => ({ ...prev, item: data }))
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't move the item", description: hqErrorMessage(err, "Please try again.") })
    }
  }

  if (problem) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
        <Link
          href={boardHref(boardId)}
          className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-3.5" />
          Back to the board
        </Link>
        <FormAlert variant="error">{problem}</FormAlert>
      </div>
    )
  }
  if (!detail) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
        <Skeleton className="h-10 w-72" />
        <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
          <Skeleton className="h-96" />
          <Skeleton className="h-96" />
        </div>
      </div>
    )
  }

  const item = detail.item
  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: "document", label: "Document" },
    { key: "files", label: "Files", count: detail.fileCount },
    { key: "comments", label: "Comments", count: detail.commentCount },
    { key: "history", label: "History" },
  ]

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <Link
            href={boardHref(detail.board.id)}
            className="inline-flex w-fit items-center gap-1 font-heading text-2xl font-semibold text-foreground hover:underline"
          >
            <ChevronLeft className="size-5 text-muted-foreground" />
            {detail.board.name}
          </Link>
          <p className="pl-6 text-xs text-muted-foreground">Private · team only</p>
        </div>
        <Button className="gap-1.5" onClick={() => setDialog("new-item")}>
          <Plus className="size-4" />
          New item
        </Button>
      </div>

      <HqItemTitle title={item.title} onRename={(title) => saveFields({ title })} />

      <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <HqItemDetails
          detail={detail}
          members={members}
          onMoveStage={moveStage}
          onSave={saveFields}
          onDelete={item.canDelete ? () => setDialog("delete") : undefined}
        />

        <Card className="flex min-w-0 flex-col gap-0 overflow-hidden p-0">
          <div role="tablist" aria-label="Item" className="flex gap-1 border-b border-border px-3">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                className={cn(
                  "-mb-px border-b-2 px-2.5 py-2.5 text-sm font-medium transition-colors",
                  tab === t.key
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                {t.label}
                {t.count ? <span className="ml-1 text-xs tabular-nums text-muted-foreground">{t.count}</span> : null}
              </button>
            ))}
          </div>
          <div role="tabpanel" className="flex min-h-[28rem] flex-col p-4">
            {/* Kept mounted while another tab shows: unmounting would save on the way out, and coming back would
                start from the version before that save — a conflict with your own edit. */}
            <div className={cn("flex min-h-0 flex-1 flex-col", tab !== "document" && "hidden")}>
              <HqDocument profileId={profileId} detail={detail} onDetailChange={updateDetail} />
            </div>
            {tab === "files" && (
              <HqItemFiles
                profileId={profileId}
                itemId={itemId}
                onCount={(n) => updateDetail((prev) => ({ ...prev, fileCount: n }))}
              />
            )}
            {tab === "comments" && (
              <HqItemComments
                profileId={profileId}
                itemId={itemId}
                onCount={(n) => updateDetail((prev) => ({ ...prev, commentCount: n }))}
              />
            )}
            {tab === "history" && <HqItemHistory profileId={profileId} itemId={itemId} />}
          </div>
        </Card>
      </div>

      {dialog === "new-item" && (
        <NameDialog
          title="New item"
          label="Item name"
          placeholder="e.g. Client handoff SOP"
          submitLabel="Create item"
          onClose={() => setDialog(null)}
          onSubmit={async (title) => {
            // Same stage as this one; named first, so no empty "Untitled" item is ever created.
            const { data } = await createHqItem(profileId, detail.board.id, { stageId: item.stageId, title })
            router.push(`${boardHref(detail.board.id)}/items/${encodeURIComponent(data.id)}`)
          }}
        />
      )}
      {dialog === "delete" && (
        <ConfirmDialog
          title={`Delete “${item.title}”?`}
          description="Its document, files, comments and history go with it, for the whole team. This can't be undone."
          confirmLabel="Delete item"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await deleteHqItem(profileId, itemId)
            router.push(boardHref(detail.board.id))
          }}
        />
      )}
    </div>
  )
}
