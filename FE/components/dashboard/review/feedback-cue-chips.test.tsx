import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"

import { SourceChip, TimecodeChip, timecodeChipText, VersionChip } from "./feedback-cue-chips"

function slot(container: HTMLElement, name: string) {
  const el = container.querySelector<HTMLElement>(`[data-slot="${name}"]`)
  if (!el) throw new Error(`no ${name} rendered`)
  return el
}

function sizeClasses(el: HTMLElement): string[] {
  return [el, ...el.querySelectorAll<HTMLElement>("*")]
    .flatMap((node) => (node.getAttribute("class") ?? "").split(/\s+/))
    .filter((c) => /^text-(\[|xs|sm|base|lg|\d)/.test(c))
}

describe("VersionChip", () => {
  it('reads "V2 · Current" on the accent tint for the current version', () => {
    const { container } = render(<VersionChip number={2} current />)
    const el = slot(container, "version-chip")
    expect(el).toHaveTextContent(/^V2 · Current$/)
    expect(el).toHaveClass("bg-primary/15", "text-primary-ink", "text-xs")
  })

  it('reads "V1" on a neutral chip for an older version', () => {
    const { container } = render(<VersionChip number={1} />)
    const el = slot(container, "version-chip")
    expect(el).toHaveTextContent(/^V1$/)
    expect(el).toHaveClass("border", "border-border", "text-foreground")
    expect(el).not.toHaveClass("bg-primary/15")
  })
})

describe("SourceChip", () => {
  it.each([
    ["client", "Client"],
    ["team", "Team"],
    ["internal", "Internal"],
  ] as const)("shows %s as an icon and the word %s, neutral", (source, word) => {
    const { container } = render(<SourceChip source={source} />)
    const el = slot(container, "source-chip")
    expect(el).toHaveTextContent(new RegExp(`^${word}$`))
    expect(el.querySelector("svg")).toHaveAttribute("aria-hidden", "true")
    expect(el).toHaveClass("border-border", "text-foreground")
    expect(el.className).not.toMatch(/amber|emerald|orange/)
    expect(sizeClasses(el)).toEqual(["text-xs"])
  })
})

describe("built from the design system's outline Badge", () => {
  it.each([
    ["version-chip · current", <VersionChip key="v" number={2} current />],
    ["version-chip · older", <VersionChip key="v" number={1} />],
    ["source-chip", <SourceChip key="s" source="client" />],
    ["timecode-chip · text", <TimecodeChip key="t" startMs={1_000} />],
    ["timecode-chip · button", <TimecodeChip key="t" startMs={1_000} onSelect={() => {}} />],
  ])("%s wears the Badge pill, 12 px, with room for its line", (name, ui) => {
    const { container } = render(ui)
    const el = slot(container, name.split(" ")[0])
    // Badge (components/ui/badge.tsx): pill, bordered, 12 px, icon sizing.
    expect(el).toHaveClass("rounded-full", "border", "text-xs", "[&_svg]:size-3")
    // Only the height differs: h-5.5 instead of Badge's h-5, so the 16 px line fits inside the border.
    expect(el).toHaveClass("h-5.5")
    expect(el).not.toHaveClass("h-5")
    expect(sizeClasses(el)).toEqual(["text-xs"])
  })

  it("keeps the accent chips borderless and the neutral ones on the border colour", () => {
    const { container: current } = render(<VersionChip number={3} current />)
    const { container: older } = render(<VersionChip number={2} />)
    expect(slot(current, "version-chip")).toHaveClass("border-transparent")
    expect(slot(current, "version-chip")).not.toHaveClass("border-border")
    expect(slot(older, "version-chip")).toHaveClass("border-border")
    expect(slot(older, "version-chip")).not.toHaveClass("border-transparent")
  })
})

describe("TimecodeChip", () => {
  it("shows a point as m:ss in JetBrains Mono", () => {
    const { container } = render(<TimecodeChip startMs={72_000} />)
    const el = slot(container, "timecode-chip")
    expect(el.tagName).toBe("SPAN")
    expect(el).toHaveTextContent(/^1:12$/)
    expect(el).toHaveClass("font-mono", "text-xs", "bg-primary/15", "text-primary-ink")
  })

  it("shows a range the way the comment thread does", () => {
    expect(timecodeChipText({ startMs: 6_100, endMs: 11_500 })).toBe("0:06.1 – 0:11.5 (5.4 s)")
    // An end that isn't after the start is a point.
    expect(timecodeChipText({ startMs: 6_100, endMs: 6_100 })).toBe("0:06")
  })

  it("shows a page when there is no timecode, in the body font", () => {
    const { container } = render(<TimecodeChip page={3} />)
    const el = slot(container, "timecode-chip")
    expect(el).toHaveTextContent(/^Page 3$/)
    expect(el).not.toHaveClass("font-mono")
  })

  it("renders nothing without a timecode or a page", () => {
    const { container } = render(<TimecodeChip startMs={null} page={null} />)
    expect(container.querySelector('[data-slot="timecode-chip"]')).toBeNull()
  })

  it("is a button that names where it goes when onSelect is given", () => {
    const onSelect = vi.fn()
    render(
      <>
        <TimecodeChip startMs={12_000} onSelect={onSelect} />
        <TimecodeChip page={4} onSelect={onSelect} />
      </>
    )
    const time = screen.getByRole("button", { name: "Go to 0:12" })
    expect(time).toHaveAttribute("type", "button")
    expect(time).toHaveTextContent("0:12")
    fireEvent.click(time)
    fireEvent.click(screen.getByRole("button", { name: "Go to page 4" }))
    expect(onSelect).toHaveBeenCalledTimes(2)
  })
})
