import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { ReviewShareLinkResponse, TaskResponse } from "@/lib/api"
import {
  afterUploadHelp,
  ClientDownloadRow,
  ClientLinkDialog,
  ClientReviewBanner,
  currentPortalNote,
  EARLY_UPLOAD_HELP,
  EmptyState,
  ProcessingPanel,
} from "@/components/dashboard/review/video-review-panels"

/** Help text moved into a tip is only in the (?)'s hidden description: in the DOM, never on screen. */
function expectOnlyInTip(text: string) {
  for (const element of screen.getAllByText(text, { exact: false })) expect(element).not.toBeVisible()
}

describe("EmptyState — the review page with nothing uploaded", () => {
  it("keeps the drop prompt and puts what may be uploaded behind its (?), without opening the picker", () => {
    const onPick = vi.fn()
    render(<EmptyState canUpload hasAssignee assigneeName="Mia" onPick={onPick} />)

    expect(screen.getByText("Drop your file here, or click to browse")).toBeVisible()
    const tip = screen.getByRole("button", { name: "About uploading for review" })
    expect(tip).toHaveAccessibleDescription("Upload a video for review.")
    expectOnlyInTip("Upload a video for review.")

    // The zone opens the picker on a click; its (?) is a request to read, not to upload.
    fireEvent.click(tip)
    expect(onPick).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Browse files" }))
    expect(onPick).toHaveBeenCalledTimes(1)
  })

  it("keeps who may submit printed for everyone else — a permission line, not a description", () => {
    const { rerender } = render(<EmptyState canUpload={false} hasAssignee assigneeName="Mia" onPick={vi.fn()} />)
    expect(screen.getByText("Nothing submitted yet")).toBeVisible()
    expect(screen.getByText("Only Mia can submit a video for this task.")).toBeVisible()
    expect(screen.queryByRole("button", { name: /About/ })).not.toBeInTheDocument()

    rerender(<EmptyState canUpload={false} hasAssignee={false} assigneeName={null} onPick={vi.fn()} />)
    expect(screen.getByText("Assign this task to someone before a video can be submitted.")).toBeVisible()
  })
})

describe("EmptyState — Start still due (PLAN WP2.A, PLAN-REVIEW #4)", () => {
  it("says Press Start first and still takes a file; C1 off or unknown: the (?) makes no Overdue claim", () => {
    const onPick = vi.fn()
    render(<EmptyState canUpload hasAssignee assigneeName="Mia" onPick={onPick} startDue />)

    expect(screen.getByText("Press Start first")).toBeVisible()
    expect(screen.getByText("Then drop your file here, or click to browse.")).toBeVisible()
    expect(screen.queryByText("Drop your file here, or click to browse")).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "About uploading for review" })).toHaveAccessibleDescription(
      "Upload a video for review."
    )
    // Stated, not enforced: the server takes a file before Start.
    fireEvent.click(screen.getByRole("button", { name: "Browse files" }))
    expect(onPick).toHaveBeenCalledTimes(1)
  })

  it("C1 on: the E1 warning (TaskSyncServiceImpl Table A) joins the (?), never the visible line", () => {
    render(<EmptyState canUpload hasAssignee assigneeName="Mia" onPick={vi.fn()} startDue earlyUploadMovesToOverdue />)
    expect(screen.getByText("Press Start first")).toBeVisible()
    expect(screen.getByRole("button", { name: "About uploading for review" })).toHaveAccessibleDescription(
      `Upload a video for review. ${EARLY_UPLOAD_HELP}`
    )
    expectOnlyInTip(EARLY_UPLOAD_HELP)
  })

  it("C1 on but Start already pressed: the usual prompt, and no Overdue claim", () => {
    render(<EmptyState canUpload hasAssignee assigneeName="Mia" onPick={vi.fn()} earlyUploadMovesToOverdue />)
    expect(screen.getByText("Drop your file here, or click to browse")).toBeVisible()
    expect(screen.getByRole("button", { name: "About uploading for review" })).toHaveAccessibleDescription(
      "Upload a video for review."
    )
  })

  it("someone who can't upload never reads Press Start first", () => {
    render(<EmptyState canUpload={false} hasAssignee assigneeName="Mia" onPick={vi.fn()} startDue earlyUploadMovesToOverdue />)
    expect(screen.queryByText("Press Start first")).not.toBeInTheDocument()
    expect(screen.getByText("Nothing submitted yet")).toBeVisible()
  })
})

