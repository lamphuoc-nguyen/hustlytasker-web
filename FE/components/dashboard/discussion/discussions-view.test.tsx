import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import type { ApiResponse, DiscussionChannel, DiscussionFeed } from "@/lib/api"
import { getDiscussionActivity, getDiscussionChannels, getDiscussionMentions, searchDiscussions } from "@/lib/api"
import DiscussionsView from "./discussions-view"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): Discussions shows names, audiences and empty-state headlines. What a
 * feed holds, who reads a channel and each fixed row's hint sit behind (?)s; a press on a row's (?) doesn't open it.
 */

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => router }))
vi.mock("@/lib/hooks/use-active-workspace", () => ({
  useActiveWorkspace: () => ({ profile: { id: "p-1", name: "Northstar Studio", role: "OWNER" }, workspaceId: "ws-1" }),
}))
vi.mock("@/lib/hooks/use-client-tree", () => ({ useClientTree: () => ({ roots: [] }) }))
vi.mock("@/lib/hooks/use-current-user", () => ({ useCurrentUser: () => ({ user: { id: "u-1" } }) }))
vi.mock("@/lib/hooks/use-workspace-members", () => ({
  useWorkspaceMembers: () => ({ members: [] }),
  memberDisplayName: (m: { displayName: string }) => m.displayName,
}))
vi.mock("@/components/dashboard/task-view/task-view-overlay", () => ({ useOpenTask: () => vi.fn() }))
vi.mock("@/components/dashboard/create-task/search-picker", () => ({ LetterAvatar: () => null }))
vi.mock("@/components/dashboard/discussion/channel-thread", () => ({
  default: () => <div data-testid="channel-thread" />,
  MessageRefs: () => null,
  authorName: () => "",
  projectReferences: () => [],
  renderBody: (body: string) => body,
  timeLabel: () => "",
}))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getDiscussionChannels: vi.fn(),
    getDiscussionMentions: vi.fn(),
    getDiscussionActivity: vi.fn(),
    searchDiscussions: vi.fn(),
    getTasks: vi.fn(),
  }
})

function ok<T>(data: T): ApiResponse<T> {
  return { code: 200, message: "OK", data }
}

const EMPTY_FEED: DiscussionFeed = { items: [], hasMore: false }
const GLOBAL: DiscussionChannel = {
  key: "global",
  kind: "GLOBAL",
  title: "Global",
  guestsCanSee: false,
  lastMessageAt: null,
  lastMessagePreview: null,
  unread: 3,
}

function renderView(props: { channel?: string; view?: string; q?: string } = {}) {
  return render(
    <DiscussionsView
      initialChannel={props.channel ?? null}
      initialView={props.view ?? null}
      initialQuery={props.q ?? ""}
    />
  )
}

/** The conversation pane (the right column) — its header holds the feed's title and tip. */
const pane = () => screen.getByRole("heading", { level: 2 }).closest("section")!
const nav = () => screen.getByRole("navigation", { name: "Conversations" })

beforeEach(() => {
  router.replace.mockReset()
  vi.mocked(getDiscussionChannels).mockResolvedValue(ok([GLOBAL]))
  vi.mocked(getDiscussionMentions).mockResolvedValue(ok(EMPTY_FEED))
  vi.mocked(getDiscussionActivity).mockResolvedValue(ok(EMPTY_FEED))
  vi.mocked(searchDiscussions).mockResolvedValue(ok(EMPTY_FEED))
})

describe("Discussions — fixed rows", () => {
  it("each row shows its name; its hint is in a (?) that doesn't open the row", async () => {
    renderView()
    await screen.findByText("No mentions yet")

    const rows: [string, string][] = [
      ["Threads", "Messages that mention you"],
      ["Activity", "Everything new, all channels"],
      ["Global", "Everyone on the team"],
    ]
    for (const [name, hint] of rows) {
      const tip = within(nav()).getByRole("button", { name: `About ${name}` })
      expect(tip).toHaveAccessibleDescription(hint)
      expect(within(nav()).getByText(hint)).not.toBeVisible()
    }
    expect(within(nav()).getByRole("button", { name: "Threads" })).toHaveAttribute("aria-current", "page")
    // The unread count stays on the row, and in its name.
    expect(await within(nav()).findByRole("button", { name: "Global, 3 unread" })).toBeVisible()

    fireEvent.click(within(nav()).getByRole("button", { name: "About Activity" }))
    expect(router.replace).not.toHaveBeenCalled()
    fireEvent.click(within(nav()).getByRole("button", { name: "Activity" }))
    expect(router.replace).toHaveBeenCalledWith("/dashboard/discussions?view=activity", { scroll: false })
  })
})

describe("Discussions — feeds", () => {
  it("Threads: what the feed holds is the title's tip; the empty state is just its headline", async () => {
    renderView()
    expect(await screen.findByText("No mentions yet")).toBeVisible()

    expect(within(pane()).getByRole("heading", { name: "Threads" })).toBeVisible()
    // Named after the feed, so it never shares "About Threads" with the left column's row while both are on screen.
    expect(within(pane()).getByRole("button", { name: "About the Threads feed" })).toHaveAccessibleDescription(
      "When a teammate @mentions you, it shows up here. There are no reply threads yet — mentions are what land here."
    )
    expect(screen.getByText(/^When a teammate @mentions you/)).not.toBeVisible()
    // One "About Threads" on the page: the left column's row.
    expect(screen.getAllByRole("button", { name: "About Threads" })).toHaveLength(1)
  })

  it("Activity: the empty state keeps its call to action", async () => {
    renderView({ view: "activity" })
    expect(await screen.findByText("No messages yet")).toBeVisible()

    expect(screen.getByText("Start a conversation from the search box on the left.")).toBeVisible()
    expect(within(pane()).getByRole("button", { name: "About the Activity feed" })).toHaveAccessibleDescription(
      "The newest messages across every conversation you can see."
    )
    expect(screen.getByText("The newest messages across every conversation you can see.")).not.toBeVisible()
  })

  it("Search: the tip says what search looks at; the empty state says what to do", async () => {
    renderView({ view: "search", q: "brief" })
    expect(await screen.findByText("No matches")).toBeVisible()

    expect(screen.getByText("Try other words.")).toBeVisible()
    expect(within(pane()).getByRole("button", { name: "About search results" })).toHaveAccessibleDescription(
      "Messages containing this text, newest first. Search looks at message text."
    )
  })
})

describe("Discussions — a channel", () => {
  it("keeps the audience chip in view; the sentence spelling it out is its tip", async () => {
    renderView({ channel: "global" })
    expect(await screen.findByTestId("channel-thread")).toBeInTheDocument()

    expect(within(pane()).getByText("Team only")).toBeVisible()
    expect(within(pane()).getByRole("button", { name: "About who reads this conversation" })).toHaveAccessibleDescription(
      "Everyone on the team reads this; clients and guests never do."
    )
    expect(screen.getByText("Everyone on the team reads this; clients and guests never do.")).not.toBeVisible()
    // A channel has no feed tip of its own.
    expect(within(pane()).queryByRole("button", { name: /feed$|^About search results$/ })).not.toBeInTheDocument()
  })
})
