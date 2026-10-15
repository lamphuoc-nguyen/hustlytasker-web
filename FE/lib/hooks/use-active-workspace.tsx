"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"

import {
  ApiError,
  getCurrentUser,
  getLanding,
  getMyProfiles,
  getProfileWorkspaces,
  getWorkspaceMembers,
} from "@/lib/api"
import type { MyAccessResponse, ProfileResponse, WorkspaceResponse, WorkspaceRole } from "@/lib/api"
import { useEffectiveAccess } from "@/lib/hooks/use-effective-access"

interface ActiveWorkspaceState {
  /** Every Profile (company/team) the caller has ProfileAccess to. */
  profiles: ProfileResponse[]
  /** The Profile that owns the active Workspace. */
  profile: ProfileResponse | null
  /**
   * Every Workspace the caller can access, across ALL of `profiles` — not just
   * the active one. Powers the workspace switcher, so a Workspace the caller
   * was invited/added to under a Profile they don't own still shows up.
   */
  workspaces: WorkspaceResponse[]
  workspaceId: string | null
  /** Caller's WorkspaceRole in `workspaceId` — the real axis the backend authorizes workspace actions on. */
  workspaceRole: WorkspaceRole | null
  loading: boolean
  error: string | null
}

interface ActiveWorkspaceContextValue extends ActiveWorkspaceState {
  /**
   * The caller's effective per-person access in `workspaceId` (video review R0, D1/D6): which views, money and edits they
   * get, resolved by the server. null while loading. Kept fresh by `useEffectiveAccess` (focus, every 60 s, any 1615).
   */
  access: MyAccessResponse | null
  accessLoading: boolean
  /** Re-read `access` now. */
  refreshAccess: () => void
  /** Pass any error of a scoped request: on a 1615 the access is re-read and `true` comes back (close the view). */
  handleAccessError: (err: unknown) => boolean
  reload: () => void
  /** Switch the active workspace to one already present in `workspaces` (persisted so it survives a reload). */
  selectWorkspace: (workspaceId: string) => void
  /** Register a just-created workspace as the active one — the creator is always its OWNER. */
  addWorkspace: (workspace: WorkspaceResponse) => void
  /** Register a just-created profile as the active one — the creator is always its OWNER. */
  addProfile: (profile: ProfileResponse) => void
  /** Apply an edit to one of `profiles` (a rename, a new logo) without reloading everything. */
  updateProfile: (profileId: string, changes: Partial<Pick<ProfileResponse, "name" | "logoUrl" | "bannerUrl">>) => void
  /**
   * Make `workspaceId` the active workspace, re-fetching every Profile the
   * caller can access first — unlike `selectWorkspace`, this also picks up a
   * Workspace/Profile that only just became visible (e.g. right after
   * accepting an invitation), which isn't in `workspaces` yet.
   */
  switchToWorkspace: (workspaceId: string) => Promise<void>
}

const ActiveWorkspaceContext = createContext<ActiveWorkspaceContextValue | null>(null)

const STORAGE_KEY = "hustlytasker:activeWorkspaceId"

