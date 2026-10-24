import { beforeEach, describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor } from "@testing-library/react"

import { ApiError, getDiscussionThread, markDiscussionRead, postDiscussionMessage } from "@/lib/api"
import type { DiscussionMessage } from "@/lib/api"
import type { WorkspaceMemberRow } from "@/lib/hooks/use-workspace-members"
import ChannelThread, { findSuggestionTrigger } from "./channel-thread"

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  return {
    ...actual,
    getDiscussionThread: vi.fn(),
    postDiscussionMessage: vi.fn(),
    markDiscussionRead: vi.fn(),
    deleteDiscussionMessage: vi.fn(),
  }
})

const MEMBERS: WorkspaceMemberRow[] = [
  { userId: "u-me", role: "ADMIN", username: "testuser", displayName: "Test User", avatarUrl: null },
  { userId: "u-ed", role: "MEMBER", username: "testeditor", displayName: "Test Editor", avatarUrl: null },
  { userId: "u-sup", role: "ADMIN", username: "testsup", displayName: "Test Supervisor", avatarUrl: null },
]
const REFERENCES = {
  projects: [{ id: 25, name: "GPT-QA-Project-1 · GPT-QA-Brand-1", detail: "Projects" }],
  tasks: [],
}

function message(body: string): DiscussionMessage {
  return {
    id: "m-1",
    author: { userId: "u-me", name: "Test User", avatarUrl: null },
    clientAuthor: null,
    body,
    createdAt: "2026-10-24T09:00:00Z",
    mine: true,
    mentions: [],
    tasks: [],
    projects: [],
  }
}

function renderThread() {
  vi.mocked(getDiscussionThread).mockResolvedValue({
    code: 200,
    message: "OK",
    data: {
      projectId: null,
      projectName: null,
      channel: { key: "global", kind: "GLOBAL", title: "Global", guestsCanSee: false, lastMessageAt: null, lastMessagePreview: null, unread: 0 },
      messages: [],
      hasMore: false,
      lastReadAt: null,
      unread: 0,
    },
  } as never)
  vi.mocked(markDiscussionRead).mockResolvedValue({ code: 200, message: "OK", data: null } as never)
  render(
    <ChannelThread
      profileId="p-1"
      channelKey="global"
      members={MEMBERS}
      currentUserId="u-me"
      references={REFERENCES}
      onOpenTask={vi.fn()}
      emptyHint="Talk to your agency."
    />
  )
}

async function composer() {
  await screen.findByText("No messages yet")
  return screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement
}

/** Types like a person does: the text, with the caret at its end. */
function type(box: HTMLTextAreaElement, text: string) {
  fireEvent.change(box, { target: { value: text, selectionStart: text.length, selectionEnd: text.length } })
}

beforeEach(() => {
  localStorage.clear()
  vi.mocked(getDiscussionThread).mockReset()
  vi.mocked(postDiscussionMessage).mockReset()
  vi.mocked(markDiscussionRead).mockReset()
})

describe("findSuggestionTrigger", () => {
  it("fires on @ and # at the start or after a space, with the query typed so far", () => {
    expect(findSuggestionTrigger("@", 1)).toEqual({ kind: "@", query: "", start: 0 })
    expect(findSuggestionTrigger("hi @Test", 8)).toEqual({ kind: "@", query: "Test", start: 3 })
    expect(findSuggestionTrigger("see #GPT-QA", 11)).toEqual({ kind: "#", query: "GPT-QA", start: 4 })
    // A two-word name is still one query.
    expect(findSuggestionTrigger("@Test Ed", 8)).toEqual({ kind: "@", query: "Test Ed", start: 0 })
  })

  it("stays quiet for emails, C#, a lone space after the mark and text that moved on", () => {
    expect(findSuggestionTrigger("mail me@example.com", 19)).toBeNull()
    expect(findSuggestionTrigger("C#", 2)).toBeNull()
    expect(findSuggestionTrigger("@ ", 2)).toBeNull()
    expect(findSuggestionTrigger("hello world", 11)).toBeNull()
    // The caret is before the mark: nothing is being typed there.
    expect(findSuggestionTrigger("@Test", 0)).toBeNull()
  })
})

