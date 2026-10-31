"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import {
  getClients, getCommentUnreadCounts, getMyAccess, getProfileMembers, getProjectFolders,
  getTaskMediaSummary, getWorkspaceMembers, getWorkspaceSettings,
  type ClientResponse, type MyAccessResponse, type ProjectFolderResponse, type TaskListItemResponse,
  type TaskMediaSummaryResponse, type WorkspaceSettingsResponse,
} from "@/lib/api"
import { ACCESS_DENIED_EVENT } from "@/lib/api/client"
import { getAllProfileTasks } from "@/lib/api/profile-tasks"
import { getProfileFolders, type ProfileFolder } from "@/lib/api/profile-folders"
import { apiErrorMessage } from "@/lib/api-error-messages"
import type { ClientNode } from "@/lib/hooks/use-client-tree"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import { settleLimited } from "@/lib/settle-limited"
import { TASK_ASSIGNEE_SET_EVENT, TASKS_CHANGED_EVENT, type TaskAssigneeSet } from "@/lib/task-events"

/** A folder costs five reads and an agency can hold many, so they go a few folders at a time. */
const FOLDERS_AT_ONCE = 4

export interface GlobalFolderContext {
  folder: ProfileFolder
  access: MyAccessResponse
  members: WorkspaceMemberRow[]
  settings: WorkspaceSettingsResponse
  clients: ClientResponse[]
  byId: Map<number, ClientNode>
  foldersByClient: Map<number, ProjectFolderResponse[]>
}

export function indexFolderClients(clients: ClientResponse[], folders: ProjectFolderResponse[]) {
  const byId = new Map<number, ClientNode>()
  function visit(client: ClientResponse): ClientNode {
    const node: ClientNode = { id: client.id, name: client.name, parentId: client.parentId,
      brandFolderId: client.brandFolderId, raw: client, children: (client.subsidiaries ?? []).map(visit) }
    byId.set(node.id, node)
    return node
  }
  clients.forEach(visit)
  const foldersByClient = new Map<number, ProjectFolderResponse[]>()
  for (const folder of folders) foldersByClient.set(folder.clientId, [...(foldersByClient.get(folder.clientId) ?? []), folder])
  return { byId, foldersByClient }
}

export function commonFolderMembers(contexts: GlobalFolderContext[], tasks: readonly TaskListItemResponse[]) {
  const ids = new Set(tasks.map(task => task.workspaceId))
  const chosen = contexts.filter(context => ids.has(context.folder.id))
  if (chosen.length !== ids.size || chosen.length === 0) return []
  return chosen[0].members.filter(member => chosen.every(context => context.members.some(other => other.userId === member.userId)))
}

/** Media and unread counts for `tasks`. A failed batch leaves its rows without them; the rows still show. */
export async function readTaskExtras(tasks: readonly TaskListItemResponse[], isCurrent: () => boolean = () => true) {
  const media: Record<string, TaskMediaSummaryResponse> = {}
  const unread: Record<string, number> = {}
  const idsByFolder = new Map<string, string[]>()
  for (const task of tasks) {
    const ids = idsByFolder.get(task.workspaceId)
    if (ids) ids.push(task.id)
    else idsByFolder.set(task.workspaceId, [task.id])
  }
  // Enrichment uses the source folder, never the last folder selected before opening Global.
  await settleLimited([...idsByFolder], FOLDERS_AT_ONCE, async ([folderId, ids]) => {
    for (let offset = 0; offset < ids.length && isCurrent(); offset += 100) {
      const batch = ids.slice(offset, offset + 100)
      const [summaries, counts] = await Promise.allSettled([
        getTaskMediaSummary(folderId, batch), getCommentUnreadCounts(folderId, batch),
      ])
      if (summaries.status === "fulfilled") for (const summary of summaries.value) media[summary.taskId] = summary
      if (counts.status === "fulfilled") Object.assign(unread, counts.value.data)
    }
  }, isCurrent)
  return { media, unread }
}

