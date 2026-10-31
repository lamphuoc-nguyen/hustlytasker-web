import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import {
  ApiError,
  getAgencyInvitations,
  getMemberUnpaidPay,
  getPendingCrossTeamRequests,
  getProfileMembers,
  getProfileWorkspaces,
  removeCrossTeamAccess,
  revokeAgencyInvitation,
} from "@/lib/api"
import type {
  MemberUnpaidPayResponse,
  ProfileMemberResponse,
  ProfileResponse,
  WorkspaceInvitationResponse,
  WorkspaceResponse,
} from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import { toast } from "@/components/ui/toast"
import TeamAccessPanel from "./team-access-panel"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getAgencyInvitations: vi.fn(),
    getPendingCrossTeamRequests: vi.fn(),
    getProfileMembers: vi.fn(),
    getProfileWorkspaces: vi.fn(),
    getMemberUnpaidPay: vi.fn(),
    removeCrossTeamAccess: vi.fn(),
    revokeAgencyInvitation: vi.fn(),
  }
})

const PROFILE = { id: "p-1", name: "Velox Studio", role: "OWNER" } as ProfileResponse
const MIA: ProfileMemberResponse = {
  userId: "u-mia",
  role: "USER",
  grantedAt: "2026-09-01T00:00:00",
  username: "mia",
  displayName: "Mia",
  avatarUrl: null,
}
const WORKSPACES = [
  { id: "ws-a", name: "Production" },
  { id: "ws-b", name: "Archive" },
] as WorkspaceResponse[]

const OWED: MemberUnpaidPayResponse = {
  userId: "u-mia",
  hasUnpaidPay: true,
  taskCount: 2,
  amountVnd: 800000,
  periods: [{ periodId: "pp-oct", periodName: "October 2026", status: "OPEN", taskCount: 2, amountVnd: 800000 }],
}

let toastAdd: ReturnType<typeof vi.spyOn>

beforeEach(() => {
  vi.mocked(getPendingCrossTeamRequests).mockReset().mockResolvedValue(okResponse([]))
  vi.mocked(getProfileMembers).mockReset().mockResolvedValue(okResponse([MIA]))
  vi.mocked(getProfileWorkspaces).mockReset().mockResolvedValue(okResponse(WORKSPACES))
  vi.mocked(getMemberUnpaidPay).mockReset()
  vi.mocked(removeCrossTeamAccess).mockReset().mockResolvedValue(okResponse(null))
  vi.mocked(getAgencyInvitations).mockReset().mockResolvedValue(okResponse([]))
  vi.mocked(revokeAgencyInvitation).mockReset().mockResolvedValue(okResponse(null))
  toastAdd = vi.spyOn(toast, "add").mockImplementation(() => "toast-id")
})

afterEach(() => {
  toastAdd.mockRestore()
})

function renderPanel() {
  render(<TeamAccessPanel profile={PROFILE} canManage canRequest={false} currentUserId="u-owner" />)
}

