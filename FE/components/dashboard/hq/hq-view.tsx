"use client"

import { useCallback, useEffect, useState } from "react"
import { ClipboardList, FolderPlus, Plus } from "lucide-react"

import {
  ApiError,
  HQ_FOLDER_NAME_TAKEN,
  createHqBoard,
  createHqFolder,
  deleteHqBoard,
  deleteHqFolder,
  getHq,
  renameHqFolder,
  updateHqBoard,
} from "@/lib/api"
import type { HqBoard, HqFolder, HqOverview } from "@/lib/api"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { Button } from "@/components/ui/button"
import { FormAlert } from "@/components/ui/form-alert"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { NoProfile, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import { BoardDialog, ConfirmDialog, NameDialog, hqErrorMessage } from "@/components/dashboard/hq/hq-dialogs"
import { notifyHqBoardsChanged } from "@/components/dashboard/hq/hq-board-tree"
import { BoardTile, FolderChip, NewBoardTile } from "@/components/dashboard/hq/hq-board-tile"

/** Folder filter value for "every board". */
const ALL = "all"

/**
 * VX-R13 — the caps the server refuses at (HqServiceImpl MAX_BOARDS / MAX_FOLDERS, error 1371). Kept here only to
 * explain the refusal before it happens; the server is still the one that decides.
 */
const MAX_BOARDS = 200
const MAX_FOLDERS = 50
/** Below this there's nothing useful to say — an agency with four boards doesn't need a usage figure. */
const QUOTA_VISIBLE_FROM = 0.8

/**
 * Velox HQ (VX-D21): the agency's internal boards — SOPs, onboarding, weekly operations — kept apart from client work.
 * Team only; the backend refuses clients. Boards can sit in folders; a tile opens the board.
 */
export default function HqView() {
  const { profile, loading, error, reload } = useActiveWorkspace()
  if (loading) return <WorkspaceLoading />
  if (error) return <WorkspaceError message={error} onRetry={reload} />
  if (!profile) return <NoProfile />
  return <Headquarters key={profile.id} profileId={profile.id} />
}

type DialogState =
  | { kind: "new-board" }
  | { kind: "edit-board"; board: HqBoard }
  | { kind: "delete-board"; board: HqBoard }
  | { kind: "new-folder" }
  | { kind: "rename-folder"; folder: HqFolder }
  | { kind: "delete-folder"; folder: HqFolder }

function Headquarters({ profileId }: { profileId: string }) {
  const [data, setData] = useState<HqOverview | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [folderFilter, setFolderFilter] = useState<string>(ALL)
  const [dialog, setDialog] = useState<DialogState | null>(null)

  useEffect(() => {
    let cancelled = false
    getHq(profileId)
      .then(({ data }) => {
        if (cancelled) return
        setData(data)
        setLoadError(null)
      })
      .catch((err) => {
        if (!cancelled) setLoadError(hqErrorMessage(err, "Couldn't load HQ."))
      })
    return () => {
      cancelled = true
    }
  }, [profileId, reloadKey])

  const refresh = useCallback(() => {
    setReloadKey((k) => k + 1)
    notifyHqBoardsChanged()
  }, [])

  const boardCount = data?.boards.length ?? 0
  const folderCount = data?.folders.length ?? 0
  const boardsFull = boardCount >= MAX_BOARDS
  const foldersFull = folderCount >= MAX_FOLDERS
  const quotaNote =
    boardCount >= MAX_BOARDS * QUOTA_VISIBLE_FROM ? `${boardCount} of ${MAX_BOARDS} used` : null

  // A folder filter pointing at a folder that's gone (deleted here or elsewhere) falls back to every board.
  const activeFolder = data?.folders.find((f) => f.id === folderFilter) ?? null
  const boards = data
    ? activeFolder
      ? data.boards.filter((b) => b.folderId === activeFolder.id)
      : data.boards
    : []

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-semibold text-foreground">Headquarters</h1>
          {/* VX-R13: the scope, at the entry point — every HQ read and write asks for an agency team role, so a
              client account or a share link never reaches any of this. */}
          <p className="text-xs text-muted-foreground">
            Private · team only — clients and share links never see HQ.
          </p>
        </div>
        <Button
          className="gap-1.5"
          disabled={!data || boardsFull}
          title={boardsFull ? `HQ holds ${MAX_BOARDS} boards — delete one to add another.` : undefined}
          onClick={() => setDialog({ kind: "new-board" })}
        >
          <Plus className="size-4" />
          New board
        </Button>
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex items-baseline gap-2">
            <h2 className="text-sm font-semibold text-foreground">Boards</h2>
            {/* Only worth the space once it's close: the real cap, not a decorative one. */}
            {quotaNote && <span className="text-xs text-muted-foreground">{quotaNote}</span>}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={!data || foldersFull}
            title={foldersFull ? `HQ holds ${MAX_FOLDERS} folders — delete one to add another.` : undefined}
            onClick={() => setDialog({ kind: "new-folder" })}
          >
            <FolderPlus className="size-3.5" />
            New folder
          </Button>
        </div>

        {data && data.folders.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by folder">
            <FolderChip label="All boards" count={data.boards.length} active={!activeFolder} onClick={() => setFolderFilter(ALL)} />
            {data.folders.map((folder) => (
              <FolderChip
                key={folder.id}
                label={folder.name}
                count={folder.boardCount}
                active={activeFolder?.id === folder.id}
                onClick={() => setFolderFilter(folder.id)}
                menu={
                  folder.canEdit ? (
                    <>
                      <DropdownMenuItem onClick={() => setDialog({ kind: "rename-folder", folder })}>Rename</DropdownMenuItem>
                      <DropdownMenuItem
                        className="text-destructive"
                        onClick={() => setDialog({ kind: "delete-folder", folder })}
                      >
                        Delete folder
                      </DropdownMenuItem>
                    </>
                  ) : null
                }
              />
            ))}
          </div>
        )}

        {loadError && !data ? (
          <FormAlert variant="error">
            {loadError}{" "}
            <button type="button" className="font-medium underline" onClick={refresh}>
              Try again
            </button>
          </FormAlert>
        ) : !data ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-36 rounded-xl" />
            ))}
          </div>
        ) : boards.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center">
            <ClipboardList className="size-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {activeFolder ? `Nothing in ${activeFolder.name} yet.` : "No boards yet — start with your handbook or onboarding playbook."}
            </p>
            <Button size="sm" className="gap-1.5" disabled={boardsFull} onClick={() => setDialog({ kind: "new-board" })}>
              <Plus className="size-4" />
              New board
            </Button>
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {boards.map((board) => (
              <li key={board.id}>
                <BoardTile
                  board={board}
                  folders={data.folders}
                  onEdit={() => setDialog({ kind: "edit-board", board })}
                  onDelete={() => setDialog({ kind: "delete-board", board })}
                  onMove={async (folderId) => {
                    try {
                      await updateHqBoard(profileId, board.id, { folderId })
                      refresh()
                    } catch (err) {
                      toast.add({ type: "error", title: "Couldn't move the board", description: hqErrorMessage(err, "Please try again.") })
                    }
                  }}
                />
              </li>
            ))}
            <li>
              <NewBoardTile
                onClick={() => setDialog({ kind: "new-board" })}
                disabled={boardsFull}
                hint={boardsFull ? `${MAX_BOARDS} is the limit` : undefined}
              />
            </li>
          </ul>
        )}
      </section>

      <section className="rounded-xl bg-muted px-5 py-5">
        <h2 className="font-heading text-base font-semibold text-foreground">A shared place for how your agency works</h2>
        <p className="mt-1 text-sm text-muted-foreground">Keep internal knowledge separate from client deliverables.</p>
      </section>

      {data && dialog?.kind === "new-board" && (
        <BoardDialog
          folders={data.folders}
          initialFolderId={activeFolder?.id ?? null}
          onClose={() => setDialog(null)}
          onSubmit={async (values) => {
            await createHqBoard(profileId, values)
            refresh()
            toast.add({ type: "success", title: `Created “${values.name}”` })
          }}
        />
      )}
      {data && dialog?.kind === "edit-board" && (
        <BoardDialog
          folders={data.folders}
          board={dialog.board}
          onClose={() => setDialog(null)}
          onSubmit={async (values) => {
            await updateHqBoard(profileId, dialog.board.id, values)
            refresh()
          }}
        />
      )}
      {dialog?.kind === "delete-board" && (
        <ConfirmDialog
          title={`Delete “${dialog.board.name}”?`}
          description="The board is removed for the whole team. This can't be undone."
          confirmLabel="Delete board"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await deleteHqBoard(profileId, dialog.board.id)
            refresh()
          }}
        />
      )}
      {dialog?.kind === "new-folder" && (
        <NameDialog
          title="New folder"
          label="Folder name"
          placeholder="e.g. Playbooks"
          submitLabel="Create folder"
          onClose={() => setDialog(null)}
          onSubmit={async (name) => {
            try {
              const { data: folder } = await createHqFolder(profileId, name)
              setFolderFilter(folder.id)
              refresh()
            } catch (err) {
              throw nameTaken(err)
            }
          }}
        />
      )}
      {dialog?.kind === "rename-folder" && (
        <NameDialog
          title="Rename folder"
          label="Folder name"
          placeholder="e.g. Playbooks"
          initialName={dialog.folder.name}
          submitLabel="Save"
          onClose={() => setDialog(null)}
          onSubmit={async (name) => {
            try {
              await renameHqFolder(profileId, dialog.folder.id, name)
              refresh()
            } catch (err) {
              throw nameTaken(err)
            }
          }}
        />
      )}
      {dialog?.kind === "delete-folder" && (
        <ConfirmDialog
          title={`Delete the folder “${dialog.folder.name}”?`}
          description={
            dialog.folder.boardCount > 0
              ? `Its ${dialog.folder.boardCount} ${dialog.folder.boardCount === 1 ? "board moves" : "boards move"} out of the folder — nothing is deleted.`
              : "It's empty."
          }
          confirmLabel="Delete folder"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            await deleteHqFolder(profileId, dialog.folder.id)
            setFolderFilter(ALL)
            refresh()
          }}
        />
      )}
    </div>
  )
}

/** A 409 on a folder name reads better as its own sentence than the server's. */
function nameTaken(err: unknown) {
  return err instanceof ApiError && err.code === HQ_FOLDER_NAME_TAKEN
    ? new Error("There's already a folder with that name.")
    : err
}
