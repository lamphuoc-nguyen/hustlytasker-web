"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { ChevronLeft, Plus, Users } from "lucide-react"

import {
  ApiError,
  HQ_BOARD_NOT_FOUND,
  addHqStage,
  createHqItem,
  deleteHqStage,
  getHqBoardContent,
  getProfileMembers,
  moveHqItem,
  renameHqStage,
} from "@/lib/api"
import type { HqBoardContent, ProfileMemberResponse } from "@/lib/api"
import { ANY_ASSIGNEE, UNASSIGNED, applyMove, filterItems, groupByStage, type HqOrder } from "@/lib/hq-board"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"
import { NoProfile, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import { ConfirmDialog, NameDialog, hqErrorMessage } from "@/components/dashboard/hq/hq-dialogs"
import HqBoardColumns, { type StageAction } from "@/components/dashboard/hq/hq-board-columns"
import HqBoardFiles from "@/components/dashboard/hq/hq-board-files"
import { notifyHqBoardsChanged } from "@/components/dashboard/hq/hq-board-tree"
import HqBoardToolbar, { type HqBoardViewMode } from "@/components/dashboard/hq/hq-board-toolbar"
import HqBoardAccessDialog from "@/components/dashboard/hq/hq-board-access"

/**
 * Velox HQ board (VX-D22): the team's own stages with cards on them. Deliberately not the task pipeline — a stage is
 * just a column the team named, so anyone on the team can add, edit and drag cards between them. Only the board's
 * editors change its stages. VX-E20 adds the Files view and moves that show at once.
 */
export default function HqBoardView({ boardId }: { boardId: string }) {
  const { profile, loading, error, reload } = useActiveWorkspace()
  if (loading) return <WorkspaceLoading />
  if (error) return <WorkspaceError message={error} onRetry={reload} />
  if (!profile) return <NoProfile />
  return <Board key={`${profile.id}:${boardId}`} profileId={profile.id} boardId={boardId} />
}

function Board({ profileId, boardId }: { profileId: string; boardId: string }) {
  const [content, setContent] = useState<HqBoardContent | null>(null)
  const [accessOpen, setAccessOpen] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [members, setMembers] = useState<ProfileMemberResponse[]>([])
  const [view, setView] = useState<HqBoardViewMode>("board")
  const [query, setQuery] = useState("")
  const [assignee, setAssignee] = useState<string>(ANY_ASSIGNEE)
  const [order, setOrder] = useState<HqOrder>("manual")
  const [composerStage, setComposerStage] = useState<string | null>(null)
  const [dialog, setDialog] = useState<StageAction | null>(null)
  // Moves still waiting on the server. A load that lands meanwhile is older than the local state, so it's dropped;
  // the last move to finish reloads.
  const pendingMoves = useRef(0)

  useEffect(() => {
    let cancelled = false
    getHqBoardContent(profileId, boardId)
      .then(({ data }) => {
        if (!cancelled && pendingMoves.current === 0) setContent(data)
      })
      .catch((err) => {
        if (cancelled) return
        setProblem(
          err instanceof ApiError && err.code === HQ_BOARD_NOT_FOUND
            ? "This board doesn't exist anymore, or belongs to another agency."
            : hqErrorMessage(err, "Couldn't load this board.")
        )
      })
    return () => {
      cancelled = true
    }
  }, [profileId, boardId, reloadKey])

  useEffect(() => {
    let cancelled = false
    getProfileMembers(profileId)
      .then(({ data }) => !cancelled && setMembers(data))
      .catch(() => {
        // Without the roster the assignee picker just stays empty — the board itself still works.
      })
    return () => {
      cancelled = true
    }
  }, [profileId])

  const refresh = useCallback(() => setReloadKey((k) => k + 1), [])

  const stages = useMemo(() => content?.stages ?? [], [content])
  const items = useMemo(() => content?.items ?? [], [content])
  const columns = useMemo(
    () => groupByStage(stages, filterItems(items, query, assignee), order),
    [stages, items, query, assignee, order]
  )

  // Dragging writes positions, so it's only on while the board shows its own order, unfiltered.
  const filtering = query.trim() !== "" || assignee !== ANY_ASSIGNEE
  const dragHint =
    order !== "manual"
      ? "Switch to Manual order to drag cards."
      : filtering
        ? "Clear the search and filter to drag cards."
        : null

  async function addItem(stageId: string, title: string) {
    try {
      await createHqItem(profileId, boardId, { stageId, title })
      refresh()
      notifyHqBoardsChanged()
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't add the item", description: hqErrorMessage(err, "Please try again.") })
    }
  }

  async function moveItem(itemId: string, stageId: string, position: number) {
    setContent((c) => (c ? { ...c, items: applyMove(c.items, itemId, stageId, position) } : c))
    pendingMoves.current += 1
    try {
      await moveHqItem(profileId, itemId, stageId, position)
    } catch (err) {
      toast.add({ type: "error", title: "Couldn't move the item", description: hqErrorMessage(err, "Please try again.") })
    } finally {
      pendingMoves.current -= 1
    }
    // Reconcile once nothing is in flight — that also undoes a move the server refused.
    if (pendingMoves.current === 0) refresh()
  }

  if (problem || !content) {
    return (
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
        <BackLink />
        {problem ? (
          <FormAlert variant="error">{problem}</FormAlert>
        ) : (
          <>
            <Skeleton className="h-16 w-80" />
            <Skeleton className="h-96 w-full" />
          </>
        )}
      </div>
    )
  }

  const board = content.board
  const assigneeOptions = [
    { value: ANY_ASSIGNEE, label: "All assignees" },
    { value: UNASSIGNED, label: "Unassigned" },
    ...members.map((m) => ({ value: m.userId, label: m.displayName || m.username })),
  ]

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <BackLink />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-foreground">{board.name}</h1>
          {/* VX-R14: the scope of THIS board, not of HQ — a members-only board says so where its name is. */}
          <p className="text-xs text-muted-foreground">
            {board.visibility === "MEMBERS"
              ? `Members only · ${board.memberCount} ${board.memberCount === 1 ? "person" : "people"}, plus agency Owners and Admins`
              : "Private · team only"}
            {board.description ? ` · ${board.description}` : ""}
          </p>
        </div>
        {/* Grouped: as three justify-between children, Access floated alone in the middle of the header. */}
        <div className="flex items-center gap-2">
          <Button variant="outline" className="gap-1.5" onClick={() => setAccessOpen(true)}>
            <Users className="size-4" />
            Access
          </Button>
          <Button
            className="gap-1.5"
            disabled={stages.length === 0}
            onClick={() => {
              setView("board")
              setComposerStage(stages[0]?.id ?? null)
            }}
          >
            <Plus className="size-4" />
            New item
          </Button>
        </div>
      </div>

      {accessOpen && (
        <HqBoardAccessDialog
          profileId={profileId}
          boardId={boardId}
          boardName={board.name}
          onClose={() => setAccessOpen(false)}
          onSaved={(access) =>
            setContent((current) =>
              current
                ? {
                    ...current,
                    board: {
                      ...current.board,
                      visibility: access.visibility,
                      memberCount: access.members.length,
                    },
                  }
                : current
            )
          }
        />
      )}

      <HqBoardToolbar
        view={view}
        onViewChange={setView}
        query={query}
        onQueryChange={setQuery}
        assignee={assignee}
        assigneeOptions={assigneeOptions}
        onAssigneeChange={setAssignee}
        order={order}
        onOrderChange={setOrder}
        dragHint={dragHint}
      />

      {view === "files" ? (
        <HqBoardFiles profileId={profileId} boardId={boardId} query={query} />
      ) : (
        <HqBoardColumns
          boardId={boardId}
          stages={stages}
          columns={columns}
          items={items}
          canDrag={dragHint === null}
          canEditStages={board.canEdit}
          composerStage={composerStage}
          onComposerStageChange={setComposerStage}
          onAddItem={addItem}
          onMove={(itemId, stageId, position) => void moveItem(itemId, stageId, position)}
          onStageAction={setDialog}
        />
      )}

      {dialog?.kind === "new-stage" && (
        <NameDialog
          title="Add stage"
          label="Stage name"
          placeholder="e.g. In review"
          submitLabel="Add stage"
          onClose={() => setDialog(null)}
          onSubmit={async (name) => {
            await addHqStage(profileId, boardId, name)
            refresh()
          }}
        />
      )}
      {dialog?.kind === "rename-stage" && (
        <NameDialog
          title="Rename stage"
          label="Stage name"
          placeholder="e.g. In review"
          initialName={dialog.stage.name}
          submitLabel="Save"
          onClose={() => setDialog(null)}
          onSubmit={async (name) => {
            await renameHqStage(profileId, dialog.stage.id, name)
            refresh()
          }}
        />
      )}
      {dialog?.kind === "delete-stage" && (
        <ConfirmDialog
          title={`Delete the stage “${dialog.stage.name}”?`}
          description={
            // Every card on the stage, not just the ones the current search shows.
            items.some((i) => i.stageId === dialog.stage.id)
              ? "Its cards move to the stage beside it — nothing is deleted."
              : "It's empty."
          }
          confirmLabel="Delete stage"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await deleteHqStage(profileId, dialog.stage.id)
            refresh()
          }}
        />
      )}
    </div>
  )
}

function BackLink() {
  return (
    <Link href="/dashboard/hq" className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
      <ChevronLeft className="size-3.5" />
      Headquarters
    </Link>
  )
}
