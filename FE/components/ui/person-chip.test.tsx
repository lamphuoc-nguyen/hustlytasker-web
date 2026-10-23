import { describe, expect, it } from "vitest"
import { render } from "@testing-library/react"

import { PersonChip } from "./person-chip"

function chip(container: HTMLElement) {
  const el = container.querySelector<HTMLElement>('[data-slot="person-chip"]')
  if (!el) throw new Error("no person chip rendered")
  return el
}

/** Font-size classes on the chip's own text (the Avatar primitive sizes its initials itself: 12 px at `sm`). */
function sizeClasses(el: HTMLElement): string[] {
  return [el, ...el.querySelectorAll<HTMLElement>("*")]
    .filter((node) => !node.closest('[data-slot="avatar"]'))
    .flatMap((node) => (node.getAttribute("class") ?? "").split(/\s+/))
    .filter((c) => /^text-(\[|xs|sm|base|lg|\d)/.test(c))
}

describe("PersonChip", () => {
  it("shows the person's name and role word on a neutral chip", () => {
    const { container } = render(<PersonChip name="Linh Tran" roleWord="Editor" />)
    const el = chip(container)
    expect(el.textContent).toBe("LTLinh Tran · Editor")
    expect(el).toHaveClass("border-border", "text-foreground")
    expect(el).not.toHaveAttribute("data-you")
    // The avatar's initials are decoration next to the written name.
    expect(el.querySelector('[data-slot="avatar"]')).toHaveAttribute("aria-hidden", "true")
  })

  it('shows "You" for the viewer, in the NavLink active style', () => {
    const { container } = render(<PersonChip name="Linh Tran" roleWord="Editor" isYou />)
    const el = chip(container)
    expect(el).toHaveTextContent("You")
    expect(el).not.toHaveTextContent("Linh Tran")
    expect(el).toHaveClass("bg-primary/10", "text-primary-ink")
    expect(el).toHaveAttribute("data-you", "true")
  })

  it("leaves the role word out when none is given", () => {
    const { container } = render(<PersonChip name="Minh" />)
    expect(chip(container).textContent).toBe("MIMinh")
  })

  it("keeps every text at 12 px or more", () => {
    const { container: sm } = render(<PersonChip name="Linh Tran" roleWord="Editor" />)
    const { container: md } = render(<PersonChip name="Linh Tran" roleWord="Editor" size="md" />)
    expect(sizeClasses(chip(sm))).toEqual(["text-xs"])
    expect(sizeClasses(chip(md))).toEqual(["text-sm"])
  })
})

describe("PersonChip — D13 removed member", () => {
  it("keeps the name and says the marker as a word inside the chip, on the neutral tone", () => {
    const { container } = render(<PersonChip name="Lan" removedFrom="AGENCY" />)
    const el = chip(container)
    expect(el.textContent).toBe("LALan · Removed from the agency")
    expect(el).toHaveAttribute("data-removed", "AGENCY")
    // Neutral, not a hue; the dashed edge only echoes the word.
    expect(el).toHaveClass("border-dashed", "border-border", "bg-card", "text-foreground")
    const marker = el.querySelector<HTMLElement>('[data-slot="person-chip-marker"]')!
    expect(marker).toHaveClass("shrink-0", "text-muted-foreground")
    expect(marker).not.toHaveClass("truncate")
  })

  it("says where someone who only left the folder isn't, without claiming they were removed", () => {
    const { container } = render(<PersonChip name="Mia" removedFrom="FOLDER" />)
    expect(chip(container)).toHaveTextContent("Mia · No longer in the folder")
  })

  it("puts the marker on its own 12 px line under the chip when asked, with the class on the block", () => {
    const { container } = render(<PersonChip name="Lan" removedFrom="AGENCY" markerPlacement="below" className="max-w-[60%]" />)
    const el = chip(container)
    expect(el.textContent).toBe("LALan")
    const block = el.parentElement!
    expect(block).toHaveClass("flex-col", "max-w-[60%]")
    expect(el).not.toHaveClass("max-w-[60%]")
    const marker = block.querySelector<HTMLElement>('[data-slot="person-chip-marker"]')!
    expect(marker).toHaveTextContent(/^Removed from the agency$/)
    expect(marker).toHaveClass("type-meta", "text-muted-foreground")
    expect(block.textContent).toBe("LALanRemoved from the agency")
  })

  it("keeps every text at 12 px or more with the marker inline", () => {
    const { container } = render(<PersonChip name="Lan" removedFrom="AGENCY" />)
    expect(sizeClasses(chip(container))).toEqual(["text-xs"])
  })

  it("changes nothing without the server's field (an older API)", () => {
    const { container } = render(<PersonChip name="Lan" removedFrom={null} markerPlacement="below" className="x" />)
    const el = chip(container)
    expect(el.textContent).toBe("LALan")
    expect(el).not.toHaveAttribute("data-removed")
    expect(el).not.toHaveClass("border-dashed")
    expect(el).toHaveClass("x")
    expect(container.querySelector('[data-slot="person-chip-marker"]')).toBeNull()
  })
})
