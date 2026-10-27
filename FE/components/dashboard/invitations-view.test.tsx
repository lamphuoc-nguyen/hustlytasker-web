import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { getInvitationHistory, getProfileMembers } from "@/lib/api"
import type { WorkspaceInvitationResponse } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import InvitationsView from "./invitations-view"

// One stable object, as the real hook gives: the view reads again whenever `profile` changes.
const active = vi.hoisted(() => ({
  profile: { id: "p-1", name: "Velox Studio" },
  workspaceId: "ws-1",
  loading: false,
  error: null,
  reload: () => {},
}))

vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => active }))

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getInvitationHistory: vi.fn(), getProfileMembers: vi.fn(), revokeInvitation: vi.fn() }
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
  vi.mocked(getInvitationHistory).mockReset().mockResolvedValue(okResponse([invite()]))
  vi.mocked(getProfileMembers).mockReset().mockResolvedValue(okResponse([]))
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
