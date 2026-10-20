import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import type { ApiResponse, HqBoard, HqOverview } from "@/lib/api"
import { getHq } from "@/lib/api"
import HqView from "./hq-view"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md) and the owner's card rule: HQ shows names, access and counts. The page's
 * subtitle, each board's description and each back-office tile's hint sit behind a (?) after the name, and a press on
 * a tile's (?) never opens the tile.
 */

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({
    profile: { id: "p-1", name: "Northstar Studio", role: "OWNER" },
    workspaceRole: "OWNER",
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => ({ user: { id: "u-1", role: "ADMIN" } }) }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getHq: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

function board(overrides: Partial<HqBoard>): HqBoard {
  return {
    id: "b-1",
    name: "Production handbook",
    description: null,
    folderId: null,
    createdBy: null,
    createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z",
    itemCount: 3,
    canEdit: true,
    visibility: "TEAM",
    memberCount: 0,
    ...overrides,
  }
}

const OVERVIEW: HqOverview = {
  folders: [],
  boards: [
    board({ id: "b-1", name: "Production handbook", description: "SOPs, checklists and editing standards" }),
    board({ id: "b-2", name: "Weekly ops", visibility: "MEMBERS", memberCount: 2 }),
  ],
}

beforeEach(() => {
  vi.mocked(getHq).mockResolvedValue(ok(OVERVIEW))
})

describe("HQ — help tips", () => {
  it("moves the page's subtitle into the title's tip; the scope chip stays", async () => {
    render(<HqView />)
    await screen.findByRole("link", { name: "Production handbook" })

    expect(screen.getByRole("heading", { name: "Your headquarters." })).toBeVisible()
    expect(screen.getByRole("button", { name: "About HQ" })).toHaveAccessibleDescription(
      "Your team's back-office. Nothing here is ever visible to clients or guests."
    )
    expect(screen.getByText(/^Your team's back-office\./)).not.toBeVisible()
    expect(screen.getByText("Private · team only")).toBeVisible()
  })

  it("a board tile shows name, access and counts; its description is in the (?), which doesn't open the board", async () => {
    render(<HqView />)
    const link = await screen.findByRole("link", { name: "Production handbook" })
    const tile = link.closest("li")!

    const tip = within(tile).getByRole("button", { name: "About Production handbook" })
    expect(tip).toHaveAccessibleDescription("SOPs, checklists and editing standards")
    expect(within(tile).getByText("SOPs, checklists and editing standards")).not.toBeVisible()
    expect(within(tile).getByText(/3 items · Updated/)).toBeVisible()
    expect(link).toHaveAttribute("href", "/dashboard/hq/b-1")

    // The (?) sits beside the link that opens the board (stretched over the card), never inside it.
    expect(link).not.toContainElement(tip)
    const onLink = vi.fn()
    link.addEventListener("click", onLink)
    fireEvent.click(tip)
    expect(onLink).not.toHaveBeenCalled()

    // No description: no tip, and no "No description" filler on the face.
    const other = screen.getByRole("link", { name: /^Weekly ops/ }).closest("li")!
    expect(within(other).queryByRole("button", { name: /^About / })).not.toBeInTheDocument()
    expect(screen.queryByText("No description")).not.toBeInTheDocument()
    expect(within(other).getByText("Members only")).toBeVisible()
  })

  it("each back-office tile shows its name, with its one-line hint behind a (?)", async () => {
    render(<HqView />)
    await screen.findByRole("link", { name: "Production handbook" })
    const backOffice = screen.getByRole("region", { name: "Back office" })

    const taskBoard = within(backOffice).getByRole("link", { name: "Task Board" })
    expect(taskBoard).toHaveAttribute("href", "/dashboard/tasks")
    const tip = within(backOffice).getByRole("button", { name: "About Task Board" })
    expect(tip).toHaveAccessibleDescription("Every task, stage by stage")
    expect(within(backOffice).getByText("Every task, stage by stage")).not.toBeVisible()

    const onLink = vi.fn()
    taskBoard.addEventListener("click", onLink)
    fireEvent.click(tip)
    expect(onLink).not.toHaveBeenCalled()

    // Every tile is a name plus a (?) — same shape, so they line up.
    for (const item of within(backOffice).getAllByRole("listitem")) {
      expect(within(item).getAllByRole("link")).toHaveLength(1)
      expect(within(item).getAllByRole("button", { name: /^About / })).toHaveLength(1)
    }
  })
})