interface GlobalData {
  scope: string
  contexts: GlobalFolderContext[]
  tasks: TaskListItemResponse[]
  media: Record<string, TaskMediaSummaryResponse>
  unread: Record<string, number>
  /** Folders whose reads failed this time. One that had a context keeps it; the tasks of the others are hidden. */
  failedFolders: ProfileFolder[]
  /** The last read failed: everything here is from the one before it. */
  refreshFailed: boolean
  error: string | null
}

const failedResult = (scope: string, error: string): GlobalData =>
  ({ scope, contexts: [], tasks: [], media: {}, unread: {}, failedFolders: [], refreshFailed: false, error })

/**
 * Open tasks unless `includeFinished`. No previous team's or revoked folder's cached rows survive an access failure.
 * One read runs at a time and the rows on screen stay until it answers. A read can outlast the minute between refreshes,
 * so a refresh never restarts it: a large agency would otherwise never see its list.
 */
export function useWorkspaceGlobalData(profileId: string | null, { includeFinished = false }: { includeFinished?: boolean } = {}) {
  const scope = profileId && `${profileId}:${includeFinished ? "all" : "open"}`
  const [result, setResult] = useState<GlobalData | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const sequence = useRef(0)
  const active = useRef(scope)
  // The last good answer in this scope: what a failed read falls back on.
  const shown = useRef<GlobalData | null>(null)
  const running = useRef<Promise<void> | null>(null)
  const queued = useRef<{ promise: Promise<void>; resolve: () => void } | null>(null)
  /** Each folder's roster on screen: an assignee it doesn't hold was just added to the folder (lib/task-events.ts). */
  const rosters = useRef<Map<string, Set<string>>>(new Map())
  const read = useCallback(async () => {
    if (!profileId || !scope) return
    const request = ++sequence.current
    const current = () => request === sequence.current && active.current === scope
    setRefreshing(true)
    try {
      const [{ data: folders }, { data: people }, tasks] = await Promise.all([
        getProfileFolders(profileId), getProfileMembers(profileId),
        getAllProfileTasks(profileId, current, includeFinished ? {} : { finished: false }),
      ])
      if (!current()) return
      const peopleById = new Map(people.map(person => [person.userId, person]))
      const outcomes = await settleLimited(folders, FOLDERS_AT_ONCE, async folder => {
        const [access, members, settings, clients, subfolders] = await Promise.all([
          getMyAccess(folder.id), getWorkspaceMembers(folder.id), getWorkspaceSettings(folder.id),
          getClients(folder.id), getProjectFolders(folder.id),
        ])
        return {
          folder, access: access.data, settings: settings.data, clients: clients.data,
          ...indexFolderClients(clients.data, subfolders.data),
          members: members.data.map(member => {
            const person = peopleById.get(member.userId)
            return { userId: member.userId, role: member.role, username: person?.username ?? null,
              displayName: person?.displayName ?? null, avatarUrl: person?.avatarUrl ?? null }
          }),
        } satisfies GlobalFolderContext
      }, current)
      if (!current()) return
      const earlier = new Map(shown.current?.contexts.map(context => [context.folder.id, context]))
      const contexts: GlobalFolderContext[] = []
      const failedFolders: ProfileFolder[] = []
      outcomes.forEach((outcome, index) => {
        const context = outcome.status === "fulfilled" ? outcome.value : earlier.get(folders[index].id)
        if (context) contexts.push(context)
        if (outcome.status === "rejected") failedFolders.push(folders[index])
      })
      const failure = outcomes.find(outcome => outcome.status === "rejected")
      if (failure && contexts.length === 0) throw failure.reason
      const rights = new Map(contexts.map(context => [context.folder.id, JSON.stringify(context.access)]))
      // Routine refreshes keep open editors mounted. A rights change clears their stale context
      // before slower media enrichment finishes, including revoked money or project access. A folder
      // that only now loads, new or recovered, takes nothing from the rows on screen.
      if (shown.current?.contexts.some(context => rights.get(context.folder.id) !== JSON.stringify(context.access))) {
        shown.current = null
        setResult(null)
      }
      const allowedIds = new Set(contexts.map(context => context.folder.id))
      const visible = tasks.filter(task => allowedIds.has(task.workspaceId))
      const { media, unread } = await readTaskExtras(visible, current)
      if (current()) {
        rosters.current = new Map(contexts.map(context => [context.folder.id, new Set(context.members.map(member => member.userId))]))
        shown.current = { scope, contexts, tasks: visible, media, unread, failedFolders, refreshFailed: false, error: null }
        setResult(shown.current)
      }
    } catch (error) {
      if (current()) setResult(shown.current ? { ...shown.current, refreshFailed: true }
        : failedResult(scope, apiErrorMessage(error, "Could not load your tasks. Please try again.")))
    } finally { if (current()) setRefreshing(false) }
  }, [profileId, includeFinished, scope])
  const begin = useCallback(function begin(): Promise<void> {
    // A write can finish after its scope has gone.
    if (active.current !== scope) return Promise.resolve()
    const run: Promise<void> = read().finally(() => {
      if (running.current !== run) return
      running.current = null
      const next = queued.current
      queued.current = null
      if (next) void begin().then(next.resolve)
    })
    running.current = run
    return run
  }, [read, scope])
  /** The timer and focus: a read already running answers them too. */
  const refresh = useCallback(() => { if (!running.current) void begin() }, [begin])
  /** After a write the running read may have missed it. One more read follows, shared by everyone who asks meanwhile. */
  const reload = useCallback((): Promise<void> => {
    if (!running.current) return begin()
    if (!queued.current) {
      let resolve = () => {}
      const promise = new Promise<void>(done => { resolve = done })
      queued.current = { promise, resolve }
    }
    return queued.current.promise
  }, [begin])

  useEffect(() => {
    active.current = scope
    const cancel = () => {
      sequence.current++
      running.current = null
      shown.current = null
      queued.current?.resolve()
      queued.current = null
    }
    // Subscribe first so a refusal from the initial request is handled by this scope.
    queueMicrotask(refresh)
    const changed = () => { void reload() }
    // Do not recursively retry a denied aggregate request; that would trigger this event forever.
    const denied = () => {
      cancel()
      setRefreshing(false)
      if (scope) setResult(failedResult(scope, "Your access changed. Refresh to load the folders you can still access."))
    }
    const assigneeSet = (event: Event) => {
      const { workspaceId, assigneeId } = (event as CustomEvent<TaskAssigneeSet>).detail
      if (rosters.current.get(workspaceId)?.has(assigneeId) === false) changed()
    }
    const timer = window.setInterval(() => { if (!document.hidden) refresh() }, 60_000)
    window.addEventListener("focus", refresh)
    window.addEventListener(ACCESS_DENIED_EVENT, denied)
    window.addEventListener(TASKS_CHANGED_EVENT, changed)
    window.addEventListener(TASK_ASSIGNEE_SET_EVENT, assigneeSet)
    return () => {
      active.current = null
      cancel()
      window.clearInterval(timer)
      window.removeEventListener("focus", refresh)
      window.removeEventListener(ACCESS_DENIED_EVENT, denied)
      window.removeEventListener(TASKS_CHANGED_EVENT, changed)
      window.removeEventListener(TASK_ASSIGNEE_SET_EVENT, assigneeSet)
    }
  }, [scope, refresh, reload])
  const current = result?.scope === scope ? result : null
  return { contexts: current?.contexts ?? [], tasks: current?.tasks ?? [], media: current?.media ?? {},
    unread: current?.unread ?? {}, failedFolders: current?.failedFolders ?? [], refreshFailed: current?.refreshFailed ?? false,
    error: current?.error ?? null, loading: Boolean(profileId) && !current, refreshing, reload }
}
