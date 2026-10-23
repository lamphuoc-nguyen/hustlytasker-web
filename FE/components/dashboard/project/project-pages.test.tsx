import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import { NewPageDialog, pageKindDescription } from "./project-pages"

// Help tips (QA-OUTPUT/help-tips/GUIDELINE.md): the "Add a new page" cards print the kind's name; what each kind holds
// sits behind a (?) after it, and still describes the card's button.

const DOCUMENT = "Rich-text page for briefs, scripts, guidelines."
const LINKS = "A list of titled URLs — Drive, review tools, social."

describe("Add a new page — kind cards", () => {
  it("moves each kind's description into a (?) that also describes its card", () => {
    render(<NewPageDialog open onOpenChange={() => {}} onPick={() => {}} />)
    const dialog = screen.getByRole("dialog")

    expect(within(dialog).getByRole("button", { name: "About Document" })).toHaveAccessibleDescription(DOCUMENT)
    expect(within(dialog).getByRole("button", { name: "About Links" })).toHaveAccessibleDescription(LINKS)
    expect(within(dialog).getByRole("button", { name: "Document" })).toHaveAccessibleDescription(DOCUMENT)
    expect(within(dialog).getByRole("button", { name: "Links" })).toHaveAccessibleDescription(LINKS)
    expect(within(dialog).getByText(DOCUMENT)).not.toBeVisible()
    expect(within(dialog).getByText(LINKS)).not.toBeVisible()
    // The instruction of the dialog stays printed.
    expect(within(dialog).getByText("Pick what goes inside this card.")).toBeVisible()
  })

  it("the card still picks the kind; its (?) doesn't", () => {
    const onPick = vi.fn()
    render(<NewPageDialog open onOpenChange={() => {}} onPick={onPick} />)

    fireEvent.click(screen.getByRole("button", { name: "About Links" }))
    expect(onPick).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Links" }))
    expect(onPick).toHaveBeenCalledWith("LINKS")
  })

  it("names what a page of each kind holds, for the page cards on the project header", () => {
    expect(pageKindDescription("DOCUMENT")).toBe(DOCUMENT)
    expect(pageKindDescription("LINKS")).toBe(LINKS)
  })
})
