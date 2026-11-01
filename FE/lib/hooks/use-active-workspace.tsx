"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useSearchParams } from "next/navigation"
import { ApiError, getMyProfiles, selectProfile } from "@/lib/api"
import type { MyAccessResponse, ProfileResponse, WorkspaceResponse, WorkspaceRole } from "@/lib/api"
import { getProfileFolders, type FolderResponse } from "@/lib/api/profile-folders"
import { getProfileTasks, type ProfileTasksParams } from "@/lib/api/profile-tasks"
import { folderScopeFromLocation } from "@/lib/folder-navigation"
import { useEffectiveAccess } from "@/lib/hooks/use-effective-access"

interface ActiveWorkspaceState {
  profiles: ProfileResponse[]
  profile: ProfileResponse | null
  /** Accessible source folders across teams; membership-filtered by the server. */
  workspaces: FolderResponse[]
  workspaceId: string | null
  workspaceRole: WorkspaceRole | null
  loading: boolean
  error: string | null
}

interface ActiveWorkspaceContextValue extends ActiveWorkspaceState {
  profileFolders: FolderResponse[]
  /** URL-selected root folder; null on the team's Global View. */
  selectedFolderId: string | null
  access: MyAccessResponse | null
  accessLoading: boolean
  refreshAccess: () => void
  handleAccessError: (err: unknown) => boolean
  reload: () => void
  /** Select a source context; navigation is explicit at the caller. */
  selectFolder: (workspaceId: string) => void
  selectWorkspace: (workspaceId: string) => void
  /** Updates the server-side active profile, then the caller opens Global View. */
  selectTeam: (profileId: string) => Promise<void>
  /** Opens an agency the user just joined: reads their agencies and folders again first. It may hold no folder of theirs. */
  joinTeam: (profileId: string) => Promise<void>
  addWorkspace: (workspace: WorkspaceResponse) => void
  addProfile: (profile: ProfileResponse) => void
  updateProfile: (profileId: string, changes: Partial<Pick<ProfileResponse, "name" | "logoUrl" | "bannerUrl">>) => void
  switchToWorkspace: (workspaceId: string) => Promise<void>
}

const ActiveWorkspaceContext = createContext<ActiveWorkspaceContextValue | null>(null)
const STORAGE_KEY = "hustlytasker:activeWorkspaceId"
const PROFILE_STORAGE_KEY = "hustlytasker:activeProfileId"

function readPreference(key: string): string | null {
  if (typeof window === "undefined") return null
  try { return window.localStorage.getItem(key) } catch { return null }
}
function writePreference(key: string, value: string) {
  try { window.localStorage.setItem(key, value) } catch { /* Storage can be unavailable. */ }
}
async function readAccessibleFolders(profileId: string): Promise<FolderResponse[]> {
  try {
    return (await getProfileFolders(profileId)).data
  } catch (error) {
    // A billing lock removes folder data, while keeping the team's billing page reachable for renewal.
    if (error instanceof ApiError && error.status === 403 && error.code === 1271) return []
    // A missing route during rollout is a service failure, not evidence that the user has no teams.
    if (error instanceof ApiError && error.status === 404) {
      throw new ApiError(404, "Your folders couldn't be loaded. Please retry in a moment. If this continues, contact support.", error.code)
    }
    throw error
  }
}
async function fetchAllWorkspaces(candidates: ProfileResponse[]): Promise<{ profiles: ProfileResponse[]; workspaces: FolderResponse[] }> {
  const staffProfiles = candidates.filter((profile) => profile.status === "ACTIVE"
    && (profile.role === "OWNER" || profile.role === "ADMIN" || profile.role === "USER"))
  const results = await Promise.all(staffProfiles.map(async (profile) => {
    try {
      const workspaces = await readAccessibleFolders(profile.id)
      return { profile, workspaces }
    } catch (error) {
      // One locked/revoked team must not hide the person's other teams. No denied team's cached folders survive.
      if (error instanceof ApiError && error.status === 403) return null
      throw error
    }
  }))
  const accessible = results.filter((result): result is NonNullable<typeof result> => result !== null)
  if (staffProfiles.length > 0 && accessible.length === 0) {
    throw new Error("Your agencies were found, but access to their folders couldn't be verified. Please retry or contact your agency's Owner.")
  }
  return { profiles: accessible.map((result) => result.profile), workspaces: accessible.flatMap((result) => result.workspaces) }
}
const runsTeam = (team: ProfileResponse) => team.role === "OWNER" || team.role === "ADMIN"
/** The team with the most tasks this person can read, or null if none has any. A count that fails counts as none. */
async function teamWithMostTasks(teams: ProfileResponse[], params: ProfileTasksParams) {
  const counts = await Promise.all(teams.map((team) => getProfileTasks(team.id, { ...params, size: 1 })
    .then(({ data }) => data.totalElements, () => 0)))
  const most = Math.max(...counts)
  return most > 0 ? teams[counts.indexOf(most)] : null
}
/**
 * The team to open in a browser that remembers none. Many people own an empty team from signup while their work sits in
 * someone else's, so the first team they run says nothing: open the one with the most to do, else the one with any work.
 * On a tie a team they run comes first. The choice is remembered, so the page doesn't move as the counts do.
 */
