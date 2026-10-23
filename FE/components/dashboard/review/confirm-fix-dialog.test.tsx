import { describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"

import {
  ConfirmFixDialog,
  fixNotUploadedYet,
  openCountsLine,
  type ConfirmFixCount,
  type ConfirmFixDialogProps,
} from "@/components/dashboard/review/confirm-fix-dialog"

const count = (n: number, open: number | null): ConfirmFixCount => ({ key: `v-${n}`, label: `V${n}`, order: n, open })

/** Lime = the Button's default variant. */
function limeButtons(root: HTMLElement): HTMLElement[] {
  return within(root)
    .queryAllByRole("button")
    .filter((b) => b.className.includes("text-primary-foreground"))
}

function renderDialog(props: Partial<ConfirmFixDialogProps> = {}) {
  const onConfirm = vi.fn()
  const onOpenChange = vi.fn()
  render(
    <ConfirmFixDialog
      open
      onOpenChange={onOpenChange}
      actionLabel="Confirm fix done"
      taskTitle="Launch cut"
      targetStatus="Internal feedback fixed"
      counts={[count(1, 5), count(2, 2)]}
      counting={false}
      trashedResolvedToo
      newestVersionNumber={3}
      onConfirm={onConfirm}
      {...props}
    />
  )
  const dialog = screen.getByRole("dialog", { name: "Confirm fix done?" })
  return { dialog, onConfirm, onOpenChange }
}

describe("openCountsLine — what Confirm fix done resolves, per live version", () => {
  it("oldest version first, versions with nothing open left out", () => {
    expect(openCountsLine([count(2, 2), count(3, 0), count(1, 5)])).toBe("V1: 5 open · V2: 2 open")
  })

  it("a version that couldn't be read says so instead of a short count; nothing open is null", () => {
    expect(openCountsLine([count(1, null), count(2, 1)])).toBe("V1: couldn't count · V2: 1 open")
    expect(openCountsLine([count(1, 0)])).toBeNull()
    expect(openCountsLine([])).toBeNull()
  })
})

describe("fixNotUploadedYet — no version newer than the newest one holding open notes", () => {
  it("the open notes are on the newest version: the fix isn't uploaded yet", () => {
    expect(fixNotUploadedYet([count(1, 5), count(2, 2)], 2)?.label).toBe("V2")
  })

  it("a newer version exists (a processing one counts): no warning", () => {
    expect(fixNotUploadedYet([count(1, 5), count(2, 2)], 3)).toBeNull()
    // Notes only on V1, V2 uploaded since.
    expect(fixNotUploadedYet([count(1, 4), count(2, 0)], 2)).toBeNull()
  })

  it("unknown newest version or nothing open: no warning", () => {
    expect(fixNotUploadedYet([count(1, 5)], null)).toBeNull()
    expect(fixNotUploadedYet([count(1, 5)], undefined)).toBeNull()
    expect(fixNotUploadedYet([count(1, 0), count(2, null)], 2)).toBeNull()
  })
})

describe("ConfirmFixDialog (PLAN WP2.A, PLAN-REVIEW #7)", () => {
  it("lists the open notes on live versions, says trashed versions' notes are resolved too, and opens on Cancel", async () => {
    const { dialog, onConfirm, onOpenChange } = renderDialog()

    expect(within(dialog).getByText("Launch cut")).toBeVisible()
    expect(within(dialog).getByText("Open notes on live versions")).toBeVisible()
    expect(within(dialog).getByText("V1: 5 open · V2: 2 open")).toBeVisible()
    expect(
      within(dialog).getByText("Confirming marks the open notes resolved and moves the task to Internal feedback fixed.")
    ).toBeVisible()
    // ReviewCommentRepository.resolveAllOpenRootCommentsOfAsset: every version of the output, trashed ones included.
    expect(within(dialog).getByText("Notes on versions in the trash are resolved too.")).toBeVisible()
    // V3 is newer than V2: the fix is uploaded, no warning.
    expect(within(dialog).queryByText("Upload your fix first?")).toBeNull()
    // Never claims who is told.
    expect(dialog.textContent).not.toMatch(/notif|email|told|alert/i)
    await waitFor(() => expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus())

    const confirm = within(dialog).getByRole("button", { name: "Confirm fix done" })
    expect(limeButtons(dialog)).toEqual([confirm])
    fireEvent.click(confirm)
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("Cancel confirms nothing", () => {
    const { dialog, onConfirm, onOpenChange } = renderDialog()
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
    expect(onConfirm).not.toHaveBeenCalled()
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it("the editor, no newer version than the notes: Upload your fix first? with an outline upload (mocked), no lime", () => {
    const onUpload = vi.fn()
    const { dialog, onConfirm, onOpenChange } = renderDialog({ newestVersionNumber: 2, onUpload })

    const warning = dialog.querySelector<HTMLElement>('[data-slot="confirm-fix-warning"]')!
    expect(within(warning).getByText("Upload your fix first?")).toBeVisible()
    expect(within(warning).getByText("V2 is the newest version, and it has open notes.")).toBeVisible()
    const upload = within(warning).getByRole("button", { name: "Upload a new version" })
    expect(upload.className).toContain("border-border")
    // The confirmation stays possible (the server decides), but nothing in the dialog is lime while it warns.
    expect(limeButtons(dialog)).toEqual([])
    expect(within(dialog).getByRole("button", { name: "Confirm fix done" })).toBeEnabled()

    fireEvent.click(upload)
    expect(onUpload).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it("someone who can't upload (a manager): the warning states it, with no upload button", () => {
    const { dialog } = renderDialog({ newestVersionNumber: 2 })
    expect(within(dialog).getByText("No newer version yet")).toBeVisible()
    expect(within(dialog).queryByText("Upload your fix first?")).toBeNull()
    expect(within(dialog).queryByRole("button", { name: "Upload a new version" })).toBeNull()
  })

  it("while the counts are read: says so, and Confirm waits", () => {
    const { dialog } = renderDialog({ counting: true, newestVersionNumber: 2, onUpload: vi.fn() })
    expect(within(dialog).getByRole("status")).toHaveTextContent("Counting open notes…")
    expect(within(dialog).queryByText("V1: 5 open · V2: 2 open")).toBeNull()
    expect(within(dialog).queryByText("Upload your fix first?")).toBeNull()
    expect(within(dialog).getByRole("button", { name: "Confirm fix done" })).toBeDisabled()
  })

  it("a version that couldn't be read: the line may be short, and the dialog says so", () => {
    const { dialog } = renderDialog({ counts: [count(1, null), count(2, 2)], incomplete: true })
    expect(within(dialog).getByText("V1: couldn't count · V2: 2 open")).toBeVisible()
    expect(within(dialog).getByText("Some notes couldn't be counted.")).toBeVisible()
  })

  it("nothing could be counted (the versions list failed): never \"No open notes.\", and the notes still resolve", () => {
    const { dialog } = renderDialog({ counts: [], incomplete: true })
    expect(within(dialog).getByText("Couldn't count the open notes.")).toBeVisible()
    expect(within(dialog).queryByText("No open notes.")).toBeNull()
    // One line says it; no second "Some notes couldn't be counted." under it.
    expect(within(dialog).queryByText("Some notes couldn't be counted.")).toBeNull()
    expect(
      within(dialog).getByText("Confirming marks the open notes resolved and moves the task to Internal feedback fixed.")
    ).toBeVisible()
  })

  it("a document calls them comments throughout", () => {
    const { dialog } = renderDialog({ itemNoun: "comments", counts: [], counting: true, trashedResolvedToo: false })
    expect(within(dialog).getByRole("status")).toHaveTextContent("Counting open comments…")
    cleanup()
    const failed = renderDialog({ itemNoun: "comments", counts: [], incomplete: true, trashedResolvedToo: false })
    expect(within(failed.dialog).getByText("Couldn't count the open comments.")).toBeVisible()
    expect(within(failed.dialog).getByText(/^Confirming marks the open comments resolved/)).toBeVisible()
    cleanup()
    const none = renderDialog({ itemNoun: "comments", counts: [], trashedResolvedToo: false })
    expect(within(none.dialog).getByText("No open comments.")).toBeVisible()
  })

  it("nothing open on the live versions: only the move is stated", () => {
    const { dialog } = renderDialog({ counts: [count(1, 0)] })
    expect(within(dialog).getByText("No open notes.")).toBeVisible()
    expect(within(dialog).getByText("Confirming moves the task to Internal feedback fixed.")).toBeVisible()
    expect(within(dialog).queryByText(/marks the open notes resolved/)).toBeNull()
  })

  it("a document: its own button name, counts label and notes; no trash line unless asked", () => {
    render(
      <ConfirmFixDialog
        open
        onOpenChange={vi.fn()}
        actionLabel="Changes made — review again"
        taskTitle="Script"
        targetStatus="Internal feedback fixed"
        countsLabel="Open comments"
        counts={[
          { key: "0", label: "Draft", order: Number.MAX_SAFE_INTEGER, open: 1 },
          { key: "1", label: "V1", order: 1, open: 3 },
        ]}
        counting={false}
        notes={["Suggested edits stay open."]}
        onConfirm={vi.fn()}
      />
    )
    const dialog = screen.getByRole("dialog", { name: "Changes made — review again?" })
    expect(within(dialog).getByText("Open comments")).toBeVisible()
    expect(within(dialog).getByText("V1: 3 open · Draft: 1 open")).toBeVisible()
    expect(within(dialog).getByText("Suggested edits stay open.")).toBeVisible()
    expect(within(dialog).queryByText(/in the trash/)).toBeNull()
    expect(within(dialog).queryByText(/Upload/)).toBeNull()
  })
})
