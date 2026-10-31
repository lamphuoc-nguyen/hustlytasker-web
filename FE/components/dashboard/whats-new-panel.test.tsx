import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { fireEvent, render, screen, within } from "@testing-library/react"

import { WHATS_NEW, WHATS_NEW_GUIDES, WHATS_NEW_SEEN_KEY } from "@/lib/whats-new"
import WhatsNewPanel from "./whats-new-panel"

const OLD_NOTE = "2026-09-30-notification-log"

function openPanel() {
  fireEvent.click(screen.getByRole("button", { name: /^What's New/ }))
  return screen.getByRole("dialog", { name: "What's New" })
}

function closePanel() {
  fireEvent.click(screen.getByRole("button", { name: "Close" }))
}

describe("WhatsNewPanel", () => {
  beforeEach(() => localStorage.clear())

  it("points at the button on a first visit, and the pointer opens the panel", () => {
    render(<WhatsNewPanel />)

    fireEvent.click(screen.getByRole("button", { name: /Click here for updates and guides/ }))

    expect(screen.getByRole("dialog", { name: "What's New" })).toBeTruthy()
    expect(screen.queryByRole("button", { name: /Click here for updates/ })).toBeNull()
  })

  it("keeps the pointer back while the welcome is up", () => {
    render(<WhatsNewPanel hintHidden />)

    expect(screen.queryByRole("button", { name: /Click here for updates/ })).toBeNull()
    expect(screen.getByRole("button", { name: "What's New (new)" })).toBeTruthy()
  })

  it("lists every guide as a hyperlink reading 'Click here to watch', never the address", () => {
    render(<WhatsNewPanel />)
    const panel = openPanel()

    const links = within(panel).getAllByRole("link")
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "https://f.io/X2XdGBF2",
      "https://f.io/shnVMTnS",
      "https://f.io/TNjMeIe4",
      "https://f.io/zfohs6VJ",
    ])
    for (const link of links) {
      expect(link.textContent).toBe("Click here to watch")
      expect(link.getAttribute("target")).toBe("_blank")
      expect(link.getAttribute("rel")).toContain("noopener")
    }
    expect(panel.textContent).not.toContain("f.io")
    for (const guide of WHATS_NEW_GUIDES) {
      expect(within(panel).getByRole("link", { name: `Click here to watch: ${guide.title}` })).toBeTruthy()
    }
  })

  it("no longer lists the old release notes", () => {
    render(<WhatsNewPanel />)
    const panel = openPanel()

    expect(panel.textContent).not.toContain("Notification log")
    expect(within(panel).getByText("HustlyTasker has moved to hustlytasker.com")).toBeTruthy()
  })

  it("remembers it was opened: no pointer and no dot after that", () => {
    const first = render(<WhatsNewPanel />)
    openPanel()
    closePanel()
    first.unmount()

    render(<WhatsNewPanel />)

    expect(screen.queryByRole("button", { name: /Click here for updates/ })).toBeNull()
    expect(screen.getByRole("button", { name: "What's New" })).toBeTruthy()
  })

  it("dismissing the pointer closes it without opening the panel", () => {
    render(<WhatsNewPanel />)

    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))

    expect(screen.queryByRole("button", { name: /Click here for updates/ })).toBeNull()
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("points at the panel for a browser that only saw the old notes", () => {
    localStorage.setItem(WHATS_NEW_SEEN_KEY, OLD_NOTE)

    render(<WhatsNewPanel />)

    expect(screen.getByRole("button", { name: /Click here for updates/ })).toBeTruthy()
  })

  describe("a later note", () => {
    const seenNote = WHATS_NEW[0].id

    beforeEach(() => {
      WHATS_NEW.unshift({ id: "later", date: "2026-12-01", tag: "Improved", title: "Later", body: "Later note." })
    })
    afterEach(() => {
      WHATS_NEW.shift()
    })

    it("brings back the dot, not the pointer", () => {
      localStorage.setItem(WHATS_NEW_SEEN_KEY, seenNote)

      render(<WhatsNewPanel />)

      expect(screen.getByRole("button", { name: "What's New (new)" })).toBeTruthy()
      expect(screen.queryByRole("button", { name: /Click here for updates/ })).toBeNull()
    })
  })
})
