import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import { EmptyState } from "./files-grid"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): an empty folder prints its headline and the action; the explanation
// for a read-only viewer sits behind a (?) after the headline.

describe("Empty folder (files grid)", () => {
  it("read-only: the headline stays, who fills the folder is in its (?)", () => {
    render(<EmptyState hasQuery={false} />)
    const why = "Files of your projects and tasks show up here — ask an Owner or Supervisor to add or reorganise files."
    expect(screen.getByText("Nothing here yet.")).toBeVisible()
    expect(screen.getByRole("button", { name: "About this folder" })).toHaveAccessibleDescription(why)
    expect(screen.getByText(why)).not.toBeVisible()
  })

  it("can upload: the instruction and its button stay as they were", () => {
    render(<EmptyState hasQuery={false} onUploadClick={vi.fn()} />)
    expect(screen.getByText("Drag images, videos, or folders here to upload.")).toBeVisible()
    expect(screen.getByRole("button", { name: "Upload" })).toBeVisible()
    expect(screen.queryByRole("button", { name: /^About/ })).not.toBeInTheDocument()
  })
})