async function busiestTeam(profiles: ProfileResponse[], workspaces: FolderResponse[]) {
  const remembered = profiles.some((team) => team.id === readPreference(PROFILE_STORAGE_KEY))
    || workspaces.some((folder) => folder.id === readPreference(STORAGE_KEY))
  const teams = profiles.filter((team) => workspaces.some((folder) => folder.profileId === team.id))
  if (remembered || teams.length < 2) return null
  const ordered = [...teams.filter(runsTeam), ...teams.filter((team) => !runsTeam(team))]
  const busiest = await teamWithMostTasks(ordered, { finished: false }) ?? await teamWithMostTasks(ordered, {})
  if (busiest) writePreference(PROFILE_STORAGE_KEY, busiest.id)
  return busiest
}
function initialSelection(profiles: ProfileResponse[], workspaces: FolderResponse[], busiest: ProfileResponse | null = null) {
  const preferred = workspaces.find((folder) => folder.id === readPreference(STORAGE_KEY))
  const profile = profiles.find((team) => team.id === readPreference(PROFILE_STORAGE_KEY))
    ?? profiles.find((team) => team.id === preferred?.profileId)
    ?? busiest
    ?? profiles.find(runsTeam)
    ?? profiles[0] ?? null
  const folder = preferred?.profileId === profile?.id ? preferred : workspaces.find((item) => item.profileId === profile?.id)
  return { profile, workspaceId: folder?.id ?? null, workspaceRole: folder?.myRole ?? null }
}

