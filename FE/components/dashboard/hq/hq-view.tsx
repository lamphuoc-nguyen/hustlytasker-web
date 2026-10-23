"use client"

import { useCallback, useEffect, useId, useState } from "react"
import { Building, ChevronRight, ClipboardList, FolderPlus, LayoutGrid, Lock, Plus } from "lucide-react"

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
import { HelpTip } from "@/components/ui/help-tip"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { NoProfile, WorkspaceError, WorkspaceLoading } from "@/components/dashboard/workspace-gate"
import { BoardDialog, ConfirmDialog, NameDialog, hqErrorMessage } from "@/components/dashboard/hq/hq-dialogs"
import { notifyHqBoardsChanged } from "@/components/dashboard/hq/hq-board-tree"
import { BoardTile, FolderChip, NewBoardTile } from "@/components/dashboard/hq/hq-board-tile"
import { ToolbarSearch } from "@/components/dashboard/task-toolbar"
import Link from "next/link"
import { canManageWorkspace, hasFullAccess } from "@/lib/access"
import { cn } from "@/lib/utils"
import { canReadPayroll } from "@/lib/payroll-access"
import { useCurrentUser } from "@/lib/hooks/use-current-user"
import { usePendingClientRequestCount } from "@/lib/hooks/use-pending-client-request-count"
import { useStoredPreference } from "@/lib/hooks/use-stored-preference"
import { memberDisplayName, useWorkspaceMembers } from "@/lib/hooks/use-workspace-members"
import {
  MY_PAY_HINT,
  MY_PAY_LABEL,
  TASK_REQUESTS_HREF,
  allNavItems,
  lockedSentence,
  navItemsInGroup,
  pageAccess,
  type NavItem,
  type PageAccess,
  type PageViewer,
} from "@/lib/dashboard-nav"
import { LOCK_BADGE_GROUP, LOCKED_ENTRY_TONE, LockBadge } from "@/components/ui/lock-badge"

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
  const [query, setQuery] = useState("")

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
  const needle = query.trim().toLowerCase()
  const boards = data
    ? (activeFolder ? data.boards.filter((b) => b.folderId === activeFolder.id) : data.boards).filter(
        (b) => !needle || b.name.toLowerCase().includes(needle) || (b.description ?? "").toLowerCase().includes(needle)
      )
    : []

  return (
    <div className="flex w-full flex-col gap-4">
      {/* The reference's header card: what this place is, who can see it, and the two ways to add to it. */}
      <section
        aria-label="HQ"
        className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-border bg-card px-4 py-3"
      >
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground">
          <Building className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">HQ</p>
          <div className="flex items-center gap-1.5">
            <h1 className="font-heading text-xl font-semibold text-foreground">Your headquarters.</h1>
            <HelpTip
              topic="HQ"
              content="Your agency's back-office. Nothing here is ever visible to clients or guests."
            />
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {/* VX-R13: the scope, at the entry point — every HQ read and write asks for an agency team role, so a
              client account or a share link never reaches any of this. */}
          <span className="flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <Lock className="size-3" aria-hidden="true" />
            Private · team only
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
          <Button
            size="sm"
            className="gap-1.5"
            disabled={!data || boardsFull}
            title={boardsFull ? `HQ holds ${MAX_BOARDS} boards — delete one to add another.` : undefined}
            onClick={() => setDialog({ kind: "new-board" })}
          >
            <Plus className="size-4" />
            New board
          </Button>
        </div>
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ToolbarSearch value={query} onChange={setQuery} label="Search boards" />
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums" title="Boards shown / in HQ">
            <LayoutGrid className="size-3.5" aria-hidden="true" />
            {boards.length} / {boardCount}
            {/* Only worth the space once it's close: the real cap, not a decorative one. */}
            {quotaNote && <span>· {quotaNote}</span>}
          </span>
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
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-36 rounded-xl" />
            ))}
          </div>
        ) : boards.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center">
            <ClipboardList className="size-6 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {needle
                ? "No board matches."
                : activeFolder
                  ? `Nothing in ${activeFolder.name} yet.`
                  : "No boards yet — start with your handbook or onboarding playbook."}
            </p>
            {/* Outline: the header's "New board" is the view's one lime fill. */}
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={boardsFull}
              onClick={() => setDialog({ kind: "new-board" })}
            >
              <Plus className="size-4" />
              New board
            </Button>
          </div>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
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

      <PageGroups profileId={profileId} />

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

