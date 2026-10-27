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

/**
 * QA S6 (BUG-S6-006) — the log named people from the folder's member list and called everyone else "A former member",
 * so an invitee who had never joined was reported as having left, and the search (which reads that same label) could
 * not find them by username.
 */
describe("NotificationLogDialog — naming someone who isn't a member", () => {
  function withEntry(entry: Record<string, unknown>) {
    vi.mocked(getNotificationLog).mockResolvedValue({
      code: 200,
      message: "OK",
      data: {
        entries: [
          {
            id: "e-1",
            source: "INVITATION",
            type: "WORKSPACE_INVITATION",
            title: "Invited to join the workspace",
            body: "As member",
            recipientUserId: "u-foreign",
            recipientEmail: null,
            recipientName: null,
            taskId: null,
            taskTitle: null,
            createdAt: "2026-10-26T12:37:00",
            inApp: null,
            email: "PENDING",
            emailSentAt: null,
            push: null,
            ...entry,
          },
        ],
        nextBefore: null,
      },
    } as unknown as Awaited<ReturnType<typeof getNotificationLog>>)
  }

  it("uses the name the server resolved, and never calls them a former member", async () => {
    withEntry({ recipientName: "Test Foreign" })
    render(<NotificationLogDialog open onOpenChange={vi.fn()} workspaceId="ws-1" workspaceName="Main" profileId="p-1" />)

    expect(await screen.findByText("Test Foreign")).toBeVisible()
    expect(screen.queryByText("A former member")).not.toBeInTheDocument()
  })

  it("says they are outside the folder when the server could not name them", async () => {
    withEntry({ recipientName: null })
    render(<NotificationLogDialog open onOpenChange={vi.fn()} workspaceId="ws-1" workspaceName="Main" profileId="p-1" />)

    expect(await screen.findByText("Someone outside this folder")).toBeVisible()
    expect(screen.queryByText("A former member")).not.toBeInTheDocument()
  })
})
