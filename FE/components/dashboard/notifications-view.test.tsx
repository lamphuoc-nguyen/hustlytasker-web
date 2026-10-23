import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import type { ApiResponse, NotificationListResponse, NotificationResponse } from "@/lib/api"
import { getNotifications } from "@/lib/api"
import NotificationsView from "./notifications-view"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the inbox shows its title, the unread count, the tabs and the rows;
 * what the page is and how archiving works sit behind (?)s.
 */

vi.mock("@/lib/hooks/use-notifications", () => ({
  useNotifications: () => ({ unreadCount: 2, markRead: vi.fn(), markAllRead: vi.fn(), archive: vi.fn() }),
}))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getNotifications: vi.fn(), clearArchivedNotifications: vi.fn() }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const ROW: NotificationResponse = {
  id: "n-1",
  type: "TASK_ASSIGNED",
  title: "You were assigned “Teaser cut”",
  body: "",
  actorId: null,
  taskId: null,
  link: null,
  isRead: false,
  isArchived: false,
  createdAt: new Date().toISOString(),
} as NotificationResponse

const HOVER = "Hover any row to archive it; on a touch screen every row shows an Archive button. Archived ones move to the Archived tab."
const ARCHIVED = "Archived notifications stay here until you clear them. Clearing deletes them for good."

beforeEach(() => {
  vi.mocked(getNotifications).mockResolvedValue(ok<NotificationListResponse>({ items: [ROW], nextCursor: null, unreadCount: 2 }))
})

describe("Notifications — help tips", () => {
  it("keeps the count in view; the page's description and the archive notes are tips", async () => {
    render(<NotificationsView />)
    expect(await screen.findByText("You were assigned “Teaser cut”")).toBeVisible()

    expect(screen.getByRole("heading", { name: "Notifications" })).toBeVisible()
    expect(screen.getByText("2 unread.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Notifications" })).toHaveAccessibleDescription(
      "Your updates and action items."
    )
    expect(screen.getByText("Your updates and action items.")).not.toBeVisible()

    expect(screen.getByRole("button", { name: "About archiving notifications" })).toHaveAccessibleDescription(
      `${HOVER} ${ARCHIVED}`
    )
    expect(screen.getByText(/^Hover any row to archive it;/)).not.toBeVisible()
  })

  it("keeps the clear-archived confirmation in view", async () => {
    render(<NotificationsView />)
    await screen.findByText("You were assigned “Teaser cut”")

    fireEvent.click(screen.getByRole("button", { name: "Clear archived" }))
    expect(
      await screen.findByText(
        "This permanently deletes every notification you've archived — there's no list to preview first, and no undo."
      )
    ).toBeVisible()
  })

  it("shows Archive on keyboard focus, not only on hover (BUG-S1-022)", async () => {
    render(<NotificationsView />)
    await screen.findByText("You were assigned “Teaser cut”")

    // jsdom has no CSS, so check the classes that reveal the button: focus shows it and hides the time label it sits on.
    const archive = screen.getByRole("button", { name: "Archive" })
    expect(archive).toHaveClass("focus-visible:opacity-100")
    expect(archive.parentElement?.firstElementChild).toHaveClass("group-focus-within:opacity-0")
  })

  it("keeps Archive visible and tappable on a touch screen, beside the time (BUG-S1-022)", async () => {
    render(<NotificationsView />)
    await screen.findByText("You were assigned “Teaser cut”")

    // No hover on a touch screen: the button is shown, not stacked on the time label, and both sit in a row.
    const archive = screen.getByRole("button", { name: "Archive" })
    expect(archive).toHaveClass("[@media(hover:none)]:opacity-100", "[@media(hover:none)]:static")
    expect(archive.parentElement?.firstElementChild).toHaveClass("[@media(hover:none)]:static")
    expect(archive.parentElement).toHaveClass("[@media(hover:none)]:flex")
  })
})