/** The Admin group's remembered state (D5), per agency: the viewer's own toggle, kept in this browser only. */
const ADMIN_GROUP_STATES = ["open", "closed"] as const
type AdminGroupState = (typeof ADMIN_GROUP_STATES)[number]
const adminGroupKey = (profileId: string) => `velox-hq-admin-group:${profileId}`

/** At most this many names after "Ask …" in a locked tip. */
const MAX_ASK_NAMES = 3

/** A tile still "not known" once nothing is loading: the account or board access read failed (pageAccess "unknown"). */
const ACCESS_CHECK_FAILED = "Couldn't check your access to this page. Reload to try again."

/** Every page tile: icon, name, (?) and, for Task Requests, the inbox count — one shape, so the tiles line up. */
const TILE = "relative flex h-full items-center gap-3 rounded-xl border border-border px-3 py-2.5"

/**
 * The agency's pages as tiles in two groups (owner decision D5): Production (Global View, Task Requests, Brands,
 * Files, Calendar), always open, and Admin (everything else), open for the agency's Owner and collapsed for everyone
 * else until they open it. Every page is on the page for everyone: one the viewer may not open is a locked tile with
 * a glowing corner lock (D2), the reason behind its (?); a Salary non-reader gets a "My pay" tile instead of a lock.
 * Who may open what comes only from `pageAccess` (the menu rule, the board access and the payroll reader rule); the
 * pages still refuse a direct URL and the server is unchanged.
 */
function PageGroups({ profileId }: { profileId: string }) {
  const { user, loading: userLoading } = useCurrentUser()
  const { profile, workspaceId, workspaceRole, workspaces, access, accessLoading } = useActiveWorkspace()
  // Nothing is loading any more, yet the account or the board access is missing: that read failed, and a tile that is
  // still "not known" says so. No board at all is not a failure (there's no access to read).
  const checkFailed = !userLoading && !accessLoading && (!user || (!!workspaceId && !access))
  const isManager = canManageWorkspace(workspaceRole)
  const isTeamAdmin = profile?.role === "OWNER" || profile?.role === "ADMIN"
  // The same count, and the same gate, as the HQ dot on the rail (components/dashboard/dashboard-sidebar.tsx).
  const pendingRequests = usePendingClientRequestCount(workspaceId, isManager)

  const base: PageViewer = {
    // Not loaded (or unreadable) is "unknown": no lock and no link until it's known.
    hasFullAccess: user ? hasFullAccess(user.role) : "unknown",
    canManageWorkspace: isManager,
    isTeamAdmin,
    access,
    payrollReader: canReadPayroll({ profileRole: profile?.role, access }),
    boardName: workspaces?.find((w) => w.id === workspaceId)?.name ?? null,
  }
  // The names are only read when something is locked: an Owner who opens everything costs no extra request.
  const anyLocked = allNavItems.some((item) => pageAccess(item, base).kind === "locked")
  const { members } = useWorkspaceMembers(anyLocked ? profileId : null, anyLocked ? workspaceId : null)
  const askNames = members
    .filter((member) => member.role === "OWNER" && member.userId !== user?.id)
    .map(memberDisplayName)
    .slice(0, MAX_ASK_NAMES)
  const viewer: PageViewer = { ...base, askNames }

  const [adminState, setAdminState] = useStoredPreference<AdminGroupState>(
    adminGroupKey(profileId),
    profile?.role === "OWNER" ? "open" : "closed",
    ADMIN_GROUP_STATES
  )

  const tiles = (items: NavItem[]) =>
    items.map((item) => (
      <PageTile
        key={item.href}
        item={item}
        access={pageAccess(item, viewer)}
        count={item.href === TASK_REQUESTS_HREF ? pendingRequests : 0}
        checkFailed={checkFailed}
      />
    ))
  const admin = navItemsInGroup("admin")

  return (
    <div className="flex flex-col gap-5">
      <PageGroup heading="Production">{tiles(navItemsInGroup("production"))}</PageGroup>
      <PageGroup
        heading="Admin"
        count={admin.length}
        open={adminState === "open"}
        onToggle={() => setAdminState(adminState === "open" ? "closed" : "open")}
      >
        {tiles(admin)}
      </PageGroup>
    </div>
  )
}

