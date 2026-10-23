import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it, vi } from "vitest"
import { fireEvent, render, screen } from "@testing-library/react"
import { Inbox, Settings } from "lucide-react"

import AppSidebar, { NavLink } from "./app-sidebar"

vi.mock("next/navigation", () => ({ usePathname: () => "/share/abc" }))

/**
 * WP3.F (PLAN §5, E8): the side panel's counter is a neutral pill, not a lime fill, so lime keeps meaning "your next
 * action" on every view the panel sits beside (the client portal, the dashboard's Browse sheet).
 */

const ITEM = { label: "Projects", href: "/share/abc", icon: Inbox, exact: true, badge: 3 }

describe("NavLink counter", () => {
  it("expanded: a neutral pill (foreground fill, background text) with the count, never lime", () => {
    render(<NavLink item={ITEM} expanded pathname="/share/abc" />)
    const counter = document.querySelector('[data-slot="nav-counter"]')!
    expect(counter).toHaveTextContent("3")
    expect(counter).toHaveClass("bg-foreground", "text-background")
    expect(counter).not.toHaveClass("bg-primary")
    expect(counter).not.toHaveClass("text-primary-foreground")
    // The count is read once, after the label.
    expect(screen.getByRole("link", { name: "Projects (3)" })).toBeInTheDocument()
  })

  it("caps the pill at 9+ but says the real count", () => {
    render(<NavLink item={{ ...ITEM, badge: 14 }} expanded pathname="/share/abc" />)
    expect(document.querySelector('[data-slot="nav-counter"]')).toHaveTextContent("9+")
    expect(screen.getByRole("link", { name: "Projects (14)" })).toBeInTheDocument()
  })

  it("collapsed: a neutral dot, and the link keeps its name with the count", () => {
    render(<NavLink item={ITEM} expanded={false} pathname="/share/abc" />)
    const dot = document.querySelector('[data-slot="nav-counter"]')!
    expect(dot).toHaveClass("bg-foreground", "size-2")
    expect(dot).not.toHaveClass("bg-primary")
    expect(screen.getByRole("link", { name: "Projects (3)" })).toBeInTheDocument()
  })

  it("draws nothing at zero, and the link is named by its label alone", () => {
    render(<NavLink item={{ ...ITEM, badge: 0 }} expanded pathname="/elsewhere" />)
    expect(document.querySelector('[data-slot="nav-counter"]')).toBeNull()
    expect(screen.getByRole("link", { name: "Projects" })).toBeInTheDocument()
  })

  it("keeps the active link in the NavLink look (no lime fill), marked as the current page by more than colour", () => {
    render(<NavLink item={ITEM} expanded pathname="/share/abc" />)
    const link = screen.getByRole("link", { name: "Projects (3)" })
    expect(link).toHaveClass("bg-primary/10", "text-primary-ink", "font-semibold")
    expect(link).not.toHaveClass("bg-primary")
    expect(link).not.toHaveClass("font-medium")
    expect(link).toHaveAttribute("aria-current", "page")
  })

  it("leaves an inactive link unmarked", () => {
    render(<NavLink item={ITEM} expanded pathname="/elsewhere" />)
    const link = screen.getByRole("link", { name: "Projects (3)" })
    expect(link).not.toHaveAttribute("aria-current")
    expect(link).toHaveClass("font-medium", "text-muted-foreground")
    expect(link).not.toHaveClass("font-semibold")
  })
})

describe("AppSidebar", () => {
  it("renders the sections with their counters, none of them lime", () => {
    render(
      <AppSidebar
        sections={[
          { items: [ITEM] },
          { heading: "More", items: [{ label: "Settings", href: "/share/abc/settings", icon: Settings, badge: 2 }] },
        ]}
      />
    )
    const aside = document.querySelector("aside")!
    fireEvent.mouseEnter(aside)
    expect(screen.getByRole("link", { name: "Projects (3)" })).toBeInTheDocument()
    expect(screen.getByRole("link", { name: "Settings (2)" })).toBeInTheDocument()
    expect(aside.querySelectorAll(".bg-primary")).toHaveLength(0)
  })
})

// ---- Contrast, from the tokens in app/globals.css ----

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

describe("NavLink counter contrast", () => {
  for (const theme of ["light", "dark"] as Theme[]) {
    it(`${theme}: the count >= 4.5:1 on its pill; pill and dot >= 3:1 on the panel, also on an active link`, () => {
      const pill = rgb(theme, "foreground")
      expect(contrast(rgb(theme, "background"), pill)).toBeGreaterThanOrEqual(4.5)
      for (const surface of ["sidebar", "popover", "background"]) {
        const base = rgb(theme, surface)
        expect(contrast(pill, base)).toBeGreaterThanOrEqual(3)
        // An active link's NavLink tint under the pill.
        expect(contrast(pill, over(rgb(theme, "primary"), 0.1, base))).toBeGreaterThanOrEqual(3)
      }
    })
  }
})
