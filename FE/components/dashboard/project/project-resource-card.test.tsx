import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { FileText, FolderOpen, Link2, UsersRound } from "lucide-react"

import {
  BRIEF_CARD_HELP,
  CLIENT_CONTACTS_CARD_HELP,
  LINKS_CARD_HELP,
  NewResourceButton,
  RAW_FILES_CARD_HELP,
  ResourceCard,
  ResourceGroup,
} from "./project-resource-card"
import { WHERE_FILES_GO_PLACES, WHERE_FILES_GO_TITLE } from "@/components/dashboard/where-files-go"

/**
 * Help tips (QA-OUTPUT/help-tips/GUIDELINE.md, owner rule for the project header): each resource card prints its name and
 * what's inside; the sentence explaining the card sits behind a (?) right after its title.
 */

function popup() {
  return document.querySelector<HTMLElement>('[data-slot="tooltip-content"]')
}

describe("project resource cards — the (?) after each title", () => {
  it("holds the card's description; the card's face keeps only what's inside", () => {
    const open = vi.fn()
    render(<ResourceCard icon={Link2} title="Links" help={LINKS_CARD_HELP} description="No links yet." onClick={open} />)

    const tip = screen.getByRole("button", { name: "About Links" })
    expect(tip).toHaveAccessibleDescription(LINKS_CARD_HELP)
    expect(screen.getByText(LINKS_CARD_HELP)).not.toBeVisible()
    expect(screen.getByText("No links yet.")).toBeVisible()
    // The card's own button (stretched over the card) is still named by the title alone, and described by the tip.
    const card = screen.getByRole("button", { name: "Links" })
    expect(card).toHaveAccessibleDescription(LINKS_CARD_HELP)
  })

  it("pressing the (?) reads the tip and does not open the card; the title still does", async () => {
    const open = vi.fn()
    render(<ResourceCard icon={UsersRound} title="Client contacts" help={CLIENT_CONTACTS_CARD_HELP} onClick={open} />)

    const tip = screen.getByRole("button", { name: "About Client contacts" })
    // Above the card's stretched click area, so a press lands on the tip.
    expect(tip).toHaveClass("z-10")
    fireEvent.pointerDown(tip, { pointerType: "touch" })
    fireEvent.click(tip)
    await waitFor(() => expect(popup()).toHaveTextContent(CLIENT_CONTACTS_CARD_HELP))
    expect(open).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole("button", { name: "Client contacts" }))
    expect(open).toHaveBeenCalledOnce()
  })

  it("prints no description line when there's nothing to show (an empty brief)", () => {
    const { container } = render(
      <ResourceCard icon={FileText} title="Brief" help={BRIEF_CARD_HELP} description={null} onClick={() => {}} />
    )
    expect(screen.getByRole("button", { name: "About Brief" })).toHaveAccessibleDescription(BRIEF_CARD_HELP)
    expect(screen.getByText(BRIEF_CARD_HELP)).not.toBeVisible()
    expect(container.querySelector(".line-clamp-3")).toBeNull()
  })

  it("keeps the same compact size whatever the card shows, so the one-row strip stays aligned (WP2.D)", () => {
    render(
      <>
        <ResourceCard icon={FileText} title="Brief" help={BRIEF_CARD_HELP} description="Launch week brief" onClick={() => {}} />
        <ResourceCard icon={UsersRound} title="Client contacts" help={CLIENT_CONTACTS_CARD_HELP} onClick={() => {}} />
      </>
    )
    for (const title of ["Brief", "Client contacts"]) {
      const card = screen.getByRole("button", { name: title }).closest("div")!
      expect(card).toHaveClass("h-15", "w-60", "shrink-0")
      expect(card).not.toHaveClass("h-28")
    }
    // What's inside is one 12 px line (the meta role), cut with an ellipsis rather than growing the card.
    const preview = screen.getByText("Launch week brief")
    expect(preview).toHaveClass("type-meta", "truncate")
  })

  it("a card that can't be opened right now keeps its full text contrast (no faded card)", () => {
    render(<ResourceCard icon={FolderOpen} title="Raw files & Assets" help={RAW_FILES_CARD_HELP} description="Opening folder..." />)
    const card = screen.getByText("Raw files & Assets").closest('[data-slot="resource-card"]')!
    expect(card).not.toHaveClass("opacity-70")
    expect(card.className).not.toMatch(/opacity-/)
  })

  it("the Raw files card's tip holds the upload rule and all of \"What goes where?\"", async () => {
    render(
      <ResourceCard
        icon={FolderOpen}
        title="Raw files & Assets"
        help={RAW_FILES_CARD_HELP}
        description={null}
        onClick={() => {}}
      />
    )
    const tip = screen.getByRole("button", { name: "About Raw files & Assets" })
    const description = tip.getAttribute("aria-describedby")!
    const hidden = document.getElementById(description)!
    expect(hidden).toHaveTextContent("Uploads go to storage — they don't create tasks.")
    expect(hidden).toHaveTextContent(WHERE_FILES_GO_TITLE)
    for (const place of WHERE_FILES_GO_PLACES) {
      expect(hidden).toHaveTextContent(`${place.title}: ${place.body}`)
    }
    // The separate "What goes where?" popover is gone — the (?) replaces it.
    expect(screen.queryByText("What goes where?")).not.toBeInTheDocument()

    fireEvent.pointerDown(tip, { pointerType: "touch" })
    fireEvent.click(tip)
    await waitFor(() => expect(popup()).not.toBeNull())
    expect(within(popup()!).getByText(WHERE_FILES_GO_TITLE)).toBeInTheDocument()
  })

  it("a card that can't be opened still has its (?)", () => {
    render(<ResourceCard icon={FolderOpen} title="Raw files & Assets" help={RAW_FILES_CARD_HELP} description="Opening folder..." />)
    expect(screen.queryByRole("button", { name: "Raw files & Assets" })).not.toBeInTheDocument()
    expect(screen.getByRole("button", { name: "About Raw files & Assets" })).toBeInTheDocument()
    expect(screen.getByText("Opening folder...")).toBeVisible()
  })
})