/** One group: a heading (a disclosure button when `onToggle` is given) over a grid of tiles. */
function PageGroup({
  heading,
  count,
  open = true,
  onToggle,
  children,
}: {
  heading: string
  /** Shown beside a collapsible group's heading, so a closed group still says what it holds. */
  count?: number
  open?: boolean
  onToggle?: () => void
  children: React.ReactNode
}) {
  const headingId = useId()
  const listId = useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <h2 id={headingId} className="type-meta font-semibold tracking-wide uppercase">
          {onToggle ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={listId}
              onClick={onToggle}
              className="-mx-1 flex items-center gap-1 rounded-md px-1 py-1 uppercase outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <ChevronRight
                aria-hidden="true"
                className={cn("size-3.5 transition-transform motion-reduce:transition-none", open && "rotate-90")}
              />
              {heading}
            </button>
          ) : (
            heading
          )}
        </h2>
        {count !== undefined && (
          <span className="type-meta tabular-nums">
            {count} {count === 1 ? "page" : "pages"}
          </span>
        )}
      </div>
      <ul id={listId} hidden={!open} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {children}
      </ul>
    </section>
  )
}

/**
 * One page tile. Open (and My pay): the name's link stretches over the tile and the (?) sits above the stretch, so a
 * press on it never opens the page. Locked: no link at all — the name is a disabled, focusable entry read as
 * "<Page>, locked", described by the (?)'s hint and reason; the corner badge is decoration. Not known yet: the name
 * alone, without a lock or a link; once the read has failed (`checkFailed`), its (?) says so.
 */
function PageTile({
  item,
  access,
  count,
  checkFailed = false,
}: {
  item: NavItem
  access: PageAccess
  count: number
  checkFailed?: boolean
}) {
  const descriptionId = useId()
  const myPay = access.kind === "myPay"
  const label = myPay ? MY_PAY_LABEL : item.label
  const hint = myPay ? MY_PAY_HINT : item.hint
  const Icon = item.icon
  const icon = (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
      {Icon && <Icon className="size-4" aria-hidden="true" />}
    </span>
  )

  if (access.kind === "locked") {
    const sentence = lockedSentence(item, access)
    return (
      <li
        data-access="locked"
        className={cn(
          TILE,
          LOCK_BADGE_GROUP,
          LOCKED_ENTRY_TONE.surface,
          LOCKED_ENTRY_TONE.edge,
          LOCKED_ENTRY_TONE.cursor,
          "has-[[data-slot=locked-page]:focus-visible]:ring-3 has-[[data-slot=locked-page]:focus-visible]:ring-ring/50"
        )}
      >
        <LockBadge className="absolute -top-1.5 -right-1.5" />
        {icon}
        <span className="flex min-w-0 items-center gap-1.5">
          <span
            data-slot="locked-page"
            role="link"
            aria-disabled="true"
            tabIndex={0}
            aria-describedby={descriptionId}
            className={cn(
              "truncate text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-xl",
              LOCKED_ENTRY_TONE.name,
              LOCKED_ENTRY_TONE.cursor
            )}
          >
            {label}
            <span className="sr-only">, locked</span>
          </span>
          <HelpTip
            topic={label}
            content={hint ? [hint, sentence] : sentence}
            descriptionId={descriptionId}
            className="z-10"
          />
        </span>
      </li>
    )
  }

  if (access.kind === "unknown") {
    const tip = checkFailed ? (hint ? [hint, ACCESS_CHECK_FAILED] : ACCESS_CHECK_FAILED) : hint
    return (
      <li data-access="unknown" className={cn(TILE, "bg-card")}>
        {icon}
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-sm font-medium text-muted-foreground">{label}</span>
          {tip && <HelpTip topic={label} content={tip} className="z-10" />}
        </span>
      </li>
    )
  }

  return (
    <li
      data-access={access.kind}
      className={cn(
        TILE,
        "bg-card transition-colors hover:border-foreground/20 hover:bg-muted/40 has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50"
      )}
    >
      {icon}
      <span className="flex min-w-0 items-center gap-1.5">
        <Link
          href={item.href}
          className="truncate text-sm font-medium outline-none after:absolute after:inset-0 after:rounded-xl"
        >
          {label}
        </Link>
        {hint && <HelpTip topic={label} content={hint} className="z-10" />}
      </span>
      {count > 0 && (
        // A neutral pill, not lime: the page's one lime fill is "New board".
        <span className="ml-auto flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-foreground px-1.5 text-[11px] font-semibold text-background tabular-nums">
          <span aria-hidden="true">{count > 99 ? "99+" : count}</span>
          <span className="sr-only">
            {count} {count === 1 ? "request" : "requests"} waiting for a decision
          </span>
        </span>
      )}
    </li>
  )
}
