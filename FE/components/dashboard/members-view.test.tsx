import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import { getInvitationHistory, getProfileMembers, getWorkspaceMembers } from "@/lib/api"
import { okResponse } from "@/lib/test-fixtures/payroll-periods"
import MembersView from "./members-view"

// One stable object, as the real hook gives: the view reads again whenever `profile` changes.
const active = vi.hoisted(() => ({
  profile: { id: "p-1", name: "Velox Studio" },
  workspaces: [{ id: "ws-1", name: "Main agency" }],
  workspaceId: "ws-1",
  workspaceRole: "OWNER",
  loading: false,
  error: null,
  reload: () => {},
}))

vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => active }))

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getWorkspaceMembers: vi.fn(), getProfileMembers: vi.fn(), getInvitationHistory: vi.fn() }
})

beforeEach(() => {
  vi.mocked(getWorkspaceMembers).mockReset().mockResolvedValue(okResponse([]))
  vi.mocked(getProfileMembers).mockReset().mockResolvedValue(okResponse([]))
  vi.mocked(getInvitationHistory).mockReset().mockResolvedValue(okResponse([]))
})

describe("MembersView — empty folder", () => {
  it("keeps the card's subtitle behind its (?) and the empty state with its action", async () => {
    render(<MembersView />)

    expect(await screen.findByText("No members yet")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Members" })).toHaveAccessibleDescription(
      "Who is in this folder, and their roles."
    )
    expect(screen.getByText("Who is in this folder, and their roles.")).not.toBeVisible()
    // The empty state's line and its action stay.
    expect(screen.getByText("Invite people to work in this folder.")).toBeVisible()
  })
})

/**
 * QA S6 (BUG-S6-001). Managers used to get a select-all box and a checkbox per row here, with the selection wired into
 * the table — and nothing on the page ever read it: no action bar, no button, so ticking rows did nothing. Both
 * actions a row offers are poor fits for a bulk version (removing people multiplies the unpaid-pay warning; changing
 * roles in bulk is a permissions decision), so the column came out instead of being wired to one. This pins that: if
 * checkboxes come back, they come back with the action they are for.
 */
describe("MembersView — no selection without an action (BUG-S6-001)", () => {
  it("shows no row checkboxes to a manager", async () => {
    vi.mocked(getWorkspaceMembers).mockResolvedValue(
      okResponse([{ id: "m-1", userId: "u-1", workspaceId: "ws-1", role: "MEMBER", joinedAt: "2026-01-02T00:00:00Z" }])
    )
    vi.mocked(getProfileMembers).mockResolvedValue(
      okResponse([{ userId: "u-1", role: "USER", grantedAt: "2026-01-02T00:00:00Z", username: "jo", displayName: "Jo Lane", avatarUrl: null }])
    )

    render(<MembersView />)

    expect(await screen.findByText("Jo Lane")).toBeVisible()
    expect(active.workspaceRole).toBe("OWNER")
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument()
  })
})
