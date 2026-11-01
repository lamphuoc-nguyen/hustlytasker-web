import { beforeEach, describe, expect, it, vi } from "vitest"
import { act, renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { ApiError, getMyProfiles, selectProfile } from "@/lib/api"
import { getProfileFolders, type FolderResponse } from "@/lib/api/profile-folders"
import { getProfileTasks } from "@/lib/api/profile-tasks"
import type { MyAccessResponse, ProfileResponse } from "@/lib/api"
import { ActiveFolderProvider, ActiveWorkspaceProvider, useActiveWorkspace } from "./use-active-workspace"

let pathname = "/dashboard/tasks"
let query = ""
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useSearchParams: () => new URLSearchParams(query) }))
vi.mock("@/lib/api", async (original) => ({ ...await original<typeof import("@/lib/api")>(), getMyProfiles: vi.fn(), selectProfile: vi.fn() }))
vi.mock("@/lib/api/profile-folders", () => ({ getProfileFolders: vi.fn() }))
vi.mock("@/lib/api/profile-tasks", () => ({ getProfileTasks: vi.fn() }))
vi.mock("@/lib/hooks/use-effective-access", () => ({
  useEffectiveAccess: () => ({ access: null, loading: false, refresh: vi.fn(), handleAccessError: vi.fn() }),
}))

const teams: ProfileResponse[] = [
  { id: "team-a", name: "Hustly Team", role: "OWNER", status: "ACTIVE", bannerUrl: null, logoUrl: null, createdAt: "2026-10-16T00:00:00Z" },
  { id: "team-b", name: "Other Team", role: "USER", status: "ACTIVE", bannerUrl: null, logoUrl: null, createdAt: "2026-10-16T00:00:00Z" },
  { id: "empty", name: "New Team", role: "OWNER", status: "ACTIVE", bannerUrl: null, logoUrl: null, createdAt: "2026-10-16T00:00:00Z" },
]
const folders = [
  { id: "oct", name: "October/2026", profileId: "team-a", myRole: "OWNER" },
  { id: "sep", name: "September/2026", profileId: "team-a", myRole: "MEMBER" },
  { id: "other", name: "Private folder", profileId: "team-b", myRole: "MEMBER" },
] as FolderResponse[]
const wrapper = ({ children }: { children: ReactNode }) => <ActiveWorkspaceProvider>{children}</ActiveWorkspaceProvider>
const ok = <T,>(data: T) => ({ code: 200, message: "OK", data })
const page = (totalElements: number) => ok({ content: [], totalElements, totalPages: 1, number: 0, size: 1, first: true, last: true, empty: true })

beforeEach(() => {
  localStorage.clear()
  pathname = "/dashboard/tasks"
  query = ""
  vi.mocked(getMyProfiles).mockResolvedValue(ok(teams))
  vi.mocked(getProfileFolders).mockImplementation(async (profileId) => ok(folders.filter((folder) => folder.profileId === profileId)))
  vi.mocked(selectProfile).mockReset().mockResolvedValue(ok({ activeProfileId: "team-b", accessToken: "" }))
  vi.mocked(getProfileTasks).mockReset().mockImplementation(async () => page(0))
})