describe("No NextReviewPrompt (PLAN-REVIEW #17)", () => {
  it("the panels no longer export the after-upload prompt: the strip names the step, the header's Submit is the button", async () => {
    const panels = await import("@/components/dashboard/review/video-review-panels")
    expect("NextReviewPrompt" in panels).toBe(false)
  })
})

describe("ProcessingPanel — the upload finished, the preview is being made", () => {
  it("keeps the title, the file and the steps; both explanations share one (?)", () => {
    const onWatchPrevious = vi.fn()
    render(
      <ProcessingPanel
        fileName="cut-v2.mp4"
        versionNumber={2}
        previous={{ id: "v-1", versionNumber: 1 } as Parameters<typeof ProcessingPanel>[0]["previous"]}
        onWatchPrevious={onWatchPrevious}
      />
    )

    expect(screen.getByText("Processing video…")).toBeVisible()
    expect(screen.getByText("Version 2 · cut-v2.mp4")).toBeVisible()
    expect(screen.getByText("Creating the preview")).toBeVisible()
    const leave = "You can leave this page. We will update the status."
    // True for every switch combination: what the cut does to the task (C1, T3, V7) is the next-step strip's (?).
    const notSubmitted = "Commenting on this version opens once it's ready."
    expect(screen.getByRole("button", { name: "About processing" })).toHaveAccessibleDescription(`${leave} ${notSubmitted}`)
    expectOnlyInTip(leave)
    expectOnlyInTip(notSubmitted)
    expect(screen.queryByText(/stays In progress/)).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole("button", { name: "Watch Version 1 meanwhile" }))
    expect(onWatchPrevious).toHaveBeenCalledWith("v-1")
  })
})

describe("ClientDownloadRow — the Share menu's download card", () => {
  it("names the agency rule in a word and keeps the sentence behind the (?)", () => {
    const { rerender } = render(<ClientDownloadRow policy="ALWAYS" granted={false} canChange onChange={vi.fn()} />)
    expect(screen.getByText("Client downloads · Always")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Client downloads" })).toHaveAccessibleDescription(
      "Your agency lets clients download anything they can see."
    )
    expectOnlyInTip("Your agency lets clients download anything they can see.")

    rerender(<ClientDownloadRow policy="AFTER_APPROVAL" granted={false} canChange onChange={vi.fn()} />)
    expect(screen.getByText("Client downloads · After approval")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Client downloads" })).toHaveAccessibleDescription(
      "Your agency lets clients download a deliverable once they approve it."
    )
  })

  it("under Manual access keeps the state printed, the why in the (?) and on the switch, and the switch still works", async () => {
    const onChange = vi.fn().mockResolvedValue(undefined)
    render(<ClientDownloadRow policy="MANUAL" granted={false} canChange onChange={onChange} />)
    const help = "Your agency grants downloads per task. Open — the client can download the deliverable."

    expect(screen.getByText("Closed")).toBeVisible()
    expect(screen.getByRole("button", { name: "About Client downloads" })).toHaveAccessibleDescription(help)
    expect(screen.getByRole("switch", { name: "Allow this client to download" })).toHaveAccessibleDescription(help)
    expectOnlyInTip("Your agency grants downloads per task.")

    fireEvent.click(screen.getByRole("switch", { name: "Allow this client to download" }))
    await waitFor(() => expect(onChange).toHaveBeenCalledWith(true))
  })

  it("says Open for a task whose download is open", () => {
    render(<ClientDownloadRow policy="MANUAL" granted canChange={false} onChange={vi.fn()} />)
    expect(screen.getByText("Open for this task")).toBeVisible()
    expect(screen.getByRole("switch", { name: "Allow this client to download" })).toBeChecked()
  })
})