describe("TeamAccessPanel — removing someone checks their unpaid pay in every workspace (round C)", () => {
  it("warns per workspace before the confirm, and still removes", async () => {
    vi.mocked(getMemberUnpaidPay).mockImplementation(async (workspaceId) =>
      okResponse(workspaceId === "ws-a" ? OWED : { ...OWED, hasUnpaidPay: false, taskCount: 0, amountVnd: 0, periods: [] })
    )
    renderPanel()

    fireEvent.click(await screen.findByRole("button", { name: "Remove" }))
    expect(
      await screen.findByText(
        "Mia has 2 completed tasks not paid yet (800.000 đ) in Production. They will still be paid from the period — remove anyway?"
      )
    ).toBeInTheDocument()
    expect(getMemberUnpaidPay).toHaveBeenCalledWith("ws-a", "u-mia")
    expect(getMemberUnpaidPay).toHaveBeenCalledWith("ws-b", "u-mia")

    fireEvent.click(screen.getByRole("button", { name: "Remove anyway" }))
    await waitFor(() => expect(removeCrossTeamAccess).toHaveBeenCalledWith("p-1", "u-mia"))
  })

  it("keeps the latest person's check when an earlier one answers later", async () => {
    const leo: ProfileMemberResponse = { ...MIA, userId: "u-leo", username: "leo", displayName: "Leo" }
    vi.mocked(getProfileMembers).mockResolvedValue(okResponse([MIA, leo]))
    let answerMia: () => void = () => {}
    const miaAnswered = new Promise<void>((resolve) => (answerMia = resolve))
    vi.mocked(getMemberUnpaidPay).mockImplementation(async (workspaceId, userId) => {
      if (userId === "u-mia") {
        await miaAnswered
        return okResponse(OWED)
      }
      return okResponse({ ...OWED, userId, hasUnpaidPay: false, taskCount: 0, amountVnd: 0, periods: [] })
    })
    renderPanel()

    const rowOf = (name: string) => screen.getByText(name, { selector: "p" }).closest(".px-5") as HTMLElement
    await screen.findByText("Leo", { selector: "p" })
    const removeMia = within(rowOf("Mia")).getByRole("button", { name: "Remove" })
    const removeLeo = within(rowOf("Leo")).getByRole("button", { name: "Remove" })
    fireEvent.click(removeMia)
    await waitFor(() => expect(getMemberUnpaidPay).toHaveBeenCalledWith("ws-a", "u-mia"))
    fireEvent.click(removeLeo)
    await waitFor(() => expect(getMemberUnpaidPay).toHaveBeenCalledWith("ws-a", "u-leo"))
    await waitFor(() => expect(screen.queryByText("Checking unpaid pay...")).not.toBeInTheDocument())

    answerMia()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(screen.queryByText("Checking unpaid pay...")).not.toBeInTheDocument()
    expect(screen.queryByText(/not paid yet/)).not.toBeInTheDocument()
    // Leo's confirm stays usable.
    expect(within(rowOf("Leo")).getByRole("button", { name: "Remove" })).toBeEnabled()
  })

  it("asks plainly when nothing is owed anywhere (not a member of a workspace counts as nothing there)", async () => {
    vi.mocked(getMemberUnpaidPay).mockImplementation(async (workspaceId) => {
      if (workspaceId === "ws-b") throw new ApiError(400, "x", 1117)
      return okResponse({ ...OWED, hasUnpaidPay: false, taskCount: 0, amountVnd: 0, periods: [] })
    })
    renderPanel()

    fireEvent.click(await screen.findByRole("button", { name: "Remove" }))
    await waitFor(() => expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(1))
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove" })).toBeEnabled())
    expect(screen.queryByText(/not paid yet/)).not.toBeInTheDocument()
    expect(screen.queryByText(/Couldn't check/)).not.toBeInTheDocument()
  })
})

describe("TeamAccessPanel — inviting into the agency", () => {
  const INVITER = { ...PROFILE, canInviteToAgency: true }
  const PENDING = {
    id: "inv-1",
    scope: "AGENCY",
    workspaceId: null,
    profileId: "p-1",
    invitedUserId: "u-minh",
    invitedUsername: "minh",
    invitedUserDisplayName: "Minh Le",
    invitedUserEmail: "minh@example.com",
    workspaceName: null,
    profileName: null,
    invitedByName: null,
    role: "MEMBER",
    status: "PENDING",
    invitedById: "u-owner",
    message: null,
    expiresAt: "2099-01-01T00:00:00",
    respondedAt: null,
    createdAt: "2026-10-30T00:00:00",
  } as WorkspaceInvitationResponse

  it("offers the invite and the pending list to someone the API lets invite", async () => {
    vi.mocked(getAgencyInvitations).mockResolvedValue(okResponse([PENDING]))
    render(<TeamAccessPanel profile={INVITER} canManage canRequest={false} currentUserId="u-owner" />)

    expect(await screen.findByRole("button", { name: "Invite to agency" })).toBeInTheDocument()
    expect(await screen.findByRole("heading", { name: /Pending invitations/ })).toBeInTheDocument()
    expect(screen.getByText("Minh Le")).toBeInTheDocument()
    expect(screen.getByText(/@minh · Expires in \d+ days/)).toBeInTheDocument()
    expect(getAgencyInvitations).toHaveBeenCalledWith("p-1", "PENDING")
  })

  it("shows neither to someone it doesn't, whatever their role", async () => {
    renderPanel()
    await screen.findByText("Mia")
    expect(screen.queryByRole("button", { name: "Invite to agency" })).not.toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: /Pending invitations/ })).not.toBeInTheDocument()
    expect(getAgencyInvitations).not.toHaveBeenCalled()
  })

  it("has no empty list, and the roster survives a failed read of the invitations", async () => {
    vi.mocked(getAgencyInvitations).mockRejectedValue(new Error("nope"))
    render(<TeamAccessPanel profile={INVITER} canManage canRequest={false} currentUserId="u-owner" />)

    expect(await screen.findByText("Mia")).toBeInTheDocument()
    expect(screen.queryByRole("heading", { name: /Pending invitations/ })).not.toBeInTheDocument()
    expect(screen.queryByText("Couldn't load agency access.")).not.toBeInTheDocument()
  })

  it("revokes one and takes it off the list", async () => {
    vi.mocked(getAgencyInvitations).mockResolvedValue(okResponse([PENDING]))
    render(<TeamAccessPanel profile={INVITER} canManage canRequest={false} currentUserId="u-owner" />)

    fireEvent.click(await screen.findByRole("button", { name: "Revoke the invitation to Minh Le" }))

    await waitFor(() => expect(revokeAgencyInvitation).toHaveBeenCalledWith("p-1", "inv-1"))
    await waitFor(() => expect(screen.queryByText("Minh Le")).not.toBeInTheDocument())
    expect(toastAdd).toHaveBeenCalledWith(expect.objectContaining({ title: "Invitation to Minh Le revoked" }))
  })

  it("keeps it on the list, with the reason in English, when the revoke fails", async () => {
    vi.mocked(getAgencyInvitations).mockResolvedValue(okResponse([PENDING]))
    vi.mocked(revokeAgencyInvitation).mockRejectedValue(new ApiError(404, "Lời mời không tồn tại", 1112))
    render(<TeamAccessPanel profile={INVITER} canManage canRequest={false} currentUserId="u-owner" />)

    fireEvent.click(await screen.findByRole("button", { name: "Revoke the invitation to Minh Le" }))

    await waitFor(() =>
      expect(toastAdd).toHaveBeenCalledWith(
        expect.objectContaining({ type: "error", description: "This invitation no longer exists." })
      )
    )
    expect(screen.getByText("Minh Le")).toBeInTheDocument()
  })

  it("says how an approved person gets to see a folder", async () => {
    renderPanel()
    await screen.findByText("Mia")
    expect(
      screen.getByText(/Approved people join as users\. They see a folder once a task in it is assigned to them, or once they're invited to it\./)
    ).toBeInTheDocument()
  })
})
