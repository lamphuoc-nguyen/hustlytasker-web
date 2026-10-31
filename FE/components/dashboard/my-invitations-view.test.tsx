import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import type { AcceptInvitationResponse, WorkspaceInvitationResponse } from "@/lib/api"
import { toast } from "@/components/ui/toast"
import MyInvitationsView from "./my-invitations-view"

const state = vi.hoisted(() => ({
  loading: true,
  invitations: [] as unknown[],
  accept: vi.fn(),
  joinTeam: vi.fn(),
  switchToWorkspace: vi.fn(),
  push: vi.fn(),
}))

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ joinTeam: state.joinTeam, switchToWorkspace: state.switchToWorkspace }),
}))
vi.mock("@/lib/hooks/use-my-invitations", () => ({
  useMyInvitations: () => ({
    invitations: state.invitations,
    loading: state.loading,
    error: null,
    respondingId: null,
    accept: state.accept,
    decline: vi.fn(),
  }),
}))

function invitation(overrides: Partial<WorkspaceInvitationResponse>): WorkspaceInvitationResponse {
  return {
    id: "inv-1",
    scope: "FOLDER",
    workspaceId: "ws-1",
    invitedUserId: "me",
    invitedUsername: null,
    invitedUserDisplayName: null,
    invitedUserEmail: null,
    workspaceName: "October/2026",
    profileName: "Hustly Team",
    invitedByName: "Lan",
    role: "MEMBER",
    status: "PENDING",
    invitedById: "u-1",
    message: null,
    expiresAt: "2099-01-01T00:00:00",
    respondedAt: null,
    createdAt: "2026-10-01T00:00:00",
    ...overrides,
  }
}

const AGENCY_ROW = { scope: "AGENCY", workspaceId: null, workspaceName: null, profileId: "p-1" } as const
const JOINED: AcceptInvitationResponse = {
  scope: "AGENCY",
  workspaceId: null,
  workspaceName: null,
  profileId: "p-1",
  profileName: "Hustly Team",
}

beforeEach(() => {
  state.loading = true
  state.invitations = []
  state.accept.mockReset()
  state.joinTeam.mockReset().mockResolvedValue(undefined)
  state.switchToWorkspace.mockReset().mockResolvedValue(undefined)
  state.push.mockReset()
})

describe("My Invitations — one loading string (WP3.D)", () => {
  it('says "Loading…" once while the list loads; the count waits for the list', () => {
    render(<MyInvitationsView />)
    expect(screen.getAllByText("Loading…")).toHaveLength(1)
    expect(screen.queryByText(/pending invitation/)).toBeNull()
  })

  it("shows the count once the list is in", () => {
    state.loading = false
    render(<MyInvitationsView />)
    expect(screen.getByText("0 pending invitations")).toBeVisible()
    expect(screen.queryByText("Loading…")).toBeNull()
  })
})

describe("My Invitations — an invitation into the agency", () => {
  beforeEach(() => {
    state.loading = false
  })

  it("names the agency, once, and who asked", () => {
    state.invitations = [invitation(AGENCY_ROW)]
    render(<MyInvitationsView />)
    expect(screen.getByText("Join Hustly Team as Editor")).toBeVisible()
    expect(screen.getByText("invited by Lan")).toBeVisible()
    expect(screen.queryByText(/Hustly Team ·/)).toBeNull()
  })

  it("keeps a folder invitation's own lines", () => {
    state.invitations = [invitation({})]
    render(<MyInvitationsView />)
    expect(screen.getByText("Join October/2026 as Editor")).toBeVisible()
    expect(screen.getByText("Hustly Team · invited by Lan")).toBeVisible()
  })

  it("opens the agency it joined, which may hold no folder of theirs yet", async () => {
    const add = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
    state.invitations = [invitation(AGENCY_ROW)]
    state.accept.mockResolvedValue(JOINED)
    render(<MyInvitationsView />)

    fireEvent.click(screen.getByRole("button", { name: "Accept" }))

    await waitFor(() => expect(state.joinTeam).toHaveBeenCalledWith("p-1"))
    expect(state.switchToWorkspace).not.toHaveBeenCalled()
    await waitFor(() => expect(state.push).toHaveBeenCalledWith("/dashboard"))
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ title: "You've joined Hustly Team", description: "Tasks assigned to you will appear here." })
    )
    add.mockRestore()
  })

  it("opens the folder after a folder invitation, as before", async () => {
    const add = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
    state.invitations = [invitation({})]
    state.accept.mockResolvedValue({ workspaceId: "ws-1", workspaceName: "October/2026" })
    render(<MyInvitationsView />)

    fireEvent.click(screen.getByRole("button", { name: "Accept" }))

    await waitFor(() => expect(state.switchToWorkspace).toHaveBeenCalledWith("ws-1"))
    expect(state.joinTeam).not.toHaveBeenCalled()
    expect(add).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Invitation accepted", description: "You've joined October/2026." })
    )
    add.mockRestore()
  })

  it("goes nowhere when accepting failed", async () => {
    state.invitations = [invitation(AGENCY_ROW)]
    state.accept.mockResolvedValue(null)
    render(<MyInvitationsView />)

    fireEvent.click(screen.getByRole("button", { name: "Accept" }))

    await waitFor(() => expect(state.accept).toHaveBeenCalled())
    expect(state.joinTeam).not.toHaveBeenCalled()
    expect(state.push).not.toHaveBeenCalled()
  })
})