describe("ClientLinkDialog — what the client gets", () => {
  const SHARE = {
    id: "l-1",
    url: "https://hustlytasker.com/r/abc",
    allowComments: true,
    showAllVersions: false,
    hasPassword: false,
    expiresAt: null,
    revokedAt: null,
    viewCount: 3,
  } as ReviewShareLinkResponse
  const SUMMARY = { version: "V3 · latest", downloads: "After approval", invites: [] }

  function renderSummary(share: Partial<ReviewShareLinkResponse> = {}, summary: Partial<typeof SUMMARY> & { onInvite?: () => void } = {}) {
    render(
      <ClientLinkDialog
        link={{ share: { ...SHARE, ...share }, justSent: false }}
        summary={{ ...SUMMARY, ...summary }}
        onClose={vi.fn()}
        onShareChange={vi.fn()}
      />
    )
    return screen.getByLabelText("What the client gets")
  }

  it("says the link's state, the cut, comments and downloads in one place", () => {
    const summary = renderSummary()

    expect(summary).toHaveTextContent("Live · opened 3 times")
    expect(summary).toHaveTextContent("V3 · latest")
    expect(summary).toHaveTextContent("CommentsOn")
    expect(summary).toHaveTextContent("DownloadsAfter approval")
  })

  it("names who was invited, and who has opened it", () => {
    const summary = renderSummary({}, { invites: [{ id: "1", name: "Linh", opened: true }, { id: "2", name: "Bao", opened: false }] } as never)

    expect(summary).toHaveTextContent("Linh (opened), Bao")
  })

  it("nobody invited: says so, with the way to do it right there", () => {
    const onInvite = vi.fn()
    renderSummary({}, { onInvite })

    expect(screen.getByText(/No one invited yet/)).toBeVisible()
    fireEvent.click(screen.getByRole("button", { name: "Invite client" }))
    expect(onInvite).toHaveBeenCalled()
  })

  it("a link that stopped working says so first", () => {
    expect(renderSummary({ revokedAt: "2026-10-01T00:00:00Z" })).toHaveTextContent("LinkRevoked")
  })

  it("a link on every version says that instead of one cut", () => {
    expect(renderSummary({ showAllVersions: true })).toHaveTextContent("Every version")
  })

  it("comments off reads off", () => {
    expect(renderSummary({ allowComments: false })).toHaveTextContent("CommentsOff")
  })
})

describe("ClientLinkDialog", () => {
  const share = {
    id: "share-1",
    url: "https://app.example.test/r/abc",
    hasPassword: false,
  } as ReviewShareLinkResponse

  it("right after sending: the (?) holds who got a message; the dialog is still described; the link is focused", async () => {
    render(<ClientLinkDialog link={{ share, justSent: true }} onClose={vi.fn()} onShareChange={vi.fn()} />)
    const dialog = await screen.findByRole("dialog", { name: "Sent to the client" })
    const help =
      "Client contacts invited to this task get a message with their own link. Share this one with anyone else who reviews."

    expect(within(dialog).getByRole("button", { name: "About Client review link" })).toHaveAccessibleDescription(help)
    expect(dialog).toHaveAccessibleDescription(help)
    // Only the screen-reader copy and the tip's hidden description hold it — nothing printed under the title.
    expect(document.querySelector('[data-slot="dialog-description"]')).toHaveClass("sr-only")
    // The link field still gets focus first, not the (?) that now comes before it.
    await waitFor(() => expect(within(dialog).getByRole("textbox", { name: "Client review link" })).toHaveFocus())
    // The password note is an instruction with a consequence: it stays printed.
    expect(
      within(dialog).getByText("Send it separately from the link. Changing or removing it signs out everyone who unlocked before.")
    ).toBeVisible()
  })

  it("on demand: the (?) says what the link is for", async () => {
    render(<ClientLinkDialog link={{ share, justSent: false }} onClose={vi.fn()} onShareChange={vi.fn()} />)
    const dialog = await screen.findByRole("dialog", { name: "Client review link" })
    const help = "The link your client uses to watch, comment on and approve this delivery."
    expect(within(dialog).getByRole("button", { name: "About Client review link" })).toHaveAccessibleDescription(help)
    expect(dialog).toHaveAccessibleDescription(help)
  })
})

