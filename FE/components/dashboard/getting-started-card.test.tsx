import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import type { OnboardingProgress, WorkspaceRole } from "@/lib/api"
import { useOnboarding } from "@/lib/hooks/use-onboarding"
import GettingStartedCard, { GettingStartedChip, gettingStartedBoardId, type GuideBoard } from "./getting-started-card"

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  setOpen: vi.fn(),
  workspace: {
    profile: { id: "p-1", role: "OWNER" as string | null } as { id: string; role: string | null } | null,
    profileFolders: [] as { id: string; myRole: string; createdAt: string }[],
    workspaceId: null as string | null,
  },
}))

vi.mock("@/lib/hooks/use-onboarding", () => ({ useOnboarding: vi.fn() }))
vi.mock("@/lib/hooks/use-sample-project", () => ({
  useSampleProject: () => ({ busy: false, sampleBrand: null, open: vi.fn() }),
}))
vi.mock("@/lib/hooks/use-active-workspace", () => ({ useActiveWorkspace: () => mocks.workspace }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }))

function givenProgress(progress: Partial<OnboardingProgress>, { open = true }: { open?: boolean } = {}) {
  const full: OnboardingProgress = {
    brand: true,
    deliverable: false,
    clientAccess: false,
    clientFeedback: false,
    brandId: 7,
    taskId: null,
    ...progress,
  }
  const done = [full.brand, full.deliverable, full.clientAccess, full.clientFeedback].filter(Boolean).length
  vi.mocked(useOnboarding).mockReturnValue({
    progress: full,
    done,
    total: 4,
    complete: done === 4,
    open,
    setOpen: mocks.setOpen,
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof useOnboarding>)
}

const board = (id: string, role: WorkspaceRole | null, createdAt: string | null = "2026-10-01T00:00:00"): GuideBoard => ({
  id,
  role,
  createdAt,
})

beforeEach(() => {
  mocks.push.mockReset()
  mocks.setOpen.mockReset()
  mocks.workspace = { profile: { id: "p-1", role: "OWNER" }, profileFolders: [], workspaceId: null }
})

describe("GettingStartedCard — the count printed, explanations behind a (?) (help tips)", () => {
  it("prints the count and puts what the steps lead to behind the title's (?)", () => {
    givenProgress({})
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    expect(screen.getByText("1 of 4 done")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Getting started" })).toHaveAccessibleDescription(
      "From your first brand to your client's first approval."
    )
    expect(screen.getByText("From your first brand to your client's first approval.")).not.toBeVisible()
  })

  it("each step card shows its title and action; its detail is behind its own (?)", () => {
    givenProgress({})
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    expect(screen.getByRole("button", { name: "About Give your client a way in" })).toHaveAccessibleDescription(
      "Share the project: a portal link, or invite them by email."
    )
    expect(screen.getByText("Share the project: a portal link, or invite them by email.")).not.toBeVisible()
    // The next step keeps its action on the card face.
    expect(screen.getByText("Create a task").closest("a")).toHaveAttribute("href", "/dashboard/projects/7")
  })

  it("the upload step's (?) replaces the 'Raw footage vs. deliverables' popover and holds its text", () => {
    givenProgress({})
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    expect(screen.queryByRole("button", { name: /Raw footage vs\. deliverables/ })).toBeNull()
    const tip = screen.getByRole("button", { name: "About Upload a deliverable" })
    // The shared copy (where-files-go.tsx), read the same way as on the project's Raw files card.
    expect(tip).toHaveAccessibleDescription(
      /^Upload a cut on a task — it's what the client reviews\. Raw footage goes elsewhere\. Where raw footage and assets go Raw files & assets: The project's own storage/
    )
    expect(tip).toHaveAccessibleDescription(/Links & resources: Drive folders/)
    expect(tip).toHaveAccessibleDescription(/A task's raw footage: The “Add source” link on one task/)
  })

  it("when complete, says so in the title with the closing note in the tip, and no count", () => {
    givenProgress({ deliverable: true, clientAccess: true, clientFeedback: true })
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    expect(screen.getByRole("heading", { name: "You're set up — first review round done" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Getting started" })).toHaveAccessibleDescription(
      "Every step happened for real. You can close this for good."
    )
    expect(screen.queryByText(/of 4 done/)).toBeNull()
  })
})

describe("GettingStartedCard — one lime button per view, the next step not by colour alone (WP2.E)", () => {
  it("the step's action is an outline button, so the page's own lime button (New Task) stays the only one", () => {
    givenProgress({})
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    const action = screen.getByRole("button", { name: "Create a task" })
    expect(action).toHaveAttribute("href", "/dashboard/projects/7")
    expect(action).not.toHaveClass("bg-primary")
    expect(action).toHaveClass("border-border")
  })

  it("marks only the next step as current, with a ring as well as a tint", () => {
    givenProgress({})
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    const steps = screen.getAllByRole("listitem")
    expect(steps.map((step) => step.getAttribute("aria-current"))).toEqual([null, "step", null, null])
    expect(steps[1]).toHaveClass("ring-1", "ring-inset", "ring-primary-ink", "border-primary-ink")
    expect(steps[0]).not.toHaveClass("ring-1")
  })

  it("titles the card with the section role", () => {
    givenProgress({})
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    expect(screen.getByRole("heading", { level: 2, name: "Getting started" })).toHaveClass("text-section")
  })
})

describe("GettingStartedCard — the close button names a way back only where there is one (review fix)", () => {
  const ownedBoard = { id: "oct", myRole: "OWNER", createdAt: "2026-10-01T00:00:00" }

  it("names the top bar's chip from md up, while steps are left, for a viewer the chip's rule picks", () => {
    mocks.workspace.profileFolders = [ownedBoard]
    givenProgress({})
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    // Two whole names, one shown at a time: the chip is drawn from md up only, so the name pointing at it is too
    // (jsdom applies no CSS, so both are in the tree here; a browser drops the display:none one).
    const wide = screen.getByText("Close — reopen it from Getting started")
    expect(wide).toHaveClass("sr-only", "hidden", "md:inline")
    expect(screen.getByText("Close")).toHaveClass("sr-only", "md:hidden")
    const close = wide.closest("button")!
    expect(close).not.toHaveAttribute("aria-label")
    fireEvent.click(close)
    expect(mocks.setOpen).toHaveBeenCalledWith(false)
  })

  it("says only 'Close' once every step is done: the chip hides at 4/4", () => {
    mocks.workspace.profileFolders = [ownedBoard]
    givenProgress({ deliverable: true, clientAccess: true, clientFeedback: true })
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument()
    expect(screen.getByText("Close")).not.toHaveClass("md:hidden")
    expect(screen.queryByText(/reopen it/)).toBeNull()
  })

  it("says only 'Close' to a board manager who never gets the chip (agency role USER, the board page's card)", () => {
    mocks.workspace.profile = { id: "p-1", role: "USER" }
    mocks.workspace.profileFolders = [{ ...ownedBoard, myRole: "ADMIN" }]
    givenProgress({})
    render(<GettingStartedCard profileId="p-1" workspaceId="ws-1" />)

    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument()
    expect(screen.getByText("Close")).not.toHaveClass("md:hidden")
    expect(screen.queryByText(/reopen it/)).toBeNull()
  })
})

describe("gettingStartedBoardId — where the guide lives (WP2.E, PLAN-REVIEW #19)", () => {
  it("is null for anyone who isn't the agency's Owner or Supervisor, whatever their board roles", () => {
    const boards = [board("oct", "OWNER"), board("sep", "ADMIN")]
    expect(gettingStartedBoardId("USER", boards, "oct")).toBeNull()
    expect(gettingStartedBoardId("CLIENT", boards, "oct")).toBeNull()
    expect(gettingStartedBoardId(null, boards, "oct")).toBeNull()
    expect(gettingStartedBoardId(undefined, boards, "oct")).toBeNull()
  })

  it("is null for an agency Owner or Supervisor who manages no board (Editor everywhere, or no board yet)", () => {
    expect(gettingStartedBoardId("OWNER", [board("oct", "MEMBER"), board("sep", "MEMBER")], "oct")).toBeNull()
    expect(gettingStartedBoardId("ADMIN", [board("oct", null)], "oct")).toBeNull()
    expect(gettingStartedBoardId("OWNER", [], null)).toBeNull()
  })

  it("is the active board when the viewer manages it (board Owner or Supervisor)", () => {
    const boards = [board("oct", "OWNER", "2026-10-01T00:00:00"), board("sep", "ADMIN", "2026-09-01T00:00:00")]
    expect(gettingStartedBoardId("OWNER", boards, "sep")).toBe("sep")
    expect(gettingStartedBoardId("ADMIN", boards, "oct")).toBe("oct")
  })

  it("is the most recently created managed board when the active one isn't managed, or there is none", () => {
    const boards = [
      board("aug", "ADMIN", "2026-08-01T00:00:00"),
      board("sep", "MEMBER", "2026-10-20T00:00:00"),
      board("oct", "OWNER", "2026-10-01T00:00:00"),
    ]
    expect(gettingStartedBoardId("OWNER", boards, "sep")).toBe("oct")
    expect(gettingStartedBoardId("OWNER", boards, null)).toBe("oct")
    expect(gettingStartedBoardId("OWNER", boards, "gone")).toBe("oct")
  })

  it("ranks a board without a readable creation time last", () => {
    const boards = [board("old", "OWNER", "2025-01-01T00:00:00"), board("odd", "OWNER", null), board("bad", "OWNER", "not a date")]
    expect(gettingStartedBoardId("OWNER", boards, null)).toBe("old")
    expect(gettingStartedBoardId("OWNER", [board("odd", "OWNER", null)], null)).toBe("odd")
  })
})

describe("GettingStartedChip — reopens the card only where it is (WP2.E)", () => {
  it("shows the count while steps are left and the card is closed, and reopens it on Global View", () => {
    mocks.workspace.profileFolders = [{ id: "oct", myRole: "OWNER", createdAt: "2026-10-01T00:00:00" }]
    givenProgress({}, { open: false })
    render(<GettingStartedChip profileId="p-1" />)

    const chip = screen.getByRole("button", { name: "Getting started 1/4" })
    fireEvent.click(chip)
    expect(mocks.setOpen).toHaveBeenCalledWith(true)
    expect(mocks.push).toHaveBeenCalledWith("/dashboard/tasks")
  })

  it("hides itself when the viewer manages no board, so it never opens Global View without the card", () => {
    mocks.workspace.profileFolders = [{ id: "oct", myRole: "MEMBER", createdAt: "2026-10-01T00:00:00" }]
    givenProgress({}, { open: false })
    render(<GettingStartedChip profileId="p-1" />)

    expect(screen.queryByRole("button", { name: /Getting started/ })).toBeNull()
  })

  it("shows nothing until the agency's boards are known", () => {
    mocks.workspace.profileFolders = []
    givenProgress({}, { open: false })
    render(<GettingStartedChip profileId="p-1" />)

    expect(screen.queryByRole("button", { name: /Getting started/ })).toBeNull()
  })

  it("is never shown to an editor (agency role USER), even one who manages a board", () => {
    mocks.workspace.profile = { id: "p-1", role: "USER" }
    mocks.workspace.profileFolders = [{ id: "oct", myRole: "ADMIN", createdAt: "2026-10-01T00:00:00" }]
    givenProgress({}, { open: false })
    render(<GettingStartedChip profileId="p-1" />)

    expect(screen.queryByRole("button", { name: /Getting started/ })).toBeNull()
  })

  it("reads the agency role of the agency it was given only", () => {
    mocks.workspace.profile = { id: "other", role: "OWNER" }
    mocks.workspace.profileFolders = [{ id: "oct", myRole: "OWNER", createdAt: "2026-10-01T00:00:00" }]
    givenProgress({}, { open: false })
    render(<GettingStartedChip profileId="p-1" />)

    expect(screen.queryByRole("button", { name: /Getting started/ })).toBeNull()
  })

  it("hides while the card is open, and once every step is done", () => {
    mocks.workspace.profileFolders = [{ id: "oct", myRole: "OWNER", createdAt: "2026-10-01T00:00:00" }]
    givenProgress({}, { open: true })
    const { unmount } = render(<GettingStartedChip profileId="p-1" />)
    expect(screen.queryByRole("button", { name: /Getting started/ })).toBeNull()
    unmount()

    givenProgress({ deliverable: true, clientAccess: true, clientFeedback: true }, { open: false })
    render(<GettingStartedChip profileId="p-1" />)
    expect(screen.queryByRole("button", { name: /Getting started/ })).toBeNull()
  })
})