describe("the team a browser with no remembered choice opens", () => {
  // thien nhan on hustlytasker.com: an empty team of their own, 6 open tasks in one team, 12 finished in another.
  const own: ProfileResponse = { ...teams[0], id: "own", name: "My Profile", role: "OWNER" }
  const flow: ProfileResponse = { ...teams[0], id: "flow", name: "Flow Studio", role: "USER" }
  const hustly: ProfileResponse = { ...teams[0], id: "hustly", name: "Hustly Team", role: "USER" }
  const theirFolders = [
    { id: "own-folder", profileId: "own", myRole: "OWNER" },
    { id: "flow-folder", profileId: "flow", myRole: "MEMBER" },
    { id: "october", profileId: "hustly", myRole: "MEMBER" },
  ] as FolderResponse[]
  function given(open: Record<string, number>, all: Record<string, number>) {
    vi.mocked(getMyProfiles).mockResolvedValue(ok([own, flow, hustly]))
    vi.mocked(getProfileFolders).mockImplementation(async (id) => ok(theirFolders.filter((folder) => folder.profileId === id)))
    vi.mocked(getProfileTasks).mockImplementation(async (id, params) => page((params?.finished === false ? open : all)[id] ?? 0))
  }

  it("opens the team with the most open tasks, not the empty one they own", async () => {
    given({ flow: 6 }, { flow: 6, hustly: 12 })
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.profile?.id).toBe("flow"))
    expect(result.current.workspaceId).toBe("flow-folder")
  })
  it("with nothing open anywhere, opens the team that holds their finished work", async () => {
    given({}, { hustly: 12 })
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.profile?.id).toBe("hustly"))
  })
  it("keeps the team they run when there is no work anywhere or the counts are tied", async () => {
    given({}, {})
    const empty = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(empty.result.current.profile?.id).toBe("own"))
    empty.unmount()
    localStorage.clear()
    given({ own: 3, flow: 3 }, {})
    const tied = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(tied.result.current.profile?.id).toBe("own"))
  })
  it("remembers the choice, and a remembered choice costs no count", async () => {
    given({ flow: 6 }, {})
    const first = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(first.result.current.profile?.id).toBe("flow"))
    first.unmount()
    vi.mocked(getProfileTasks).mockClear()
    given({ hustly: 50 }, {})

    const second = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(second.result.current.loading).toBe(false))

    expect(second.result.current.profile?.id).toBe("flow")
    expect(getProfileTasks).not.toHaveBeenCalled()
  })
  it("still opens a team when the counts can't be read", async () => {
    given({}, {})
    vi.mocked(getProfileTasks).mockRejectedValue(new ApiError(500, "Server error"))
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.profile?.id).toBe("own"))
    expect(result.current.error).toBeNull()
  })
  it("asks nothing for someone with one team, or for a team with no folder of theirs", async () => {
    vi.mocked(getMyProfiles).mockResolvedValue(ok([teams[0], teams[2]]))
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.profile?.id).toBe("team-a"))
    expect(getProfileTasks).not.toHaveBeenCalled()
  })
})

