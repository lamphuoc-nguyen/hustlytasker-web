"use client"

import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"

import { getProfileMembers, getTask, getWorkspaceMembers } from "@/lib/api"
import type { AccessPermission, AccessPermissionView, MyAccessResponse, WorkspaceRole } from "@/lib/api"
import type { FolderResponse } from "@/lib/api/profile-folders"
import { useActiveWorkspace } from "@/lib/hooks/use-active-workspace"
import { useEffectiveAccess } from "@/lib/hooks/use-effective-access"
import { RoleTag, type RoleWord } from "@/components/dashboard/role-tag"

/**
 * WP2.B · "Where am I, and as whom" for the top bar (and, on phones, the account menu's header).
 *
 * Rule (PLAN §5 WP2.B, review #20):
 * - A **folder page** shows that folder's role: "Editor · Tháng 9/2026".
 * - An **agency-wide page** shows one role when the person holds the same role in every folder of the agency
 *   ("Editor · All folders"; with a single folder, that folder's name), else "Mixed roles".
 *
 * Everything here is display text (owner decision D1): the role word comes from each board's `myRole` through the API's
 * documented mapping, and the (?) lists only the permission keys `access.permissions` carries, with their modes in words.
 * Nothing in this file decides what anyone may do.
 */

/** The API's documented mapping (`BusinessRole`, lib/api/types.ts): OWNER → Owner, ADMIN → Supervisor, MEMBER → Editor. */
export const BOARD_ROLE_WORDS: Record<WorkspaceRole, RoleWord> = {
  OWNER: "Owner",
  ADMIN: "Supervisor",
  MEMBER: "Editor",
}

/** The per-person keys, grouped as the (?) prints them: views, money, edits. */
const ACCESS_GROUPS: AccessPermission[][] = [
  ["VIEW_WORKLOAD", "VIEW_CALENDAR", "VIEW_ANALYTICS"],
  ["VIEW_MONEY"],
  ["EDIT_BRIEF", "EDIT_LINKS", "EDIT_CONTACTS"],
]

/** The same names the Owner's permission panel uses for these keys (components/dashboard/settings/member-permissions-panel.tsx). */
export const ACCESS_KEY_LABELS: Record<AccessPermission, string> = {
  VIEW_WORKLOAD: "Workload",
  VIEW_CALENDAR: "Calendar",
  VIEW_ANALYTICS: "Analytics",
  VIEW_MONEY: "Money",
  EDIT_BRIEF: "Edit Brief",
  EDIT_LINKS: "Edit Links",
  EDIT_CONTACTS: "Edit Client contacts",
}

/** One key's mode in words. An OWN scope bounded to projects says so (lib/access.ts `covers`). Unknown modes: null. */
export function accessModeWords(view: AccessPermissionView): string | null {
  switch (view.mode) {
    case "OFF":
      return "Off"
    case "OWN":
      return view.clientIds.length > 0 ? "Own tasks in the selected projects" : "Own tasks"
    case "PROJECTS":
      // QA S6 (BUG-S6-010): the same words the picker uses to set it (`member-permissions-panel`).
      return "Selected projects"
    case "WORKSPACE":
      return "Whole folder"
    default:
      return null
  }
}

/** "Workload: Own tasks · Calendar: Off · Analytics: Off", then money, then edits — only the keys the API sent. */
export function accessLines(access: MyAccessResponse | null | undefined): string[] {
  const permissions = access?.permissions
  if (!permissions) return []
  return ACCESS_GROUPS.map((keys) =>
    keys
      .flatMap((key) => {
        const view = permissions[key]
        const words = view ? accessModeWords(view) : null
        return words ? [`${ACCESS_KEY_LABELS[key]}: ${words}`] : []
      })
      .join(" · ")
  ).filter((line) => line !== "")
}

/** "Ask Linh Tran to change your access." / "Ask A, B or C …" — null without a name to give. */
export function askOwnersLine(names: string[], boardName?: string | null): string | null {
  const unique = [...new Set(names.filter((name) => name.trim() !== ""))]
  if (unique.length === 0) return null
  const list = unique.length === 1 ? unique[0] : `${unique.slice(0, -1).join(", ")} or ${unique[unique.length - 1]}`
  return `Ask ${list} to change your access${boardName ? ` on ${boardName}` : ""}.`
}

export interface AgencyRoleSummary {
  role: RoleWord
  /** "All folders", the one folder's name, or null for "Mixed roles". */
  scope: string | null
  /**
   * "Editor in Tháng 9/2026 · Supervisor in Tháng 10/2026" — only with two boards or more. Boards that share a role are
   * listed together ("Editor in Tháng 9/2026, Tháng 10/2026"), in the order the server lists the boards.
   */
  boardsLine: string | null
}

/**
 * The agency-wide tag: one role on every board, or "Mixed roles" (review #20). Null without a board. With a single
 * board the scope is that board's name: the most exact truth (the person may not be on the agency's other boards).
 */
