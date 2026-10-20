import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import { getNotificationLog } from "@/lib/api"
import NotificationLogDialog from "./notification-log-dialog"

/** Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the log's subtitle sits behind a (?); the dialog keeps it as its description. */

vi.mock("@/lib/hooks/use-workspace-members", () => ({
  useWorkspaceMembers: () => ({ members: [] }),
  memberDisplayName: (m: { displayName: string }) => m.displayName,
}))
vi.mock("@/components/dashboard/task-view/task-view-overlay", () => ({ useOpenTask: () => vi.fn() }))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getNotificationLog: vi.fn() }
})

const ABOUT = "What Main told the team about its tasks, and the invitations that went out."

beforeEach(() => {
  vi.mocked(getNotificationLog).mockResolvedValue({
    code: 200,
    message: "OK",
    data: { entries: [], nextBefore: null },
  } as unknown as Awaited<ReturnType<typeof getNotificationLog>>)
})

describe("NotificationLogDialog — help tip", () => {
  it("moves the subtitle into the title's tip; the empty state stays", async () => {
    render(<NotificationLogDialog open onOpenChange={vi.fn()} workspaceId="ws-1" workspaceName="Main" profileId="p-1" />)

    expect(await screen.findByText("Nothing has gone out yet.")).toBeVisible()
    expect(screen.getByRole("heading", { name: "Notification Log" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Notification Log" })).toHaveAccessibleDescription(ABOUT)
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(ABOUT)
    expect(
      screen.getAllByText(ABOUT).find((el) => el.getAttribute("data-slot") === "dialog-description")
    ).toHaveClass("sr-only")
  })
})