// ─── ClientReviewBanner (UX WP0.5; PLAN-REVIEW #3 and #5) ───

const A2 = "Đã nộp video (nội bộ)"
const A3 = "Đang sửa feedback (nội bộ)"
const A5 = "Đã gửi video (khách)"
const A6 = "Đã nhận feedback (khách)"
const A7 = "Đã sửa feedback (khách)"

function changesTask(overrides: Partial<TaskResponse> = {}): TaskResponse {
  return {
    id: "t-1",
    status: A6,
    assigneeId: "u-ed",
    isArchived: false,
    clientReview: "CHANGES",
    clientFeedback: null,
    clientReviewedAt: null,
    ...overrides,
  } as TaskResponse
}

const NOTES_IN_COMMENTS = "Their notes are in the comments. Filter by Client to see them."
const NEXT = "Next: upload a new version with the fixes."
const LINK_GOES = "When the new version is ready, the client's current link stops working."
const C1 = "“Move to review when a cut is ready”"
const T3 = "“Submit revised versions automatically”"
const T3_WHO = "you are the task's Editor, or an Owner or Supervisor of this folder"

function afterUploadTip() {
  return screen.getByRole("button", { name: "About what happens after you upload" })
}

describe("ClientReviewBanner — the client asked for changes", () => {
  it("a fresh portal request prints the client's note and its date", () => {
    render(
      <ClientReviewBanner
        task={changesTask({ clientFeedback: "  Trim the intro to 3 seconds.  ", clientReviewedAt: "2026-10-18T09:00:00Z" })}
        canUpload={false}
      />
    )
    expect(screen.getByText("Trim the intro to 3 seconds.")).toBeVisible()
    expect(screen.getByText(/· Oct 1[78], 2026/)).toBeVisible()
    expect(screen.queryByText(NOTES_IN_COMMENTS)).not.toBeInTheDocument()
  })

  it("stale portal note (PLAN-REVIEW #3): a /r/ request keeps an old clientFeedback but no review time, so the old note is not printed", () => {
    // settleGuestClientReview sets clientReview = CHANGES alone; the note from an earlier portal round is still stored.
    render(<ClientReviewBanner task={changesTask({ clientFeedback: "Round 1: swap the music." })} canUpload={false} />)
    expect(screen.queryByText("Round 1: swap the music.")).not.toBeInTheDocument()
    expect(screen.getByText(NOTES_IN_COMMENTS)).toBeVisible()
    // The date is shown only when known.
    expect(screen.getByText(/^Client requested changes/)).toHaveTextContent(/^Client requested changes$/)
  })

  it("never points at a tab that doesn't exist; the notes are in the comment filter", () => {
    const noSuchTab = /Client\s+tab/i
    const { rerender } = render(<ClientReviewBanner task={changesTask()} canUpload />)
    expect(screen.queryByText(noSuchTab)).not.toBeInTheDocument()
    rerender(<ClientReviewBanner task={changesTask({ clientReviewedAt: "2026-10-18T09:00:00Z", clientFeedback: "  " })} canUpload />)
    expect(screen.queryByText(noSuchTab)).not.toBeInTheDocument()
    expect(screen.getByText(NOTES_IN_COMMENTS)).toBeVisible()
  })

  it("PLAN WP2.A: given the page's Open feedback, the banner links there instead of naming the comment filter", () => {
    const onShow = vi.fn()
    render(<ClientReviewBanner task={changesTask()} canUpload={false} onShowOpenFeedback={onShow} />)
    expect(screen.getByText("Their notes are in the comments.")).toBeVisible()
    expect(screen.queryByText(NOTES_IN_COMMENTS)).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "See open feedback" }))
    expect(onShow).toHaveBeenCalledTimes(1)
  })

  it("the Open feedback link sits beside a fresh portal note too (the note is the list's first item)", () => {
    render(
      <ClientReviewBanner
        task={changesTask({ clientFeedback: "Trim the intro.", clientReviewedAt: "2026-10-18T09:00:00Z" })}
        canUpload={false}
        onShowOpenFeedback={vi.fn()}
      />
    )
    expect(screen.getByText("Trim the intro.")).toBeVisible()
    expect(screen.getByRole("button", { name: "See open feedback" })).toBeVisible()
  })

  it("no link without the page's Open feedback, and none on an approved or awaiting banner", () => {
    const { rerender } = render(<ClientReviewBanner task={changesTask()} canUpload={false} />)
    expect(screen.queryByRole("button", { name: "See open feedback" })).not.toBeInTheDocument()
    rerender(<ClientReviewBanner task={changesTask({ clientReview: "APPROVED" })} canUpload={false} onShowOpenFeedback={vi.fn()} />)
    expect(screen.queryByRole("button", { name: "See open feedback" })).not.toBeInTheDocument()
    rerender(<ClientReviewBanner task={changesTask({ clientReview: "AWAITING" })} canUpload={false} onShowOpenFeedback={vi.fn()} />)
    expect(screen.queryByRole("button", { name: "See open feedback" })).not.toBeInTheDocument()
  })

  it("the uploader gets one Next line; what happens after the upload waits behind its (?)", () => {
    render(<ClientReviewBanner task={changesTask({ status: A6 })} canUpload />)
    expect(screen.getByText(NEXT)).toBeVisible()
    expect(screen.queryByText(/then submit it for review/)).not.toBeInTheDocument()
    const outcome = `The task then moves to Client feedback fixed if ${T3} is on and ${T3_WHO}. Otherwise it moves to Submitted for review.`
    expect(afterUploadTip()).toHaveAccessibleDescription(`${LINK_GOES} ${outcome}`)
    expectOnlyInTip(LINK_GOES)
    expectOnlyInTip(outcome)
  })

  it("no Next line and no (?) for someone who can't upload", () => {
    render(<ClientReviewBanner task={changesTask()} canUpload={false} />)
    expect(screen.queryByText(NEXT)).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: /About/ })).not.toBeInTheDocument()
  })

  it.each([
    ["Completed", { status: "Hoàn tất" }],
    ["Cancelled", { status: "Đã huỷ", isArchived: true }],
    ["Cancelled, legacy spelling", { status: "Đã hủy" }],
    ["archived", { status: A6, isArchived: true }],
  ] as const)("%s: the client's request stays, but no Next line, as an upload never moves the task (R1)", (_, closed) => {
    render(
      <ClientReviewBanner
        task={changesTask({ ...closed, clientFeedback: "Swap the music.", clientReviewedAt: "2026-10-18T09:00:00Z" })}
        canUpload
      />
    )
    expect(screen.getByText(/^Client requested changes/)).toBeVisible()
    expect(screen.getByText("Swap the music.")).toBeVisible()
    expect(screen.queryByText(NEXT)).not.toBeInTheDocument()
    expect(screen.queryByRole("button", { name: "About what happens after you upload" })).not.toBeInTheDocument()
  })

  it.each([
    ["Assigned", "Nhận task"],
    ["Assigned, legacy spelling", "Đã nhận task"],
  ])(
    "%s (a reassigned task keeps the mark, API casAssign): no Next upload line — Start comes first, and with C1 on an upload before Start moves it to Overdue (E1)",
    (_, status) => {
      render(<ClientReviewBanner task={changesTask({ status })} canUpload />)
      expect(screen.getByText(/^Client requested changes/)).toBeVisible()
      expect(screen.getByText(NOTES_IN_COMMENTS)).toBeVisible()
      expect(screen.queryByText(NEXT)).not.toBeInTheDocument()
      expect(screen.queryByRole("button", { name: "About what happens after you upload" })).not.toBeInTheDocument()
    }
  )

  it.each([A2, A3, A5, A7, "Revision", "Đang thực hiện", "Đã sửa feedback (nội bộ)", "Quá hạn"])(
    "%s: the uploader gets the Next line and its (?)",
    (status) => {
      render(<ClientReviewBanner task={changesTask({ status })} canUpload />)
      expect(screen.getByText(NEXT)).toBeVisible()
      expect(afterUploadTip()).toHaveAccessibleDescription(afterUploadHelp(changesTask({ status })).join(" "))
    }
  )
})

