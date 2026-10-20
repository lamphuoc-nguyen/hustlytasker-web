import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import type { ReviewShareLinkResponse } from "@/lib/api"
import {
  ClientDownloadRow,
  ClientLinkDialog,
  EmptyState,
  NextReviewPrompt,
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
    expect(tip).toHaveAccessibleDescription("Upload a video or PDF for review.")
    expectOnlyInTip("Upload a video or PDF for review.")

    // The zone opens the picker on a click; its (?) is a request to read, not to upload.
    fireEvent.click(tip)
    expect(onPick).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Browse files" }))
    expect(onPick).toHaveBeenCalledTimes(1)
  })

  it("keeps who may submit printed for everyone else — a permission line, not a description", () => {
    const { rerender } = render(<EmptyState canUpload={false} hasAssignee assigneeName="Mia" onPick={vi.fn()} />)
    expect(screen.getByText("Nothing submitted yet")).toBeVisible()
    expect(screen.getByText("Only Mia can submit a video or PDF for this task.")).toBeVisible()
    expect(screen.queryByRole("button", { name: /About/ })).not.toBeInTheDocument()

    rerender(<EmptyState canUpload={false} hasAssignee={false} assigneeName={null} onPick={vi.fn()} />)
    expect(screen.getByText("Assign this task to someone before a video or PDF can be submitted.")).toBeVisible()
  })
})

describe("NextReviewPrompt — Submit for review after an upload", () => {
  it("prints the state and keeps what happens next behind the (?); Submit and Not now still work", () => {
    const onSubmit = vi.fn()
    const onNotNow = vi.fn()
    render(<NextReviewPrompt versionNumber={3} busy={false} onSubmit={onSubmit} onNotNow={onNotNow} />)

    expect(screen.getByText("Ready for the next review?")).toBeVisible()
    expect(screen.getByText("Version 3 is ready to watch.")).toBeVisible()
    const text = "The task stays In progress until you submit it — check it first if you like."
    expect(screen.getByRole("button", { name: "About the next review" })).toHaveAccessibleDescription(text)
    expectOnlyInTip(text)

    fireEvent.click(screen.getByRole("button", { name: "About the next review" }))
    expect(onSubmit).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Submit for review" }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole("button", { name: "Not now" }))
    expect(onNotNow).toHaveBeenCalledTimes(1)
  })

  it("says Revisions for a revision", () => {
    render(<NextReviewPrompt versionNumber={4} revision busy={false} onSubmit={vi.fn()} onNotNow={vi.fn()} />)
    expect(screen.getByText("Version 4 is ready to watch.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About the next review" })).toHaveAccessibleDescription(
      "The task stays in Revisions until you submit it — the notes on the previous version stay with that version."
    )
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
    const notSubmitted =
      "The task stays In progress — a finished upload isn't a submission. Commenting on and submitting this version open once it's ready."
    expect(screen.getByRole("button", { name: "About processing" })).toHaveAccessibleDescription(`${leave} ${notSubmitted}`)
    expectOnlyInTip(leave)
    expectOnlyInTip(notSubmitted)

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