function readPreferredWorkspaceId(): string | null {
  if (typeof window === "undefined") return null
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function writePreferredWorkspaceId(workspaceId: string) {
  try {
    window.localStorage.setItem(STORAGE_KEY, workspaceId)
  } catch {
    // Private browsing / storage disabled — the pick just won't survive a reload.
  }
}

/** Fetches every Workspace across every given Profile, flattened into one list. */
async function fetchAllWorkspaces(profiles: ProfileResponse[]): Promise<WorkspaceResponse[]> {
  const perProfile = await Promise.all(profiles.map((p) => getProfileWorkspaces(p.id)))
  return perProfile.flatMap((res) => res.data)
}

/**
 * Resolves every Profile + Workspace the caller can access, and picks an
 * active one: the last locally-selected workspace (if still valid, in any
 * Profile) or the backend's "landing" workspace in the caller's default
 * Profile otherwise. Mount `ActiveWorkspaceProvider` once near the top of the
 * authenticated app — every `useActiveWorkspace()` call below it shares this
 * same state, so switching workspaces here is reflected everywhere.
 */
export function ActiveWorkspaceProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ActiveWorkspaceState>({
    profiles: [],
    profile: null,
    workspaces: [],
    workspaceId: null,
    workspaceRole: null,
    loading: true,
    error: null,
  })
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function load() {
      setState((prev) => ({ ...prev, loading: true, error: null }))
      try {
        const { data: profiles } = await getMyProfiles()
        if (cancelled) return

        if (profiles.length === 0) {
          setState({ profiles: [], profile: null, workspaces: [], workspaceId: null, workspaceRole: null, loading: false, error: null })
          return
        }

        const workspaces = await fetchAllWorkspaces(profiles)
        if (cancelled) return

        const preferredId = readPreferredWorkspaceId()
        const preferred = preferredId ? workspaces.find((w) => w.id === preferredId) : undefined

        let profile: ProfileResponse
        let workspaceId: string | null
        let workspaceRole: WorkspaceRole | null

        if (preferred) {
          profile = profiles.find((p) => p.id === preferred.profileId) ?? profiles[0]
          workspaceId = preferred.id
          workspaceRole = await resolveWorkspaceRole(workspaceId)
          if (cancelled) return
        } else {
          profile = profiles.find((p) => p.role === "OWNER" || p.role === "ADMIN") ?? profiles[0]
          const { data: landing } = await getLanding(profile.id)
          if (cancelled) return
          workspaceId = landing.workspaceId
          workspaceRole = landing.role
        }

        setState({ profiles, profile, workspaces, workspaceId, workspaceRole, loading: false, error: null })
      } catch (err) {
        if (cancelled) return
        const message = err instanceof ApiError ? err.message : "Failed to load workspace."
        setState({ profiles: [], profile: null, workspaces: [], workspaceId: null, workspaceRole: null, loading: false, error: message })
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [reloadToken])

  const reload = useCallback(() => setReloadToken((t) => t + 1), [])

  const selectWorkspace = useCallback((workspaceId: string) => {
    setState((prev) => {
      if (prev.workspaceId === workspaceId) return prev
      const workspace = prev.workspaces.find((w) => w.id === workspaceId)
      const owningProfile = prev.profiles.find((p) => p.id === workspace?.profileId) ?? prev.profile
      if (!owningProfile) return prev
      writePreferredWorkspaceId(workspaceId)
      return { ...prev, profile: owningProfile, workspaceId, workspaceRole: null }
    })
    resolveWorkspaceRole(workspaceId).then((role) => {
      setState((prev) => (prev.workspaceId === workspaceId ? { ...prev, workspaceRole: role } : prev))
    })
  }, [])

  const addWorkspace = useCallback((workspace: WorkspaceResponse) => {
    setState((prev) => {
      if (!prev.profile) return prev
      writePreferredWorkspaceId(workspace.id)
      return {
        ...prev,
        workspaces: [...prev.workspaces, workspace],
        workspaceId: workspace.id,
        workspaceRole: "OWNER",
      }
    })
  }, [])

  const addProfile = useCallback((profile: ProfileResponse) => {
    setState((prev) => ({
      ...prev,
      profiles: [...prev.profiles, profile],
      profile,
      workspaceId: null,
      workspaceRole: null,
    }))
  }, [])

  const updateProfile = useCallback(
    (profileId: string, changes: Partial<Pick<ProfileResponse, "name" | "logoUrl" | "bannerUrl">>) => {
      setState((prev) => ({
        ...prev,
        profiles: prev.profiles.map((p) => (p.id === profileId ? { ...p, ...changes } : p)),
        profile: prev.profile?.id === profileId ? { ...prev.profile, ...changes } : prev.profile,
      }))
    },
    []
  )

  const switchToWorkspace = useCallback(async (workspaceId: string) => {
    setState((prev) => ({ ...prev, loading: true, error: null }))
    try {
      const { data: profiles } = await getMyProfiles()
      const workspaces = await fetchAllWorkspaces(profiles)
      const workspace = workspaces.find((w) => w.id === workspaceId)
      const owningProfile = profiles.find((p) => p.id === workspace?.profileId)

      if (!workspace || !owningProfile) {
        // Not visible yet (e.g. eventual consistency) — at least refresh the switcher.
        setState((prev) => ({ ...prev, profiles, workspaces, loading: false }))
        return
      }

      writePreferredWorkspaceId(workspaceId)
      const workspaceRole = await resolveWorkspaceRole(workspaceId)
      setState({ profiles, profile: owningProfile, workspaces, workspaceId, workspaceRole, loading: false, error: null })
    } catch (err) {
      const message = err instanceof ApiError ? err.message : "Failed to switch workspace."
      setState((prev) => ({ ...prev, loading: false, error: message }))
    }
  }, [])

  const { access, loading: accessLoading, refresh: refreshAccess, handleAccessError } = useEffectiveAccess(state.workspaceId)

  const value = useMemo(
    () => ({
      ...state,
      access,
      accessLoading,
      refreshAccess,
      handleAccessError,
      reload,
      selectWorkspace,
      addWorkspace,
      addProfile,
      updateProfile,
      switchToWorkspace,
    }),
    [
      state,
      access,
      accessLoading,
      refreshAccess,
      handleAccessError,
      reload,
      selectWorkspace,
      addWorkspace,
      addProfile,
      updateProfile,
      switchToWorkspace,
    ]
  )

  return <ActiveWorkspaceContext.Provider value={value}>{children}</ActiveWorkspaceContext.Provider>
}

async function resolveWorkspaceRole(workspaceId: string): Promise<WorkspaceRole | null> {
  try {
    const [{ data: me }, { data: members }] = await Promise.all([
      getCurrentUser(),
      getWorkspaceMembers(workspaceId),
    ])
    return members.find((m) => m.userId === me.id)?.role ?? null
  } catch {
    return null
  }
}

export function useActiveWorkspace() {
  const ctx = useContext(ActiveWorkspaceContext)
  if (!ctx) {
    throw new Error("useActiveWorkspace must be used within ActiveWorkspaceProvider")
  }
  return ctx
}
