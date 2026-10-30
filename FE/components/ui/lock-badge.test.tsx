import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { render, screen, within } from "@testing-library/react"
import { Building, FolderKanban, MessagesSquare } from "lucide-react"

import ShellRail, { RAIL_ACTIVE_TONE, ShellBottomBar } from "@/components/shell/shell-rail"
import { LOCK_BADGE_GROUP, LOCK_BADGE_TONE, LOCKED_ENTRY_TONE, LockBadge } from "./lock-badge"

/**
 * WP2.C (PLAN §5, owner decision D2): the corner lock badge on a page someone may not open, the locked entry's own
 * colours, and the rail's active cue (#14). Text >= 4.5:1 and meaningful non-text >= 3:1, in light AND dark, on the
 * surfaces they really sit on. Token values are read from app/globals.css (`:root` light, `.dark` dark), so a token
 * change re-runs the check; a translucent fill (`bg-x/10`) is composited over its surface as the browser does.
 */

// ---- Tokens from app/globals.css ----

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
const TOKENS: Record<Theme, Record<string, string>> = {
  light: tokensOf(/:root,\s*\.light\s*\{/),
  dark: tokensOf(/\n\.dark\s*\{/),
}

type RGB = [number, number, number]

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

/** The token a class paints in one theme: `dark:` wins in dark, else the plain class (tokens switch by themselves). */
function tokenOf(classes: string, prefix: string, theme: Theme): string {
  const all = classes.split(/\s+/)
  const plain = all.find((c) => c.startsWith(prefix))
  const dark = all.find((c) => c.startsWith(`dark:${prefix}`))?.slice(5)
  const picked = theme === "dark" ? (dark ?? plain) : plain
  if (!picked) throw new Error(`No ${prefix} class in "${classes}"`)
  return picked.slice(prefix.length).split("/")[0]
}

const THEMES: Theme[] = ["light", "dark"]

// ---- The badge ----

describe("LockBadge", () => {
  it("is decoration by default: the entry it sits on says \"<Page>, locked\"", () => {
    const { container } = render(<LockBadge />)
    const badge = container.querySelector('[data-slot="lock-badge"]')!
    expect(badge).toHaveAttribute("aria-hidden", "true")
    expect(screen.queryByRole("img")).not.toBeInTheDocument()
  })

  it("with a label it is an image with that name, for a place where nothing else says it", () => {
    render(<LockBadge label="Locked" />)
    expect(screen.getByRole("img", { name: "Locked" })).toBeInTheDocument()
  })

  it("is a 20 px circle on the card's paper with a 12 px lock, placed by the caller", () => {
    const { container } = render(<LockBadge className="absolute -top-1.5 -right-1.5" />)
    const badge = container.querySelector<HTMLElement>('[data-slot="lock-badge"]')!
    expect(badge.className).toContain("size-[20px]")
    expect(badge.className).toContain("rounded-full")
    expect(badge.className).toContain(LOCK_BADGE_TONE.surface)
    // The caller's position wins over the badge's own `relative`.
    expect(badge.className).toContain("absolute")
    expect(badge.className).not.toMatch(/(^|\s)relative(\s|$)/)
    expect(badge.className).toContain("pointer-events-none")
    const icon = badge.querySelector("svg")!
    expect(icon.getAttribute("class")).toContain("size-[12px]")
    expect(icon).toHaveAttribute("aria-hidden", "true")
  })

  it("draws the lock in PrimaryDeep on light paper and lime on dark", () => {
    expect(LOCK_BADGE_TONE.icon.split(" ")).toEqual(["text-primary-ink", "dark:text-primary"])
  })

  it("glows with a lime halo (stronger in dark), never a lime fill", () => {
    const { container } = render(<LockBadge />)
    const glow = container.querySelector<HTMLElement>('[data-slot="lock-badge-glow"]')!
    expect(glow.className).toContain("var(--primary)")
    const [light, dark] = LOCK_BADGE_TONE.glow.split(" ")
    expect(light).toMatch(/^shadow-\[/)
    expect(dark).toMatch(/^dark:shadow-\[/)
    const spread = (shadow: string) => Number(/0_0_(\d+)px_(\d+)px/.exec(shadow)![1])
    const mix = (shadow: string) => Number(/var\(--primary\)_(\d+)%/.exec(shadow)![1])
    expect(spread(dark)).toBeGreaterThan(spread(light))
    expect(mix(dark)).toBeGreaterThan(mix(light))
    // One lime fill per view stays the page's button: nothing in the badge is filled with lime.
    for (const el of [container.querySelector('[data-slot="lock-badge"]')!, glow]) {
      expect(el.className).not.toMatch(/(^|\s)(dark:)?bg-primary(\/|\s|$)/)
    }
  })

  it("pulses only for people who allow motion, and only while its entry is hovered or holds focus", () => {
    const { container } = render(<LockBadge />)
    const glow = container.querySelector<HTMLElement>('[data-slot="lock-badge-glow"]')!
    const animated = glow.className.split(/\s+/).filter((c) => c.includes("animate-"))
    expect(animated).toEqual([
      "motion-safe:group-hover/lock:animate-pulse",
      "motion-safe:group-focus-within/lock:animate-pulse",
    ])
    expect(LOCK_BADGE_GROUP).toBe("group/lock")
  })
})

// ---- Contrast map ----

describe("WP2.C colours — contrast, light and dark", () => {
  it.each(THEMES)("the lock icon on the badge's paper is >= 3:1 (it reaches 4.5:1) — %s", (theme) => {
    const icon = rgb(theme, tokenOf(LOCK_BADGE_TONE.icon, "text-", theme))
    const paper = rgb(theme, tokenOf(LOCK_BADGE_TONE.surface, "bg-", theme))
    expect(contrast(icon, paper)).toBeGreaterThanOrEqual(4.5)
  })

  it("matches the plan's figures: 6.25:1 light, 14.1:1 dark (dark card #131312 since 2026-10-27)", () => {
    expect(contrast(rgb("light", "primary-ink"), rgb("light", "card"))).toBeCloseTo(6.25, 0)
    expect(contrast(rgb("dark", "primary"), rgb("dark", "card"))).toBeCloseTo(14.1, 0)
  })

  it.each(THEMES)("a locked entry's muted name is >= 4.5:1 on its card — %s", (theme) => {
    const name = rgb(theme, tokenOf(LOCKED_ENTRY_TONE.name, "text-", theme))
    const card = rgb(theme, tokenOf(LOCKED_ENTRY_TONE.surface, "bg-", theme))
    expect(contrast(name, card)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(THEMES)("the rail's active label is >= 4.5:1 on its tinted fill — %s", (theme) => {
    const [fillToken, alpha] = RAIL_ACTIVE_TONE.fill.slice(3).split("/")
    const fill = over(rgb(theme, fillToken), Number(alpha) / 100, rgb(theme, "sidebar"))
    expect(contrast(rgb(theme, tokenOf(RAIL_ACTIVE_TONE.text, "text-", theme)), fill)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(THEMES)("the rail's active bar is >= 3:1 against the rail — %s", (theme) => {
    const bar = rgb(theme, RAIL_ACTIVE_TONE.bar.replace("before:bg-", ""))
    expect(contrast(bar, rgb(theme, "sidebar"))).toBeGreaterThanOrEqual(3)
  })

  it.each(THEMES)("an inactive rail label is >= 4.5:1 on the rail — %s", (theme) => {
    expect(contrast(rgb(theme, "muted-foreground"), rgb(theme, "sidebar"))).toBeGreaterThanOrEqual(4.5)
  })

  it.each(THEMES)("the rail's lime dot keeps a >= 3:1 PrimaryDeep edge on the rail — %s", (theme) => {
    expect(contrast(rgb(theme, "primary-ink"), rgb(theme, "sidebar"))).toBeGreaterThanOrEqual(3)
  })

  it.each(THEMES)("the HQ Task Requests count pill reads >= 4.5:1 — %s", (theme) => {
    expect(contrast(rgb(theme, "background"), rgb(theme, "foreground"))).toBeGreaterThanOrEqual(4.5)
  })
})

// ---- The rail (#14) ----

const ITEMS = [
  { key: "projects", label: "Projects", icon: FolderKanban, href: "/dashboard/tasks" },
  { key: "hq", label: "HQ", icon: Building, href: "/dashboard/hq", active: true, badge: 3 },
  { key: "discussion", label: "Discussion", icon: MessagesSquare, href: "/dashboard/discussions" },
]

describe("ShellRail — labels fit, the active item has a cue beyond colour", () => {
  it("labels are 11 px semibold and may wrap to two lines instead of being cut", () => {
    render(<ShellRail logo={null} items={ITEMS} />)
    const discussion = screen.getByRole("link", { name: "Discussion" })
    expect(discussion.className).toContain("text-[11px]")
    expect(discussion.className).toContain("font-semibold")
    expect(discussion.className).toContain("w-[58px]")
    const label = discussion.querySelector('[data-slot="rail-label"]')!
    expect(label.className).toContain("line-clamp-2")
    expect(label.className).not.toContain("truncate")
  })

  it("the active item is aria-current, takes the NavLink selection and a 3 px bar; the others don't", () => {
    render(<ShellRail logo={null} items={ITEMS} />)
    const hq = screen.getByRole("link", { name: /^HQ/ })
    expect(hq).toHaveAttribute("aria-current", "page")
    for (const cls of [RAIL_ACTIVE_TONE.fill, RAIL_ACTIVE_TONE.text, RAIL_ACTIVE_TONE.bar, "before:w-[3px]"]) {
      expect(hq.className).toContain(cls)
    }
    const projects = screen.getByRole("link", { name: "Projects" })
    expect(projects).not.toHaveAttribute("aria-current")
    expect(projects.className).not.toContain(RAIL_ACTIVE_TONE.bar)
  })

  it("the HQ dot has an edge and its count is read out", () => {
    render(<ShellRail logo={null} items={ITEMS} />)
    const hq = screen.getByRole("link", { name: /^HQ/ })
    // dom-accessibility-api trims the sr-only text's leading space; either spacing reads the count.
    expect(hq).toHaveAccessibleName(/^HQ ?\(3\)$/)
    const dot = hq.querySelector('[aria-hidden="true"].rounded-full')!
    expect(dot.className).toContain("ring-primary-ink")
  })

  it("the phone bar uses the same labels, with the bar above the active icon", () => {
    render(<ShellBottomBar items={ITEMS} />)
    const nav = screen.getByRole("navigation", { name: "Sections" })
    const hq = within(nav).getByRole("link", { name: /^HQ/ })
    expect(hq.className).toContain("before:h-[3px]")
    expect(within(nav).getByRole("link", { name: "Discussion" }).className).toContain("text-[11px]")
  })
})
