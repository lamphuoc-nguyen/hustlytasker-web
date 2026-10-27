import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import type { ClientPageResponse } from "@/lib/api/client-pages"
import { NewPageDialog, pageKindDescription, ProjectPageSheet } from "./project-pages"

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

describe("A document page", () => {
  const page: ClientPageResponse = {
    id: "pg-1", clientId: 11, kind: "DOCUMENT", section: "PRODUCTION", title: "Guidelines",
    content: '<div>Read <a href="https://guide.example/">the guide</a></div>', links: [],
    createdById: null, updatedById: null, createdAt: "2026-10-01T00:00:00Z", updatedAt: "2026-10-01T00:00:00Z",
  }
  const sheet = (canEdit: boolean) => (
    <ProjectPageSheet page={page} onOpenChange={() => {}} workspaceId="ws" canEdit={canEdit} onSaved={() => {}} onDeleted={() => {}} />
  )

  it("can't be edited by a reader; its links open in a new tab on a plain click", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null)
    const { container } = render(sheet(false))
    const editor = document.querySelector("[data-placeholder]") as HTMLElement
    expect(editor).toHaveAttribute("contenteditable", "false")
    expect(screen.getByRole("button", { name: "Bold" })).toBeDisabled()

    fireEvent.click(screen.getByRole("link", { name: "the guide" }))
    expect(open).toHaveBeenCalledWith("https://guide.example/", "_blank", "noopener,noreferrer")
    expect(container).toBeTruthy()
    open.mockRestore()
  })

  it("stays editable for an editor, where a link opens on Ctrl/Cmd+click only", () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null)
    render(sheet(true))
    const editor = document.querySelector("[data-placeholder]") as HTMLElement
    expect(editor).toHaveAttribute("contenteditable", "true")

    const link = screen.getByRole("link", { name: "the guide" })
    fireEvent.click(link)
    expect(open).not.toHaveBeenCalled()
    fireEvent.click(link, { ctrlKey: true })
    expect(open).toHaveBeenCalledWith("https://guide.example/", "_blank", "noopener,noreferrer")
    open.mockClear()
    fireEvent.click(link, { metaKey: true })
    expect(open).toHaveBeenCalledTimes(1)
    open.mockRestore()
  })
})
