"use client"

import { useEffect, useState } from "react"

import { ApiError, getProfileMembers, getWorkspaceMembers } from "@/lib/api"
import type { ProfileMemberResponse, WorkspaceMemberResponse } from "@/lib/api"

export interface WorkspaceMemberRow {
  userId: string
  role: WorkspaceMemberResponse["role"]
  username: string | null
  displayName: string | null
  avatarUrl: string | null
}

export function memberDisplayName(member: WorkspaceMemberRow): string {
  return member.displayName || member.username || member.userId
}

/**
 * Merges `/workspaces/{id}/members` (role/joinedAt) with
 * `/profiles/{id}/members` (username/displayName/avatarUrl) into one roster —
 * same merge members-view.tsx does, shared here for assignee pickers.
 */
export function useWorkspaceMembers(profileId: string | null, workspaceId: string | null) {
  const [members, setMembers] = useState<WorkspaceMemberRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      if (!profileId || !workspaceId) {
        setMembers([])
        setLoading(false)
        return
      }
      setLoading(true)
      setError(null)
      try {
        const [workspaceRes, profileRes] = await Promise.all([
          getWorkspaceMembers(workspaceId),
          getProfileMembers(profileId),
        ])
        if (cancelled) return
        const profileById = new Map<string, ProfileMemberResponse>(
          profileRes.data.map((m) => [m.userId, m])
        )
        setMembers(
          workspaceRes.data.map((m) => {
            const info = profileById.get(m.userId)
            return {
              userId: m.userId,
              role: m.role,
              username: info?.username ?? null,
              displayName: info?.displayName ?? null,
              avatarUrl: info?.avatarUrl ?? null,
            }
          })
        )
      } catch (err) {
        if (cancelled) return
        setError(err instanceof ApiError ? err.message : "Failed to load members.")
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [profileId, workspaceId])

  return { members, loading, error }
}
