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
import { TASK_ASSIGNEE_SET_EVENT, TASKS_CHANGED_EVENT, type TaskAssigneeSet } from "@/lib/task-events"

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

interface GlobalData {
  profileId: string
  contexts: GlobalFolderContext[]
  tasks: TaskListItemResponse[]
  media: Record<string, TaskMediaSummaryResponse>
  unread: Record<string, number>
  error: string | null
}

/** No previous team's or revoked folder's cached rows survive an access failure. */
export function useWorkspaceGlobalData(profileId: string | null) {
  const [result, setResult] = useState<GlobalData | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const sequence = useRef(0)
  const active = useRef(profileId)
  const publishedAccess = useRef<{ profileId: string; signature: string } | null>(null)
  /** Each folder's roster on screen: an assignee it doesn't hold was just added to the folder (lib/task-events.ts). */
  const rosters = useRef<Map<string, Set<string>>>(new Map())
  const reload = useCallback(async () => {
    if (!profileId || active.current !== profileId) return
    const request = ++sequence.current
    const current = () => request === sequence.current && active.current === profileId
    setRefreshing(true)
    try {
      const [{ data: folders }, { data: people }, tasks] = await Promise.all([
        getProfileFolders(profileId), getProfileMembers(profileId), getAllProfileTasks(profileId, current),
      ])
      if (!current()) return
      const peopleById = new Map(people.map(person => [person.userId, person]))
      const contexts = await Promise.all(folders.map(async folder => {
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
      }))
      if (!current()) return
      const accessSignature = JSON.stringify(contexts
        .map(context => [context.folder.id, context.access])
        .sort(([left], [right]) => String(left).localeCompare(String(right))))
      // Routine refreshes keep open editors mounted. A rights change clears their stale context
      // before slower media enrichment finishes, including revoked money or project access.
      if (publishedAccess.current?.profileId === profileId && publishedAccess.current.signature !== accessSignature) {
        setResult(null)
      }
      const allowedIds = new Set(contexts.map(context => context.folder.id))
      const visible = tasks.filter(task => allowedIds.has(task.workspaceId))
      const media: Record<string, TaskMediaSummaryResponse> = {}
      const unread: Record<string, number> = {}
      // Enrichment uses the source folder, never the last folder selected before opening Global.
      await Promise.all(contexts.map(async context => {
        const ids = visible.filter(task => task.workspaceId === context.folder.id).map(task => task.id)
        for (let offset = 0; offset < ids.length && current(); offset += 100) {
          const batch = ids.slice(offset, offset + 100)
          const [summaries, counts] = await Promise.allSettled([
            getTaskMediaSummary(context.folder.id, batch), getCommentUnreadCounts(context.folder.id, batch),
          ])
          if (summaries.status === "fulfilled") for (const summary of summaries.value) media[summary.taskId] = summary
          if (counts.status === "fulfilled") Object.assign(unread, counts.value.data)
        }
      }))
      if (current()) {
        publishedAccess.current = { profileId, signature: accessSignature }
        rosters.current = new Map(contexts.map(context => [context.folder.id, new Set(context.members.map(member => member.userId))]))
        setResult({ profileId, contexts, tasks: visible, media, unread, error: null })
      }
    } catch (error) {
      if (current()) setResult({ profileId, contexts: [], tasks: [], media: {}, unread: {},
        error: apiErrorMessage(error, "Could not load all folders. Please try again.") })
    } finally { if (current()) setRefreshing(false) }
  }, [profileId])

  useEffect(() => {
    active.current = profileId
    // Subscribe first so a refusal from the initial request is handled by this scope.
    queueMicrotask(() => { void reload() })
    const refresh = () => { void reload() }
    // Do not recursively retry a denied aggregate request; that would trigger this event forever.
    const denied = () => {
      sequence.current++
      setRefreshing(false)
      if (profileId) setResult({ profileId, contexts: [], tasks: [], media: {}, unread: {}, error: "Your access changed. Refresh to load the folders you can still access." })
    }
    const assigneeSet = (event: Event) => {
      const { workspaceId, assigneeId } = (event as CustomEvent<TaskAssigneeSet>).detail
      if (rosters.current.get(workspaceId)?.has(assigneeId) === false) refresh()
    }
    const timer = window.setInterval(() => { if (!document.hidden) refresh() }, 60_000)
    window.addEventListener("focus", refresh)
    window.addEventListener(ACCESS_DENIED_EVENT, denied)
    window.addEventListener(TASKS_CHANGED_EVENT, refresh)
    window.addEventListener(TASK_ASSIGNEE_SET_EVENT, assigneeSet)
    return () => {
      active.current = null
      window.clearInterval(timer)
      window.removeEventListener("focus", refresh)
      window.removeEventListener(ACCESS_DENIED_EVENT, denied)
      window.removeEventListener(TASKS_CHANGED_EVENT, refresh)
      window.removeEventListener(TASK_ASSIGNEE_SET_EVENT, assigneeSet)
    }
  }, [profileId, reload])
  const current = result?.profileId === profileId ? result : null
  return { contexts: current?.contexts ?? [], tasks: current?.tasks ?? [], media: current?.media ?? {},
    unread: current?.unread ?? {}, error: current?.error ?? null, loading: Boolean(profileId) && !current, refreshing, reload }
}
