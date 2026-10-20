import { describe, expect, it, vi } from "vitest"
import { render, screen } from "@testing-library/react"

import type { TaskColumnView } from "@/lib/api"
import TaskColumnDialog from "./task-column-dialog"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the column form prints its fields and the column's type; what the type
// holds, that it can't change, and what removing a choice does sit behind (?) tips.

const FIXED = "The type is fixed once the column exists: everything stored under it is kept in that type's shape."
const REMOVING =
  "Removing a choice leaves the tasks that already hold it alone — the next edit of those cells picks from the new list."

describe("Task column dialog — help tips", () => {
  it("create: the type stays printed; what it holds and that it's fixed are its tip", () => {
    render(<TaskColumnDialog type="TEXT" onClose={vi.fn()} onSubmit={vi.fn()} />)

    // The name field is named by its label alone now, not by the hint that used to sit inside the label.
    expect(screen.getByRole("textbox", { name: "Column name" })).toHaveFocus()
    expect(screen.getByText("Text")).toBeVisible()
    const tip = screen.getByRole("button", { name: "About the Text type" })
    expect(tip).toHaveAccessibleDescription(`Any short note — up to 500 characters. ${FIXED}`)
    expect(screen.getByText(FIXED, { exact: false })).not.toBeVisible()
  })

  it("rename of a select column: the choices' rule is the (?) after Choices", () => {
    const column = { id: "c-1", name: "Platform", type: "SELECT", options: ["TikTok", "Reels"] } as TaskColumnView
    render(<TaskColumnDialog type="SELECT" column={column} onClose={vi.fn()} onSubmit={vi.fn()} />)

    expect(screen.getByRole("button", { name: "About Choices" })).toHaveAccessibleDescription(REMOVING)
    expect(screen.getByText(REMOVING)).not.toBeVisible()
    // Renaming: the type can't change anyway, so its tip only says what it holds.
    expect(screen.getByRole("button", { name: "About the Select type" })).toHaveAccessibleDescription(
      "One of the choices below."
    )
    expect(screen.queryByText(FIXED, { exact: false })).not.toBeInTheDocument()
  })
})
