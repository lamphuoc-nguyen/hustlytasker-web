import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import type { ApiResponse, HqBoardAccess, ProfileMemberResponse } from "@/lib/api"
import { getHqBoardAccess, getProfileMembers } from "@/lib/api"
import HqBoardAccessDialog from "./hq-board-access"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): Board access shows the options, the effective access and the state
 * lines; what each option means sits behind a (?) after its name, and stays the radio's description.
 */

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getHqBoardAccess: vi.fn(), getProfileMembers: vi.fn(), setHqBoardAccess: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const ADMIN = { id: "u-admin", name: "Ana Admin", avatarUrl: null }

function access(overrides: Partial<HqBoardAccess> = {}): HqBoardAccess {
  return {
    boardId: "b-1",
    boardName: "Handbook",
    visibility: "TEAM",
    members: [],
    alwaysAllowed: [ADMIN],
    canEdit: true,
    ...overrides,
  }
}

function member(userId: string): ProfileMemberResponse {
  return { userId, role: "USER", grantedAt: "2026-01-01T00:00:00", username: userId, displayName: userId, avatarUrl: null }
}

const EVERYONE = "Current and future agency members can open this board."
const SPECIFIC = "Agency Owners and Admins keep access to manage this board, and so does whoever created it."

function renderDialog() {
  return render(
    <HqBoardAccessDialog profileId="p-1" boardId="b-1" boardName="Handbook" onClose={vi.fn()} onSaved={vi.fn()} />
  )
}

beforeEach(() => {
  vi.mocked(getHqBoardAccess).mockResolvedValue(ok(access()))
  vi.mocked(getProfileMembers).mockResolvedValue(ok([member("u-admin"), member("u-ed")]))
})

describe("HQ board access — help tips", () => {
  it("names each option; what it means is in its (?) and stays the radio's description", async () => {
    renderDialog()
    const everyone = await screen.findByRole("radio", { name: "Everyone on the team" })
    const specific = screen.getByRole("radio", { name: "Specific members" })

    expect(everyone).toBeChecked()
    expect(everyone).toHaveAccessibleDescription(EVERYONE)
    expect(specific).toHaveAccessibleDescription(SPECIFIC)
    expect(screen.getByRole("button", { name: "About Everyone on the team" })).toHaveAccessibleDescription(EVERYONE)
    expect(screen.getByRole("button", { name: "About Specific members" })).toHaveAccessibleDescription(SPECIFIC)
    expect(screen.getByText(EVERYONE)).not.toBeVisible()
    expect(screen.getByText(SPECIFIC)).not.toBeVisible()

    // A press on an option's (?) reads it — it doesn't pick the option.
    fireEvent.click(screen.getByRole("button", { name: "About Specific members" }))
    expect(specific).not.toBeChecked()
    // The card itself still picks it.
    fireEvent.click(screen.getByText("Specific members"))
    expect(specific).toBeChecked()
  })

  it("keeps the state of the option that isn't built, with the reason in its tip", async () => {
    renderDialog()
    await screen.findByRole("radio", { name: "Everyone on the team" })

    expect(screen.getByText("Not built, on purpose.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Hide from specific people" })).toHaveAccessibleDescription(
      /^Access here is one list and nothing subtracts from it/
    )
  })

  it("shows effective access as a value: the team, then the named people", async () => {
    vi.mocked(getProfileMembers).mockResolvedValue(ok([member("u-admin")]))
    renderDialog()
    await screen.findByRole("radio", { name: "Everyone on the team" })

    expect(screen.getByText("Everyone on the agency's team")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Who can open it" })).toHaveAccessibleDescription(
      "Including anyone who joins later."
    )

    fireEvent.click(screen.getByRole("radio", { name: "Specific members" }))
    expect(screen.getByText(/0 chosen, plus 1 person who can always open it:/)).toBeVisible()
    expect(screen.getByText("Ana Admin")).toBeVisible()
    // Nobody left to pick: the Members list says why instead of showing nothing.
    expect(
      screen.getByText("Everyone else in the agency is an agency Owner or Admin, so they can open it either way.")
    ).toBeVisible()
    expect(screen.queryByRole("button", { name: "About Who can open it" })).not.toBeInTheDocument()
  })

  it("keeps the permission line for someone who can't change it", async () => {
    vi.mocked(getHqBoardAccess).mockResolvedValue(ok(access({ canEdit: false })))
    renderDialog()
    await screen.findByRole("radio", { name: "Everyone on the team" })

    expect(screen.getByText("Only the board's creator and the agency's Owners and Admins change this.")).toBeVisible()
    expect(screen.getByRole("radio", { name: "Specific members" })).toBeDisabled()
  })
})
