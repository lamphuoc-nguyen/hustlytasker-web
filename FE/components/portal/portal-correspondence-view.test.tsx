import { beforeEach, describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import { getPortalConversation } from "@/lib/api"
import { usePortal } from "@/lib/hooks/use-portal"
import PortalCorrespondenceView from "./portal-correspondence-view"

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return { ...actual, getPortalConversation: vi.fn() }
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
