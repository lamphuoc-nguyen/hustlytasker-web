import { describe, expect, it, vi } from "vitest"
import { render, screen, within } from "@testing-library/react"

import RawFilesPicker from "./raw-files-picker"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): "Link raw files" prints where you are and what's picked; how linking
// works (one target, nothing copied or moved) sits behind the (?) after the title instead of a footer line.

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>()
  // The folder listing stays pending — this test is about the frame around it.
  const pending = () => new Promise<never>(() => {})
  return {
    ...actual,
    ensureProjectFolder: vi.fn(pending),
    getReviewFolder: vi.fn(pending),
    getReviewFolderChildren: vi.fn(pending),
    moveReviewItems: vi.fn(pending),
  }
})

const HELP =
  "One target per task, and nothing is copied or moved: the files stay where they are, and clearing the link later leaves them alone."

describe("Link raw files — help tip", () => {
  it("the linking rule is the title's (?); the context and selection lines stay printed", () => {
    render(
      <RawFilesPicker
        workspaceId="ws-1"
        project={{ id: 12, name: "Launch" }}
        brand={{ id: 7, name: "Northstar" }}
        taskTitle="Teaser"
        onClose={vi.fn()}
        onChoose={vi.fn()}
      />
    )
    const dialog = screen.getByRole("dialog")

    expect(within(dialog).getByRole("button", { name: "About Link raw files" })).toHaveAccessibleDescription(HELP)
    expect(within(dialog).getByText(HELP)).not.toBeVisible()
    expect(within(dialog).getByText("Northstar / Launch · for “Teaser”")).toBeVisible()
    expect(within(dialog).getByText("No files selected")).toBeVisible()
  })
})
