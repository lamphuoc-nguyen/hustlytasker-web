import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import { getReviewAssetVersions, getReviewClientComments, getReviewComments } from "@/lib/api"
import type { ReviewCommentResponse, TaskClientNoteResponse } from "@/lib/api"
import {
  useOpenFeedback,
  type OpenFeedback,
  type OpenFeedbackNote,
  type OpenFeedbackOutput,
  type OpenFeedbackVersion,
} from "@/lib/hooks/use-open-feedback"
import { OpenFeedbackList, portalNotesFrom } from "./open-feedback-list"

vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  getReviewAssetVersions: vi.fn(),
  getReviewComments: vi.fn(),
  getReviewClientComments: vi.fn(),
}))

const TRASH_HELP = "Versions in the trash aren't listed."

let seq = 0
function comment(overrides: Partial<ReviewCommentResponse> = {}): ReviewCommentResponse {
  seq += 1
  return {
    id: `c${seq}`,
    versionId: "v1",
    parentId: null,
    body: `note ${seq}`,
    timecodeMs: null,
    durationMs: null,
    pageNumber: null,
    annotation: null,
    internal: true,
    authorId: "u-sup",
    guestName: null,
    resolvedAt: null,
    resolvedById: null,
    editedAt: null,
    createdAt: "2026-10-02T10:00:00Z",
    attachments: [],
    reactions: [],
    ...overrides,
  }
}

function v(
  assetId: string,
  versionNumber: number,
  current: boolean,
  comments: Array<[ReviewCommentResponse, OpenFeedbackNote["source"]]>,
  error: string | null = null
): OpenFeedbackVersion {
  const versionId = `${assetId}-v${versionNumber}`
  return {
    versionId,
    versionNumber,
    current,
    notes: comments.map(([c, source]) => ({ comment: { ...c, versionId }, source, assetId, versionId, versionNumber, current })),
    openCount: error ? null : comments.length,
    error,
  }
}

function output(assetId: string, name: string | null, versions: OpenFeedbackVersion[], error: string | null = null): OpenFeedbackOutput {
  return { assetId, name, mediaKind: "VIDEO", versions, skippedVersions: 0, error }
}

function feedback(outputs: OpenFeedbackOutput[], overrides: Partial<OpenFeedback> = {}) {
  return { outputs, loading: false, loaded: true, reload: vi.fn(), ...overrides }
}

const authorName = (c: ReviewCommentResponse) => c.guestName ?? (c.authorId === "u-sup" ? "Linh" : "Unknown")

function smallText(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLElement>("*")]
    .flatMap((el) => (el.getAttribute("class") ?? "").split(/\s+/))
    .filter((c) => /^text-\[(9|10|11)px\]$/.test(c))
}