export function agencyRoleSummary(boards: Pick<FolderResponse, "name" | "myRole">[]): AgencyRoleSummary | null {
  const known = boards.flatMap((board) => {
    const word = BOARD_ROLE_WORDS[board.myRole]
    return word ? [{ name: board.name, word }] : []
  })
  if (known.length === 0) return null
  if (known.length === 1) return { role: known[0].word, scope: known[0].name, boardsLine: null }
  const byRole = new Map<RoleWord, string[]>()
  for (const board of known) byRole.set(board.word, [...(byRole.get(board.word) ?? []), board.name])
  const boardsLine = [...byRole].map(([word, names]) => `${word} in ${names.join(", ")}`).join(" · ")
  return byRole.size === 1
    ? { role: known[0].word, scope: "All folders", boardsLine }
    : { role: "Mixed roles", scope: null, boardsLine }
}

/**
 * Agency-wide pages (PLAN §5 WP2.B: Global View, HQ, Storage, Salary/My pay, Action Items, Discussions), plus the
 * agency's own settings and billing and the person's own pages. Every other page acts on the board in the address or,
 * without one, on the active board the shell keeps — so the top bar names that board there, as before.
 */
const AGENCY_WIDE_PREFIXES = [
  "/dashboard/tasks",
  "/dashboard/hq",
  "/dashboard/files",
  "/dashboard/salary",
  "/dashboard/inbox",
  "/dashboard/discussions",
  "/dashboard/settings/team",
  "/dashboard/settings/billing",
  "/dashboard/profile",
  "/dashboard/notifications",
  "/dashboard/my-invitations",
]

export function isAgencyWidePage(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "")
  if (path === "/dashboard" || path === "") return true
  return AGENCY_WIDE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
}

/** The standalone task page (`/dashboard/tasks/<id>/review`): a board page whose board is the task's. */
const TASK_PAGE = /^\/dashboard\/tasks\/([^/]+)\/review\/?$/

export type TopBarScope = { kind: "board"; boardId: string } | { kind: "task"; taskId: string } | { kind: "agency" }

/**
 * Which kind of page the top bar is on. A board named by the address (`/dashboard/folders/<id>`, `?folderScope=`, a
 * project or brand folder) wins; then the task page; then the agency-wide list; anything else is the active board's.
 */
export function topBarScope(pathname: string, selectedFolderId: string | null, activeBoardId: string | null): TopBarScope {
  if (selectedFolderId) return { kind: "board", boardId: selectedFolderId }
  const task = TASK_PAGE.exec(pathname)
  if (task) {
    let taskId = task[1]
    try {
      taskId = decodeURIComponent(taskId)
    } catch {
      // Keep the raw segment.
    }
    return { kind: "task", taskId }
  }
  if (isAgencyWidePage(pathname) || !activeBoardId) return { kind: "agency" }
  return { kind: "board", boardId: activeBoardId }
}

// ---- Reads: the board's Owners (names) and a task page's board. Shared by the top bar and the account menu, so the
// second one mounted reuses the first one's answer. Names of a board's Owners are readable by any member of it
// (WorkspaceServiceImpl.getMembers, ProfileServiceImpl.getProfileMembers); nothing about pay or access is kept here.

const READ_TTL_MS = 60_000
interface Entry<T> {
  at: number
  promise: Promise<T>
}
const ownerNamesCache = new Map<string, Entry<string[]>>()
const taskBoardCache = new Map<string, Entry<string>>()

function cachedRead<T>(cache: Map<string, Entry<T>>, key: string, read: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < READ_TTL_MS) return hit.promise
  const entry: Entry<T> = { at: Date.now(), promise: read() }
  cache.set(key, entry)
  // A failed read is not kept: the next mount asks again.
  entry.promise.catch(() => {
    if (cache.get(key) === entry) cache.delete(key)
  })
  return entry.promise
}

/** Forget every shared read (tests). */
export function resetTopBarRoleReads() {
  ownerNamesCache.clear()
  taskBoardCache.clear()
}

async function readOwnerNames(profileId: string, boardId: string): Promise<string[]> {
  const [board, agency] = await Promise.all([getWorkspaceMembers(boardId), getProfileMembers(profileId)])
  const names = new Map(agency.data.map((member) => [member.userId, member.displayName || member.username || ""]))
  return board.data.filter((member) => member.role === "OWNER").flatMap((member) => {
    const name = names.get(member.userId)
    return name ? [name] : []
  })
}

/** The board's Owners by name; null while unknown (loading or failed), so the (?) then names nobody. */
function useBoardOwnerNames(profileId: string | null, boardId: string | null): string[] | null {
  const key = profileId && boardId ? `${profileId}|${boardId}` : null
  const [state, setState] = useState<{ key: string; names: string[] | null } | null>(null)
  useEffect(() => {
    if (!key || !profileId || !boardId) return
    let cancelled = false
    cachedRead(ownerNamesCache, key, () => readOwnerNames(profileId, boardId))
      .then((names) => {
        if (!cancelled) setState({ key, names })
      })
      .catch(() => {
        if (!cancelled) setState({ key, names: null })
      })
    return () => {
      cancelled = true
    }
  }, [key, profileId, boardId])
  return state && state.key === key ? state.names : null
}