describe("ChannelThread composer — send button", () => {
  it("the Send button sends exactly what Enter would, once, and clears the draft only after it worked", async () => {
    renderThread()
    const box = await composer()
    vi.mocked(postDiscussionMessage).mockResolvedValue({ code: 200, message: "OK", data: message("GPT-QA dock 1") } as never)

    type(box, "GPT-QA dock 1")
    const send = screen.getByRole("button", { name: "Send message" })
    fireEvent.click(send)
    fireEvent.click(send)

    await waitFor(() => expect(box.value).toBe(""))
    expect(postDiscussionMessage).toHaveBeenCalledTimes(1)
    expect(postDiscussionMessage).toHaveBeenCalledWith("p-1", "global", {
      body: "GPT-QA dock 1",
      mentionIds: [],
      taskIds: [],
      projectIds: [],
    })
    expect(await screen.findByText("GPT-QA dock 1")).toBeVisible()
  })

  it("keeps the draft and says so when sending fails", async () => {
    renderThread()
    const box = await composer()
    vi.mocked(postDiscussionMessage).mockRejectedValue(new ApiError(500, "Boom"))

    type(box, "still here")
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))

    expect(await screen.findByText("Boom")).toBeVisible()
    expect(box.value).toBe("still here")
  })
})

describe("ChannelThread composer — typing @ and #", () => {
  it("@ lists the teammates (not me), narrows as you type, and Enter picks one without sending", async () => {
    renderThread()
    const box = await composer()

    type(box, "@")
    const list = await screen.findByRole("listbox", { name: "Teammates" })
    expect(list.textContent).toContain("Test Editor")
    expect(list.textContent).toContain("Test Supervisor")
    expect(list.textContent).not.toContain("Test User")

    type(box, "@Test E")
    expect(screen.getAllByRole("option")).toHaveLength(1)
    fireEvent.keyDown(box, { key: "Enter" })

    expect(postDiscussionMessage).not.toHaveBeenCalled()
    expect(box.value).toBe("@Test Editor ")
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()

    // The pick is a real mention: it goes to the server as an id.
    vi.mocked(postDiscussionMessage).mockResolvedValue({ code: 200, message: "OK", data: message("@Test Editor ") } as never)
    fireEvent.click(screen.getByRole("button", { name: "Send message" }))
    await waitFor(() => expect(postDiscussionMessage).toHaveBeenCalledTimes(1))
    expect(vi.mocked(postDiscussionMessage).mock.calls[0][2]).toMatchObject({ mentionIds: ["u-ed"] })
  })

  it("arrow keys move the choice, and Escape closes the list without touching the text", async () => {
    renderThread()
    const box = await composer()

    type(box, "@Test")
    await screen.findByRole("listbox")
    expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true")
    fireEvent.keyDown(box, { key: "ArrowDown" })
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true")

    fireEvent.keyDown(box, { key: "Escape" })
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument()
    expect(box.value).toBe("@Test")
    expect(postDiscussionMessage).not.toHaveBeenCalled()
  })

  it("# offers brands and projects; picking one makes a reference chip and drops the typed text", async () => {
    renderThread()
    const box = await composer()

    type(box, "look at #GPT-QA")
    await screen.findByRole("listbox", { name: "Brands, projects and tasks" })
    fireEvent.keyDown(box, { key: "Enter" })

    expect(postDiscussionMessage).not.toHaveBeenCalled()
    expect(box.value).toBe("look at ")
    expect(screen.getByRole("button", { name: "Remove GPT-QA-Project-1 · GPT-QA-Brand-1" })).toBeVisible()
  })

  it("does not pick while an IME composition is in progress (Vietnamese typing)", async () => {
    renderThread()
    const box = await composer()
    vi.mocked(postDiscussionMessage).mockResolvedValue({ code: 200, message: "OK", data: message("x") } as never)

    type(box, "@Test")
    await screen.findByRole("listbox")
    fireEvent.keyDown(box, { key: "Enter", isComposing: true })

    expect(box.value).toBe("@Test")
    expect(postDiscussionMessage).not.toHaveBeenCalled()
  })

  it("plain Enter with no list still sends", async () => {
    renderThread()
    const box = await composer()
    vi.mocked(postDiscussionMessage).mockResolvedValue({ code: 200, message: "OK", data: message("hello") } as never)

    type(box, "hello")
    fireEvent.keyDown(box, { key: "Enter" })

    await waitFor(() => expect(postDiscussionMessage).toHaveBeenCalledTimes(1))
  })
})