describe("afterUploadHelp: true for T3 on/off and C1 on/off (API TaskSyncServiceImpl V7, applyReadyTable, T3)", () => {
  it.each([
    // V7 always on; at A6 T3 decides A7 vs A2 for the uploader. C1 plays no part.
    [A6, `The task then moves to Client feedback fixed if ${T3} is on and ${T3_WHO}. Otherwise it moves to Submitted for review.`],
    // V7 always on: A5 and A7 go back to A2 whatever the switches.
    [A5, "The task then moves to Submitted for review."],
    [A7, "The task then moves to Submitted for review."],
    // Outside the client group V7 only clears the mark; C1 decides.
    ["Revision", `The task moves to Submitted for review only when ${C1} is on. Otherwise it stays in Revision.`],
    ["Đang thực hiện", `The task moves to Submitted for review only when ${C1} is on. Otherwise it stays in In progress.`],
    ["Đã sửa feedback (nội bộ)", `The task moves to Submitted for review only when ${C1} is on. Otherwise it stays in Internal feedback fixed.`],
    // E1 (C1) before Start, both spellings of Assigned.
    ["Nhận task", `The task moves to Overdue only when ${C1} is on. Otherwise it stays in Assigned.`],
    ["Đã nhận task", `The task moves to Overdue only when ${C1} is on. Otherwise it stays in Assigned.`],
    // The internal fix round: T3 or nothing.
    [A3, `The task moves to Internal feedback fixed if ${T3} is on and ${T3_WHO}. Otherwise it stays in Fixing internal feedback.`],
    [A2, "The task stays in Submitted for review."],
    ["Quá hạn", "The task stays in Overdue."],
    // No edge of the READY table starts in the queue (applyReadyTable: target null).
    ["Đang đợi giao", "The task stays in Waiting to assign."],
  ])("%s", (status, outcome) => {
    expect(afterUploadHelp(changesTask({ status }))).toEqual([LINK_GOES, outcome])
  })

  it("names only the switch that can act: none at A5 and A7, T3 at A6, C1 for Revision", () => {
    for (const status of [A5, A7]) expect(afterUploadHelp(changesTask({ status })).join(" ")).not.toMatch(/“/)
    expect(afterUploadHelp(changesTask({ status: A6 })).join(" ")).not.toContain(C1)
    expect(afterUploadHelp(changesTask({ status: "Revision" })).join(" ")).not.toContain(T3)
  })

  it("closed tasks never move; only links showing this output stop (R1, ClientLinkRevoker)", () => {
    const closed = [
      "When the new version is ready, any link that shows this output stops working.",
      "Completed or Cancelled tasks don't move.",
    ]
    expect(afterUploadHelp(changesTask({ status: "Hoàn tất" }))).toEqual(closed)
    expect(afterUploadHelp(changesTask({ status: "Đã huỷ" }))).toEqual(closed)
    expect(afterUploadHelp(changesTask({ status: A6, isArchived: true }))).toEqual(closed)
  })

  it("an unknown status says only what always happens", () => {
    expect(afterUploadHelp(changesTask({ status: "Posted" }))).toEqual([LINK_GOES])
  })
})

describe("currentPortalNote: the portal note of the current request only", () => {
  it("needs CHANGES and a review time; trims; blank is no note", () => {
    const at = "2026-10-18T09:00:00Z"
    expect(currentPortalNote({ clientReview: "CHANGES", clientReviewedAt: at, clientFeedback: " Fix the logo " })).toBe("Fix the logo")
    expect(currentPortalNote({ clientReview: "CHANGES", clientReviewedAt: null, clientFeedback: "Old" })).toBeNull()
    expect(currentPortalNote({ clientReview: "CHANGES", clientReviewedAt: at, clientFeedback: "   " })).toBeNull()
    expect(currentPortalNote({ clientReview: "APPROVED", clientReviewedAt: at, clientFeedback: "Old" })).toBeNull()
    expect(currentPortalNote({ clientReview: null, clientReviewedAt: null, clientFeedback: "Old" })).toBeNull()
  })
})
