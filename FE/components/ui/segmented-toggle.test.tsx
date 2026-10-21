import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import { Moon, Sun } from "lucide-react"

import { SEGMENT_SELECTED_CLASS, SegmentedToggle, segmentClassName } from "./segmented-toggle"

/**
 * WP3.F (owner decision D12 A, PLAN §5): the shared toggle every switch of a few options uses (portal views, reports,
 * density, billing interval, audit scope, …). Selected is the NavLink look plus a cue that isn't colour, never a lime
 * fill, and the group is a radio group a keyboard can drive.
 */

const OPTIONS = [
  { value: "grid", label: "Grid" },
  { value: "list", label: "List" },
  { value: "calendar", label: "Calendar" },
] as const
type View = (typeof OPTIONS)[number]["value"]

function Controlled({ initial = "grid", onChange }: { initial?: View; onChange?: (value: View) => void }) {
  const [value, setValue] = useState<View>(initial)
  return (
    <SegmentedToggle
      aria-label="View"
      value={value}
      onChange={(next) => {
        onChange?.(next)
        setValue(next)
      }}
      options={[...OPTIONS]}
    />
  )
}

describe("SegmentedToggle", () => {
  it("is a named radio group whose options say which one is checked", () => {
    render(<Controlled initial="list" />)
    const group = screen.getByRole("radiogroup", { name: "View" })
    expect(group).toBeInTheDocument()
    expect(screen.getAllByRole("radio")).toHaveLength(3)
    expect(screen.getByRole("radio", { name: "List" })).toHaveAttribute("aria-checked", "true")
    expect(screen.getByRole("radio", { name: "Grid" })).toHaveAttribute("aria-checked", "false")
    expect(screen.getByRole("radio", { name: "Calendar" })).toHaveAttribute("aria-checked", "false")
  })

  it("takes its name from aria-labelledby as well", () => {
    render(
      <>
        <span id="dates-label">Calendar dates</span>
        <SegmentedToggle
          aria-labelledby="dates-label"
          value="due"
          onChange={() => {}}
          options={[
            { value: "due", label: "Due date" },
            { value: "sent", label: "Sent to you" },
          ]}
        />
      </>
    )
    expect(screen.getByRole("radiogroup", { name: "Calendar dates" })).toBeInTheDocument()
  })

  it("marks the selected option with the NavLink look plus semibold and an inset ring, never a lime fill", () => {
    render(<Controlled initial="list" />)
    const selected = screen.getByRole("radio", { name: "List" })
    expect(selected).toHaveClass("bg-primary/10", "text-primary-ink", "font-semibold", "inset-ring", "inset-ring-primary-ink")
    expect(selected).not.toHaveClass("bg-primary")
    expect(selected).not.toHaveClass("text-primary-foreground")
    for (const name of ["Grid", "Calendar"]) {
      const other = screen.getByRole("radio", { name })
      expect(other).toHaveClass("text-muted-foreground", "font-medium")
      expect(other).not.toHaveClass("bg-primary/10")
      expect(other).not.toHaveClass("inset-ring")
      expect(other).not.toHaveClass("bg-primary")
    }
    // Text never goes under 12 px (text-xs).
    expect(selected).toHaveClass("text-xs")
  })

  it("selects an option on click", () => {
    const onChange = vi.fn()
    render(<Controlled onChange={onChange} />)
    fireEvent.click(screen.getByRole("radio", { name: "Calendar" }))
    expect(onChange).toHaveBeenCalledWith("calendar")
    expect(screen.getByRole("radio", { name: "Calendar" })).toHaveAttribute("aria-checked", "true")
    expect(screen.getByRole("radio", { name: "Grid" })).toHaveAttribute("aria-checked", "false")
  })

  it("has one Tab stop: the selected option (roving tabindex)", () => {
    render(<Controlled initial="list" />)
    expect(screen.getByRole("radio", { name: "List" })).toHaveAttribute("tabindex", "0")
    expect(screen.getByRole("radio", { name: "Grid" })).toHaveAttribute("tabindex", "-1")
    expect(screen.getByRole("radio", { name: "Calendar" })).toHaveAttribute("tabindex", "-1")
  })

  it("keeps the group reachable when no option has the value: the first option takes the Tab stop", () => {
    render(
      <SegmentedToggle
        aria-label="View"
        value={"other" as View}
        onChange={() => {}}
        options={[...OPTIONS]}
      />
    )
    expect(screen.getByRole("radio", { name: "Grid" })).toHaveAttribute("tabindex", "0")
    expect(screen.getAllByRole("radio").filter((radio) => radio.getAttribute("aria-checked") === "true")).toHaveLength(0)
  })

  it("moves and selects with the arrow keys, wrapping at both ends, and jumps with Home / End", () => {
    const onChange = vi.fn()
    render(<Controlled initial="grid" onChange={onChange} />)
    const grid = screen.getByRole("radio", { name: "Grid" })
    const list = screen.getByRole("radio", { name: "List" })
    const calendar = screen.getByRole("radio", { name: "Calendar" })
    grid.focus()

    fireEvent.keyDown(grid, { key: "ArrowRight" })
    expect(list).toHaveFocus()
    expect(list).toHaveAttribute("aria-checked", "true")
    expect(list).toHaveAttribute("tabindex", "0")
    expect(grid).toHaveAttribute("tabindex", "-1")

    fireEvent.keyDown(list, { key: "ArrowDown" })
    expect(calendar).toHaveFocus()
    expect(calendar).toHaveAttribute("aria-checked", "true")

    // Past the last option, back to the first.
    fireEvent.keyDown(calendar, { key: "ArrowRight" })
    expect(grid).toHaveFocus()
    expect(grid).toHaveAttribute("aria-checked", "true")

    // Before the first option, round to the last.
    fireEvent.keyDown(grid, { key: "ArrowLeft" })
    expect(calendar).toHaveFocus()
    fireEvent.keyDown(calendar, { key: "ArrowUp" })
    expect(list).toHaveFocus()

    fireEvent.keyDown(list, { key: "Home" })
    expect(grid).toHaveFocus()
    fireEvent.keyDown(grid, { key: "End" })
    expect(calendar).toHaveFocus()
    expect(calendar).toHaveAttribute("aria-checked", "true")

    expect(onChange.mock.calls.map(([value]) => value)).toEqual(["list", "calendar", "grid", "calendar", "list", "grid", "calendar"])
  })

  it("leaves other keys alone (Tab still leaves the group)", () => {
    const onChange = vi.fn()
    render(<Controlled initial="grid" onChange={onChange} />)
    const grid = screen.getByRole("radio", { name: "Grid" })
    const tab = fireEvent.keyDown(grid, { key: "Tab" })
    // Not prevented: the browser moves focus on.
    expect(tab).toBe(true)
    fireEvent.keyDown(grid, { key: "a" })
    expect(onChange).not.toHaveBeenCalled()
  })

  it("shows an option's icon next to its label, and the label names the option", () => {
    render(
      <SegmentedToggle
        aria-label="Theme"
        value="light"
        onChange={() => {}}
        options={[
          { value: "light", label: "Light", icon: Sun },
          { value: "dark", label: "Dark", icon: Moon },
        ]}
      />
    )
    const light = screen.getByRole("radio", { name: "Light" })
    expect(light.querySelector("svg")).not.toBeNull()
  })

  it("draws a full-strength keyboard focus ring that doesn't replace the selected ring", () => {
    render(<Controlled initial="grid" />)
    const grid = screen.getByRole("radio", { name: "Grid" })
    expect(grid).toHaveClass("focus-visible:ring-2", "focus-visible:ring-ring", "outline-none")
    // The selected cue is an inset ring, a separate shadow from the focus ring.
    expect(SEGMENT_SELECTED_CLASS).not.toMatch(/(^|\s)ring-/)
  })

  it("shares the same look for hand-built switches", () => {
    expect(segmentClassName(true)).toContain("bg-primary/10")
    expect(segmentClassName(true)).toContain("inset-ring-primary-ink")
    expect(segmentClassName(true)).not.toMatch(/(^|\s)bg-primary(\s|$)/)
    expect(segmentClassName(false)).toContain("text-muted-foreground")
  })
})

