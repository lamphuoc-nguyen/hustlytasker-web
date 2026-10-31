"use client"

import { useEffect, useRef, useState } from "react"

import { ApiError, getProfileMembers, getWorkspaceMembers } from "@/lib/api"
import type { ProfileMemberResponse, WorkspaceMemberResponse } from "@/lib/api"
import { TASK_ASSIGNEE_SET_EVENT, type TaskAssigneeSet } from "@/lib/task-events"

export interface WorkspaceMemberRow {
  userId: string
  role: WorkspaceMemberResponse["role"]
  username: string | null
  displayName: string | null
  avatarUrl: string | null
  /** Joined through a task assignment: see `WorkspaceMemberResponse.assignedOnly`. */
  assignedOnly?: boolean
}

export function memberDisplayName(member: WorkspaceMemberRow): string {
  return member.displayName || member.username || member.userId
}

/**
 * Merges `/workspaces/{id}/members` (role/joinedAt) with
 * `/profiles/{id}/members` (username/displayName/avatarUrl) into one roster —
 * same merge members-view.tsx does, shared here for assignee pickers.
 *
 * Assigning someone in the agency adds them to the folder, so a task can name a person this roster doesn't hold yet: it
 * reads again when that happens, with the old rows on screen until the new ones arrive.
 */
export function useWorkspaceMembers(profileId: string | null, workspaceId: string | null) {
  const [members, setMembers] = useState<WorkspaceMemberRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [refreshToken, setRefreshToken] = useState(0)
  /** The rows behind `members`, for the event below and to tell a refresh from a first read of this folder. */
  const held = useRef<{ key: string; userIds: Set<string> } | null>(null)

  useEffect(() => {
    if (!workspaceId) return
    function onAssigneeSet(event: Event) {
      const { detail } = event as CustomEvent<TaskAssigneeSet>
      if (detail.workspaceId !== workspaceId || held.current?.userIds.has(detail.assigneeId) !== false) return
      setRefreshToken((token) => token + 1)
    }
    window.addEventListener(TASK_ASSIGNEE_SET_EVENT, onAssigneeSet)
    return () => window.removeEventListener(TASK_ASSIGNEE_SET_EVENT, onAssigneeSet)
  }, [workspaceId])

  useEffect(() => {
    let cancelled = false
    const key = `${profileId}:${workspaceId}`

    async function load() {
      if (!profileId || !workspaceId) {
        held.current = null
        setMembers([])
        setLoading(false)
        return
      }
      const refreshing = held.current?.key === key
      if (!refreshing) {
        held.current = null
        setLoading(true)
        setError(null)
      }
      try {
        const [workspaceRes, profileRes] = await Promise.all([
          getWorkspaceMembers(workspaceId),
          getProfileMembers(profileId),
        ])
        if (cancelled) return
        const profileById = new Map<string, ProfileMemberResponse>(
          profileRes.data.map((m) => [m.userId, m])
        )
        const rows = workspaceRes.data.map((m) => {
          const info = profileById.get(m.userId)
          return {
            userId: m.userId,
            role: m.role,
            username: info?.username ?? null,
            displayName: info?.displayName ?? null,
            avatarUrl: info?.avatarUrl ?? null,
            assignedOnly: m.assignedOnly,
          }
        })
        held.current = { key, userIds: new Set(rows.map((row) => row.userId)) }
        setMembers(rows)
      } catch (err) {
        if (cancelled || refreshing) return
        setError(err instanceof ApiError ? err.message : "Failed to load members.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [profileId, workspaceId, refreshToken])

  return { members, loading, error }
}