/** The task page's board: undefined while reading, null when it can't be read. */
function useTaskBoardId(taskId: string | null): string | null | undefined {
  const [state, setState] = useState<{ taskId: string; boardId: string | null } | null>(null)
  useEffect(() => {
    if (!taskId) return
    let cancelled = false
    cachedRead(taskBoardCache, taskId, async () => (await getTask(taskId)).data.workspaceId)
      .then((boardId) => {
        if (!cancelled) setState({ taskId, boardId })
      })
      .catch(() => {
        if (!cancelled) setState({ taskId, boardId: null })
      })
    return () => {
      cancelled = true
    }
  }, [taskId])
  if (!taskId) return null
  return state && state.taskId === taskId ? state.boardId : undefined
}

export interface TopBarRoleTag {
  role: RoleWord
  scope: string | null
  /** Paragraphs for the tag's one (?): the boards (agency-wide), the access of the board in scope, whom to ask. */
  help: string[]
}

export interface TopBarRoleView {
  scope: TopBarScope
  /** The board this page stands in (board and task pages) when it is known and the viewer is on it. */
  board: FolderResponse | null
  /** Null while unknown: nothing is shown rather than a guess. */
  tag: TopBarRoleTag | null
}

/**
 * The top bar's role for the current page. Reads the shell's workspace state; the active board's access is the one the
 * shell keeps fresh, and a task page on another board reads that board's access on its own.
 */
export function useTopBarRole(): TopBarRoleView {
  const pathname = usePathname()
  const { workspaces, profileFolders, workspaceId, selectedFolderId, access } = useActiveWorkspace()
  const scope = topBarScope(pathname, selectedFolderId, workspaceId)

  const taskBoardId = useTaskBoardId(scope.kind === "task" ? scope.taskId : null)
  const pageBoardId = scope.kind === "board" ? scope.boardId : scope.kind === "task" ? taskBoardId ?? null : null
  const pageBoard = pageBoardId ? workspaces.find((folder) => folder.id === pageBoardId) ?? null : null
  // A task page whose task can't be read (or isn't on one of the viewer's boards) falls back to the agency-wide tag.
  const agencyWide = scope.kind === "agency" || (scope.kind === "task" && taskBoardId !== undefined && !pageBoard)
  const waiting = scope.kind === "task" && taskBoardId === undefined

  // The board in scope: the page's board, or on an agency-wide page the active board (its access is what the
  // board-scoped parts of those pages read).
  const scopeBoard = agencyWide ? workspaces.find((folder) => folder.id === workspaceId) ?? null : pageBoard
  const otherBoard = useEffectiveAccess(scopeBoard && scopeBoard.id !== workspaceId ? scopeBoard.id : null)
  const scopeAccess = scopeBoard ? (scopeBoard.id === workspaceId ? access : otherBoard.access) : null
  const ownerNames = useBoardOwnerNames(scopeBoard?.profileId ?? null, scopeBoard?.id ?? null)

  if (waiting) return { scope, board: null, tag: null }

  function boardHelp(board: FolderResponse, nameBoardInAsk: boolean): string[] {
    const lines = accessLines(scopeAccess)
    // The board's Owner is the one to ask; an Owner of this board is not told to ask anyone.
    const ask = board.myRole === "OWNER" ? null : askOwnersLine(ownerNames ?? [], nameBoardInAsk ? board.name : null)
    return [...(lines.length > 0 ? [`Your access on ${board.name}:`, ...lines] : []), ...(ask ? [ask] : [])]
  }

  if (!agencyWide) {
    const word = pageBoard ? BOARD_ROLE_WORDS[pageBoard.myRole] : undefined
    if (!pageBoard || !word) return { scope, board: pageBoard, tag: null }
    return { scope, board: pageBoard, tag: { role: word, scope: pageBoard.name, help: boardHelp(pageBoard, false) } }
  }

  const summary = agencyRoleSummary(profileFolders)
  if (!summary) return { scope, board: null, tag: null }
  const severalBoards = summary.boardsLine !== null
  const help = [
    ...(summary.boardsLine ? [summary.boardsLine] : []),
    ...(scopeBoard && profileFolders.some((folder) => folder.id === scopeBoard.id) ? boardHelp(scopeBoard, severalBoards) : []),
  ]
  return { scope, board: null, tag: { role: summary.role, scope: summary.scope, help } }
}

/** The tag itself, from a view the caller already holds (the top bar also needs the board for its breadcrumb). */
export function TopBarRoleTagView({ tag, className }: { tag: TopBarRoleTag | null; className?: string }) {
  if (!tag) return null
  return <RoleTag role={tag.role} scope={tag.scope} help={tag.help} className={className} />
}

/** The viewer's role for the current page, with its (?) — the account menu's header on phones. */
export default function TopBarRole({ className }: { className?: string }) {
  const { tag } = useTopBarRole()
  return <TopBarRoleTagView tag={tag} className={className} />
}
