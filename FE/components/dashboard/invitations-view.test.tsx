import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import {
  getAgencyInvitations,
  getInvitationHistory,
  getProfileMembers,
  revokeAgencyInvitation,
  revokeInvitation,
} from "@/lib/api"
import type { WorkspaceInvitationResponse } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import InvitationsView from "./invitations-view"

// One stable object, as the real hook gives: the view reads again whenever `profile` changes.
const active = vi.hoisted(() => ({
  profile: { id: "p-1", name: "Velox Studio", canInviteToAgency: false },
  workspaceId: "ws-1",
  loading: false,
  error: null,
  reload: () => {},
}))

vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => active }))

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getAgencyInvitations: vi.fn(),
    getInvitationHistory: vi.fn(),
    getProfileMembers: vi.fn(),
    revokeAgencyInvitation: vi.fn(),
    revokeInvitation: vi.fn(),
  }
})

function invite(overrides: Partial<WorkspaceInvitationResponse> = {}): WorkspaceInvitationResponse {
  return {
    id: "inv-1",
    workspaceId: "ws-1",
    invitedUserId: "u-2",
    invitedUsername: "binh",
    invitedUserDisplayName: "Binh Tran",
    invitedUserEmail: "binh@example.com",
    workspaceName: null,
    profileName: null,
    invitedByName: null,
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

beforeEach(() => {
  active.profile = { id: "p-1", name: "Velox Studio", canInviteToAgency: false }
  vi.mocked(getInvitationHistory).mockReset().mockResolvedValue(okResponse([invite()]))
  vi.mocked(getProfileMembers).mockReset().mockResolvedValue(okResponse([]))
  vi.mocked(getAgencyInvitations).mockReset().mockResolvedValue(okResponse([]))
  vi.mocked(revokeAgencyInvitation).mockReset().mockResolvedValue(okResponse(null))
  vi.mocked(revokeInvitation).mockReset().mockResolvedValue(okResponse(null))
})

/**
 * QA S6 (BUG-S6-004) — an invitation is for someone who is NOT a member, so the agency roster this page resolves
 * names from can never hold them. Every row printed the raw user id and the search box, which reads that same label,
 * matched nothing for their username. The server now names them on the row.
 */
describe("InvitationsView — naming someone who isn't a member yet", () => {
  it("shows the invitee's name, not their id, and finds them by username", async () => {
    vi.mocked(getInvitationHistory).mockResolvedValue(
      okResponse([
        invite({
          invitedUserId: "ca039239-c33a-4a3a-ab4f-57a6322a180a",
          invitedUsername: "testforeign",
          invitedUserDisplayName: "Test Foreign",
          invitedUserEmail: "foreign@example.com",
        }),
      ])
    )
    render(<InvitationsView />)

    expect(await screen.findByText("Test Foreign")).toBeVisible()
    expect(screen.queryByText("ca039239-c33a-4a3a-ab4f-57a6322a180a")).not.toBeInTheDocument()

    fireEvent.change(screen.getByPlaceholderText("Search invites..."), { target: { value: "testforeign" } })
    expect(await screen.findByText("Test Foreign")).toBeVisible()
    expect(screen.queryByText("No invitations match your search.")).not.toBeInTheDocument()
  })

  it("says so plainly when the server could not name them", async () => {
    vi.mocked(getInvitationHistory).mockResolvedValue(
      okResponse([
        invite({ invitedUserId: "u-gone", invitedUsername: null, invitedUserDisplayName: null, invitedUserEmail: null }),
      ])
    )
    render(<InvitationsView />)
    expect(await screen.findByText("Someone outside this agency")).toBeVisible()
  })
})

describe("InvitationsView — the selection bar", () => {
  it("prints the count and keeps what Revoke does behind its (?)", async () => {
    render(<InvitationsView />)
    await screen.findByText("binh@example.com")

    fireEvent.click(screen.getAllByRole("checkbox", { name: "Select row" })[0])
    expect(await screen.findByText("1 invite selected")).toBeVisible()
    const tip = screen.getByRole("button", { name: "About revoking selected invitations" })
    expect(tip).toHaveAccessibleDescription("Revoke the selected pending invitations in one step.")
    expect(screen.getByText("Revoke the selected pending invitations in one step.")).not.toBeVisible()

    // Pressing the (?) reads it: the selection stays.
    fireEvent.click(tip)
    expect(screen.getByText("1 invite selected")).toBeInTheDocument()
  })
})

describe("InvitationsView — the agency's invitations beside the folder's", () => {
  const agencyInvite = invite({
    id: "inv-agency",
    scope: "AGENCY",
    workspaceId: null,
    profileId: "p-1",
    invitedUserId: "u-3",
    invitedUsername: "minh",
    invitedUserDisplayName: "Minh Le",
    invitedUserEmail: "minh@example.com",
    createdAt: "2026-10-20T00:00:00",
  })
  const folderInvite = invite({ id: "inv-folder", scope: "FOLDER", createdAt: "2026-10-10T00:00:00" })
  const olderFolderInvite = invite({
    id: "inv-old",
    scope: "FOLDER",
    invitedUserId: "u-4",
    invitedUsername: "lan",
    invitedUserDisplayName: "Lan Vo",
    invitedUserEmail: "lan@example.com",
    createdAt: "2026-10-01T00:00:00",
  })

  beforeEach(() => {
    active.profile = { id: "p-1", name: "Velox Studio", canInviteToAgency: true }
    vi.mocked(getInvitationHistory).mockResolvedValue(okResponse([folderInvite, olderFolderInvite]))
    vi.mocked(getAgencyInvitations).mockResolvedValue(okResponse([agencyInvite]))
  })

  it("lists both, newest first, and says which is which", async () => {
    render(<InvitationsView />)

    expect(await screen.findByText("Minh Le")).toBeVisible()
    expect(getAgencyInvitations).toHaveBeenCalledWith("p-1")
    expect(screen.getByRole("columnheader", { name: /Scope/ })).toBeInTheDocument()
    const rows = screen.getAllByRole("row").slice(1)
    expect(rows.map((row) => within(row).getByText(/@|example\.com/).textContent)).toEqual([
      "minh@example.com",
      "binh@example.com",
      "lan@example.com",
    ])
    expect(within(rows[0]).getByText("Agency")).toBeVisible()
    expect(within(rows[1]).getByText("This folder")).toBeVisible()
    expect(screen.getByText("3 invites")).toBeVisible()
    expect(screen.getByText("3 pending")).toBeVisible()
  })

  it("still shows the folder's list when the agency's can't be read", async () => {
    vi.mocked(getAgencyInvitations).mockRejectedValue(new Error("nope"))
    render(<InvitationsView />)

    expect(await screen.findByText("Binh Tran")).toBeVisible()
    expect(screen.queryByText("Minh Le")).not.toBeInTheDocument()
    expect(screen.queryByText("Failed to load invitations.")).not.toBeInTheDocument()
  })

  it("revokes each selected invitation where it lives", async () => {
    render(<InvitationsView />)
    await screen.findByText("Minh Le")

    screen.getAllByRole("checkbox", { name: "Select row" }).slice(0, 2).forEach((box) => fireEvent.click(box))
    fireEvent.click(await screen.findByRole("button", { name: "Revoke" }))

    await waitFor(() => expect(revokeAgencyInvitation).toHaveBeenCalledWith("p-1", "inv-agency"))
    expect(revokeInvitation).toHaveBeenCalledWith("ws-1", "inv-folder")
    expect(revokeAgencyInvitation).toHaveBeenCalledOnce()
    expect(revokeInvitation).toHaveBeenCalledOnce()
  })

  it("asks nothing about the agency, and shows no Scope, to someone who may not invite there", async () => {
    active.profile = { id: "p-1", name: "Velox Studio", canInviteToAgency: false }
    render(<InvitationsView />)

    expect(await screen.findByText("Binh Tran")).toBeVisible()
    expect(getAgencyInvitations).not.toHaveBeenCalled()
    expect(screen.queryByRole("columnheader", { name: /Scope/ })).not.toBeInTheDocument()
  })
})
