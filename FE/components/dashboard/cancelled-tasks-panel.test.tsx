import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import { getCancelledTasks } from "@/lib/api"
import CancelledTasksPanel from "./cancelled-tasks-panel"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the panel prints its title, the count and the list; what Restore does
// sits behind the (?) after the title.

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getCancelledTasks: vi.fn() }
})

const HELP = "Restoring puts a task back with its assignee, or on the marketplace if it had none."

describe("Cancelled tasks — help tip", () => {
  it("moves what Restore does into the title's (?); the count and the empty state stay printed", async () => {
    vi.mocked(getCancelledTasks).mockResolvedValue({
      code: 200,
      message: "OK",
      data: { content: [], totalElements: 0, last: true },
    } as never)
    render(<CancelledTasksPanel workspaceId="ws-1" members={[]} onOpenTask={vi.fn()} onRestored={vi.fn()} />)

    expect(await screen.findByText("No cancelled tasks.")).toBeVisible()
    expect(screen.getByRole("heading", { name: "Cancelled tasks" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Cancelled tasks" })).toHaveAccessibleDescription(HELP)
    expect(screen.getByText(HELP)).not.toBeVisible()
    expect(screen.getByText("0")).toBeVisible()
  })
})

describe("Cancelled tasks — D13 removed assignee", () => {
  const row = { id: "t1", title: "Recap reel", type: "Short", workspaceId: "ws-1", version: 1, updatedAt: "2026-10-01T10:00:00Z" }

  it("keeps a removed assignee's name with the marker instead of reading Unassigned", async () => {
    vi.mocked(getCancelledTasks).mockResolvedValue({
      code: 200,
      message: "OK",
      data: {
        content: [{ ...row, assigneeId: "lan", assigneeRemoved: true, assigneeRemovedFrom: "AGENCY", assigneeRemovedName: "Lan" }],
        totalElements: 1,
        last: true,
      },
    } as never)
    render(<CancelledTasksPanel workspaceId="ws-1" members={[]} onOpenTask={vi.fn()} onRestored={vi.fn()} />)

    expect(await screen.findByText(/Lan \(Removed from the agency\)/)).toBeVisible()
    expect(screen.queryByText(/Unassigned/)).not.toBeInTheDocument()
  })

  it("still reads Unassigned when nobody holds the task", async () => {
    vi.mocked(getCancelledTasks).mockResolvedValue({
      code: 200,
      message: "OK",
      data: { content: [{ ...row, assigneeId: null }], totalElements: 1, last: true },
    } as never)
    render(<CancelledTasksPanel workspaceId="ws-1" members={[]} onOpenTask={vi.fn()} onRestored={vi.fn()} />)

    expect(await screen.findByText(/Unassigned/)).toBeVisible()
    expect(screen.queryByText(/Removed from|No longer in/)).not.toBeInTheDocument()
  })
})