describe("OpenFeedbackList", () => {
  it("names itself, says what it holds (PLAN-REVIEW #2) and keeps the trash rule behind its (?)", () => {
    render(<OpenFeedbackList feedback={feedback([output("a1", "Launch cut", [])])} authorName={authorName} onSelect={vi.fn()} />)

    const section = screen.getByRole("region", { name: "Open feedback" })
    expect(within(section).getByRole("heading", { name: "Open feedback" })).toHaveClass("font-heading", "text-section")
    expect(
      within(section).getByText("Open notes from your team and client on every version of Launch cut")
    ).toBeVisible()
    expect(within(section).getByRole("button", { name: "About Open feedback" })).toHaveAccessibleDescription(TRASH_HELP)
    expect(screen.getByText(TRASH_HELP)).not.toBeVisible()
    // Never promises the client's chat or outside channels.
    expect(section.textContent).not.toMatch(/email|whatsapp|slack|zalo|everything/i)
  })

  it("shows each note's version, source, moment, author and text, and hands the version and moment to the page", () => {
    const onSelect = vi.fn()
    const client = comment({ timecodeMs: 12_000, guestName: "Mai", authorId: null, internal: false, body: "Logo too small" })
    const team = comment({ timecodeMs: 41_000, durationMs: 5_400, body: "Colour shift" })
    const older = comment({ timecodeMs: 3_000, body: "Cut the intro" })
    render(
      <OpenFeedbackList
        feedback={feedback([
          output("a1", "Launch cut", [v("a1", 2, true, [[client, "client"], [team, "internal"]]), v("a1", 1, false, [[older, "internal"]])]),
        ])}
        authorName={authorName}
        onSelect={onSelect}
      />
    )

    const items = screen.getAllByRole("listitem")
    expect(items).toHaveLength(3)
    expect(items[0]).toHaveTextContent("V2 · Current")
    expect(items[0]).toHaveTextContent("Client")
    expect(items[0]).toHaveTextContent("0:12")
    expect(items[0]).toHaveTextContent("Mai")
    expect(items[0]).toHaveTextContent("Logo too small")
    expect(items[1]).toHaveTextContent("Internal")
    expect(items[1]).toHaveTextContent("0:41.0 – 0:46.4 (5.4 s)")
    expect(items[2]).toHaveTextContent(/^V1Internal0:03LinhCut the intro$/)

    fireEvent.click(within(items[2]).getByRole("button"))
    expect(onSelect).toHaveBeenCalledWith("a1-v1", 3_000, { assetId: "a1", commentId: older.id, page: null })
  })

  it("hands a document note's page to the page", () => {
    const onSelect = vi.fn()
    const onPage = comment({ pageNumber: 3, body: "Typo in the headline" })
    render(
      <OpenFeedbackList
        feedback={feedback([output("a1", "Brochure", [v("a1", 1, true, [[onPage, "internal"]])])])}
        authorName={authorName}
        onSelect={onSelect}
      />
    )
    const item = screen.getByRole("button", { name: /Typo in the headline/ })
    expect(item).toHaveTextContent("Page 3")
    fireEvent.click(item)
    expect(onSelect).toHaveBeenCalledWith("a1-v1", null, { assetId: "a1", commentId: onPage.id, page: 3 })
  })

  it('reads "You" for the viewer\'s own note and names notes without text', () => {
    const mine = comment({ mine: true, body: null, attachments: [] })
    render(
      <OpenFeedbackList
        feedback={feedback([output("a1", "Launch cut", [v("a1", 1, true, [[mine, "internal"]])])])}
        authorName={authorName}
        onSelect={vi.fn()}
      />
    )
    const item = screen.getByRole("listitem")
    expect(item).toHaveTextContent("You")
    expect(item).not.toHaveTextContent("Linh")
    expect(item).toHaveTextContent("Drawing")
  })

  it("shows the Chat link only when the page passes it, as a visible link-style button", () => {
    const onOpenChat = vi.fn()
    const { rerender } = render(
      <OpenFeedbackList feedback={feedback([])} authorName={authorName} onSelect={vi.fn()} />
    )
    expect(screen.queryByRole("button", { name: "Client messages are in Chat" })).not.toBeInTheDocument()

    rerender(<OpenFeedbackList feedback={feedback([])} authorName={authorName} onSelect={vi.fn()} onOpenChat={onOpenChat} />)
    const link = screen.getByRole("button", { name: "Client messages are in Chat" })
    expect(link).toBeVisible()
    expect(link).not.toHaveClass("bg-primary")
    fireEvent.click(link)
    expect(onOpenChat).toHaveBeenCalledTimes(1)
  })

  it("WP2.A: the Chat link carries the Chat's unread count (team and client) only when above zero, as a counter", () => {
    const { rerender } = render(
      <OpenFeedbackList feedback={feedback([])} authorName={authorName} onSelect={vi.fn()} onOpenChat={vi.fn()} chatUnread={3} />
    )
    const link = screen.getByRole("button", { name: /^Client messages are in Chat/ })
    expect(link).toHaveAccessibleName(/3 unread messages in Chat$/)
    const badge = link.querySelector<HTMLElement>('[data-slot="chat-unread"]')!
    expect(badge).toHaveTextContent("3 unread")
    // 11 px is for counters only (PLAN §2.5); this is one.
    expect(badge).toHaveClass("text-[11px]", "tabular-nums")
    // Never "client" alone: the count is the Chat's, whoever wrote.
    expect(link.textContent).not.toMatch(/unread client/i)

    rerender(
      <OpenFeedbackList feedback={feedback([])} authorName={authorName} onSelect={vi.fn()} onOpenChat={vi.fn()} chatUnread={1} />
    )
    expect(screen.getByRole("button", { name: /^Client messages are in Chat/ })).toHaveAccessibleName(
      /1 unread message in Chat$/
    )

    rerender(
      <OpenFeedbackList feedback={feedback([])} authorName={authorName} onSelect={vi.fn()} onOpenChat={vi.fn()} chatUnread={140} />
    )
    expect(document.querySelector('[data-slot="chat-unread"]')).toHaveTextContent("99+ unread")

    for (const none of [0, null, undefined]) {
      rerender(
        <OpenFeedbackList feedback={feedback([])} authorName={authorName} onSelect={vi.fn()} onOpenChat={vi.fn()} chatUnread={none} />
      )
      expect(document.querySelector('[data-slot="chat-unread"]')).toBeNull()
      expect(screen.getByRole("button", { name: "Client messages are in Chat" })).toBeVisible()
    }

    // No Chat to open: no link, so no count either.
    rerender(<OpenFeedbackList feedback={feedback([])} authorName={authorName} onSelect={vi.fn()} chatUnread={3} />)
    expect(document.querySelector('[data-slot="chat-unread"]')).toBeNull()
  })

  it("its title takes focus when the page shows the list from elsewhere (the client banner)", () => {
    render(<OpenFeedbackList feedback={feedback([])} authorName={authorName} onSelect={vi.fn()} />)
    const title = screen.getByRole("heading", { name: "Open feedback" })
    expect(title).toHaveAttribute("tabindex", "-1")
    title.focus()
    expect(title).toHaveFocus()
  })

  it('puts the portal note first, labelled "Client · portal · <date>"', () => {
    const at = new Date(new Date().getFullYear(), 9, 3, 12).toISOString()
    render(
      <OpenFeedbackList
        feedback={feedback([output("a1", "Launch cut", [v("a1", 1, true, [[comment({ body: "team note" }), "internal"]])])])}
        authorName={authorName}
        onSelect={vi.fn()}
        portalNote={{ body: "Please shorten the ending", at }}
      />
    )
    const [first, second] = screen.getAllByRole("listitem")
    expect(first).toHaveTextContent(/^Client· portal · Oct 3Please shorten the ending$/)
    expect(within(first).queryByRole("button")).not.toBeInTheDocument()
    expect(second).toHaveTextContent("team note")
  })

  it("B2: lists every stored portal note first, newest first, each with its version, date and the client's name", () => {
    const year = new Date().getFullYear()
    const stored: TaskClientNoteResponse[] = [
      { id: "n2", source: "PORTAL", body: "Round two: louder voice", authorLabel: "Brand A", assetId: "a1", versionId: "a1-v2", versionNumber: 2, createdAt: `${year}-10-21T09:30:00` },
      { id: "n1", source: "PORTAL", body: "Round one: new logo", authorLabel: "Brand A", assetId: "a1", versionId: "a1-v1", versionNumber: 1, createdAt: `${year}-10-14T08:00:00` },
      { id: "backfill-t1", source: "PORTAL", body: "Old note", authorLabel: null, assetId: null, versionId: null, versionNumber: null, createdAt: `${year}-09-30T10:15:00` },
      { id: "blank", source: "PORTAL", body: "   ", authorLabel: null, assetId: null, versionId: null, versionNumber: null, createdAt: `${year}-09-29T10:15:00` },
    ]
    render(
      <OpenFeedbackList
        feedback={feedback([output("a1", "Launch cut", [v("a1", 2, true, [[comment({ body: "team note" }), "internal"]])])])}
        authorName={authorName}
        onSelect={vi.fn()}
        // The task's own note is ignored once the stored notes are known: the newest of them is that request.
        portalNote={{ body: "Round two: louder voice", at: `${year}-10-21T09:30:00` }}
        portalNotes={portalNotesFrom(stored, { assetId: "a1", versionId: "a1-v2" })}
      />
    )
    const portal = [...document.querySelectorAll<HTMLElement>('[data-slot="open-feedback-portal-note"]')]
    expect(portal).toHaveLength(3)
    expect(portal[0]).toHaveTextContent(/^V2 · CurrentClient· portal · Oct 21 · Brand ARound two: louder voice$/)
    expect(portal[1]).toHaveTextContent(/^V1Client· portal · Oct 14 · Brand ARound one: new logo$/)
    // A back-filled note has no version and no name: neither is guessed.
    expect(portal[2]).toHaveTextContent(/^Client· portal · Sep 30Old note$/)
    expect(portal.map((li) => li.dataset.version)).toEqual(["2", "1", undefined])
    // Not buttons (no moment to jump to); the review notes follow them.
    for (const li of portal) expect(within(li).queryByRole("button")).not.toBeInTheDocument()
    const items = screen.getAllByRole("listitem")
    expect(items[3]).toHaveTextContent("team note")
    // The (?) says where they sit.
    expect(screen.getByRole("button", { name: "About Open feedback" })).toHaveAccessibleDescription(
      `${TRASH_HELP} Requests the client sent from the portal come first, newest first.`
    )
  })

  it("B2: an empty stored list replaces the task's own note (nothing stored, nothing shown)", () => {
    render(
      <OpenFeedbackList
        feedback={feedback([output("a1", "Launch cut", [v("a1", 1, true, [])])])}
        authorName={authorName}
        onSelect={vi.fn()}
        portalNote={{ body: "From clientFeedback", at: "2026-10-03T10:00:00Z" }}
        portalNotes={[]}
      />
    )
    expect(document.querySelector('[data-slot="open-feedback-portal-note"]')).toBeNull()
    expect(screen.getByText("No open notes.")).toBeVisible()
    // WP3.D: the list's empty state is the design system's Empty.
    expect(screen.getByText("No open notes.").closest('[data-slot="empty"]')).not.toBeNull()
  })

  it("B2: portalNotesFrom marks only the head on screen as current", () => {
    const note = (over: Partial<TaskClientNoteResponse>): TaskClientNoteResponse => ({
      id: "n", source: "PORTAL", body: "x", authorLabel: null, assetId: "a1", versionId: "a1-v2", versionNumber: 2, createdAt: "2026-10-21T09:30:00", ...over,
    })
    expect(portalNotesFrom([note({})], { assetId: "a1", versionId: "a1-v2" })[0].current).toBe(true)
    expect(portalNotesFrom([note({ versionId: "a1-v1", versionNumber: 1 })], { assetId: "a1", versionId: "a1-v2" })[0].current).toBe(false)
    // Another output of the task, or no output on screen.
    expect(portalNotesFrom([note({ assetId: "a2" })], { assetId: "a1", versionId: "a1-v2" })[0].current).toBe(false)
    expect(portalNotesFrom([note({})], null)[0].current).toBe(false)
    expect(portalNotesFrom([note({ versionId: null, assetId: null })], { assetId: "a1", versionId: "a1-v2" })[0].current).toBe(false)
  })

  it("groups the notes by output when the task has several", () => {
    render(
      <OpenFeedbackList
        feedback={feedback([
          output("a1", "Reel 9:16", [v("a1", 1, true, [[comment({ body: "reel note" }), "internal"]])]),
          output("a2", "Story 16:9", [v("a2", 2, true, [[comment({ body: "story note" }), "internal"]])]),
        ])}
        authorName={authorName}
        onSelect={vi.fn()}
      />
    )
    expect(screen.getByText("Open notes from your team and client on every version of these 2 outputs")).toBeVisible()
    const reel = screen.getByRole("list", { name: "Open notes on Reel 9:16" })
    const story = screen.getByRole("list", { name: "Open notes on Story 16:9" })
    expect(within(reel).getByText("reel note")).toBeVisible()
    expect(within(story).getByText("story note")).toBeVisible()
    expect(screen.getByRole("heading", { name: "Reel 9:16", level: 4 })).toBeVisible()
  })

  it("keeps the versions that loaded and names the one that didn't, with a way to try again", () => {
    const reload = vi.fn()
    render(
      <OpenFeedbackList
        feedback={feedback(
          [
            output("a1", "Launch cut", [
              v("a1", 2, true, [[comment({ body: "still here" }), "internal"]]),
              v("a1", 1, false, [], "Couldn't load the notes on V1."),
            ]),
          ],
          { reload }
        )}
        authorName={authorName}
        onSelect={vi.fn()}
      />
    )
    expect(screen.getByText("still here")).toBeVisible()
    const error = screen.getByText("Couldn't load the notes on V1.").closest("li")!
    expect(error).toHaveTextContent(/^V1Couldn't load the notes on V1\.$/)
    fireEvent.click(screen.getByRole("button", { name: "Try again" }))
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('says "Loading…" on the first load, and "No open notes." when there are none', () => {
    const { rerender } = render(
      <OpenFeedbackList
        feedback={feedback([], { loading: true, loaded: false })}
        authorName={authorName}
        onSelect={vi.fn()}
        outputName="Launch cut"
      />
    )
    expect(screen.getByRole("status")).toHaveTextContent("Loading…")
    expect(screen.getByText("Open notes from your team and client on every version of Launch cut")).toBeVisible()
    expect(screen.queryByText("No open notes.")).not.toBeInTheDocument()

    rerender(<OpenFeedbackList feedback={feedback([output("a1", "Launch cut", [v("a1", 1, true, [])])])} authorName={authorName} onSelect={vi.fn()} />)
    expect(screen.queryByRole("status")).not.toBeInTheDocument()
    expect(screen.getByText("No open notes.")).toBeVisible()
  })

  it("has no cue below 12 px", () => {
    const { container } = render(
      <OpenFeedbackList
        feedback={feedback([
          output("a1", "Launch cut", [
            v("a1", 2, true, [[comment({ timecodeMs: 1_000, guestName: "Mai", authorId: null, internal: false }), "client"]]),
            v("a1", 1, false, [], "Couldn't load the notes on V1."),
          ]),
        ])}
        authorName={authorName}
        onSelect={vi.fn()}
        onOpenChat={vi.fn()}
        portalNote={{ body: "x", at: "2026-10-03T10:00:00Z" }}
      />
    )
    expect(smallText(container)).toEqual([])
  })

  it("works with useOpenFeedback: loads when shown, then lists every live version's open notes", async () => {
    seq = 100
    vi.mocked(getReviewAssetVersions).mockResolvedValue({
      code: 200,
      message: "OK",
      data: {
        asset: { id: "a1", name: "Launch cut", mediaKind: "VIDEO" } as never,
        versions: [
          { id: "v2", versionNumber: 2, pipelineStatus: "READY", current: true } as never,
          { id: "v1", versionNumber: 1, pipelineStatus: "READY", current: false } as never,
        ],
      },
    })
    vi.mocked(getReviewComments).mockImplementation(async (id) => ({
      code: 200,
      message: "OK",
      data: [comment({ versionId: id, timecodeMs: 5_000, body: `team on ${id}` })],
    }))
    vi.mocked(getReviewClientComments).mockResolvedValue({ code: 200, message: "OK", data: [] })

    function Harness() {
      const result = useOpenFeedback({ assetIds: ["a1"], enabled: true })
      return <OpenFeedbackList feedback={result} authorName={authorName} onSelect={vi.fn()} />
    }
    render(<Harness />)

    await waitFor(() => expect(screen.getAllByRole("listitem")).toHaveLength(2))
    const [first, second] = screen.getAllByRole("listitem")
    expect(first).toHaveTextContent(/^V2 · Current.*team on v2$/)
    expect(second).toHaveTextContent(/^V1.*team on v1$/)
  })
})
