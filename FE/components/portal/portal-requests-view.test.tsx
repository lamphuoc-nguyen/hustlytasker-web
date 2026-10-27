import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import { getPortalRequests } from "@/lib/api"
import { usePortal } from "@/lib/hooks/use-portal"
import PortalRequestsView from "./portal-requests-view"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getPortalRequests: vi.fn() }
})
vi.mock("@/lib/hooks/use-portal", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-portal")>()
  return { ...actual, usePortal: vi.fn() }
})

const LIST_HELP = "Requests you send the team will show up here."

function givenPortal({ acceptsRequests = true, workspaces = [{ id: "ws-1", name: "October" }] } = {}) {
  vi.mocked(usePortal).mockReturnValue({
    token: "tok",
    tasks: [],
    brands: [{ id: 7, name: "Northstar", parentId: null }],
    workspaces,
    acceptsRequests,
    refresh: vi.fn(),
  } as unknown as ReturnType<typeof usePortal>)
}

beforeEach(() => {
  vi.mocked(getPortalRequests).mockResolvedValue({ code: 200, message: "OK", data: [] })
})

describe("PortalRequestsView — subtitles behind a (?), the client's next step printed (help tips)", () => {
  it("names the page with what it lists in a tip, and keeps the empty state's prompt printed", async () => {
    givenPortal()
    render(<PortalRequestsView />)

    expect(screen.getByRole("button", { name: "About Requests" })).toHaveAccessibleDescription(
      "Work you've asked the team for, and where each request stands."
    )
    expect(screen.getByText("Work you've asked the team for, and where each request stands.")).not.toBeVisible()
    expect(await screen.findByText("No requests yet")).toBeVisible()
    expect(screen.getByText("Need something new? Send a request and follow it here.")).toBeVisible()
    // WP3.D: the design system's Empty.
    expect(screen.getByText("No requests yet").closest('[data-slot="empty"]')).not.toBeNull()
    expect(screen.queryByRole("button", { name: "About the request list" })).toBeNull()
  })

  it("paused: the warning stays printed and what the list is for moves into a tip", async () => {
    givenPortal({ acceptsRequests: false })
    render(<PortalRequestsView />)

    await screen.findByText("No requests yet")
    expect(
      screen.getByText("The team has paused new requests — reach out to them directly if you need something.")
    ).toBeVisible()
    expect(screen.getByRole("button", { name: "About the request list" })).toHaveAccessibleDescription(LIST_HELP)
    expect(screen.getByText(LIST_HELP)).not.toBeVisible()
    expect(screen.queryByText("Need something new? Send a request and follow it here.")).toBeNull()
  })

  it("no workspace to file under: says so, printed", async () => {
    givenPortal({ workspaces: [] })
    render(<PortalRequestsView />)

    expect(
      await screen.findByText("New requests aren't available yet — the team has no active folder to add them to.")
    ).toBeVisible()
  })
})

describe("PortalRequestsView — what the client typed", () => {
  it("shows it as typed, not with the HTML escaping the API stores it in", async () => {
    givenPortal()
    vi.mocked(getPortalRequests).mockResolvedValue({
      code: 200,
      message: "OK",
      data: [{
        id: "r1", title: "Q&amp;A &lt;teaser&gt;", videoList: "&quot;Intro&quot; &amp; outro", desiredType: "Reel &amp; Story",
        desiredDeadline: null, clientId: 7, workspaceId: "ws-1", status: "REJECTED", rejectionNote: "We&#39;re booked",
        taskId: null, createdAt: "2026-10-01T10:00:00", reviewedAt: "2026-10-02T10:00:00",
      }],
    })
    render(<PortalRequestsView />)

    expect(await screen.findByText("Q&A <teaser>")).toBeVisible()
    expect(screen.getByText('"Intro" & outro')).toBeVisible()
    expect(screen.getByText(/Reel & Story/)).toBeVisible()
    expect(screen.getByText("We're booked")).toBeVisible()
    expect(document.body.textContent).not.toMatch(/&amp;|&lt;|&quot;|&#39;/)
  })
})