// WP2.D — the project header's resources are one compact row: each group's name is a 12 px label written across (no
// 10 px label turned on its side), and a group the viewer has no card in isn't shown at all.
describe("project resource groups — one compact row", () => {
  it("names each group with a 12 px label above its cards", () => {
    render(
      <ResourceGroup icon={FolderOpen} label="Production">
        <ResourceCard icon={FileText} title="Brief" help={BRIEF_CARD_HELP} onClick={() => {}} />
      </ResourceGroup>
    )
    const group = screen.getByRole("group", { name: "Production" })
    expect(within(group).getByRole("button", { name: "Brief" })).toBeInTheDocument()
    const label = screen.getByText("Production")
    expect(label).toHaveClass("type-meta")
    expect(label.className).not.toMatch(/text-\[(9|10)px\]|writing-mode|rotate-180|uppercase/)
  })

  it("renders nothing when the viewer has no card in the group (hidden cards and empty page lists drop out)", () => {
    const { container } = render(
      <ResourceGroup icon={Link2} label="Management">
        {false}
        {null}
        {[]}
      </ResourceGroup>
    )
    expect(container).toBeEmptyDOMElement()
    expect(screen.queryByRole("group", { name: "Management" })).not.toBeInTheDocument()
  })

  it("+ New page is a plain dashed button as tall as the cards, never a lime fill", () => {
    const onClick = vi.fn()
    render(<NewResourceButton onClick={onClick}>New page</NewResourceButton>)
    const button = screen.getByRole("button", { name: "New page" })
    expect(button).toHaveClass("h-15", "border-dashed")
    expect(button.className).not.toMatch(/bg-primary/)
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledOnce()
  })
})