// ---- Contrast of the selected look, from the tokens in app/globals.css (light and dark) ----

const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../app/globals.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  ""
)

function tokensOf(header: RegExp): Record<string, string> {
  const match = header.exec(css)
  if (!match) throw new Error(`No block ${header} in globals.css`)
  const open = css.indexOf("{", match.index)
  const body = css.slice(open + 1, css.indexOf("}", open))
  return Object.fromEntries([...body.matchAll(/--([\w-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)].map((m) => [m[1], m[2]]))
}

type Theme = "light" | "dark"
type RGB = [number, number, number]
const TOKENS: Record<Theme, Record<string, string>> = {
  light: tokensOf(/:root,\s*\.light\s*\{/),
  dark: tokensOf(/\n\.dark\s*\{/),
}

function rgb(theme: Theme, token: string): RGB {
  const hex = TOKENS[theme][token]
  if (!hex) throw new Error(`No --${token} in the ${theme} tokens`)
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB
}

function channel(c: number): number {
  const s = c / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}

function luminance([r, g, b]: RGB): number {
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrast(a: RGB, b: RGB): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

function over(fg: RGB, alpha: number, bg: RGB): RGB {
  return fg.map((c, i) => c * alpha + bg[i] * (1 - alpha)) as RGB
}

describe("SegmentedToggle contrast", () => {
  // The toggle sits on pages, cards, dialogs and popovers.
  const SURFACES = ["background", "card", "popover", "muted"]

  for (const theme of ["light", "dark"] as Theme[]) {
    for (const surface of SURFACES) {
      it(`${theme} on ${surface}: selected text >= 4.5:1, its ring >= 3:1, other options' text >= 4.5:1`, () => {
        const base = rgb(theme, surface)
        const fill = over(rgb(theme, "primary"), 0.1, base)
        expect(contrast(rgb(theme, "primary-ink"), fill)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(rgb(theme, "primary-ink"), base)).toBeGreaterThanOrEqual(3)
        expect(contrast(rgb(theme, "muted-foreground"), base)).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
})
