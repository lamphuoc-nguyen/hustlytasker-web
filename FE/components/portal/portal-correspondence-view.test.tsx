import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import { getPortalComments, getPortalConversation, postPortalComment } from "@/lib/api"
import { usePortal } from "@/lib/hooks/use-portal"
import PortalCorrespondenceView from "./portal-correspondence-view"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getPortalConversation: vi.fn(), getPortalComments: vi.fn(), postPortalComment: vi.fn() }
})
vi.mock("@/lib/hooks/use-portal", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/hooks/use-portal")>()
  return { ...actual, usePortal: vi.fn() }
})

function givenPortal(canComment: boolean) {
  vi.mocked(usePortal).mockReturnValue({
    token: "tok",
    tasks: [],
    access: { canComment, canApprove: false },
  } as unknown as ReturnType<typeof usePortal>)
}

beforeEach(() => {
  vi.mocked(getPortalConversation).mockResolvedValue({
    code: 200,
    message: "OK",
    data: { messages: [], hasMore: false },
  } as unknown as Awaited<ReturnType<typeof getPortalConversation>>)
})

describe("PortalCorrespondenceView — subtitles behind a (?) (help tips)", () => {
  it("names the page and the general conversation, each with its sentence in a tip", async () => {
    givenPortal(true)
    render(<PortalCorrespondenceView />)

    expect(screen.getByRole("heading", { name: "Correspondence" })).toBeVisible()
    expect(screen.getByRole("button", { name: "About Correspondence" })).toHaveAccessibleDescription(
      "Questions and notes, kept alongside the work they belong to."
    )
    expect(screen.getByText("Questions and notes, kept alongside the work they belong to.")).not.toBeVisible()

    expect(screen.getByRole("button", { name: "About General conversation" })).toHaveAccessibleDescription(
      "Anything not about one piece of work — the team reads it here."
    )
    expect(screen.getByText("Anything not about one piece of work — the team reads it here.")).not.toBeVisible()
    // The empty state stays printed.
    expect(await screen.findByText("No messages yet. Start the conversation below.")).toBeVisible()
  })

  it("keeps a view-only link's limit printed", async () => {
    givenPortal(false)
    render(<PortalCorrespondenceView />)

    expect(await screen.findByText("Your link can read this conversation but not reply.")).toBeVisible()
  })
})

describe("PortalCorrespondenceView — a long thread", () => {
  const comment = (id: string, body: string) => ({ id, body, authorType: "TEAM", createdAt: "2026-10-31T16:00:00Z", reactions: {} })

  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", { configurable: true, get: () => 900 })
    vi.mocked(usePortal).mockReturnValue({
      token: "tok",
      tasks: [{ id: "t-1", title: "Nested Sequence 07" }],
      access: { canComment: true, canApprove: false },
    } as unknown as ReturnType<typeof usePortal>)
    vi.mocked(getPortalComments).mockResolvedValue({
      data: [comment("c-1", "First cut is up")],
    } as unknown as Awaited<ReturnType<typeof getPortalComments>>)
  })

  afterEach(() => {
    delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight
  })

  async function openThread() {
    render(<PortalCorrespondenceView />)
    fireEvent.click(screen.getByRole("button", { name: "Nested Sequence 07" }))
    const first = await screen.findByText("First cut is up")
    return first.closest(".overflow-y-auto") as HTMLElement
  }

  it("opens on the newest message", async () => {
    const thread = await openThread()

    expect(screen.getByRole("heading", { name: "Nested Sequence 07" })).toBeVisible()
    expect(thread.scrollTop).toBe(900)
  })

  it("leaves a reader who scrolled up where they are, and comes back down when they send", async () => {
    const thread = await openThread()
    thread.scrollTop = 100
    fireEvent.scroll(thread)

    fireEvent.click(screen.getByRole("button", { name: "Add a reaction" }))
    fireEvent.click(screen.getByRole("button", { name: "👍" }))
    await screen.findByRole("button", { name: "👍 1" })
    expect(thread.scrollTop).toBe(100)

    vi.mocked(postPortalComment).mockResolvedValue({
      data: comment("c-2", "Thanks"),
    } as unknown as Awaited<ReturnType<typeof postPortalComment>>)
    fireEvent.change(screen.getByPlaceholderText("Write a message..."), { target: { value: "Thanks" } })
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))
    await screen.findByText("Thanks")
    await waitFor(() => expect(thread.scrollTop).toBe(900))
  })
})
