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