/** Teams are the user-facing workspaces. Folders retain existing membership and data IDs. */
export function ActiveWorkspaceProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const requestedFolderId = folderScopeFromLocation(pathname, searchParams)
  const [state, setState] = useState<ActiveWorkspaceState>({
    profiles: [], profile: null, workspaces: [], workspaceId: null, workspaceRole: null, loading: true, error: null,
  })
  const [reloadToken, setReloadToken] = useState(0)
  const requestSeq = useRef(0)
  const switchingTeam = useRef(false)
  useEffect(() => {
    const seq = ++requestSeq.current
    let cancelled = false
    async function load() {
      setState((previous) => ({ ...previous, loading: true, error: null }))
      try {
        const { data: candidates } = await getMyProfiles()
        const { profiles, workspaces } = await fetchAllWorkspaces(candidates)
        const busiest = await busiestTeam(profiles, workspaces)
        if (cancelled || seq !== requestSeq.current) return
        setState({ profiles, workspaces, ...initialSelection(profiles, workspaces, busiest), loading: false, error: null })
      } catch (err) {
        if (cancelled || seq !== requestSeq.current) return
        setState({ profiles: [], profile: null, workspaces: [], workspaceId: null, workspaceRole: null, loading: false,
          error: err instanceof Error && err.message ? err.message : "Failed to load your agencies and folders." })
      }
    }
    void load()
    return () => { cancelled = true }
  }, [reloadToken])

  // Resolve during render: Back/Forward must not expose the previous folder's rights or data.
  const requestedFolder = requestedFolderId ? state.workspaces.find((folder) => folder.id === requestedFolderId) : undefined
  const profile = requestedFolder
    ? state.profiles.find((team) => team.id === requestedFolder.profileId) ?? null
    : state.profile
  const workspaceId = requestedFolderId ? requestedFolder?.id ?? null : state.workspaceId
  const workspaceRole = requestedFolderId ? requestedFolder?.myRole ?? null : state.workspaceRole
  const selectedFolderId = requestedFolderId
    ?? (/^\/dashboard\/(projects|brand-folders)\//.test(pathname) ? workspaceId : null)
  const scopeError = requestedFolderId && !state.loading && !requestedFolder
    ? "This folder is unavailable or you no longer have access." : null
  useEffect(() => {
    if (!requestedFolder || !profile) return
    writePreference(STORAGE_KEY, requestedFolder.id)
    writePreference(PROFILE_STORAGE_KEY, profile.id)
    setState((previous) => previous.workspaceId === requestedFolder.id && previous.profile?.id === profile.id
      ? previous : { ...previous, profile, workspaceId: requestedFolder.id, workspaceRole: requestedFolder.myRole })
  }, [requestedFolder, profile])

  const reload = useCallback(() => setReloadToken((token) => token + 1), [])
  const selectFolder = useCallback((folderId: string) => {
    setState((previous) => {
      const folder = previous.workspaces.find((item) => item.id === folderId)
      const owningProfile = previous.profiles.find((team) => team.id === folder?.profileId)
      if (!folder || !owningProfile) return previous
      writePreference(STORAGE_KEY, folder.id)
      writePreference(PROFILE_STORAGE_KEY, owningProfile.id)
      return { ...previous, profile: owningProfile, workspaceId: folder.id, workspaceRole: folder.myRole, error: null }
    })
  }, [])
  const selectTeam = useCallback(async (profileId: string) => {
    if (switchingTeam.current) return
    const nextProfile = state.profiles.find((team) => team.id === profileId)
    if (!nextProfile) throw new Error("This agency is unavailable.")
    switchingTeam.current = true
    const seq = ++requestSeq.current
    setState((previous) => ({ ...previous, loading: true, error: null }))
    try {
      const folders = await readAccessibleFolders(profileId)
      if (seq !== requestSeq.current) return
      await selectProfile({ profileId })
      if (seq !== requestSeq.current) return
      const preferred = folders.find((item) => item.id === readPreference(STORAGE_KEY)) ?? folders[0]
      writePreference(PROFILE_STORAGE_KEY, profileId)
      if (preferred) writePreference(STORAGE_KEY, preferred.id)
      setState((previous) => ({ ...previous, profile: nextProfile,
        workspaces: [...previous.workspaces.filter((item) => item.profileId !== profileId), ...folders],
        workspaceId: preferred?.id ?? null, workspaceRole: preferred?.myRole ?? null, loading: false, error: null }))
    } catch (err) {
      if (seq === requestSeq.current) setState((previous) => ({ ...previous, loading: false,
        error: err instanceof ApiError ? err.message : "Couldn't switch agency." }))
      throw err
    } finally { switchingTeam.current = false }
  }, [state.profiles])
  const addWorkspace = useCallback((workspace: WorkspaceResponse) => {
    writePreference(STORAGE_KEY, workspace.id)
    writePreference(PROFILE_STORAGE_KEY, workspace.profileId)
    setState((previous) => ({ ...previous,
      profile: previous.profiles.find((team) => team.id === workspace.profileId) ?? previous.profile,
      workspaces: [...previous.workspaces.filter((item) => item.id !== workspace.id), { ...workspace, myRole: "OWNER" }],
      workspaceId: workspace.id, workspaceRole: "OWNER" }))
  }, [])
  const addProfile = useCallback((nextProfile: ProfileResponse) => {
    writePreference(PROFILE_STORAGE_KEY, nextProfile.id)
    setState((previous) => ({ ...previous, profiles: [...previous.profiles, nextProfile], profile: nextProfile,
      workspaceId: null, workspaceRole: null }))
  }, [])
  const updateProfile = useCallback((profileId: string, changes: Partial<Pick<ProfileResponse, "name" | "logoUrl" | "bannerUrl">>) => {
    setState((previous) => ({ ...previous,
      profiles: previous.profiles.map((team) => team.id === profileId ? { ...team, ...changes } : team),
      profile: previous.profile?.id === profileId ? { ...previous.profile, ...changes } : previous.profile }))
  }, [])
  const switchToWorkspace = useCallback(async (folderId: string) => {
    const seq = ++requestSeq.current
    setState((previous) => ({ ...previous, loading: true, error: null }))
    try {
      const { data: candidates } = await getMyProfiles()
      const { profiles, workspaces } = await fetchAllWorkspaces(candidates)
      if (seq !== requestSeq.current) return
      const folder = workspaces.find((item) => item.id === folderId)
      const owningProfile = profiles.find((team) => team.id === folder?.profileId)
      if (!folder || !owningProfile) throw new Error("This folder is unavailable.")
      await selectProfile({ profileId: owningProfile.id })
      if (seq !== requestSeq.current) return
      writePreference(STORAGE_KEY, folder.id)
      writePreference(PROFILE_STORAGE_KEY, owningProfile.id)
      setState({ profiles, workspaces, profile: owningProfile, workspaceId: folder.id, workspaceRole: folder.myRole,
        loading: false, error: null })
    } catch (err) {
      if (seq !== requestSeq.current) return
      setState((previous) => ({ ...previous, loading: false,
        error: err instanceof ApiError ? err.message : "Couldn't open the folder." }))
    }
  }, [])

  const joinTeam = useCallback(async (profileId: string) => {
    const seq = ++requestSeq.current
    setState((previous) => ({ ...previous, loading: true, error: null }))
    try {
      const { data: candidates } = await getMyProfiles()
      const { profiles, workspaces } = await fetchAllWorkspaces(candidates)
      if (seq !== requestSeq.current) return
      const team = profiles.find((item) => item.id === profileId)
      if (!team) throw new Error("This agency is unavailable.")
      await selectProfile({ profileId })
      if (seq !== requestSeq.current) return
      const folder = workspaces.find((item) => item.profileId === profileId)
      writePreference(PROFILE_STORAGE_KEY, profileId)
      if (folder) writePreference(STORAGE_KEY, folder.id)
      setState({ profiles, workspaces, profile: team, workspaceId: folder?.id ?? null, workspaceRole: folder?.myRole ?? null,
        loading: false, error: null })
    } catch (err) {
      if (seq !== requestSeq.current) return
      setState((previous) => ({ ...previous, loading: false,
        error: err instanceof Error && err.message ? err.message : "Couldn't open the agency." }))
    }
  }, [])

  const { access, loading: accessLoading, refresh: refreshAccess, handleAccessError } = useEffectiveAccess(workspaceId)
  const profileFolders = useMemo(() => state.workspaces.filter((folder) => folder.profileId === profile?.id), [state.workspaces, profile?.id])
  const value = useMemo<ActiveWorkspaceContextValue>(() => ({ ...state, profile, workspaceId, workspaceRole,
    error: scopeError ?? state.error, profileFolders, selectedFolderId,
    access, accessLoading, refreshAccess, handleAccessError, reload, selectFolder, selectWorkspace: selectFolder,
    selectTeam, joinTeam, addWorkspace, addProfile, updateProfile, switchToWorkspace,
  }), [state, profile, workspaceId, workspaceRole, scopeError, profileFolders, selectedFolderId, access, accessLoading,
    refreshAccess, handleAccessError, reload, selectFolder, selectTeam, joinTeam, addWorkspace, addProfile, updateProfile, switchToWorkspace])
  return <ActiveWorkspaceContext.Provider value={value}>{children}</ActiveWorkspaceContext.Provider>
}

