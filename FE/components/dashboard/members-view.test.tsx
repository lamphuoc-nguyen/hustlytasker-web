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

describe("MembersView — empty workspace", () => {
  it("keeps the card's subtitle behind its (?) and the empty state with its action", async () => {
    render(<MembersView />)

    expect(await screen.findByText("No team members")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Team Members" })).toHaveAccessibleDescription(
      "Manage your team and their permissions."
    )
    expect(screen.getByText("Manage your team and their permissions.")).not.toBeVisible()
    // The empty state's line and its action stay.
    expect(screen.getByText("Invite people to collaborate on this project.")).toBeVisible()
  })
})