describe("workspace/team and source folder context", () => {
  it("reports a missing folder endpoint instead of treating an existing team as absent, and recovers on retry", async () => {
    vi.mocked(getMyProfiles).mockResolvedValue(ok([teams[0]]))
    vi.mocked(getProfileFolders).mockRejectedValue(new ApiError(404, "Not found", 404))
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toMatch(/couldn't be loaded/)
    expect(result.current.workspaces).toEqual([])
    vi.mocked(getProfileFolders).mockResolvedValue(ok(folders.filter(folder => folder.profileId === "team-a")))
    act(() => result.current.reload())
    await waitFor(() => expect(result.current.profile?.id).toBe("team-a"))
    expect(result.current.error).toBeNull()
    expect(result.current.profileFolders.map(folder => folder.id)).toEqual(["oct", "sep"])
  })
  it("reports an access failure when every listed staff team is denied, without retaining cached folders", async () => {
    vi.mocked(getMyProfiles).mockResolvedValue(ok([teams[0]]))
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.workspaceId).toBe("oct"))
    vi.mocked(getProfileFolders).mockRejectedValue(new ApiError(403, "Access denied"))
    act(() => result.current.reload())
    await waitFor(() => expect(result.current.workspaces).toEqual([]))
    expect(result.current.error).toMatch(/couldn't be verified/)
    expect(result.current.workspaceId).toBeNull()
  })
  it("keeps the genuine empty account state distinct from a folder loading failure", async () => {
    vi.mocked(getMyProfiles).mockResolvedValue(ok([]))
    vi.mocked(getProfileFolders).mockClear()
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBeNull()
    expect(result.current.profile).toBeNull()
    expect(getProfileFolders).not.toHaveBeenCalled()
  })
  it("Global View keeps only the selected team's folders and reads membership role from the server", async () => {
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.profileFolders.map((folder) => folder.id)).toEqual(["oct", "sep"])
    expect(result.current.selectedFolderId).toBeNull()
    act(() => result.current.selectFolder("sep"))
    expect(result.current.workspaceRole).toBe("MEMBER")
    expect(result.current.profile?.role).toBe("OWNER")
  })
  it("does not let a client-only or locked team hide other accessible staff teams", async () => {
    vi.mocked(getMyProfiles).mockResolvedValue(ok([...teams,
      { ...teams[0], id: "client-only", role: "CLIENT" },
      { ...teams[0], id: "locked", role: "USER" },
      { ...teams[0], id: "deleted", status: "SOFT_DELETED" },
    ]))
    vi.mocked(getProfileFolders).mockClear().mockImplementation(async (profileId) => {
      if (profileId === "locked") throw new ApiError(403, "Membership is locked")
      return ok(folders.filter((folder) => folder.profileId === profileId))
    })
    localStorage.setItem("hustlytasker:activeProfileId", "locked")
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.error).toBeNull()
    expect(result.current.profile?.id).toBe("team-a")
    expect(result.current.profiles.map((profile) => profile.id)).toEqual(["team-a", "team-b", "empty"])
    expect(result.current.workspaces.map((folder) => folder.id)).toEqual(["oct", "sep", "other"])
    expect(getProfileFolders).not.toHaveBeenCalledWith("client-only")
    expect(getProfileFolders).not.toHaveBeenCalledWith("deleted")
  })
  it("keeps a billing-locked owner's team reachable with no folder data", async () => {
    vi.mocked(getMyProfiles).mockResolvedValue(ok([{ ...teams[0], id: "billing-locked" }]))
    vi.mocked(getProfileFolders).mockRejectedValue(new ApiError(403, "Billing locked", 1271))
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.profile?.id).toBe("billing-locked")
    expect(result.current.profile?.role).toBe("OWNER")
    expect(result.current.profileFolders).toEqual([])
    expect(result.current.workspaces).toEqual([])
    expect(result.current.workspaceId).toBeNull()
    expect(result.current.error).toBeNull()
  })
  it("allows switching to a billing-locked team to renew without inheriting another team's folder", async () => {
    vi.mocked(getMyProfiles).mockResolvedValue(ok([...teams, { ...teams[0], id: "billing-locked" }]))
    vi.mocked(getProfileFolders).mockImplementation(async (profileId) => {
      if (profileId === "billing-locked") throw new ApiError(403, "Billing locked", 1271)
      return ok(folders.filter((folder) => folder.profileId === profileId))
    })
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.profile?.id).toBe("team-a")
    await act(() => result.current.selectTeam("billing-locked"))
    expect(selectProfile).toHaveBeenCalledWith({ profileId: "billing-locked" })
    expect(result.current.profile?.id).toBe("billing-locked")
    expect(result.current.profileFolders).toEqual([])
    expect(result.current.workspaceId).toBeNull()
    expect(result.current.workspaceRole).toBeNull()
  })
  it("deep links and Back restore the source folder immediately, independent of stored selection", async () => {
    pathname = "/dashboard/projects/34"
    query = "folder=subfolder&folderScope=sep"
    localStorage.setItem("hustlytasker:activeWorkspaceId", "oct")
    const { result, rerender } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.workspaceId).toBe("sep")
    expect(result.current.workspaceRole).toBe("MEMBER")
    query = "folderScope=other"
    rerender()
    expect(result.current.workspaceId).toBe("other")
    expect(result.current.profile?.id).toBe("team-b")
    expect(result.current.profileFolders.map((folder) => folder.id)).toEqual(["other"])
    query = "folderScope=sep"
    rerender()
    expect(result.current.workspaceId).toBe("sep")
  })
  it("unknown or revoked URL folders cannot fall back to another folder's data or rights", async () => {
    pathname = "/dashboard/folders/not-a-member"
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.workspaceId).toBeNull()
    expect(result.current.workspaceRole).toBeNull()
    expect(result.current.error).toContain("unavailable")
  })
  it("switches the server profile and keeps an empty team's selection after reload", async () => {
    const first = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(first.result.current.loading).toBe(false))
    await act(() => first.result.current.selectTeam("empty"))
    expect(selectProfile).toHaveBeenCalledWith({ profileId: "empty" })
    expect(first.result.current.profile?.id).toBe("empty")
    expect(first.result.current.workspaceId).toBeNull()
    first.unmount()
    const second = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(second.result.current.loading).toBe(false))
    expect(second.result.current.profile?.id).toBe("empty")
    expect(second.result.current.profileFolders).toEqual([])
  })
  it("does not switch the displayed team when the server refuses a switch", async () => {
    vi.mocked(selectProfile).mockRejectedValue(new Error("refused"))
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    await act(async () => { await expect(result.current.selectTeam("team-b")).rejects.toThrow("refused") })
    expect(result.current.profile?.id).toBe("team-a")
    expect(result.current.workspaceId).toBe("oct")
  })
  it("keeps the server profile unchanged if the target folder list cannot be read", async () => {
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    vi.mocked(getProfileFolders).mockRejectedValueOnce(new Error("network unavailable"))
    await act(async () => { await expect(result.current.selectTeam("team-b")).rejects.toThrow("network unavailable") })
    expect(selectProfile).not.toHaveBeenCalled()
    expect(result.current.profile?.id).toBe("team-a")
    expect(result.current.workspaceId).toBe("oct")
  })
  it("opens an agency the user just joined, with no folder of theirs in it yet", async () => {
    const joined: ProfileResponse = { id: "joined", name: "New Agency", role: "USER", status: "ACTIVE", bannerUrl: null, logoUrl: null, createdAt: "2026-10-31T00:00:00Z" }
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.profile?.id).toBe("team-a"))

    vi.mocked(getMyProfiles).mockResolvedValue(ok([...teams, joined]))
    vi.mocked(selectProfile).mockResolvedValue(ok({ activeProfileId: "joined", accessToken: "" }))
    await act(() => result.current.joinTeam("joined"))

    expect(selectProfile).toHaveBeenCalledWith({ profileId: "joined" })
    expect(result.current.profile?.name).toBe("New Agency")
    expect(result.current.workspaceId).toBeNull()
    expect(result.current.workspaceRole).toBeNull()
    expect(result.current.loading).toBe(false)
    expect(result.current.error).toBeNull()
    expect(localStorage.getItem("hustlytasker:activeProfileId")).toBe("joined")
  })

  it("lands on the agency's folder when the user has one there", async () => {
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.profile?.id).toBe("team-a"))

    await act(() => result.current.joinTeam("team-b"))

    expect(result.current.profile?.id).toBe("team-b")
    expect(result.current.workspaceId).toBe("other")
    expect(result.current.workspaceRole).toBe("MEMBER")
    expect(localStorage.getItem("hustlytasker:activeWorkspaceId")).toBe("other")
  })

  it("says so, and stays where it was, when the agency isn't there or the server refuses", async () => {
    const { result } = renderHook(useActiveWorkspace, { wrapper })
    await waitFor(() => expect(result.current.profile?.id).toBe("team-a"))

    await act(() => result.current.joinTeam("gone"))
    expect(result.current.error).toBe("This agency is unavailable.")
    expect(selectProfile).not.toHaveBeenCalled()
    expect(result.current.profile?.id).toBe("team-a")
    expect(result.current.loading).toBe(false)
  })

  it("a source folder scope uses that folder's team and refresh callbacks without changing the selected team", async () => {
    const refreshAccess = vi.fn()
    const handleAccessError = vi.fn(() => true)
    const off = { mode: "OFF", clientIds: [], source: "ROLE_DEFAULT" } as const
    const access: MyAccessResponse = {
      role: "MEMBER", businessRole: "EDITOR", managedProjectIds: [], delegation: null,
      permissions: {
        VIEW_WORKLOAD: { ...off, clientIds: [] }, VIEW_CALENDAR: { ...off, clientIds: [] },
        VIEW_ANALYTICS: { ...off, clientIds: [] }, VIEW_MONEY: { ...off, clientIds: [] },
        EDIT_BRIEF: { ...off, clientIds: [] }, EDIT_LINKS: { ...off, clientIds: [] }, EDIT_CONTACTS: { ...off, clientIds: [] },
      },
    }
    const scopedWrapper = ({ children }: { children: ReactNode }) => (
      <ActiveWorkspaceProvider>
        <ActiveFolderProvider folder={folders[2]} access={access} refreshAccess={refreshAccess} handleAccessError={handleAccessError}>
          {children}
        </ActiveFolderProvider>
      </ActiveWorkspaceProvider>
    )
    const { result } = renderHook(useActiveWorkspace, { wrapper: scopedWrapper })
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.profile?.id).toBe("team-b")
    expect(result.current.workspaceId).toBe("other")
    expect(result.current.workspaceRole).toBe("MEMBER")
    expect(result.current.profileFolders.map((folder) => folder.id)).toEqual(["other"])
    expect(result.current.access).toBe(access)
    result.current.refreshAccess()
    expect(refreshAccess).toHaveBeenCalledOnce()
    expect(result.current.handleAccessError(new Error("denied"))).toBe(true)
    expect(handleAccessError).toHaveBeenCalledOnce()
    expect(selectProfile).not.toHaveBeenCalled()
    expect(localStorage.getItem("hustlytasker:activeProfileId")).toBeNull()
  })

})