/** Apply the source folder's rights to a row or view inside a workspace-wide Global View. */
export function ActiveWorkspaceScope({ workspaceId, workspaceRole, access, refreshAccess, handleAccessError, children }: {
  workspaceId: string
  workspaceRole: WorkspaceRole | null
  access: MyAccessResponse | null
  refreshAccess?: () => void
  handleAccessError?: (error: unknown) => boolean
  children: React.ReactNode
}) {
  const parent = useActiveWorkspace()
  const scoped = useMemo(() => {
    const folder = parent.workspaces.find((item) => item.id === workspaceId)
    const profile = parent.profiles.find((team) => team.id === folder?.profileId) ?? parent.profile
    return { ...parent, profile, profileFolders: parent.workspaces.filter((item) => item.profileId === profile?.id),
      workspaceId, workspaceRole, selectedFolderId: workspaceId, access, accessLoading: access === null,
      refreshAccess: refreshAccess ?? parent.refreshAccess,
      handleAccessError: handleAccessError ?? parent.handleAccessError }
  }, [parent, workspaceId, workspaceRole, access, refreshAccess, handleAccessError])
  return <ActiveWorkspaceContext.Provider value={scoped}>{children}</ActiveWorkspaceContext.Provider>
}
export function ActiveFolderProvider({ folder, access, refreshAccess, handleAccessError, children }: {
  folder: FolderResponse
  access: MyAccessResponse | null
  refreshAccess?: () => void
  handleAccessError?: (error: unknown) => boolean
  children: React.ReactNode
}) {
  return <ActiveWorkspaceScope workspaceId={folder.id} workspaceRole={folder.myRole} access={access}
    refreshAccess={refreshAccess} handleAccessError={handleAccessError}>{children}</ActiveWorkspaceScope>
}
export function useActiveWorkspace() {
  const context = useContext(ActiveWorkspaceContext)
  if (!context) throw new Error("useActiveWorkspace must be used within ActiveWorkspaceProvider")
  return context
}
